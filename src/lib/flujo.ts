// src/lib/flujo.ts
// Definición del flujo de aprobaciones de una orden de trabajo.
// Es lógica pura (sin Firebase) para poder usarla en UI, stores y API.

import type { Permission } from "@/lib/roles";

export type Area = "MECANICA" | "PLANCHADO" | "PINTURA";

export const AREAS: Area[] = ["MECANICA", "PLANCHADO", "PINTURA"];

export type PasoId =
  | "RECEPCION"
  | "COTIZACION"
  | "MECANICA"
  | "PLANCHADO"
  | "PINTURA"
  | "CALIDAD"
  | "PAGO"
  | "ENTREGA";

export type EstadoPaso = "PENDIENTE" | "EN_PROCESO" | "APROBADO" | "OBSERVADO";

export type ConsumoMaterial = {
  materialId: string;
  nombre: string;
  unidad: string;
  cantidad: number;
};

export type RegistroPaso = {
  estado: EstadoPaso;
  porUid?: string | null;
  porNombre?: string | null;
  inicio?: Date | null;
  fin?: Date | null;
  nota?: string | null;
  consumo?: ConsumoMaterial[] | null;
};

export type FlujoOrden = Partial<Record<PasoId, RegistroPaso>>;

export type PasoConfig = {
  id: PasoId;
  label: string;
  descripcion: string;
  permiso: Permission;
  /** clave de color (tailwind) */
  color: "slate" | "sky" | "orange" | "amber" | "fuchsia" | "violet" | "emerald" | "teal";
  hex: string;
  /** si el paso tiene fase "en proceso" (iniciar → aprobar) */
  conProceso: boolean;
  area?: Area;
};

export const PASOS: Record<PasoId, PasoConfig> = {
  RECEPCION: {
    id: "RECEPCION",
    label: "Recepción",
    descripcion: "Ingreso del vehículo y revisión inicial",
    permiso: "ordenes.write",
    color: "slate",
    hex: "#94a3b8",
    conProceso: false,
  },
  COTIZACION: {
    id: "COTIZACION",
    label: "Cotización",
    descripcion: "Presupuesto aceptado por el cliente",
    permiso: "cotizacion.write",
    color: "sky",
    hex: "#38bdf8",
    conProceso: false,
  },
  MECANICA: {
    id: "MECANICA",
    label: "Mecánica",
    descripcion: "Trabajos mecánicos",
    permiso: "area.mecanica",
    color: "orange",
    hex: "#fb923c",
    conProceso: true,
    area: "MECANICA",
  },
  PLANCHADO: {
    id: "PLANCHADO",
    label: "Planchado",
    descripcion: "Enderezado y reparación de carrocería",
    permiso: "area.planchado",
    color: "amber",
    hex: "#fbbf24",
    conProceso: true,
    area: "PLANCHADO",
  },
  PINTURA: {
    id: "PINTURA",
    label: "Pintura",
    descripcion: "Preparación, pintado y pulido",
    permiso: "area.pintura",
    color: "fuchsia",
    hex: "#e879f9",
    conProceso: true,
    area: "PINTURA",
  },
  CALIDAD: {
    id: "CALIDAD",
    label: "Calidad",
    descripcion: "Control de calidad final",
    permiso: "calidad.write",
    color: "violet",
    hex: "#a78bfa",
    conProceso: false,
  },
  PAGO: {
    id: "PAGO",
    label: "Pago",
    descripcion: "Pago completo validado por finanzas",
    permiso: "pagos.write",
    color: "teal",
    hex: "#2dd4bf",
    conProceso: false,
  },
  ENTREGA: {
    id: "ENTREGA",
    label: "Entrega",
    descripcion: "Vehículo entregado al cliente",
    permiso: "entrega.write",
    color: "emerald",
    hex: "#10b981",
    conProceso: false,
  },
};

export const AREA_LABEL: Record<Area, string> = {
  MECANICA: "Mecánica",
  PLANCHADO: "Planchado",
  PINTURA: "Pintura",
};

/** Datos mínimos de una orden que necesita el flujo */
export type OrdenFlujoInput = {
  areas?: Area[] | null;
  flujo?: FlujoOrden | null;
  estado: string;
  estadoCotizacion?: string | null;
  total: number;
  saldoPendiente: number;
  controlCalidad?: { aprobado?: boolean } | null;
  entrega?: unknown | null;
};

export function normalizarAreas(areas: unknown): Area[] {
  if (!Array.isArray(areas)) return [];
  return AREAS.filter((a) => areas.includes(a));
}

/** Pasos que aplican a una orden según sus áreas, en orden */
export function pasosDeOrden(orden: Pick<OrdenFlujoInput, "areas">): PasoId[] {
  const areas = normalizarAreas(orden.areas);
  return [
    "RECEPCION",
    "COTIZACION",
    ...areas,
    "CALIDAD",
    "PAGO",
    "ENTREGA",
  ] as PasoId[];
}

/**
 * Estado efectivo de un paso. Combina lo registrado en `flujo`
 * con los campos que ya existían en la orden (cotización, QC, entrega)
 * para que las órdenes antiguas también muestren su avance.
 */
export function estadoPaso(orden: OrdenFlujoInput, paso: PasoId): EstadoPaso {
  const reg = orden.flujo?.[paso];
  switch (paso) {
    case "RECEPCION":
      if (reg?.estado) return reg.estado;
      // Órdenes nuevas (con flujo) requieren aprobación explícita.
      if (orden.flujo) return "PENDIENTE";
      // Órdenes antiguas (sin flujo): si ya avanzaron, la recepción se dio.
      return orden.estado !== "BORRADOR" ? "APROBADO" : "PENDIENTE";
    case "COTIZACION":
      if (orden.estadoCotizacion === "ACEPTADA") return "APROBADO";
      if (orden.estadoCotizacion === "RECHAZADA") return "OBSERVADO";
      return reg?.estado || "PENDIENTE";
    case "CALIDAD":
      if (orden.controlCalidad?.aprobado) return "APROBADO";
      if (orden.controlCalidad && !orden.controlCalidad.aprobado)
        return "OBSERVADO";
      return reg?.estado || "PENDIENTE";
    case "PAGO":
      if (reg?.estado) return reg.estado;
      // Entregada ⇒ se pagó (la entrega exige saldo 0)
      if (orden.entrega || orden.estado === "ENTREGADO") return "APROBADO";
      // Órdenes antiguas sin flujo: pagadas por completo cuentan como validadas
      if (!orden.flujo && orden.total > 0 && orden.saldoPendiente <= 0)
        return "APROBADO";
      return "PENDIENTE";
    case "ENTREGA":
      if (orden.entrega || orden.estado === "ENTREGADO") return "APROBADO";
      return reg?.estado || "PENDIENTE";
    default:
      return reg?.estado || "PENDIENTE";
  }
}

/** Pasos que deben estar aprobados antes de poder trabajar `paso` */
export function prerequisitos(
  orden: Pick<OrdenFlujoInput, "areas">,
  paso: PasoId,
): PasoId[] {
  const areas = normalizarAreas(orden.areas);
  switch (paso) {
    case "RECEPCION":
      return [];
    case "COTIZACION":
      return ["RECEPCION"];
    case "MECANICA":
    case "PLANCHADO":
      // Requiere el vehículo en taller (recepción) y la cotización aceptada.
      // Mecánica y planchado pueden ir en paralelo.
      return ["RECEPCION", "COTIZACION"];
    case "PINTURA":
      // Pintura espera a planchado si la orden lo incluye
      return areas.includes("PLANCHADO")
        ? ["RECEPCION", "COTIZACION", "PLANCHADO"]
        : ["RECEPCION", "COTIZACION"];
    case "CALIDAD":
      return ["RECEPCION", "COTIZACION", ...areas];
    case "PAGO":
      // Se pueden recibir adelantos antes, pero la validación final
      // requiere la cotización aceptada (monto conocido)
      return ["COTIZACION"];
    case "ENTREGA":
      return ["CALIDAD", "PAGO"];
  }
}

export function pasoDesbloqueado(orden: OrdenFlujoInput, paso: PasoId) {
  return prerequisitos(orden, paso).every(
    (p) => estadoPaso(orden, p) === "APROBADO",
  );
}

export type ResumenFlujo = {
  pasos: { id: PasoId; estado: EstadoPaso; desbloqueado: boolean }[];
  aprobados: number;
  total: number;
  /** 0..100 — los pasos en proceso cuentan la mitad */
  progreso: number;
  /** pasos activos ahora (desbloqueados y no aprobados) */
  actuales: PasoId[];
  terminado: boolean;
  cancelado: boolean;
};

export function resumenFlujo(orden: OrdenFlujoInput): ResumenFlujo {
  const ids = pasosDeOrden(orden);
  const pasos = ids.map((id) => ({
    id,
    estado: estadoPaso(orden, id),
    desbloqueado: pasoDesbloqueado(orden, id),
  }));
  const aprobados = pasos.filter((p) => p.estado === "APROBADO").length;
  const enProceso = pasos.filter((p) => p.estado === "EN_PROCESO").length;
  const progreso = Math.round(((aprobados + enProceso * 0.5) / ids.length) * 100);
  const actuales = pasos
    .filter((p) => p.desbloqueado && p.estado !== "APROBADO")
    .map((p) => p.id);
  return {
    pasos,
    aprobados,
    total: ids.length,
    progreso,
    actuales,
    terminado: aprobados === ids.length,
    cancelado: orden.estado === "CANCELADA",
  };
}

/** Columna del tablero donde se ubica la orden (el primer paso activo) */
export function columnaTablero(orden: OrdenFlujoInput): PasoId | "CANCELADA" | "FINALIZADA" {
  if (orden.estado === "CANCELADA") return "CANCELADA";
  const r = resumenFlujo(orden);
  if (r.terminado) return "FINALIZADA";
  // Prioriza áreas en proceso, luego el primer paso activo
  const enProceso = r.pasos.find(
    (p) => p.estado === "EN_PROCESO" && PASOS[p.id].area,
  );
  if (enProceso) return enProceso.id;
  return r.actuales[0] ?? "RECEPCION";
}

export const ESTADO_PASO_LABEL: Record<EstadoPaso, string> = {
  PENDIENTE: "Pendiente",
  EN_PROCESO: "En proceso",
  APROBADO: "Aprobado",
  OBSERVADO: "Observado",
};

/** ¿El usuario (según sus permisos) puede actuar ahora sobre la orden? */
export function puedeActuar(
  orden: OrdenFlujoInput,
  can: (p: Permission) => boolean,
): boolean {
  if (orden.estado === "CANCELADA") return false;
  return resumenFlujo(orden).actuales.some((p) => can(PASOS[p].permiso));
}
