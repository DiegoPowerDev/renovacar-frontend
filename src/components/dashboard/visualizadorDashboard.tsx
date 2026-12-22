"use client";

// Visualizador: cada vehículo avanza por una pista con las estaciones del taller.
// Al elegir uno se ve su recorrido en grande con una tarjeta de detalle por etapa.
import { useEffect, useMemo, useRef, useState } from "react";
import { differenceInCalendarDays, format } from "date-fns";
import { es } from "date-fns/locale";
import {
  Boxes,
  CarFront,
  CheckCircle2,
  CircleAlert,
  Clock,
  Flag,
  MonitorPlay,
  PanelRightOpen,
  Plus,
  Search,
  User,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  AREAS,
  AREA_LABEL,
  PASOS,
  columnaTablero,
  pasosDeOrden,
  resumenFlujo,
  type Area,
  type EstadoPaso,
  type PasoId,
} from "@/lib/flujo";
import type { PiezaId } from "@/lib/piezas";
import { useOrdenesStore, type OrdenTrabajo } from "@/stores/useOrdenesStore";
import { useRegistroStore } from "@/stores/useRegistroStore";
import { useAuthStore } from "@/stores/useAuthStore";
import { PASO_ICON, RESPONSABLE } from "@/components/flujo/pasoMeta";
import OrdenPanel from "@/components/flujo/OrdenPanel";
import DiagramaAuto from "@/components/registro/DiagramaAuto";
import {
  AreaChip,
  Bar,
  Empty,
  EstadoPasoBadge,
  KpiTile,
  LiveDot,
  PlacaBadge,
  btnGhost,
  btnPrimary,
  formatoSoles,
  inputCls,
  stagger,
  useAhora,
} from "@/components/kit";

// Mecánica es un área antigua: no tiene estación propia en la pista
const ESTACIONES = (Object.keys(PASOS) as PasoId[]).filter((p) => p !== "MECANICA");

type Filtro = "TODOS" | Area | "LISTOS" | "ENTREGADOS";

const FILTROS: { id: Filtro; label: string }[] = [
  { id: "TODOS", label: "En taller" },
  ...AREAS.map((a) => ({ id: a as Filtro, label: AREA_LABEL[a] })),
  { id: "LISTOS", label: "Por entregar" },
  { id: "ENTREGADOS", label: "Entregados (7 días)" },
];

/** Color estable por placa para distinguir los autos */
const PALETA = ["#38bdf8", "#f472b6", "#a3e635", "#fbbf24", "#c084fc", "#2dd4bf", "#fb7185", "#60a5fa"];
function colorAuto(placa: string) {
  let h = 0;
  for (const ch of placa) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return PALETA[h % PALETA.length];
}

export function duracion(ms: number) {
  const min = Math.max(0, Math.round(ms / 60000));
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h} h ${min % 60 ? `${min % 60} min` : ""}`.trim();
  const d = Math.floor(h / 24);
  return `${d} d ${h % 24 ? `${h % 24} h` : ""}`.trim();
}

const fmt = (d?: Date | null) => (d ? format(d, "dd MMM HH:mm", { locale: es }) : "—");

/** Fecha de entrega (real si ya se entregó; si no, la prometida y si está atrasada) */
function entregaInfo(o: OrdenTrabajo, ahora: number): { texto: string; tono: "ok" | "atraso" | "pronto" | "nada" } {
  const dia = (d: Date) => format(d, "d MMM", { locale: es });
  if (o.estado === "ENTREGADO" || o.entrega) {
    const f = o.entrega?.fecha;
    return { texto: f ? `Entregado el ${dia(f)}` : "Entregado", tono: "ok" };
  }
  if (!o.fechaPrometida) return { texto: "Sin fecha prometida", tono: "nada" };
  const dias = differenceInCalendarDays(o.fechaPrometida, ahora);
  if (dias < 0) return { texto: `Prometido ${dia(o.fechaPrometida)} · ${-dias} d de atraso`, tono: "atraso" };
  if (dias === 0) return { texto: "Prometido para hoy", tono: "pronto" };
  if (dias === 1) return { texto: "Prometido para mañana", tono: "pronto" };
  return { texto: `Prometido ${dia(o.fechaPrometida)} · faltan ${dias} d`, tono: "ok" };
}
const TONO_ENTREGA = { ok: "text-emerald-300", atraso: "text-rose-300", pronto: "text-amber-300", nada: "text-white/50" } as const;

/** Posición (0..1) del auto en la pista global */
function posicionGlobal(o: OrdenTrabajo) {
  const col = columnaTablero(o);
  if (col === "FINALIZADA") return 1;
  if (col === "CANCELADA") return 0;
  return (ESTACIONES.indexOf(col === "MECANICA" ? "DESARMADO" : col) + 0.5) / ESTACIONES.length;
}

// =====================================================================
// Auto en vista lateral (SVG)
// =====================================================================
function AutoLateral({ color, enMovimiento, className }: { color: string; enMovimiento?: boolean; className?: string }) {
  return (
    <svg viewBox="0 0 64 28" className={cn("overflow-visible", className)} aria-hidden>
      <g className={enMovimiento ? "rv-bob" : undefined}>
        {/* carrocería */}
        <path d="M4 19 L6 12 Q8 10 14 10 L22 4 Q24 3 30 3 L42 3 Q46 3 49 7 L53 11 Q60 12 61 15 L61 19 Q61 21 59 21 L6 21 Q4 21 4 19 Z" fill={color} />
        {/* ventanas */}
        <path d="M24 6 L30 5 L30 10.5 L19 10.5 Z" fill="rgb(9 9 11 / 0.65)" />
        <path d="M32.5 5 L42 5 Q44.5 5 46.5 8 L48 10.5 L32.5 10.5 Z" fill="rgb(9 9 11 / 0.65)" />
        {/* luces */}
        <rect x="58" y="13" width="3" height="2.5" rx="1" fill="#fef3c7" />
        <rect x="4" y="13" width="2" height="2.5" rx="1" fill="#f43f5e" />
        {/* brillo */}
        <path d="M8 13 L56 13" stroke="rgb(255 255 255 / 0.25)" strokeWidth="0.8" />
      </g>
      {[16, 49].map((cx) => (
        <g key={cx} className={enMovimiento ? "rv-spin" : undefined} style={{ transformOrigin: `${cx}px 21px` }}>
          <circle cx={cx} cy={21} r={5.5} fill="#18181b" stroke="rgb(255 255 255 / 0.35)" strokeWidth="1" />
          <circle cx={cx} cy={21} r={2} fill="rgb(255 255 255 / 0.5)" />
          <path d={`M${cx} 16.5 L${cx} 25.5`} stroke="rgb(255 255 255 / 0.25)" strokeWidth="0.8" />
        </g>
      ))}
    </svg>
  );
}

// =====================================================================
// Pantalla
// =====================================================================
export default function VisualizadorDashboard() {
  const ordenes = useOrdenesStore((s) => s.ordenes);
  const { ordenFoco, enfocar, abrir } = useRegistroStore();
  const can = useAuthStore((s) => s.can);
  const ahora = useAhora(60_000);

  const [filtro, setFiltro] = useState<Filtro>("TODOS");
  const [busca, setBusca] = useState("");
  // la selección vive en el store: así otras pantallas (o el registro) abren el visualizador con un vehículo elegido
  const seleccion = ordenFoco;
  const setSeleccion = enfocar;
  const [panel, setPanel] = useState<string | null>(null);

  const enTaller = useMemo(
    () => ordenes.filter((o) => o.estado !== "CANCELADA" && o.estado !== "ENTREGADO"),
    [ordenes],
  );

  const lista = useMemo(() => {
    const semana = ahora - 7 * 86400000;
    let base: OrdenTrabajo[];
    if (filtro === "ENTREGADOS") {
      base = ordenes.filter(
        (o) => o.estado === "ENTREGADO" && (o.entrega?.fecha?.getTime() ?? o.actualizadoEn?.getTime() ?? 0) >= semana,
      );
    } else if (filtro === "LISTOS") {
      base = enTaller.filter((o) => {
        const c = columnaTablero(o);
        return c === "PAGO" || c === "ENTREGA" || c === "FINALIZADA";
      });
    } else if (filtro === "TODOS") {
      base = enTaller;
    } else {
      base = enTaller.filter((o) => columnaTablero(o) === filtro);
    }
    const t = busca.trim().toUpperCase();
    if (t) {
      base = base.filter(
        (o) =>
          o.placa.includes(t) ||
          o.numero.toUpperCase().includes(t) ||
          (o.clienteNombre || "").toUpperCase().includes(t) ||
          `${o.marca ?? ""} ${o.modelo ?? ""}`.toUpperCase().includes(t),
      );
    }
    // los más avanzados arriba
    return [...base].sort((a, b) => posicionGlobal(b) - posicionGlobal(a));
  }, [ordenes, enTaller, filtro, busca, ahora]);

  const conteo = useMemo(() => {
    const c: Partial<Record<PasoId | "FINALIZADA", number>> = {};
    enTaller.forEach((o) => {
      const k = columnaTablero(o);
      if (k !== "CANCELADA") c[k] = (c[k] || 0) + 1;
    });
    return c;
  }, [enTaller]);

  const kpis = useMemo(() => {
    let enProceso = 0;
    let observados = 0;
    let listos = 0;
    enTaller.forEach((o) => {
      const r = resumenFlujo(o);
      if (r.pasos.some((p) => p.estado === "EN_PROCESO")) enProceso++;
      if (r.pasos.some((p) => p.estado === "OBSERVADO")) observados++;
      const c = columnaTablero(o);
      if (c === "ENTREGA" || c === "FINALIZADA") listos++;
    });
    return { enProceso, observados, listos };
  }, [enTaller]);

  const ordenSel = useMemo(() => ordenes.find((o) => o.id === seleccion || o.numero === seleccion) ?? null, [ordenes, seleccion]);

  return (
    <div className="flex flex-col gap-6 p-4 md:p-6 lg:p-8">
      {/* ===== Cabecera ===== */}
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 rv-fade-up">
        <div>
          <div className="flex items-center gap-2 text-emerald-400 text-xs font-medium">
            <LiveDot /> En vivo
          </div>
          <h1 className="text-2xl font-semibold text-white mt-1 flex items-center gap-2">
            <MonitorPlay className="text-brand-300" size={24} /> Visualizador del taller
          </h1>
          <p className="text-sm text-white/65 mt-0.5">Cada vehículo avanza por las estaciones a medida que se aprueban sus etapas.</p>
        </div>
        {can("ordenes.write") && (
          <button type="button" className={btnPrimary} onClick={() => abrir()}>
            <Plus size={16} /> Registrar vehículo
          </button>
        )}
      </header>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiTile index={0} label="Vehículos en taller" value={enTaller.length} icon={<CarFront size={18} />} color="#38bdf8" />
        <KpiTile index={1} label="Trabajándose ahora" value={kpis.enProceso} icon={<Clock size={18} />} color="#fbbf24" />
        <KpiTile index={2} label="Con observaciones" value={kpis.observados} icon={<CircleAlert size={18} />} color="#f43f5e" />
        <KpiTile index={3} label="Listos para entregar" value={kpis.listos} icon={<Flag size={18} />} color="#10b981" />
      </div>

      {/* ===== Recorrido del vehículo elegido ===== */}
      {ordenSel && (
        <RecorridoDetalle
          key={ordenSel.id}
          orden={ordenSel}
          ahora={ahora}
          onCerrar={() => setSeleccion(null)}
          onAbrirFlujo={() => setPanel(ordenSel.id)}
        />
      )}

      {/* ===== Pista general ===== */}
      <section className="rounded-2xl border border-white/10 bg-white/[0.04] overflow-hidden rv-fade-up" style={stagger(3, 80)}>
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 p-4 border-b border-white/[0.09]">
          <div className="flex flex-wrap gap-1.5">
            {FILTROS.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFiltro(f.id)}
                className={cn(
                  "h-8 px-3 rounded-full text-xs border transition-colors",
                  filtro === f.id
                    ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-200"
                    : "bg-white/[0.05] border-white/10 text-white/70 hover:text-white",
                )}
              >
                {f.label}
              </button>
            ))}
          </div>
          <div className="relative lg:w-64">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-white/50" />
            <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Placa, orden o cliente" className={cn(inputCls, "pl-8")} />
          </div>
        </div>

        <div className="overflow-x-auto rv-scroll">
          <div className="min-w-[880px]">
            {/* estaciones */}
            <div className="grid grid-cols-[180px_1fr] border-b border-white/[0.09] bg-zinc-950/60 sticky top-0">
              <div className="px-4 py-3 text-[11px] uppercase tracking-wider text-white/55 self-end">Vehículo</div>
              <div className="grid" style={{ gridTemplateColumns: `repeat(${ESTACIONES.length}, minmax(0, 1fr))` }}>
                {ESTACIONES.map((id) => {
                  const cfg = PASOS[id];
                  const Icon = PASO_ICON[id];
                  const n = conteo[id] || 0;
                  return (
                    <div key={id} className="flex flex-col items-center gap-1 py-3">
                      <div className="relative">
                        <div className="size-8 rounded-lg flex items-center justify-center" style={{ backgroundColor: `${cfg.hex}1f`, color: cfg.hex }}>
                          <Icon size={15} />
                        </div>
                        {n > 0 && (
                          <span
                            key={n}
                            className="absolute -top-1.5 -right-2 min-w-4 h-4 px-1 rounded-full text-[9px] font-bold flex items-center justify-center text-black rv-pop"
                            style={{ backgroundColor: cfg.hex }}
                          >
                            {n}
                          </span>
                        )}
                      </div>
                      <span className="text-[10px] text-white/70">{cfg.label}</span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* carriles */}
            {lista.length === 0 ? (
              <Empty icon={<CarFront size={20} />} title="No hay vehículos en esta vista" hint="Cambia el filtro o registra un vehículo nuevo." />
            ) : (
              <ul>
                {lista.map((o, i) => (
                  <Carril
                    key={o.id}
                    orden={o}
                    index={i}
                    activo={ordenSel?.id === o.id}
                    ahora={ahora}
                    onClick={() => setSeleccion(ordenSel?.id === o.id ? null : o.numero)}
                  />
                ))}
              </ul>
            )}
          </div>
        </div>
      </section>

      <OrdenPanel ordenId={panel} onClose={() => setPanel(null)} />
    </div>
  );
}

// =====================================================================
// Carril de un vehículo en la pista general
// =====================================================================
function Carril({ orden, index, activo, ahora, onClick }: { orden: OrdenTrabajo; index: number; activo: boolean; ahora: number; onClick: () => void }) {
  const ent = entregaInfo(orden, ahora);
  const r = resumenFlujo(orden);
  const pasos = new Set(pasosDeOrden(orden));
  const pos = posicionGlobal(orden);
  const col = columnaTablero(orden);
  const estadoActual: EstadoPaso | null = col === "FINALIZADA" || col === "CANCELADA" ? null : r.pasos.find((p) => p.id === col)?.estado ?? null;
  const moviendo = estadoActual === "EN_PROCESO";
  const observado = estadoActual === "OBSERVADO";
  const color = colorAuto(orden.placa);

  return (
    <li className="rv-fade-up" style={stagger(index, 45)}>
      <button
        type="button"
        onClick={onClick}
        className={cn(
          "w-full grid grid-cols-[180px_1fr] text-left border-b border-white/[0.08] transition-colors",
          activo ? "bg-emerald-500/[0.06]" : "hover:bg-white/[0.05]",
        )}
        aria-pressed={activo}
      >
        <div className="px-4 py-3 min-w-0">
          <div className="flex items-center gap-2">
            <PlacaBadge placa={orden.placa} className="text-[10px]" />
            <span className="text-[11px] text-white/60 tabular-nums">{r.progreso}%</span>
          </div>
          <p className="text-[11px] text-white/65 truncate mt-1">
            {[orden.marca, orden.modelo].filter(Boolean).join(" ") || orden.numero} · {orden.clienteNombre || "—"}
          </p>
          <p className={cn("text-[10px] truncate mt-0.5", TONO_ENTREGA[ent.tono])}>{ent.texto}</p>
        </div>

        <div className="relative h-16">
          {/* carretera */}
          <div className="absolute inset-x-2 top-1/2 -translate-y-1/2 h-6 rounded-full bg-white/[0.06] overflow-hidden">
            <div
              className={cn("absolute inset-y-0 left-0 w-[calc(100%+40px)] flex items-center", moviendo && "rv-road")}
              aria-hidden
            >
              <div className="w-full h-px" style={{ backgroundImage: "repeating-linear-gradient(90deg, rgb(255 255 255 / 0.18) 0 20px, transparent 20px 40px)" }} />
            </div>
            {/* tramo recorrido */}
            <div
              className="absolute inset-y-0 left-0 w-full origin-left rv-grow-from"
              style={{ transform: `scaleX(${pos})`, background: `linear-gradient(90deg, transparent, ${color}33)`, transition: "transform 1s cubic-bezier(0.22,1,0.36,1)" }}
            />
          </div>
          {/* marcas de estaciones */}
          <div className="absolute inset-0 grid px-2" style={{ gridTemplateColumns: `repeat(${ESTACIONES.length}, minmax(0, 1fr))` }}>
            {ESTACIONES.map((id) => {
              const incluido = pasos.has(id);
              const est = r.pasos.find((p) => p.id === id)?.estado;
              return (
                <div key={id} className="flex items-center justify-center">
                  <span
                    className={cn("size-2 rounded-full transition-colors", !incluido && "opacity-20")}
                    style={{
                      backgroundColor:
                        est === "APROBADO" ? "#10b981" : est === "OBSERVADO" ? "#f43f5e" : est === "EN_PROCESO" ? "#fbbf24" : est === "TERMINADO" ? "#38bdf8" : "rgb(255 255 255 / 0.25)",
                    }}
                    title={`${PASOS[id].label}${incluido ? "" : " (no aplica)"}`}
                  />
                </div>
              );
            })}
          </div>
          {/* auto: punto de ancho 0 posicionado con left (translateX de una capa ancha agrandaba el scroll) */}
          <div className="absolute inset-y-0 left-2 right-2 pointer-events-none">
            <div className="absolute inset-y-0 w-0 rv-drive-left" style={{ left: `${pos * 100}%` }}>
              <div className="absolute top-1/2 left-0 -translate-x-1/2 -translate-y-[60%]">
                {observado && <span className="absolute -inset-1 rounded-full bg-rose-500/25 rv-ping" />}
                <AutoLateral color={color} enMovimiento={moviendo} className="relative w-14 h-auto drop-shadow" />
                {col === "FINALIZADA" && (
                  <CheckCircle2 size={14} className="absolute -top-2 -right-2 text-emerald-400 bg-zinc-950 rounded-full rv-pop" />
                )}
              </div>
            </div>
          </div>
        </div>
      </button>
    </li>
  );
}

// =====================================================================
// Recorrido detallado: pista grande + tarjetas por etapa
// =====================================================================
function RecorridoDetalle({
  orden,
  ahora,
  onCerrar,
  onAbrirFlujo,
}: {
  orden: OrdenTrabajo;
  ahora: number;
  onCerrar: () => void;
  onAbrirFlujo: () => void;
}) {
  const verMontos = useAuthStore((s) => s.can)("montos.view");
  const r = resumenFlujo(orden);
  const ids = r.pasos.map((p) => p.id);
  const col = columnaTablero(orden);
  const idx = col === "FINALIZADA" ? ids.length - 1 : Math.max(0, ids.indexOf(col as PasoId));
  const pos = col === "FINALIZADA" ? 1 : (idx + 0.5) / ids.length;
  const estadoActual = r.pasos[idx]?.estado;
  const color = colorAuto(orden.placa);
  const seleccionPiezas = Object.fromEntries(orden.piezas.map((p) => [p.id, p.trabajos])) as Partial<Record<PiezaId, typeof orden.areas>>;
  const total = orden.fechaIngreso ? ahora - orden.fechaIngreso.getTime() : 0;
  const ent = entregaInfo(orden, ahora);
  const ref = useRef<HTMLElement>(null);
  // al elegir un vehículo (aquí o desde otra pantalla) se baja hasta su recorrido
  useEffect(() => {
    ref.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, []);

  return (
    <section ref={ref} className="relative rounded-2xl border border-white/10 bg-zinc-950 overflow-hidden rv-fade-up scroll-mt-4">
      <div
        aria-hidden
        className="absolute inset-0 pointer-events-none"
        style={{ background: `radial-gradient(600px 200px at 0% 0%, ${color}1a, transparent 70%)` }}
      />
      {/* cabecera */}
      <div className="relative flex flex-wrap items-center justify-between gap-3 p-4 md:p-5">
        <div className="flex items-center gap-3 min-w-0">
          <AutoLateral color={color} className="w-16 h-auto shrink-0" />
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <PlacaBadge placa={orden.placa} />
              <span className="text-sm font-semibold text-emerald-400">{orden.numero}</span>
              {orden.areas.map((a) => (
                <AreaChip key={a} area={a} />
              ))}
            </div>
            <p className="text-xs text-white/65 mt-1 truncate">
              {[orden.marca, orden.modelo].filter(Boolean).join(" ")} · {orden.clienteNombre || "—"} · ingresó {fmt(orden.fechaIngreso)}
              {total > 0 && orden.estado !== "ENTREGADO" ? ` · ${duracion(total)} en taller` : ""}
            </p>
            <p className={cn("text-xs font-medium mt-1 flex items-center gap-1.5", TONO_ENTREGA[ent.tono])}>
              <Flag size={12} /> {ent.texto}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" className={btnGhost} onClick={onAbrirFlujo}>
            <PanelRightOpen size={15} /> Aprobar / ver flujo
          </button>
          <button type="button" className={btnGhost} onClick={onCerrar} aria-label="Cerrar recorrido">
            Cerrar
          </button>
        </div>
      </div>

      <div className="relative overflow-x-auto rv-scroll">
        <div style={{ minWidth: `${Math.max(ids.length * 128, 640)}px` }} className="px-4 md:px-5 pb-5">
          {/* pista grande */}
          <div className="relative h-24">
            <div className="absolute inset-x-0 top-[58%] -translate-y-1/2 h-9 rounded-xl bg-white/[0.05] border border-white/[0.09] overflow-hidden">
              <div className={cn("absolute inset-y-0 left-0 w-[calc(100%+40px)] flex items-center", estadoActual === "EN_PROCESO" && "rv-road")}>
                <div className="w-full h-0.5" style={{ backgroundImage: "repeating-linear-gradient(90deg, rgb(255 255 255 / 0.25) 0 20px, transparent 20px 40px)" }} />
              </div>
              <div
                className="absolute inset-y-0 left-0 w-full origin-left rv-grow-from"
                style={{ transform: `scaleX(${pos})`, background: `linear-gradient(90deg, ${color}10, ${color}40)`, transition: "transform 1s cubic-bezier(0.22,1,0.36,1)" }}
              />
            </div>
            {/* nodos */}
            <div className="absolute inset-x-0 top-[58%] -translate-y-1/2 grid" style={{ gridTemplateColumns: `repeat(${ids.length}, minmax(0, 1fr))` }}>
              {r.pasos.map((p, i) => {
                const cfg = PASOS[p.id];
                return (
                  <div key={p.id} className="flex justify-center">
                    <span
                      className="size-4 rounded-full border-2 rv-pop"
                      style={{
                        ...stagger(i, 60),
                        borderColor: cfg.hex,
                        backgroundColor: p.estado === "APROBADO" ? cfg.hex : "#09090b",
                      }}
                    />
                  </div>
                );
              })}
            </div>
            {/* auto */}
            <div className="absolute inset-0 pointer-events-none">
              {/* ancho 0 + left: moverlo con translateX de una capa a todo el ancho agrandaba el scroll horizontal */}
              <div className="absolute inset-y-0 w-0 rv-drive-left" style={{ left: `${pos * 100}%` }}>
                <div className="absolute left-0 top-[58%] -translate-x-1/2 -translate-y-[85%]">
                  {estadoActual === "OBSERVADO" && <span className="absolute -inset-2 rounded-full bg-rose-500/25 rv-ping" />}
                  <AutoLateral color={color} enMovimiento={estadoActual === "EN_PROCESO"} className="relative w-24 h-auto drop-shadow-lg" />
                </div>
              </div>
            </div>
          </div>

          {/* tarjetas por etapa */}
          <div className="grid gap-2 mt-2" style={{ gridTemplateColumns: `repeat(${ids.length}, minmax(0, 1fr))` }}>
            {r.pasos.map((p, i) => (
              <TarjetaEtapa key={p.id} orden={orden} paso={p.id} estado={p.estado} desbloqueado={p.desbloqueado} actual={i === idx && col !== "FINALIZADA"} ahora={ahora} index={i} />
            ))}
          </div>
        </div>
      </div>

      {/* extras: piezas, materiales y pagos */}
      <div className="relative grid gap-3 md:grid-cols-3 px-4 md:px-5 pb-5">
        <div className="rounded-xl border border-white/10 bg-white/[0.04] p-3 flex gap-3 rv-fade-up" style={stagger(1, 80)}>
          <div className="w-20 shrink-0">
            <DiagramaAuto seleccion={seleccionPiezas} etiquetas={false} />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] uppercase tracking-wider text-white/60 mb-1.5">Piezas ({orden.piezas.length})</p>
            {orden.piezas.length ? (
              <ul className="text-xs text-white/80 flex flex-col gap-0.5">
                {orden.piezas.slice(0, 8).map((pz) => (
                  <li key={pz.id} className="truncate">
                    {pz.nombre} <span className="text-white/55">· {pz.trabajos.map((t) => AREA_LABEL[t]).join(" + ")}</span>
                  </li>
                ))}
                {orden.piezas.length > 8 && <li className="text-white/55">+{orden.piezas.length - 8} más</li>}
              </ul>
            ) : (
              <p className="text-xs text-white/55">No se registraron piezas.</p>
            )}
          </div>
        </div>
        <div className="rounded-xl border border-white/10 bg-white/[0.04] p-3 rv-fade-up" style={stagger(2, 80)}>
          <p className="text-[11px] uppercase tracking-wider text-white/60 mb-1.5 flex items-center gap-1.5">
            <Boxes size={12} /> Material asignado
          </p>
          {orden.materialesAsignados.length ? (
            <ul className="text-xs text-white/80 flex flex-col gap-0.5">
              {orden.materialesAsignados.map((m) => (
                <li key={`${m.materialId}-${m.tecnicoUid ?? ""}`} className="flex justify-between gap-2">
                  <span className="truncate">{m.nombre}</span>
                  <span className="text-white/65 shrink-0">
                    {m.cantidad} {m.unidad}
                    {m.tecnicoNombre ? ` → ${m.tecnicoNombre}` : ""}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-white/55">Sin material asignado al ingreso (el consumo por receta aparece en cada etapa).</p>
          )}
        </div>
        {verMontos && (
        <div className="rounded-xl border border-white/10 bg-white/[0.04] p-3 rv-fade-up" style={stagger(3, 80)}>
          <p className="text-[11px] uppercase tracking-wider text-white/60 mb-1.5">Pagos</p>
          {orden.total > 0 ? (
            <>
              <div className="flex items-baseline justify-between">
                <span className="text-lg font-semibold text-white">{formatoSoles(orden.totalPagado)}</span>
                <span className="text-xs text-white/65">de {formatoSoles(orden.total)}</span>
              </div>
              <Bar value={(orden.totalPagado / orden.total) * 100} color="#2dd4bf" className="mt-2" />
              <p className={cn("text-xs mt-2", orden.saldoPendiente > 0 ? "text-amber-300" : "text-emerald-300")}>
                {orden.saldoPendiente > 0 ? `Saldo pendiente ${formatoSoles(orden.saldoPendiente)}` : "Pagado por completo"}
              </p>
            </>
          ) : (
            <p className="text-xs text-white/55">Aún sin cotizar.</p>
          )}
        </div>
        )}
      </div>
    </section>
  );
}

function TarjetaEtapa({
  orden,
  paso,
  estado,
  desbloqueado,
  actual,
  ahora,
  index,
}: {
  orden: OrdenTrabajo;
  paso: PasoId;
  estado: EstadoPaso;
  desbloqueado: boolean;
  actual: boolean;
  ahora: number;
  index: number;
}) {
  const cfg = PASOS[paso];
  const Icon = PASO_ICON[paso];
  const reg = orden.flujo?.[paso];
  const tiempo =
    reg?.inicio && reg?.fin
      ? `Duró ${duracion(reg.fin.getTime() - reg.inicio.getTime())}`
      : reg?.inicio && estado === "EN_PROCESO"
        ? `Lleva ${duracion(ahora - reg.inicio.getTime())}`
        : null;

  return (
    <div
      className={cn(
        "relative rounded-xl border p-3 flex flex-col gap-2 min-h-[150px] rv-fade-up transition-colors",
        actual ? "bg-white/[0.06]" : "bg-white/[0.04]",
        !desbloqueado && estado === "PENDIENTE" && "opacity-55",
      )}
      style={{ ...stagger(index, 70), borderColor: actual ? `${cfg.hex}88` : "rgb(255 255 255 / 0.08)" }}
    >
      {actual && <span aria-hidden className="absolute inset-x-3 top-0 h-0.5 rounded-full" style={{ backgroundColor: cfg.hex }} />}
      <div className="flex items-center gap-2">
        <div className="size-7 rounded-lg flex items-center justify-center shrink-0" style={{ backgroundColor: `${cfg.hex}1f`, color: cfg.hex }}>
          <Icon size={14} />
        </div>
        <p className="text-xs font-semibold text-white truncate">{cfg.label}</p>
      </div>
      <EstadoPasoBadge estado={estado} />
      <div className="text-[11px] text-white/65 flex flex-col gap-0.5">
        {reg?.porNombre ? (
          <span className="flex items-center gap-1 truncate">
            <User size={11} className="shrink-0" /> {reg.porNombre}
          </span>
        ) : (
          <span className="truncate">{RESPONSABLE[cfg.permiso] ?? "—"}</span>
        )}
        {reg?.fin ? <span>{fmt(reg.fin)}</span> : reg?.inicio ? <span>Inició {fmt(reg.inicio)}</span> : null}
        {tiempo && <span className="text-white/75">{tiempo}</span>}
        {!desbloqueado && estado === "PENDIENTE" && <span className="text-white/55">En espera</span>}
      </div>
      {reg?.nota && <p className={cn("text-[11px] leading-snug line-clamp-3", estado === "OBSERVADO" ? "text-rose-300" : "text-white/75")}>“{reg.nota}”</p>}
      {reg?.consumo && reg.consumo.length > 0 && (
        <div className="flex flex-wrap gap-1 mt-auto">
          {reg.consumo.slice(0, 3).map((c) => (
            <span key={c.materialId} className="text-[9px] px-1.5 py-0.5 rounded bg-white/[0.07] border border-white/10 text-white/75 truncate max-w-full">
              {c.cantidad} {c.unidad} {c.nombre}
            </span>
          ))}
          {reg.consumo.length > 3 && <span className="text-[9px] text-white/55">+{reg.consumo.length - 3}</span>}
        </div>
      )}
      {paso === "PAGO" && orden.total > 0 && (
        <Bar value={(orden.totalPagado / orden.total) * 100} color="#2dd4bf" className="mt-auto" />
      )}
    </div>
  );
}
