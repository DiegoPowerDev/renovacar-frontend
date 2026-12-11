import type { NextRequest } from "next/server";
import { Timestamp } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebase-admin";
import { errorResponse, requireSuperadmin } from "@/lib/admin-auth";

export const runtime = "nodejs";

/** Últimos 100 cambios de cuentas */
export async function GET(req: NextRequest) {
  try {
    await requireSuperadmin(req);
    const snap = await getAdminDb()
      .collection("auditoriaUsuarios")
      .orderBy("fecha", "desc")
      .limit(100)
      .get();
    const items = snap.docs.map((d) => {
      const x = d.data();
      return {
        id: d.id,
        accion: x.accion,
        actorNombre: x.actorNombre ?? null,
        objetivoUid: x.objetivoUid ?? null,
        objetivoEmail: x.objetivoEmail ?? null,
        detalle: x.detalle ?? null,
        fecha: x.fecha instanceof Timestamp ? x.fecha.toDate().toISOString() : null,
      };
    });
    return Response.json({ items });
  } catch (err) {
    return errorResponse(err);
  }
}
