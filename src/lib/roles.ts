// src/lib/roles.ts
// Roles y permisos. Lógica pura: la usan el navegador (menú, botones)
// y el servidor (API de superadmin) para validar.

export type AppRole =
  | "superadmin"
  | "admin"
  | "comercial"
  | "taller"
  | "mecanica"
  | "planchado"
  | "pintura"
  | "calidad"
  | "finanzas"
  | "almacen"
  | "viewer";

export type Permission =
  | "clientes.write"
  | "vehiculos.write"
  | "ordenes.write"
  | "cotizacion.write"
  | "pagos.write"
  | "produccion.write"
  | "calidad.write"
  | "entrega.write"
  | "catalogo.write"
  | "area.mecanica"
  | "area.planchado"
  | "area.pintura"
  | "almacen.write"
  | "almacen.view"
  | "stats.view"
  | "users.manage";

export const ALL_PERMISSIONS: Permission[] = [
  "clientes.write",
  "vehiculos.write",
  "ordenes.write",
  "cotizacion.write",
  "pagos.write",
  "produccion.write",
  "calidad.write",
  "entrega.write",
  "catalogo.write",
  "area.mecanica",
  "area.planchado",
  "area.pintura",
  "almacen.write",
  "almacen.view",
  "stats.view",
  "users.manage",
];

/** admin = opera todo el negocio, pero NO gestiona cuentas */
const NEGOCIO: Permission[] = ALL_PERMISSIONS.filter((p) => p !== "users.manage");

export const ROLE_PERMS: Record<AppRole, Permission[]> = {
  superadmin: ALL_PERMISSIONS,
  admin: NEGOCIO,
  comercial: [
    "clientes.write",
    "vehiculos.write",
    "ordenes.write",
    "cotizacion.write",
    "stats.view",
  ],
  // jefe de taller: opera las tres áreas
  taller: [
    "produccion.write",
    "ordenes.write",
    "area.mecanica",
    "area.planchado",
    "area.pintura",
    "almacen.view",
    "stats.view",
  ],
  mecanica: ["produccion.write", "area.mecanica", "almacen.view", "stats.view"],
  planchado: ["produccion.write", "area.planchado", "almacen.view", "stats.view"],
  pintura: ["produccion.write", "area.pintura", "almacen.view", "stats.view"],
  calidad: ["calidad.write", "entrega.write", "stats.view"],
  finanzas: ["pagos.write", "stats.view"],
  almacen: ["almacen.write", "almacen.view", "catalogo.write", "stats.view"],
  viewer: ["stats.view"],
};

export type GrupoRol = "Gestión" | "Oficina" | "Taller" | "Almacén" | "Lectura";

export const ROLE_INFO: Record<
  AppRole,
  { label: string; desc: string; grupo: GrupoRol; hex: string }
> = {
  superadmin: { label: "Superadmin", desc: "Gestiona cuentas, roles y accesos", grupo: "Gestión", hex: "#f43f5e" },
  admin: { label: "Admin", desc: "Opera todo el negocio (sin gestionar cuentas)", grupo: "Gestión", hex: "#f97316" },
  comercial: { label: "Comercial", desc: "Clientes, órdenes, recepción y cotización", grupo: "Oficina", hex: "#38bdf8" },
  finanzas: { label: "Finanzas", desc: "Pagos, adelantos y saldos", grupo: "Oficina", hex: "#2dd4bf" },
  calidad: { label: "Calidad", desc: "Control de calidad y entrega", grupo: "Oficina", hex: "#a78bfa" },
  taller: { label: "Jefe de taller", desc: "Aprueba las tres áreas", grupo: "Taller", hex: "#eab308" },
  mecanica: { label: "Mecánica", desc: "Encargado del área de mecánica", grupo: "Taller", hex: "#fb923c" },
  planchado: { label: "Planchado", desc: "Encargado del área de planchado", grupo: "Taller", hex: "#fbbf24" },
  pintura: { label: "Pintura", desc: "Encargado del área de pintura", grupo: "Taller", hex: "#e879f9" },
  almacen: { label: "Almacén", desc: "Stock, ingresos de mercadería y recetas", grupo: "Almacén", hex: "#10b981" },
  viewer: { label: "Solo lectura", desc: "Ve el dashboard y el tablero", grupo: "Lectura", hex: "#94a3b8" },
};

export const ALL_ROLES = Object.keys(ROLE_INFO) as AppRole[];

/** Roles que solo un superadmin puede otorgar o quitar */
export const ROLES_PRIVILEGIADOS: AppRole[] = ["superadmin", "admin"];

export const PERMISSION_LABEL: Record<Permission, string> = {
  "clientes.write": "Clientes",
  "vehiculos.write": "Vehículos",
  "ordenes.write": "Órdenes / recepción",
  "cotizacion.write": "Cotización",
  "pagos.write": "Pagos",
  "produccion.write": "Producción (etapas)",
  "calidad.write": "Control de calidad",
  "entrega.write": "Entrega",
  "catalogo.write": "Catálogo",
  "area.mecanica": "Área mecánica",
  "area.planchado": "Área planchado",
  "area.pintura": "Área pintura",
  "almacen.write": "Almacén (editar)",
  "almacen.view": "Almacén (ver)",
  "stats.view": "Dashboard y tablero",
  "users.manage": "Gestionar cuentas",
};

export function normalizarRoles(raw: unknown): AppRole[] {
  if (!Array.isArray(raw)) return ["viewer"];
  const r = ALL_ROLES.filter((x) => raw.includes(x));
  return r.length ? r : ["viewer"];
}

export function permsFromRoles(roles: AppRole[]): Set<Permission> {
  const set = new Set<Permission>();
  for (const r of roles) (ROLE_PERMS[r] || []).forEach((p) => set.add(p));
  return set;
}
