// src/lib/asistente/persistencia.ts — SOLO SERVIDOR
// Historial del asistente por usuario en Firestore (Admin SDK).
//   conversacionesIA/{id}                 → resumen (uid, título, contadores)
//   conversacionesIA/{id}/mensajes/{n}    → mensajes en orden (solo se agregan)
//   conversacionesIA/{id}/privado/estado  → historial del modelo (solo servidor)
//   accionesIA/{id}                       → cada acción confirmada/cancelada (auditoría)
// El navegador no puede escribir nada de esto (reglas): el registro es fiable.
import "server-only";
import { FieldValue } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebase-admin";
import { HttpError } from "@/lib/admin-auth";
import { HERRAMIENTAS_POR_NOMBRE } from "@/lib/asistente/herramientas";
import {
  COL_ACCIONES_IA,
  COL_CONVERSACIONES,
  type LlamadaHerramienta,
  type MensajeGuardado,
  type ResultadoHerramienta,
  type VistaAccion,
} from "@/lib/asistente/protocolo";

const MAX_MENSAJES = 600;
const MAX_HISTORIAL_CHARS = 800_000;

const corta = (v: unknown, n: number) => String(v ?? "").slice(0, n);
/** texto plano para títulos y vistas previas (sin markdown) */
const plano = (v: unknown, n: number) =>
  corta(
    String(v ?? "")
      .replace(/[*_`#>|]/g, "")
      .replace(/\s+/g, " ")
      .trim(),
    n,
  );

export type Usuario = { uid: string; nombre: string };

export async function cargarConversacion(usuario: Usuario, id: string | null | undefined) {
  const pendientes = new Map<string, LlamadaHerramienta>();
  if (!id) return { historial: [] as unknown[], total: 0, pendientes };
  if (typeof id !== "string" || !/^[A-Za-z0-9_-]{6,64}$/.test(id)) {
    throw new HttpError(400, "Conversación inválida");
  }
  const db = getAdminDb();
  const ref = db.collection(COL_CONVERSACIONES).doc(id);
  const [conv, estado] = await Promise.all([ref.get(), ref.collection("privado").doc("estado").get()]);
  if (!conv.exists) throw new HttpError(404, "La conversación no existe");
  const d = conv.data()!;
  if (d.uid !== usuario.uid) throw new HttpError(403, "Esta conversación es de otro usuario");
  if ((d.totalMensajes ?? 0) >= MAX_MENSAJES) {
    throw new HttpError(413, "Esta conversación ya es muy larga. Empieza una nueva.");
  }
  let historial: unknown[] = [];
  try {
    historial = JSON.parse((estado.data()?.historial as string) || "[]");
  } catch {
    historial = [];
  }
  for (const l of (estado.data()?.pendientes as LlamadaHerramienta[]) ?? []) pendientes.set(l.id, l);
  return { historial, total: (d.totalMensajes as number) ?? 0, pendientes };
}

/** Convierte los resultados recibidos en mensajes del historial (consultas y acciones) */
export function mensajesDeResultados(
  resultados: ResultadoHerramienta[],
  vistas: Record<string, VistaAccion> | undefined,
  llamadasPrevias: Map<string, LlamadaHerramienta>,
): { mensajes: MensajeGuardado[]; acciones: (MensajeGuardado & { tipo: "accion" } & { args: unknown })[] } {
  const mensajes: MensajeGuardado[] = [];
  const acciones: (MensajeGuardado & { tipo: "accion" } & { args: unknown })[] = [];
  for (const r of resultados) {
    const res = (r.resultado ?? {}) as { error?: unknown; cancelado?: unknown };
    const error = typeof res.error === "string" ? corta(res.error, 300) : null;
    const escritura = HERRAMIENTAS_POR_NOMBRE.get(r.nombre)?.escritura === true;
    const vista = vistas?.[r.id];
    if (escritura && vista) {
      const m = {
        tipo: "accion" as const,
        nombre: r.nombre,
        propuesta: sanearVista(vista),
        estado: res.cancelado ? ("cancelado" as const) : error ? ("error" as const) : ("hecho" as const),
        detalle: error,
      };
      mensajes.push(m);
      acciones.push({ ...m, args: llamadasPrevias.get(r.id)?.args ?? null });
    } else {
      // consulta, o acción rechazada antes de mostrar la tarjeta (validación)
      mensajes.push({ tipo: "consulta", nombre: r.nombre, ok: !error, detalle: error });
    }
  }
  return { mensajes, acciones };
}

function sanearVista(v: VistaAccion): VistaAccion {
  return {
    titulo: corta(v?.titulo, 80),
    tono: corta(v?.tono, 12),
    lineas: (Array.isArray(v?.lineas) ? v.lineas : []).slice(0, 30).map((l) => ({
      etiqueta: corta(l?.etiqueta, 80),
      valor: corta(l?.valor, 400),
    })),
    avisos: (Array.isArray(v?.avisos) ? v.avisos : []).slice(0, 10).map((a) => corta(a, 300)),
  };
}

/** Guarda una vuelta: mensajes nuevos, acciones y el historial del modelo */
export async function guardarVuelta(opts: {
  usuario: Usuario;
  conversacionId: string | null;
  totalPrevio: number;
  mensajes: MensajeGuardado[];
  acciones: (MensajeGuardado & { tipo: "accion" } & { args: unknown })[];
  historial: unknown[];
  llamadasPendientes: LlamadaHerramienta[];
  modelo: string;
  primerTexto?: string;
}): Promise<string> {
  const db = getAdminDb();
  const ref = opts.conversacionId
    ? db.collection(COL_CONVERSACIONES).doc(opts.conversacionId)
    : db.collection(COL_CONVERSACIONES).doc();
  const batch = db.batch();
  const ahora = FieldValue.serverTimestamp();

  let historialTxt = JSON.stringify(opts.historial);
  if (historialTxt.length > MAX_HISTORIAL_CHARS) historialTxt = "[]"; // el modelo pierde contexto, el registro no

  const hechas = opts.acciones.filter((a) => a.estado === "hecho").length;
  const resumen: Record<string, unknown> = {
    uid: opts.usuario.uid,
    usuarioNombre: opts.usuario.nombre,
    actualizadoEn: ahora,
    modelo: opts.modelo,
    totalMensajes: FieldValue.increment(opts.mensajes.length),
    accionesHechas: FieldValue.increment(hechas),
  };
  if (!opts.conversacionId) {
    resumen.creadoEn = ahora;
    resumen.titulo = plano(opts.primerTexto || "Conversación", 90);
  }
  const ultimo = [...opts.mensajes].reverse().find((m) => m.tipo === "asistente" || m.tipo === "usuario");
  if (ultimo && "texto" in ultimo) resumen.ultimoTexto = plano(ultimo.texto, 160);
  batch.set(ref, resumen, { merge: true });

  opts.mensajes.forEach((m, i) => {
    const n = opts.totalPrevio + i;
    batch.set(ref.collection("mensajes").doc(String(n).padStart(6, "0")), { ...m, n, fecha: ahora });
  });

  // llamadas pendientes: se recuerdan para guardar los args de la acción cuando se resuelva
  batch.set(ref.collection("privado").doc("estado"), {
    historial: historialTxt,
    pendientes: opts.llamadasPendientes.map((l) => ({ id: l.id, nombre: l.nombre, args: l.args })),
  });

  for (const a of opts.acciones) {
    batch.set(db.collection(COL_ACCIONES_IA).doc(), {
      uid: opts.usuario.uid,
      usuarioNombre: opts.usuario.nombre,
      conversacionId: ref.id,
      nombre: a.nombre,
      titulo: a.propuesta.titulo,
      lineas: a.propuesta.lineas,
      avisos: a.propuesta.avisos,
      estado: a.estado,
      detalle: a.detalle ?? null,
      args: a.args ?? null,
      fecha: ahora,
    });
  }

  await batch.commit();
  return ref.id;
}
