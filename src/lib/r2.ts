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

const CACHE = "public, max-age=31536000, immutable";

function errorR2(codigo: string) {
  return new Error(
    codigo === "AccessDenied"
      ? "El almacenamiento de fotos rechazó la subida (el token de R2 no tiene permiso de escritura sobre el bucket)"
      : `No se pudo guardar la foto (${codigo})`,
  );
}

/** URL pública de un objeto */
export function urlPublica(key: string) {
  return `${config().publica}/${rutaSegura(key)}`;
}

/**
 * URL firmada para que el navegador suba la foto directo a R2 (PUT), sin pasar por Vercel.
 * El navegador debe enviar exactamente las cabeceras devueltas.
 */
export async function firmarSubida(key: string, tipo: string, segundos = 300) {
  const { cliente, base } = config();
  const headers = { "content-type": tipo, "cache-control": CACHE };
  const firmado = await cliente.sign(
    new Request(`${base}/${rutaSegura(key)}?X-Amz-Expires=${segundos}`, { method: "PUT", headers }),
    { aws: { signQuery: true } },
  );
  return { uploadUrl: firmado.url, headers, url: urlPublica(key) };
}

/** Sube un objeto desde el servidor (respaldo) y devuelve su URL pública */
export async function subirObjeto(key: string, cuerpo: ArrayBuffer, tipo: string): Promise<string> {
  const { cliente, base } = config();
  const url = `${base}/${rutaSegura(key)}`;
  // Se firma aparte y se envía el cuerpo como bytes: si el cuerpo viaja dentro de un
  // Request, fetch lo manda como stream sin Content-Length y R2 responde MissingContentLength.
  const firmado = await cliente.sign(url, {
    method: "PUT",
    headers: { "content-type": tipo, "cache-control": CACHE },
    body: cuerpo,
  });
  const r = await fetch(firmado.url, { method: "PUT", headers: firmado.headers, body: new Uint8Array(cuerpo) });
  if (!r.ok) {
    const txt = await r.text().catch(() => "");
    throw errorR2(txt.match(/<Code>([^<]+)<\/Code>/)?.[1] || String(r.status));
  }
  return urlPublica(key);
}
