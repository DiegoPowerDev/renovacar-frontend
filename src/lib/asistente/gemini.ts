// src/lib/asistente/gemini.ts — SOLO SERVIDOR
// Adaptador del asistente para la API de Gemini (REST generateContent).
// Para pasar a Claude se escribe otro adaptador con la misma firma.
import "server-only";
import type { Herramienta } from "@/lib/asistente/herramientas";
import type {
  LlamadaHerramienta,
  ResultadoHerramienta,
} from "@/lib/asistente/protocolo";

type Part = {
  text?: string;
  thought?: boolean;
  thoughtSignature?: string;
  functionCall?: { id?: string; name: string; args?: Record<string, unknown> };
  functionResponse?: { id?: string; name: string; response: Record<string, unknown> };
};
type Content = { role: "user" | "model"; parts: Part[] };

const MAX_CONTENIDOS = 60;

export const MODELO_GEMINI = process.env.GEMINI_MODEL || "gemini-flash-latest";

/** Acepta solo contenidos con forma válida (el historial viaja por el navegador). */
function sanear(historial: unknown[]): Content[] {
  const out: Content[] = [];
  for (const c of historial) {
    if (!c || typeof c !== "object") continue;
    const { role, parts } = c as Content;
    if ((role !== "user" && role !== "model") || !Array.isArray(parts)) continue;
    const limpias = parts.filter((p) => p && typeof p === "object");
    const prev = out[out.length - 1];
    // Gemini exige alternar roles: une turnos seguidos del mismo rol
    if (prev && prev.role === role) prev.parts.push(...limpias);
    else out.push({ role, parts: limpias });
  }
  return recortar(out);
}

/** Conserva los últimos turnos, empezando siempre en un mensaje de texto del usuario. */
function recortar(contenidos: Content[]): Content[] {
  if (contenidos.length <= MAX_CONTENIDOS) return contenidos;
  let i = contenidos.length - MAX_CONTENIDOS;
  while (
    i < contenidos.length &&
    !(contenidos[i].role === "user" && contenidos[i].parts.some((p) => typeof p.text === "string"))
  ) {
    i++;
  }
  return contenidos.slice(i);
}

/** Error del modelo que conserva el historial con lo que ya se agregó (resultados, mensaje) */
export class ErrorTurno extends Error {
  constructor(
    public causa: Error & { status?: number },
    public historial: unknown[],
  ) {
    super(causa.message);
    this.name = causa.name;
  }
}

export async function turnoGemini(opts: {
  sistema: string;
  historial: unknown[];
  mensaje?: string;
  resultados?: ResultadoHerramienta[];
  herramientas: Herramienta[];
}): Promise<{ historial: Content[]; texto: string; llamadas: LlamadaHerramienta[] }> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new Error("Falta GEMINI_API_KEY en el servidor");

  const contenidos = sanear(opts.historial);

  if (opts.resultados?.length) {
    contenidos.push({
      role: "user",
      parts: opts.resultados.map((r) => ({
        functionResponse: {
          id: r.id,
          name: r.nombre,
          response:
            r.resultado && typeof r.resultado === "object" && !Array.isArray(r.resultado)
              ? (r.resultado as Record<string, unknown>)
              : { resultado: r.resultado },
        },
      })),
    });
  }
  if (opts.mensaje) {
    contenidos.push({ role: "user", parts: [{ text: opts.mensaje }] });
  }

  const body = {
    systemInstruction: { parts: [{ text: opts.sistema }] },
    contents: contenidos,
    tools: opts.herramientas.length
      ? [
          {
            functionDeclarations: opts.herramientas.map((h) => ({
              name: h.nombre,
              description: h.descripcion,
              parameters: h.parametros,
            })),
          },
        ]
      : undefined,
    generationConfig: { temperature: 0.3, maxOutputTokens: 2048 },
  };

  try {
    return await llamar(key, body, contenidos);
  } catch (err) {
    throw new ErrorTurno(err as Error & { status?: number }, contenidos);
  }
}

async function llamar(
  key: string,
  body: unknown,
  contenidos: Content[],
): Promise<{ historial: Content[]; texto: string; llamadas: LlamadaHerramienta[] }> {
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(MODELO_GEMINI)}:generateContent`,
    {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(60_000),
    },
  );

  const data = (await res.json().catch(() => null)) as {
    error?: { message?: string; status?: string };
    promptFeedback?: { blockReason?: string };
    candidates?: { content?: Content; finishReason?: string }[];
  } | null;

  if (!res.ok) {
    const msg = data?.error?.message || `HTTP ${res.status}`;
    const err = new Error(`Gemini: ${msg}`) as Error & { status?: number };
    err.status = res.status === 429 ? 429 : 502;
    throw err;
  }
  if (data?.promptFeedback?.blockReason) {
    throw new Error(`Gemini bloqueó el mensaje (${data.promptFeedback.blockReason})`);
  }

  const cand = data?.candidates?.[0];
  const parts = cand?.content?.parts ?? [];
  // se guarda tal cual (incluye thoughtSignature, que Gemini exige de vuelta)
  if (parts.length) contenidos.push({ role: "model", parts });

  const texto = parts
    .filter((p) => typeof p.text === "string" && !p.thought)
    .map((p) => p.text)
    .join("")
    .trim();

  const llamadas: LlamadaHerramienta[] = parts
    .filter((p) => p.functionCall?.name)
    .map((p, i) => ({
      id: p.functionCall!.id || `llamada_${Date.now()}_${i}`,
      nombre: p.functionCall!.name,
      args: p.functionCall!.args ?? {},
    }));

  if (!texto && !llamadas.length && cand?.finishReason && cand.finishReason !== "STOP") {
    return {
      historial: contenidos,
      texto: `No pude generar una respuesta (motivo: ${cand.finishReason}). Intenta reformular la pregunta.`,
      llamadas: [],
    };
  }

  return { historial: contenidos, texto, llamadas };
}
