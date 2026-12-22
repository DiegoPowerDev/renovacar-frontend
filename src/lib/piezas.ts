// src/lib/piezas.ts
// Piezas de carrocería que se pueden trabajar. La geometría (vista superior,
// lienzo 200×420, frente arriba) la usa el diagrama clicable del registro.
import type { Area } from "@/lib/flujo";

export type PiezaId =
  | "PARACHOQUES_DEL"
  | "CAPO"
  | "GUARDAFANGO_DI"
  | "GUARDAFANGO_DD"
  | "PARABRISAS"
  | "PUERTA_DI"
  | "PUERTA_DD"
  | "TECHO"
  | "PUERTA_TI"
  | "PUERTA_TD"
  | "LUNETA"
  | "LATERAL_TI"
  | "LATERAL_TD"
  | "MALETERA"
  | "PARACHOQUES_TRAS"
  | "ESPEJO_I"
  | "ESPEJO_D";

/** Trabajos que se marcan por pieza en el diagrama */
export const TRABAJOS_PIEZA: Area[] = ["PLANCHADO", "PINTURA"];

export type PiezaTrabajo = {
  id: PiezaId;
  nombre: string;
  trabajos: Area[];
  nota?: string | null;
};

type Forma = { d: string; label: { x: number; y: number } };

export const PIEZAS: Record<PiezaId, { nombre: string; corto: string; forma: Forma }> = {
  PARACHOQUES_DEL: { nombre: "Parachoques delantero", corto: "Parach. del.", forma: { d: "M40 18 Q100 2 160 18 L164 40 L36 40 Z", label: { x: 100, y: 28 } } },
  CAPO: { nombre: "Capó", corto: "Capó", forma: { d: "M44 44 L156 44 L150 112 L50 112 Z", label: { x: 100, y: 80 } } },
  GUARDAFANGO_DI: { nombre: "Guardafango delantero izq.", corto: "Guardaf. izq.", forma: { d: "M32 44 L42 44 L48 112 L28 120 L24 60 Z", label: { x: 35, y: 84 } } },
  GUARDAFANGO_DD: { nombre: "Guardafango delantero der.", corto: "Guardaf. der.", forma: { d: "M168 44 L158 44 L152 112 L172 120 L176 60 Z", label: { x: 165, y: 84 } } },
  PARABRISAS: { nombre: "Parabrisas", corto: "Parabrisas", forma: { d: "M52 116 L148 116 L140 150 L60 150 Z", label: { x: 100, y: 135 } } },
  PUERTA_DI: { nombre: "Puerta delantera izq.", corto: "Puerta DI", forma: { d: "M28 124 L50 116 L56 150 L56 214 L28 214 Z", label: { x: 41, y: 172 } } },
  PUERTA_DD: { nombre: "Puerta delantera der.", corto: "Puerta DD", forma: { d: "M172 124 L150 116 L144 150 L144 214 L172 214 Z", label: { x: 159, y: 172 } } },
  TECHO: { nombre: "Techo", corto: "Techo", forma: { d: "M62 154 L138 154 L138 282 L62 282 Z", label: { x: 100, y: 218 } } },
  PUERTA_TI: { nombre: "Puerta trasera izq.", corto: "Puerta TI", forma: { d: "M28 218 L56 218 L56 290 L30 296 Z", label: { x: 42, y: 255 } } },
  PUERTA_TD: { nombre: "Puerta trasera der.", corto: "Puerta TD", forma: { d: "M172 218 L144 218 L144 290 L170 296 Z", label: { x: 158, y: 255 } } },
  LUNETA: { nombre: "Luneta (vidrio trasero)", corto: "Luneta", forma: { d: "M62 286 L138 286 L146 314 L54 314 Z", label: { x: 100, y: 301 } } },
  LATERAL_TI: { nombre: "Lateral trasero izq.", corto: "Lateral izq.", forma: { d: "M30 300 L56 294 L50 318 L48 376 L30 368 Z", label: { x: 40, y: 340 } } },
  LATERAL_TD: { nombre: "Lateral trasero der.", corto: "Lateral der.", forma: { d: "M170 300 L144 294 L150 318 L152 376 L170 368 Z", label: { x: 160, y: 340 } } },
  MALETERA: { nombre: "Maletera", corto: "Maletera", forma: { d: "M54 318 L146 318 L150 376 L50 376 Z", label: { x: 100, y: 348 } } },
  PARACHOQUES_TRAS: { nombre: "Parachoques trasero", corto: "Parach. tras.", forma: { d: "M36 380 L164 380 L160 402 Q100 416 40 402 Z", label: { x: 100, y: 394 } } },
  ESPEJO_I: { nombre: "Espejo izquierdo", corto: "Espejo", forma: { d: "M10 122 L26 126 L26 140 L8 136 Z", label: { x: 17, y: 131 } } },
  ESPEJO_D: { nombre: "Espejo derecho", corto: "Espejo", forma: { d: "M190 122 L174 126 L174 140 L192 136 Z", label: { x: 183, y: 131 } } },
};

export const PIEZA_IDS = Object.keys(PIEZAS) as PiezaId[];

export function normalizarPiezas(raw: unknown): PiezaTrabajo[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((p): p is Record<string, unknown> => !!p && typeof p === "object")
    .filter((p) => typeof p.id === "string" && p.id in PIEZAS)
    .map((p) => ({
      id: p.id as PiezaId,
      nombre: (p.nombre as string) || PIEZAS[p.id as PiezaId].nombre,
      trabajos: Array.isArray(p.trabajos)
        ? (p.trabajos as Area[]).filter((a) => ["MECANICA", ...TRABAJOS_PIEZA].includes(a))
        : [],
      nota: (p.nota as string) || null,
    }));
}

/** Material asignado al vehículo al registrarlo */
export type MaterialAsignado = {
  materialId: string;
  nombre: string;
  unidad: string;
  cantidad: number;
  tecnicoUid?: string | null;
  tecnicoNombre?: string | null;
};

export function normalizarMaterialesAsignados(raw: unknown): MaterialAsignado[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((m): m is Record<string, unknown> => !!m && typeof m === "object")
    .map((m) => ({
      materialId: (m.materialId as string) || "",
      nombre: (m.nombre as string) || "",
      unidad: (m.unidad as string) || "",
      cantidad: Number(m.cantidad) || 0,
      tecnicoUid: (m.tecnicoUid as string) || null,
      tecnicoNombre: (m.tecnicoNombre as string) || null,
    }));
}
