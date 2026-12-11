import {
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
  PLANCHADO: Hammer,
  PINTURA: Paintbrush,
  CALIDAD: ShieldCheck,
  PAGO: Wallet,
  ENTREGA: KeyRound,
};

/** Quién aprueba cada permiso (texto para la UI) */
export const RESPONSABLE: Partial<Record<Permission, string>> = {
  "ordenes.write": "Comercial / Recepción",
  "cotizacion.write": "Comercial",
  "area.mecanica": "Encargado de Mecánica",
  "area.planchado": "Encargado de Planchado",
  "area.pintura": "Encargado de Pintura",
  "calidad.write": "Control de Calidad",
  "pagos.write": "Finanzas",
  "entrega.write": "Calidad / Entrega",
};
