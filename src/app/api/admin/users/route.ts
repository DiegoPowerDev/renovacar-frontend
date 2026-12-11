import type { NextRequest } from "next/server";
import { getAuth } from "firebase-admin/auth";
import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebase-admin";
import {
  HttpError,
  auditar,
  errorResponse,
  requireSuperadmin,
} from "@/lib/admin-auth";
import { normalizarRoles } from "@/lib/roles";

export const runtime = "nodejs";

const toIso = (v: unknown) =>
  v instanceof Timestamp ? v.toDate().toISOString() : null;

/** Lista cuentas: Auth (último acceso, estado) + perfil en Firestore */
export async function GET(req: NextRequest) {
  try {
    await requireSuperadmin(req);
    const auth = getAuth();
    const db = getAdminDb();

    const authUsers = [];
    let pageToken: string | undefined;
    do {
      const page = await auth.listUsers(1000, pageToken);
      authUsers.push(...page.users);
      pageToken = page.pageToken;
    } while (pageToken);

    const perfiles = await db.collection("usuarios").get();
    const porUid = new Map(perfiles.docs.map((d) => [d.id, d.data()]));

    const users = authUsers.map((u) => {
      const p = porUid.get(u.uid) || {};
      return {
        uid: u.uid,
        email: u.email || p.email || "",
        nombre: p.nombre || u.displayName || u.email?.split("@")[0] || "",
        roles: normalizarRoles(p.roles),
        activo: p.activo !== false && !u.disabled,
        sinPerfil: !porUid.has(u.uid),
        creadoEn: u.metadata.creationTime
          ? new Date(u.metadata.creationTime).toISOString()
          : toIso(p.creadoEn),
        ultimoAcceso: u.metadata.lastSignInTime
          ? new Date(u.metadata.lastSignInTime).toISOString()
          : null,
        ultimaActividad: u.metadata.lastRefreshTime
          ? new Date(u.metadata.lastRefreshTime).toISOString()
          : null,
      };
    });

    users.sort((a, b) => a.email.localeCompare(b.email));
    return Response.json({ users });
  } catch (err) {
    return errorResponse(err);
  }
}

/** Crea una cuenta (Auth + perfil) */
export async function POST(req: NextRequest) {
  try {
    const actor = await requireSuperadmin(req);
    const body = await req.json().catch(() => ({}));

    const email = String(body.email || "").trim().toLowerCase();
    const password = String(body.password || "");
    const nombre = String(body.nombre || "").trim() || email.split("@")[0];
    const roles = normalizarRoles(body.roles);
    const activo = body.activo !== false;

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new HttpError(400, "Correo inválido");
    }
    if (password.length < 6) {
      throw new HttpError(400, "La contraseña debe tener al menos 6 caracteres");
    }

    const auth = getAuth();
    const user = await auth.createUser({
      email,
      password,
      displayName: nombre,
      disabled: !activo,
    });

    await getAdminDb().doc(`usuarios/${user.uid}`).set({
      uid: user.uid,
      email,
      nombre,
      roles,
      activo,
      creadoPor: actor.uid,
      creadoEn: FieldValue.serverTimestamp(),
      actualizadoEn: FieldValue.serverTimestamp(),
    });

    await auditar(actor, "CREAR", { uid: user.uid, email }, { roles, activo });

    return Response.json(
      {
        uid: user.uid,
        email,
        nombre,
        roles,
        activo,
        sinPerfil: false,
        creadoEn: new Date().toISOString(),
        ultimoAcceso: null,
        ultimaActividad: null,
      },
      { status: 201 },
    );
  } catch (err) {
    return errorResponse(err);
  }
}
