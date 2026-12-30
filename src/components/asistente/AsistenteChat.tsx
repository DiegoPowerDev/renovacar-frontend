"use client";

// Asistente con IA: panel de chat flotante. Responde con datos reales
// (herramientas) y propone acciones que el usuario confirma con una tarjeta.
import { Fragment, useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import HistorialAsistente from "@/components/asistente/HistorialAsistente";
import {
  ArrowLeft,
  Ban,
  Bot,
  Check,
  CheckCircle2,
  CircleAlert,
  Eye,
  History,
  Loader2,
  MessageSquarePlus,
  SendHorizontal,
  Sparkles,
  TriangleAlert,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { stagger } from "@/components/kit";
import { useAuthStore, type Permission } from "@/stores/useAuthStore";
import { useAsistenteStore, type MensajeChat } from "@/stores/useAsistenteStore";
import { ETIQUETA_HERRAMIENTA } from "@/lib/asistente/ejecutor";

const SUGERENCIAS: { texto: string; permiso: Permission }[] = [
  { texto: "¿Cómo va el taller hoy?", permiso: "stats.view" },
  { texto: "¿Quiénes tienen cuenta y con qué roles?", permiso: "users.manage" },
  { texto: "¿Qué destajos están por autorizar?", permiso: "destajos.pagar" },
  { texto: "¿Cuántos vehículos llegaron por marketing este mes?", permiso: "marketing.view" },
  { texto: "¿Qué órdenes están atrasadas u observadas?", permiso: "stats.view" },
  { texto: "¿Cuánto ingresó esta semana y en qué se gastó?", permiso: "caja.view" },
  { texto: "¿Quiénes tienen saldo pendiente?", permiso: "caja.view" },
  { texto: "¿Qué materiales están por acabarse?", permiso: "almacen.view" },
  { texto: "¿Qué material se entregó hoy y a quién?", permiso: "materiales.asignar" },
  { texto: "¿Cuánto me queda de mi cuota de materiales?", permiso: "tecnico.panel" },
];

const TONO: Record<string, { borde: string; texto: string; fondo: string; boton: string }> = {
  emerald: { borde: "border-emerald-500/30", texto: "text-emerald-300", fondo: "bg-emerald-500/[0.06]", boton: "bg-emerald-500 hover:bg-emerald-400" },
  sky: { borde: "border-sky-500/30", texto: "text-sky-300", fondo: "bg-sky-500/[0.06]", boton: "bg-sky-400 hover:bg-sky-300" },
  amber: { borde: "border-amber-500/30", texto: "text-amber-300", fondo: "bg-amber-500/[0.06]", boton: "bg-amber-400 hover:bg-amber-300" },
  rose: { borde: "border-rose-500/30", texto: "text-rose-300", fondo: "bg-rose-500/[0.06]", boton: "bg-rose-400 hover:bg-rose-300" },
  violet: { borde: "border-violet-500/30", texto: "text-violet-300", fondo: "bg-violet-500/[0.06]", boton: "bg-violet-400 hover:bg-violet-300" },
};

// =====================================================================
// Contenedor: botón flotante + panel
// =====================================================================
export default function AsistenteChat() {
  const abierto = useAsistenteStore((s) => s.abierto);
  const alternar = useAsistenteStore((s) => s.alternar);
  const cerrar = useAsistenteStore((s) => s.cerrar);
  const nueva = useAsistenteStore((s) => s.nueva);
  const uidChat = useAsistenteStore((s) => s._uid);
  const uid = useAuthStore((s) => s.user?.uid ?? null);

  // Otra cuenta: conversación limpia y cerrada
  useEffect(() => {
    if (uidChat && uid !== uidChat) {
      nueva();
      cerrar();
    }
  }, [uid, uidChat, nueva, cerrar]);

  // Ctrl/⌘ + J abre o cierra
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "j") {
        e.preventDefault();
        alternar();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [alternar]);

  return (
    <>
      {!abierto && (
        <button
          type="button"
          onClick={alternar}
          title="Asistente (Ctrl+J)"
          aria-label="Abrir asistente"
          data-tour="asistente"
          className="group fixed bottom-5 right-5 z-30 h-14 w-14 rounded-2xl rv-pop"
        >
          <span aria-hidden className="absolute inset-0 rounded-2xl bg-brand-400/30 rv-ping" />
          <span className="relative flex h-full w-full items-center justify-center rounded-2xl border border-brand-400/40 bg-zinc-900 text-brand-300 shadow-lg shadow-black/50 transition group-hover:-translate-y-0.5 group-hover:border-brand-300/70 group-hover:text-brand-200 group-active:scale-95">
            <Sparkles className="h-6 w-6 transition-transform group-hover:rotate-12" />
          </span>
        </button>
      )}
      {abierto && <Panel />}
    </>
  );
}

// =====================================================================
// Panel
// =====================================================================
function Panel() {
  const { mensajes, pensando, cargando, modelo, cerrar, nueva, enviar, _lote, vista, verHistorial, soloLectura } =
    useAsistenteStore();
  const enHistorial = vista === "historial";
  const can = useAuthStore((s) => s.can);
  const nombre = useAuthStore((s) => s.profile?.nombre || "");
  const [texto, setTexto] = useState("");
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const esperandoConfirmacion = !!_lote;
  const bloqueado = pensando || esperandoConfirmacion || cargando || !!soloLectura;

  useEffect(() => {
    if (!enHistorial) inputRef.current?.focus();
  }, [enHistorial]);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, [mensajes.length, pensando]);

  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== "Escape") return;
      // Esc en el historial vuelve al chat; en el chat cierra el panel
      if (useAsistenteStore.getState().vista === "historial") verHistorial(false);
      else cerrar();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [cerrar, verHistorial]);

  const mandar = (t = texto) => {
    if (!t.trim() || bloqueado) return;
    setTexto("");
    void enviar(t);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      mandar();
    }
  };

  const sugerencias = SUGERENCIAS.filter((s) => can(s.permiso)).slice(0, 4);

  return (
    <section
      role="dialog"
      aria-label="Asistente"
      className="fixed z-[55] inset-0 sm:inset-auto sm:bottom-5 sm:right-5 sm:w-[420px] sm:h-[min(680px,calc(100dvh-2.5rem))] flex flex-col overflow-hidden sm:rounded-2xl border border-white/10 bg-zinc-950 shadow-2xl shadow-black/70 rv-slide-in-right"
    >
      {/* Cabecera */}
      <header className="relative flex items-center gap-3 px-4 h-14 border-b border-white/[0.1] bg-zinc-900/80 shrink-0">
        <div className="relative h-9 w-9 rounded-xl bg-brand-500/20 border border-brand-400/30 flex items-center justify-center text-brand-300">
          <Sparkles className={cn("h-4.5 w-4.5", pensando && "rv-spin")} />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold leading-tight">{enHistorial ? "Historial" : "Asistente Renova"}</p>
          <p className="text-[11px] text-white/60 truncate">
            {enHistorial
              ? "Conversaciones y cambios hechos con la IA"
              : pensando
                ? "Pensando…"
                : esperandoConfirmacion
                  ? "Esperando tu confirmación"
                  : modelo
                    ? `Gemini · ${modelo}`
                    : "Consulta datos y registra acciones"}
          </p>
        </div>
        <button
          type="button"
          onClick={() => verHistorial(!enHistorial)}
          disabled={!enHistorial && (pensando || esperandoConfirmacion)}
          title={enHistorial ? "Volver al chat" : "Historial"}
          aria-label={enHistorial ? "Volver al chat" : "Ver historial"}
          aria-pressed={enHistorial}
          className={cn(
            "h-8 w-8 rounded-lg flex items-center justify-center transition disabled:opacity-30 disabled:pointer-events-none",
            enHistorial ? "bg-brand-500/20 text-brand-200" : "text-white/65 hover:text-white hover:bg-white/10",
          )}
        >
          {enHistorial ? <ArrowLeft className="h-4 w-4" /> : <History className="h-4 w-4" />}
        </button>
        <button
          type="button"
          onClick={nueva}
          disabled={(!mensajes.length && !enHistorial) || (pensando && !soloLectura)}
          title="Nueva conversación"
          aria-label="Nueva conversación"
          className="h-8 w-8 rounded-lg flex items-center justify-center text-white/65 hover:text-white hover:bg-white/10 transition disabled:opacity-30 disabled:pointer-events-none"
        >
          <MessageSquarePlus className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={cerrar}
          title="Cerrar (Esc)"
          aria-label="Cerrar asistente"
          className="h-8 w-8 rounded-lg flex items-center justify-center text-white/65 hover:text-white hover:bg-white/10 transition"
        >
          <X className="h-4 w-4" />
        </button>
        {pensando && (
          <div className="absolute inset-x-0 bottom-0 h-px overflow-hidden">
            <div className="h-full w-1/3 bg-brand-400" style={{ animation: "rv-slide-load 1.1s ease-in-out infinite" }} />
          </div>
        )}
      </header>

      {enHistorial ? (
        <HistorialAsistente />
      ) : (
      <>
      {soloLectura && (
        <div className="shrink-0 flex items-center gap-2 px-4 py-2 border-b border-sky-500/20 bg-sky-500/[0.07] text-[12px] text-sky-200 rv-fade-in">
          <Eye className="h-3.5 w-3.5 shrink-0" />
          Conversación de <strong className="font-semibold">{soloLectura.nombre}</strong> · solo lectura
        </div>
      )}
      {/* Mensajes */}
      <div ref={scrollRef} aria-live="polite" className="flex-1 overflow-y-auto rv-scroll px-4 py-4 space-y-3">
        {cargando ? (
          <div className="h-full flex items-center justify-center gap-2 text-sm text-white/60">
            <Loader2 className="h-4 w-4 rv-spin" /> Cargando conversación…
          </div>
        ) : mensajes.length === 0 ? (
          <Bienvenida nombre={nombre} sugerencias={sugerencias.map((s) => s.texto)} onElegir={mandar} />
        ) : (
          mensajes.map((m) => <Mensaje key={m.id} m={m} />)
        )}
        {pensando && <Escribiendo />}
      </div>

      {/* Entrada */}
      <footer className="shrink-0 border-t border-white/[0.1] bg-zinc-900/60 p-3">
        {esperandoConfirmacion && (
          <p className="mb-2 flex items-center gap-1.5 text-[11px] text-amber-300/80 rv-fade-in">
            <TriangleAlert className="h-3.5 w-3.5" /> Confirma o cancela la acción de arriba para continuar.
          </p>
        )}
        <div className="flex items-end gap-2 rounded-xl border border-white/10 bg-white/[0.06] px-3 py-2 focus-within:border-brand-400/70 transition-colors">
          <textarea
            ref={inputRef}
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            onKeyDown={onKeyDown}
            rows={1}
            maxLength={4000}
            disabled={!!soloLectura}
            placeholder={
              soloLectura
                ? "Solo lectura"
                : esperandoConfirmacion
                  ? "Esperando confirmación…"
                  : "Pregunta o pide algo…"
            }
            aria-label="Mensaje para el asistente"
            className="flex-1 resize-none bg-transparent text-sm text-white placeholder:text-white/40 outline-none max-h-32 field-sizing-content py-1"
          />
          <button
            type="button"
            onClick={() => mandar()}
            disabled={!texto.trim() || bloqueado}
            aria-label="Enviar"
            className="h-8 w-8 shrink-0 rounded-lg bg-brand-600 text-white flex items-center justify-center hover:bg-brand-500 active:scale-95 transition disabled:opacity-30 disabled:pointer-events-none"
          >
            {pensando ? <Loader2 className="h-4 w-4 rv-spin" /> : <SendHorizontal className="h-4 w-4" />}
          </button>
        </div>
        <p className="mt-1.5 text-[10px] text-white/50 text-center">
          La IA puede equivocarse. Toda acción pide tu confirmación y queda en tu historial.
        </p>
      </footer>
      </>
      )}
    </section>
  );
}

function Bienvenida({
  nombre,
  sugerencias,
  onElegir,
}: {
  nombre: string;
  sugerencias: string[];
  onElegir: (t: string) => void;
}) {
  return (
    <div className="h-full flex flex-col items-center justify-center text-center px-2 py-6">
      <div className="relative mb-4 rv-pop">
        <div aria-hidden className="absolute -inset-3 rounded-3xl bg-brand-500/15 rv-breathe" />
        <div className="relative h-14 w-14 rounded-2xl bg-brand-500/20 border border-brand-400/30 flex items-center justify-center text-brand-300">
          <Bot className="h-7 w-7" />
        </div>
      </div>
      <p className="text-base font-semibold rv-fade-up">Hola{nombre ? `, ${nombre.split(" ")[0]}` : ""}</p>
      <p className="mt-1 text-sm text-white/65 max-w-xs rv-fade-up" style={stagger(1, 60)}>
        Pregúntame por vehículos, pagos, caja o almacén. También puedo registrar pagos, aprobar pasos o entregar
        material, siempre con tu confirmación.
      </p>
      <div className="mt-5 w-full grid gap-2">
        {sugerencias.map((s, i) => (
          <button
            key={s}
            type="button"
            onClick={() => onElegir(s)}
            style={stagger(i + 2, 60)}
            className="rv-fade-up text-left text-sm rounded-xl border border-white/10 bg-white/[0.05] px-3 py-2.5 text-white/85 hover:bg-white/[0.07] hover:text-white hover:border-brand-400/50 transition"
          >
            {s}
          </button>
        ))}
      </div>
    </div>
  );
}

function Escribiendo() {
  return (
    <div className="flex items-center gap-1.5 pl-1 py-1 rv-fade-in" aria-label="El asistente está escribiendo">
      {[0, 1, 2].map((i) => (
        <span
          key={i}
          className="h-1.5 w-1.5 rounded-full bg-brand-300 rv-bob"
          style={{ animationDelay: `${i * 140}ms` }}
        />
      ))}
    </div>
  );
}

// =====================================================================
// Mensajes
// =====================================================================
function Mensaje({ m }: { m: MensajeChat }) {
  switch (m.tipo) {
    case "usuario":
      return (
        <div className="flex justify-end rv-fade-up">
          <div className="max-w-[85%] rounded-2xl rounded-br-md bg-brand-600 text-white px-3.5 py-2 text-sm whitespace-pre-wrap break-words">
            {m.texto}
          </div>
        </div>
      );
    case "asistente":
      return (
        <div className="flex gap-2 rv-fade-up">
          <div className="mt-0.5 h-6 w-6 shrink-0 rounded-lg bg-brand-500/20 border border-brand-400/25 flex items-center justify-center text-brand-300">
            <Sparkles className="h-3 w-3" />
          </div>
          <div className="min-w-0 flex-1 text-sm text-white/85 leading-relaxed">
            <Markdown texto={m.texto} />
          </div>
        </div>
      );
    case "consulta":
      return (
        <div className="pl-8 rv-fade-in">
          <span
            title={m.detalle ?? undefined}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px]",
              m.ok ? "border-white/10 bg-white/[0.05] text-white/65" : "border-rose-500/25 bg-rose-500/[0.06] text-rose-300/80",
            )}
          >
            {m.ok ? <Check className="h-3 w-3 text-emerald-400" /> : <CircleAlert className="h-3 w-3" />}
            {ETIQUETA_HERRAMIENTA[m.nombre] ?? m.nombre}
            {!m.ok && m.detalle ? ` · ${m.detalle}` : ""}
          </span>
        </div>
      );
    case "accion":
      return <TarjetaAccion m={m} />;
    case "error":
      return (
        <div className="flex items-start gap-2 rounded-xl border border-rose-500/25 bg-rose-500/[0.07] px-3 py-2 text-sm text-rose-200 rv-fade-up">
          <CircleAlert className="h-4 w-4 mt-0.5 shrink-0" />
          <span>{m.texto}</span>
        </div>
      );
  }
}

function TarjetaAccion({ m }: { m: Extract<MensajeChat, { tipo: "accion" }> }) {
  const confirmar = useAsistenteStore((s) => s.confirmar);
  const cancelar = useAsistenteStore((s) => s.cancelar);
  const t = TONO[m.propuesta.tono] ?? TONO.emerald;
  const pendiente = m.estado === "pendiente";

  return (
    <div
      className={cn(
        "ml-8 rounded-xl border overflow-hidden rv-pop transition-opacity",
        t.borde,
        t.fondo,
        (m.estado === "cancelado" || m.estado === "error") && "opacity-70",
      )}
    >
      <div className="flex items-center gap-2 px-3 py-2 border-b border-white/[0.09]">
        <span className={cn("text-[11px] font-semibold uppercase tracking-wide", t.texto)}>{m.propuesta.titulo}</span>
        <span className="ml-auto">
          <EstadoAccionBadge estado={m.estado} />
        </span>
      </div>
      <dl className="px-3 py-2 space-y-1">
        {m.propuesta.lineas.map((l, i) => (
          <div key={i} className="flex gap-3 text-[13px] rv-fade-in" style={stagger(i, 30)}>
            <dt className="w-28 shrink-0 text-white/60 truncate" title={l.etiqueta}>
              {l.etiqueta}
            </dt>
            <dd className="min-w-0 flex-1 text-white/85 break-words">{l.valor}</dd>
          </div>
        ))}
      </dl>
      {m.propuesta.avisos.length > 0 && (
        <ul className="px-3 pb-2 space-y-1">
          {m.propuesta.avisos.map((a, i) => (
            <li key={i} className="flex gap-1.5 text-[12px] text-amber-300/85">
              <TriangleAlert className="h-3.5 w-3.5 mt-0.5 shrink-0" />
              {a}
            </li>
          ))}
        </ul>
      )}
      {m.estado === "error" && m.detalle && (
        <p className="px-3 pb-2 text-[12px] text-rose-300">{m.detalle}</p>
      )}
      {(pendiente || m.estado === "ejecutando") && (
        <div className="flex gap-2 px-3 pb-3 pt-1">
          <button
            type="button"
            onClick={() => void confirmar(m.id)}
            disabled={!pendiente}
            className={cn(
              "flex-1 inline-flex items-center justify-center gap-1.5 h-8 rounded-lg text-black text-sm font-semibold active:scale-[0.98] transition disabled:opacity-60",
              t.boton,
            )}
          >
            {m.estado === "ejecutando" ? <Loader2 className="h-4 w-4 rv-spin" /> : <Check className="h-4 w-4" />}
            {m.estado === "ejecutando" ? "Guardando…" : "Confirmar"}
          </button>
          <button
            type="button"
            onClick={() => cancelar(m.id)}
            disabled={!pendiente}
            className="inline-flex items-center justify-center gap-1.5 h-8 px-3 rounded-lg border border-white/10 bg-white/[0.07] text-white/80 text-sm hover:bg-white/10 hover:text-white transition disabled:opacity-40"
          >
            Cancelar
          </button>
        </div>
      )}
    </div>
  );
}

function EstadoAccionBadge({ estado }: { estado: Extract<MensajeChat, { tipo: "accion" }>["estado"] }) {
  const map: Record<typeof estado, { txt: string; cls: string; icon: ReactNode }> = {
    pendiente: { txt: "Por confirmar", cls: "text-amber-300", icon: <span className="h-1.5 w-1.5 rounded-full bg-amber-400 rv-breathe" /> },
    ejecutando: { txt: "Guardando", cls: "text-white/75", icon: <Loader2 className="h-3 w-3 rv-spin" /> },
    hecho: { txt: "Guardado", cls: "text-emerald-300", icon: <CheckCircle2 className="h-3.5 w-3.5" /> },
    cancelado: { txt: "Cancelado", cls: "text-white/65", icon: <Ban className="h-3 w-3" /> },
    error: { txt: "No se guardó", cls: "text-rose-300", icon: <CircleAlert className="h-3.5 w-3.5" /> },
  };
  const e = map[estado];
  return (
    <span key={estado} className={cn("inline-flex items-center gap-1 text-[11px] rv-fade-in", e.cls)}>
      {e.icon}
      {e.txt}
    </span>
  );
}

// =====================================================================
// Markdown mínimo y seguro (sin HTML): párrafos, listas, tablas, negrita, código
// =====================================================================
function Inline({ texto }: { texto: string }) {
  const partes = texto.split(/(\*\*[^*]+\*\*|`[^`]+`|\*[^*\s][^*]*\*)/g);
  return (
    <>
      {partes.map((p, i) => {
        if (p.startsWith("**") && p.endsWith("**") && p.length > 4)
          return (
            <strong key={i} className="font-semibold text-white">
              {p.slice(2, -2)}
            </strong>
          );
        if (p.startsWith("`") && p.endsWith("`") && p.length > 2)
          return (
            <code key={i} className="rounded bg-white/10 px-1 py-px text-[12px] text-brand-200">
              {p.slice(1, -1)}
            </code>
          );
        if (p.startsWith("*") && p.endsWith("*") && p.length > 2)
          return (
            <em key={i} className="text-white/80">
              {p.slice(1, -1)}
            </em>
          );
        return <Fragment key={i}>{p}</Fragment>;
      })}
    </>
  );
}

type Bloque =
  | { tipo: "p"; lineas: string[] }
  | { tipo: "ul" | "ol"; items: string[] }
  | { tipo: "tabla"; filas: string[][] }
  | { tipo: "h"; texto: string }
  | { tipo: "hr" };

function parsear(texto: string): Bloque[] {
  const bloques: Bloque[] = [];
  const celdas = (l: string) =>
    l
      .trim()
      .replace(/^\|/, "")
      .replace(/\|$/, "")
      .split("|")
      .map((c) => c.trim());
  for (const cruda of texto.replace(/\r/g, "").split("\n")) {
    const l = cruda.trimEnd();
    const ultimo = bloques[bloques.length - 1];
    if (!l.trim()) {
      bloques.push({ tipo: "p", lineas: [] });
      continue;
    }
    if (/^\s*([-*_])\1{2,}\s*$/.test(l)) {
      bloques.push({ tipo: "hr" });
      continue;
    }
    if (/^\s*\|.*\|\s*$/.test(l)) {
      if (/^\s*\|?[\s:|-]+\|?\s*$/.test(l) && l.includes("-")) continue; // separador
      if (ultimo?.tipo === "tabla") ultimo.filas.push(celdas(l));
      else bloques.push({ tipo: "tabla", filas: [celdas(l)] });
      continue;
    }
    const ul = l.match(/^\s*[-*•]\s+(.*)$/);
    if (ul) {
      if (ultimo?.tipo === "ul") ultimo.items.push(ul[1]);
      else bloques.push({ tipo: "ul", items: [ul[1]] });
      continue;
    }
    const ol = l.match(/^\s*\d+[.)]\s+(.*)$/);
    if (ol) {
      if (ultimo?.tipo === "ol") ultimo.items.push(ol[1]);
      else bloques.push({ tipo: "ol", items: [ol[1]] });
      continue;
    }
    const h = l.match(/^#{1,6}\s+(.*)$/);
    if (h) {
      bloques.push({ tipo: "h", texto: h[1] });
      continue;
    }
    if (ultimo?.tipo === "p") ultimo.lineas.push(l);
    else bloques.push({ tipo: "p", lineas: [l] });
  }
  return bloques.filter((b) => b.tipo !== "p" || b.lineas.length);
}

function Markdown({ texto }: { texto: string }) {
  const bloques = parsear(texto);
  return (
    <div className="space-y-2">
      {bloques.map((b, i) => {
        switch (b.tipo) {
          case "hr":
            return <hr key={i} className="border-white/10" />;
          case "h":
            return (
              <p key={i} className="font-semibold text-white">
                <Inline texto={b.texto} />
              </p>
            );
          case "p":
            return (
              <p key={i} className="whitespace-pre-wrap break-words">
                {b.lineas.map((l, j) => (
                  <Fragment key={j}>
                    {j > 0 && <br />}
                    <Inline texto={l} />
                  </Fragment>
                ))}
              </p>
            );
          case "ul":
          case "ol": {
            const Tag = b.tipo;
            return (
              <Tag key={i} className={cn("space-y-0.5 pl-4", b.tipo === "ul" ? "list-disc" : "list-decimal", "marker:text-brand-300/80")}>
                {b.items.map((it, j) => (
                  <li key={j} className="break-words">
                    <Inline texto={it} />
                  </li>
                ))}
              </Tag>
            );
          }
          case "tabla": {
            const [cab, ...filas] = b.filas;
            return (
              <div key={i} className="overflow-x-auto rv-scroll rounded-lg border border-white/10">
                <table className="w-full text-[12px]">
                  <thead className="bg-white/[0.05] text-white/75">
                    <tr>
                      {cab.map((c, j) => (
                        <th key={j} className="px-2 py-1.5 text-left font-medium whitespace-nowrap">
                          <Inline texto={c} />
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {filas.map((f, j) => (
                      <tr key={j} className="border-t border-white/[0.09]">
                        {f.map((c, k) => (
                          <td key={k} className="px-2 py-1.5 whitespace-nowrap text-white/85">
                            <Inline texto={c} />
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
          }
        }
      })}
    </div>
  );
}
