// src/lib/finanzas.ts
// Estado financiero de cada orden: VENTA − COSTOS = MARGEN BRUTO.
// Lógica pura: recibe la orden y sus costos ya cargados.
import type { Area } from "@/lib/flujo";
import type { OrdenTrabajo } from "@/stores/useOrdenesStore";

/** Salida de almacén cargada a una orden (receta o manual) */
export type CostoMaterial = {
  id: string;
  ordenNumero: string;
  materialNombre: string;
  unidad: string;
  cantidad: number;
  costoUnitario: number;
  costo: number;
  automatico: boolean;
  area: Area | null;
  fecha: Date;
};

export type TipoCostoOrden = "MANO_OBRA" | "REPUESTO" | "TERCERO" | "OTRO";

export const TIPO_COSTO_LABEL: Record<TipoCostoOrden, string> = {
  MANO_OBRA: "Mano de obra (planilla)",
  REPUESTO: "Repuestos / compras",
  TERCERO: "Servicio de terceros",
  OTRO: "Otro costo",
};

/** Costo adicional cargado a mano a una orden */
export type CostoOrden = {
  id: string;
  ordenId: string;
  ordenNumero: string;
  placa: string | null;
  tipo: TipoCostoOrden;
  concepto: string;
  monto: number;
  pagado: boolean;
  porNombre: string | null;
  fecha: Date;
  anulado: boolean;
  motivoAnulacion: string | null;
  /** "PLANILLA" = mano de obra de una etapa trabajada con personal de planilla */
  origen: "PLANILLA" | null;
  etapa: Area | null;
  trabajadorNombre: string | null;
  horas: number | null;
  tarifaHora: number | null;
};

/** Id fijo del costo de planilla de una etapa (uno por etapa) */
export const idCostoPlanilla = (ordenId: string, area: Area) => `${ordenId}_${area}_PLANILLA`;

/** Lo mínimo de un destajo que necesita el cálculo */
export type DestajoCosto = {
  ordenNumero: string;
  etapa: Area;
  trabajadorNombre: string;
  valorizacion: number;
  pagadoTotal: number;
  estado: string;
};

export type RetrabajoCosto = {
  ordenNumero: string;
  etapa: Area;
  costoEstimado: number;
  estado: string;
};

export type FuentesCosto = {
  materiales: CostoMaterial[];
  destajos: DestajoCosto[];
  retrabajos: RetrabajoCosto[];
  costos: CostoOrden[];
};

export type FinanzasOrden = {
  numero: string;
  venta: number;
  cobrado: number;
  pendiente: number;
  costoMateriales: number;
  costoDestajos: number;
  destajosPagados: number;
  costoReprocesos: number;
  /** mano de obra de planilla (por etapa o cargada a mano) */
  costoManoObra: number;
  costoOtros: number;
  otrosPagados: number;
  costoTotal: number;
  /** venta − costo total (lo comprometido) */
  margen: number;
  /** margen / venta; null si no hay venta */
  margenPct: number | null;
  /** cobrado − lo efectivamente gastado (material usado + destajos y otros pagados) */
  utilidadReal: number;
  sinCotizar: boolean;
};

const r2 = (n: number) => Math.round(n * 100) / 100;

/** Índice por número de orden (para no filtrar listas en cada fila) */
export function indexarFuentes(f: FuentesCosto) {
  const m = new Map<string, FuentesCosto>();
  const slot = (n: string) => {
    let x = m.get(n);
    if (!x) {
      x = { materiales: [], destajos: [], retrabajos: [], costos: [] };
      m.set(n, x);
    }
    return x;
  };
  f.materiales.forEach((x) => slot(x.ordenNumero).materiales.push(x));
  f.destajos.forEach((x) => x.estado !== "ANULADO" && slot(x.ordenNumero).destajos.push(x));
  f.retrabajos.forEach((x) => slot(x.ordenNumero).retrabajos.push(x));
  f.costos.forEach((x) => !x.anulado && slot(x.ordenNumero).costos.push(x));
  return m;
}

const VACIO: FuentesCosto = { materiales: [], destajos: [], retrabajos: [], costos: [] };

export function finanzasOrden(o: OrdenTrabajo, f: FuentesCosto | undefined): FinanzasOrden {
  const s = f ?? VACIO;
  const venta = o.estado === "CANCELADA" ? 0 : o.total || 0;
  const cobrado = o.totalPagado || 0;
  const costoMateriales = r2(s.materiales.reduce((a, x) => a + x.costo, 0));
  const costoDestajos = r2(s.destajos.reduce((a, x) => a + x.valorizacion, 0));
  const destajosPagados = r2(s.destajos.reduce((a, x) => a + x.pagadoTotal, 0));
  const costoReprocesos = r2(s.retrabajos.reduce((a, x) => a + (x.costoEstimado || 0), 0));
  const vivos = s.costos.filter((x) => !x.anulado);
  const mo = vivos.filter((x) => x.tipo === "MANO_OBRA");
  const otros = vivos.filter((x) => x.tipo !== "MANO_OBRA");
  const costoManoObra = r2(mo.reduce((a, x) => a + x.monto, 0));
  const costoOtros = r2(otros.reduce((a, x) => a + x.monto, 0));
  const otrosPagados = r2(otros.filter((x) => x.pagado).reduce((a, x) => a + x.monto, 0));
  const costoTotal = r2(costoMateriales + costoDestajos + costoReprocesos + costoManoObra + costoOtros);
  const margen = r2(venta - costoTotal);
  return {
    numero: o.numero,
    venta,
    cobrado,
    pendiente: o.estado === "CANCELADA" ? 0 : Math.max(0, o.saldoPendiente || 0),
    costoMateriales,
    costoDestajos,
    destajosPagados,
    costoReprocesos,
    costoManoObra,
    costoOtros,
    otrosPagados,
    costoTotal,
    margen,
    margenPct: venta > 0 ? margen / venta : null,
    // la planilla se considera gastada al trabajar (el sueldo se paga igual)
    utilidadReal: r2(cobrado - (costoMateriales + destajosPagados + costoReprocesos + costoManoObra + otrosPagados)),
    sinCotizar: !(o.total > 0),
  };
}

export type ResumenFinanzas = {
  ordenes: number;
  venta: number;
  cobrado: number;
  pendiente: number;
  costoMateriales: number;
  costoDestajos: number;
  costoReprocesos: number;
  costoManoObra: number;
  costoOtros: number;
  costoTotal: number;
  margen: number;
  margenPct: number | null;
  utilidadReal: number;
  ticketPromedio: number;
  costoPromedio: number;
};

export function resumirFinanzas(filas: FinanzasOrden[]): ResumenFinanzas {
  const conVenta = filas.filter((f) => f.venta > 0);
  const sum = (k: keyof FinanzasOrden) => r2(filas.reduce((a, f) => a + (Number(f[k]) || 0), 0));
  const venta = sum("venta");
  const costoTotal = sum("costoTotal");
  const margen = r2(venta - costoTotal);
  return {
    ordenes: filas.length,
    venta,
    cobrado: sum("cobrado"),
    pendiente: sum("pendiente"),
    costoMateriales: sum("costoMateriales"),
    costoDestajos: sum("costoDestajos"),
    costoReprocesos: sum("costoReprocesos"),
    costoManoObra: sum("costoManoObra"),
    costoOtros: sum("costoOtros"),
    costoTotal,
    margen,
    margenPct: venta > 0 ? margen / venta : null,
    utilidadReal: sum("utilidadReal"),
    ticketPromedio: conVenta.length ? r2(venta / conVenta.length) : 0,
    costoPromedio: conVenta.length ? r2(conVenta.reduce((a, f) => a + f.costoTotal, 0) / conVenta.length) : 0,
  };
}

/** Color del margen: verde sano, ámbar justo, rojo pérdida */
export function colorMargen(pct: number | null) {
  if (pct == null) return "#94a3b8";
  if (pct < 0) return "#f43f5e";
  if (pct < 0.25) return "#f59e0b";
  return "#10b981";
}
