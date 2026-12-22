import {
  Layers,
  PackageOpen,
  Puzzle,
  Sparkles,
  ClipboardCheck,
  FileText,
  Hammer,
  KeyRound,
  Paintbrush,
  ShieldCheck,
  Wallet,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import type { Permission } from "@/lib/roles";
import type { PasoId } from "@/lib/flujo";

export const PASO_ICON: Record<PasoId, LucideIcon> = {
  RECEPCION: ClipboardCheck,
  COTIZACION: FileText,
  MECANICA: Wrench,
  DESARMADO: PackageOpen,
  PLANCHADO: Hammer,
  PREPARADO: Layers,
  PINTURA: Paintbrush,
  ARMADO: Puzzle,
  PULIDO: Sparkles,
  CALIDAD: ShieldCheck,
  PAGO: Wallet,
  ENTREGA: KeyRound,
};

/** Quién aprueba cada permiso (texto para la UI) */
export const RESPONSABLE: Partial<Record<Permission, string>> = {
  "ordenes.write": "Comercial / Recepción",
  "cotizacion.write": "Comercial",
  "area.mecanica": "Encargado de Mecánica",
  "area.desarmado": "Responsable asignado o jefe de taller",
  "area.planchado": "Responsable asignado o jefe de taller",
  "area.preparado": "Responsable asignado o jefe de taller",
  "area.pintura": "Responsable asignado o jefe de taller",
  "area.armado": "Responsable asignado o jefe de taller",
  "area.pulido": "Responsable asignado o jefe de taller",
  "produccion.revisar": "Jefe de taller",
  "calidad.write": "Control de Calidad",
  "pagos.write": "Finanzas",
  "entrega.write": "Calidad / Entrega",
};
