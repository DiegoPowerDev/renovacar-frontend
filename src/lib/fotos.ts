// src/lib/fotos.ts — subida de fotos de evidencia (navegador).
// Reduce la foto antes de subirla (máx. 1600 px, JPEG) para que cargue rápido en el taller.
import { auth } from "@/firebase/config";
import { actorActual } from "@/lib/actividad";
import type { Foto } from "@/lib/flujo";

const LADO_MAX = 1600;

async function reducir(archivo: File): Promise<Blob> {
  if (!archivo.type.startsWith("image/")) throw new Error("El archivo no es una imagen");
  // GIF/SVG u otros: no se aceptan en el servidor
  if (!["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif"].includes(archivo.type)) {
    throw new Error("Formato de imagen no soportado");
  }
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(archivo);
  } catch {
    throw new Error("No se pudo leer la foto");
  }
  const escala = Math.min(1, LADO_MAX / Math.max(bitmap.width, bitmap.height));
  const w = Math.round(bitmap.width * escala);
  const h = Math.round(bitmap.height * escala);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("No se pudo procesar la foto");
  ctx.drawImage(bitmap, 0, 0, w, h);
  bitmap.close();
  const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, "image/jpeg", 0.82));
  if (!blob) throw new Error("No se pudo procesar la foto");
  return blob;
}

/**
 * Sube una foto a R2 en la carpeta de la orden y el paso.
 * Devuelve el objeto listo para guardar en Firestore.
 */
export async function subirFoto(
  archivo: File,
  destino: { ordenId: string; paso: string; etiqueta?: string | null },
): Promise<Foto> {
  const user = auth.currentUser;
  if (!user) throw new Error("Sesión expirada: vuelve a ingresar");
  const blob = await reducir(archivo);
  const form = new FormData();
  form.append("archivo", new File([blob], "foto.jpg", { type: "image/jpeg" }));
  form.append("carpeta", `ordenes/${destino.ordenId}/${destino.paso}`);
  const token = await user.getIdToken();
  const r = await fetch("/api/archivos", {
    method: "POST",
    headers: { authorization: `Bearer ${token}` },
    body: form,
  });
  const data = (await r.json().catch(() => ({}))) as { url?: string; key?: string; error?: string };
  if (!r.ok || !data.url || !data.key) throw new Error(data.error || "No se pudo subir la foto");
  const actor = actorActual();
  return {
    url: data.url,
    key: data.key,
    etiqueta: destino.etiqueta ?? null,
    porUid: actor.uid,
    porNombre: actor.nombre,
    fecha: Date.now(),
  };
}

export function normalizarFotos(raw: unknown): Foto[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((f): f is Record<string, unknown> => !!f && typeof f === "object" && typeof f.url === "string")
    .map((f) => ({
      url: f.url as string,
      key: (f.key as string) || "",
      etiqueta: (f.etiqueta as string) || null,
      porUid: (f.porUid as string) || null,
      porNombre: (f.porNombre as string) || null,
      fecha: Number(f.fecha) || 0,
    }));
}
