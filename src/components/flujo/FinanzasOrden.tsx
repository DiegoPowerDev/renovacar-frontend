"use client";

// Estado financiero de una orden: VENTA − COSTOS = MARGEN BRUTO, con el detalle
// de cobros y de cada costo (materiales, destajos, reprocesos y otros).
import { useEffect, useMemo, useState } from "react";
import { format } from "date-fns";
import { Ban, Loader2, Plus, Wallet } from "lucide-react";
import { cn } from "@/lib/utils";
import { AREA_LABEL, type Area } from "@/lib/flujo";
import { METODOS_PAGO, metodoPago } from "@/lib/etiquetas";
import {
  TIPO_COSTO_LABEL,
  colorMargen,
  finanzasOrden,
  indexarFuentes,
  type TipoCostoOrden,
} from "@/lib/finanzas";
import { useAuthStore } from "@/stores/useAuthStore";
import { useOrdenesStore, type Pago } from "@/stores/useOrdenesStore";
import { guardarCostoPlanilla, useFinanzasStore } from "@/stores/useFinanzasStore";
import { btnGhost, btnPrimary, formatoSoles, inputCls, selectCls } from "@/components/kit";

/** Adelanto, segundo pago… y "pago final" solo si ya no queda saldo */
function nombrePago(i: number, total: number, conSaldo: boolean) {
  if (i === 0) return total === 1 && !conSaldo ? "Pago completo" : "Adelanto";
  if (i === total - 1 && !conSaldo) return "Pago final";
  return i === 1 ? "Segundo pago" : `Pago ${i + 1}`;
}

export const COLORES_COSTO = {
  materiales: "#10b981",
  destajos: "#eab308",
  manoObra: "#38bdf8",
  reprocesos: "#f43f5e",
  otros: "#a78bfa",
};

export default function FinanzasOrden({ ordenId }: { ordenId: string }) {
  const orden = useOrdenesStore((s) => s.ordenes.find((o) => o.id === ordenId));
  const obtenerResumenPagos = useOrdenesStore((s) => s.obtenerResumenPagos);
  const can = useAuthStore((s) => s.can);
  const { materiales, destajos, retrabajos, costos, cargando, error, subscribe, agregarCosto, anularCosto } =
    useFinanzasStore();
  const [pagos, setPagos] = useState<Pago[] | null>(null);
  const [form, setForm] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    subscribe();
  }, [subscribe]);

  const totalPagado = orden?.totalPagado;
  const numero = orden?.numero;
  useEffect(() => {
    if (!numero) return;
    let vivo = true;
    obtenerResumenPagos(numero)
      .then((r) => vivo && setPagos([...r.pagos].sort((a, b) => (a.fecha?.getTime() ?? 0) - (b.fecha?.getTime() ?? 0))))
      .catch(() => vivo && setPagos([]));
    return () => {
      vivo = false;
    };
  }, [numero, totalPagado, obtenerResumenPagos]);

  const fuentes = useMemo(
    () => (numero ? indexarFuentes({ materiales, destajos, retrabajos, costos }).get(numero) : undefined),
    [numero, materiales, destajos, retrabajos, costos],
  );

  if (!orden) return <p className="text-sm text-white/60">Orden no encontrada.</p>;
  const f = finanzasOrden(orden, fuentes);
  const color = colorMargen(f.margenPct);

  const matsAgrupados = (() => {
    const m = new Map<string, { nombre: string; unidad: string; cantidad: number; costo: number }>();
    (fuentes?.materiales ?? []).forEach((x) => {
      const k = `${x.materialNombre}|${x.unidad}`;
      const a = m.get(k) ?? { nombre: x.materialNombre, unidad: x.unidad, cantidad: 0, costo: 0 };
      a.cantidad += x.cantidad;
      a.costo += x.costo;
      m.set(k, a);
    });
    return [...m.values()].sort((a, b) => b.costo - a.costo);
  })();
  const deLaOrden = costos.filter((c) => c.ordenNumero === orden.numero);
  const otrosTodos = deLaOrden.filter((c) => c.tipo !== "MANO_OBRA");
  const moManual = deLaOrden.filter((c) => c.tipo === "MANO_OBRA" && c.origen !== "PLANILLA");
  // etapas en planilla (tengan o no costo definido) + costos de planilla de etapas que ya no están en planilla
  const etapasPlanilla = orden.areas.filter((a) => orden.flujo?.[a]?.modalidad === "PLANILLA");
  const planillaPorEtapa = new Map(
    deLaOrden.filter((c) => c.origen === "PLANILLA" && c.etapa).map((c) => [c.etapa as Area, c]),
  );
  const etapasMO = [...new Set([...etapasPlanilla, ...[...planillaPorEtapa.values()].filter((c) => !c.anulado).map((c) => c.etapa as Area)])];
  const sinCostoPl = etapasPlanilla.filter((a) => {
    const c = planillaPorEtapa.get(a);
    return !c || c.anulado;
  });
  const editaPlanilla = can("finanzas.margen") || can("destajos.valorizar");

  const segmentos = [
    { k: "Materiales", v: f.costoMateriales, c: COLORES_COSTO.materiales },
    { k: "Destajos", v: f.costoDestajos, c: COLORES_COSTO.destajos },
    { k: "Mano de obra", v: f.costoManoObra, c: COLORES_COSTO.manoObra },
    { k: "Reprocesos", v: f.costoReprocesos, c: COLORES_COSTO.reprocesos },
    { k: "Otros", v: f.costoOtros, c: COLORES_COSTO.otros },
  ];
  const base = Math.max(f.venta, f.costoTotal, 1);

  return (
    <div className="flex flex-col gap-5">
      {error && <p className="text-xs text-rose-300">No se pudo cargar todo: {error}</p>}

      {/* Resultado */}
      <section className="rounded-2xl border border-white/10 bg-white/[0.05] p-4 rv-fade-up">
        <div className="flex items-end justify-between gap-3">
          <div>
            <p className="text-[11px] uppercase tracking-wider text-white/55">Margen bruto</p>
            <p className="text-2xl font-semibold tabular-nums" style={{ color }}>
              {formatoSoles(f.margen)}
            </p>
          </div>
          <div className="text-right">
            <p className="text-3xl font-semibold tabular-nums" style={{ color }}>
              {f.margenPct == null ? "—" : `${Math.round(f.margenPct * 100)}%`}
            </p>
            <p className="text-[11px] text-white/55">{f.sinCotizar ? "Aún sin cotizar" : "de la venta"}</p>
          </div>
        </div>
        <div className="mt-3 h-2.5 rounded-full bg-white/[0.07] overflow-hidden flex">
          {segmentos.map((s) =>
            s.v > 0 ? (
              <span
                key={s.k}
                title={`${s.k}: ${formatoSoles(s.v)}`}
                className="h-full transition-[width] duration-700"
                style={{ width: `${(s.v / base) * 100}%`, backgroundColor: s.c }}
              />
            ) : null,
          )}
          {f.margen > 0 && <span className="h-full bg-white/15" style={{ width: `${(f.margen / base) * 100}%` }} />}
        </div>
        <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-white/65">
          {segmentos.map((s) => (
            <span key={s.k} className="inline-flex items-center gap-1">
              <span className="size-1.5 rounded-full" style={{ backgroundColor: s.c }} />
              {s.k} {formatoSoles(s.v)}
            </span>
          ))}
        </div>
        <div className="mt-4 grid grid-cols-3 gap-2 text-center">
          <Dato label="Venta" v={f.venta} />
          <Dato label="Costo" v={f.costoTotal} />
          <Dato label="Pendiente" v={f.pendiente} tono={f.pendiente > 0 ? "#f59e0b" : undefined} />
        </div>
        <p className="mt-3 text-[11px] text-white/55 leading-relaxed">
          Utilidad real a hoy: <span className="text-white/85 tabular-nums">{formatoSoles(f.utilidadReal)}</span> (lo cobrado
          menos material usado, destajos pagados, reprocesos y costos pagados).
        </p>
      </section>

      {/* Ingresos */}
      <section>
        <Titulo>Ingresos · cobrado {formatoSoles(f.cobrado)}</Titulo>
        {pagos == null ? (
          <Loader2 size={16} className="animate-spin text-white/50" />
        ) : !pagos.length ? (
          <p className="text-xs text-white/55">Aún no hay pagos del cliente.</p>
        ) : (
          <Lista>
            {pagos.map((p, i) => (
              <Linea
                key={p.id}
                izq={nombrePago(i, pagos.length, f.pendiente > 0)}
                sub={`${p.fecha ? format(p.fecha, "dd/MM/yy") : "—"} · ${metodoPago(p.metodo)}`}
                der={formatoSoles(p.monto)}
                tono="#34d399"
              />
            ))}
          </Lista>
        )}
      </section>

      {/* Costos */}
      <section className="flex flex-col gap-4">
        <Bloque titulo="Materiales" total={f.costoMateriales} color={COLORES_COSTO.materiales} vacio="Sin salidas de almacén cargadas a esta orden." cargando={cargando}>
          {matsAgrupados.map((m) => (
            <Linea key={m.nombre + m.unidad} izq={m.nombre} sub={`${Math.round(m.cantidad * 100) / 100} ${m.unidad}`} der={formatoSoles(m.costo)} />
          ))}
        </Bloque>
        <Bloque titulo="Destajos" total={f.costoDestajos} color={COLORES_COSTO.destajos} vacio="Ninguna etapa a destajo." cargando={cargando}>
          {(fuentes?.destajos ?? []).map((d) => (
            <Linea
              key={d.etapa}
              izq={`${AREA_LABEL[d.etapa] ?? d.etapa} · ${d.trabajadorNombre}`}
              sub={d.pagadoTotal >= d.valorizacion ? "Pagado" : d.pagadoTotal > 0 ? `Pagado ${formatoSoles(d.pagadoTotal)}` : "Por pagar"}
              der={formatoSoles(d.valorizacion)}
            />
          ))}
        </Bloque>
        <Bloque
          titulo="Mano de obra (planilla)"
          total={f.costoManoObra}
          color={COLORES_COSTO.manoObra}
          vacio="Ninguna etapa en planilla."
          cargando={cargando}
        >
          {etapasMO.map((a) => (
            <LineaPlanilla
              key={a}
              area={a}
              trabajador={orden.flujo?.[a]?.responsableNombre ?? planillaPorEtapa.get(a)?.trabajadorNombre ?? "—"}
              costo={planillaPorEtapa.get(a)}
              puedeEditar={editaPlanilla}
              onSave={(v) =>
                guardarCostoPlanilla(orden, a, {
                  ...v,
                  trabajadorNombre: orden.flujo?.[a]?.responsableNombre ?? planillaPorEtapa.get(a)?.trabajadorNombre ?? "—",
                })
              }
            />
          ))}
          {moManual.map((c) => (
            <OtroCosto
              key={c.id}
              c={c}
              puedeAnular={can("finanzas.margen")}
              onAnular={async (motivo) => {
                try {
                  await anularCosto(c.id, motivo);
                } catch (e) {
                  setMsg((e as Error).message);
                }
              }}
            />
          ))}
        </Bloque>
        {sinCostoPl.length > 0 && (
          <p className="-mt-2 text-[11px] text-amber-200/90">
            Falta definir la mano de obra de: {sinCostoPl.map((a) => AREA_LABEL[a] ?? a).join(", ")}. Mientras tanto el margen sale más alto de lo real.
          </p>
        )}
        <Bloque titulo="Reprocesos" total={f.costoReprocesos} color={COLORES_COSTO.reprocesos} vacio="Sin retrabajos." cargando={cargando}>
          {(fuentes?.retrabajos ?? []).map((r, i) => (
            <Linea key={i} izq={AREA_LABEL[r.etapa] ?? r.etapa} sub={r.estado === "ABIERTO" ? "Abierto" : "Corregido"} der={formatoSoles(r.costoEstimado)} />
          ))}
        </Bloque>
        <Bloque titulo="Otros costos" total={f.costoOtros} color={COLORES_COSTO.otros} vacio="Mano de obra de planilla, repuestos o terceros: agrégalos aquí." cargando={cargando}>
          {otrosTodos.map((c) => (
            <OtroCosto
              key={c.id}
              c={c}
              puedeAnular={can("finanzas.margen")}
              onAnular={async (motivo) => {
                try {
                  await anularCosto(c.id, motivo);
                } catch (e) {
                  setMsg((e as Error).message);
                }
              }}
            />
          ))}
        </Bloque>
        {msg && <p className="text-xs text-rose-300">{msg}</p>}
        {can("finanzas.margen") &&
          (form ? (
            <NuevoCosto
              onCancel={() => setForm(false)}
              onSave={async (input) => {
                await agregarCosto(orden, input);
                setForm(false);
              }}
            />
          ) : (
            <button type="button" className={cn(btnGhost, "self-start")} onClick={() => setForm(true)}>
              <Plus size={15} /> Agregar costo
            </button>
          ))}
      </section>
    </div>
  );
}

function Dato({ label, v, tono }: { label: string; v: number; tono?: string }) {
  return (
    <div className="rounded-lg bg-white/[0.05] py-2">
      <p className="text-[10px] uppercase tracking-wider text-white/50">{label}</p>
      <p className="text-sm font-medium tabular-nums text-white" style={tono ? { color: tono } : undefined}>
        {formatoSoles(v)}
      </p>
    </div>
  );
}

function Titulo({ children }: { children: React.ReactNode }) {
  return <p className="text-[11px] uppercase tracking-wider text-brand-300 mb-2">{children}</p>;
}

function Lista({ children }: { children: React.ReactNode }) {
  return <div className="rounded-xl border border-white/10 divide-y divide-white/[0.06] overflow-hidden">{children}</div>;
}

function Linea({ izq, sub, der, tono }: { izq: string; sub?: string; der: string; tono?: string }) {
  return (
    <div className="flex items-center justify-between gap-3 px-3 py-2 text-xs">
      <div className="min-w-0">
        <p className="text-white/90 truncate">{izq}</p>
        {sub && <p className="text-white/50 text-[11px]">{sub}</p>}
      </div>
      <span className="tabular-nums text-white shrink-0" style={tono ? { color: tono } : undefined}>
        {der}
      </span>
    </div>
  );
}

function Bloque({
  titulo,
  total,
  color,
  vacio,
  cargando,
  children,
}: {
  titulo: string;
  total: number;
  color: string;
  vacio: string;
  cargando: boolean;
  children: React.ReactNode;
}) {
  const items = Array.isArray(children) ? children.filter(Boolean) : children ? [children] : [];
  return (
    <div>
      <div className="flex items-center justify-between mb-2">
        <p className="text-[11px] uppercase tracking-wider text-white/60 inline-flex items-center gap-1.5">
          <span className="size-2 rounded-full" style={{ backgroundColor: color }} /> {titulo}
        </p>
        <span className="text-xs tabular-nums text-white/85">{formatoSoles(total)}</span>
      </div>
      {cargando ? (
        <div className="h-9 rounded-lg bg-white/[0.05] animate-pulse" />
      ) : items.length ? (
        <Lista>{children}</Lista>
      ) : (
        <p className="text-xs text-white/50">{vacio}</p>
      )}
    </div>
  );
}

function OtroCosto({
  c,
  puedeAnular,
  onAnular,
}: {
  c: import("@/lib/finanzas").CostoOrden;
  puedeAnular: boolean;
  onAnular: (motivo: string) => Promise<void>;
}) {
  const [anulando, setAnulando] = useState(false);
  const [motivo, setMotivo] = useState("");
  return (
    <div className={cn("px-3 py-2 text-xs", c.anulado && "opacity-50")}>
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className={cn("text-white/90 truncate", c.anulado && "line-through")}>{c.concepto}</p>
          <p className="text-white/50 text-[11px]">
            {TIPO_COSTO_LABEL[c.tipo]} · {format(c.fecha, "dd/MM/yy")} · {c.porNombre ?? "—"}
            {c.pagado && " · pagado de caja"}
            {c.anulado && ` · anulado: ${c.motivoAnulacion ?? ""}`}
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <span className="tabular-nums text-white">{formatoSoles(c.monto)}</span>
          {puedeAnular && !c.anulado && !anulando && (
            <button type="button" title="Anular" onClick={() => setAnulando(true)} className="text-white/45 hover:text-rose-300 transition-colors">
              <Ban size={14} />
            </button>
          )}
        </div>
      </div>
      {anulando && (
        <div className="mt-2 flex gap-2 rv-fade-in">
          <input className={cn(inputCls, "h-8 text-xs")} placeholder="Motivo de la anulación" value={motivo} onChange={(e) => setMotivo(e.target.value)} />
          <button type="button" className={cn(btnGhost, "h-8")} onClick={() => setAnulando(false)}>
            No
          </button>
          <button
            type="button"
            className={cn(btnPrimary, "h-8 bg-rose-600 hover:bg-rose-500")}
            disabled={!motivo.trim()}
            onClick={() => onAnular(motivo).then(() => setAnulando(false))}
          >
            Anular
          </button>
        </div>
      )}
      {anulando && c.pagado && (
        <p className="mt-1 text-[11px] text-amber-200/80">El gasto ya registrado en caja se mantiene.</p>
      )}
    </div>
  );
}

function NuevoCosto({
  onCancel,
  onSave,
}: {
  onCancel: () => void;
  onSave: (i: { tipo: TipoCostoOrden; concepto: string; monto: number; pagado: boolean; metodo?: string }) => Promise<void>;
}) {
  const [tipo, setTipo] = useState<TipoCostoOrden>("REPUESTO");
  const [concepto, setConcepto] = useState("");
  const [monto, setMonto] = useState("");
  const [pagado, setPagado] = useState(false);
  const [metodo, setMetodo] = useState("EFECTIVO");
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  return (
    <div className="rounded-xl border border-brand-400/25 bg-brand-500/[0.07] p-3 flex flex-col gap-2 rv-pop">
      <div className="grid grid-cols-2 gap-2">
        <select className={selectCls} value={tipo} onChange={(e) => setTipo(e.target.value as TipoCostoOrden)}>
          {(Object.keys(TIPO_COSTO_LABEL) as TipoCostoOrden[]).map((t) => (
            <option key={t} value={t}>
              {TIPO_COSTO_LABEL[t]}
            </option>
          ))}
        </select>
        <input className={inputCls} type="number" min={0} step="0.01" placeholder="Monto S/" value={monto} onChange={(e) => setMonto(e.target.value)} />
      </div>
      <input className={inputCls} placeholder="Concepto (p. ej. 6 h de pintor de planilla)" value={concepto} onChange={(e) => setConcepto(e.target.value)} />
      <label className="flex items-center gap-2 text-xs text-white/80">
        <input type="checkbox" checked={pagado} onChange={(e) => setPagado(e.target.checked)} className="accent-brand-500" />
        <Wallet size={13} /> Ya se pagó: registrar también el gasto en caja
      </label>
      {pagado && (
        <select className={cn(selectCls, "rv-fade-in")} value={metodo} onChange={(e) => setMetodo(e.target.value)}>
          {METODOS_PAGO.map((m) => (
            <option key={m} value={m}>
              {metodoPago(m)}
            </option>
          ))}
        </select>
      )}
      {error && <p className="text-xs text-rose-300">{error}</p>}
      <div className="flex justify-end gap-2">
        <button type="button" className={btnGhost} onClick={onCancel}>
          Cancelar
        </button>
        <button
          type="button"
          className={btnPrimary}
          disabled={guardando}
          onClick={async () => {
            setGuardando(true);
            setError(null);
            try {
              await onSave({ tipo, concepto, monto: Number(monto), pagado, metodo });
            } catch (e) {
              setError((e as Error).message);
            } finally {
              setGuardando(false);
            }
          }}
        >
          {guardando && <Loader2 size={14} className="animate-spin" />} Guardar costo
        </button>
      </div>
    </div>
  );
}

function LineaPlanilla({
  area,
  trabajador,
  costo,
  puedeEditar,
  onSave,
}: {
  area: Area;
  trabajador: string;
  costo: import("@/lib/finanzas").CostoOrden | undefined;
  puedeEditar: boolean;
  onSave: (v: { monto: number; horas: number | null; tarifaHora: number | null }) => Promise<void>;
}) {
  const vivo = costo && !costo.anulado ? costo : null;
  const [editando, setEditando] = useState(false);
  const [horas, setHoras] = useState("");
  const [tarifa, setTarifa] = useState("");
  const [monto, setMonto] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const calculado = (Number(horas) || 0) * (Number(tarifa) || 0);
  const total = monto.trim() !== "" ? Number(monto) || 0 : Math.round(calculado * 100) / 100;
  const abrir = () => {
    setHoras(vivo?.horas ? String(vivo.horas) : "");
    setTarifa(vivo?.tarifaHora ? String(vivo.tarifaHora) : "");
    setMonto(vivo ? String(vivo.monto) : "");
    setError(null);
    setEditando(true);
  };
  const solo = (v: string) => v.replace(/[^\d.]/g, "");
  return (
    <div className="px-3 py-2 text-xs">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-white/90 truncate">
            {AREA_LABEL[area] ?? area} · {trabajador}
          </p>
          <p className="text-white/50 text-[11px]">
            {vivo
              ? vivo.horas && vivo.tarifaHora && Math.abs(vivo.horas * vivo.tarifaHora - vivo.monto) < 0.01
                ? `${vivo.horas} h × ${formatoSoles(vivo.tarifaHora)}`
                : `Total definido a mano${vivo.horas ? ` · ${vivo.horas} h` : ""}`
              : "Sin costo definido"}
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <span className={cn("tabular-nums", vivo ? "text-white" : "text-amber-200/90")}>{vivo ? formatoSoles(vivo.monto) : "—"}</span>
          {puedeEditar && !editando && (
            <button type="button" onClick={abrir} className="text-[11px] text-brand-300 hover:text-white">
              {vivo ? "Cambiar" : "Definir"}
            </button>
          )}
        </div>
      </div>
      {editando && (
        <div className="mt-2 flex flex-col gap-2 rv-fade-in">
          <div className="grid grid-cols-3 gap-2">
            <input className={cn(inputCls, "h-8 text-xs")} inputMode="decimal" placeholder="Horas" value={horas} onChange={(e) => { setHoras(solo(e.target.value)); setMonto(""); }} />
            <input className={cn(inputCls, "h-8 text-xs")} inputMode="decimal" placeholder="S/ por hora" value={tarifa} onChange={(e) => { setTarifa(solo(e.target.value)); setMonto(""); }} />
            <input className={cn(inputCls, "h-8 text-xs")} inputMode="decimal" placeholder={calculado > 0 ? calculado.toFixed(2) : "Total S/"} value={monto} onChange={(e) => setMonto(solo(e.target.value))} />
          </div>
          {error && <p className="text-rose-300">{error}</p>}
          <div className="flex items-center justify-end gap-2">
            <span className="mr-auto text-[11px] text-white/55">{total > 0 ? `Total ${formatoSoles(total)}` : "Vacío = sin costo"}</span>
            <button type="button" className={cn(btnGhost, "h-8 text-xs")} onClick={() => setEditando(false)}>
              Cancelar
            </button>
            <button
              type="button"
              className={cn(btnPrimary, "h-8 text-xs")}
              disabled={guardando}
              onClick={async () => {
                setGuardando(true);
                setError(null);
                try {
                  await onSave({ monto: total, horas: Number(horas) || null, tarifaHora: Number(tarifa) || null });
                  setEditando(false);
                } catch (e) {
                  setError((e as Error).message);
                } finally {
                  setGuardando(false);
                }
              }}
            >
              {guardando && <Loader2 size={13} className="animate-spin" />} Guardar
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
