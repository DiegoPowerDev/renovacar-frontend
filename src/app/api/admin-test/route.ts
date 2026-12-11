import type { NextRequest } from "next/server";
import { getAdminDb } from "@/lib/firebase-admin";
import { errorResponse, requireSuperadmin } from "@/lib/admin-auth";

export const runtime = "nodejs";

/** Diagnóstico del Admin SDK (solo superadmin) */
export async function GET(req: NextRequest) {
  try {
    await requireSuperadmin(req);
    const snap = await getAdminDb().collection("usuarios").count().get();
    return Response.json({
      ok: true,
      project: process.env.FIREBASE_PROJECT_ID,
      usuarios: snap.data().count,
    });
  } catch (err) {
    return errorResponse(err);
  }
}
