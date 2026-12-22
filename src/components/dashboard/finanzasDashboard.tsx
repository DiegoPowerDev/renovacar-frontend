"use client";

// Finanzas: estado financiero de cada vehículo (venta, cobrado, pendiente,
// costo y margen) y los KPI del periodo. VENTA − COSTOS = MARGEN BRUTO.
import { useEffect, useMemo, useState } from "react";
import { startOfMonth, startOfYear, subMonths } from "date-fns";
import {
  AlertTriangle,
  ArrowDownUp,
  Banknote,
  Coins,
  Hourglass,
  Percent,
  PiggyBank,
  Receipt,
  Search,
  TrendingUp,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { estadoOT } from "@/lib/etiquetas";
import {
  colorMargen,
  finanzasOrden,
  indexarFuentes,
  resumirFinanzas,
  type FinanzasOrden as FilaFin,
} from "@/lib/finanzas";
import { useOrdenesStore, type OrdenTrabajo } from "@/stores/useOrdenesStore";
import { useFinanzasStore } from "@/stores/useFinanzasStore";
import { Empty, KpiTile, PlacaBadge, SidePanel, formatoSoles, inputCls, stagger } from "@/components/kit";
import FinanzasOrden, { COLORES_COSTO } from "@/components/flujo/FinanzasOrden";
import { IrVisualizador } from "@/components/flujo/IrVisualizador";

type Periodo = "MES" | "MES_ANT" | "3M" | "ANIO" | "TODO";
const PERIODOS: { id: Periodo; label: string }[] = [
  { id: "MES", label: "Este mes" },
  { id: "MES_ANT", label: "Mes anterior" },
  { id: "3M", label: "3 meses" },
  { id: "ANIO", label: "Este año" },
  { id: "TODO", label: "Todo" },
];
type Estado = "TODAS" | "TALLER" | "ENTREGADAS";
type Orden = "margenPct" | "margen" | "venta" | "costoTotal" | "pendiente" | "fecha";

function rangoDe(p: Periodo): [Date | null, Date | null] {
  const hoy = new Date();
  switch (p) {
    case "MES":
      return [startOfMonth(hoy), null];
    case "MES_ANT":
      return [startOfMonth(subMonths(hoy, 1)), startOfMonth(hoy)];
    case "3M":
      return [startOfMonth(subMonths(hoy, 2)), null];
    case "ANIO":
      return [startOfYear(hoy), null];
    default:
      return [null, null];
  }
}

const pct = (n: number | null) => (n == null ? "—" : `${Math.round(n * 100)}%`);

export default function FinanzasDashboard() {
  const ordenes = useOrdenesStore((s) => s.ordenes);
  const { materiales, destajos, retrabajos, costos, cargando, error, subscribe } = useFinanzasStore();
  const [periodo, setPeriodo] = useState<Periodo>("MES");
  const [estado, setEstado] = useState<Estado>("TODAS");
  const [texto, setTexto] = useState("");
  const [orden, setOrden] = useState<Orden>("fecha");
  const [soloAlertas, setSoloAlertas] = useState(false);
  const [abierta, setAbierta] = useState<string | null>(null);

  useEffect(() => {
    subscribe();
  }, [subscribe]);

  const indice = useMemo(
    () => indexarFuentes({ materiales, destajos, retrabajos, costos }),
    [materiales, destajos, retrabajos, costos],
  );

  const delPeriodo = useMemo(() => {
    const [desde, hasta] = rangoDe(periodo);
    return ordenes.filter((o) => {
      if (o.estado === "CANCELADA") return false;
      const f = o.fechaIngreso;
      if (desde && (!f || f < desde)) return false;
      if (hasta && f && f >= hasta) return false;
      if (estado === "TALLER" && o.entrega) return false;
      if (estado === "ENTREGADAS" && !o.entrega) return false;
      return o.total > 0 || indice.has(o.numero);
    });
  }, [ordenes, periodo, estado, indice]);

  const filas = useMemo(
    () => delPeriodo.map((o) => ({ o, f: finanzasOrden(o, indice.get(o.numero)) })),
    [delPeriodo, indice],
  );
  const resumen = useMemo(() => resumirFinanzas(filas.map((x) => x.f)), [filas]);

  const enAlerta = (f: FilaFin) => (f.margenPct != null && f.margenPct < 0.25) || (f.sinCotizar && f.costoTotal > 0);
  const alertas = filas.filter((x) => enAlerta(x.f));

  const visibles = useMemo(() => {
    const t = texto.trim().toLowerCase();
    const out = filas.filter(({ o, f }) => {
      if (soloAlertas && !enAlerta(f)) return false;
      if (!t) return true;
      return [o.numero, o.placa, o.clienteNombre, o.marca, o.modelo].some((v) => v?.toLowerCase().includes(t));
    });
    const val = (x: { o: OrdenTrabajo; f: FilaFin }) =>
      orden === "fecha" ? -(x.o.fechaIngreso?.getTime() ?? 0) : orden === "margenPct" ? (x.f.margenPct ?? -Infinity) : x.f[orden];
    return out.sort((a, b) => {
      const va = val(a);
      const vb = val(b);
      return orden === "fecha" || orden === "margenPct" || orden === "margen" ? va - vb : vb - va;
    });
  }, [filas, texto, soloAlertas, orden]);

  const sel = abierta ? ordenes.find((o) => o.id === abierta) : null;
  const colorM = colorMargen(resumen.margenPct);
  const costosDesglose = [
    { k: "Materiales", v: resumen.costoMateriales, c: COLORES_COSTO.materiales },
    { k: "Destajos", v: resumen.costoDestajos, c: COLORES_COSTO.destajos },
    { k: "Mano de obra (planilla)", v: resumen.costoManoObra, c: COLORES_COSTO.manoObra },
    { k: "Reprocesos", v: resumen.costoReprocesos, c: COLORES_COSTO.reprocesos },
    { k: "Otros costos", v: resumen.costoOtros, c: COLORES_COSTO.otros },
  ];
  const maxCosto = Math.max(...costosDesglose.map((c) => c.v), 1);

  return (
    <div className="flex flex-col gap-6 p-4 md:p-6 lg:p-8">
      <header className="rv-fade-up flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-white flex items-center gap-2">
            <TrendingUp className="text-brand-300" size={24} /> Finanzas
          </h1>
          <p className="text-sm text-white/65 mt-0.5">Venta − costos = margen bruto, por vehículo y del periodo (según fecha de ingreso).</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <div className="flex gap-1 rounded-xl border border-white/10 bg-white/[0.05] p-1">
            {PERIODOS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setPeriodo(p.id)}
                className={cn(
                  "px-3 h-8 rounded-lg text-xs transition-colors",
                  periodo === p.id ? "bg-brand-600 text-white" : "text-white/70 hover:text-white hover:bg-white/10",
                )}
              >
                {p.label}
              </button>
            ))}
          </div>
          <div className="flex gap-1 rounded-xl border border-white/10 bg-white/[0.05] p-1">
            {(
              [
                ["TODAS", "Todas"],
                ["TALLER", "En taller"],
                ["ENTREGADAS", "Entregadas"],
              ] as [Estado, string][]
            ).map(([id, l]) => (
              <button
                key={id}
                type="button"
                onClick={() => setEstado(id)}
                className={cn(
                  "px-3 h-8 rounded-lg text-xs transition-colors",
                  estado === id ? "bg-white/15 text-white" : "text-white/70 hover:text-white hover:bg-white/10",
                )}
              >
                {l}
              </button>
            ))}
          </div>
        </div>
      </header>

      {error && <p className="text-sm text-rose-300">No se pudo cargar todo: {error}</p>}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiTile index={0} label="Venta" value={resumen.venta} format={(n) => formatoSoles(n, 0)} hint={`${resumen.ordenes} vehículo(s)`} icon={<Receipt size={18} />} color="#7d8cff" />
        <KpiTile index={1} label="Cobrado" value={resumen.cobrado} format={(n) => formatoSoles(n, 0)} hint={resumen.venta ? `${pct(resumen.cobrado / resumen.venta)} de la venta` : undefined} icon={<Banknote size={18} />} color="#34d399" />
        <KpiTile index={2} label="Por cobrar" value={resumen.pendiente} format={(n) => formatoSoles(n, 0)} icon={<Hourglass size={18} />} color="#f59e0b" onClick={() => setOrden("pendiente")} />
        <KpiTile
          index={3}
          label="Margen bruto"
          value={resumen.margenPct == null ? 0 : Math.round(resumen.margenPct * 100)}
          format={(n) => (resumen.margenPct == null ? "—" : `${n}%`)}
          hint={formatoSoles(resumen.margen)}
          icon={<Percent size={18} />}
          color={colorM}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-[1.2fr_1fr]">
        <section className="rounded-2xl border border-white/10 bg-white/[0.05] p-4 rv-fade-up" style={stagger(4)}>
          <p className="text-[11px] uppercase tracking-wider text-brand-300 mb-3">Costos del periodo · {formatoSoles(resumen.costoTotal)}</p>
          <div className="flex flex-col gap-3">
            {costosDesglose.map((c, i) => (
              <div key={c.k}>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-white/80 inline-flex items-center gap-1.5">
                    <span className="size-2 rounded-full" style={{ backgroundColor: c.c }} /> {c.k}
                  </span>
                  <span className="tabular-nums text-white/85">
                    {formatoSoles(c.v)} <span className="text-white/45">· {resumen.venta ? pct(c.v / resumen.venta) : "—"} de la venta</span>
                  </span>
                </div>
                <div className="h-2 rounded-full bg-white/[0.07] overflow-hidden">
                  <div
                    className="h-full rounded-full transition-[width] duration-700 ease-out"
                    style={{ width: `${(c.v / maxCosto) * 100}%`, backgroundColor: c.c, transitionDelay: `${i * 80}ms` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="grid grid-cols-2 gap-3">
          <MiniKpi i={5} label="Ticket promedio" v={formatoSoles(resumen.ticketPromedio)} icon={<Coins size={15} />} />
          <MiniKpi i={6} label="Costo promedio por vehículo" v={formatoSoles(resumen.costoPromedio)} icon={<Receipt size={15} />} />
          <MiniKpi i={7} label="Utilidad estimada" v={formatoSoles(resumen.margen)} hint="Venta − todos los costos" tono={colorM} icon={<TrendingUp size={15} />} />
          <MiniKpi
            i={8}
            label="Utilidad real"
            v={formatoSoles(resumen.utilidadReal)}
            hint="Cobrado − lo ya gastado"
            tono={resumen.utilidadReal < 0 ? "#f43f5e" : "#34d399"}
            icon={<PiggyBank size={15} />}
          />
        </section>
      </div>

      {alertas.length > 0 && (
        <button
          type="button"
          onClick={() => setSoloAlertas((v) => !v)}
          className={cn(
            "rounded-xl border px-4 py-3 text-left text-sm flex items-center gap-3 transition-colors rv-fade-up",
            soloAlertas ? "border-amber-400/50 bg-amber-400/15" : "border-amber-400/25 bg-amber-400/[0.07] hover:bg-amber-400/10",
          )}
        >
          <AlertTriangle size={18} className="text-amber-300 shrink-0" />
          <span className="text-amber-100">
            {alertas.length} vehículo(s) con margen bajo (menos de 25%), en pérdida o con costos sin cotizar.
          </span>
          <span className="ml-auto text-xs text-amber-200/80">{soloAlertas ? "Ver todos" : "Ver solo estos"}</span>
        </button>
      )}

      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <label className="relative flex-1 min-w-[220px]">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-white/45" />
            <input className={cn(inputCls, "pl-9")} placeholder="Buscar por orden, placa, cliente…" value={texto} onChange={(e) => setTexto(e.target.value)} />
          </label>
          <label className="flex items-center gap-2 text-xs text-white/70">
            <ArrowDownUp size={14} />
            <select className="h-9 rounded-lg border border-white/10 bg-white/[0.07] px-2 text-sm text-white [&>option]:bg-zinc-900" value={orden} onChange={(e) => setOrden(e.target.value as Orden)}>
              <option value="fecha">Más recientes</option>
              <option value="margenPct">Menor margen %</option>
              <option value="margen">Menor margen S/</option>
              <option value="venta">Mayor venta</option>
              <option value="costoTotal">Mayor costo</option>
              <option value="pendiente">Mayor pendiente</option>
            </select>
          </label>
        </div>

        {cargando && !filas.length ? (
          <div className="h-40 rounded-2xl bg-white/[0.05] animate-pulse" />
        ) : !visibles.length ? (
          <Empty icon={<TrendingUp size={20} />} title="No hay vehículos con venta o costos en este periodo" hint="Cambia el periodo o el filtro." />
        ) : (
          <div className="overflow-x-auto rv-scroll rounded-2xl border border-white/10 rv-fade-up">
            <table className="w-full text-sm min-w-[820px]">
              <thead className="bg-white/[0.05] text-white/60 text-xs">
                <tr className="text-left">
                  <th className="font-medium px-4 py-2.5">Vehículo</th>
                  <th className="font-medium px-3 py-2.5 text-right">Venta</th>
                  <th className="font-medium px-3 py-2.5 text-right">Cobrado</th>
                  <th className="font-medium px-3 py-2.5 text-right">Pendiente</th>
                  <th className="font-medium px-3 py-2.5 text-right">Costo</th>
                  <th className="font-medium px-3 py-2.5 text-right">Margen</th>
                  <th className="font-medium px-4 py-2.5 text-right w-36">Margen %</th>
                </tr>
              </thead>
              <tbody>
                {visibles.map(({ o, f }, i) => {
                  const c = colorMargen(f.margenPct);
                  return (
                    <tr
                      key={o.id}
                      onClick={() => setAbierta(o.id)}
                      className="border-t border-white/[0.06] hover:bg-white/[0.05] cursor-pointer transition-colors rv-fade-in"
                      style={stagger(i, 20, 300)}
                    >
                      <td className="px-4 py-2.5">
                        <div className="flex items-center gap-2">
                          <PlacaBadge placa={o.placa} />
                          <div className="min-w-0">
                            <p className="text-white/90 text-xs truncate">
                              <span className="font-mono text-brand-300">{o.numero}</span> · {o.clienteNombre || "—"}
                            </p>
                            <p className="text-[11px] text-white/50">
                              {[o.marca, o.modelo].filter(Boolean).join(" ")} · {o.entrega ? "Entregado" : estadoOT(o.estado)}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums text-white">{f.sinCotizar ? <span className="text-white/45">Sin cotizar</span> : formatoSoles(f.venta)}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums text-emerald-200/90">{formatoSoles(f.cobrado)}</td>
                      <td className={cn("px-3 py-2.5 text-right tabular-nums", f.pendiente > 0 ? "text-amber-200" : "text-white/45")}>{formatoSoles(f.pendiente)}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums text-white/85">{formatoSoles(f.costoTotal)}</td>
                      <td className="px-3 py-2.5 text-right tabular-nums font-medium" style={{ color: c }}>
                        {formatoSoles(f.margen)}
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="flex items-center justify-end gap-2">
                          <div className="w-16 h-1.5 rounded-full bg-white/[0.08] overflow-hidden">
                            <div className="h-full rounded-full" style={{ width: `${Math.max(0, Math.min(1, f.margenPct ?? 0)) * 100}%`, backgroundColor: c }} />
                          </div>
                          <span className="tabular-nums text-xs w-10 text-right" style={{ color: c }}>
                            {pct(f.margenPct)}
                          </span>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <p className="text-[11px] text-white/50">
          Costos: materiales que salieron del almacén para la orden (receta y entregas), destajos valorizados, mano de obra de
          planilla definida a mano por etapa, costo estimado de retrabajos y otros costos (repuestos, terceros).
        </p>
      </section>

      <SidePanel open={!!sel} onClose={() => setAbierta(null)} width="max-w-lg">
        {sel && (
          <div className="p-5">
            <div className="flex items-start justify-between gap-3 mb-4">
              <div>
                <p className="text-xs text-white/55">Estado financiero</p>
                <h2 className="text-lg font-semibold text-white flex items-center gap-2">
                  <IrVisualizador numero={sel.numero} className="gap-2">
                    <span className="font-mono text-brand-300">{sel.numero}</span> <PlacaBadge placa={sel.placa} />
                  </IrVisualizador>
                </h2>
                <p className="text-xs text-white/60">
                  {sel.clienteNombre || "—"} · {[sel.marca, sel.modelo].filter(Boolean).join(" ")}
                </p>
              </div>
              <button type="button" onClick={() => setAbierta(null)} className="text-white/60 hover:text-white" aria-label="Cerrar">
                <X size={18} />
              </button>
            </div>
            <FinanzasOrden ordenId={sel.id} />
          </div>
        )}
      </SidePanel>
    </div>
  );
}

function MiniKpi({ i, label, v, hint, tono, icon }: { i: number; label: string; v: string; hint?: string; tono?: string; icon: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-white/10 bg-white/[0.05] p-3 rv-fade-up" style={stagger(i, 60)}>
      <p className="text-[11px] text-white/60 flex items-center gap-1.5">
        <span className="text-white/45">{icon}</span> {label}
      </p>
      <p className="text-lg font-semibold tabular-nums mt-1 text-white" style={tono ? { color: tono } : undefined}>
        {v}
      </p>
      {hint && <p className="text-[10px] text-white/45">{hint}</p>}
    </div>
  );
}
