// src/stores/useProduccionStore.ts
// Control de producción: ficha por etapa (responsable, evidencia, avances),
// revisión del jefe de taller, control de calidad con checklist, retrabajos
// y destajos (valorización, retención de garantía y pago autorizado por el dueño).
import { create } from "zustand";
import {
  addDoc,
  collection,
  doc,
  getDoc,
  getDocs,
  increment,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from "firebase/firestore";
import { db } from "@/firebase/config";
import {
  AREA_LABEL,
  PASOS,
  estadoPaso,
  esArea,
  faltantesParaTerminar,
  pasoDesbloqueado,
  prerequisitos,
  RESULTADO_QC_LABEL,
  type Area,
  type Avance,
  type ChecklistQC,
  type Foto,
  type Modalidad,
  type PasoId,
  type RegistroPaso,
  type ResultadoQC,
  type TipoAvance,
} from "@/lib/flujo";
import { normalizarRoles, type AppRole } from "@/lib/roles";
import { actorActual, registrarActividad } from "@/lib/actividad";
import { auditar, cambio } from "@/lib/auditoria";
import { guardarCostoPlanilla } from "@/stores/useFinanzasStore";

const modalidadTxt = (m?: string | null) => (m === "DESTAJO" ? "Destajo" : m === "PLANILLA" ? "Planilla" : null);
import { useOrdenesStore, mapOrden, serializarRegistro, type OrdenTrabajo } from "@/stores/useOrdenesStore";

export const COL_DESTAJOS = "destajos";
export const COL_RETRABAJOS = "retrabajos";
const COL_ORDENES = "ordenes";
const COL_EGRESOS = "egresos";

// ======================
// TYPES
// ======================
export type EstadoDestajo = "EN_CURSO" | "POR_AUTORIZAR" | "PAGADO" | "ANULADO";
export type EstadoRetencion = "NINGUNA" | "RETENIDA" | "LIBERADA";

export const ESTADO_DESTAJO_LABEL: Record<EstadoDestajo, string> = {
  EN_CURSO: "En curso",
  POR_AUTORIZAR: "Pago habilitado",
  PAGADO: "Pagado",
  ANULADO: "Anulado",
};

export type PagoDestajo = {
  tipo: "PRINCIPAL" | "RETENCION";
  monto: number;
  metodo: string;
  porUid: string | null;
  porNombre: string | null;
  fecha: number;
  egresoId: string | null;
};

export type Destajo = {
  id: string;
  ordenId: string;
  ordenNumero: string;
  placa: string;
  etapa: Area;
  trabajadorUid: string | null;
  trabajadorNombre: string;
  tipoTrabajo: string;
  piezas: string[];
  valorizacion: number;
  retencion: number;
  estado: EstadoDestajo;
  retencionEstado: EstadoRetencion;
  reprocesos: number;
  pagos: PagoDestajo[];
  pagadoTotal: number;
  habilitadoEn: Date | null;
  creadoPorNombre: string | null;
  creadoEn: Date | null;
  actualizadoEn: Date | null;
};

export type OrigenRetrabajo = "REVISION" | "CALIDAD";
export type EstadoRetrabajo = "ABIERTO" | "CORREGIDO";

export type Retrabajo = {
  id: string;
  ordenId: string;
  ordenNumero: string;
  placa: string;
  etapa: Area;
  responsableUid: string | null;
  responsableNombre: string | null;
  motivo: string;
  origen: OrigenRetrabajo;
  severidad: ResultadoQC | null;
  horasAdicionales: number;
  costoEstimado: number;
  estado: EstadoRetrabajo;
  creadoPorNombre: string | null;
  fecha: Date;
  corregidoEn: Date | null;
};

export type PersonaTaller = { uid: string; nombre: string; roles: AppRole[] };

export type AsignarInput = {
  persona: { uid: string | null; nombre: string };
  modalidad: Modalidad;
  /** solo destajo */
  valorizacion?: number;
  retencion?: number;
  tipoTrabajo?: string;
  piezas?: string[];
  /** solo planilla: costo de mano de obra definido a mano (no se pasa = no se toca) */
  costoPlanilla?: { monto?: number | null; horas?: number | null; tarifaHora?: number | null };
};

export type InspeccionInput = {
  resultado: ResultadoQC;
  checklist: ChecklistQC;
  observaciones?: string;
  /** etapas a las que se devuelve el trabajo (observado / rechazado) */
  devolverA?: Area[];
  horasAdicionales?: number;
  costoEstimado?: number;
};

// ======================
// HELPERS
// ======================
function toDate(v: unknown): Date | null {
  if (!v) return null;
  if (v instanceof Timestamp) return v.toDate();
  if (v instanceof Date) return v;
  if (typeof v === "number") return new Date(v);
  return new Date(v as string);
}

const redondear = (n: number) => Math.round(n * 100) / 100;

export function idDestajo(ordenId: string, etapa: string) {
  return `${ordenId}_${etapa}`;
}

function mapDestajo(id: string, d: Record<string, unknown>): Destajo {
  return {
    id,
    ordenId: (d.ordenId as string) || "",
    ordenNumero: (d.ordenNumero as string) || "",
    placa: (d.placa as string) || "",
    etapa: (esArea(String(d.etapa)) ? d.etapa : "PLANCHADO") as Area,
    trabajadorUid: (d.trabajadorUid as string) || null,
    trabajadorNombre: (d.trabajadorNombre as string) || "—",
    tipoTrabajo: (d.tipoTrabajo as string) || "",
    piezas: Array.isArray(d.piezas) ? (d.piezas as string[]) : [],
    valorizacion: Number(d.valorizacion) || 0,
    retencion: Number(d.retencion) || 0,
    estado: (["EN_CURSO", "POR_AUTORIZAR", "PAGADO", "ANULADO"].includes(d.estado as string)
      ? d.estado
      : "EN_CURSO") as EstadoDestajo,
    retencionEstado: (["NINGUNA", "RETENIDA", "LIBERADA"].includes(d.retencionEstado as string)
      ? d.retencionEstado
      : "NINGUNA") as EstadoRetencion,
    reprocesos: Number(d.reprocesos) || 0,
    pagos: Array.isArray(d.pagos)
      ? (d.pagos as Record<string, unknown>[]).map((p) => ({
          tipo: p.tipo === "RETENCION" ? "RETENCION" : "PRINCIPAL",
          monto: Number(p.monto) || 0,
          metodo: (p.metodo as string) || "EFECTIVO",
          porUid: (p.porUid as string) || null,
          porNombre: (p.porNombre as string) || null,
          fecha: Number(p.fecha) || 0,
          egresoId: (p.egresoId as string) || null,
        }))
      : [],
    pagadoTotal: Number(d.pagadoTotal) || 0,
    habilitadoEn: toDate(d.habilitadoEn),
    creadoPorNombre: (d.creadoPorNombre as string) || null,
    creadoEn: toDate(d.creadoEn),
    actualizadoEn: toDate(d.actualizadoEn),
  };
}

function mapRetrabajo(id: string, d: Record<string, unknown>): Retrabajo {
  return {
    id,
    ordenId: (d.ordenId as string) || "",
    ordenNumero: (d.ordenNumero as string) || "",
    placa: (d.placa as string) || "",
    etapa: (esArea(String(d.etapa)) ? d.etapa : "PLANCHADO") as Area,
    responsableUid: (d.responsableUid as string) || null,
    responsableNombre: (d.responsableNombre as string) || null,
    motivo: (d.motivo as string) || "",
    origen: d.origen === "CALIDAD" ? "CALIDAD" : "REVISION",
    severidad: (d.severidad as ResultadoQC) || null,
    horasAdicionales: Number(d.horasAdicionales) || 0,
    costoEstimado: Number(d.costoEstimado) || 0,
    estado: d.estado === "CORREGIDO" ? "CORREGIDO" : "ABIERTO",
    creadoPorNombre: (d.creadoPorNombre as string) || null,
    fecha: toDate(d.fecha) ?? new Date(),
    corregidoEn: toDate(d.corregidoEn),
  };
}

/** A pagar ahora (valorización menos retención) */
export function montoPrincipal(d: Pick<Destajo, "valorizacion" | "retencion">) {
  return redondear(Math.max(0, d.valorizacion - d.retencion));
}

/** ¿El usuario puede trabajar (iniciar, avanzar, terminar) esta etapa? */
export function puedeTrabajarEtapa(
  orden: OrdenTrabajo,
  paso: PasoId,
  uid: string | null | undefined,
  can: (p: import("@/lib/roles").Permission) => boolean,
) {
  const reg = orden.flujo?.[paso];
  return can(PASOS[paso].permiso) || (!!uid && reg?.responsableUid === uid);
}

async function ordenONada(numero: string): Promise<OrdenTrabajo> {
  const o = await useOrdenesStore.getState().findByNumero(numero);
  if (!o) throw new Error(`Orden ${numero} no encontrada`);
  if (o.estado === "CANCELADA") throw new Error("La orden está cancelada");
  return o;
}

function exigirArea(paso: PasoId): Area {
  if (!esArea(paso) || paso === "MECANICA") throw new Error("Solo las etapas de producción tienen ficha");
  return paso;
}

/** Cambia un paso dentro de una transacción leyendo el valor más reciente */
async function mutarPaso(
  ordenId: string,
  paso: PasoId,
  fn: (prev: RegistroPaso, orden: Record<string, unknown>) => RegistroPaso,
  extra?: Record<string, unknown>,
) {
  const ref = doc(db, COL_ORDENES, ordenId);
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) throw new Error("La orden ya no existe");
    const data = snap.data() as Record<string, unknown>;
    // mapOrden normaliza fechas y fotos
    const actual = mapOrden(snap.id, data);
    const prev: RegistroPaso = actual.flujo?.[paso] ?? { estado: "PENDIENTE" };
    const next = fn(prev, data);
    tx.update(ref, {
      [`flujo.${paso}`]: serializarRegistro(next),
      ...(extra ?? {}),
      actualizadoEn: serverTimestamp(),
    });
  });
}

// ======================
// STORE
// ======================
type ProduccionState = {
  destajos: Destajo[];
  retrabajos: Retrabajo[];
  personal: PersonaTaller[];
  loading: boolean;
  error: string | null;
  _unsubs: Unsubscribe[];
  _modo: string | null;

  /** gestión: todo · propio: solo lo del técnico */
  subscribe: (modo: "gestion" | "propio", uid: string) => void;
  unsubscribe: () => void;

  asignarResponsable: (numero: string, paso: PasoId, input: AsignarInput) => Promise<void>;
  agregarEvidencia: (numero: string, paso: PasoId, fotos: Foto[]) => Promise<void>;
  quitarEvidencia: (numero: string, paso: PasoId, key: string) => Promise<void>;
  registrarAvance: (
    numero: string,
    paso: PasoId,
    input: { tipo: TipoAvance; texto: string; fotos?: Foto[] },
  ) => Promise<void>;
  terminarEtapa: (numero: string, paso: PasoId, opts?: { nota?: string; aprobar?: boolean }) => Promise<void>;
  revisarEtapa: (
    numero: string,
    paso: PasoId,
    opts: { aprobado: boolean; nota?: string; horasAdicionales?: number; costoEstimado?: number },
  ) => Promise<void>;
  registrarInspeccion: (numero: string, input: InspeccionInput) => Promise<void>;
  guardarRecepcion: (
    numero: string,
    input: { kilometraje?: number | null; nivelCombustible?: string | null; accesorios?: string; danos?: string },
  ) => Promise<void>;
  autorizarSaldo: (numero: string, motivo: string) => Promise<void>;
  pagarDestajo: (id: string, metodo: string) => Promise<void>;
  liberarRetencion: (id: string, metodo: string) => Promise<void>;
  editarRetrabajo: (id: string, input: { horasAdicionales?: number; costoEstimado?: number }) => Promise<void>;
};

export const useProduccionStore = create<ProduccionState>((set, get) => ({
  destajos: [],
  retrabajos: [],
  personal: [],
  loading: true,
  error: null,
  _unsubs: [],
  _modo: null,

  subscribe: (modo, uid) => {
    const clave = modo === "gestion" ? "gestion" : `propio:${uid}`;
    if (get()._modo === clave) return;
    get().unsubscribe();
    set({ loading: true, error: null, _modo: clave });
    const onErr = (err: Error) => {
      console.error("produccion onSnapshot:", err);
      set({ loading: false, error: err.message });
    };
    const qDestajos =
      modo === "gestion"
        ? query(collection(db, COL_DESTAJOS), orderBy("creadoEn", "desc"))
        : query(collection(db, COL_DESTAJOS), where("trabajadorUid", "==", uid));
    const qRetrabajos =
      modo === "gestion"
        ? query(collection(db, COL_RETRABAJOS), orderBy("fecha", "desc"))
        : query(collection(db, COL_RETRABAJOS), where("responsableUid", "==", uid));
    const unsubs: Unsubscribe[] = [
      onSnapshot(
        qDestajos,
        (snap) =>
          set({
            destajos: snap.docs
              .map((d) => mapDestajo(d.id, d.data() as Record<string, unknown>))
              .sort((a, b) => (b.creadoEn?.getTime() ?? 0) - (a.creadoEn?.getTime() ?? 0)),
            loading: false,
          }),
        onErr,
      ),
      onSnapshot(
        qRetrabajos,
        (snap) =>
          set({
            retrabajos: snap.docs
              .map((d) => mapRetrabajo(d.id, d.data() as Record<string, unknown>))
              .sort((a, b) => b.fecha.getTime() - a.fecha.getTime()),
          }),
        onErr,
      ),
    ];
    if (modo === "gestion") {
      unsubs.push(
        onSnapshot(
          collection(db, "usuarios"),
          (snap) =>
            set({
              personal: snap.docs
                .map((d) => {
                  const x = d.data() as Record<string, unknown>;
                  return {
                    uid: d.id,
                    nombre: (x.nombre as string) || (x.email as string) || "Sin nombre",
                    roles: normalizarRoles(x.roles),
                    activo: x.activo !== false,
                  };
                })
                .filter((p) => p.activo && !p.roles.every((r) => r === "viewer"))
                .map(({ uid, nombre, roles }) => ({ uid, nombre, roles }))
                .sort((a, b) => a.nombre.localeCompare(b.nombre)),
            }),
          onErr,
        ),
      );
    }
    set({ _unsubs: unsubs });
  },

  unsubscribe: () => {
    get()._unsubs.forEach((u) => u());
    set({ _unsubs: [], _modo: null });
  },

  // ----------------------------------------------------------------
  // Ficha: responsable y destajo
  // ----------------------------------------------------------------
  asignarResponsable: async (numero, paso, input) => {
    const area = exigirArea(paso);
    const orden = await ordenONada(numero);
    if (!orden.areas.includes(area)) throw new Error(`La orden no incluye ${AREA_LABEL[area]}`);
    if (estadoPaso(orden, paso) === "APROBADO") throw new Error(`${PASOS[paso].label} ya fue aprobado`);
    const nombre = input.persona.nombre?.trim();
    if (!nombre) throw new Error("Elige o escribe el responsable");

    const destRef = doc(db, COL_DESTAJOS, idDestajo(orden.id, area));
    const destSnap = await getDoc(destRef);
    const dest = destSnap.exists() ? mapDestajo(destSnap.id, destSnap.data() as Record<string, unknown>) : null;
    if (dest && (dest.estado === "PAGADO" || dest.pagos.length)) {
      throw new Error("El destajo de esta etapa ya fue pagado: no se puede cambiar el responsable");
    }

    const actor = actorActual();
    const batch = writeBatch(db);

    if (input.modalidad === "DESTAJO") {
      const valorizacion = redondear(Number(input.valorizacion));
      const retencion = redondear(Number(input.retencion ?? 0));
      if (!(valorizacion > 0)) throw new Error("Indica la valorización del destajo");
      if (retencion < 0 || retencion > valorizacion) {
        throw new Error("La retención debe estar entre 0 y la valorización");
      }
      batch.set(
        destRef,
        {
          ordenId: orden.id,
          ordenNumero: orden.numero,
          placa: orden.placa,
          etapa: area,
          trabajadorUid: input.persona.uid ?? null,
          trabajadorNombre: nombre,
          tipoTrabajo: input.tipoTrabajo?.trim() || PASOS[area].label,
          piezas: input.piezas ?? orden.piezas.filter((p) => p.trabajos.includes(area)).map((p) => p.nombre),
          valorizacion,
          retencion,
          // si la etapa ya está aprobada no llega aquí; vuelve a "en curso"
          estado: "EN_CURSO",
          retencionEstado: "NINGUNA",
          reprocesos: dest?.reprocesos ?? orden.flujo?.[area]?.reprocesos ?? 0,
          pagos: [],
          pagadoTotal: 0,
          habilitadoEn: null,
          creadoPorUid: dest ? (destSnap.data()?.creadoPorUid ?? actor.uid) : actor.uid,
          creadoPorNombre: dest?.creadoPorNombre ?? actor.nombre,
          creadoEn: dest ? (destSnap.data()?.creadoEn ?? serverTimestamp()) : serverTimestamp(),
          actualizadoEn: serverTimestamp(),
        },
      );
    } else if (dest && dest.estado !== "ANULADO") {
      batch.update(destRef, { estado: "ANULADO", actualizadoEn: serverTimestamp() });
    }

    const prev = orden.flujo?.[area] ?? { estado: "PENDIENTE" as const };
    batch.update(doc(db, COL_ORDENES, orden.id), {
      [`flujo.${area}`]: serializarRegistro({
        ...prev,
        responsableUid: input.persona.uid ?? null,
        responsableNombre: nombre,
        modalidad: input.modalidad,
      }),
      actualizadoEn: serverTimestamp(),
    });
    await batch.commit();

    // Mano de obra de planilla: se guarda aparte (el técnico no ve montos)
    if (input.modalidad === "PLANILLA" && input.costoPlanilla) {
      await guardarCostoPlanilla(orden, area, { ...input.costoPlanilla, trabajadorNombre: nombre });
    } else if (input.modalidad === "DESTAJO" && prev.modalidad === "PLANILLA") {
      await guardarCostoPlanilla(orden, area, { monto: 0, trabajadorNombre: nombre }).catch(() => undefined);
    }

    const nuevoValor = input.modalidad === "DESTAJO" ? redondear(Number(input.valorizacion)) : null;
    const nuevaRet = input.modalidad === "DESTAJO" ? redondear(Number(input.retencion ?? 0)) : null;
    const vivo = dest && dest.estado !== "ANULADO" ? dest : null;
    auditar({
      entidad: input.modalidad === "DESTAJO" || vivo ? "DESTAJO" : "PRODUCCION",
      accion: prev.responsableNombre || vivo ? "EDITAR" : "CREAR",
      entidadId: idDestajo(orden.id, area),
      ordenNumero: orden.numero,
      placa: orden.placa,
      titulo: `${PASOS[area].label}: responsable y pago`,
      cambios: [
        cambio("Responsable", prev.responsableNombre ?? null, nombre),
        cambio("Modalidad", modalidadTxt(prev.modalidad), modalidadTxt(input.modalidad)),
        cambio("Valorización (S/)", vivo?.valorizacion ?? null, nuevoValor),
        cambio("Retención (S/)", vivo?.retencion ?? null, nuevaRet),
      ].filter((c) => c.antes !== c.despues),
    });
    registrarActividad({
      tipo: "FLUJO",
      mensaje:
        input.modalidad === "DESTAJO"
          ? `${PASOS[area].label}: responsable ${nombre} (destajo S/ ${Number(input.valorizacion).toFixed(2)})`
          : `${PASOS[area].label}: responsable ${nombre}`,
      ordenNumero: orden.numero,
      placa: orden.placa,
      paso: area,
      color: PASOS[area].hex,
    });
  },

  // ----------------------------------------------------------------
  // Evidencia y avances
  // ----------------------------------------------------------------
  agregarEvidencia: async (numero, paso, fotos) => {
    if (!fotos.length) return;
    const orden = await ordenONada(numero);
    if (estadoPaso(orden, paso) === "APROBADO" && paso !== "ENTREGA") {
      throw new Error(`${PASOS[paso].label} ya está aprobado: no se pueden agregar fotos`);
    }
    await mutarPaso(orden.id, paso, (prev) => {
      let evid = prev.evidencias ?? [];
      // En recepción cada posición tiene una sola foto (la nueva reemplaza a la anterior)
      if (paso === "RECEPCION") {
        const etiquetas = new Set(fotos.map((f) => f.etiqueta).filter((e) => e && e !== "dano"));
        evid = evid.filter((f) => !etiquetas.has(f.etiqueta));
      }
      return { ...prev, evidencias: [...evid, ...fotos] };
    });
  },

  quitarEvidencia: async (numero, paso, key) => {
    const orden = await ordenONada(numero);
    if (estadoPaso(orden, paso) === "APROBADO") {
      throw new Error("La etapa ya está aprobada: su evidencia no se puede quitar");
    }
    await mutarPaso(orden.id, paso, (prev) => ({
      ...prev,
      evidencias: (prev.evidencias ?? []).filter((f) => f.key !== key),
    }));
  },

  registrarAvance: async (numero, paso, input) => {
    const texto = input.texto?.trim();
    if (!texto) throw new Error("Escribe el avance o la incidencia");
    const orden = await ordenONada(numero);
    if (estadoPaso(orden, paso) === "APROBADO") throw new Error(`${PASOS[paso].label} ya está aprobado`);
    const actor = actorActual();
    const avance: Avance = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      tipo: input.tipo,
      texto: texto.slice(0, 600),
      fotos: input.fotos ?? [],
      porUid: actor.uid,
      porNombre: actor.nombre,
      fecha: Date.now(),
    };
    await mutarPaso(orden.id, paso, (prev) => ({
      ...prev,
      avances: [...(prev.avances ?? []), avance],
      // las fotos del avance también cuentan como evidencia de la etapa
      evidencias: [...(prev.evidencias ?? []), ...(input.fotos ?? [])],
    }));
    if (input.tipo !== "AVANCE") {
      registrarActividad({
        tipo: "FLUJO",
        mensaje:
          input.tipo === "INCIDENCIA"
            ? `Incidencia en ${PASOS[paso].label}: "${texto.slice(0, 160)}"`
            : `Solicitud de material en ${PASOS[paso].label}: "${texto.slice(0, 160)}"`,
        ordenNumero: orden.numero,
        placa: orden.placa,
        paso,
        color: input.tipo === "INCIDENCIA" ? "#f43f5e" : "#fb923c",
      });
    }
  },

  // ----------------------------------------------------------------
  // Terminar etapa (responsable) → revisión (jefe de taller)
  // ----------------------------------------------------------------
  terminarEtapa: async (numero, paso, opts = {}) => {
    const area = exigirArea(paso);
    const orden = await ordenONada(numero);
    const est = estadoPaso(orden, area);
    if (est === "APROBADO") throw new Error(`${PASOS[area].label} ya está aprobado`);
    if (est === "TERMINADO" && !opts.aprobar) throw new Error(`${PASOS[area].label} ya espera revisión`);
    if (est === "PENDIENTE") throw new Error(`Primero inicia ${PASOS[area].label}`);
    const faltan = faltantesParaTerminar(orden.flujo?.[area]);
    if (faltan.length) throw new Error(`Para terminar falta: ${faltan.join(" y ")}`);

    if (opts.aprobar) {
      await get().revisarEtapa(numero, area, { aprobado: true, nota: opts.nota });
      return;
    }
    const actor = actorActual();
    const nota = opts.nota?.trim() || null;
    await mutarPaso(orden.id, area, (prev) => ({
      ...prev,
      estado: "TERMINADO",
      porUid: actor.uid,
      porNombre: actor.nombre,
      terminadoEn: new Date(),
      nota: nota ?? prev.nota ?? null,
    }));
    registrarActividad({
      tipo: "FLUJO",
      mensaje: `${PASOS[area].label} terminado: espera revisión${nota ? ` · "${nota}"` : ""}`,
      ordenNumero: orden.numero,
      placa: orden.placa,
      paso: area,
      color: "#38bdf8",
    });
  },

  revisarEtapa: async (numero, paso, opts) => {
    const area = exigirArea(paso);
    let orden = await ordenONada(numero);
    if (!pasoDesbloqueado(orden, area)) {
      const faltan = prerequisitos(orden, area)
        .filter((p) => estadoPaso(orden, p) !== "APROBADO")
        .map((p) => PASOS[p].label);
      throw new Error(`Primero se debe aprobar: ${faltan.join(", ")}`);
    }
    const est = estadoPaso(orden, area);
    if (est === "APROBADO") throw new Error(`${PASOS[area].label} ya está aprobado`);
    const actor = actorActual();
    const nota = opts.nota?.trim() || null;
    const destRef = doc(db, COL_DESTAJOS, idDestajo(orden.id, area));

    if (opts.aprobado) {
      const faltan = faltantesParaTerminar(orden.flujo?.[area]);
      if (faltan.length) throw new Error(`No se puede aprobar: falta ${faltan.join(" y ")}`);
      // Si nunca se inició, se inicia (descuenta material por receta)
      if (!orden.flujo?.[area]?.consumo || est === "PENDIENTE") {
        await useOrdenesStore.getState().iniciarPaso(numero, area);
        orden = await ordenONada(numero);
      }
      const restantes = orden.areas.filter((a) => a !== area && estadoPaso(orden, a) !== "APROBADO");
      await mutarPaso(
        orden.id,
        area,
        (prev) => ({
          ...prev,
          estado: "APROBADO",
          fin: new Date(),
          terminadoEn: prev.terminadoEn ?? new Date(),
          revisadoPor: actor.nombre,
          nota: nota ?? prev.nota ?? null,
        }),
        restantes.length === 0 ? { estado: "CONTROL_CALIDAD" } : undefined,
      );

      // Destajo: pago habilitado (espera autorización del dueño)
      const dSnap = await getDoc(destRef);
      if (dSnap.exists() && dSnap.data().estado === "EN_CURSO") {
        await updateDoc(destRef, {
          estado: "POR_AUTORIZAR",
          habilitadoEn: serverTimestamp(),
          actualizadoEn: serverTimestamp(),
        });
      }
      // Retrabajos abiertos de esta etapa: corregidos
      const abiertos = await getDocs(
        query(collection(db, COL_RETRABAJOS), where("ordenId", "==", orden.id), where("estado", "==", "ABIERTO")),
      );
      const delaEtapa = abiertos.docs.filter((d) => d.data().etapa === area);
      if (delaEtapa.length) {
        const b = writeBatch(db);
        delaEtapa.forEach((d) => b.update(d.ref, { estado: "CORREGIDO", corregidoEn: serverTimestamp() }));
        await b.commit();
      }

      auditar({
        entidad: "PRODUCCION",
        accion: "AUTORIZAR",
        entidadId: area,
        ordenNumero: orden.numero,
        placa: orden.placa,
        titulo: `Aprobó la revisión de ${PASOS[area].label}`,
        cambios: [
          cambio(PASOS[area].label, est, "APROBADO"),
          ...(orden.flujo?.[area]?.responsableNombre ? [cambio("Responsable", null, orden.flujo[area]!.responsableNombre)] : []),
          ...(nota ? [cambio("Nota", null, nota)] : []),
        ],
      });
      registrarActividad({
        tipo: "FLUJO",
        mensaje: `Se aprobó ${PASOS[area].label}${nota ? ` · "${nota}"` : ""}`,
        ordenNumero: orden.numero,
        placa: orden.placa,
        paso: area,
        color: PASOS[area].hex,
      });
      return;
    }

    // Devuelta para corregir → retrabajo
    if (!nota) throw new Error("Escribe qué hay que corregir");
    if (est === "PENDIENTE") throw new Error(`${PASOS[area].label} aún no empezó`);
    const reg = orden.flujo?.[area];
    await mutarPaso(orden.id, area, (prev) => ({
      ...prev,
      estado: "OBSERVADO",
      fin: null,
      revisadoPor: actor.nombre,
      nota,
      reprocesos: (prev.reprocesos ?? 0) + 1,
    }));
    await addDoc(collection(db, COL_RETRABAJOS), {
      ordenId: orden.id,
      ordenNumero: orden.numero,
      placa: orden.placa,
      etapa: area,
      responsableUid: reg?.responsableUid ?? null,
      responsableNombre: reg?.responsableNombre ?? null,
      motivo: nota,
      origen: "REVISION",
      severidad: null,
      horasAdicionales: Number(opts.horasAdicionales) || 0,
      costoEstimado: Number(opts.costoEstimado) || 0,
      estado: "ABIERTO",
      creadoPorUid: actor.uid,
      creadoPorNombre: actor.nombre,
      fecha: serverTimestamp(),
      corregidoEn: null,
    });
    const dSnap = await getDoc(destRef);
    if (dSnap.exists() && dSnap.data().estado !== "ANULADO") {
      await updateDoc(destRef, {
        reprocesos: increment(1),
        ...(dSnap.data().estado === "POR_AUTORIZAR" ? { estado: "EN_CURSO", habilitadoEn: null } : {}),
        actualizadoEn: serverTimestamp(),
      });
    }
    auditar({
      entidad: "RETRABAJO",
      accion: "ESTADO",
      entidadId: area,
      ordenNumero: orden.numero,
      placa: orden.placa,
      titulo: `Devolvió ${PASOS[area].label} para corregir`,
      cambios: [cambio(PASOS[area].label, est, "OBSERVADO"), cambio("Motivo", null, nota)],
    });
    registrarActividad({
      tipo: "FLUJO",
      mensaje: `${PASOS[area].label} devuelto para corregir: "${nota}"`,
      ordenNumero: orden.numero,
      placa: orden.placa,
      paso: area,
      color: "#f43f5e",
    });
  },

  // ----------------------------------------------------------------
  // Control de calidad
  // ----------------------------------------------------------------
  registrarInspeccion: async (numero, input) => {
    const orden = await ordenONada(numero);
    if (!pasoDesbloqueado(orden, "CALIDAD")) {
      const faltan = prerequisitos(orden, "CALIDAD")
        .filter((p) => estadoPaso(orden, p) !== "APROBADO")
        .map((p) => PASOS[p].label);
      throw new Error(`Antes de calidad se debe aprobar: ${faltan.join(", ")}`);
    }
    if (estadoPaso(orden, "CALIDAD") === "APROBADO") throw new Error("El control de calidad ya está aprobado");
    const actor = actorActual();
    const obs = input.observaciones?.trim() || null;
    const fotos = orden.flujo?.CALIDAD?.evidencias ?? [];
    const aprobado = input.resultado === "APROBADO";
    const devolver = (input.devolverA ?? []).filter((a) => orden.areas.includes(a));

    if (aprobado) {
      if (!fotos.length) throw new Error("Sube al menos una foto final del vehículo");
      if (Object.values(input.checklist).some((m) => m === "obs")) {
        throw new Error("Hay ítems con observación: el resultado no puede ser «Aprobado»");
      }
    } else {
      if (!obs) throw new Error("Describe qué se observó");
      if (!devolver.length) throw new Error("Elige a qué etapa vuelve el trabajo");
    }

    const intentos = (orden.controlCalidad ? (orden.controlCalidad.intentos ?? 1) : 0) + 1;
    const ref = doc(db, COL_ORDENES, orden.id);
    const batch = writeBatch(db);

    batch.set(doc(collection(db, COL_ORDENES, orden.id, "inspecciones")), {
      resultado: input.resultado,
      checklist: input.checklist,
      observaciones: obs,
      devolverA: devolver,
      fotos: fotos.length,
      intento: intentos,
      inspectorUid: actor.uid,
      inspectorNombre: actor.nombre,
      fecha: serverTimestamp(),
    });

    const prevQC = orden.flujo?.CALIDAD ?? { estado: "PENDIENTE" as const };
    const update: Record<string, unknown> = {
      controlCalidad: {
        aprobado,
        resultado: input.resultado,
        checklist: input.checklist,
        observaciones: obs,
        inspector: actor.nombre,
        fecha: Timestamp.now(),
        intentos,
      },
      "flujo.CALIDAD": serializarRegistro({
        ...prevQC,
        estado: aprobado ? "APROBADO" : "PENDIENTE",
        porUid: actor.uid,
        porNombre: actor.nombre,
        inicio: prevQC.inicio ?? new Date(),
        fin: aprobado ? new Date() : null,
        nota: obs,
      }),
      estado: aprobado ? "LISTO" : "EN_PROCESO",
      actualizadoEn: serverTimestamp(),
    };
    for (const a of devolver) {
      const prev = orden.flujo?.[a] ?? { estado: "PENDIENTE" as const };
      update[`flujo.${a}`] = serializarRegistro({
        ...prev,
        estado: "OBSERVADO",
        fin: null,
        nota: `Devuelto por calidad (${RESULTADO_QC_LABEL[input.resultado].toLowerCase()}): ${obs}`,
        reprocesos: (prev.reprocesos ?? 0) + 1,
      });
      batch.set(doc(collection(db, COL_RETRABAJOS)), {
        ordenId: orden.id,
        ordenNumero: orden.numero,
        placa: orden.placa,
        etapa: a,
        responsableUid: prev.responsableUid ?? null,
        responsableNombre: prev.responsableNombre ?? null,
        motivo: obs,
        origen: "CALIDAD",
        severidad: input.resultado,
        horasAdicionales: Number(input.horasAdicionales) || 0,
        costoEstimado: Number(input.costoEstimado) || 0,
        estado: "ABIERTO",
        creadoPorUid: actor.uid,
        creadoPorNombre: actor.nombre,
        fecha: serverTimestamp(),
        corregidoEn: null,
      });
    }
    batch.update(ref, update);
    await batch.commit();

    // Destajos de las etapas devueltas
    for (const a of devolver) {
      const dRef = doc(db, COL_DESTAJOS, idDestajo(orden.id, a));
      const dSnap = await getDoc(dRef);
      if (!dSnap.exists() || dSnap.data().estado === "ANULADO") continue;
      await updateDoc(dRef, {
        reprocesos: increment(1),
        ...(dSnap.data().estado === "POR_AUTORIZAR" ? { estado: "EN_CURSO", habilitadoEn: null } : {}),
        actualizadoEn: serverTimestamp(),
      });
    }

    auditar({
      entidad: "CALIDAD",
      accion: aprobado ? "AUTORIZAR" : "ESTADO",
      entidadId: orden.numero,
      ordenNumero: orden.numero,
      placa: orden.placa,
      titulo: aprobado ? `Control de calidad aprobado (intento ${intentos})` : `Control de calidad: ${RESULTADO_QC_LABEL[input.resultado].toLowerCase()}`,
      cambios: [
        cambio("Resultado", null, RESULTADO_QC_LABEL[input.resultado]),
        ...(!aprobado ? [cambio("Devuelto a", null, devolver.map((a) => AREA_LABEL[a])), cambio("Observaciones", null, obs)] : []),
      ],
    });
    registrarActividad({
      tipo: "FLUJO",
      mensaje: aprobado
        ? `Control de calidad aprobado${intentos > 1 ? ` (intento ${intentos})` : " al primer control"}`
        : `Control de calidad ${RESULTADO_QC_LABEL[input.resultado].toLowerCase()}: vuelve a ${devolver
            .map((a) => AREA_LABEL[a])
            .join(", ")} · "${obs}"`,
      ordenNumero: orden.numero,
      placa: orden.placa,
      paso: "CALIDAD",
      color: aprobado ? PASOS.CALIDAD.hex : "#f43f5e",
    });
  },

  // ----------------------------------------------------------------
  // Recepción (evidencia inicial)
  // ----------------------------------------------------------------
  guardarRecepcion: async (numero, input) => {
    const orden = await ordenONada(numero);
    if (estadoPaso(orden, "RECEPCION") === "APROBADO") throw new Error("La recepción ya fue aprobada");
    const km = input.kilometraje;
    if (km != null && (!Number.isFinite(km) || km < 0)) throw new Error("Kilometraje no válido");
    const nuevo = {
      kilometraje: km ?? null,
      nivelCombustible: input.nivelCombustible?.trim() || null,
      recepcion: {
        accesorios: input.accesorios?.trim() || null,
        danos: input.danos?.trim() || null,
      },
    };
    await updateDoc(doc(db, COL_ORDENES, orden.id), { ...nuevo, actualizadoEn: serverTimestamp() });
    auditar({
      entidad: "ORDEN",
      accion: "EDITAR",
      entidadId: orden.numero,
      ordenNumero: orden.numero,
      placa: orden.placa,
      titulo: "Datos de recepción guardados",
      cambios: [
        cambio("Kilometraje", orden.kilometraje, nuevo.kilometraje),
        cambio("Combustible", orden.nivelCombustible, nuevo.nivelCombustible),
        cambio("Accesorios", orden.recepcion?.accesorios, nuevo.recepcion.accesorios),
        cambio("Daños", orden.recepcion?.danos, nuevo.recepcion.danos),
      ].filter((c) => c.antes !== c.despues),
    });
  },

  // ----------------------------------------------------------------
  // Excepción: entregar con saldo
  // ----------------------------------------------------------------
  autorizarSaldo: async (numero, motivo) => {
    const m = motivo?.trim();
    if (!m) throw new Error("Escribe el motivo de la autorización");
    const orden = await ordenONada(numero);
    if (!(orden.saldoPendiente > 0)) throw new Error("La orden no tiene saldo pendiente");
    if (orden.estadoCotizacion !== "ACEPTADA") throw new Error("La cotización aún no está aceptada");
    const actor = actorActual();
    await mutarPaso(
      orden.id,
      "PAGO",
      (prev) => ({
        ...prev,
        estado: "APROBADO",
        porUid: actor.uid,
        porNombre: actor.nombre,
        inicio: prev.inicio ?? new Date(),
        fin: new Date(),
        nota: `Entrega autorizada con saldo de S/ ${orden.saldoPendiente.toFixed(2)}: ${m}`,
      }),
      {
        excepcionSaldo: {
          monto: orden.saldoPendiente,
          motivo: m,
          porUid: actor.uid,
          porNombre: actor.nombre,
          fecha: Timestamp.now(),
        },
      },
    );
    auditar({
      entidad: "PAGO",
      accion: "AUTORIZAR",
      entidadId: orden.numero,
      ordenNumero: orden.numero,
      placa: orden.placa,
      titulo: "Autorizó entregar con saldo pendiente",
      cambios: [cambio("Saldo pendiente (S/)", null, orden.saldoPendiente), cambio("Motivo", null, m)],
    });
    registrarActividad({
      tipo: "PAGO",
      mensaje: `Entrega autorizada con saldo pendiente de S/ ${orden.saldoPendiente.toFixed(2)} · "${m}"`,
      ordenNumero: orden.numero,
      placa: orden.placa,
      paso: "PAGO",
      color: "#f59e0b",
    });
  },

  // ----------------------------------------------------------------
  // Destajos: pago autorizado por el dueño
  // ----------------------------------------------------------------
  pagarDestajo: async (id, metodo) => {
    const ref = doc(db, COL_DESTAJOS, id);
    const snap = await getDoc(ref);
    if (!snap.exists()) throw new Error("Destajo no encontrado");
    const d = mapDestajo(snap.id, snap.data() as Record<string, unknown>);
    if (d.estado !== "POR_AUTORIZAR") {
      throw new Error(
        d.estado === "EN_CURSO"
          ? "El pago aún no está habilitado: la etapa no fue aprobada"
          : "Este destajo no está pendiente de pago",
      );
    }
    const actor = actorActual();
    const monto = montoPrincipal(d);
    let egresoId: string | null = null;
    if (monto > 0) {
      const eg = await addDoc(collection(db, COL_EGRESOS), {
        concepto: `Destajo ${AREA_LABEL[d.etapa]} · ${d.placa} · ${d.trabajadorNombre}`,
        categoria: "Destajo",
        monto,
        metodo: metodo || "EFECTIVO",
        nota: d.retencion > 0 ? `Retención de garantía pendiente: S/ ${d.retencion.toFixed(2)}` : null,
        destajoId: d.id,
        ordenNumero: d.ordenNumero,
        porUid: actor.uid,
        porNombre: actor.nombre,
        fecha: serverTimestamp(),
        creadoEn: serverTimestamp(),
      });
      egresoId = eg.id;
    }
    await updateDoc(ref, {
      estado: "PAGADO",
      retencionEstado: d.retencion > 0 ? "RETENIDA" : "NINGUNA",
      pagos: [
        ...d.pagos,
        { tipo: "PRINCIPAL", monto, metodo: metodo || "EFECTIVO", porUid: actor.uid, porNombre: actor.nombre, fecha: Date.now(), egresoId },
      ],
      pagadoTotal: redondear(d.pagadoTotal + monto),
      actualizadoEn: serverTimestamp(),
    });
    auditar({
      entidad: "DESTAJO",
      accion: "PAGAR",
      entidadId: d.id,
      ordenNumero: d.ordenNumero,
      placa: d.placa,
      titulo: `Pagó destajo de ${AREA_LABEL[d.etapa]} a ${d.trabajadorNombre}`,
      cambios: [
        cambio("Monto pagado (S/)", null, monto),
        cambio("Método", null, metodo || "EFECTIVO"),
        ...(d.retencion > 0 ? [cambio("Retenido (S/)", null, d.retencion)] : []),
      ],
    });
    registrarActividad({
      tipo: "PAGO",
      mensaje: `Pago de destajo a ${d.trabajadorNombre}: S/ ${monto.toFixed(2)} (${AREA_LABEL[d.etapa]})${
        d.retencion > 0 ? ` · retenido S/ ${d.retencion.toFixed(2)}` : ""
      }`,
      ordenNumero: d.ordenNumero,
      placa: d.placa,
      color: "#f43f5e",
    });
  },

  liberarRetencion: async (id, metodo) => {
    const ref = doc(db, COL_DESTAJOS, id);
    const snap = await getDoc(ref);
    if (!snap.exists()) throw new Error("Destajo no encontrado");
    const d = mapDestajo(snap.id, snap.data() as Record<string, unknown>);
    if (d.estado !== "PAGADO" || d.retencionEstado !== "RETENIDA" || !(d.retencion > 0)) {
      throw new Error("No hay retención pendiente de liberación");
    }
    const actor = actorActual();
    const eg = await addDoc(collection(db, COL_EGRESOS), {
      concepto: `Liberación de retención · ${AREA_LABEL[d.etapa]} · ${d.placa} · ${d.trabajadorNombre}`,
      categoria: "Destajo",
      monto: d.retencion,
      metodo: metodo || "EFECTIVO",
      nota: null,
      destajoId: d.id,
      ordenNumero: d.ordenNumero,
      porUid: actor.uid,
      porNombre: actor.nombre,
      fecha: serverTimestamp(),
      creadoEn: serverTimestamp(),
    });
    await updateDoc(ref, {
      retencionEstado: "LIBERADA",
      pagos: [
        ...d.pagos,
        {
          tipo: "RETENCION",
          monto: d.retencion,
          metodo: metodo || "EFECTIVO",
          porUid: actor.uid,
          porNombre: actor.nombre,
          fecha: Date.now(),
          egresoId: eg.id,
        },
      ],
      pagadoTotal: redondear(d.pagadoTotal + d.retencion),
      actualizadoEn: serverTimestamp(),
    });
    auditar({
      entidad: "DESTAJO",
      accion: "PAGAR",
      entidadId: d.id,
      ordenNumero: d.ordenNumero,
      placa: d.placa,
      titulo: `Liberó la retención de ${AREA_LABEL[d.etapa]} a ${d.trabajadorNombre}`,
      cambios: [cambio("Retención (S/)", "Retenida", `Pagada S/ ${d.retencion.toFixed(2)}`), cambio("Método", null, metodo || "EFECTIVO")],
    });
    registrarActividad({
      tipo: "PAGO",
      mensaje: `Retención liberada a ${d.trabajadorNombre}: S/ ${d.retencion.toFixed(2)} (${AREA_LABEL[d.etapa]})`,
      ordenNumero: d.ordenNumero,
      placa: d.placa,
      color: "#f43f5e",
    });
  },

  editarRetrabajo: async (id, input) => {
    const patch: Record<string, unknown> = {};
    if (input.horasAdicionales != null) {
      const h = Number(input.horasAdicionales);
      if (!(h >= 0)) throw new Error("Horas no válidas");
      patch.horasAdicionales = h;
    }
    if (input.costoEstimado != null) {
      const c = Number(input.costoEstimado);
      if (!(c >= 0)) throw new Error("Costo no válido");
      patch.costoEstimado = redondear(c);
    }
    if (!Object.keys(patch).length) return;
    const previo = get().retrabajos.find((r) => r.id === id);
    await setDoc(doc(db, COL_RETRABAJOS, id), patch, { merge: true });
    auditar({
      entidad: "RETRABAJO",
      accion: "EDITAR",
      entidadId: id,
      ordenNumero: previo?.ordenNumero ?? null,
      placa: previo?.placa ?? null,
      titulo: `Retrabajo de ${previo ? AREA_LABEL[previo.etapa] : "etapa"} editado`,
      cambios: [
        ...("horasAdicionales" in patch ? [cambio("Horas adicionales", previo?.horasAdicionales ?? null, patch.horasAdicionales)] : []),
        ...("costoEstimado" in patch ? [cambio("Costo estimado (S/)", previo?.costoEstimado ?? null, patch.costoEstimado)] : []),
      ].filter((c) => c.antes !== c.despues),
    });
  },
}));
