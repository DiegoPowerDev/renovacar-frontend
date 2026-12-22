// src/lib/flujo.ts
// Definición del flujo de aprobaciones de una orden de trabajo.
// Es lógica pura (sin Firebase) para poder usarla en UI, stores y API.

import type { Permission } from "@/lib/roles";

/**
 * Etapas de producción. Se eligen por orden y se trabajan en esta secuencia.
 * MECANICA es un área antigua: solo se muestra en órdenes que ya la tenían.
 */
export type Area =
  | "MECANICA"
  | "DESARMADO"
  | "PLANCHADO"
  | "PREPARADO"
  | "PINTURA"
  | "ARMADO"
  | "PULIDO";

/** Etapas que se pueden elegir al crear o editar una orden (en orden) */
export const AREAS: Area[] = ["DESARMADO", "PLANCHADO", "PREPARADO", "PINTURA", "ARMADO", "PULIDO"];

/** Todas, incluidas las antiguas (para leer órdenes existentes) */
export const AREAS_TODAS: Area[] = ["MECANICA", ...AREAS];

export type PasoId = "RECEPCION" | "COTIZACION" | Area | "CALIDAD" | "PAGO" | "ENTREGA";

/**
 * TERMINADO = el responsable cerró la etapa con evidencia y espera
 * la revisión del jefe de taller (que la aprueba o la devuelve).
 */
export type EstadoPaso = "PENDIENTE" | "EN_PROCESO" | "TERMINADO" | "APROBADO" | "OBSERVADO";

/** Foto subida a R2 (fecha en milisegundos) */
export type Foto = {
  url: string;
  key: string;
  etiqueta?: string | null;
  porUid?: string | null;
  porNombre?: string | null;
  fecha: number;
};

export type TipoAvance = "AVANCE" | "INCIDENCIA" | "MATERIAL";

/** Nota de avance registrada durante una etapa */
export type Avance = {
  id: string;
  tipo: TipoAvance;
  texto: string;
  fotos?: Foto[];
  porUid?: string | null;
  porNombre?: string | null;
  fecha: number;
};

export type Modalidad = "DESTAJO" | "PLANILLA";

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
  /** quién trabaja la etapa (ficha de producción) */
  responsableUid?: string | null;
  responsableNombre?: string | null;
  modalidad?: Modalidad | null;
  /** evidencia fotográfica de la etapa */
  evidencias?: Foto[];
  avances?: Avance[];
  /** veces que la etapa fue devuelta para corregir */
  reprocesos?: number;
  terminadoEn?: Date | null;
  revisadoPor?: string | null;
};

export type FlujoOrden = Partial<Record<PasoId, RegistroPaso>>;

export type PasoConfig = {
  id: PasoId;
  label: string;
  descripcion: string;
  permiso: Permission;
  /** clave de color (tailwind) */
  color: string;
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
    descripcion: "Trabajos mecánicos (área antigua)",
    permiso: "area.mecanica",
    color: "orange",
    hex: "#fb923c",
    conProceso: true,
    area: "MECANICA",
  },
  DESARMADO: {
    id: "DESARMADO",
    label: "Desarmado",
    descripcion: "Retiro de piezas, molduras y accesorios",
    permiso: "area.desarmado",
    color: "orange",
    hex: "#f97316",
    conProceso: true,
    area: "DESARMADO",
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
  PREPARADO: {
    id: "PREPARADO",
    label: "Preparado",
    descripcion: "Masillado, lijado y fondeado",
    permiso: "area.preparado",
    color: "lime",
    hex: "#a3e635",
    conProceso: true,
    area: "PREPARADO",
  },
  PINTURA: {
    id: "PINTURA",
    label: "Pintura",
    descripcion: "Aplicación de color y barniz",
    permiso: "area.pintura",
    color: "fuchsia",
    hex: "#e879f9",
    conProceso: true,
    area: "PINTURA",
  },
  ARMADO: {
    id: "ARMADO",
    label: "Armado",
    descripcion: "Montaje de piezas, clips, luces y sensores",
    permiso: "area.armado",
    color: "blue",
    hex: "#60a5fa",
    conProceso: true,
    area: "ARMADO",
  },
  PULIDO: {
    id: "PULIDO",
    label: "Pulido / detailing",
    descripcion: "Pulido, limpieza y acabado final",
    permiso: "area.pulido",
    color: "cyan",
    hex: "#22d3ee",
    conProceso: true,
    area: "PULIDO",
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
  DESARMADO: "Desarmado",
  PLANCHADO: "Planchado",
  PREPARADO: "Preparado",
  PINTURA: "Pintura",
  ARMADO: "Armado",
  PULIDO: "Pulido",
};

/** Permiso para revisar (aprobar o devolver) una etapa de producción terminada */
export const PERMISO_REVISION: Permission = "produccion.revisar";

export function esArea(p: string): p is Area {
  return (AREAS_TODAS as string[]).includes(p);
}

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
  /** saldo pendiente autorizado para entregar (dueño / administración) */
  excepcionSaldo?: unknown | null;
};

export function normalizarAreas(areas: unknown): Area[] {
  if (!Array.isArray(areas)) return [];
  return AREAS_TODAS.filter((a) => areas.includes(a));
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
      // Área antigua: va en paralelo
      return ["RECEPCION", "COTIZACION"];
    case "DESARMADO":
    case "PLANCHADO":
    case "PREPARADO":
    case "PINTURA":
    case "ARMADO":
    case "PULIDO": {
      // Las etapas de producción van en secuencia: cada una espera a la anterior de la orden
      const prod = areas.filter((a) => a !== "MECANICA");
      const i = prod.indexOf(paso);
      const previa = i > 0 ? prod[i - 1] : null;
      return previa ? ["RECEPCION", "COTIZACION", previa] : ["RECEPCION", "COTIZACION"];
    }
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
  const terminados = pasos.filter((p) => p.estado === "TERMINADO").length;
  const progreso = Math.round(((aprobados + enProceso * 0.5 + terminados * 0.8) / ids.length) * 100);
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
    (p) => (p.estado === "EN_PROCESO" || p.estado === "TERMINADO") && PASOS[p.id].area,
  );
  if (enProceso) return enProceso.id;
  return r.actuales[0] ?? "RECEPCION";
}

export const ESTADO_PASO_LABEL: Record<EstadoPaso, string> = {
  PENDIENTE: "Pendiente",
  EN_PROCESO: "En proceso",
  TERMINADO: "Por revisar",
  APROBADO: "Aprobado",
  OBSERVADO: "Observado",
};

/** ¿El usuario (según sus permisos) puede actuar ahora sobre la orden? */
export function puedeActuar(
  orden: OrdenFlujoInput,
  can: (p: Permission) => boolean,
): boolean {
  if (orden.estado === "CANCELADA") return false;
  return resumenFlujo(orden).pasos.some(
    (p) =>
      p.desbloqueado &&
      p.estado !== "APROBADO" &&
      (p.estado === "TERMINADO" ? can(PERMISO_REVISION) : can(PASOS[p.id].permiso)),
  );
}

// ======================
// FICHA DE PRODUCCIÓN
// ======================

/** Fotos mínimas de la recepción (evidencia inicial) */
export const FOTOS_RECEPCION = [
  { id: "frontal", label: "Frontal", obligatoria: true },
  { id: "posterior", label: "Posterior", obligatoria: true },
  { id: "lateral_izq", label: "Lateral izquierdo", obligatoria: true },
  { id: "lateral_der", label: "Lateral derecho", obligatoria: true },
  { id: "techo", label: "Techo", obligatoria: false },
  { id: "interior", label: "Interior", obligatoria: false },
  { id: "tablero", label: "Tablero (km y combustible)", obligatoria: false },
] as const;

export type FotoRecepcionId = (typeof FOTOS_RECEPCION)[number]["id"];

/** Qué falta para poder terminar una etapa de producción */
export function faltantesParaTerminar(reg: RegistroPaso | undefined | null): string[] {
  const f: string[] = [];
  if (!reg?.responsableNombre) f.push("asignar un responsable");
  if (!reg?.evidencias?.length) f.push("subir al menos una foto de evidencia");
  return f;
}

// ======================
// CONTROL DE CALIDAD
// ======================
export type ResultadoQC = "APROBADO" | "OBSERVADO" | "RECHAZADO";

export const RESULTADO_QC_LABEL: Record<ResultadoQC, string> = {
  APROBADO: "Aprobado",
  OBSERVADO: "Observado",
  RECHAZADO: "Rechazado",
};

export type SeccionQC = {
  id: "CARROCERIA" | "PINTURA" | "ARMADO" | "PULIDO";
  label: string;
  /** etapas a las que se devuelve el trabajo si la sección falla */
  etapas: Area[];
  items: string[];
};

export const CHECKLIST_QC: SeccionQC[] = [
  { id: "CARROCERIA", label: "Carrocería", etapas: ["PLANCHADO"], items: ["Alineación", "Filos", "Paneles", "Separaciones"] },
  {
    id: "PINTURA",
    label: "Pintura",
    etapas: ["PINTURA", "PREPARADO"],
    items: ["Color", "Brillo", "Uniformidad", "Descuelgues", "Contaminación", "Bordes", "Defectos"],
  },
  { id: "ARMADO", label: "Armado", etapas: ["ARMADO"], items: ["Clips", "Molduras", "Luces", "Sensores", "Accesorios"] },
  { id: "PULIDO", label: "Pulido / detailing", etapas: ["PULIDO"], items: ["Hologramas", "Marcas", "Limpieza", "Acabado"] },
];

/** ok = conforme · obs = con observación · na = no aplica */
export type MarcaQC = "ok" | "obs" | "na";

export type ChecklistQC = Record<string, MarcaQC>;

export function claveQC(seccion: SeccionQC["id"], item: string) {
  return `${seccion}.${item}`;
}

/** Etapas de la orden sugeridas para devolver según los ítems observados */
export function etapasDeObservaciones(checklist: ChecklistQC, areasOrden: Area[]): Area[] {
  const set = new Set<Area>();
  for (const sec of CHECKLIST_QC) {
    const falla = sec.items.some((it) => checklist[claveQC(sec.id, it)] === "obs");
    if (!falla) continue;
    const enOrden = sec.etapas.find((e) => areasOrden.includes(e));
    if (enOrden) set.add(enOrden);
  }
  return AREAS_TODAS.filter((a) => set.has(a));
}

// ======================
// ENTREGA
// ======================
export type CondicionEntrega = { id: string; label: string; ok: boolean; detalle?: string };

export function checklistEntrega(
  orden: OrdenFlujoInput & { fotosFinales?: number; documentacionCompleta?: boolean },
): CondicionEntrega[] {
  const prod = normalizarAreas(orden.areas);
  const prodOk = prod.every((a) => estadoPaso(orden, a) === "APROBADO");
  const qcOk = estadoPaso(orden, "CALIDAD") === "APROBADO";
  const fotos = orden.fotosFinales ?? 0;
  const saldoOk = orden.saldoPendiente <= 0 || !!orden.excepcionSaldo;
  return [
    { id: "produccion", label: "Producción terminada", ok: prodOk },
    { id: "calidad", label: "Control de calidad aprobado", ok: qcOk },
    { id: "fotos", label: "Fotos finales", ok: fotos > 0, detalle: fotos ? `${fotos} foto(s)` : "Se suben en el control de calidad" },
    { id: "documentacion", label: "Documentación completa", ok: !!orden.documentacionCompleta },
    {
      id: "saldo",
      label: orden.saldoPendiente > 0 && orden.excepcionSaldo ? "Saldo pendiente autorizado" : "Saldo pagado",
      ok: saldoOk,
    },
  ];
}
