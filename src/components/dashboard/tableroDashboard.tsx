"use client";

import { useMemo, useRef, useState } from "react";
import { differenceInCalendarDays } from "date-fns";
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  Search,
  SquareKanban,
  UserCheck,
  Plus,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  AREAS,
  AREA_LABEL,
  PASOS,
  columnaTablero,
  estadoPaso,
  puedeActuar,
  resumenFlujo,
  type Area,
  type PasoId,
} from "@/lib/flujo";
import { useOrdenesStore, type OrdenTrabajo } from "@/stores/useOrdenesStore";
import { useAuthStore } from "@/stores/useAuthStore";
import {
  AnimatedNumber,
  AreaChip,
  Empty,
  FlujoSegmentos,
  LiveDot,
  PlacaBadge,
  btnPrimary,
  formatoSoles,
  inputCls,
  stagger,
  useAhora,
} from "@/components/kit";
import OrdenPanel from "@/components/flujo/OrdenPanel";
import { useRegistroStore } from "@/stores/useRegistroStore";
import { PASO_ICON } from "@/components/flujo/pasoMeta";

type Columna = PasoId | "FINALIZADA";

const COLUMNAS: { id: Columna; label: string; hex: string }[] = [
  { id: "RECEPCION", label: "Recepción", hex: PASOS.RECEPCION.hex },
  { id: "COTIZACION", label: "Cotización", hex: PASOS.COTIZACION.hex },
  { id: "MECANICA", label: "Mecánica", hex: PASOS.MECANICA.hex },
  ...AREAS.map((a) => ({ id: a as Columna, label: AREA_LABEL[a], hex: PASOS[a].hex })),
  { id: "CALIDAD", label: "Calidad", hex: PASOS.CALIDAD.hex },
  { id: "PAGO", label: "Pago", hex: PASOS.PAGO.hex },
  { id: "ENTREGA", label: "Por entregar", hex: PASOS.ENTREGA.hex },
  { id: "FINALIZADA", label: "Entregadas (7 días)", hex: "#64748b" },
];


function TarjetaOrden({
  o,
  index,
  mia,
  onOpen,
}: {
  o: OrdenTrabajo;
  index: number;
  mia: boolean;
  onOpen: () => void;
}) {
  const verMontos = useAuthStore((s) => s.can)("montos.view");
  const r = resumenFlujo(o);
  const dias = o.fechaIngreso ? differenceInCalendarDays(new Date(), o.fechaIngreso) : 0;
  const atrasada = !!o.fechaPrometida && !o.entrega && o.fechaPrometida < new Date();
  const observada = r.pasos.some((p) => p.estado === "OBSERVADO");

  return (
    <button
      type="button"
      onClick={onOpen}
      className={cn(
        "w-full text-left rounded-xl border bg-zinc-900/90 p-3 rv-fade-up rv-lift",
        "hover:bg-zinc-800/90",
        observada ? "border-rose-500/40" : mia ? "border-emerald-500/40" : "border-white/10 hover:border-white/25",
      )}
      style={stagger(index, 45)}
    >
      <div className="flex items-center justify-between gap-2">
        <PlacaBadge placa={o.placa} />
        <div className="flex items-center gap-1.5">
          {(o.origen === "LAIA" || o.origen === "laia") && (
            <Bot size={13} className="text-sky-300" aria-label="Desde chatbot" />
          )}
          {mia && <LiveDot color="#10b981" />}
        </div>
      </div>
      <p className="text-[11px] text-emerald-400/90 font-medium mt-2">{o.numero}</p>
      <p className="text-sm text-white truncate">{o.clienteNombre || "—"}</p>
      <p className="text-[11px] text-white/60 truncate">
        {[o.marca, o.modelo].filter(Boolean).join(" ") || "—"}
      </p>

      {o.areas.length > 0 && (
        <div className="flex flex-wrap gap-1 mt-2">
          {o.areas.map((a) => (
            <AreaChip key={a} area={a} estado={estadoPaso(o, a)} />
          ))}
        </div>
      )}

      <FlujoSegmentos resumen={r} size="sm" className="mt-3" />

      <div className="flex items-center justify-between mt-2 text-[10px]">
        <span className={cn("tabular-nums", atrasada ? "text-rose-300" : "text-white/60")}>
          {atrasada && <AlertTriangle size={10} className="inline mr-0.5 -mt-0.5" />}
          {o.entrega ? "Entregada" : `${dias} día${dias === 1 ? "" : "s"}`}
        </span>
        {!verMontos ? null : o.saldoPendiente > 0 ? (
          <span className="text-amber-300 tabular-nums">Saldo {formatoSoles(o.saldoPendiente, 0)}</span>
        ) : o.total > 0 ? (
          <span className="text-emerald-300/80">Pagado</span>
        ) : (
          <span className="text-white/50">Sin cotizar</span>
        )}
      </div>
    </button>
  );
}

export default function TableroDashboard() {
  const ordenes = useOrdenesStore((s) => s.ordenes);
  const can = useAuthStore((s) => s.can);
  const abrirRegistro = useRegistroStore((s) => s.abrir);

  const [search, setSearch] = useState("");
  const [soloMias, setSoloMias] = useState(false);
  const [area, setArea] = useState<Area | "TODAS">("TODAS");
  const [abierta, setAbierta] = useState<string | null>(null);
  const ahora = useAhora();

  const filtradas = useMemo(() => {
    const t = search.trim().toLowerCase();
    const hace7 = ahora - 7 * 86400000;
    return ordenes.filter((o) => {
      if (o.estado === "CANCELADA") return false;
      if (o.entrega && (o.entrega.fecha?.getTime() ?? 0) < hace7) return false;
      if (area !== "TODAS" && !o.areas.includes(area)) return false;
      if (soloMias && !puedeActuar(o, can)) return false;
      if (!t) return true;
      return [o.placa, o.numero, o.clienteNombre, o.marca, o.modelo]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(t));
    });
  }, [ordenes, search, area, soloMias, can, ahora]);

  const porColumna = useMemo(() => {
    const m = new Map<Columna, OrdenTrabajo[]>(COLUMNAS.map((c) => [c.id, []]));
    for (const o of filtradas) {
      const col = columnaTablero(o);
      if (col === "CANCELADA") continue;
      m.get(col as Columna)?.push(o);
    }
    // más antiguas primero (las que llevan más tiempo esperando)
    for (const list of m.values()) {
      list.sort((a, b) => (a.fechaIngreso?.getTime() ?? 0) - (b.fechaIngreso?.getTime() ?? 0));
    }
    return m;
  }, [filtradas]);

  const misPendientes = useMemo(
    () => ordenes.filter((o) => puedeActuar(o, can)).length,
    [ordenes, can],
  );
  const activas = filtradas.filter((o) => !o.entrega).length;

  // clic en el resumen: desplaza el tablero hasta esa columna y la resalta un momento
  const columnasRef = useRef(new Map<string, HTMLElement>());
  const [resaltada, setResaltada] = useState<string | null>(null);
  const timerResalte = useRef<ReturnType<typeof setTimeout> | null>(null);
  const irAColumna = (id: string) => {
    const el = columnasRef.current.get(id);
    if (!el) return;
    el.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
    setResaltada(id);
    if (timerResalte.current) clearTimeout(timerResalte.current);
    timerResalte.current = setTimeout(() => setResaltada(null), 1600);
  };

  // ocultar columnas de áreas sin órdenes cuando se filtra por área
  // Mecánica (área antigua) solo aparece si todavía hay órdenes en esa columna
  const columnasVisibles = COLUMNAS.filter(
    (c) =>
      !(area !== "TODAS" && (AREAS as string[]).includes(c.id) && c.id !== area) &&
      !(c.id === "MECANICA" && !porColumna.get("MECANICA")?.length),
  );

  return (
    <div className="flex flex-col h-full min-h-0 p-4 md:p-6 gap-4">
      {/* Cabecera */}
      <div className="flex flex-col xl:flex-row xl:items-end justify-between gap-3 shrink-0 min-w-0 rv-fade-up">
        <div className="shrink-0">
          <h1 className="text-xl font-semibold text-white flex items-center gap-2 whitespace-nowrap">
            <SquareKanban size={22} className="text-brand-300" /> Tablero del taller
          </h1>
          <p className="text-sm text-white/65 flex items-center gap-2 mt-0.5 whitespace-nowrap">
            <LiveDot /> En vivo ·{" "}
            <AnimatedNumber value={activas} /> órdenes activas
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 xl:justify-end min-w-0">
          <div className="relative w-full sm:w-auto">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-white/50" />
            <input
              className={cn(inputCls, "pl-9 w-full sm:w-56")}
              placeholder="Placa, OT, cliente…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          {/* en móvil la tira de áreas se desplaza sola, sin ensanchar la página */}
          <div className="flex max-w-full overflow-x-auto rv-scroll rounded-lg border border-white/10 bg-white/[0.07] p-0.5">
            {(["TODAS", ...AREAS] as const).map((a) => (
              <button
                key={a}
                type="button"
                onClick={() => setArea(a)}
                className={cn(
                  "shrink-0 whitespace-nowrap px-2.5 h-8 rounded-md text-xs transition-colors",
                  area === a ? "bg-white text-black font-medium" : "text-white/75 hover:text-white",
                )}
              >
                {a === "TODAS" ? "Todas" : AREA_LABEL[a]}
              </button>
            ))}
          </div>
          <button
            type="button"
            data-tour="mis-pendientes"
            onClick={() => setSoloMias((v) => !v)}
            className={cn(
              "inline-flex items-center gap-2 h-9 px-3 rounded-lg border text-xs transition-colors",
              soloMias
                ? "bg-emerald-500/20 border-emerald-500/40 text-emerald-200"
                : "bg-white/[0.07] border-white/10 text-white/80 hover:text-white",
            )}
          >
            <UserCheck size={14} /> Mis pendientes
            <span
              className={cn(
                "min-w-5 h-5 px-1 rounded-full text-[10px] flex items-center justify-center font-semibold",
                misPendientes > 0 ? "bg-brand-600 text-white" : "bg-white/10 text-white/65",
              )}
            >
              {misPendientes}
            </span>
          </button>
          {can("ordenes.write") && (
            <button type="button" className={btnPrimary} onClick={() => abrirRegistro()}>
              <Plus size={15} /> Registrar vehículo
            </button>
          )}
        </div>
      </div>

      {/* Resumen por columna */}
      <div data-tour="resumen-etapas" className="flex gap-1.5 shrink-0 overflow-x-auto rv-scroll pb-1">
        {columnasVisibles.map((c, i) => {
          const n = porColumna.get(c.id)?.length ?? 0;
          return (
            <button
              type="button"
              key={c.id}
              onClick={() => irAColumna(c.id)}
              title={`Ir a ${c.label}`}
              className={cn(
                "flex-1 min-w-24 text-left rounded-lg px-2.5 py-1.5 border bg-white/[0.05] rv-fade-up transition-colors hover:bg-white/[0.09] hover:border-white/20",
                resaltada === c.id ? "border-white/40" : "border-white/[0.08]",
              )}
              style={stagger(i, 40)}
            >
              <div className="h-1 rounded-full mb-1.5" style={{ backgroundColor: c.hex, opacity: n ? 1 : 0.25 }} />
              <p className="text-[10px] text-white/65 truncate">{c.label}</p>
              <p className="text-lg font-semibold text-white leading-tight">
                <AnimatedNumber value={n} />
              </p>
            </button>
          );
        })}
      </div>

      {/* Kanban */}
      <div data-tour="kanban" className="flex-1 min-h-0 overflow-x-auto overflow-y-hidden rv-scroll">
        <div className="flex gap-3 h-full min-w-max pb-2">
          {columnasVisibles.map((c, ci) => {
            const list = porColumna.get(c.id) ?? [];
            const Icon = c.id === "FINALIZADA" ? CheckCircle2 : PASO_ICON[c.id as PasoId];
            return (
              <section
                key={c.id}
                ref={(el) => {
                  if (el) columnasRef.current.set(c.id, el);
                  else columnasRef.current.delete(c.id);
                }}
                className={cn(
                  "w-64 shrink-0 flex flex-col rounded-2xl border bg-white/[0.045] rv-fade-up transition-[border-color,box-shadow] duration-500",
                  resaltada === c.id ? "border-white/45" : "border-white/10",
                )}
                style={{ ...stagger(ci, 60), boxShadow: resaltada === c.id ? `0 0 0 2px ${c.hex}66` : undefined }}
              >
                <header className="flex items-center justify-between px-3 py-2.5 border-b border-white/[0.08]">
                  <div className="flex items-center gap-2">
                    <span
                      className="size-7 rounded-lg flex items-center justify-center"
                      style={{ backgroundColor: `${c.hex}22`, color: c.hex }}
                    >
                      <Icon size={15} />
                    </span>
                    <span className="text-sm font-medium text-white">{c.label}</span>
                  </div>
                  <span className="text-xs text-white/65 tabular-nums">{list.length}</span>
                </header>
                <div className="flex-1 min-h-0 overflow-y-auto rv-scroll p-2 flex flex-col gap-2">
                  {list.length === 0 ? (
                    <p className="text-[11px] text-white/40 text-center py-6">Sin órdenes</p>
                  ) : (
                    list.map((o, i) => (
                      <TarjetaOrden
                        key={o.id}
                        o={o}
                        index={i}
                        mia={puedeActuar(o, can)}
                        onOpen={() => setAbierta(o.id)}
                      />
                    ))
                  )}
                </div>
              </section>
            );
          })}
        </div>
      </div>

      {filtradas.length === 0 && (
        <Empty
          icon={<SquareKanban size={20} />}
          title="No hay órdenes que mostrar"
          hint={soloMias ? "No tienes pasos pendientes por aprobar. ¡Todo al día!" : "Prueba quitando filtros."}
        />
      )}

      <OrdenPanel ordenId={abierta} onClose={() => setAbierta(null)} />
    </div>
  );
}
