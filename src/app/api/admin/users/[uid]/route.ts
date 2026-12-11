import type { NextRequest } from "next/server";
import { getAuth } from "firebase-admin/auth";
import { FieldValue } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebase-admin";
import {
  HttpError,
  auditar,
  contarSuperadminsActivos,
  errorResponse,
  requireSuperadmin,
} from "@/lib/admin-auth";
import { normalizarRoles } from "@/lib/roles";

export const runtime = "nodejs";

/**
 * Edita una cuenta. Campos opcionales:
 * { nombre, email, password, roles, activo }
 */
export async function PATCH(req: NextRequest, ctx: RouteContext<"/api/admin/users/[uid]">) {
  try {
    const actor = await requireSuperadmin(req);
    const { uid } = await ctx.params;
    const body = await req.json().catch(() => ({}));
    const auth = getAuth();
    const db = getAdminDb();

    const authUser = await auth.getUser(uid); // 404 si no existe
    const ref = db.doc(`usuarios/${uid}`);
    const actual = (await ref.get()).data() || {};
    const rolesActuales = normalizarRoles(actual.roles);
    const esYo = uid === actor.uid;

    const authUpdate: { email?: string; password?: string; displayName?: string; disabled?: boolean } = {};
    const perfil: Record<string, unknown> = {};

    if (body.nombre !== undefined) {
      const nombre = String(body.nombre).trim();
      if (!nombre) throw new HttpError(400, "El nombre no puede estar vacío");
      perfil.nombre = nombre;
      authUpdate.displayName = nombre;
    }

    if (body.email !== undefined) {
      const email = String(body.email).trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, "Correo inválido");
      if (email !== authUser.email) {
        authUpdate.email = email;
        perfil.email = email;
      }
    }

    if (body.password !== undefined) {
      const password = String(body.password);
      if (password.length < 6) {
        throw new HttpError(400, "La contraseña debe tener al menos 6 caracteres");
      }
      authUpdate.password = password;
    }

    let nuevosRoles = rolesActuales;
    if (body.roles !== undefined) {
      nuevosRoles = normalizarRoles(body.roles);
      const pierdeSuper = rolesActuales.includes("superadmin") && !nuevosRoles.includes("superadmin");
      if (esYo && pierdeSuper) {
        throw new HttpError(400, "No puedes quitarte tu propio rol de superadmin");
      }
      if (pierdeSuper && (await contarSuperadminsActivos()) <= 1) {
        throw new HttpError(400, "Debe quedar al menos un superadmin activo");
      }
      perfil.roles = nuevosRoles;
    }

    let nuevoActivo: boolean | undefined;
    if (body.activo !== undefined) {
      nuevoActivo = body.activo !== false;
      if (esYo && !nuevoActivo) throw new HttpError(400, "No puedes desactivar tu propia cuenta");
      if (
        !nuevoActivo &&
        rolesActuales.includes("superadmin") &&
        actual.activo !== false &&
        (await contarSuperadminsActivos()) <= 1
      ) {
        throw new HttpError(400, "Debe quedar al menos un superadmin activo");
      }
      perfil.activo = nuevoActivo;
      authUpdate.disabled = !nuevoActivo;
    }

    if (Object.keys(authUpdate).length) await auth.updateUser(uid, authUpdate);
    // Desactivar o cambiar contraseña cierra las sesiones abiertas
    if (nuevoActivo === false || authUpdate.password) await auth.revokeRefreshTokens(uid);

    if (Object.keys(perfil).length) {
      await ref.set(
        {
          uid,
          email: perfil.email ?? actual.email ?? authUser.email ?? "",
          ...perfil,
          actualizadoEn: FieldValue.serverTimestamp(),
          ...(actual.creadoEn ? {} : { creadoEn: FieldValue.serverTimestamp() }),
        },
        { merge: true },
      );
    }

    // Auditoría (sin guardar contraseñas)
    const objetivo = { uid, email: (perfil.email as string) ?? authUser.email };
    if (body.roles !== undefined && JSON.stringify(rolesActuales) !== JSON.stringify(nuevosRoles)) {
      await auditar(actor, "ROLES", objetivo, { antes: rolesActuales, despues: nuevosRoles });
    }
    if (nuevoActivo !== undefined && nuevoActivo !== (actual.activo !== false)) {
      await auditar(actor, nuevoActivo ? "ACTIVAR" : "DESACTIVAR", objetivo);
    }
    if (authUpdate.password) await auditar(actor, "PASSWORD", objetivo);
    if (perfil.nombre !== undefined || perfil.email !== undefined) {
      await auditar(actor, "EDITAR", objetivo, {
        ...(perfil.nombre !== undefined ? { nombre: perfil.nombre } : {}),
        ...(perfil.email !== undefined ? { email: perfil.email } : {}),
      });
    }

    return Response.json({ ok: true });
  } catch (err) {
    return errorResponse(err);
  }
}

/** Elimina la cuenta de Auth y su perfil */
export async function DELETE(req: NextRequest, ctx: RouteContext<"/api/admin/users/[uid]">) {
  try {
    const actor = await requireSuperadmin(req);
    const { uid } = await ctx.params;
    if (uid === actor.uid) throw new HttpError(400, "No puedes eliminar tu propia cuenta");

    const auth = getAuth();
    const db = getAdminDb();
    const ref = db.doc(`usuarios/${uid}`);
    const perfil = (await ref.get()).data() || {};

    if (
      normalizarRoles(perfil.roles).includes("superadmin") &&
      perfil.activo !== false &&
      (await contarSuperadminsActivos()) <= 1
    ) {
      throw new HttpError(400, "No se puede eliminar al último superadmin");
    }

    let email: string | null = perfil.email ?? null;
    try {
      const u = await auth.getUser(uid);
      email = u.email ?? email;
      await auth.deleteUser(uid);
    } catch (err) {
      if ((err as { code?: string }).code !== "auth/user-not-found") throw err;
    }
    await ref.delete();
    await auditar(actor, "ELIMINAR", { uid, email }, { roles: perfil.roles ?? null });

    return Response.json({ ok: true });
  } catch (err) {
    return errorResponse(err);
  }
}
