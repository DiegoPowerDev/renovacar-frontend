const { increment } = await import("firebase/firestore");
import {
  normalizarMaterialesAsignados,
  normalizarPiezas,
  type MaterialAsignado,
  type PiezaTrabajo,
} from "@/lib/piezas";
import { create } from "zustand";
import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  query,
  where,
  orderBy,
  onSnapshot,
  serverTimestamp,
  Timestamp,
  runTransaction,
  Unsubscribe,
  deleteDoc,
  addDoc,
  writeBatch,
} from "firebase/firestore";
import { db } from "@/firebase/config";
import {
  AREA_LABEL,
  FOTOS_RECEPCION,
  PASOS,
  checklistEntrega,
  faltantesParaTerminar,
  normalizarAreas,
  pasoDesbloqueado,
  estadoPaso,
  prerequisitos,
  type Area,
  type FlujoOrden,
  type PasoId,
  type RegistroPaso,
  type ResultadoQC,
  type ChecklistQC,
} from "@/lib/flujo";
import { normalizarFotos } from "@/lib/fotos";
import { consumirMaterialesArea } from "@/stores/useAlmacenStore";
import { actorActual, registrarActividad } from "@/lib/actividad";
import { estadoCotizacion as estadoCotLabel, estadoOT as estadoOTLabel, metodoPago } from "@/lib/etiquetas";
import { auditar, cambio } from "@/lib/auditoria";

// ======================
// TYPES
// ======================
export type EstadoOT =
  | "BORRADOR"
  | "COTIZADA"
  | "EN_PROCESO"
  | "CONTROL_CALIDAD"
  | "LISTO"
  | "ENTREGADO"
  | "CANCELADA";
export type MetodoPago =
  | "EFECTIVO"
  | "YAPE"
  | "PLIN"
  | "TRANSFERENCIA"
  | "TARJETA"
  | "OTRO";

export type ItemCotizacion = {
  id: string;
  nombre: string;
  descripcion?: string | null;
  cantidad: number;
  precioUnitario: number;
  descuento: number;
  subtotal: number;
  servicioCatalogoId?: string | null;
  creadoEn?: Date | null;
};

export type AgregarItemInput = {
  numeroOT: string;
  nombre: string;
  descripcion?: string;
  cantidad?: number;
  precioUnitario: number;
  descuento?: number;
  servicioCatalogoId?: string;
};

export type CotizacionResumen = {
  numero: string;
  estado: string;
  estadoCotizacion: string;
  subtotal: number;
  descuentoTotal: number;
  total: number;
  totalPagado: number;
  saldoPendiente: number;
  items: ItemCotizacion[];
  placa: string;
  clienteNombre: string;
};

export type Pago = {
  id: string;
  monto: number;
  metodo: MetodoPago;
  fecha: Date | null;
  comprobante?: string | null;
  observaciones?: string | null;
  registradoPor?: string | null;
  creadoEn?: Date | null;
};

export type RegistrarPagoInput = {
  numeroOT: string;
  monto: number;
  metodo: string;
  comprobante?: string;
  observaciones?: string;
  fecha?: string;
  registradoPor?: string;
};

export type ResumenPagos = {
  numero: string;
  total: number;
  totalPagado: number;
  saldoPendiente: number;
  estado: string;
  estadoCotizacion: string;
  cliente: string;
  placa: string;
  pagos: Pago[];
};

const METODOS_VALIDOS: MetodoPago[] = [
  "EFECTIVO",
  "YAPE",
  "PLIN",
  "TRANSFERENCIA",
  "TARJETA",
  "OTRO",
];

type EtapaDoc = {
  id: string;
  nombre?: string;
  secuencia?: number;
  estado?: string;
  responsable?: string | null;
  fechaInicio?: unknown;
  fechaFin?: unknown;
  observaciones?: string | null;
};

export type EstadoCotizacion =
  | "BORRADOR"
  | "ENVIADA"
  | "ACEPTADA"
  | "RECHAZADA";

export type ControlCalidadInput = {
  numeroOT: string;
  aprobado: boolean;
  observaciones?: string;
  inspector?: string;
};

export type EntregaInput = {
  numeroOT: string;
  /** confirmación de documentación completa (checklist de entrega) */
  documentacionCompleta?: boolean;
  entregadoPor?: string;
  recibidoPor: string;
  kilometraje?: number;
  observaciones?: string;
  conformidad?: boolean;
};

export type EstadoFinalOT = {
  numero: string;
  estado: string;
  placa: string;
  cliente: string;
  total: number;
  totalPagado: number;
  saldoPendiente: number;
  controlCalidad: OrdenTrabajo["controlCalidad"];
  entrega: OrdenTrabajo["entrega"];
  etapasCompletadas: number;
  totalEtapas: number;
};

export type OrdenTrabajo = {
  id: string;
  numero: string;
  placa: string;
  vehiculoId: string;
  clienteId: string;
  clienteNombre?: string | null;
  marca?: string | null;
  modelo?: string | null;

  fechaIngreso?: Date | null;
  fechaPrometida?: Date | null;
  estado: EstadoOT;
  observaciones?: string | null;
  kilometraje?: number | null;
  nivelCombustible?: string | null;

  estadoCotizacion: EstadoCotizacion;
  subtotal: number;
  descuentoTotal: number;
  total: number;
  totalPagado: number;
  saldoPendiente: number;

  /** áreas del taller por las que pasa la orden */
  areas: Area[];
  /** registro de aprobaciones por paso (null en órdenes antiguas) */
  flujo: FlujoOrden | null;
  /** MANUAL | LAIA (chatbot) */
  origen?: string | null;
  /** piezas de carrocería a trabajar (registro de vehículo) */
  piezas: PiezaTrabajo[];
  /** materiales asignados al vehículo al registrarlo */
  materialesAsignados: MaterialAsignado[];

  controlCalidad?: {
    aprobado: boolean;
    resultado?: ResultadoQC | null;
    checklist?: ChecklistQC | null;
    observaciones?: string | null;
    inspector?: string | null;
    fecha?: Date | null;
    /** número de inspecciones realizadas (1 = aprobado al primer control) */
    intentos?: number;
  } | null;

  /** datos de recepción (las fotos están en flujo.RECEPCION.evidencias) */
  recepcion?: {
    accesorios?: string | null;
    danos?: string | null;
  } | null;

  /** entrega autorizada con saldo pendiente */
  excepcionSaldo?: {
    monto: number;
    motivo: string;
    porNombre?: string | null;
    fecha?: Date | null;
  } | null;

  entrega?: {
    fecha?: Date | null;
    hora?: string | null;
    entregadoPor?: string | null;
    recibidoPor?: string | null;
    kilometraje?: number | null;
    observaciones?: string | null;
    conformidad?: boolean;
    documentacion?: boolean;
  } | null;

  creadoEn?: Date | null;
  actualizadoEn?: Date | null;
};

export type CrearOrdenInput = {
  placa: string;
  areas?: Area[];
  piezas?: PiezaTrabajo[];
  fechaPrometida?: string;
  observaciones?: string;
  kilometraje?: number;
  nivelCombustible?: string;
};

export type EditarOrdenInput = {
  /** AAAA-MM-DD; null la quita */
  fechaPrometida?: string | null;
  observaciones?: string | null;
  kilometraje?: number | null;
  nivelCombustible?: string | null;
};

export type EstadoEtapa = "PENDIENTE" | "EN_PROCESO" | "PAUSADO" | "TERMINADO";

export type EtapaProduccion = {
  id: string;
  nombre: string;
  secuencia: number;
  estado: EstadoEtapa;
  responsable?: string | null;
  fechaInicio?: Date | null;
  fechaFin?: Date | null;
  observaciones?: string | null;
};

export type ResumenEtapasOT = {
  numero: string;
  placa: string;
  cliente: string;
  estadoOT: string;
  etapas: EtapaProduccion[];
};

const PLANTILLAS: Record<string, string[]> = {
  PINTURA: [
    "RECEPCIÓN",
    "DESARMADO",
    "PLANCHADO",
    "PREPARACIÓN",
    "PINTURA",
    "SECADO",
    "ARMADO",
    "PULIDO",
    "CONTROL DE CALIDAD",
    "LISTO PARA ENTREGA",
  ],
  DETAILING: [
    "RECEPCIÓN",
    "LAVADO",
    "DESCONTAMINACIÓN",
    "PULIDO",
    "PROTECCIÓN",
    "CONTROL DE CALIDAD",
    "LISTO PARA ENTREGA",
  ],
  GENERAL: [
    "RECEPCIÓN",
    "DIAGNÓSTICO",
    "REPARACIÓN",
    "CONTROL DE CALIDAD",
    "LISTO PARA ENTREGA",
  ],
};

type OrdenesState = {
  ordenes: OrdenTrabajo[];
  loading: boolean;
  error: string | null;
  _unsubscribe: Unsubscribe | null;

  subscribe: () => void;
  unsubscribe: () => void;

  crearDesdePlaca: (data: CrearOrdenInput) => Promise<OrdenTrabajo>;
  findByNumero: (numero: string) => Promise<OrdenTrabajo | null>;
  findByPlaca: (placa: string) => Promise<OrdenTrabajo[]>;
  cambiarEstado: (numero: string, estado: EstadoOT) => Promise<OrdenTrabajo>;
  /** Edita datos generales de la orden (no toca flujo ni montos) */
  editarDatos: (numero: string, data: EditarOrdenInput) => Promise<void>;
  /** Cancela la orden con motivo (queda en observaciones y en la bitácora) */
  cancelarOrden: (numero: string, motivo: string) => Promise<void>;
  /** Devuelve una orden cancelada al estado que le corresponde por su avance */
  reactivarOrden: (numero: string) => Promise<EstadoOT>;
  registrarControlCalidad: (
    data: ControlCalidadInput,
  ) => Promise<EstadoFinalOT>;
  registrarEntrega: (data: EntregaInput) => Promise<EstadoFinalOT>;
  obtenerEstadoFinal: (numeroOT: string) => Promise<EstadoFinalOT>;
  registrarPago: (data: RegistrarPagoInput) => Promise<ResumenPagos>;
  eliminarPago: (numeroOT: string, pagoId: string) => Promise<ResumenPagos>;
  obtenerResumenPagos: (numeroOT: string) => Promise<ResumenPagos>;
  generarEtapas: (numeroOT: string, tipo?: string) => Promise<ResumenEtapasOT>;
  obtenerEtapas: (numeroOT: string) => Promise<ResumenEtapasOT>;
  iniciarEtapa: (
    numeroOT: string,
    etapaId: string,
    responsable?: string,
  ) => Promise<EtapaProduccion>;
  pausarEtapa: (
    numeroOT: string,
    etapaId: string,
    observaciones?: string,
  ) => Promise<EtapaProduccion>;
  terminarEtapa: (
    numeroOT: string,
    etapaId: string,
    observaciones?: string,
  ) => Promise<EtapaProduccion>;
  asignarResponsable: (
    numeroOT: string,
    etapaId: string,
    responsable: string,
  ) => Promise<EtapaProduccion>;
  dashboardProduccion: () => Promise<Record<string, any[]>>;
  listarItems: (numeroOT: string) => Promise<ItemCotizacion[]>;
  obtenerCotizacion: (numeroOT: string) => Promise<CotizacionResumen>;
  agregarItem: (data: AgregarItemInput) => Promise<CotizacionResumen>;
  eliminarItem: (
    numeroOT: string,
    itemId: string,
  ) => Promise<CotizacionResumen>;
  cambiarEstadoCotizacion: (
    numeroOT: string,
    estado: "BORRADOR" | "ENVIADA" | "ACEPTADA" | "RECHAZADA",
  ) => Promise<OrdenTrabajo>;

  // ---- FLUJO DE APROBACIONES ----
  actualizarAreas: (numeroOT: string, areas: Area[]) => Promise<void>;
  iniciarPaso: (numeroOT: string, paso: PasoId) => Promise<void>;
  aprobarPaso: (
    numeroOT: string,
    paso: PasoId,
    opts?: { nota?: string; recibidoPor?: string; kilometraje?: number; documentacionCompleta?: boolean },
  ) => Promise<void>;
  observarPaso: (
    numeroOT: string,
    paso: PasoId,
    nota: string,
    opts?: { devolverA?: Area },
  ) => Promise<void>;
};

const COL = "ordenes";
const COL_VEHICULOS = "vehiculos";
const CONTADOR_REF = doc(db, "contadores", "ot");

const ESTADOS_VALIDOS: EstadoOT[] = [
  "BORRADOR",
  "COTIZADA",
  "EN_PROCESO",
  "CONTROL_CALIDAD",
  "LISTO",
  "ENTREGADO",
  "CANCELADA",
];

// ======================
// HELPERS
// ======================
function normalizarPlaca(placa: string) {
  return placa.toUpperCase().trim();
}
async function getEtapas(ordenId: string): Promise<EtapaDoc[]> {
  const snap = await getDocs(collection(db, COL, ordenId, "etapas"));
  return snap.docs.map((d) => {
    const data = d.data() as Record<string, unknown>;
    return {
      id: d.id,
      nombre: data.nombre as string | undefined,
      secuencia: data.secuencia as number | undefined,
      estado: data.estado as string | undefined,
      responsable: (data.responsable as string) || null,
      fechaInicio: data.fechaInicio,
      fechaFin: data.fechaFin,
      observaciones: (data.observaciones as string) || null,
    };
  });
}

async function buildEstadoFinal(orden: OrdenTrabajo): Promise<EstadoFinalOT> {
  const etapas = await getEtapas(orden.id);
  const completadas = etapas.filter((e) => e.estado === "TERMINADO").length;

  return {
    numero: orden.numero,
    estado: orden.estado,
    placa: orden.placa,
    cliente: orden.clienteNombre || "",
    total: orden.total,
    totalPagado: orden.totalPagado,
    saldoPendiente: orden.saldoPendiente,
    controlCalidad: orden.controlCalidad,
    entrega: orden.entrega,
    etapasCompletadas: completadas,
    totalEtapas: etapas.length,
  };
}

function mapPago(id: string, data: Record<string, unknown>): Pago {
  return {
    id,
    monto: Number(data.monto) || 0,
    metodo: (data.metodo as MetodoPago) || "OTRO",
    fecha: toDate(data.fecha),
    comprobante: (data.comprobante as string) || null,
    observaciones: (data.observaciones as string) || null,
    registradoPor: (data.registradoPor as string) || null,
    creadoEn: toDate(data.creadoEn),
  };
}

async function listPagos(ordenId: string): Promise<Pago[]> {
  const snap = await getDocs(
    query(collection(db, COL, ordenId, "pagos"), orderBy("fecha", "asc")),
  );
  return snap.docs.map((d) =>
    mapPago(d.id, d.data() as Record<string, unknown>),
  );
}

async function recalcularPagos(ordenId: string, totalOT: number) {
  const pagos = await listPagos(ordenId);
  const totalPagado = pagos.reduce((acc, p) => acc + p.monto, 0);
  const saldoPendiente = Math.max(totalOT - totalPagado, 0);

  await updateDoc(doc(db, COL, ordenId), {
    totalPagado,
    saldoPendiente,
    actualizadoEn: serverTimestamp(),
  });

  return { totalPagado, saldoPendiente, pagos };
}

function toDate(value: unknown): Date | null {
  if (!value) return null;
  if (value instanceof Timestamp) return value.toDate();
  if (value instanceof Date) return value;
  return new Date(value as string);
}

function mapFlujo(raw: unknown): FlujoOrden | null {
  if (!raw || typeof raw !== "object") return null;
  const out: FlujoOrden = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!(k in PASOS) || !v || typeof v !== "object") continue;
    const r = v as Record<string, unknown>;
    out[k as PasoId] = {
      estado: (r.estado as RegistroPaso["estado"]) || "PENDIENTE",
      porUid: (r.porUid as string) || null,
      porNombre: (r.porNombre as string) || null,
      inicio: toDate(r.inicio),
      fin: toDate(r.fin),
      nota: (r.nota as string) || null,
      consumo: Array.isArray(r.consumo)
        ? (r.consumo as RegistroPaso["consumo"])
        : null,
      responsableUid: (r.responsableUid as string) || null,
      responsableNombre: (r.responsableNombre as string) || null,
      modalidad: r.modalidad === "DESTAJO" || r.modalidad === "PLANILLA" ? r.modalidad : null,
      evidencias: normalizarFotos(r.evidencias),
      avances: Array.isArray(r.avances)
        ? (r.avances as Record<string, unknown>[])
            .filter((a) => a && typeof a.texto === "string")
            .map((a) => ({
              id: (a.id as string) || String(a.fecha),
              tipo: a.tipo === "INCIDENCIA" || a.tipo === "MATERIAL" ? a.tipo : "AVANCE",
              texto: a.texto as string,
              fotos: normalizarFotos(a.fotos),
              porUid: (a.porUid as string) || null,
              porNombre: (a.porNombre as string) || null,
              fecha: Number(a.fecha) || 0,
            }))
        : [],
      reprocesos: Number(r.reprocesos) || 0,
      terminadoEn: toDate(r.terminadoEn),
      revisadoPor: (r.revisadoPor as string) || null,
    };
  }
  return out;
}

/** Registro de un paso listo para Firestore (sin undefined, fechas como Timestamp) */
export function serializarRegistro(r: RegistroPaso): Record<string, unknown> {
  const ts = (d?: Date | null) => (d ? Timestamp.fromDate(d) : null);
  const foto = (f: NonNullable<RegistroPaso["evidencias"]>[number]) => ({
    url: f.url,
    key: f.key || "",
    etiqueta: f.etiqueta ?? null,
    porUid: f.porUid ?? null,
    porNombre: f.porNombre ?? null,
    fecha: f.fecha || Date.now(),
  });
  return {
    estado: r.estado,
    porUid: r.porUid ?? null,
    porNombre: r.porNombre ?? null,
    inicio: ts(r.inicio),
    fin: ts(r.fin),
    nota: r.nota ?? null,
    consumo: r.consumo ?? null,
    responsableUid: r.responsableUid ?? null,
    responsableNombre: r.responsableNombre ?? null,
    modalidad: r.modalidad ?? null,
    evidencias: (r.evidencias ?? []).map(foto),
    avances: (r.avances ?? []).map((a) => ({
      id: a.id,
      tipo: a.tipo,
      texto: a.texto,
      fotos: (a.fotos ?? []).map(foto),
      porUid: a.porUid ?? null,
      porNombre: a.porNombre ?? null,
      fecha: a.fecha,
    })),
    reprocesos: r.reprocesos ?? 0,
    terminadoEn: ts(r.terminadoEn),
    revisadoPor: r.revisadoPor ?? null,
  };
}

/** Fotos obligatorias de recepción que faltan */
export function fotosRecepcionFaltantes(orden: Pick<OrdenTrabajo, "flujo">): string[] {
  const subidas = new Set((orden.flujo?.RECEPCION?.evidencias ?? []).map((f) => f.etiqueta));
  return FOTOS_RECEPCION.filter((f) => f.obligatoria && !subidas.has(f.id)).map((f) => f.label);
}

export function mapOrden(
  id: string,
  data: Record<string, unknown>,
): OrdenTrabajo {
  const cc = data.controlCalidad as Record<string, unknown> | null | undefined;
  const ent = data.entrega as Record<string, unknown> | null | undefined;

  return {
    id,
    numero: (data.numero as string) || "",
    placa: (data.placa as string) || "",
    vehiculoId: (data.vehiculoId as string) || "",
    clienteId: (data.clienteId as string) || "",
    clienteNombre: (data.clienteNombre as string) || null,
    marca: (data.marca as string) || null,
    modelo: (data.modelo as string) || null,
    fechaIngreso: toDate(data.fechaIngreso),
    fechaPrometida: toDate(data.fechaPrometida),
    estado: (data.estado as EstadoOT) || "BORRADOR",
    observaciones: (data.observaciones as string) || null,
    kilometraje: (data.kilometraje as number) ?? null,
    nivelCombustible: (data.nivelCombustible as string) || null,
    estadoCotizacion: (data.estadoCotizacion as EstadoCotizacion) || "BORRADOR",
    subtotal: Number(data.subtotal) || 0,
    descuentoTotal: Number(data.descuentoTotal) || 0,
    total: Number(data.total) || 0,
    totalPagado: Number(data.totalPagado) || 0,
    saldoPendiente: Number(data.saldoPendiente) || 0,
    areas: normalizarAreas(data.areas),
    flujo: mapFlujo(data.flujo),
    origen: (data.origen as string) || null,
    piezas: normalizarPiezas(data.piezas),
    materialesAsignados: normalizarMaterialesAsignados(data.materialesAsignados),
    controlCalidad: cc
      ? {
          aprobado: !!cc.aprobado,
          resultado: (cc.resultado as ResultadoQC) || (cc.aprobado ? "APROBADO" : "OBSERVADO"),
          checklist: (cc.checklist as ChecklistQC) || null,
          observaciones: (cc.observaciones as string) || null,
          inspector: (cc.inspector as string) || null,
          fecha: toDate(cc.fecha),
          intentos: Number(cc.intentos) || 1,
        }
      : null,
    recepcion: data.recepcion
      ? {
          accesorios: ((data.recepcion as Record<string, unknown>).accesorios as string) || null,
          danos: ((data.recepcion as Record<string, unknown>).danos as string) || null,
        }
      : null,
    excepcionSaldo: data.excepcionSaldo
      ? {
          monto: Number((data.excepcionSaldo as Record<string, unknown>).monto) || 0,
          motivo: ((data.excepcionSaldo as Record<string, unknown>).motivo as string) || "",
          porNombre: ((data.excepcionSaldo as Record<string, unknown>).porNombre as string) || null,
          fecha: toDate((data.excepcionSaldo as Record<string, unknown>).fecha),
        }
      : null,
    entrega: ent
      ? {
          fecha: toDate(ent.fecha),
          hora: (ent.hora as string) || null,
          entregadoPor: (ent.entregadoPor as string) || null,
          recibidoPor: (ent.recibidoPor as string) || null,
          kilometraje: (ent.kilometraje as number) ?? null,
          observaciones: (ent.observaciones as string) || null,
          conformidad: !!ent.conformidad,
          documentacion: !!ent.documentacion,
        }
      : null,
    creadoEn: toDate(data.creadoEn),
    actualizadoEn: toDate(data.actualizadoEn),
  };
}

/** OT-2026-000001 con contador atómico */
async function generarNumeroOT(): Promise<string> {
  const anio = new Date().getFullYear();

  const seq = await runTransaction(db, async (tx) => {
    const snap = await tx.get(CONTADOR_REF);

    if (!snap.exists()) {
      tx.set(CONTADOR_REF, { anio, seq: 1 });
      return 1;
    }

    const data = snap.data();
    const anioDoc = data.anio as number;
    let siguiente = 1;

    if (anioDoc === anio) {
      siguiente = (Number(data.seq) || 0) + 1;
      tx.update(CONTADOR_REF, { seq: siguiente });
    } else {
      // nuevo año → reinicia secuencia
      tx.set(CONTADOR_REF, { anio, seq: 1 });
      siguiente = 1;
    }

    return siguiente;
  });

  return `OT-${anio}-${seq.toString().padStart(6, "0")}`;
}

async function findOrdenDocByNumero(numero: string) {
  const q = query(collection(db, COL), where("numero", "==", numero));
  const snap = await getDocs(q);
  if (snap.empty) return null;
  return snap.docs[0];
}

function mapEtapa(id: string, data: Record<string, unknown>): EtapaProduccion {
  return {
    id,
    nombre: (data.nombre as string) || "",
    secuencia: Number(data.secuencia) || 0,
    estado: (data.estado as EstadoEtapa) || "PENDIENTE",
    responsable: (data.responsable as string) || null,
    fechaInicio: toDate(data.fechaInicio),
    fechaFin: toDate(data.fechaFin),
    observaciones: (data.observaciones as string) || null,
  };
}

async function listEtapasOrdered(ordenId: string): Promise<EtapaProduccion[]> {
  const snap = await getDocs(
    query(collection(db, COL, ordenId, "etapas"), orderBy("secuencia", "asc")),
  );
  return snap.docs.map((d) =>
    mapEtapa(d.id, d.data() as Record<string, unknown>),
  );
}

async function getEtapaRef(ordenId: string, etapaId: string) {
  const ref = doc(db, COL, ordenId, "etapas", etapaId);
  const snap = await getDoc(ref);
  if (!snap.exists()) {
    throw new Error("Etapa no encontrada");
  }
  return {
    ref,
    etapa: mapEtapa(snap.id, snap.data() as Record<string, unknown>),
  };
}

function mapItem(id: string, data: Record<string, unknown>): ItemCotizacion {
  return {
    id,
    nombre: (data.nombre as string) || "",
    descripcion: (data.descripcion as string) || null,
    cantidad: Number(data.cantidad) || 1,
    precioUnitario: Number(data.precioUnitario) || 0,
    descuento: Number(data.descuento) || 0,
    subtotal: Number(data.subtotal) || 0,
    servicioCatalogoId: (data.servicioCatalogoId as string) || null,
    creadoEn: toDate(data.creadoEn),
  };
}

async function listItems(ordenId: string): Promise<ItemCotizacion[]> {
  const snap = await getDocs(
    query(collection(db, COL, ordenId, "items"), orderBy("creadoEn", "asc")),
  );
  return snap.docs.map((d) =>
    mapItem(d.id, d.data() as Record<string, unknown>),
  );
}

async function recalcularTotalesDesdeItems(
  ordenId: string,
  totalPagadoActual: number,
) {
  const items = await listItems(ordenId);
  const subtotal = items.reduce(
    (acc, it) => acc + it.cantidad * it.precioUnitario,
    0,
  );
  const descuentoTotal = items.reduce((acc, it) => acc + it.descuento, 0);
  const total = Math.max(subtotal - descuentoTotal, 0);
  const saldoPendiente = Math.max(total - totalPagadoActual, 0);

  await updateDoc(doc(db, COL, ordenId), {
    subtotal,
    descuentoTotal,
    total,
    saldoPendiente,
    actualizadoEn: serverTimestamp(),
  });

  return { items, subtotal, descuentoTotal, total, saldoPendiente };
}

// ======================
// STORE
// ======================
export const useOrdenesStore = create<OrdenesState>((set, get) => ({
  ordenes: [],
  loading: true,
  error: null,
  _unsubscribe: null,

  subscribe: () => {
    get().unsubscribe();
    set({ loading: true, error: null });

    const q = query(collection(db, COL), orderBy("fechaIngreso", "desc"));

    const unsub = onSnapshot(
      q,
      (snapshot) => {
        const ordenes = snapshot.docs.map((d) =>
          mapOrden(d.id, d.data() as Record<string, unknown>),
        );
        set({ ordenes, loading: false, error: null });
      },
      (err) => {
        console.error("Error ordenes onSnapshot:", err);
        set({
          loading: false,
          error: err.message || "Error al cargar órdenes",
        });
      },
    );

    set({ _unsubscribe: unsub });
  },

  unsubscribe: () => {
    const unsub = get()._unsubscribe;
    if (unsub) {
      unsub();
      set({ _unsubscribe: null });
    }
  },

  crearDesdePlaca: async (data) => {
    const placa = normalizarPlaca(data.placa);

    // 1. Vehículo (id = placa)
    const vehSnap = await getDoc(doc(db, COL_VEHICULOS, placa));
    if (!vehSnap.exists()) {
      throw new Error(`No existe un vehículo con la placa ${placa}`);
    }

    const veh = vehSnap.data() as Record<string, unknown>;
    const clienteId = (veh.clienteId as string) || "";
    const clienteNombre = (veh.clienteNombre as string) || null;

    // 2. Número OT
    const numero = await generarNumeroOT();

    // 3. Crear OT (id del doc = numero para buscar fácil, o auto-id)
    const ref = doc(db, COL, numero);

    const payload = {
      numero,
      placa,
      vehiculoId: placa,
      clienteId,
      clienteNombre,
      marca: (veh.marca as string) || null,
      modelo: (veh.modelo as string) || null,

      fechaIngreso: serverTimestamp(),
      fechaPrometida: data.fechaPrometida
        ? Timestamp.fromDate(new Date(data.fechaPrometida))
        : null,
      estado: "BORRADOR" as EstadoOT,
      areas: normalizarAreas(data.areas),
      flujo: {},
      origen: "MANUAL",
      piezas: data.piezas ?? [],
      materialesAsignados: [],
      observaciones: data.observaciones?.trim() || null,
      kilometraje: data.kilometraje ?? null,
      nivelCombustible: data.nivelCombustible?.trim() || null,

      estadoCotizacion: "BORRADOR" as EstadoCotizacion,
      subtotal: 0,
      descuentoTotal: 0,
      total: 0,
      totalPagado: 0,
      saldoPendiente: 0,

      controlCalidad: null,
      entrega: null,

      creadoEn: serverTimestamp(),
      actualizadoEn: serverTimestamp(),
    };

    await setDoc(ref, payload);

    auditar({
      entidad: "ORDEN",
      accion: "CREAR",
      entidadId: numero,
      ordenNumero: numero,
      placa,
      titulo: `Orden ${numero} creada`,
      cambios: [
        cambio("Cliente", null, clienteNombre),
        cambio("Etapas", null, payload.areas.map((a) => AREA_LABEL[a] ?? a)),
        ...(data.fechaPrometida ? [cambio("Fecha prometida", null, data.fechaPrometida)] : []),
        ...(payload.kilometraje != null ? [cambio("Kilometraje", null, payload.kilometraje)] : []),
      ],
    });
    registrarActividad({
      tipo: "ORDEN",
      mensaje: `Nueva orden ${numero} creada manualmente`,
      ordenNumero: numero,
      placa,
      color: "#38bdf8",
    });

    const snap = await getDoc(ref);
    return mapOrden(ref.id, snap.data() as Record<string, unknown>);
  },

  findByNumero: async (numero) => {
    // Si el id del doc es el numero:
    const byId = await getDoc(doc(db, COL, numero));
    if (byId.exists()) {
      return mapOrden(byId.id, byId.data() as Record<string, unknown>);
    }

    const found = await findOrdenDocByNumero(numero);
    if (!found) return null;
    return mapOrden(found.id, found.data() as Record<string, unknown>);
  },

  findByPlaca: async (placa) => {
    const placaNorm = normalizarPlaca(placa);
    const q = query(
      collection(db, COL),
      where("placa", "==", placaNorm),
      orderBy("fechaIngreso", "desc"),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) =>
      mapOrden(d.id, d.data() as Record<string, unknown>),
    );
  },

  cambiarEstado: async (numero, nuevoEstado) => {
    if (!ESTADOS_VALIDOS.includes(nuevoEstado)) {
      throw new Error(`Estado inválido: ${nuevoEstado}`);
    }

    const orden = await get().findByNumero(numero);
    if (!orden) {
      throw new Error(`No se encontró la orden ${numero}`);
    }

    const ref = doc(db, COL, orden.id);
    await updateDoc(ref, {
      estado: nuevoEstado,
      actualizadoEn: serverTimestamp(),
    });
    if (orden.estado !== nuevoEstado) {
      auditar({
        entidad: "ORDEN",
        accion: "ESTADO",
        entidadId: orden.numero,
        ordenNumero: orden.numero,
        placa: orden.placa,
        titulo: `Estado de la orden cambiado a mano`,
        cambios: [cambio("Estado", estadoOTLabel(orden.estado), estadoOTLabel(nuevoEstado))],
      });
    }

    const snap = await getDoc(ref);
    return mapOrden(orden.id, snap.data() as Record<string, unknown>);
  },
  editarDatos: async (numero, data) => {
    const orden = await get().findByNumero(numero);
    if (!orden) throw new Error(`No se encontró la orden ${numero}`);
    const payload: Record<string, unknown> = { actualizadoEn: serverTimestamp() };
    const cambios: string[] = [];
    if (data.fechaPrometida !== undefined) {
      if (data.fechaPrometida) {
        const f = new Date(`${data.fechaPrometida}T12:00:00`);
        if (isNaN(f.getTime())) throw new Error("Fecha prometida inválida (usa AAAA-MM-DD)");
        payload.fechaPrometida = Timestamp.fromDate(f);
      } else payload.fechaPrometida = null;
      cambios.push("fecha prometida");
    }
    if (data.observaciones !== undefined) {
      payload.observaciones = data.observaciones?.trim() || null;
      cambios.push("observaciones");
    }
    if (data.kilometraje !== undefined) {
      if (data.kilometraje != null && !(data.kilometraje >= 0)) throw new Error("Kilometraje inválido");
      payload.kilometraje = data.kilometraje ?? null;
      cambios.push("kilometraje");
    }
    if (data.nivelCombustible !== undefined) {
      payload.nivelCombustible = data.nivelCombustible?.trim() || null;
      cambios.push("combustible");
    }
    if (!cambios.length) throw new Error("No hay cambios que guardar");
    await updateDoc(doc(db, COL, orden.id), payload);
    const fechaTxt = (d: Date | null | undefined) => (d ? d.toLocaleDateString("es-PE") : null);
    auditar({
      entidad: "ORDEN",
      accion: "EDITAR",
      entidadId: orden.numero,
      ordenNumero: orden.numero,
      placa: orden.placa,
      titulo: "Datos de la orden editados",
      cambios: [
        ...(data.fechaPrometida !== undefined
          ? [cambio("Fecha prometida", fechaTxt(orden.fechaPrometida), data.fechaPrometida ? fechaTxt(new Date(`${data.fechaPrometida}T12:00:00`)) : null)]
          : []),
        ...(data.observaciones !== undefined ? [cambio("Observaciones", orden.observaciones, payload.observaciones)] : []),
        ...(data.kilometraje !== undefined ? [cambio("Kilometraje", orden.kilometraje, payload.kilometraje)] : []),
        ...(data.nivelCombustible !== undefined ? [cambio("Combustible", orden.nivelCombustible, payload.nivelCombustible)] : []),
      ].filter((c) => c.antes !== c.despues),
    });
    registrarActividad({
      tipo: "ORDEN",
      mensaje: `Orden editada (${cambios.join(", ")})`,
      ordenNumero: orden.numero,
      placa: orden.placa,
      color: "#94a3b8",
    });
  },

  cancelarOrden: async (numero, motivo) => {
    if (!motivo?.trim()) throw new Error("Indica el motivo de la cancelación");
    const orden = await get().findByNumero(numero);
    if (!orden) throw new Error(`No se encontró la orden ${numero}`);
    if (orden.estado === "CANCELADA") throw new Error("La orden ya está cancelada");
    if (orden.estado === "ENTREGADO" || orden.entrega) throw new Error("La orden ya fue entregada");
    const obs = [orden.observaciones, `Cancelada: ${motivo.trim()}`].filter(Boolean).join("\n");
    await updateDoc(doc(db, COL, orden.id), {
      estado: "CANCELADA",
      observaciones: obs,
      actualizadoEn: serverTimestamp(),
    });
    auditar({
      entidad: "ORDEN",
      accion: "ANULAR",
      entidadId: orden.numero,
      ordenNumero: orden.numero,
      placa: orden.placa,
      titulo: "Orden cancelada",
      cambios: [cambio("Estado", estadoOTLabel(orden.estado), "Cancelada"), cambio("Motivo", null, motivo.trim())],
    });
    registrarActividad({
      tipo: "ORDEN",
      mensaje: `Orden cancelada: ${motivo.trim()}`.slice(0, 300),
      ordenNumero: orden.numero,
      placa: orden.placa,
      color: "#f43f5e",
    });
  },

  reactivarOrden: async (numero) => {
    const orden = await get().findByNumero(numero);
    if (!orden) throw new Error(`No se encontró la orden ${numero}`);
    if (orden.estado !== "CANCELADA") throw new Error("La orden no está cancelada");
    const cot = orden.estadoCotizacion === "RECHAZADA" ? "BORRADOR" : orden.estadoCotizacion;
    let estado: EstadoOT = "BORRADOR";
    if (cot === "ACEPTADA") {
      const pendientes = orden.areas.filter((a) => estadoPaso(orden, a) !== "APROBADO");
      estado = orden.areas.length && !pendientes.length ? "CONTROL_CALIDAD" : "EN_PROCESO";
      if (orden.controlCalidad?.aprobado) estado = "LISTO";
    } else if (orden.total > 0) estado = "COTIZADA";
    await updateDoc(doc(db, COL, orden.id), {
      estado,
      estadoCotizacion: cot,
      actualizadoEn: serverTimestamp(),
    });
    auditar({
      entidad: "ORDEN",
      accion: "ESTADO",
      entidadId: orden.numero,
      ordenNumero: orden.numero,
      placa: orden.placa,
      titulo: "Orden reactivada",
      cambios: [cambio("Estado", "Cancelada", estadoOTLabel(estado))],
    });
    registrarActividad({
      tipo: "ORDEN",
      mensaje: "Orden reactivada",
      ordenNumero: orden.numero,
      placa: orden.placa,
      color: "#10b981",
    });
    return estado;
  },

  obtenerEstadoFinal: async (numeroOT) => {
    const orden = await get().findByNumero(numeroOT);
    if (!orden) {
      throw new Error(`Orden ${numeroOT} no encontrada`);
    }
    return buildEstadoFinal(orden);
  },

  registrarControlCalidad: async (data) => {
    const orden = await get().findByNumero(data.numeroOT);
    if (!orden) {
      throw new Error(`Orden ${data.numeroOT} no encontrada`);
    }

    // Todas las etapas terminadas
    const etapas = await getEtapas(orden.id);
    const pendientes = etapas.filter((e) => e.estado !== "TERMINADO");
    if (pendientes.length > 0) {
      throw new Error(
        `Aún hay ${pendientes.length} etapa(s) sin terminar. No se puede hacer control de calidad.`,
      );
    }

    const controlCalidad = {
      aprobado: data.aprobado,
      observaciones: data.observaciones?.trim() || null,
      inspector: data.inspector?.trim() || null,
      fecha: Timestamp.now(),
    };

    const nuevoEstado = data.aprobado ? "LISTO" : "EN_PROCESO";

    await updateDoc(doc(db, COL, orden.id), {
      controlCalidad,
      estado: nuevoEstado,
      actualizadoEn: serverTimestamp(),
    });

    const actualizada = await get().findByNumero(data.numeroOT);
    if (!actualizada) {
      throw new Error(`Orden ${data.numeroOT} no encontrada`);
    }
    return buildEstadoFinal(actualizada);
  },

  registrarEntrega: async (data) => {
    if (!data.recibidoPor?.trim()) {
      throw new Error("Debe indicar quién recibe el vehículo");
    }

    const orden = await get().findByNumero(data.numeroOT);
    if (!orden) {
      throw new Error(`Orden ${data.numeroOT} no encontrada`);
    }

    if (!orden.controlCalidad?.aprobado) {
      throw new Error(
        "No se puede entregar: el control de calidad no está aprobado",
      );
    }

    if (orden.entrega) {
      throw new Error("Esta orden ya fue entregada");
    }

    // Checklist obligatorio de entrega
    const faltan = checklistEntrega({
      ...orden,
      fotosFinales: orden.flujo?.CALIDAD?.evidencias?.length ?? 0,
      documentacionCompleta: !!data.documentacionCompleta,
    }).filter((c) => !c.ok);
    if (faltan.length) {
      throw new Error(`No se puede entregar. Falta: ${faltan.map((c) => c.label.toLowerCase()).join(", ")}`);
    }

    const ahora = new Date();
    const hora = ahora.toLocaleTimeString("es-PE", { hour12: false });

    const entrega = {
      fecha: Timestamp.now(),
      hora,
      entregadoPor: data.entregadoPor?.trim() || null,
      recibidoPor: data.recibidoPor.trim(),
      kilometraje: data.kilometraje ?? null,
      observaciones: data.observaciones?.trim() || null,
      conformidad: data.conformidad ?? true,
      documentacion: true,
    };

    await updateDoc(doc(db, COL, orden.id), {
      entrega,
      estado: "ENTREGADO",
      actualizadoEn: serverTimestamp(),
    });
    auditar({
      entidad: "ORDEN",
      accion: "ENTREGAR",
      entidadId: orden.numero,
      ordenNumero: orden.numero,
      placa: orden.placa,
      titulo: "Vehículo entregado al cliente",
      cambios: [
        cambio("Recibido por", null, entrega.recibidoPor),
        cambio("Saldo al entregar (S/)", null, orden.saldoPendiente),
        ...(orden.excepcionSaldo ? [cambio("Excepción de saldo", null, orden.excepcionSaldo.motivo)] : []),
        ...(entrega.kilometraje != null ? [cambio("Kilometraje", orden.kilometraje, entrega.kilometraje)] : []),
      ],
    });

    const actualizada = await get().findByNumero(data.numeroOT);
    if (!actualizada) {
      throw new Error(`Orden ${data.numeroOT} no encontrada`);
    }
    return buildEstadoFinal(actualizada);
  },
  obtenerResumenPagos: async (numeroOT) => {
    const orden = await get().findByNumero(numeroOT);
    if (!orden) {
      throw new Error(`Orden ${numeroOT} no encontrada`);
    }

    const pagos = await listPagos(orden.id);

    return {
      numero: orden.numero,
      total: orden.total,
      totalPagado: orden.totalPagado,
      saldoPendiente: orden.saldoPendiente,
      estado: orden.estado,
      estadoCotizacion: orden.estadoCotizacion,
      cliente: orden.clienteNombre || "",
      placa: orden.placa,
      pagos,
    };
  },

  registrarPago: async (data) => {
    const metodo = data.metodo.toUpperCase() as MetodoPago;

    if (!METODOS_VALIDOS.includes(metodo)) {
      throw new Error(
        `Método de pago inválido. Usa: ${METODOS_VALIDOS.join(", ")}`,
      );
    }

    if (data.monto <= 0) {
      throw new Error("El monto debe ser mayor a 0");
    }

    const orden = await get().findByNumero(data.numeroOT);
    if (!orden) {
      throw new Error(`Orden ${data.numeroOT} no encontrada`);
    }

    await addDoc(collection(db, COL, orden.id, "pagos"), {
      monto: data.monto,
      metodo,
      comprobante: data.comprobante?.trim() || null,
      observaciones: data.observaciones?.trim() || null,
      registradoPor: data.registradoPor?.trim() || null,
      fecha: data.fecha
        ? Timestamp.fromDate(new Date(data.fecha))
        : Timestamp.now(),
      creadoEn: serverTimestamp(),
    });

    await recalcularPagos(orden.id, orden.total);

    auditar({
      entidad: "PAGO",
      accion: "CREAR",
      entidadId: orden.numero,
      ordenNumero: orden.numero,
      placa: orden.placa,
      titulo: `Pago de cliente registrado: S/ ${data.monto.toFixed(2)}`,
      cambios: [
        cambio("Monto (S/)", null, data.monto),
        cambio("Método", null, metodoPago(metodo)),
        cambio("Saldo (S/)", orden.saldoPendiente, Math.max(0, orden.total - orden.totalPagado - data.monto)),
        ...(data.comprobante?.trim() ? [cambio("Comprobante", null, data.comprobante.trim())] : []),
      ],
    });
    registrarActividad({
      tipo: "PAGO",
      mensaje: `Pago de S/ ${data.monto.toFixed(2)} (${metodoPago(metodo)}) registrado`,
      ordenNumero: orden.numero,
      placa: orden.placa,
      color: "#2dd4bf",
    });

    return get().obtenerResumenPagos(data.numeroOT);
  },

  eliminarPago: async (numeroOT, pagoId) => {
    const orden = await get().findByNumero(numeroOT);
    if (!orden) {
      throw new Error(`Orden ${numeroOT} no encontrada`);
    }

    const pagoRef = doc(db, COL, orden.id, "pagos", pagoId);
    const pagoSnap = await getDoc(pagoRef);
    if (!pagoSnap.exists()) {
      throw new Error("Pago no encontrado");
    }

    await deleteDoc(pagoRef);
    await recalcularPagos(orden.id, orden.total);
    const pg = pagoSnap.data();
    auditar({
      entidad: "PAGO",
      accion: "ELIMINAR",
      entidadId: orden.numero,
      ordenNumero: orden.numero,
      placa: orden.placa,
      titulo: `Pago de cliente eliminado: S/ ${Number(pg.monto || 0).toFixed(2)}`,
      cambios: [
        cambio("Monto (S/)", Number(pg.monto || 0), null),
        cambio("Método", metodoPago(String(pg.metodo || "")), null),
        ...(pg.comprobante ? [cambio("Comprobante", pg.comprobante, null)] : []),
      ],
    });

    return get().obtenerResumenPagos(numeroOT);
  },
  obtenerEtapas: async (numeroOT) => {
    const orden = await get().findByNumero(numeroOT);
    if (!orden) {
      throw new Error(`Orden ${numeroOT} no encontrada`);
    }

    const etapas = await listEtapasOrdered(orden.id);

    return {
      numero: orden.numero,
      placa: orden.placa,
      cliente: orden.clienteNombre || "",
      estadoOT: orden.estado,
      etapas,
    };
  },

  generarEtapas: async (numeroOT, tipo = "GENERAL") => {
    const orden = await get().findByNumero(numeroOT);
    if (!orden) {
      throw new Error(`Orden ${numeroOT} no encontrada`);
    }

    const existentes = await listEtapasOrdered(orden.id);
    if (existentes.length > 0) {
      throw new Error("Esta orden ya tiene etapas generadas");
    }

    const plantilla = PLANTILLAS[tipo.toUpperCase()] || PLANTILLAS.GENERAL;

    const batch = writeBatch(db);
    plantilla.forEach((nombre, index) => {
      const ref = doc(collection(db, COL, orden.id, "etapas"));
      batch.set(ref, {
        nombre,
        secuencia: index + 1,
        estado: "PENDIENTE",
        responsable: null,
        fechaInicio: null,
        fechaFin: null,
        observaciones: null,
        creadoEn: serverTimestamp(),
        actualizadoEn: serverTimestamp(),
      });
    });
    await batch.commit();

    if (["BORRADOR", "COTIZADA"].includes(orden.estado)) {
      await updateDoc(doc(db, COL, orden.id), {
        estado: "EN_PROCESO",
        actualizadoEn: serverTimestamp(),
      });
    }

    return get().obtenerEtapas(numeroOT);
  },

  iniciarEtapa: async (numeroOT, etapaId, responsable) => {
    const orden = await get().findByNumero(numeroOT);
    if (!orden) throw new Error(`Orden ${numeroOT} no encontrada`);

    const { ref, etapa } = await getEtapaRef(orden.id, etapaId);

    if (etapa.estado === "TERMINADO") {
      throw new Error("Esta etapa ya está terminada");
    }

    await updateDoc(ref, {
      estado: "EN_PROCESO",
      fechaInicio: etapa.fechaInicio
        ? Timestamp.fromDate(etapa.fechaInicio)
        : Timestamp.now(),
      responsable: responsable?.trim() || etapa.responsable || null,
      actualizadoEn: serverTimestamp(),
    });

    const snap = await getDoc(ref);
    return mapEtapa(etapaId, snap.data() as Record<string, unknown>);
  },

  pausarEtapa: async (numeroOT, etapaId, observaciones) => {
    const orden = await get().findByNumero(numeroOT);
    if (!orden) throw new Error(`Orden ${numeroOT} no encontrada`);

    const { ref, etapa } = await getEtapaRef(orden.id, etapaId);

    if (etapa.estado !== "EN_PROCESO") {
      throw new Error("Solo se puede pausar una etapa en proceso");
    }

    await updateDoc(ref, {
      estado: "PAUSADO",
      observaciones: observaciones?.trim() || etapa.observaciones || null,
      actualizadoEn: serverTimestamp(),
    });

    const snap = await getDoc(ref);
    return mapEtapa(etapaId, snap.data() as Record<string, unknown>);
  },

  terminarEtapa: async (numeroOT, etapaId, observaciones) => {
    const orden = await get().findByNumero(numeroOT);
    if (!orden) throw new Error(`Orden ${numeroOT} no encontrada`);

    const { ref, etapa } = await getEtapaRef(orden.id, etapaId);
    if (etapa.estado === "TERMINADO") {
      throw new Error("Esta etapa ya está terminada");
    }

    await updateDoc(ref, {
      estado: "TERMINADO",
      fechaFin: Timestamp.now(),
      observaciones: observaciones?.trim() || etapa.observaciones || null,
      actualizadoEn: serverTimestamp(),
    });

    const despues = await listEtapasOrdered(orden.id);
    if (despues.every((e) => e.estado === "TERMINADO")) {
      await updateDoc(doc(db, COL, orden.id), {
        estado: "CONTROL_CALIDAD",
        actualizadoEn: serverTimestamp(),
      });
    }

    const snap = await getDoc(ref);
    return mapEtapa(etapaId, snap.data() as Record<string, unknown>);
  },

  asignarResponsable: async (numeroOT, etapaId, responsable) => {
    const orden = await get().findByNumero(numeroOT);
    if (!orden) throw new Error(`Orden ${numeroOT} no encontrada`);

    const { ref } = await getEtapaRef(orden.id, etapaId);

    await updateDoc(ref, {
      responsable: responsable.trim(),
      actualizadoEn: serverTimestamp(),
    });

    const snap = await getDoc(ref);
    return mapEtapa(etapaId, snap.data() as Record<string, unknown>);
  },

  dashboardProduccion: async () => {
    // Con subcolecciones no hay query global barata.
    // Con ~5 usuarios: leemos OTs activas y sus etapas.
    const estadosActivos = [
      "EN_PROCESO",
      "CONTROL_CALIDAD",
      "LISTO",
      "COTIZADA",
    ];
    const ordenesSnap = await getDocs(collection(db, COL));
    const resumen: Record<string, any[]> = {};

    for (const d of ordenesSnap.docs) {
      const orden = mapOrden(d.id, d.data() as Record<string, unknown>);
      if (
        !estadosActivos.includes(orden.estado) &&
        orden.estado !== "BORRADOR"
      ) {
        // opcional: igual revisamos etapas no terminadas
      }

      const etapas = await listEtapasOrdered(orden.id);
      for (const etapa of etapas) {
        if (!["EN_PROCESO", "PAUSADO", "PENDIENTE"].includes(etapa.estado)) {
          continue;
        }
        if (!resumen[etapa.nombre]) resumen[etapa.nombre] = [];
        resumen[etapa.nombre].push({
          etapaId: etapa.id,
          estado: etapa.estado,
          responsable: etapa.responsable,
          ot: orden.numero,
          placa: orden.placa,
          vehiculo: `${orden.marca || ""} ${orden.modelo || ""}`.trim(),
        });
      }
    }

    return resumen;
  },
  listarItems: async (numeroOT) => {
    const orden = await get().findByNumero(numeroOT);
    if (!orden) throw new Error(`Orden ${numeroOT} no encontrada`);
    return listItems(orden.id);
  },

  obtenerCotizacion: async (numeroOT) => {
    const orden = await get().findByNumero(numeroOT);
    if (!orden) throw new Error(`Orden ${numeroOT} no encontrada`);

    const items = await listItems(orden.id);

    return {
      numero: orden.numero,
      estado: orden.estado,
      estadoCotizacion: orden.estadoCotizacion,
      subtotal: orden.subtotal,
      descuentoTotal: orden.descuentoTotal,
      total: orden.total,
      totalPagado: orden.totalPagado,
      saldoPendiente: orden.saldoPendiente,
      items,
      placa: orden.placa,
      clienteNombre: orden.clienteNombre || "",
    };
  },

  agregarItem: async (data) => {
    const orden = await get().findByNumero(data.numeroOT);
    if (!orden) throw new Error(`Orden ${data.numeroOT} no encontrada`);

    if (orden.estadoCotizacion === "ACEPTADA") {
      // si quieres permitir editar siempre, quita este bloque
      // throw new Error("No se puede modificar una cotización ya aceptada");
    }

    const cantidad = data.cantidad ?? 1;
    const descuento = data.descuento ?? 0;
    const precioUnitario = data.precioUnitario;

    if (precioUnitario < 0) {
      throw new Error("El precio unitario no puede ser negativo");
    }

    const subtotalLinea = cantidad * precioUnitario - descuento;
    if (subtotalLinea < 0) {
      throw new Error("El subtotal del ítem no puede ser negativo");
    }

    if (!data.nombre?.trim()) {
      throw new Error("El nombre del ítem es obligatorio");
    }

    await addDoc(collection(db, COL, orden.id, "items"), {
      nombre: data.nombre.trim(),
      descripcion: data.descripcion?.trim() || null,
      cantidad,
      precioUnitario,
      descuento,
      subtotal: subtotalLinea,
      servicioCatalogoId: data.servicioCatalogoId || null,
      creadoEn: Timestamp.now(),
    });

    // Si el ítem viene del catálogo, opcional: incrementar usos
    if (data.servicioCatalogoId) {
      try {
        const catRef = doc(db, "catalogo", data.servicioCatalogoId);
        await updateDoc(catRef, { usos: increment(1) });
      } catch {
        // no bloqueante
      }
    }

    await recalcularTotalesDesdeItems(orden.id, orden.totalPagado);
    auditar({
      entidad: "COTIZACION",
      accion: "CREAR",
      entidadId: orden.numero,
      ordenNumero: orden.numero,
      placa: orden.placa,
      titulo: `Ítem agregado a la cotización: ${data.nombre.trim()}`,
      cambios: [
        cambio("Cantidad", null, cantidad),
        cambio("Precio unitario (S/)", null, precioUnitario),
        ...(descuento ? [cambio("Descuento (S/)", null, descuento)] : []),
        cambio("Total de la orden (S/)", orden.total, orden.total + subtotalLinea),
      ],
    });

    // Si estaba en BORRADOR, pasar a COTIZADA
    if (orden.estado === "BORRADOR") {
      await updateDoc(doc(db, COL, orden.id), {
        estado: "COTIZADA",
        estadoCotizacion: "BORRADOR",
        actualizadoEn: serverTimestamp(),
      });
    }

    return get().obtenerCotizacion(data.numeroOT);
  },

  eliminarItem: async (numeroOT, itemId) => {
    const orden = await get().findByNumero(numeroOT);
    if (!orden) throw new Error(`Orden ${numeroOT} no encontrada`);

    const itemRef = doc(db, COL, orden.id, "items", itemId);
    const itemSnap = await getDoc(itemRef);
    if (!itemSnap.exists()) {
      throw new Error("Ítem no encontrado");
    }

    await deleteDoc(itemRef);
    await recalcularTotalesDesdeItems(orden.id, orden.totalPagado);
    const it = itemSnap.data();
    auditar({
      entidad: "COTIZACION",
      accion: "ELIMINAR",
      entidadId: orden.numero,
      ordenNumero: orden.numero,
      placa: orden.placa,
      titulo: `Ítem quitado de la cotización: ${it.nombre ?? ""}`,
      cambios: [
        cambio("Cantidad", Number(it.cantidad || 0), null),
        cambio("Subtotal (S/)", Number(it.subtotal || 0), null),
        cambio("Total de la orden (S/)", orden.total, Math.max(0, orden.total - Number(it.subtotal || 0))),
      ],
    });

    return get().obtenerCotizacion(numeroOT);
  },

  cambiarEstadoCotizacion: async (numeroOT, nuevoEstado) => {
    const validos = ["BORRADOR", "ENVIADA", "ACEPTADA", "RECHAZADA"] as const;
    if (!validos.includes(nuevoEstado)) {
      throw new Error(`Estado de cotización inválido: ${nuevoEstado}`);
    }

    const orden = await get().findByNumero(numeroOT);
    if (!orden) throw new Error(`Orden ${numeroOT} no encontrada`);

    let nuevoEstadoOT = orden.estado;
    if (nuevoEstado === "ACEPTADA" && orden.estado === "COTIZADA") {
      nuevoEstadoOT = "EN_PROCESO";
    }
    if (nuevoEstado === "RECHAZADA") {
      nuevoEstadoOT = "CANCELADA";
    }

    await updateDoc(doc(db, COL, orden.id), {
      estadoCotizacion: nuevoEstado,
      estado: nuevoEstadoOT,
      actualizadoEn: serverTimestamp(),
    });
    if (orden.estadoCotizacion !== nuevoEstado) {
      auditar({
        entidad: "COTIZACION",
        accion: "ESTADO",
        entidadId: orden.numero,
        ordenNumero: orden.numero,
        placa: orden.placa,
        titulo: `Cotización ${estadoCotLabel(nuevoEstado).toLowerCase()}`,
        cambios: [
          cambio("Cotización", estadoCotLabel(orden.estadoCotizacion), estadoCotLabel(nuevoEstado)),
          ...(nuevoEstadoOT !== orden.estado ? [cambio("Estado de la orden", estadoOTLabel(orden.estado), estadoOTLabel(nuevoEstadoOT))] : []),
          cambio("Total (S/)", null, orden.total),
        ],
      });
    }

    const actualizada = await get().findByNumero(numeroOT);
    if (!actualizada) throw new Error(`Orden ${numeroOT} no encontrada`);
    return actualizada;
  },

  // ======================
  // FLUJO DE APROBACIONES
  // ======================
  actualizarAreas: async (numeroOT, areas) => {
    const orden = await get().findByNumero(numeroOT);
    if (!orden) throw new Error(`Orden ${numeroOT} no encontrada`);
    const nuevas = normalizarAreas(areas);

    // No se puede quitar un área que ya empezó
    for (const a of orden.areas) {
      const est = estadoPaso(orden, a);
      if (!nuevas.includes(a) && est !== "PENDIENTE") {
        throw new Error(
          `No se puede quitar ${AREA_LABEL[a]}: ya está ${est === "APROBADO" ? "aprobada" : "en curso"}`,
        );
      }
    }

    await updateDoc(doc(db, COL, orden.id), {
      areas: nuevas,
      actualizadoEn: serverTimestamp(),
    });
    // Etapas quitadas: su destajo (si no se pagó) queda anulado
    for (const q of orden.areas.filter((x) => !nuevas.includes(x))) {
      const dRef = doc(db, "destajos", `${orden.id}_${q}`);
      const dSnap = await getDoc(dRef).catch(() => null);
      if (dSnap?.exists() && ["EN_CURSO", "POR_AUTORIZAR"].includes(dSnap.data().estado)) {
        await updateDoc(dRef, { estado: "ANULADO", actualizadoEn: serverTimestamp() });
      }
    }
    auditar({
      entidad: "ORDEN",
      accion: "EDITAR",
      entidadId: orden.numero,
      ordenNumero: orden.numero,
      placa: orden.placa,
      titulo: "Etapas de la orden cambiadas",
      cambios: [cambio("Etapas", orden.areas.map((a) => AREA_LABEL[a] ?? a), nuevas.map((a) => AREA_LABEL[a] ?? a))],
    });
    registrarActividad({
      tipo: "ORDEN",
      mensaje: `Etapas actualizadas: ${nuevas.map((a) => AREA_LABEL[a]).join(", ") || "ninguna"}`,
      ordenNumero: orden.numero,
      placa: orden.placa,
    });
  },

  iniciarPaso: async (numeroOT, paso) => {
    const orden = await get().findByNumero(numeroOT);
    if (!orden) throw new Error(`Orden ${numeroOT} no encontrada`);
    const cfg = PASOS[paso];
    if (!cfg.conProceso) throw new Error(`${cfg.label} no tiene fase de proceso`);
    if (orden.estado === "CANCELADA") throw new Error("La orden está cancelada");
    if (!pasoDesbloqueado(orden, paso)) {
      const faltan = prerequisitos(orden, paso)
        .filter((p) => estadoPaso(orden, p) !== "APROBADO")
        .map((p) => PASOS[p].label);
      throw new Error(`Primero se debe aprobar: ${faltan.join(", ")}`);
    }
    const actual = orden.flujo?.[paso];
    if (actual?.estado === "EN_PROCESO") return;
    if (actual?.estado === "APROBADO") throw new Error(`${cfg.label} ya fue aprobado`);

    const actor = actorActual();

    // Consumo de materiales solo la primera vez que inicia el área
    let consumo = actual?.consumo ?? null;
    if (cfg.area && !consumo) {
      consumo = await consumirMaterialesArea({
        ordenId: orden.id,
        ordenNumero: orden.numero,
        placa: orden.placa,
        area: cfg.area,
      });
    }

    if (cfg.area && cfg.area !== "MECANICA" && !actual?.responsableNombre) {
      throw new Error(`Asigna un responsable a ${cfg.label} antes de iniciar`);
    }

    await updateDoc(doc(db, COL, orden.id), {
      [`flujo.${paso}`]: serializarRegistro({
        ...(actual ?? { estado: "PENDIENTE" }),
        estado: "EN_PROCESO",
        porUid: actor.uid,
        porNombre: actor.nombre,
        inicio: actual?.inicio ?? new Date(),
        fin: null,
        consumo: consumo ?? [],
      }),
      estado: orden.estado === "COTIZADA" || orden.estado === "BORRADOR"
        ? "EN_PROCESO"
        : orden.estado,
      actualizadoEn: serverTimestamp(),
    });

    registrarActividad({
      tipo: "FLUJO",
      mensaje: `${cfg.label}: se inició el trabajo`,
      ordenNumero: orden.numero,
      placa: orden.placa,
      paso,
      color: cfg.hex,
    });
  },

  aprobarPaso: async (numeroOT, paso, opts = {}) => {
    let orden = await get().findByNumero(numeroOT);
    if (!orden) throw new Error(`Orden ${numeroOT} no encontrada`);
    const cfg = PASOS[paso];
    if (orden.estado === "CANCELADA") throw new Error("La orden está cancelada");
    if (!pasoDesbloqueado(orden, paso)) {
      const faltan = prerequisitos(orden, paso)
        .filter((p) => estadoPaso(orden!, p) !== "APROBADO")
        .map((p) => PASOS[p].label);
      throw new Error(`Primero se debe aprobar: ${faltan.join(", ")}`);
    }
    if (estadoPaso(orden, paso) === "APROBADO") {
      throw new Error(`${cfg.label} ya está aprobado`);
    }

    // Etapas de producción: las aprueba la revisión del jefe de taller
    if (cfg.area && cfg.area !== "MECANICA") {
      const { useProduccionStore } = await import("@/stores/useProduccionStore");
      await useProduccionStore.getState().revisarEtapa(numeroOT, paso, { aprobado: true, nota: opts.nota });
      return;
    }
    if (paso === "CALIDAD") {
      throw new Error(
        "El control de calidad se registra con el checklist y las fotos finales desde la orden (pestaña Flujo)",
      );
    }

    const actor = actorActual();
    const nota = opts.nota?.trim() || null;
    const ref = doc(db, COL, orden.id);
    const extra: Record<string, unknown> = {};

    // Reglas específicas por paso
    if (paso === "RECEPCION") {
      const faltan = fotosRecepcionFaltantes(orden);
      if (faltan.length) throw new Error(`Faltan fotos de recepción: ${faltan.join(", ")}`);
      if (orden.kilometraje == null) throw new Error("Registra el kilometraje de ingreso");
      if (!orden.nivelCombustible) throw new Error("Registra el nivel de combustible");
    }

    if (paso === "COTIZACION") {
      if (!(orden.total > 0)) {
        throw new Error("Agrega ítems a la cotización antes de aprobarla");
      }
      await get().cambiarEstadoCotizacion(numeroOT, "ACEPTADA");
    }

    if (cfg.area) {
      // Si se aprueba sin haber iniciado, se descuenta el material igual
      if (!orden.flujo?.[paso]?.consumo) {
        await get().iniciarPaso(numeroOT, paso);
        orden = (await get().findByNumero(numeroOT))!;
      }
      const restantes = orden.areas.filter(
        (a) => a !== cfg.area && estadoPaso(orden!, a) !== "APROBADO",
      );
      if (restantes.length === 0) extra.estado = "CONTROL_CALIDAD";
    }

    if (paso === "PAGO") {
      if (!(orden.total > 0)) throw new Error("La orden no tiene monto");
      if (orden.saldoPendiente > 0 && !orden.excepcionSaldo) {
        throw new Error(
          `Aún hay saldo pendiente de S/ ${orden.saldoPendiente.toFixed(2)}`,
        );
      }
    }

    if (paso === "ENTREGA") {
      if (!opts.recibidoPor?.trim()) {
        throw new Error("Indica quién recibe el vehículo");
      }
      // registrarEntrega valida QC y saldo, y marca ENTREGADO
      await get().registrarEntrega({
        numeroOT,
        entregadoPor: actor.nombre,
        recibidoPor: opts.recibidoPor,
        kilometraje: opts.kilometraje,
        observaciones: nota ?? undefined,
        conformidad: true,
        documentacionCompleta: opts.documentacionCompleta,
      });
    }

    const previo = orden.flujo?.[paso];
    await updateDoc(ref, {
      [`flujo.${paso}`]: serializarRegistro({
        ...(previo ?? { estado: "PENDIENTE" }),
        estado: "APROBADO",
        porUid: actor.uid,
        porNombre: actor.nombre,
        inicio: previo?.inicio ?? new Date(),
        fin: new Date(),
        nota,
      }),
      ...extra,
      actualizadoEn: serverTimestamp(),
    });

    auditar({
      entidad: paso === "PAGO" || paso === "COTIZACION" ? "COTIZACION" : "ORDEN",
      accion: "AUTORIZAR",
      entidadId: orden.numero,
      ordenNumero: orden.numero,
      placa: orden.placa,
      titulo: `Aprobó ${cfg.label}`,
      cambios: [
        cambio(cfg.label, previo?.estado ?? "PENDIENTE", "APROBADO"),
        ...(paso === "PAGO" && orden.saldoPendiente > 0 ? [cambio("Saldo pendiente (S/)", null, orden.saldoPendiente)] : []),
        ...(nota ? [cambio("Nota", null, nota)] : []),
      ],
    });
    registrarActividad({
      tipo: "FLUJO",
      mensaje: `Se aprobó ${cfg.label}${nota ? ` · "${nota}"` : ""}`,
      ordenNumero: orden.numero,
      placa: orden.placa,
      paso,
      color: cfg.hex,
    });
  },

  observarPaso: async (numeroOT, paso, nota, opts = {}) => {
    if (!nota?.trim()) throw new Error("Escribe el motivo de la observación");
    const orden = await get().findByNumero(numeroOT);
    if (!orden) throw new Error(`Orden ${numeroOT} no encontrada`);
    const cfg = PASOS[paso];
    // Producción y calidad: devolución con retrabajo registrado
    if (cfg.area && cfg.area !== "MECANICA") {
      const { useProduccionStore } = await import("@/stores/useProduccionStore");
      await useProduccionStore.getState().revisarEtapa(numeroOT, paso, { aprobado: false, nota });
      return;
    }
    if (paso === "CALIDAD" && opts.devolverA) {
      const { useProduccionStore } = await import("@/stores/useProduccionStore");
      await useProduccionStore.getState().registrarInspeccion(numeroOT, {
        resultado: "OBSERVADO",
        checklist: {},
        observaciones: nota,
        devolverA: [opts.devolverA],
      });
      return;
    }
    if (estadoPaso(orden, paso) === "APROBADO" && paso !== "CALIDAD") {
      throw new Error(`${cfg.label} ya está aprobado`);
    }
    const actor = actorActual();
    const update: Record<string, unknown> = {
      actualizadoEn: serverTimestamp(),
    };
    const previo = orden.flujo?.[paso];

    if (paso === "CALIDAD" && opts.devolverA) {
      // Devuelve el trabajo al área: el área queda observada
      // y calidad vuelve a pendiente hasta que el área re-apruebe.
      const area = opts.devolverA;
      const prevArea = orden.flujo?.[area];
      update[`flujo.${area}`] = serializarRegistro({
        ...(prevArea ?? { estado: "PENDIENTE" }),
        estado: "OBSERVADO",
        porUid: actor.uid,
        porNombre: actor.nombre,
        fin: null,
        nota: `Devuelto por calidad: ${nota.trim()}`,
      });
      update.controlCalidad = null;
      update[`flujo.CALIDAD`] = {
        estado: "PENDIENTE",
        porUid: actor.uid,
        porNombre: actor.nombre,
        nota: nota.trim(),
      };
      update.estado = "EN_PROCESO";
    } else {
      update[`flujo.${paso}`] = serializarRegistro({
        ...(previo ?? { estado: "PENDIENTE" }),
        estado: "OBSERVADO",
        porUid: actor.uid,
        porNombre: actor.nombre,
        fin: null,
        nota: nota.trim(),
      });
    }

    await updateDoc(doc(db, COL, orden.id), update);

    auditar({
      entidad: "ORDEN",
      accion: "ESTADO",
      entidadId: orden.numero,
      ordenNumero: orden.numero,
      placa: orden.placa,
      titulo: `Observó ${cfg.label}`,
      cambios: [cambio(cfg.label, previo?.estado ?? "PENDIENTE", "OBSERVADO"), cambio("Motivo", null, nota.trim())],
    });
    registrarActividad({
      tipo: "FLUJO",
      mensaje: opts.devolverA
        ? `Calidad devolvió a ${AREA_LABEL[opts.devolverA]}: "${nota.trim()}"`
        : `Observación en ${cfg.label}: "${nota.trim()}"`,
      ordenNumero: orden.numero,
      placa: orden.placa,
      paso,
      color: "#f43f5e",
    });
  },
}));
