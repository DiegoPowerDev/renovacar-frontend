// src/stores/useLeadsStore.ts
// Leads en tiempo real: alta, seguimiento (interacciones), cambios de estado,
// conversión a vehículo ingresado e inversión en publicidad (costo por lead).
import { create } from "zustand";
import {
  collection,
  doc,
  increment,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  getDoc,
  Timestamp,
  updateDoc,
  writeBatch,
  type Unsubscribe,
} from "firebase/firestore";
import { db } from "@/firebase/config";
import { actorActual, registrarActividad } from "@/lib/actividad";
import { auditar, cambio, diferencias } from "@/lib/auditoria";
import {
  ESTADO_LEAD,
  FUENTE_LEAD,
  INTERACCION,
  MOTIVO_PERDIDA,
  normalizarTelefono,
  ES_CERRADO,
  type EstadoLead,
  type FuenteLead,
  type Interaccion,
  type Lead,
  type MotivoPerdida,
  type TipoInteraccion,
} from "@/lib/leads";

export const COL_LEADS = "leads";
export const COL_INVERSION = "inversionMarketing";
const CONTADOR = doc(db, "contadores", "leads");

const toDate = (v: unknown): Date | null =>
  v instanceof Timestamp ? v.toDate() : v instanceof Date ? v : typeof v === "number" ? new Date(v) : null;
const txt = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);

export function mapLead(id: string, x: Record<string, unknown>): Lead {
  const hitosRaw = (x.hitos as Record<string, unknown>) ?? {};
  const hitos: Lead["hitos"] = {};
  for (const [k, v] of Object.entries(hitosRaw)) {
    const d = toDate(v);
    if (d) hitos[k as EstadoLead] = d;
  }
  return {
    id,
    numero: String(x.numero || id),
    nombre: String(x.nombre || ""),
    telefono: txt(x.telefono),
    placa: txt(x.placa),
    marca: txt(x.marca),
    modelo: txt(x.modelo),
    servicio: txt(x.servicio),
    fuente: (x.fuente as FuenteLead) in FUENTE_LEAD ? (x.fuente as FuenteLead) : "OTRO",
    responsableUid: txt(x.responsableUid),
    responsableNombre: txt(x.responsableNombre),
    estado: (x.estado as EstadoLead) in ESTADO_LEAD ? (x.estado as EstadoLead) : "NUEVO",
    notas: txt(x.notas),
    diagnosticoFecha: toDate(x.diagnosticoFecha),
    montoCotizado: x.montoCotizado != null ? Number(x.montoCotizado) || 0 : null,
    proximoSeguimiento: toDate(x.proximoSeguimiento),
    motivoPerdida: (x.motivoPerdida as MotivoPerdida) ?? null,
    detallePerdida: txt(x.detallePerdida),
    clienteId: txt(x.clienteId),
    ordenNumero: txt(x.ordenNumero),
    hitos,
    contactos: Number(x.contactos) || 0,
    llamadas: Number(x.llamadas) || 0,
    seguimientos: Number(x.seguimientos) || 0,
    ultimoContacto: toDate(x.ultimoContacto),
    creadoPorNombre: txt(x.creadoPorNombre),
    creadoEn: toDate(x.creadoEn) ?? new Date(),
    actualizadoEn: toDate(x.actualizadoEn),
  };
}

export function mapInteraccion(id: string, x: Record<string, unknown>): Interaccion {
  return {
    id,
    tipo: (x.tipo as TipoInteraccion) || "NOTA",
    nota: txt(x.nota),
    estadoAntes: (x.estadoAntes as EstadoLead) ?? null,
    estadoDespues: (x.estadoDespues as EstadoLead) ?? null,
    porUid: txt(x.porUid),
    porNombre: txt(x.porNombre),
    fecha: toDate(x.fecha) ?? new Date(),
  };
}

export type Inversion = { id: string; mes: string; fuente: FuenteLead; monto: number };

export type LeadInput = {
  nombre: string;
  telefono?: string;
  placa?: string;
  marca?: string;
  modelo?: string;
  servicio?: string;
  fuente: FuenteLead;
  responsable?: { uid: string | null; nombre: string } | null;
  notas?: string;
  /** crear aunque exista otro lead activo con el mismo teléfono / placa */
  forzar?: boolean;
};

export type CambioEstadoInput = {
  diagnosticoFecha?: Date | null;
  montoCotizado?: number | null;
  motivoPerdida?: MotivoPerdida | null;
  detallePerdida?: string | null;
  nota?: string | null;
};

const CAMPOS_LEAD = {
  nombre: "Nombre",
  telefono: "Teléfono",
  placa: "Placa",
  marca: "Marca",
  modelo: "Modelo",
  servicio: "Servicio de interés",
  fuente: "Fuente",
  responsableNombre: "Responsable",
  notas: "Notas",
};

const placaNorm = (p?: string | null) => (p ?? "").toUpperCase().replace(/\s+/g, "").trim() || null;

async function siguienteNumero(): Promise<string> {
  const anio = new Date().getFullYear();
  const seq = await runTransaction(db, async (tx) => {
    const snap = await tx.get(CONTADOR);
    const d = snap.exists() ? snap.data() : null;
    const n = d && d.anio === anio ? (Number(d.seq) || 0) + 1 : 1;
    tx.set(CONTADOR, { anio, seq: n });
    return n;
  });
  return `LD-${anio}-${String(seq).padStart(4, "0")}`;
}

/** Lead activo que ya tiene ese teléfono o placa (para no duplicar) */
export function buscarDuplicado(leads: Lead[], telefono?: string | null, placa?: string | null, excepto?: string) {
  const t = normalizarTelefono(telefono);
  const p = placaNorm(placa);
  return (
    leads.find(
      (l) =>
        l.id !== excepto &&
        !ES_CERRADO(l.estado) &&
        ((t && t.length >= 6 && normalizarTelefono(l.telefono) === t) || (p && l.placa === p)),
    ) ?? null
  );
}

type State = {
  leads: Lead[];
  inversiones: Inversion[];
  cargando: boolean;
  error: string | null;
  _unsubs: Unsubscribe[];
  subscribe: () => void;
  unsubscribe: () => void;
  crearLead: (input: LeadInput) => Promise<Lead>;
  editarLead: (id: string, input: Partial<LeadInput> & { proximoSeguimiento?: Date | null }) => Promise<void>;
  cambiarEstado: (id: string, estado: EstadoLead, extra?: CambioEstadoInput) => Promise<void>;
  registrarContacto: (id: string, tipo: TipoInteraccion, nota?: string, proximoSeguimiento?: Date | null) => Promise<void>;
  marcarIngresado: (id: string, orden: { numero: string; placa: string; clienteId?: string | null }) => Promise<void>;
  guardarInversion: (mes: string, fuente: FuenteLead, monto: number) => Promise<void>;
};

export const useLeadsStore = create<State>((set, get) => ({
  leads: [],
  inversiones: [],
  cargando: true,
  error: null,
  _unsubs: [],

  subscribe: () => {
    if (get()._unsubs.length) return;
    const fallo = (err: { message: string }) => set({ error: err.message, cargando: false });
    set({
      cargando: true,
      error: null,
      _unsubs: [
        onSnapshot(
          query(collection(db, COL_LEADS), orderBy("creadoEn", "desc")),
          (snap) => set({ leads: snap.docs.map((d) => mapLead(d.id, d.data())), cargando: false }),
          fallo,
        ),
        onSnapshot(
          collection(db, COL_INVERSION),
          (snap) =>
            set({
              inversiones: snap.docs.map((d) => {
                const x = d.data();
                return { id: d.id, mes: String(x.mes || ""), fuente: (x.fuente as FuenteLead) || "OTRO", monto: Number(x.monto) || 0 };
              }),
            }),
          (err) => console.warn("inversión:", err.message),
        ),
      ],
    });
  },

  unsubscribe: () => {
    get()._unsubs.forEach((u) => u());
    set({ _unsubs: [], leads: [], inversiones: [], cargando: true });
  },

  crearLead: async (input) => {
    const nombre = input.nombre?.trim();
    if (!nombre) throw new Error("Escribe el nombre del cliente");
    const telefono = input.telefono?.trim() || null;
    const placa = placaNorm(input.placa);
    if (!telefono && !placa) throw new Error("Indica al menos el teléfono o la placa");
    if (!input.forzar) {
      const dup = buscarDuplicado(get().leads, telefono, placa);
      if (dup) throw new Error(`DUPLICADO:${dup.id}:Ya hay un lead activo con ese ${dup.placa === placa && placa ? "vehículo" : "teléfono"}: ${dup.numero} (${dup.nombre}, ${ESTADO_LEAD[dup.estado].label.toLowerCase()})`);
    }
    const actor = actorActual();
    const numero = await siguienteNumero();
    const ref = doc(collection(db, COL_LEADS));
    const ahora = Timestamp.now();
    const datos = {
      numero,
      nombre,
      telefono,
      placa,
      marca: input.marca?.trim() || null,
      modelo: input.modelo?.trim() || null,
      servicio: input.servicio?.trim() || null,
      fuente: input.fuente,
      responsableUid: input.responsable?.uid ?? null,
      responsableNombre: input.responsable?.nombre?.trim() || null,
      notas: input.notas?.trim() || null,
    };
    const batch = writeBatch(db);
    batch.set(ref, {
      ...datos,
      estado: "NUEVO",
      hitos: { NUEVO: ahora },
      diagnosticoFecha: null,
      montoCotizado: null,
      proximoSeguimiento: null,
      motivoPerdida: null,
      detallePerdida: null,
      clienteId: null,
      ordenNumero: null,
      contactos: 0,
      llamadas: 0,
      seguimientos: 0,
      ultimoContacto: null,
      creadoPorUid: actor.uid,
      creadoPorNombre: actor.nombre,
      creadoEn: serverTimestamp(),
      actualizadoEn: serverTimestamp(),
    });
    batch.set(doc(collection(db, COL_LEADS, ref.id, "interacciones")), {
      tipo: "ESTADO",
      nota: `Lead registrado (${FUENTE_LEAD[input.fuente].label})`,
      estadoAntes: null,
      estadoDespues: "NUEVO",
      porUid: actor.uid,
      porNombre: actor.nombre,
      fecha: serverTimestamp(),
    });
    await batch.commit();
    auditar({
      entidad: "LEAD",
      accion: "CREAR",
      entidadId: ref.id,
      placa,
      titulo: `Lead ${numero} registrado: ${nombre}`,
      cambios: diferencias({}, { ...datos, fuente: FUENTE_LEAD[input.fuente].label }, CAMPOS_LEAD),
    });
    registrarActividad({ tipo: "CLIENTE", mensaje: `Nuevo lead ${numero}: ${nombre} (${FUENTE_LEAD[input.fuente].label})`, placa, color: "#38bdf8" });
    return mapLead(ref.id, { ...datos, estado: "NUEVO", creadoEn: new Date(), hitos: { NUEVO: new Date() } });
  },

  editarLead: async (id, input) => {
    const l = get().leads.find((x) => x.id === id);
    if (!l) throw new Error("Lead no encontrado");
    const patch: Record<string, unknown> = {};
    if (input.nombre !== undefined) {
      if (!input.nombre.trim()) throw new Error("El nombre no puede quedar vacío");
      patch.nombre = input.nombre.trim();
    }
    if (input.telefono !== undefined) patch.telefono = input.telefono.trim() || null;
    if (input.placa !== undefined) patch.placa = placaNorm(input.placa);
    if (input.marca !== undefined) patch.marca = input.marca.trim() || null;
    if (input.modelo !== undefined) patch.modelo = input.modelo.trim() || null;
    if (input.servicio !== undefined) patch.servicio = input.servicio.trim() || null;
    if (input.fuente !== undefined) patch.fuente = input.fuente;
    if (input.notas !== undefined) patch.notas = input.notas.trim() || null;
    if (input.responsable !== undefined) {
      patch.responsableUid = input.responsable?.uid ?? null;
      patch.responsableNombre = input.responsable?.nombre?.trim() || null;
    }
    if (input.proximoSeguimiento !== undefined) {
      patch.proximoSeguimiento = input.proximoSeguimiento ? Timestamp.fromDate(input.proximoSeguimiento) : null;
    }
    if ((patch.telefono !== undefined || patch.placa !== undefined) && !(patch.telefono ?? l.telefono) && !(patch.placa ?? l.placa)) {
      throw new Error("El lead debe tener teléfono o placa");
    }
    if (!Object.keys(patch).length) return;
    await updateDoc(doc(db, COL_LEADS, id), { ...patch, actualizadoEn: serverTimestamp() });
    const leg = (x: Record<string, unknown>) => ({ ...x, ...(x.fuente ? { fuente: FUENTE_LEAD[x.fuente as FuenteLead]?.label } : {}) });
    auditar({
      entidad: "LEAD",
      accion: "EDITAR",
      entidadId: id,
      placa: (patch.placa as string) ?? l.placa,
      titulo: `Lead ${l.numero} editado: ${l.nombre}`,
      cambios: [
        ...diferencias(leg(l as unknown as Record<string, unknown>), leg(patch), CAMPOS_LEAD),
        ...("proximoSeguimiento" in patch
          ? [cambio("Próximo seguimiento", l.proximoSeguimiento?.toLocaleString("es-PE") ?? null, input.proximoSeguimiento?.toLocaleString("es-PE") ?? null)]
          : []),
      ].filter((c) => c.antes !== c.despues),
    });
  },

  cambiarEstado: async (id, estado, extra = {}) => {
    const l = get().leads.find((x) => x.id === id);
    if (!l) throw new Error("Lead no encontrado");
    if (l.estado === estado) return;
    if (estado === "VEHICULO_INGRESADO") throw new Error("Usa “Registrar ingreso del vehículo” para pasar el lead a ingresado");
    if (l.estado === "VEHICULO_INGRESADO") throw new Error("El vehículo ya ingresó: el lead está cerrado");
    const patch: Record<string, unknown> = { estado, actualizadoEn: serverTimestamp() };
    const cambios = [cambio("Estado", ESTADO_LEAD[l.estado].label, ESTADO_LEAD[estado].label)];
    if (estado === "DIAGNOSTICO_AGENDADO") {
      if (!extra.diagnosticoFecha) throw new Error("Indica la fecha y hora del diagnóstico");
      patch.diagnosticoFecha = Timestamp.fromDate(extra.diagnosticoFecha);
      cambios.push(cambio("Diagnóstico", l.diagnosticoFecha?.toLocaleString("es-PE") ?? null, extra.diagnosticoFecha.toLocaleString("es-PE")));
    }
    if (estado === "COTIZACION_ENVIADA") {
      const m = Number(extra.montoCotizado);
      if (!(m > 0)) throw new Error("Indica el monto cotizado");
      patch.montoCotizado = Math.round(m * 100) / 100;
      cambios.push(cambio("Monto cotizado (S/)", l.montoCotizado, patch.montoCotizado));
    }
    if (estado === "PERDIDO") {
      if (!extra.motivoPerdida) throw new Error("El motivo de pérdida es obligatorio");
      const det = extra.detallePerdida?.trim() || null;
      if (extra.motivoPerdida === "OTRO" && !det) throw new Error("Describe el motivo");
      patch.motivoPerdida = extra.motivoPerdida;
      patch.detallePerdida = det;
      patch.proximoSeguimiento = null;
      cambios.push(cambio("Motivo de pérdida", null, [MOTIVO_PERDIDA[extra.motivoPerdida], det].filter(Boolean).join(" · ")));
    } else if (l.estado === "PERDIDO") {
      patch.motivoPerdida = null;
      patch.detallePerdida = null;
    }
    if (!l.hitos[estado]) patch[`hitos.${estado}`] = Timestamp.now();
    const actor = actorActual();
    const batch = writeBatch(db);
    batch.update(doc(db, COL_LEADS, id), patch);
    batch.set(doc(collection(db, COL_LEADS, id, "interacciones")), {
      tipo: "ESTADO",
      nota: extra.nota?.trim() || null,
      estadoAntes: l.estado,
      estadoDespues: estado,
      porUid: actor.uid,
      porNombre: actor.nombre,
      fecha: serverTimestamp(),
    });
    await batch.commit();
    auditar({
      entidad: "LEAD",
      accion: estado === "PERDIDO" ? "ANULAR" : "ESTADO",
      entidadId: id,
      placa: l.placa,
      titulo: `Lead ${l.numero} (${l.nombre}): ${ESTADO_LEAD[estado].label.toLowerCase()}`,
      cambios,
    });
    if (estado === "GANADO" || estado === "PERDIDO") {
      registrarActividad({
        tipo: "CLIENTE",
        mensaje:
          estado === "GANADO"
            ? `Venta cerrada: ${l.nombre}${l.montoCotizado ? ` (S/ ${l.montoCotizado.toFixed(2)})` : ""}`
            : `Lead perdido: ${l.nombre} · ${MOTIVO_PERDIDA[extra.motivoPerdida!]}`,
        placa: l.placa,
        color: ESTADO_LEAD[estado].hex,
      });
    }
  },

  registrarContacto: async (id, tipo, nota, proximoSeguimiento) => {
    const l = get().leads.find((x) => x.id === id);
    if (!l) throw new Error("Lead no encontrado");
    if (tipo === "ESTADO") throw new Error("Tipo de contacto no válido");
    if (tipo === "NOTA" && !nota?.trim()) throw new Error("Escribe la nota");
    const actor = actorActual();
    const esContacto = tipo !== "NOTA";
    const patch: Record<string, unknown> = { actualizadoEn: serverTimestamp() };
    if (esContacto) {
      patch.contactos = increment(1);
      patch.ultimoContacto = serverTimestamp();
      if (tipo === "LLAMADA") patch.llamadas = increment(1);
      if (tipo === "SEGUIMIENTO" || ["COTIZACION_ENVIADA", "SEGUIMIENTO"].includes(l.estado)) patch.seguimientos = increment(1);
    }
    if (proximoSeguimiento !== undefined) {
      patch.proximoSeguimiento = proximoSeguimiento ? Timestamp.fromDate(proximoSeguimiento) : null;
    } else if (esContacto && l.proximoSeguimiento && l.proximoSeguimiento.getTime() < Date.now()) {
      patch.proximoSeguimiento = null;
    }
    // El primer contacto mueve al lead de "Nuevo" a "Contactado"
    const avanza = esContacto && l.estado === "NUEVO";
    if (avanza) {
      patch.estado = "CONTACTADO";
      if (!l.hitos.CONTACTADO) patch["hitos.CONTACTADO"] = Timestamp.now();
    }
    const batch = writeBatch(db);
    batch.update(doc(db, COL_LEADS, id), patch);
    batch.set(doc(collection(db, COL_LEADS, id, "interacciones")), {
      tipo,
      nota: nota?.trim() || null,
      estadoAntes: avanza ? "NUEVO" : null,
      estadoDespues: avanza ? "CONTACTADO" : null,
      porUid: actor.uid,
      porNombre: actor.nombre,
      fecha: serverTimestamp(),
    });
    await batch.commit();
    if (avanza) {
      auditar({
        entidad: "LEAD",
        accion: "ESTADO",
        entidadId: id,
        placa: l.placa,
        titulo: `Lead ${l.numero} (${l.nombre}): contactado`,
        cambios: [cambio("Estado", "Nuevo", "Contactado"), cambio("Contacto", null, INTERACCION[tipo].label)],
      });
    }
  },

  marcarIngresado: async (id, orden) => {
    // Quien registra el ingreso puede ser del taller y no tener los leads cargados.
    let l = get().leads.find((x) => x.id === id);
    if (!l) {
      const snap = await getDoc(doc(db, COL_LEADS, id));
      if (!snap.exists()) throw new Error("Lead no encontrado");
      l = mapLead(snap.id, snap.data());
    }
    const actor = actorActual();
    const ahora = Timestamp.now();
    const patch: Record<string, unknown> = {
      estado: "VEHICULO_INGRESADO",
      ordenNumero: orden.numero,
      placa: orden.placa,
      clienteId: orden.clienteId ?? l.clienteId ?? null,
      proximoSeguimiento: null,
      motivoPerdida: null,
      detallePerdida: null,
      actualizadoEn: serverTimestamp(),
      "hitos.VEHICULO_INGRESADO": ahora,
    };
    if (!l.hitos.GANADO) patch["hitos.GANADO"] = ahora;
    const batch = writeBatch(db);
    batch.update(doc(db, COL_LEADS, id), patch);
    batch.set(doc(collection(db, COL_LEADS, id, "interacciones")), {
      tipo: "ESTADO",
      nota: `Ingresó con la orden ${orden.numero}`,
      estadoAntes: l.estado,
      estadoDespues: "VEHICULO_INGRESADO",
      porUid: actor.uid,
      porNombre: actor.nombre,
      fecha: serverTimestamp(),
    });
    await batch.commit();
    auditar({
      entidad: "LEAD",
      accion: "ESTADO",
      entidadId: id,
      ordenNumero: orden.numero,
      placa: orden.placa,
      titulo: `Lead ${l.numero} (${l.nombre}): vehículo ingresado`,
      cambios: [cambio("Estado", ESTADO_LEAD[l.estado].label, "Vehículo ingresado"), cambio("Orden", null, orden.numero)],
    });
  },

  guardarInversion: async (mes, fuente, monto) => {
    if (!/^\d{4}-\d{2}$/.test(mes)) throw new Error("Mes no válido");
    const m = Math.round(Number(monto) * 100) / 100;
    if (!(m >= 0)) throw new Error("Monto no válido");
    const id = `${mes}_${fuente}`;
    const previo = get().inversiones.find((i) => i.id === id);
    const actor = actorActual();
    await setDoc(doc(db, COL_INVERSION, id), {
      mes,
      fuente,
      monto: m,
      porUid: actor.uid,
      porNombre: actor.nombre,
      actualizadoEn: serverTimestamp(),
    });
    auditar({
      entidad: "LEAD",
      accion: previo ? "EDITAR" : "CREAR",
      entidadId: id,
      titulo: `Inversión en ${FUENTE_LEAD[fuente].label} · ${mes}`,
      cambios: [cambio("Monto (S/)", previo?.monto ?? null, m)].filter((c) => c.antes !== c.despues),
    });
  },
}));
