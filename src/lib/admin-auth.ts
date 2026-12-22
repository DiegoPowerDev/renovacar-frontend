// src/lib/admin-auth.ts — SOLO SERVIDOR (usa firebase-admin)
import "server-only";
import type { NextRequest } from "next/server";
import { getAuth } from "firebase-admin/auth";
import { FieldValue } from "firebase-admin/firestore";
import { getAdminApp, getAdminDb } from "@/lib/firebase-admin";
import { normalizarRoles, ROLE_INFO, type AppRole } from "@/lib/roles";

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export type Actor = { uid: string; email: string; nombre: string; roles: AppRole[] };

/** Verifica el ID token (Bearer) y que el usuario sea superadmin activo. */
export async function requireSuperadmin(req: NextRequest): Promise<Actor> {
  const header = req.headers.get("authorization") || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : null;
  if (!token) throw new HttpError(401, "Sesión requerida");

  getAdminApp();
  let decoded;
  try {
    // checkRevoked: una cuenta desactivada pierde acceso de inmediato
    decoded = await getAuth().verifyIdToken(token, true);
  } catch {
    throw new HttpError(401, "Sesión inválida o expirada");
  }

  const snap = await getAdminDb().doc(`usuarios/${decoded.uid}`).get();
  const d = snap.data() || {};
  const roles = normalizarRoles(d.roles);
  if (d.activo === false || !roles.includes("superadmin")) {
    throw new HttpError(403, "Solo un superadmin puede gestionar cuentas");
  }
  return {
    uid: decoded.uid,
    email: decoded.email || d.email || "",
    nombre: d.nombre || decoded.email || "Superadmin",
    roles,
  };
}

/** Cantidad de superadmins activos (para no dejar el sistema sin ninguno) */
export async function contarSuperadminsActivos(): Promise<number> {
  const snap = await getAdminDb()
    .collection("usuarios")
    .where("roles", "array-contains", "superadmin")
    .get();
  return snap.docs.filter((d) => d.data().activo !== false).length;
}

export type AccionAuditoria =
  | "CREAR"
  | "EDITAR"
  | "ROLES"
  | "ACTIVAR"
  | "DESACTIVAR"
  | "PASSWORD"
  | "ELIMINAR";

export async function auditar(
  actor: Actor,
  accion: AccionAuditoria,
  objetivo: { uid: string; email?: string | null },
  detalle?: Record<string, unknown>,
) {
  try {
    await getAdminDb()
      .collection("auditoriaUsuarios")
      .add({
        accion,
        actorUid: actor.uid,
        actorNombre: actor.nombre,
        objetivoUid: objetivo.uid,
        objetivoEmail: objetivo.email ?? null,
        detalle: detalle ?? null,
        fecha: FieldValue.serverTimestamp(),
      });
  } catch (err) {
    console.warn("auditoría no registrada:", err);
  }
  // Copia en el historial del dueño
  try {
    await getAdminDb().collection("auditoria").add(registroDueno(actor, accion, objetivo, detalle));
  } catch (err) {
    console.warn("historial del dueño no registrado:", err);
  }
}

const rolesTxt = (v: unknown) =>
  Array.isArray(v) && v.length ? v.map((r) => ROLE_INFO[r as AppRole]?.label ?? String(r)).join(", ") : "—";

/** Traduce la auditoría de cuentas al formato del historial del dueño */
function registroDueno(
  actor: Actor,
  accion: AccionAuditoria,
  objetivo: { uid: string; email?: string | null },
  detalle?: Record<string, unknown>,
) {
  const quien = objetivo.email || objetivo.uid;
  const c = (label: string, antes: unknown, despues: unknown) => ({
    campo: label,
    label,
    antes: antes == null || antes === "" ? "—" : String(antes),
    despues: despues == null || despues === "" ? "—" : String(despues),
  });
  let titulo = `Cuenta modificada: ${quien}`;
  let tipo = "EDITAR";
  let cambios: ReturnType<typeof c>[] = [];
  switch (accion) {
    case "CREAR":
      tipo = "CREAR";
      titulo = `Cuenta creada: ${quien}`;
      cambios = [c("Roles", null, rolesTxt(detalle?.roles)), c("Activa", null, detalle?.activo === false ? "No" : "Sí")];
      break;
    case "ROLES":
      tipo = "ROLES";
      titulo = `Roles cambiados: ${quien}`;
      cambios = [c("Roles", rolesTxt(detalle?.antes), rolesTxt(detalle?.despues))];
      break;
    case "ACTIVAR":
    case "DESACTIVAR":
      tipo = "ACCESO";
      titulo = `Cuenta ${accion === "ACTIVAR" ? "activada" : "desactivada"}: ${quien}`;
      cambios = [c("Activa", accion === "ACTIVAR" ? "No" : "Sí", accion === "ACTIVAR" ? "Sí" : "No")];
      break;
    case "PASSWORD":
      tipo = "ACCESO";
      titulo = `Contraseña cambiada: ${quien}`;
      cambios = [c("Contraseña", "••••", "nueva")];
      break;
    case "ELIMINAR":
      tipo = "ELIMINAR";
      titulo = `Cuenta eliminada: ${quien}`;
      cambios = [c("Roles", rolesTxt(detalle?.roles), null)];
      break;
    default:
      cambios = Object.entries(detalle ?? {}).map(([k, v]) => c(k === "nombre" ? "Nombre" : k === "email" ? "Correo" : k, null, v));
  }
  return {
    entidad: "USUARIO",
    accion: tipo,
    titulo,
    entidadId: objetivo.uid,
    cambios,
    ordenNumero: null,
    placa: null,
    porUid: actor.uid,
    porNombre: actor.nombre || actor.email,
    porRoles: actor.roles,
    origen: "superadmin",
    fecha: FieldValue.serverTimestamp(),
  };
}

/** Respuesta JSON uniforme para errores */
export function errorResponse(err: unknown) {
  if (err instanceof HttpError) {
    return Response.json({ error: err.message }, { status: err.status });
  }
  const code = (err as { code?: string })?.code;
  const map: Record<string, [number, string]> = {
    "auth/email-already-exists": [409, "Ya existe una cuenta con ese correo"],
    "auth/invalid-email": [400, "Correo inválido"],
    "auth/invalid-password": [400, "La contraseña debe tener al menos 6 caracteres"],
    "auth/user-not-found": [404, "La cuenta no existe"],
  };
  if (code && map[code]) {
    return Response.json({ error: map[code][1] }, { status: map[code][0] });
  }
  console.error("[admin api]", err);
  return Response.json({ error: "Error interno del servidor" }, { status: 500 });
}
