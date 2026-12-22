// src/stores/usePersonalStore.ts
// Personal del taller, entregas de material a técnicos y cuotas fijadas por el dueño.
import { create } from "zustand";
import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  where,
  type Unsubscribe,
} from "firebase/firestore";
import { db } from "@/firebase/config";
import { normalizarRoles, type AppRole } from "@/lib/roles";
import { actorActual, registrarActividad } from "@/lib/actividad";
import { auditar, cambio } from "@/lib/auditoria";
import { COL_ENTREGAS, salidaManual, type LineaSalida } from "@/stores/useAlmacenStore";

// ======================
// TYPES
// ======================
export type Persona = {
  uid: string;
  nombre: string;
  email: string;
  roles: AppRole[];
  activo: boolean;
};

export type EntregaMaterial = {
  id: string;
  materialId: string;
  materialNombre: string;
  unidad: string;
  cantidad: number;
  costoUnitario: number;
  tecnicoUid: string;
  tecnicoNombre: string;
  porUid: string | null;
  porNombre: string;
  ordenNumero: string | null;
  placa: string | null;
  nota: string | null;
  fecha: Date;
};

export type PeriodoCuota = "DIA" | "SEMANA" | "MES";

export const PERIODO_LABEL: Record<PeriodoCuota, string> = {
  DIA: "por día",
  SEMANA: "por semana",
  MES: "por mes",
};

export type CuotaItem = {
  materialId: string;
  materialNombre: string;
  unidad: string;
  cantidad: number;
};

export type CuotaPersonal = {
  uid: string;
  nombre: string;
  periodo: PeriodoCuota;
  items: CuotaItem[];
  actualizadoPorNombre: string | null;
  actualizadoEn: Date | null;
};

/** Roles que reciben material del almacén */
export const ROLES_RECEPTORES: AppRole[] = ["tecnico", "mecanica", "planchado", "pintura", "taller"];

export const COL_CUOTAS = "cuotasPersonal";

// ======================
// HELPERS
// ======================
function toDate(v: unknown): Date | null {
  if (!v) return null;
  if (v instanceof Timestamp) return v.toDate();
  if (v instanceof Date) return v;
  return new Date(v as string);
}

export function mapEntrega(id: string, d: Record<string, unknown>): EntregaMaterial {
  return {
    id,
    materialId: (d.materialId as string) || "",
    materialNombre: (d.materialNombre as string) || "",
    unidad: (d.unidad as string) || "",
    cantidad: Number(d.cantidad) || 0,
    costoUnitario: Number(d.costoUnitario) || 0,
    tecnicoUid: (d.tecnicoUid as string) || "",
    tecnicoNombre: (d.tecnicoNombre as string) || "",
    porUid: (d.porUid as string) || null,
    porNombre: (d.porNombre as string) || "—",
    ordenNumero: (d.ordenNumero as string) || null,
    placa: (d.placa as string) || null,
    nota: (d.nota as string) || null,
    // serverTimestamp() es null en el snapshot local
    fecha: toDate(d.fecha) ?? new Date(),
  };
}

function mapCuota(uid: string, d: Record<string, unknown>): CuotaPersonal {
  const periodo = d.periodo as PeriodoCuota;
  return {
    uid,
    nombre: (d.nombre as string) || "",
    periodo: periodo === "DIA" || periodo === "MES" ? periodo : "SEMANA",
    items: Array.isArray(d.items)
      ? (d.items as Record<string, unknown>[]).map((i) => ({
          materialId: (i.materialId as string) || "",
          materialNombre: (i.materialNombre as string) || "",
          unidad: (i.unidad as string) || "",
          cantidad: Number(i.cantidad) || 0,
        }))
      : [],
    actualizadoPorNombre: (d.actualizadoPorNombre as string) || null,
    actualizadoEn: toDate(d.actualizadoEn),
  };
}

/** Inicio del periodo actual (semana desde el lunes) */
export function inicioPeriodo(periodo: PeriodoCuota, ahora: number): Date {
  const d = new Date(ahora);
  d.setHours(0, 0, 0, 0);
  if (periodo === "SEMANA") {
    const dow = (d.getDay() + 6) % 7; // lunes = 0
    d.setDate(d.getDate() - dow);
  } else if (periodo === "MES") {
    d.setDate(1);
  }
  return d;
}

export type UsoCuota = CuotaItem & { usado: number; restante: number; pct: number };

/** Lo que el técnico ya recibió en el periodo vs su cuota */
export function usoDeCuota(
  cuota: CuotaPersonal | undefined,
  entregas: EntregaMaterial[],
  ahora: number,
): UsoCuota[] {
  if (!cuota) return [];
  const desde = inicioPeriodo(cuota.periodo, ahora).getTime();
  return cuota.items.map((it) => {
    const usado = entregas
      .filter((e) => e.tecnicoUid === cuota.uid && e.materialId === it.materialId && e.fecha.getTime() >= desde)
      .reduce((a, e) => a + e.cantidad, 0);
    const restante = Math.round((it.cantidad - usado) * 1000) / 1000;
    return { ...it, usado, restante, pct: it.cantidad > 0 ? (usado / it.cantidad) * 100 : 0 };
  });
}

// ======================
// STORE
// ======================
type PersonalState = {
  personal: Persona[];
  entregas: EntregaMaterial[];
  cuotas: Record<string, CuotaPersonal>;
  loading: boolean;
  error: string | null;
  _unsubs: Unsubscribe[];
  /** "gestion" o el uid del técnico: evita re-suscribirse si ya está activo */
  _modo: string | null;

  /** gestión (dueño/administrador): todo el personal, entregas y cuotas */
  subscribeGestion: () => void;
  /** técnico: solo sus entregas y su cuota */
  subscribePropio: (uid: string) => void;
  unsubscribe: () => void;

  entregar: (input: {
    tecnico: { uid: string; nombre: string };
    items: LineaSalida[];
    ordenNumero?: string | null;
    placa?: string | null;
    nota?: string | null;
  }) => Promise<void>;
  guardarCuota: (input: {
    uid: string;
    nombre: string;
    periodo: PeriodoCuota;
    items: CuotaItem[];
  }) => Promise<void>;
};

export const usePersonalStore = create<PersonalState>((set, get) => ({
  personal: [],
  entregas: [],
  cuotas: {},
  loading: true,
  error: null,
  _unsubs: [],
  _modo: null,

  subscribeGestion: () => {
    if (get()._modo === "gestion") return;
    get().unsubscribe();
    set({ loading: true, error: null });
    const onErr = (err: Error) => {
      console.error("personal onSnapshot:", err);
      set({ loading: false, error: err.message });
    };

    const u1 = onSnapshot(
      collection(db, "usuarios"),
      (snap) =>
        set({
          personal: snap.docs
            .map((d) => {
              const x = d.data() as Record<string, unknown>;
              return {
                uid: d.id,
                nombre: (x.nombre as string) || (x.email as string) || "Sin nombre",
                email: (x.email as string) || "",
                roles: normalizarRoles(x.roles),
                activo: x.activo !== false,
              };
            })
            .sort((a, b) => a.nombre.localeCompare(b.nombre)),
          loading: false,
        }),
      onErr,
    );
    const u2 = onSnapshot(
      query(collection(db, COL_ENTREGAS), orderBy("fecha", "desc"), limit(500)),
      (snap) => set({ entregas: snap.docs.map((d) => mapEntrega(d.id, d.data() as Record<string, unknown>)) }),
      onErr,
    );
    const u3 = onSnapshot(
      collection(db, COL_CUOTAS),
      (snap) =>
        set({
          cuotas: Object.fromEntries(
            snap.docs.map((d) => [d.id, mapCuota(d.id, d.data() as Record<string, unknown>)]),
          ),
        }),
      onErr,
    );
    set({ _unsubs: [u1, u2, u3], _modo: "gestion" });
  },

  subscribePropio: (uid) => {
    if (get()._modo === uid) return;
    get().unsubscribe();
    set({ loading: true, error: null });
    const onErr = (err: Error) => {
      console.error("personal (propio) onSnapshot:", err);
      set({ loading: false, error: err.message });
    };
    // sin orderBy para no requerir índice compuesto: se ordena en el cliente
    const u1 = onSnapshot(
      query(collection(db, COL_ENTREGAS), where("tecnicoUid", "==", uid)),
      (snap) =>
        set({
          entregas: snap.docs
            .map((d) => mapEntrega(d.id, d.data() as Record<string, unknown>))
            .sort((a, b) => b.fecha.getTime() - a.fecha.getTime()),
          loading: false,
        }),
      onErr,
    );
    const u2 = onSnapshot(
      doc(db, COL_CUOTAS, uid),
      (snap) =>
        set({
          cuotas: snap.exists() ? { [uid]: mapCuota(uid, snap.data() as Record<string, unknown>) } : {},
        }),
      onErr,
    );
    set({ _unsubs: [u1, u2], _modo: uid });
  },

  unsubscribe: () => {
    get()._unsubs.forEach((u) => u());
    set({ _unsubs: [], _modo: null, personal: [], entregas: [], cuotas: {} });
  },

  entregar: async ({ tecnico, items, ordenNumero, placa, nota }) => {
    if (!tecnico?.uid) throw new Error("Elige a quién se entrega el material");
    const validos = items.filter((i) => i.materialId && Number(i.cantidad) > 0);
    if (!validos.length) throw new Error("Agrega al menos un material con cantidad");
    await salidaManual({ items: validos, tecnico, ordenNumero, placa, nota });
  },

  guardarCuota: async ({ uid, nombre, periodo, items }) => {
    const limpios = items
      .filter((i) => i.materialId && Number(i.cantidad) > 0)
      .map((i) => ({ ...i, cantidad: Number(i.cantidad) }));
    const actor = actorActual();
    const previa = get().cuotas[uid];
    await setDoc(doc(db, COL_CUOTAS, uid), {
      uid,
      nombre,
      periodo,
      items: limpios,
      actualizadoPorUid: actor.uid,
      actualizadoPorNombre: actor.nombre,
      actualizadoEn: serverTimestamp(),
    });
    const linea = (i: CuotaItem) => `${i.cantidad} ${i.unidad}`;
    const nombres = new Map<string, string>();
    [...(previa?.items ?? []), ...limpios].forEach((i) => nombres.set(i.materialId, i.materialNombre));
    const cambios = [...nombres].flatMap(([id, n]) => {
      const a = previa?.items.find((i) => i.materialId === id);
      const d = limpios.find((i) => i.materialId === id);
      const va = a ? linea(a) : null;
      const vd = d ? linea(d) : null;
      return va === vd ? [] : [cambio(n, va, vd, id)];
    });
    if (previa && previa.periodo !== periodo) cambios.unshift(cambio("Periodo", PERIODO_LABEL[previa.periodo], PERIODO_LABEL[periodo]));
    auditar({
      entidad: "CUOTA",
      accion: previa ? "EDITAR" : "CREAR",
      entidadId: uid,
      titulo: `Cuota de material de ${nombre} (${PERIODO_LABEL[periodo]})`,
      cambios,
    });
    registrarActividad({
      tipo: "ALMACEN",
      mensaje: `Cuota de material de ${nombre} actualizada (${limpios.length} material(es) ${PERIODO_LABEL[periodo]})`,
      color: "#f59e0b",
    });
  },
}));
