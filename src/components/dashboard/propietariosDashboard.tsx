"use client";

// Panel de propietarios (Anderson + Jadhyra): responde en tiempo real las
// preguntas del negocio — cuántos carros hay, cuánto se vendió y cobró, cuánto
// se gana, qué problemas de calidad hay y de dónde vienen los próximos carros.
// Cada número lleva a su detalle.
import { useEffect, useState } from "react";
import { format, startOfMonth, subMonths, addMonths, startOfDay } from "date-fns";
import { es } from "date-fns/locale";
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  BadgeCheck,
  Banknote,
  CalendarCheck,
  Car,
  ChevronRight,
  ClipboardCheck,
  Clock,
  Coins,
  Crown,
  FileText,
  Hourglass,
  KeyRound,
  Megaphone,
  Package,
  Percent,
  RotateCcw,
  Smile,
  Stethoscope,
  Wallet,
  Wrench,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { AREAS_TODAS, columnaTablero, estadoPaso } from "@/lib/flujo";
import { finanzasOrden, indexarFuentes, resumirFinanzas, colorMargen } from "@/lib/finanzas";
import { alertasLead, embudo } from "@/lib/leads";
import { useOrdenesStore, type OrdenTrabajo } from "@/stores/useOrdenesStore";
import { useFinanzasStore } from "@/stores/useFinanzasStore";
import { useCajaStore } from "@/stores/useCajaStore";
import { useLeadsStore } from "@/stores/useLeadsStore";
import { nivelStock, useAlmacenStore } from "@/stores/useAlmacenStore";
import { useDashboardStore } from "@/stores/dashboardStore";
import { useAuthStore } from "@/stores/useAuthStore";
import { AnimatedNumber, LiveDot, formatoSoles, stagger, useAhora } from "@/components/kit";

type Mes = "ACTUAL" | "ANTERIOR";
const DIA = 864e5;
/** sin movimiento en la orden por más de estos días = trabajo detenido */
const DIAS_DETENIDO = 3;

type Nivel = "rojo" | "ambar";
type Alerta = { id: string; nivel: Nivel; titulo: string; detalle: string; n: number; seccion: string };

function rangoMes(base: Date): [Date, Date] {
  const a = startOfMonth(base);
  return [a, addMonths(a, 1)];
}
const en = (d: Date | null | undefined, [a, b]: [Date, Date]) => !!d && d >= a && d < b;
const activa = (o: OrdenTrabajo) => o.estado !== "CANCELADA" && !o.entrega;

export default function PropietariosDashboard() {
  const ordenes = useOrdenesStore((s) => s.ordenes);
  const fin = useFinanzasStore();
  const caja = useCajaStore();
  const { leads, subscribe: subLeads } = useLeadsStore();
  const materiales = useAlmacenStore((s) => s.materiales);
  const setSection = useDashboardStore((s) => s.setSection);
  const nombre = useAuthStore((s) => s.profile?.nombre ?? "");
  const ahora = useAhora(60_000);
  const [mes, setMes] = useState<Mes>("ACTUAL");

  useEffect(() => {
    useFinanzasStore.getState().subscribe();
    useCajaStore.getState().subscribe();
    subLeads();
  }, [subLeads]);

  const base = mes === "ACTUAL" ? new Date(ahora) : subMonths(new Date(ahora), 1);
  const rango = rangoMes(base);
  const rangoPrev = rangoMes(subMonths(base, 1));

  // el React Compiler memoiza este cálculo
  const d = (() => {
    const fuentes = indexarFuentes({ materiales: fin.materiales, destajos: fin.destajos, retrabajos: fin.retrabajos, costos: fin.costos });
    const delMes = (r: [Date, Date]) => ordenes.filter((o) => o.estado !== "CANCELADA" && en(o.fechaIngreso, r));
    const resumen = (r: [Date, Date]) => resumirFinanzas(delMes(r).map((o) => finanzasOrden(o, fuentes.get(o.numero))));
    const cobradoEn = (r: [Date, Date]) => caja.pagos.filter((p) => en(p.fecha, r)).reduce((a, p) => a + p.monto, 0);
    const leadsEn = (r: [Date, Date]) => leads.filter((l) => en(l.creadoEn, r));
    const pasos = (r: [Date, Date]) => Object.fromEntries(embudo(leadsEn(r)).map((p) => [p.id, p.n]));

    const act = ordenes.filter(activa);
    const hoy = startOfDay(new Date(ahora));
    const atrasadas = act.filter((o) => o.fechaPrometida && o.fechaPrometida.getTime() < ahora);
    const porEntregar = act.filter((o) => columnaTablero(o) === "ENTREGA");
    const porCobrar = ordenes.filter((o) => o.estado !== "CANCELADA").reduce((a, o) => a + Math.max(0, o.saldoPendiente || 0), 0);

    // calidad: etapas aprobadas sin haber sido devueltas (órdenes del mes)
    let etapasAprobadas = 0;
    let alPrimero = 0;
    for (const o of delMes(rango))
      for (const a of AREAS_TODAS)
        if (o.areas.includes(a) && estadoPaso(o, a) === "APROBADO") {
          etapasAprobadas++;
          if (!(o.flujo?.[a]?.reprocesos ?? 0)) alPrimero++;
        }
    const numerosMes = new Set(delMes(rango).map((o) => o.numero));
    const retrabajosMes = fin.retrabajos.filter((r) => numerosMes.has(r.ordenNumero)).length;
    const retrabajosAbiertos = fin.retrabajos.filter((r) => r.estado === "ABIERTO");
    const conProblemas = act.filter(
      (o) =>
        o.areas.some((a) => estadoPaso(o, a) === "OBSERVADO") ||
        estadoPaso(o, "CALIDAD") === "OBSERVADO" ||
        retrabajosAbiertos.some((r) => r.ordenNumero === o.numero),
    );

    const destajosPorPagar = fin.destajos.filter((x) => x.estado === "POR_AUTORIZAR");
    const montoPorPagar = destajosPorPagar.reduce((a, x) => a + Math.max(0, x.valorizacion - x.pagadoTotal), 0);

    // ---- alertas (sección 29) ----
    const alertas: Alerta[] = [];
    const push = (a: Omit<Alerta, "n"> & { lista: unknown[] }) => {
      if (a.lista.length) alertas.push({ id: a.id, nivel: a.nivel, titulo: a.titulo, detalle: a.detalle, seccion: a.seccion, n: a.lista.length });
    };
    const placas = (l: OrdenTrabajo[]) => l.slice(0, 4).map((o) => o.placa).join(", ") + (l.length > 4 ? "…" : "");
    push({ id: "atrasado", nivel: "rojo", titulo: "Vehículos atrasados", detalle: placas(atrasadas), seccion: "Tablero", lista: atrasadas });
    const saldoEntrega = act.filter((o) => ["PAGO", "ENTREGA", "CALIDAD"].includes(columnaTablero(o)) && o.saldoPendiente > 0 && !o.excepcionSaldo);
    push({ id: "saldo", nivel: "rojo", titulo: "Saldo pendiente próximo a entrega", detalle: placas(saldoEntrega), seccion: "Registros", lista: saldoEntrega });
    const sinRevisar = act.filter((o) => o.areas.some((a) => estadoPaso(o, a) === "TERMINADO"));
    push({ id: "revision", nivel: "ambar", titulo: "Trabajo terminado sin revisión", detalle: placas(sinRevisar), seccion: "Producción", lista: sinRevisar });
    const detenidas = act.filter((o) => o.actualizadoEn && ahora - o.actualizadoEn.getTime() > DIAS_DETENIDO * DIA);
    push({ id: "detenido", nivel: "ambar", titulo: `Sin actualización hace más de ${DIAS_DETENIDO} días`, detalle: placas(detenidas), seccion: "Tablero", lista: detenidas });
    push({ id: "destajo", nivel: "ambar", titulo: "Destajeros esperando aprobación de pago", detalle: formatoSoles(montoPorPagar, 0), seccion: "Producción", lista: destajosPorPagar });
    push({ id: "retrabajo", nivel: "rojo", titulo: "Retrabajos abiertos", detalle: retrabajosAbiertos.slice(0, 4).map((r) => r.ordenNumero).join(", "), seccion: "Producción", lista: retrabajosAbiertos });
    const stock = materiales.filter((m) => m.activo && nivelStock(m) !== "OK");
    push({ id: "stock", nivel: "ambar", titulo: "Material bajo stock", detalle: stock.slice(0, 4).map((m) => m.nombre).join(", "), seccion: "Almacén", lista: stock });
    const al = leads.flatMap((l) => alertasLead(l, ahora).map((a) => a.tipo));
    push({ id: "lead", nivel: "rojo", titulo: "Leads sin contactar (más de 24 h)", detalle: "Primer contacto pendiente", seccion: "Comercial", lista: al.filter((t) => t === "SIN_CONTACTO") });
    push({ id: "cotiz", nivel: "ambar", titulo: "Cotizaciones sin seguimiento", detalle: "Más de 3 días sin contacto", seccion: "Comercial", lista: al.filter((t) => t === "COTIZACION_SIN_SEGUIMIENTO" || t === "SEGUIMIENTO_VENCIDO") });
    alertas.sort((a, b) => (a.nivel === b.nivel ? b.n - a.n : a.nivel === "rojo" ? -1 : 1));

    return {
      enTaller: act.length,
      atrasadas: atrasadas.length,
      porEntregar: porEntregar.length,
      fin: resumen(rango),
      finPrev: resumen(rangoPrev),
      cobrado: cobradoEn(rango),
      cobradoPrev: cobradoEn(rangoPrev),
      porCobrar,
      embudo: pasos(rango),
      embudoPrev: pasos(rangoPrev),
      nuevos: delMes(rango).length,
      nuevosPrev: delMes(rangoPrev).length,
      calidadPct: etapasAprobadas ? alPrimero / etapasAprobadas : null,
      etapasAprobadas,
      retrabajosMes,
      conProblemas: conProblemas.length,
      hoy: {
        leads: leads.filter((l) => l.creadoEn >= hoy).length,
        cobrado: caja.pagos.filter((p) => p.fecha >= hoy).reduce((a, p) => a + p.monto, 0),
        ingresos: ordenes.filter((o) => o.fechaIngreso && o.fechaIngreso >= hoy).length,
        entregas: ordenes.filter((o) => o.entrega?.fecha && o.entrega.fecha >= hoy).length,
      },
      montoPorPagar,
      destajosPorPagar: destajosPorPagar.length,
      alertas,
    };
  })();

  const ir = (s: string) => setSection(s);
  const etiquetaMes = format(rango[0], "MMMM yyyy", { locale: es });
  const totalAlertas = d.alertas.reduce((a, x) => a + x.n, 0);
  const margenPct = d.fin.margenPct;

  return (
    <div className="flex flex-col gap-6 p-4 md:p-6 lg:p-8">
      <header className="rv-fade-up flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] uppercase tracking-[0.18em] text-amber-300/90 flex items-center gap-1.5">
            <Crown size={13} /> Renova Car Premium
          </p>
          <h1 className="text-2xl font-semibold text-white mt-0.5">Panel de propietarios</h1>
          <p className="text-sm text-white/65 mt-0.5 flex items-center gap-2">
            <LiveDot /> En vivo · {format(new Date(ahora), "EEEE d 'de' MMMM", { locale: es })}
            {nombre && <span className="text-white/45">· Hola, {nombre.split(" ")[0]}</span>}
          </p>
        </div>
        <div className="flex gap-1 rounded-xl border border-white/10 bg-white/[0.05] p-1">
          {(
            [
              ["ACTUAL", "Este mes"],
              ["ANTERIOR", "Mes anterior"],
            ] as [Mes, string][]
          ).map(([id, l]) => (
            <button
              key={id}
              type="button"
              onClick={() => setMes(id)}
              className={cn("px-3 h-8 rounded-lg text-xs transition-colors", mes === id ? "bg-brand-600 text-white" : "text-white/70 hover:text-white hover:bg-white/10")}
            >
              {l}
            </button>
          ))}
        </div>
      </header>

      {/* Hoy */}
      <div className="flex flex-wrap gap-2 rv-fade-up" style={stagger(1)}>
        <ChipHoy icon={<Car size={14} />} label="Ingresaron hoy" v={String(d.hoy.ingresos)} onClick={() => ir("Tablero")} />
        <ChipHoy icon={<KeyRound size={14} />} label="Entregados hoy" v={String(d.hoy.entregas)} onClick={() => ir("Registros")} />
        <ChipHoy icon={<Megaphone size={14} />} label="Leads nuevos hoy" v={String(d.hoy.leads)} onClick={() => ir("Comercial")} />
        <ChipHoy icon={<Banknote size={14} />} label="Cobrado hoy" v={formatoSoles(d.hoy.cobrado, 0)} onClick={() => ir("Registros")} />
        <ChipHoy
          icon={<Hourglass size={14} />}
          label="Pagos a destajeros por autorizar"
          v={d.destajosPorPagar ? `${d.destajosPorPagar} · ${formatoSoles(d.montoPorPagar, 0)}` : "0"}
          alerta={d.destajosPorPagar > 0}
          onClick={() => ir("Producción")}
        />
      </div>

      <div className="grid gap-5 xl:grid-cols-[1fr_340px]">
        <div className="flex flex-col gap-5">
          <Bloque titulo="Taller ahora" icon={<Wrench size={14} />} i={2}>
            <Numero grande icon={<Car size={18} />} color="#38bdf8" label="Vehículos en taller" v={d.enTaller} onClick={() => ir("Tablero")} />
            <Numero grande icon={<AlertTriangle size={18} />} color={d.atrasadas ? "#f43f5e" : "#10b981"} label="Atrasados" v={d.atrasadas} hint={d.atrasadas ? "Pasaron la fecha prometida" : "Todo a tiempo"} onClick={() => ir("Tablero")} />
            <Numero grande icon={<KeyRound size={18} />} color="#f59e0b" label="Por entregar" v={d.porEntregar} hint="Calidad y pago aprobados" onClick={() => ir("Tablero")} />
          </Bloque>

          <Bloque titulo={`Dinero · ${etiquetaMes}`} icon={<Coins size={14} />} i={3}>
            <Numero icon={<FileText size={18} />} color="#10b981" label="Venta del mes" v={d.fin.venta} fmt={(n) => formatoSoles(n, 0)} delta={[d.fin.venta, d.finPrev.venta]} onClick={() => ir("Finanzas")} />
            <Numero icon={<Wallet size={18} />} color="#2dd4bf" label="Cobrado" v={d.cobrado} fmt={(n) => formatoSoles(n, 0)} delta={[d.cobrado, d.cobradoPrev]} onClick={() => ir("Registros")} />
            <Numero icon={<Clock size={18} />} color="#fbbf24" label="Por cobrar" v={d.porCobrar} fmt={(n) => formatoSoles(n, 0)} hint="Saldo de todas las órdenes" onClick={() => ir("Registros")} />
            <Numero
              icon={<Percent size={18} />}
              color={margenPct == null ? "#94a3b8" : colorMargen(margenPct)}
              label="Margen"
              v={margenPct == null ? 0 : Math.round(margenPct * 100)}
              fmt={(n) => (margenPct == null ? "—" : `${n}%`)}
              hint={margenPct == null ? "Sin ventas cotizadas" : `${formatoSoles(d.fin.margen, 0)} de ganancia bruta`}
              onClick={() => ir("Finanzas")}
            />
          </Bloque>

          <Bloque titulo={`Comercial · ${etiquetaMes}`} icon={<Megaphone size={14} />} i={4}>
            <Numero icon={<Megaphone size={18} />} color="#38bdf8" label="Leads" v={d.embudo.LEADS ?? 0} delta={[d.embudo.LEADS ?? 0, d.embudoPrev.LEADS ?? 0]} onClick={() => ir("Comercial")} />
            <Numero icon={<Stethoscope size={18} />} color="#a78bfa" label="Diagnósticos" v={d.embudo.DIAGNOSTICOS ?? 0} delta={[d.embudo.DIAGNOSTICOS ?? 0, d.embudoPrev.DIAGNOSTICOS ?? 0]} onClick={() => ir("Comercial")} />
            <Numero icon={<FileText size={18} />} color="#f59e0b" label="Cotizaciones" v={d.embudo.COTIZACIONES ?? 0} delta={[d.embudo.COTIZACIONES ?? 0, d.embudoPrev.COTIZACIONES ?? 0]} onClick={() => ir("Comercial")} />
            <Numero icon={<CalendarCheck size={18} />} color="#10b981" label="Nuevos vehículos" v={d.nuevos} delta={[d.nuevos, d.nuevosPrev]} onClick={() => ir("Órdenes")} />
          </Bloque>

          <Bloque titulo={`Calidad · ${etiquetaMes}`} icon={<BadgeCheck size={14} />} i={5}>
            <Numero
              icon={<ClipboardCheck size={18} />}
              color={d.calidadPct == null ? "#94a3b8" : d.calidadPct >= 0.9 ? "#10b981" : d.calidadPct >= 0.75 ? "#f59e0b" : "#f43f5e"}
              label="Calidad al 1er control"
              v={d.calidadPct == null ? 0 : Math.round(d.calidadPct * 100)}
              fmt={(n) => (d.calidadPct == null ? "—" : `${n}%`)}
              hint={d.etapasAprobadas ? `${d.etapasAprobadas} etapa(s) aprobadas` : "Aún sin etapas aprobadas"}
              onClick={() => ir("Producción")}
            />
            <Numero icon={<RotateCcw size={18} />} color={d.retrabajosMes ? "#f43f5e" : "#10b981"} label="Retrabajos" v={d.retrabajosMes} hint={`${d.conProblemas} vehículo(s) con problemas ahora`} onClick={() => ir("Producción")} />
            <Numero icon={<Smile size={18} />} color="#94a3b8" label="Satisfacción" v={0} fmt={() => "—"} hint="Se medirá con la postventa" />
          </Bloque>
        </div>

        {/* Alertas */}
        <section className="rounded-2xl border border-white/10 bg-white/[0.04] p-4 flex flex-col gap-3 h-fit rv-fade-up" style={stagger(3)}>
          <div className="flex items-center justify-between">
            <p className="text-sm font-semibold text-white flex items-center gap-2">
              <AlertTriangle size={16} className={totalAlertas ? "text-rose-300" : "text-emerald-300"} /> Alertas
            </p>
            <span className={cn("min-w-7 h-7 px-2 rounded-full text-sm font-semibold flex items-center justify-center tabular-nums", totalAlertas ? "bg-rose-500/20 text-rose-200" : "bg-emerald-500/15 text-emerald-200")}>
              <AnimatedNumber value={totalAlertas} />
            </span>
          </div>
          {!d.alertas.length ? (
            <p className="text-xs text-white/60 py-6 text-center">Sin alertas. Todo bajo control. ✨</p>
          ) : (
            <ul className="flex flex-col gap-1.5">
              {d.alertas.map((a, i) => (
                <li key={a.id} className="rv-fade-in" style={stagger(i, 40, 400)}>
                  <button
                    type="button"
                    onClick={() => ir(a.seccion)}
                    className={cn(
                      "w-full text-left rounded-xl border px-3 py-2.5 flex items-center gap-3 transition-colors",
                      a.nivel === "rojo" ? "border-rose-400/25 bg-rose-500/[0.07] hover:bg-rose-500/[0.12]" : "border-amber-400/20 bg-amber-400/[0.05] hover:bg-amber-400/[0.1]",
                    )}
                  >
                    <span className={cn("size-2 rounded-full shrink-0", a.nivel === "rojo" ? "bg-rose-400" : "bg-amber-300")} />
                    <span className="flex-1 min-w-0">
                      <span className="block text-[13px] text-white leading-tight">{a.titulo}</span>
                      {a.detalle && <span className="block text-[11px] text-white/55 truncate mt-0.5">{a.detalle}</span>}
                    </span>
                    <span className="text-sm font-semibold tabular-nums text-white/90">{a.n}</span>
                    <ChevronRight size={14} className="text-white/40" />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <p className="text-[10px] text-white/40 flex items-center gap-1.5 pt-1">
            <Package size={11} /> Pulsa una alerta para ir a la sección donde se resuelve.
          </p>
        </section>
      </div>
    </div>
  );
}

function Bloque({ titulo, icon, i, children }: { titulo: string; icon: React.ReactNode; i: number; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-2.5 rv-fade-up" style={stagger(i)}>
      <p className="text-[11px] uppercase tracking-[0.14em] text-white/55 flex items-center gap-1.5 first-letter:uppercase">
        {icon} {titulo}
      </p>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 [&:has(>:nth-child(3):last-child)]:lg:grid-cols-3">{children}</div>
    </section>
  );
}

function Numero({
  icon,
  color,
  label,
  v,
  fmt,
  hint,
  delta,
  grande,
  onClick,
}: {
  icon: React.ReactNode;
  color: string;
  label: string;
  v: number;
  fmt?: (n: number) => string;
  hint?: string;
  delta?: [number, number];
  grande?: boolean;
  onClick?: () => void;
}) {
  const Comp = onClick ? "button" : "div";
  let deltaEl: React.ReactNode = null;
  if (delta) {
    const [a, b] = delta;
    if (b > 0 || a > 0) {
      const pct = b > 0 ? Math.round(((a - b) / b) * 100) : null;
      const sube = a >= b;
      deltaEl = (
        <span className={cn("inline-flex items-center gap-0.5 text-[11px] tabular-nums", a === b ? "text-white/50" : sube ? "text-emerald-300" : "text-rose-300")}>
          {a !== b && (sube ? <ArrowUpRight size={12} /> : <ArrowDownRight size={12} />)}
          {pct == null ? "nuevo" : `${pct > 0 ? "+" : ""}${pct}%`} vs mes anterior
        </span>
      );
    }
  }
  return (
    <Comp
      type={onClick ? "button" : undefined}
      onClick={onClick}
      data-tour="kpi"
      className={cn(
        "relative overflow-hidden text-left rounded-2xl border border-white/10 bg-white/[0.05] p-4 flex flex-col gap-1",
        onClick && "rv-lift hover:border-white/25 hover:bg-white/[0.08] cursor-pointer transition-colors",
      )}
    >
      <span aria-hidden className="absolute inset-x-0 top-0 h-px" style={{ background: `linear-gradient(90deg, transparent, ${color}aa, transparent)` }} />
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs text-white/65">{label}</span>
        <span className="size-8 rounded-lg flex items-center justify-center shrink-0" style={{ backgroundColor: `${color}1f`, color }}>
          {icon}
        </span>
      </div>
      <span className={cn("font-semibold text-white tabular-nums leading-tight", grande ? "text-4xl" : "text-2xl")}>
        <AnimatedNumber value={v} format={fmt} />
      </span>
      {deltaEl}
      {hint && <span className="text-[11px] text-white/50">{hint}</span>}
    </Comp>
  );
}

function ChipHoy({ icon, label, v, alerta, onClick }: { icon: React.ReactNode; label: string; v: string; alerta?: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "h-9 px-3 rounded-xl border text-xs inline-flex items-center gap-2 transition-colors",
        alerta ? "border-amber-400/35 bg-amber-400/10 text-amber-100 hover:bg-amber-400/15" : "border-white/10 bg-white/[0.05] text-white/75 hover:text-white hover:bg-white/[0.09]",
      )}
    >
      {icon} {label} <span className="font-semibold text-white tabular-nums">{v}</span>
    </button>
  );
}
