// src/stores/useCatalogoStore.ts
import { create } from "zustand";
import {
  collection,
  doc,
  addDoc,
  updateDoc,
  deleteDoc,
  getDoc,
  query,
  where,
  orderBy,
  onSnapshot,
  serverTimestamp,
  Timestamp,
  Unsubscribe,
} from "firebase/firestore";
import { db } from "@/firebase/config";
import type { Area } from "@/lib/flujo";
import { AREAS, AREA_LABEL } from "@/lib/flujo";
import { auditar, diferencias } from "@/lib/auditoria";
import { useAlmacenStore } from "@/stores/useAlmacenStore";

const CAMPOS_SERVICIO = {
  nombre: "Nombre",
  descripcion: "Descripción",
  precioBase: "Precio base (S/)",
  area: "Etapa",
  activo: "Activo",
  receta: "Receta",
};

/** Versión legible del servicio para comparar en la auditoría */
function legibleServicio(x: Record<string, unknown> | undefined) {
  if (!x) return {};
  const mats = useAlmacenStore.getState().materiales;
  const out: Record<string, unknown> = { ...x };
  if ("area" in x) out.area = x.area ? (AREA_LABEL[x.area as Area] ?? x.area) : null;
  if ("receta" in x)
    out.receta = (Array.isArray(x.receta) ? (x.receta as RecetaItem[]) : []).map((r) => {
      const m = mats.find((mm) => mm.id === r.materialId);
      return `${r.cantidad} ${m?.unidad ?? ""} ${m?.nombre ?? r.materialId}`.replace(/\s+/g, " ").trim();
    });
  return out;
}

// ======================
// TYPES
// ======================
export type RecetaItem = {
  materialId: string;
  /** cantidad que consume UNA unidad del servicio */
  cantidad: number;
};

export type ServicioCatalogo = {
  id: string;
  nombre: string;
  descripcion?: string | null;
  precioBase: number;
  activo: boolean;
  /** área del taller que ejecuta el servicio */
  area: Area | null;
  /** materiales que consume (se descuentan al iniciar el área) */
  receta: RecetaItem[];
  creadoEn?: Date | null;
  actualizadoEn?: Date | null;
};

export type ServicioCatalogoInput = {
  nombre: string;
  descripcion?: string;
  precioBase: number;
  area?: Area | null;
};

export type ServicioCatalogoUpdate = {
  nombre?: string;
  descripcion?: string;
  precioBase?: number;
  activo?: boolean;
  area?: Area | null;
  receta?: RecetaItem[];
};

type CatalogoState = {
  servicios: ServicioCatalogo[];
  loading: boolean;
  error: string | null;
  _unsubscribe: Unsubscribe | null;

  /** solo activos por defecto (como listarCatalogo(false)) */
  subscribe: (incluirInactivos?: boolean) => void;
  unsubscribe: () => void;

  create: (data: ServicioCatalogoInput) => Promise<ServicioCatalogo>;
  update: (
    id: string,
    data: ServicioCatalogoUpdate,
  ) => Promise<ServicioCatalogo>;
  /** soft delete: activo = false (igual que Nest por defecto) */
  remove: (id: string) => Promise<ServicioCatalogo>;
  /** borra el doc solo si no está referenciado en ítems de órdenes */
  destroy: (id: string) => Promise<void>;

  findById: (id: string) => Promise<ServicioCatalogo | null>;
};

// ======================
// HELPERS
// ======================
const COL = "catalogo";

function toDate(value: unknown): Date | null {
  if (!value) return null;
  if (value instanceof Timestamp) return value.toDate();
  if (value instanceof Date) return value;
  return new Date(value as string);
}

function normalizarReceta(raw: unknown): RecetaItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((r) => ({
      materialId: String((r as RecetaItem)?.materialId || ""),
      cantidad: Number((r as RecetaItem)?.cantidad) || 0,
    }))
    .filter((r) => r.materialId && r.cantidad > 0);
}

export function mapServicio(
  id: string,
  data: Record<string, unknown>,
): ServicioCatalogo {
  const area = data.area as Area | null | undefined;
  return {
    id,
    nombre: (data.nombre as string) || "",
    descripcion: (data.descripcion as string) || null,
    precioBase: Number(data.precioBase) || 0,
    activo: data.activo !== false,
    area: area && AREAS.includes(area) ? area : null,
    receta: normalizarReceta(data.receta),
    creadoEn: toDate(data.creadoEn),
    actualizadoEn: toDate(data.actualizadoEn),
  };
}

/** Comprueba si algún ítem de alguna OT usa este servicio del catálogo */
async function countUsosEnOrdenes(servicioCatalogoId: string) {
  // Con subcolecciones no hay query global barata; opción práctica:
  // guardar en el doc del catálogo un contador `usos` al agregar ítems,
  // o escanear órdenes (ok con pocos datos).
  // Aquí usamos un campo opcional `usos` en el catálogo.
  const snap = await getDoc(doc(db, COL, servicioCatalogoId));
  if (!snap.exists()) return 0;
  return Number(snap.data().usos) || 0;
}

// ======================
// STORE
// ======================
export const useCatalogoStore = create<CatalogoState>((set, get) => ({
  servicios: [],
  loading: true,
  error: null,
  _unsubscribe: null,

  subscribe: (incluirInactivos = false) => {
    get().unsubscribe();
    set({ loading: true, error: null });

    const q = incluirInactivos
      ? query(collection(db, COL), orderBy("nombre", "asc"))
      : query(
          collection(db, COL),
          where("activo", "==", true),
          orderBy("nombre", "asc"),
        );

    const unsub = onSnapshot(
      q,
      (snapshot) => {
        const servicios = snapshot.docs.map((d) =>
          mapServicio(d.id, d.data() as Record<string, unknown>),
        );
        set({ servicios, loading: false, error: null });
      },
      (err) => {
        console.error("Error catalogo onSnapshot:", err);
        set({
          loading: false,
          error: err.message || "Error al cargar catálogo",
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

  findById: async (id) => {
    const snap = await getDoc(doc(db, COL, id));
    if (!snap.exists()) return null;
    return mapServicio(snap.id, snap.data() as Record<string, unknown>);
  },

  create: async (data) => {
    if (!data.nombre?.trim()) {
      throw new Error("El nombre es obligatorio");
    }
    if (data.precioBase == null || data.precioBase < 0) {
      throw new Error("El precio base debe ser 0 o mayor");
    }

    const payload = {
      nombre: data.nombre.trim(),
      descripcion: data.descripcion?.trim() || null,
      precioBase: data.precioBase,
      area: data.area ?? null,
      receta: [],
      activo: true,
      usos: 0,
      creadoEn: serverTimestamp(),
      actualizadoEn: serverTimestamp(),
    };

    const ref = await addDoc(collection(db, COL), payload);
    auditar({
      entidad: "CATALOGO",
      accion: "CREAR",
      entidadId: ref.id,
      titulo: `Servicio creado: ${payload.nombre}`,
      cambios: diferencias({}, legibleServicio(payload), CAMPOS_SERVICIO),
    });
    const snap = await getDoc(ref);
    return mapServicio(ref.id, snap.data() as Record<string, unknown>);
  },

  update: async (id, data) => {
    const ref = doc(db, COL, id);
    const actual = await getDoc(ref);

    if (!actual.exists()) {
      throw new Error(`Servicio de catálogo ${id} no encontrado`);
    }

    if (data.nombre !== undefined && !data.nombre.trim()) {
      throw new Error("El nombre no puede estar vacío");
    }
    if (data.precioBase !== undefined && data.precioBase < 0) {
      throw new Error("El precio base debe ser 0 o mayor");
    }

    const payload: Record<string, unknown> = {
      actualizadoEn: serverTimestamp(),
    };

    if (data.nombre !== undefined) payload.nombre = data.nombre.trim();
    if (data.descripcion !== undefined) {
      payload.descripcion = data.descripcion.trim() || null;
    }
    if (data.precioBase !== undefined) payload.precioBase = data.precioBase;
    if (data.activo !== undefined) payload.activo = data.activo;
    if (data.area !== undefined) payload.area = data.area;
    if (data.receta !== undefined) payload.receta = normalizarReceta(data.receta);

    await updateDoc(ref, payload);
    const previo = actual.data();
    auditar({
      entidad: "CATALOGO",
      accion: payload.activo === false && previo.activo !== false ? "ANULAR" : "EDITAR",
      entidadId: id,
      titulo: `Servicio ${payload.activo === false && previo.activo !== false ? "desactivado" : "editado"}: ${(payload.nombre as string) ?? previo.nombre}`,
      cambios: diferencias(legibleServicio(previo), legibleServicio(payload), CAMPOS_SERVICIO),
    });
    const updated = await getDoc(ref);
    return mapServicio(id, updated.data() as Record<string, unknown>);
  },

  remove: async (id) => {
    // soft delete (mismo comportamiento por defecto que Nest)
    return get().update(id, { activo: false });
  },

  destroy: async (id) => {
    const ref = doc(db, COL, id);
    const actual = await getDoc(ref);

    if (!actual.exists()) {
      throw new Error(`Servicio de catálogo ${id} no encontrado`);
    }

    const usos = await countUsosEnOrdenes(id);
    if (usos > 0) {
      // si ya se usó, solo desactivar
      await updateDoc(ref, {
        activo: false,
        actualizadoEn: serverTimestamp(),
      });
      return;
    }

    await deleteDoc(ref);
    auditar({
      entidad: "CATALOGO",
      accion: "ELIMINAR",
      entidadId: id,
      titulo: `Servicio eliminado: ${actual.data().nombre ?? id}`,
    });
  },
}));
