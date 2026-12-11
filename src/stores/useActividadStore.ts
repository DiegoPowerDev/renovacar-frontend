// src/stores/useActividadStore.ts
import { create } from "zustand";
import type { Actividad } from "@/lib/actividad";

type ActividadState = {
  actividad: Actividad[];
};

/** Se llena desde useBootstrapStore (tiempo real) */
export const useActividadStore = create<ActividadState>(() => ({
  actividad: [],
}));
