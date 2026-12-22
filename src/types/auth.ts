export type { AppRole } from "@/lib/roles";
import type { AppRole } from "@/lib/roles";

export type AppUser = {
  uid: string;
  email: string;
  nombre: string;
  roles: AppRole[];
  activo: boolean;
  creadoEn?: Date | null;
  /** ya vio el recorrido de bienvenida */
  tutorialVisto?: boolean;
};
