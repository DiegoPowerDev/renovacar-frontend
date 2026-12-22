// Marketing: contenidos publicados y su resultado. La métrica que importa no son
// las vistas sino cuántos vehículos llegaron gracias a esas acciones (sección 24).
import type { FuenteLead } from "@/lib/leads";

export type TipoContenido = "VIDEO" | "REEL" | "FOTO" | "HISTORIA" | "PUBLICACION" | "CAMPANA" | "OTRO";

export const TIPO_CONTENIDO: Record<TipoContenido, { label: string; hex: string }> = {
  VIDEO: { label: "Video", hex: "#f43f5e" },
  REEL: { label: "Reel / short", hex: "#ec4899" },
  FOTO: { label: "Foto", hex: "#38bdf8" },
  HISTORIA: { label: "Historia", hex: "#a78bfa" },
  PUBLICACION: { label: "Publicación", hex: "#2dd4bf" },
  CAMPANA: { label: "Campaña", hex: "#f59e0b" },
  OTRO: { label: "Otro", hex: "#94a3b8" },
};
export const TIPOS_CONTENIDO = Object.keys(TIPO_CONTENIDO) as TipoContenido[];

/** dónde se publica: usa las mismas claves que la fuente de los leads, para cruzarlos */
export const PLATAFORMAS: FuenteLead[] = ["META_ADS", "FACEBOOK", "INSTAGRAM", "TIKTOK", "WHATSAPP", "ORGANICO", "OTRO"];
/** fuentes que cuentan como "Meta" (venta atribuida a Meta, ROAS) */
export const FUENTES_META: FuenteLead[] = ["META_ADS", "FACEBOOK", "INSTAGRAM"];

export type Contenido = {
  id: string;
  tipo: TipoContenido;
  plataforma: FuenteLead;
  titulo: string;
  enlace: string | null;
  fecha: Date;
  visualizaciones: number;
  interacciones: number;
  notas: string | null;
  porUid: string | null;
  porNombre: string;
  creadoEn: Date;
  actualizadoEn: Date | null;
};

const fecha = (v: unknown): Date | null => {
  const x = v as { toDate?: () => Date } | null;
  return x?.toDate ? x.toDate() : v instanceof Date ? v : null;
};
const num = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);

export function mapContenido(id: string, d: Record<string, unknown>): Contenido {
  const tipo = (TIPOS_CONTENIDO as string[]).includes(d.tipo as string) ? (d.tipo as TipoContenido) : "OTRO";
  const plataforma = (PLATAFORMAS as string[]).includes(d.plataforma as string) ? (d.plataforma as FuenteLead) : "OTRO";
  return {
    id,
    tipo,
    plataforma,
    titulo: String(d.titulo || ""),
    enlace: (d.enlace as string) || null,
    fecha: fecha(d.fecha) ?? new Date(),
    visualizaciones: num(d.visualizaciones),
    interacciones: num(d.interacciones),
    notas: (d.notas as string) || null,
    porUid: (d.porUid as string) || null,
    porNombre: String(d.porNombre || "—"),
    creadoEn: fecha(d.creadoEn) ?? new Date(),
    actualizadoEn: fecha(d.actualizadoEn),
  };
}
