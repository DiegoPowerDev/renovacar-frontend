// src/lib/roles.ts
// Roles y permisos. Lógica pura: la usan el navegador (menú, botones)
// y el servidor (API de superadmin) para validar.

export type AppRole =
  | "superadmin"
  | "dueno"
  | "admin"
  | "comercial"
  | "taller"
  | "mecanica"
  | "planchado"
  | "pintura"
  | "calidad"
  | "finanzas"
  | "administracion"
  | "marketing"
  | "almacen"
  | "tecnico"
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
  | "area.desarmado"
  | "area.planchado"
  | "area.preparado"
  | "area.pintura"
  | "area.armado"
  | "area.pulido"
  | "produccion.revisar"
  | "destajos.valorizar"
  | "destajos.pagar"
  | "excepciones.aprobar"
  | "almacen.write"
  | "almacen.view"
  | "stats.view"
  | "materiales.asignar"
  | "cuotas.fijar"
  | "caja.view"
  | "tecnico.panel"
  | "auditoria.view"
  | "finanzas.margen"
  | "leads.write"
  | "montos.view"
  | "panel.dueno"
  | "marketing.view"
  | "marketing.write"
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
  "area.desarmado",
  "area.planchado",
  "area.preparado",
  "area.pintura",
  "area.armado",
  "area.pulido",
  "produccion.revisar",
  "destajos.valorizar",
  "destajos.pagar",
  "excepciones.aprobar",
  "almacen.write",
  "almacen.view",
  "stats.view",
  "materiales.asignar",
  "cuotas.fijar",
  "caja.view",
  "tecnico.panel",
  "auditoria.view",
  "finanzas.margen",
  "leads.write",
  "montos.view",
  "panel.dueno",
  "marketing.view",
  "marketing.write",
  "users.manage",
];

/** dueño = todo el negocio (incluye fijar cuotas), sin gestionar cuentas */
const DUENO: Permission[] = ALL_PERMISSIONS.filter(
  (p) => p !== "users.manage" && p !== "tecnico.panel",
);
/** administrador = opera el negocio; las cuotas y el pago de destajos son del dueño */
const NEGOCIO: Permission[] = DUENO.filter(
  (p) => p !== "cuotas.fijar" && p !== "destajos.pagar" && p !== "auditoria.view" && p !== "panel.dueno",
);

const TODAS_LAS_AREAS: Permission[] = [
  "area.desarmado",
  "area.planchado",
  "area.preparado",
  "area.pintura",
  "area.armado",
  "area.pulido",
];

export const ROLE_PERMS: Record<AppRole, Permission[]> = {
  // "tecnico.panel" es la vista personal del técnico: no aplica a gestión
  superadmin: ALL_PERMISSIONS.filter((p) => p !== "tecnico.panel"),
  dueno: DUENO,
  admin: NEGOCIO,
  comercial: [
    "leads.write",
    "clientes.write",
    "vehiculos.write",
    "ordenes.write",
    "cotizacion.write",
    "montos.view",
    "stats.view",
  ],
  // administración y control de gestión (Jadhyra): finanzas, cobranza, clientes, KPI,
  // auditoría, seguimiento comercial y control de entregas
  administracion: [
    "panel.dueno",
    "pagos.write",
    "caja.view",
    "finanzas.margen",
    "montos.view",
    "excepciones.aprobar",
    "entrega.write",
    "ordenes.write",
    "clientes.write",
    "vehiculos.write",
    "leads.write",
    "marketing.view",
    "auditoria.view",
    "almacen.view",
    "stats.view",
  ],
  // marketing + soporte operativo (Giorgia): leads, marketing, fichas, fotografías,
  // entrega de materiales y seguimiento documental
  marketing: [
    "leads.write",
    "marketing.view",
    "marketing.write",
    "clientes.write",
    "vehiculos.write",
    "ordenes.write",
    "materiales.asignar",
    "almacen.view",
    "stats.view",
  ],
  // jefe de taller: control de producción, revisa etapas, valoriza y hace la calidad inicial.
  // No libera pagos (eso es del dueño).
  taller: [
    "produccion.write",
    "ordenes.write",
    "area.mecanica",
    ...TODAS_LAS_AREAS,
    "produccion.revisar",
    "destajos.valorizar",
    "calidad.write",
    "almacen.view",
    "stats.view",
  ],
  mecanica: ["produccion.write", "area.mecanica", "almacen.view", "stats.view"],
  planchado: ["produccion.write", "area.desarmado", "area.planchado", "almacen.view", "stats.view"],
  pintura: ["produccion.write", "area.preparado", "area.pintura", "area.pulido", "almacen.view", "stats.view"],
  calidad: ["calidad.write", "entrega.write", "montos.view", "stats.view"],
  finanzas: ["pagos.write", "caja.view", "finanzas.margen", "montos.view", "stats.view"],
  almacen: ["almacen.write", "almacen.view", "catalogo.write", "stats.view"],
  // técnico / destajero: ve sus trabajos asignados, registra avance y evidencia,
  // recibe materiales y ve su cuota. No ve el tablero general, precios, pagos ni costos.
  tecnico: ["tecnico.panel"],
  viewer: ["stats.view"],
};

export type GrupoRol = "Gestión" | "Oficina" | "Taller" | "Almacén" | "Lectura";

export const ROLE_INFO: Record<
  AppRole,
  { label: string; desc: string; grupo: GrupoRol; hex: string }
> = {
  superadmin: { label: "Superadmin", desc: "Gestiona cuentas, roles y accesos", grupo: "Gestión", hex: "#f43f5e" },
  dueno: { label: "Dueño", desc: "Propietario (Anderson): ve todo, autoriza pagos y excepciones, rentabilidad y auditoría", grupo: "Gestión", hex: "#f59e0b" },
  admin: { label: "Administrador", desc: "Opera el negocio y entrega materiales a los técnicos", grupo: "Gestión", hex: "#f97316" },
  administracion: { label: "Administración y control", desc: "Jadhyra: finanzas, cobranza, clientes, KPI, auditoría, seguimiento comercial y entregas", grupo: "Oficina", hex: "#14b8a6" },
  comercial: { label: "Ventas", desc: "Arnold: leads, clientes, diagnósticos, cotizaciones, seguimiento y ventas", grupo: "Oficina", hex: "#38bdf8" },
  marketing: { label: "Marketing y soporte", desc: "Giorgia: leads, marketing, fichas, fotografías y entrega de materiales", grupo: "Oficina", hex: "#ec4899" },
  finanzas: { label: "Finanzas", desc: "Pagos, adelantos y saldos", grupo: "Oficina", hex: "#2dd4bf" },
  calidad: { label: "Calidad", desc: "Control de calidad y entrega", grupo: "Oficina", hex: "#a78bfa" },
  taller: { label: "Jefe de taller", desc: "Michael: producción, etapas, valorizaciones y calidad inicial (no libera pagos)", grupo: "Taller", hex: "#eab308" },
  mecanica: { label: "Mecánica", desc: "Área antigua de mecánica", grupo: "Taller", hex: "#fb923c" },
  planchado: { label: "Planchado", desc: "Encargado de desarmado y planchado", grupo: "Taller", hex: "#fbbf24" },
  pintura: { label: "Pintura", desc: "Encargado de preparado, pintura y pulido", grupo: "Taller", hex: "#e879f9" },
  almacen: { label: "Almacén", desc: "Stock, ingresos de mercadería y recetas", grupo: "Almacén", hex: "#10b981" },
  tecnico: { label: "Técnico / destajero", desc: "Solo sus trabajos asignados: avance, evidencia y materiales. No ve precios ni pagos", grupo: "Taller", hex: "#60a5fa" },
  viewer: { label: "Solo lectura", desc: "Ve el dashboard y el tablero", grupo: "Lectura", hex: "#94a3b8" },
};

export const ALL_ROLES = Object.keys(ROLE_INFO) as AppRole[];

/** Roles que solo un superadmin puede otorgar o quitar */
export const ROLES_PRIVILEGIADOS: AppRole[] = ["superadmin", "dueno", "admin", "administracion"];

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
  "area.mecanica": "Área mecánica (antigua)",
  "area.desarmado": "Etapa desarmado",
  "area.planchado": "Etapa planchado",
  "area.preparado": "Etapa preparado",
  "area.pintura": "Etapa pintura",
  "area.armado": "Etapa armado",
  "area.pulido": "Etapa pulido",
  "produccion.revisar": "Revisar etapas terminadas",
  "destajos.valorizar": "Valorizar destajos",
  "destajos.pagar": "Autorizar y pagar destajos",
  "excepciones.aprobar": "Autorizar entrega con saldo",
  "almacen.write": "Almacén (editar)",
  "almacen.view": "Almacén (ver)",
  "stats.view": "Dashboard y tablero",
  "materiales.asignar": "Entregar materiales",
  "cuotas.fijar": "Fijar cuotas de personal",
  "caja.view": "Caja y por cobrar",
  "tecnico.panel": "Mis materiales (técnico)",
  "auditoria.view": "Historial de auditoría (quién cambió qué)",
  "finanzas.margen": "Finanzas y margen por orden",
  "leads.write": "Leads y seguimiento comercial",
  "montos.view": "Ver precios, cobros y saldos",
  "panel.dueno": "Panel de propietarios",
  "marketing.view": "Ver resultados de marketing",
  "marketing.write": "Registrar contenidos de marketing",
  "users.manage": "Gestionar cuentas",
};

export function normalizarRoles(raw: unknown): AppRole[] {
  if (!Array.isArray(raw)) return ["viewer"];
  const r = ALL_ROLES.filter((x) => raw.includes(x));
  return r.length ? r : ["viewer"];
}

const SOLO_TECNICO: AppRole[] = ["tecnico", "mecanica", "planchado", "pintura"];

export function permsFromRoles(roles: AppRole[]): Set<Permission> {
  const set = new Set<Permission>();
  for (const r of roles) (ROLE_PERMS[r] || []).forEach((p) => set.add(p));
  // Un técnico con su área (p. ej. técnico + planchado) solo trabaja lo suyo:
  // el área le da las etapas, pero no el tablero general, registros, historial ni almacén.
  if (roles.includes("tecnico") && roles.every((r) => SOLO_TECNICO.includes(r))) {
    for (const p of ["stats.view", "almacen.view", "produccion.write"] as Permission[]) set.delete(p);
  }
  return set;
}
