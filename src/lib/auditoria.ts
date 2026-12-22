// src/lib/auditoria.ts
// Historial de auditoría para el dueño: quién cambió qué, con valores antes/después.
// Se escribe desde el navegador (reglas: solo crear, con el uid propio y la hora
// del servidor) y desde la API del superadmin (Admin SDK). Nadie lo edita ni lo borra.
import { addDoc, collection, serverTimestamp, Timestamp } from "firebase/firestore";
import { db } from "@/firebase/config";
import { useAuthStore } from "@/stores/useAuthStore";
import { origenEnCurso } from "@/lib/actividad";

export const COL_AUDITORIA = "auditoria";

export type EntidadAuditoria =
  | "ORDEN"
  | "COTIZACION"
  | "PAGO"
  | "PRODUCCION"
  | "CALIDAD"
  | "DESTAJO"
  | "RETRABAJO"
  | "CLIENTE"
  | "VEHICULO"
  | "MATERIAL"
  | "ENTREGA_MATERIAL"
  | "CUOTA"
  | "CATALOGO"
  | "CAJA"
  | "COSTO_ORDEN"
  | "LEAD"
  | "MARKETING"
  | "USUARIO";

export const ENTIDAD_LABEL: Record<EntidadAuditoria, string> = {
  ORDEN: "Órdenes",
  COTIZACION: "Cotizaciones",
  PAGO: "Pagos de clientes",
  PRODUCCION: "Producción",
  CALIDAD: "Control de calidad",
  DESTAJO: "Destajos",
  RETRABAJO: "Retrabajos",
  CLIENTE: "Clientes",
  VEHICULO: "Vehículos",
  MATERIAL: "Materiales y stock",
  ENTREGA_MATERIAL: "Material entregado",
  CUOTA: "Cuotas de material",
  CATALOGO: "Catálogo",
  CAJA: "Caja / gastos",
  COSTO_ORDEN: "Costos de órdenes",
  LEAD: "Leads / comercial",
  MARKETING: "Marketing",
  USUARIO: "Usuarios y accesos",
};

export const ENTIDAD_COLOR: Record<EntidadAuditoria, string> = {
  ORDEN: "#60a5fa",
  COTIZACION: "#38bdf8",
  PAGO: "#34d399",
  PRODUCCION: "#f97316",
  CALIDAD: "#a78bfa",
  DESTAJO: "#eab308",
  RETRABAJO: "#f87171",
  CLIENTE: "#2dd4bf",
  VEHICULO: "#22d3ee",
  MATERIAL: "#10b981",
  ENTREGA_MATERIAL: "#84cc16",
  CUOTA: "#f59e0b",
  CATALOGO: "#c084fc",
  CAJA: "#fb7185",
  COSTO_ORDEN: "#a78bfa",
  LEAD: "#0ea5e9",
  MARKETING: "#ec4899",
  USUARIO: "#f43f5e",
};

export type AccionAuditoria =
  | "CREAR"
  | "EDITAR"
  | "ELIMINAR"
  | "ESTADO"
  | "ANULAR"
  | "AUTORIZAR"
  | "PAGAR"
  | "ENTREGAR"
  | "AJUSTE"
  | "ROLES"
  | "ACCESO";

export const ACCION_LABEL: Record<AccionAuditoria, string> = {
  CREAR: "Creó",
  EDITAR: "Modificó",
  ELIMINAR: "Eliminó",
  ESTADO: "Cambió estado",
  ANULAR: "Anuló",
  AUTORIZAR: "Autorizó",
  PAGAR: "Pagó",
  ENTREGAR: "Entregó",
  AJUSTE: "Ajustó",
  ROLES: "Cambió roles",
  ACCESO: "Cambió acceso",
};

/** Acciones que el dueño debería mirar con atención */
export const ACCIONES_SENSIBLES: AccionAuditoria[] = [
  "ELIMINAR",
  "ANULAR",
  "AJUSTE",
  "ROLES",
  "ACCESO",
  "AUTORIZAR",
];

export type Cambio = { campo: string; label: string; antes: string; despues: string };

export type RegistroAuditoria = {
  id: string;
  entidad: EntidadAuditoria;
  accion: AccionAuditoria;
  entidadId: string | null;
  titulo: string;
  cambios: Cambio[];
  ordenNumero: string | null;
  placa: string | null;
  porUid: string | null;
  porNombre: string;
  porRoles: string[];
  origen: string | null;
  fecha: Date | null;
};

/** Texto legible de un valor para la tabla antes/después */
export function valorLegible(v: unknown): string {
  if (v === null || v === undefined || v === "") return "—";
  if (typeof v === "boolean") return v ? "Sí" : "No";
  if (typeof v === "number") {
    return Number.isInteger(v) ? String(v) : v.toFixed(2);
  }
  if (v instanceof Date) return v.toLocaleString("es-PE");
  if (v instanceof Timestamp) return v.toDate().toLocaleString("es-PE");
  if (Array.isArray(v)) return v.length ? v.map(valorLegible).join(", ") : "—";
  if (typeof v === "object") {
    try {
      return JSON.stringify(v);
    } catch {
      return "[objeto]";
    }
  }
  return String(v);
}

/**
 * Diferencias entre dos objetos. Solo compara los campos de `etiquetas`
 * (campo → nombre visible) y solo los presentes en `despues`.
 */
export function diferencias(
  antes: Record<string, unknown> | null | undefined,
  despues: Record<string, unknown> | null | undefined,
  etiquetas: Record<string, string>,
): Cambio[] {
  const out: Cambio[] = [];
  for (const [campo, label] of Object.entries(etiquetas)) {
    if (!despues || !(campo in despues)) continue;
    const a = valorLegible(antes?.[campo]);
    const d = valorLegible(despues[campo]);
    if (a !== d) out.push({ campo, label, antes: a, despues: d });
  }
  return out;
}

/** Cambio suelto (cuando no hay objeto antes/después) */
export function cambio(label: string, antes: unknown, despues: unknown, campo = label): Cambio {
  return { campo, label, antes: valorLegible(antes), despues: valorLegible(despues) };
}

export type AuditarInput = {
  entidad: EntidadAuditoria;
  accion: AccionAuditoria;
  titulo: string;
  entidadId?: string | null;
  cambios?: Cambio[];
  ordenNumero?: string | null;
  placa?: string | null;
};

/**
 * Registra una acción en el historial del dueño. No bloquea: si falla solo
 * avisa en consola. Una edición sin cambios reales no se registra.
 */
export async function auditar(a: AuditarInput) {
  const cambios = a.cambios ?? [];
  if (a.accion === "EDITAR" && a.cambios && cambios.length === 0) return;
  const p = useAuthStore.getState().profile;
  if (!p?.uid) return;
  try {
    await addDoc(collection(db, COL_AUDITORIA), {
      entidad: a.entidad,
      accion: a.accion,
      titulo: a.titulo,
      entidadId: a.entidadId ?? null,
      cambios,
      ordenNumero: a.ordenNumero ?? null,
      placa: a.placa ?? null,
      porUid: p.uid,
      porNombre: p.nombre || p.email || "Usuario",
      porRoles: p.roles ?? [],
      origen: origenEnCurso(),
      fecha: serverTimestamp(),
    });
  } catch (err) {
    console.warn("No se pudo registrar la auditoría:", err);
  }
}

export function mapAuditoria(id: string, x: Record<string, unknown>): RegistroAuditoria {
  const f = x.fecha;
  return {
    id,
    entidad: (x.entidad as EntidadAuditoria) || "ORDEN",
    accion: (x.accion as AccionAuditoria) || "EDITAR",
    entidadId: (x.entidadId as string) ?? null,
    titulo: (x.titulo as string) || "",
    cambios: Array.isArray(x.cambios) ? (x.cambios as Cambio[]) : [],
    ordenNumero: (x.ordenNumero as string) ?? null,
    placa: (x.placa as string) ?? null,
    porUid: (x.porUid as string) ?? null,
    porNombre: (x.porNombre as string) || "—",
    porRoles: Array.isArray(x.porRoles) ? (x.porRoles as string[]) : [],
    origen: (x.origen as string) ?? null,
    fecha: f instanceof Timestamp ? f.toDate() : f ? new Date() : null,
  };
}
