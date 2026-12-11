// src/lib/actividad.ts
// Bitácora global de eventos (aprobaciones, pagos, almacén) para el feed en vivo.
import {
  addDoc,
  collection,
  serverTimestamp,
  Timestamp,
} from "firebase/firestore";
import { db } from "@/firebase/config";
import { useAuthStore } from "@/stores/useAuthStore";

export type TipoActividad = "ORDEN" | "FLUJO" | "PAGO" | "ALMACEN";

export type Actividad = {
  id: string;
  tipo: TipoActividad;
  mensaje: string;
  ordenNumero?: string | null;
  placa?: string | null;
  paso?: string | null;
  /** hex opcional para pintar el evento */
  color?: string | null;
  porNombre?: string | null;
  fecha: Date | null;
};

export const COL_ACTIVIDAD = "actividad";

/** Usuario actual (para auditoría) */
export function actorActual() {
  const p = useAuthStore.getState().profile;
  return {
    uid: p?.uid ?? null,
    nombre: p?.nombre || p?.email || "Sistema",
  };
}

/** No bloqueante: si falla, solo se registra en consola. */
export async function registrarActividad(
  a: Omit<Actividad, "id" | "fecha" | "porNombre"> & { porNombre?: string },
) {
  try {
    await addDoc(collection(db, COL_ACTIVIDAD), {
      ...a,
      ordenNumero: a.ordenNumero ?? null,
      placa: a.placa ?? null,
      paso: a.paso ?? null,
      color: a.color ?? null,
      porNombre: a.porNombre ?? actorActual().nombre,
      fecha: serverTimestamp(),
    });
  } catch (err) {
    console.warn("No se pudo registrar actividad:", err);
  }
}

export function mapActividad(
  id: string,
  data: Record<string, unknown>,
): Actividad {
  const f = data.fecha;
  return {
    id,
    tipo: (data.tipo as TipoActividad) || "ORDEN",
    mensaje: (data.mensaje as string) || "",
    ordenNumero: (data.ordenNumero as string) || null,
    placa: (data.placa as string) || null,
    paso: (data.paso as string) || null,
    color: (data.color as string) || null,
    porNombre: (data.porNombre as string) || null,
    // serverTimestamp llega null en el snapshot local: usar "ahora"
    fecha: f instanceof Timestamp ? f.toDate() : new Date(),
  };
}
