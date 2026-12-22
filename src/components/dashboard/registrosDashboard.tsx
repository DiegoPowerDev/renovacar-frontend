"use client";

// Registros: entradas y salidas de vehículos, libro de caja (ingresos/egresos)
// y cuentas por cobrar.
import { METODOS_PAGO, estadoOT, metodoPago } from "@/lib/etiquetas";
import { useEffect, useMemo, useState } from "react";
import { format, isSameDay } from "date-fns";
import { es } from "date-fns/locale";
import {
  ArrowDownLeft,
  ArrowUpRight,
  CarFront,
  CircleDollarSign,
  ClipboardList,
  Download,
  Hourglass,
  LogIn,
  LogOut,
  Loader2,
  Plus,
  Receipt,
  Search,
  Wallet,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useAuthStore } from "@/stores/useAuthStore";
import { useOrdenesStore, type OrdenTrabajo } from "@/stores/useOrdenesStore";
import { CATEGORIAS_GASTO, useCajaStore, type MovimientoCaja } from "@/stores/useCajaStore";
import OrdenPanel from "@/components/flujo/OrdenPanel";
import {
  Bar,
  Empty,
  KpiTile,
  PlacaBadge,
  btnGhost,
  btnPrimary,
  formatoSoles,
  inputCls,
  selectCls,
  stagger,
  useAhora,
} from "@/components/kit";
import { IrVisualizador } from "@/components/flujo/IrVisualizador";

type Tab = "vehiculos" | "caja" | "cobrar";
type Rango = "HOY" | "7D" | "30D" | "MES" | "TODO";

const RANGOS: { id: Rango; label: string }[] = [
  { id: "HOY", label: "Hoy" },
  { id: "7D", label: "7 días" },
  { id: "30D", label: "30 días" },
  { id: "MES", label: "Este mes" },
  { id: "TODO", label: "Todo" },
];

function desdeRango(r: Rango, ahora: number) {
  const d = new Date(ahora);
  d.setHours(0, 0, 0, 0);
  if (r === "HOY") return d.getTime();
  if (r === "7D") return ahora - 7 * 86400000;
  if (r === "30D") return ahora - 30 * 86400000;
  if (r === "MES") return new Date(d.getFullYear(), d.getMonth(), 1).getTime();
  return 0;
}

const fmtFecha = (d: Date) => format(d, "EEE dd MMM", { locale: es });
const fmtHora = (d: Date) => format(d, "HH:mm");

function SelectorRango({ rango, setRango }: { rango: Rango; setRango: (r: Rango) => void }) {
  return (
    <div className="flex gap-1 p-0.5 rounded-lg bg-white/[0.07] border border-white/10 w-fit">
      {RANGOS.map((r) => (
        <button
          key={r.id}
          type="button"
          onClick={() => setRango(r.id)}
          className={cn("px-3 h-8 rounded-md text-xs transition-colors whitespace-nowrap", rango === r.id ? "bg-white/10 text-white" : "text-white/65 hover:text-white")}
        >
          {r.label}
        </button>
      ))}
    </div>
  );
}

/** Descarga un CSV (Excel lo abre directo) */
function descargarCsv(nombre: string, filas: (string | number)[][]) {
  const csv = filas
    .map((f) => f.map((c) => `"${String(c ?? "").replace(/"/g, '""')}"`).join(";"))
    .join("\n");
  const blob = new Blob([`\ufeff${csv}`], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = nombre;
  a.click();
  URL.revokeObjectURL(url);
}

export default function RegistrosDashboard() {
  const can = useAuthStore((s) => s.can);
  const verCaja = can("caja.view");
  const [tab, setTab] = useState<Tab>("vehiculos");
  const [panel, setPanel] = useState<string | null>(null);

  const TABS: { id: Tab; label: string; icon: typeof CarFront; visible: boolean }[] = [
    { id: "vehiculos", label: "Entradas y salidas", icon: CarFront, visible: true },
    { id: "caja", label: "Caja", icon: Wallet, visible: verCaja },
    { id: "cobrar", label: "Por cobrar", icon: Hourglass, visible: verCaja },
  ];

  return (
    <div className="flex flex-col gap-6 p-4 md:p-6 lg:p-8">
      <header className="rv-fade-up">
        <h1 className="text-2xl font-semibold text-white flex items-center gap-2">
          <ClipboardList className="text-brand-300" size={24} /> Registros
        </h1>
        <p className="text-sm text-white/65 mt-0.5">
          Historial de vehículos que entran y salen{verCaja ? ", movimientos de dinero y saldos pendientes" : ""}.
        </p>
      </header>

      <div className="flex gap-1 p-1 rounded-xl bg-white/[0.05] border border-white/10 w-fit max-w-full overflow-x-auto rv-scroll">
        {TABS.filter((t) => t.visible).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={cn(
              "flex items-center gap-2 h-9 px-3 rounded-lg text-sm whitespace-nowrap transition-colors",
              tab === t.id ? "bg-white/10 text-white" : "text-white/65 hover:text-white",
            )}
          >
            <t.icon size={15} /> {t.label}
          </button>
        ))}
      </div>

      <div key={tab} className="rv-fade-in">
        {tab === "vehiculos" ? (
          <TabVehiculos onAbrir={setPanel} />
        ) : tab === "caja" && verCaja ? (
          <TabCaja />
        ) : verCaja ? (
          <TabCobrar onAbrir={setPanel} />
        ) : null}
      </div>

      <OrdenPanel ordenId={panel} onClose={() => setPanel(null)} />
    </div>
  );
}

// =====================================================================
// Entradas y salidas de vehículos
// =====================================================================
type EventoVehiculo = { id: string; tipo: "ENTRADA" | "SALIDA"; fecha: Date; orden: OrdenTrabajo };

function TabVehiculos({ onAbrir }: { onAbrir: (id: string) => void }) {
  const ordenes = useOrdenesStore((s) => s.ordenes);
  const ahora = useAhora(60_000);
  const [rango, setRango] = useState<Rango>("30D");
  const [tipo, setTipo] = useState<"" | "ENTRADA" | "SALIDA">("");
  const [busca, setBusca] = useState("");

  const eventos = useMemo(() => {
    const out: EventoVehiculo[] = [];
    ordenes.forEach((o) => {
      if (o.fechaIngreso) out.push({ id: `${o.id}-in`, tipo: "ENTRADA", fecha: o.fechaIngreso, orden: o });
      if (o.entrega?.fecha) out.push({ id: `${o.id}-out`, tipo: "SALIDA", fecha: o.entrega.fecha, orden: o });
    });
    return out.sort((a, b) => b.fecha.getTime() - a.fecha.getTime());
  }, [ordenes]);

  const filtrados = useMemo(() => {
    const desde = desdeRango(rango, ahora);
    const t = busca.trim().toUpperCase();
    return eventos.filter(
      (e) =>
        e.fecha.getTime() >= desde &&
        (!tipo || e.tipo === tipo) &&
        (!t || e.orden.placa.includes(t) || e.orden.numero.toUpperCase().includes(t) || (e.orden.clienteNombre || "").toUpperCase().includes(t)),
    );
  }, [eventos, rango, tipo, busca, ahora]);

  const entradas = filtrados.filter((e) => e.tipo === "ENTRADA").length;
  const salidas = filtrados.filter((e) => e.tipo === "SALIDA").length;
  const enTaller = ordenes.filter((o) => o.estado !== "ENTREGADO" && o.estado !== "CANCELADA").length;

  // agrupado por día
  const dias = useMemo(() => {
    const g: { dia: Date; items: EventoVehiculo[] }[] = [];
    filtrados.forEach((e) => {
      const ult = g[g.length - 1];
      if (ult && isSameDay(ult.dia, e.fecha)) ult.items.push(e);
      else g.push({ dia: e.fecha, items: [e] });
    });
    return g;
  }, [filtrados]);

  const exportar = () =>
    descargarCsv("entradas-salidas.csv", [
      ["Fecha", "Hora", "Movimiento", "Placa", "Vehículo", "Cliente", "Orden", "Recibió / Entregó"],
      ...filtrados.map((e) => [
        format(e.fecha, "dd/MM/yyyy"),
        fmtHora(e.fecha),
        e.tipo === "ENTRADA" ? "Entrada" : "Salida",
        e.orden.placa,
        [e.orden.marca, e.orden.modelo].filter(Boolean).join(" "),
        e.orden.clienteNombre || "",
        e.orden.numero,
        e.tipo === "SALIDA" ? e.orden.entrega?.recibidoPor || "" : "",
      ]),
    ]);

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-3 gap-3">
        <KpiTile index={0} label="Entradas" value={entradas} icon={<LogIn size={18} />} color="#38bdf8" onClick={() => setTipo(tipo === "ENTRADA" ? "" : "ENTRADA")} />
        <KpiTile index={1} label="Salidas (entregados)" value={salidas} icon={<LogOut size={18} />} color="#10b981" onClick={() => setTipo(tipo === "SALIDA" ? "" : "SALIDA")} />
        <KpiTile index={2} label="Hoy en el taller" value={enTaller} icon={<CarFront size={18} />} color="#f59e0b" />
      </div>

      <div className="flex flex-col lg:flex-row gap-2 lg:items-center">
        <div className="relative lg:w-72">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-white/50" />
          <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Placa, orden o cliente" className={cn(inputCls, "pl-8")} />
        </div>
        <SelectorRango rango={rango} setRango={setRango} />
        {tipo && (
          <button type="button" onClick={() => setTipo("")} className="inline-flex items-center gap-1 text-xs px-2 h-7 rounded-full bg-white/10 text-white/85">
            Solo {tipo === "ENTRADA" ? "entradas" : "salidas"} <X size={12} />
          </button>
        )}
        <div className="lg:ml-auto">
          <button type="button" className={btnGhost} onClick={exportar} disabled={!filtrados.length}>
            <Download size={15} /> Exportar
          </button>
        </div>
      </div>

      {dias.length === 0 ? (
        <Empty icon={<CarFront size={20} />} title="Sin movimientos de vehículos en este periodo" />
      ) : (
        <div className="flex flex-col gap-5">
          {dias.map((d, di) => (
            <div key={d.dia.toISOString()} className="rv-fade-up" style={stagger(di, 50)}>
              <p className="text-[11px] uppercase tracking-wider text-white/60 mb-2 capitalize">{fmtFecha(d.dia)}</p>
              <ul className="relative flex flex-col gap-2 pl-5">
                <span aria-hidden className="absolute left-[7px] top-2 bottom-2 w-px bg-white/10" />
                {d.items.map((e) => {
                  const entrada = e.tipo === "ENTRADA";
                  return (
                    <li key={e.id} className="relative">
                      <span
                        aria-hidden
                        className="absolute -left-5 top-1/2 -translate-y-1/2 size-3.5 rounded-full border-2 border-zinc-950"
                        style={{ backgroundColor: entrada ? "#38bdf8" : "#10b981" }}
                      />
                      <button
                        type="button"
                        onClick={() => onAbrir(e.orden.id)}
                        className="w-full flex items-center gap-3 rounded-xl border border-white/10 bg-white/[0.05] hover:bg-white/[0.06] px-3 py-2.5 text-left transition-colors"
                      >
                        <span className="text-xs text-white/65 tabular-nums w-10">{fmtHora(e.fecha)}</span>
                        <span
                          className={cn(
                            "inline-flex items-center gap-1 text-[10px] font-medium px-2 py-0.5 rounded-md",
                            entrada ? "bg-sky-500/15 text-sky-300" : "bg-emerald-500/15 text-emerald-300",
                          )}
                        >
                          {entrada ? <LogIn size={11} /> : <LogOut size={11} />}
                          {entrada ? "Entrada" : "Salida"}
                        </span>
                        <IrVisualizador numero={e.orden.numero} dentroDeBoton>
                          <PlacaBadge placa={e.orden.placa} className="text-[10px]" />
                        </IrVisualizador>
                        <span className="text-sm text-white/85 truncate flex-1 min-w-0">
                          {[e.orden.marca, e.orden.modelo].filter(Boolean).join(" ")}
                          <span className="text-white/60"> · {e.orden.clienteNombre || "—"}</span>
                        </span>
                        <span className="hidden sm:block text-[11px] text-white/60 truncate max-w-48">
                          {entrada ? e.orden.numero : `Recibió ${e.orden.entrega?.recibidoPor || "—"}`}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// =====================================================================
// Caja: ingresos y egresos
// =====================================================================
function TabCaja() {
  const { pagos, compras, gastos, loading, error, subscribe } = useCajaStore();
  const ordenes = useOrdenesStore((s) => s.ordenes);
  const can = useAuthStore((s) => s.can);
  const ahora = useAhora(60_000);
  const [rango, setRango] = useState<Rango>("MES");
  const [filtro, setFiltro] = useState<"" | "INGRESO" | "EGRESO">("");
  const [nuevo, setNuevo] = useState(false);

  useEffect(() => {
    subscribe();
  }, [subscribe]);

  const numeroDe = useMemo(() => new Map(ordenes.map((o) => [o.id, o])), [ordenes]);

  const movimientos = useMemo(() => {
    const desde = desdeRango(rango, ahora);
    return [...pagos, ...compras, ...gastos]
      .filter((m) => m.fecha.getTime() >= desde)
      .sort((a, b) => b.fecha.getTime() - a.fecha.getTime());
  }, [pagos, compras, gastos, rango, ahora]);

  const ingresos = movimientos.filter((m) => m.tipo === "INGRESO").reduce((a, m) => a + m.monto, 0);
  const egresos = movimientos.filter((m) => m.tipo === "EGRESO").reduce((a, m) => a + m.monto, 0);
  const pendiente = ordenes.filter((o) => o.estado !== "CANCELADA").reduce((a, o) => a + Math.max(o.saldoPendiente, 0), 0);
  const visibles = filtro ? movimientos.filter((m) => m.tipo === filtro) : movimientos;

  // por método de pago (ingresos)
  const porMetodo = useMemo(() => {
    const m = new Map<string, number>();
    movimientos.filter((x) => x.tipo === "INGRESO").forEach((x) => m.set(x.metodo || "OTRO", (m.get(x.metodo || "OTRO") || 0) + x.monto));
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }, [movimientos]);

  // últimos 14 días: barras ingreso vs egreso
  const serie = useMemo(() => {
    const dias: { dia: Date; ing: number; egr: number }[] = [];
    for (let i = 13; i >= 0; i--) {
      const d = new Date(ahora - i * 86400000);
      d.setHours(0, 0, 0, 0);
      dias.push({ dia: d, ing: 0, egr: 0 });
    }
    [...pagos, ...compras, ...gastos].forEach((m) => {
      const slot = dias.find((d) => isSameDay(d.dia, m.fecha));
      if (!slot) return;
      if (m.tipo === "INGRESO") slot.ing += m.monto;
      else slot.egr += m.monto;
    });
    return dias;
  }, [pagos, compras, gastos, ahora]);
  const maxSerie = Math.max(1, ...serie.flatMap((d) => [d.ing, d.egr]));

  const concepto = (m: MovimientoCaja) => {
    if (m.fuente !== "PAGO") return m.concepto;
    const o = m.ordenId ? numeroDe.get(m.ordenId) : undefined;
    return o ? `Pago ${o.numero} · ${o.placa}` : m.concepto;
  };

  const exportar = () =>
    descargarCsv("caja.csv", [
      ["Fecha", "Tipo", "Origen", "Concepto", "Detalle", "Método", "Monto", "Registró"],
      ...visibles.map((m) => [
        format(m.fecha, "dd/MM/yyyy HH:mm"),
        m.tipo === "INGRESO" ? "Ingreso" : "Egreso",
        m.fuente === "PAGO" ? "Pago de orden" : m.fuente === "COMPRA" ? "Compra almacén" : "Gasto",
        concepto(m),
        m.detalle || "",
        m.metodo ? metodoPago(m.metodo) : "",
        (m.tipo === "INGRESO" ? m.monto : -m.monto).toFixed(2),
        m.porNombre || "",
      ]),
    ]);

  if (error) return <p className="text-sm text-rose-300">No se pudo cargar la caja: {error}</p>;

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiTile index={0} label="Ingresos" value={ingresos} format={(n) => formatoSoles(n)} icon={<ArrowDownLeft size={18} />} color="#10b981" onClick={() => setFiltro(filtro === "INGRESO" ? "" : "INGRESO")} />
        <KpiTile index={1} label="Egresos" value={egresos} format={(n) => formatoSoles(n)} icon={<ArrowUpRight size={18} />} color="#f43f5e" onClick={() => setFiltro(filtro === "EGRESO" ? "" : "EGRESO")} />
        <KpiTile
          index={2}
          label="Balance del periodo"
          value={ingresos - egresos}
          format={(n) => formatoSoles(n)}
          icon={<CircleDollarSign size={18} />}
          color={ingresos - egresos >= 0 ? "#38bdf8" : "#f59e0b"}
        />
        <KpiTile index={3} label="Pendiente por cobrar" value={pendiente} format={(n) => formatoSoles(n)} icon={<Hourglass size={18} />} color="#f59e0b" />
      </div>

      <div className="grid gap-3 lg:grid-cols-[1fr_280px]">
        <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-4">
          <div className="flex items-center justify-between mb-3">
            <p className="text-sm text-white font-medium">Últimos 14 días</p>
            <div className="flex gap-3 text-[11px] text-white/65">
              <span className="flex items-center gap-1.5">
                <span className="size-2 rounded-sm bg-emerald-400" /> Ingresos
              </span>
              <span className="flex items-center gap-1.5">
                <span className="size-2 rounded-sm bg-rose-400" /> Egresos
              </span>
            </div>
          </div>
          <div className="flex items-end gap-1.5 h-36">
            {serie.map((d, i) => (
              <div
                key={d.dia.toISOString()}
                className="flex-1 flex flex-col items-center gap-1 h-full justify-end group"
                title={`${format(d.dia, "dd MMM", { locale: es })}: +${formatoSoles(d.ing)} / -${formatoSoles(d.egr)}`}
              >
                <div className="w-full flex items-end gap-0.5 h-full">
                  <div
                    className="flex-1 rounded-t bg-emerald-400/80 origin-bottom rv-grow-up group-hover:bg-emerald-300"
                    style={{ height: `${(d.ing / maxSerie) * 100}%`, animationDelay: `${i * 30}ms` }}
                  />
                  <div
                    className="flex-1 rounded-t bg-rose-400/80 origin-bottom rv-grow-up group-hover:bg-rose-300"
                    style={{ height: `${(d.egr / maxSerie) * 100}%`, animationDelay: `${i * 30 + 15}ms` }}
                  />
                </div>
                <span className="text-[9px] text-white/55 tabular-nums">{format(d.dia, "dd")}</span>
              </div>
            ))}
          </div>
        </div>
        <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-4">
          <p className="text-sm text-white font-medium mb-3">Ingresos por método</p>
          {porMetodo.length ? (
            <ul className="flex flex-col gap-2.5">
              {porMetodo.map(([metodo, monto]) => (
                <li key={metodo}>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="text-white/80">{metodoPago(metodo)}</span>
                    <span className="text-white/65 tabular-nums">{formatoSoles(monto)}</span>
                  </div>
                  <Bar value={(monto / Math.max(ingresos, 1)) * 100} color="#10b981" />
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-white/55">Sin ingresos en el periodo.</p>
          )}
        </div>
      </div>

      <div className="flex flex-col lg:flex-row gap-2 lg:items-center">
        <SelectorRango rango={rango} setRango={setRango} />
        {filtro && (
          <button type="button" onClick={() => setFiltro("")} className="inline-flex items-center gap-1 text-xs px-2 h-7 rounded-full bg-white/10 text-white/85 w-fit">
            Solo {filtro === "INGRESO" ? "ingresos" : "egresos"} <X size={12} />
          </button>
        )}
        <div className="lg:ml-auto flex gap-2">
          <button type="button" className={btnGhost} onClick={exportar} disabled={!visibles.length}>
            <Download size={15} /> Exportar
          </button>
          {can("pagos.write") && (
            <button type="button" className={btnPrimary} onClick={() => setNuevo(true)}>
              <Plus size={15} /> Registrar egreso
            </button>
          )}
        </div>
      </div>

      {nuevo && <NuevoGasto onClose={() => setNuevo(false)} />}

      {loading ? (
        <div className="flex items-center gap-2 text-white/65 text-sm py-10 justify-center">
          <Loader2 size={16} className="rv-spin" /> Cargando caja…
        </div>
      ) : visibles.length === 0 ? (
        <Empty icon={<Receipt size={20} />} title="Sin movimientos de dinero en este periodo" />
      ) : (
        <div className="rounded-2xl border border-white/10 overflow-hidden">
          <ul>
            {visibles.map((m, i) => {
              const ing = m.tipo === "INGRESO";
              return (
                <li key={m.id} className="flex items-center gap-3 px-4 py-3 border-b border-white/[0.08] hover:bg-white/[0.04] rv-fade-in" style={stagger(i, 15, 300)}>
                  <div
                    className={cn("size-9 rounded-xl flex items-center justify-center shrink-0", ing ? "bg-emerald-500/15 text-emerald-300" : "bg-rose-500/15 text-rose-300")}
                  >
                    {ing ? <ArrowDownLeft size={16} /> : <ArrowUpRight size={16} />}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm text-white truncate">{concepto(m)}</p>
                    <p className="text-[11px] text-white/60 truncate">
                      {format(m.fecha, "dd MMM yyyy · HH:mm", { locale: es })}
                      {" · "}
                      {m.fuente === "PAGO" ? "Pago de orden" : m.fuente === "COMPRA" ? "Compra de almacén" : "Gasto"}
                      {m.metodo ? ` · ${metodoPago(m.metodo)}` : ""}
                      {m.detalle ? ` · ${m.detalle}` : ""}
                    </p>
                  </div>
                  <span className={cn("text-sm font-semibold tabular-nums whitespace-nowrap", ing ? "text-emerald-300" : "text-rose-300")}>
                    {ing ? "+" : "−"} {formatoSoles(m.monto)}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}

function NuevoGasto({ onClose }: { onClose: () => void }) {
  const registrarGasto = useCajaStore((s) => s.registrarGasto);
  const [concepto, setConcepto] = useState("");
  const [categoria, setCategoria] = useState(CATEGORIAS_GASTO[0]);
  const [monto, setMonto] = useState("");
  const [metodo, setMetodo] = useState("EFECTIVO");
  const [fecha, setFecha] = useState("");
  const [nota, setNota] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const guardar = async () => {
    setEnviando(true);
    setErr(null);
    try {
      await registrarGasto({ concepto, categoria, monto: Number(monto), metodo, fecha: fecha || undefined, nota });
      onClose();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setEnviando(false);
    }
  };

  return (
    <div className="rounded-2xl border border-rose-500/25 bg-rose-500/[0.04] p-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-6 items-end rv-fade-up">
      <label className="flex flex-col gap-1.5 lg:col-span-2">
        <span className="text-xs text-white/70">Concepto</span>
        <input value={concepto} onChange={(e) => setConcepto(e.target.value)} className={inputCls} placeholder="Pago de luz de diciembre" autoFocus />
      </label>
      <label className="flex flex-col gap-1.5">
        <span className="text-xs text-white/70">Categoría</span>
        <select value={categoria} onChange={(e) => setCategoria(e.target.value)} className={selectCls}>
          {CATEGORIAS_GASTO.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1.5">
        <span className="text-xs text-white/70">Monto (S/)</span>
        <input value={monto} onChange={(e) => setMonto(e.target.value.replace(/[^\d.]/g, ""))} className={inputCls} inputMode="decimal" placeholder="0.00" />
      </label>
      <label className="flex flex-col gap-1.5">
        <span className="text-xs text-white/70">Método</span>
        <select value={metodo} onChange={(e) => setMetodo(e.target.value)} className={selectCls}>
          {METODOS_PAGO.map((m) => (
            <option key={m} value={m}>
              {metodoPago(m)}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1.5">
        <span className="text-xs text-white/70">Fecha</span>
        <input type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} className={cn(inputCls, "[color-scheme:dark]")} />
      </label>
      <label className="flex flex-col gap-1.5 sm:col-span-2 lg:col-span-4">
        <span className="text-xs text-white/70">Nota</span>
        <input value={nota} onChange={(e) => setNota(e.target.value)} className={inputCls} placeholder="N° de recibo, proveedor…" />
      </label>
      <div className="flex gap-2 justify-end sm:col-span-2">
        <button type="button" className={btnGhost} onClick={onClose} disabled={enviando}>
          Cancelar
        </button>
        <button type="button" className={btnPrimary} onClick={guardar} disabled={enviando}>
          {enviando ? <Loader2 size={15} className="rv-spin" /> : <Plus size={15} />} Guardar
        </button>
      </div>
      {err && <p className="text-xs text-rose-300 sm:col-span-2 lg:col-span-6">{err}</p>}
    </div>
  );
}

// =====================================================================
// Por cobrar
// =====================================================================
function TabCobrar({ onAbrir }: { onAbrir: (id: string) => void }) {
  const ordenes = useOrdenesStore((s) => s.ordenes);
  const ahora = useAhora(60_000);
  const [orden, setOrden] = useState<"saldo" | "antiguedad">("saldo");

  const deudas = useMemo(() => {
    const base = ordenes.filter((o) => o.estado !== "CANCELADA" && o.saldoPendiente > 0);
    return [...base].sort((a, b) =>
      orden === "saldo"
        ? b.saldoPendiente - a.saldoPendiente
        : (a.fechaIngreso?.getTime() ?? 0) - (b.fechaIngreso?.getTime() ?? 0),
    );
  }, [ordenes, orden]);

  const total = deudas.reduce((a, o) => a + o.saldoPendiente, 0);
  const facturado = deudas.reduce((a, o) => a + o.total, 0);
  const listos = deudas.filter((o) => o.estado === "LISTO" || o.estado === "ENTREGADO");
  const sinCotizar = ordenes.filter((o) => o.estado !== "CANCELADA" && o.estado !== "ENTREGADO" && o.total === 0).length;

  // antigüedad del saldo
  const tramos = useMemo(() => {
    const t = [
      { label: "0–7 días", max: 7, monto: 0, color: "#10b981" },
      { label: "8–15 días", max: 15, monto: 0, color: "#f59e0b" },
      { label: "16–30 días", max: 30, monto: 0, color: "#fb923c" },
      { label: "+30 días", max: Infinity, monto: 0, color: "#f43f5e" },
    ];
    deudas.forEach((o) => {
      const dias = o.fechaIngreso ? (ahora - o.fechaIngreso.getTime()) / 86400000 : 0;
      (t.find((x) => dias <= x.max) ?? t[t.length - 1]).monto += o.saldoPendiente;
    });
    return t;
  }, [deudas, ahora]);

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiTile index={0} label="Total pendiente" value={total} format={(n) => formatoSoles(n)} icon={<Hourglass size={18} />} color="#f59e0b" />
        <KpiTile index={1} label="Órdenes con saldo" value={deudas.length} icon={<Receipt size={18} />} color="#38bdf8" />
        <KpiTile
          index={2}
          label="Listos y sin pagar"
          value={listos.reduce((a, o) => a + o.saldoPendiente, 0)}
          format={(n) => formatoSoles(n)}
          hint={`${listos.length} vehículo(s) esperando pago`}
          icon={<CarFront size={18} />}
          color="#f43f5e"
        />
        <KpiTile index={3} label="Órdenes sin cotizar" value={sinCotizar} hint="Aún no suman al pendiente" icon={<ClipboardList size={18} />} color="#94a3b8" />
      </div>

      {total > 0 && (
        <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-4">
          <div className="flex justify-between items-baseline mb-3">
            <p className="text-sm text-white font-medium">Antigüedad del saldo</p>
            <p className="text-xs text-white/65">
              Cobrado {formatoSoles(facturado - total)} de {formatoSoles(facturado)}
            </p>
          </div>
          <div className="flex h-3 rounded-full overflow-hidden bg-white/[0.07]">
            {tramos
              .filter((t) => t.monto > 0)
              .map((t) => (
                <div
                  key={t.label}
                  className="h-full origin-left rv-grow-x"
                  style={{ width: `${(t.monto / total) * 100}%`, backgroundColor: t.color }}
                  title={`${t.label}: ${formatoSoles(t.monto)}`}
                />
              ))}
          </div>
          <div className="flex flex-wrap gap-4 mt-3">
            {tramos.map((t) => (
              <span key={t.label} className="flex items-center gap-1.5 text-[11px] text-white/70">
                <span className="size-2 rounded-sm" style={{ backgroundColor: t.color }} />
                {t.label}: <span className="text-white/85 tabular-nums">{formatoSoles(t.monto)}</span>
              </span>
            ))}
          </div>
        </div>
      )}

      <div className="flex items-center gap-2">
        <span className="text-xs text-white/60">Ordenar por</span>
        <select value={orden} onChange={(e) => setOrden(e.target.value as "saldo" | "antiguedad")} className={cn(selectCls, "w-44 h-8 text-xs")}>
          <option value="saldo">Mayor saldo</option>
          <option value="antiguedad">Más antiguas</option>
        </select>
      </div>

      {deudas.length === 0 ? (
        <Empty icon={<Wallet size={20} />} title="No hay saldos pendientes" hint="Todas las órdenes cotizadas están pagadas." />
      ) : (
        <ul className="flex flex-col gap-2">
          {deudas.map((o, i) => {
            const pct = o.total > 0 ? (o.totalPagado / o.total) * 100 : 0;
            const dias = o.fechaIngreso ? Math.floor((ahora - o.fechaIngreso.getTime()) / 86400000) : 0;
            return (
              <li key={o.id} className="rv-fade-up" style={stagger(i, 30)}>
                <button
                  type="button"
                  onClick={() => onAbrir(o.id)}
                  className="w-full grid grid-cols-[auto_1fr_auto] sm:grid-cols-[auto_1fr_200px_auto] items-center gap-3 rounded-xl border border-white/10 bg-white/[0.05] hover:bg-white/[0.06] px-4 py-3 text-left transition-colors"
                >
                  <PlacaBadge placa={o.placa} />
                  <div className="min-w-0">
                    <p className="text-sm text-white truncate">
                      {o.clienteNombre || "—"} <span className="text-white/60">· {o.numero}</span>
                    </p>
                    <p className="text-[11px] text-white/60">
                      {estadoOT(o.estado).toLowerCase()} · hace {dias} día(s)
                    </p>
                  </div>
                  <div className="hidden sm:block">
                    <Bar value={pct} color="#2dd4bf" />
                    <p className="text-[10px] text-white/60 mt-1 tabular-nums">
                      Pagado {formatoSoles(o.totalPagado)} de {formatoSoles(o.total)}
                    </p>
                  </div>
                  <span className="text-sm font-semibold text-amber-300 tabular-nums whitespace-nowrap">{formatoSoles(o.saldoPendiente)}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
