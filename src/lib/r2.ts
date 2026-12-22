// src/lib/r2.ts — SOLO SERVIDOR. Cliente S3 mínimo para Cloudflare R2.
import "server-only";
import { AwsClient } from "aws4fetch";

function config() {
  const cuenta = process.env.R2_ACCOUNT_ID;
  const accessKeyId = process.env.R2_ACCESS_KEY_ID;
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY;
  const bucket = process.env.R2_BUCKET_NAME;
  const publica = process.env.R2_PUBLIC_URL?.replace(/\/+$/, "");
  if (!cuenta || !accessKeyId || !secretAccessKey || !bucket || !publica) {
    throw new Error("Falta configurar Cloudflare R2 en las variables de entorno");
  }
  return {
    cliente: new AwsClient({ accessKeyId, secretAccessKey, service: "s3", region: "auto" }),
    base: `https://${cuenta}.r2.cloudflarestorage.com/${bucket}`,
    publica,
  };
}

function rutaSegura(key: string) {
  return key.split("/").map(encodeURIComponent).join("/");
}

/** Sube un objeto y devuelve su URL pública */
export async function subirObjeto(key: string, cuerpo: ArrayBuffer, tipo: string): Promise<string> {
  const { cliente, base, publica } = config();
  const r = await cliente.fetch(`${base}/${rutaSegura(key)}`, {
    method: "PUT",
    body: cuerpo,
    headers: { "content-type": tipo, "cache-control": "public, max-age=31536000, immutable" },
  });
  if (!r.ok) {
    const txt = await r.text().catch(() => "");
    const codigo = txt.match(/<Code>([^<]+)<\/Code>/)?.[1] || String(r.status);
    throw new Error(
      codigo === "AccessDenied"
        ? "El almacenamiento de fotos rechazó la subida (el token de R2 no tiene permiso de escritura sobre el bucket)"
        : `No se pudo guardar la foto (${codigo})`,
    );
  }
  return `${publica}/${rutaSegura(key)}`;
}
