"use client";

import { useMemo } from "react";
import { formatDistanceToNow } from "date-fns";
import { es } from "date-fns/locale";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  CarFront,
  CircleDollarSign,
  KeyRound,
  Package,
  TriangleAlert,
  Wrench,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  AREAS,
  AREA_LABEL,
  PASOS,
  columnaTablero,
  estadoPaso,
  resumenFlujo,
  type PasoId,
} from "@/lib/flujo";
import { useOrdenesStore } from "@/stores/useOrdenesStore";
import { useAlmacenStore, nivelStock } from "@/stores/useAlmacenStore";
import { useActividadStore } from "@/stores/useActividadStore";
import { useAuthStore } from "@/stores/useAuthStore";
import { useDashboardStore } from "@/stores/dashboardStore";
import {
  AnimatedNumber,
  Bar,
  KpiTile,
  LiveDot,
  PlacaBadge,
  ProgressRing,
  formatoSoles,
  stagger,
} from "@/components/kit";
import { PASO_ICON } from "@/components/flujo/pasoMeta";
import { IrVisualizador } from "@/components/flujo/IrVisualizador";

const ETAPAS: PasoId[] = ["RECEPCION", "COTIZACION", ...AREAS, "CALIDAD", "PAGO", "ENTREGA"];

/** Resumen visual del avance del taller (pensado para gerencia) */
export default function AvanceOverview() {
  const ordenes = useOrdenesStore((s) => s.ordenes);
  const materiales = useAlmacenStore((s) => s.materiales);
  const actividad = useActividadStore((s) => s.actividad);
  const can = useAuthStore((s) => s.can);
  const setSection = useDashboardStore((s) => s.setSection);

  const d = useMemo(() => {
    const activas = ordenes.filter((o) => o.estado !== "CANCELADA" && !o.entrega);
    const resumenes = activas.map((o) => ({ o, r: resumenFlujo(o) }));
    const avance = resumenes.length
      ? Math.round(resumenes.reduce((a, x) => a + x.r.progreso, 0) / resumenes.length)
      : 0;

    const porEtapa = new Map<PasoId, number>(ETAPAS.map((e) => [e, 0]));
    for (const o of activas) {
      const c = columnaTablero(o);
      if (porEtapa.has(c as PasoId)) porEtapa.set(c as PasoId, (porEtapa.get(c as PasoId) || 0) + 1);
    }
    const maxEtapa = Math.max(1, ...porEtapa.values());

    const areas = AREAS.map((a) => {
      const conArea = activas.filter((o) => o.areas.includes(a));
      const est = conArea.map((o) => estadoPaso(o, a));
      return {
        area: a,
        total: conArea.length,
        enProceso: est.filter((e) => e === "EN_PROCESO" || e === "TERMINADO").length,
        pendientes: est.filter((e) => e === "PENDIENTE").length,
        observadas: est.filter((e) => e === "OBSERVADO").length,
        aprobadas: est.filter((e) => e === "APROBADO").length,
      };
    });

    const ahora = new Date();
    const atrasadas = activas
      .filter((o) => o.fechaPrometida && o.fechaPrometida < ahora)
      .sort((a, b) => (a.fechaPrometida!.getTime() - b.fechaPrometida!.getTime()));

    const inicioMes = new Date(ahora.getFullYear(), ahora.getMonth(), 1);
    const entregadasMes = ordenes.filter(
      (o) => o.entrega?.fecha && o.entrega.fecha >= inicioMes,
    ).length;

    const porCobrar = activas.reduce((a, o) => a + (o.saldoPendiente || 0), 0);
    const cobrado = activas.reduce((a, o) => a + (o.totalPagado || 0), 0);
    const listas = activas.filter((o) => columnaTablero(o) === "ENTREGA").length;

    return {
      activas: activas.length,
      avance,
      porEtapa,
      maxEtapa,
      areas,
      atrasadas,
      entregadasMes,
      porCobrar,
      cobrado,
      listas,
    };
  }, [ordenes]);

  const alertasStock = useMemo(
    () => materiales.filter((m) => m.activo && nivelStock(m) !== "OK"),
    [materiales],
  );

  return (
    <div className="flex flex-col gap-4 shrink-0">
      {/* Fila 1: avance global + KPIs */}
      <div className="grid grid-cols-1 xl:grid-cols-[minmax(280px,340px)_1fr] gap-4">
        <div className="relative overflow-hidden rounded-2xl border border-white/10 bg-gradient-to-br from-emerald-500/[0.12] via-white/[0.03] to-transparent p-5 flex items-center gap-5 rv-fade-up">
          <ProgressRing value={d.avance} size={128} stroke={11} color="#10b981">
            <span className="text-3xl font-semibold text-white">
              <AnimatedNumber value={d.avance} />%
            </span>
            <span className="text-[10px] text-white/65">avance</span>
          </ProgressRing>
          <div className="min-w-0">
            <p className="text-xs text-white/65 flex items-center gap-1.5">
              <LiveDot /> Avance promedio del taller
            </p>
            <p className="text-sm text-white/85 mt-2 leading-relaxed">
              <span className="text-white font-semibold">
                <AnimatedNumber value={d.activas} />
              </span>{" "}
              vehículos en taller ·{" "}
              <span className="text-emerald-300 font-semibold">
                <AnimatedNumber value={d.entregadasMes} />
              </span>{" "}
              entregados este mes
            </p>
            <button
              type="button"
              onClick={() => setSection("tablero")}
              className="mt-3 inline-flex items-center gap-1.5 text-xs text-brand-300 hover:text-brand-200 group"
            >
              Ver tablero
              <ArrowRight size={13} className="transition-transform group-hover:translate-x-0.5" />
            </button>
          </div>
        </div>

        <div className={cn("grid grid-cols-2 gap-3", can("montos.view") ? "lg:grid-cols-4" : "lg:grid-cols-3")}>
          <KpiTile
            index={1}
            label="En taller"
            value={d.activas}
            icon={<CarFront size={18} />}
            color="#38bdf8"
            hint={`${d.areas.reduce((a, x) => a + x.enProceso, 0)} trabajos en curso`}
            onClick={() => setSection("tablero")}
          />
          <KpiTile
            index={2}
            label="Listos para entregar"
            value={d.listas}
            icon={<KeyRound size={18} />}
            color="#10b981"
            hint="Calidad y pago aprobados"
          />
          {can("montos.view") && (
          <KpiTile
            index={3}
            label="Por cobrar"
            value={d.porCobrar}
            format={(n) => formatoSoles(n, 0)}
            icon={<CircleDollarSign size={18} />}
            color="#fbbf24"
            hint={`Adelantos: ${formatoSoles(d.cobrado, 0)}`}
          />
          )}
          <KpiTile
            index={4}
            label="Atrasadas"
            value={d.atrasadas.length}
            icon={<AlertTriangle size={18} />}
            color={d.atrasadas.length ? "#f43f5e" : "#10b981"}
            hint={d.atrasadas.length ? "Pasó la fecha prometida" : "Todo a tiempo"}
          />
        </div>
      </div>

      {/* Fila 2: embudo por etapa + carga por área */}
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
        <div className="lg:col-span-3 rounded-2xl border border-white/10 bg-white/[0.05] p-5 rv-fade-up" style={stagger(2, 80)}>
          <div className="flex items-center justify-between mb-4">
            <p className="text-sm font-medium text-white">¿Dónde está cada vehículo?</p>
            <p className="text-[11px] text-white/60">órdenes activas por etapa</p>
          </div>
          <div className="flex flex-col gap-2.5">
            {ETAPAS.map((e, i) => {
              const cfg = PASOS[e];
              const Icon = PASO_ICON[e];
              const n = d.porEtapa.get(e) || 0;
              return (
                <button
                  key={e}
                  type="button"
                  onClick={() => setSection("tablero")}
                  className="group grid grid-cols-[110px_1fr_32px] items-center gap-3 text-left"
                >
                  <span className="flex items-center gap-2 text-xs text-white/80 group-hover:text-white transition-colors">
                    <Icon size={14} style={{ color: cfg.hex }} />
                    {e === "ENTREGA" ? "Por entregar" : cfg.label}
                  </span>
                  <div className="h-6 rounded-lg bg-white/[0.06] overflow-hidden">
                    <div
                      className="h-full rounded-lg origin-left rv-grow-x group-hover:brightness-125 transition-[filter]"
                      style={{
                        width: `${Math.max(n ? 4 : 0, (n / d.maxEtapa) * 100)}%`,
                        backgroundColor: cfg.hex,
                        opacity: 0.85,
                        ...stagger(i, 70),
                      }}
                    />
                  </div>
                  <span className="text-sm font-semibold text-white text-right tabular-nums">
                    <AnimatedNumber value={n} />
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-2 rounded-2xl border border-white/10 bg-white/[0.05] p-5 rv-fade-up" style={stagger(3, 80)}>
          <div className="flex items-center justify-between mb-4">
            <p className="text-sm font-medium text-white flex items-center gap-2">
              <Wrench size={15} className="text-white/65" /> Carga por área
            </p>
          </div>
          <div className="flex flex-col gap-4">
            {d.areas.map((a, i) => {
              const cfg = PASOS[a.area];
              const Icon = PASO_ICON[a.area];
              const pendientesTot = a.total - a.aprobadas;
              return (
                <div key={a.area} className="rv-fade-up" style={stagger(i + 3, 80)}>
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="flex items-center gap-2 text-sm text-white">
                      <span className="size-7 rounded-lg flex items-center justify-center" style={{ backgroundColor: `${cfg.hex}22`, color: cfg.hex }}>
                        <Icon size={14} />
                      </span>
                      {AREA_LABEL[a.area]}
                    </span>
                    <span className="text-xs text-white/65 tabular-nums">
                      <span className="text-white font-semibold">{pendientesTot}</span> por terminar
                    </span>
                  </div>
                  <Bar
                    value={a.total ? (a.aprobadas / a.total) * 100 : 0}
                    color={cfg.hex}
                    shimmer={a.enProceso > 0}
                  />
                  <div className="flex gap-3 mt-1.5 text-[10px] text-white/65">
                    <span>
                      <span className="text-amber-300">●</span> {a.enProceso} en curso
                    </span>
                    <span>○ {a.pendientes} en cola</span>
                    {a.observadas > 0 && (
                      <span className="text-rose-300">● {a.observadas} observadas</span>
                    )}
                    <span className="ml-auto">{a.aprobadas} listas</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Fila 3: atrasadas, stock, actividad */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="rounded-2xl border border-white/10 bg-white/[0.05] p-5 rv-fade-up" style={stagger(4, 80)}>
          <p className="text-sm font-medium text-white flex items-center gap-2 mb-3">
            <AlertTriangle size={15} className="text-rose-300" /> Atrasadas
          </p>
          {d.atrasadas.length === 0 ? (
            <p className="text-xs text-white/60 py-4 text-center">Ninguna orden pasó su fecha prometida 👌</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {d.atrasadas.slice(0, 5).map((o, i) => {
                const r = resumenFlujo(o);
                return (
                  <li key={o.id} className="flex items-center gap-3 rv-fade-up" style={stagger(i, 50)}>
                    <IrVisualizador numero={o.numero}>
                      <PlacaBadge placa={o.placa} />
                    </IrVisualizador>
                    <div className="flex-1 min-w-0">
                      <p className="text-xs text-white truncate">{o.clienteNombre || o.numero}</p>
                      <p className="text-[10px] text-rose-300">
                        venció {formatDistanceToNow(o.fechaPrometida!, { addSuffix: true, locale: es })}
                      </p>
                    </div>
                    <span className="text-xs text-white/75 tabular-nums">{r.progreso}%</span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="rounded-2xl border border-white/10 bg-white/[0.05] p-5 rv-fade-up" style={stagger(5, 80)}>
          <div className="flex items-center justify-between mb-3">
            <p className="text-sm font-medium text-white flex items-center gap-2">
              <Package size={15} className="text-orange-300" /> Stock por reponer
            </p>
            {can("almacen.view") && (
              <button type="button" onClick={() => setSection("almacén")} className="text-[11px] text-brand-300 hover:text-brand-200">
                Ir a almacén →
              </button>
            )}
          </div>
          {alertasStock.length === 0 ? (
            <p className="text-xs text-white/60 py-4 text-center">Almacén en niveles normales ✓</p>
          ) : (
            <ul className="flex flex-col gap-2.5">
              {alertasStock.slice(0, 5).map((m, i) => {
                const nivel = nivelStock(m);
                const hex = nivel === "AGOTADO" ? "#f43f5e" : nivel === "CRITICO" ? "#fb923c" : "#fbbf24";
                return (
                  <li key={m.id} className="rv-fade-up" style={stagger(i, 50)}>
                    <div className="flex justify-between text-xs mb-1">
                      <span className="text-white truncate flex items-center gap-1.5">
                        {nivel !== "BAJO" && <TriangleAlert size={11} style={{ color: hex }} />}
                        {m.nombre}
                      </span>
                      <span className="text-white/65 tabular-nums shrink-0">
                        {m.stock} / {m.stockMinimo} {m.unidad}
                      </span>
                    </div>
                    <Bar value={m.stockMinimo ? (Math.max(0, m.stock) / (m.stockMinimo * 2)) * 100 : 0} color={hex} marker={50} className="h-1.5" />
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="rounded-2xl border border-white/10 bg-white/[0.05] p-5 rv-fade-up" style={stagger(6, 80)}>
          <p className="text-sm font-medium text-white flex items-center gap-2 mb-3">
            <Activity size={15} className="text-emerald-300" /> Actividad en vivo
            <LiveDot className="ml-auto" />
          </p>
          {actividad.length === 0 ? (
            <p className="text-xs text-white/60 py-4 text-center">Aún no hay actividad registrada</p>
          ) : (
            <ul className="flex flex-col max-h-64 overflow-y-auto rv-scroll -mr-2 pr-2">
              {actividad.slice(0, 15).map((a, i) => (
                <li key={a.id} className="relative pl-5 pb-3 last:pb-0 rv-fade-up" style={stagger(i, 30)}>
                  <span
                    className={cn("absolute left-0 top-1 size-2.5 rounded-full", i === 0 && "rv-pop")}
                    style={{ backgroundColor: a.color || "#64748b" }}
                  />
                  {i < Math.min(actividad.length, 15) - 1 && (
                    <span className="absolute left-[4.5px] top-4 bottom-0 w-px bg-white/10" />
                  )}
                  <p className="text-xs text-white/85 leading-snug">
                    {a.placa && (
                      <IrVisualizador placa={a.placa} className="mr-1">
                        <span className="font-mono font-semibold text-white">{a.placa}</span>
                      </IrVisualizador>
                    )}
                    {a.mensaje}
                  </p>
                  <p className="text-[10px] text-white/55 mt-0.5">
                    {a.porNombre} · {a.fecha ? formatDistanceToNow(a.fecha, { addSuffix: true, locale: es }) : ""}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
