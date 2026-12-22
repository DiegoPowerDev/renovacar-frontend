// POST /api/archivos — fotos de evidencia en Cloudflare R2.
//  · JSON {carpeta, tipo}: devuelve una URL firmada (5 min) para que el navegador
//    suba la foto directo a R2, sin pasar el archivo por Vercel.
//  · multipart (respaldo, si el bucket aún no tiene CORS): el servidor sube la foto.
// Requiere sesión activa con un rol operativo. Las fotos nunca se borran
// desde la app: quitar una foto de una etapa solo quita la referencia.
import type { NextRequest } from "next/server";
import { randomUUID } from "node:crypto";
import { getAuth } from "firebase-admin/auth";
import { getAdminApp, getAdminDb } from "@/lib/firebase-admin";
import { HttpError, errorResponse } from "@/lib/admin-auth";
import { normalizarRoles } from "@/lib/roles";
import { firmarSubida, subirObjeto } from "@/lib/r2";

export const runtime = "nodejs";
export const maxDuration = 30;

const MAX_BYTES = 8 * 1024 * 1024;
const TIPOS: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};
// ordenes/{ordenId}/{PASO}  (p. ej. ordenes/abc123/PLANCHADO)
const CARPETA = /^ordenes\/[A-Za-z0-9_-]{1,64}\/[A-Z_]{2,24}$/;

export async function POST(req: NextRequest) {
  try {
    const header = req.headers.get("authorization") || "";
    const token = header.startsWith("Bearer ") ? header.slice(7) : null;
    if (!token) throw new HttpError(401, "Sesión requerida");
    getAdminApp();
    let uid: string;
    try {
      uid = (await getAuth().verifyIdToken(token, true)).uid;
    } catch {
      throw new HttpError(401, "Sesión inválida o expirada");
    }
    const perfil = (await getAdminDb().doc(`usuarios/${uid}`).get()).data() || {};
    const roles = normalizarRoles(perfil.roles);
    if (perfil.activo === false || roles.every((r) => r === "viewer")) {
      throw new HttpError(403, "Tu cuenta no puede subir fotos");
    }

    const ordenExiste = async (carpeta: string) => {
      const orden = await getAdminDb().doc(`ordenes/${carpeta.split("/")[1]}`).get();
      if (!orden.exists) throw new HttpError(404, "La orden no existe");
    };
    const nuevaKey = (carpeta: string, ext: string) => `${carpeta}/${Date.now()}-${randomUUID().slice(0, 8)}.${ext}`;

    if ((req.headers.get("content-type") || "").includes("application/json")) {
      const body = (await req.json().catch(() => null)) as { carpeta?: unknown; tipo?: unknown } | null;
      const carpeta = String(body?.carpeta || "");
      const tipo = String(body?.tipo || "");
      if (!CARPETA.test(carpeta)) throw new HttpError(400, "Carpeta no válida");
      const ext = TIPOS[tipo];
      if (!ext) throw new HttpError(415, "Solo se aceptan fotos JPG, PNG o WebP");
      await ordenExiste(carpeta);
      const key = nuevaKey(carpeta, ext);
      return Response.json({ key, ...(await firmarSubida(key, tipo)) });
    }

    const form = await req.formData().catch(() => null);
    if (!form) throw new HttpError(400, "Envía la foto como formulario");
    const archivo = form.get("archivo");
    const carpeta = String(form.get("carpeta") || "");
    if (!CARPETA.test(carpeta)) throw new HttpError(400, "Carpeta no válida");
    if (!(archivo instanceof File)) throw new HttpError(400, "Falta la foto");
    const ext = TIPOS[archivo.type];
    if (!ext) throw new HttpError(415, "Solo se aceptan fotos JPG, PNG o WebP");
    if (archivo.size > MAX_BYTES) throw new HttpError(413, "La foto pesa más de 8 MB");
    await ordenExiste(carpeta);

    const key = nuevaKey(carpeta, ext);
    const url = await subirObjeto(key, await archivo.arrayBuffer(), archivo.type);
    return Response.json({ url, key });
  } catch (e) {
    if (e instanceof HttpError) return errorResponse(e);
    console.error("archivos:", e);
    return Response.json(
      { error: e instanceof Error ? e.message : "No se pudo subir la foto" },
      { status: 502 },
    );
  }
}
