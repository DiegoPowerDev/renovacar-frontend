// src/lib/asistente/protocolo.ts
// Contrato entre el chat (navegador) y /api/asistente.
// El historial del modelo vive en el servidor (Firestore, por usuario):
// el navegador solo envía lo nuevo y el id de la conversación.

export type LlamadaHerramienta = {
  id: string;
  nombre: string;
  args: Record<string, unknown>;
};

export type ResultadoHerramienta = {
  id: string;
  nombre: string;
  /** dato devuelto por la herramienta, o { error } / { cancelado } */
  resultado: unknown;
};

/** Tarjeta que vio el usuario al confirmar o cancelar una acción (para el historial) */
export type VistaAccion = {
  titulo: string;
  lineas: { etiqueta: string; valor: string }[];
  avisos: string[];
  tono: string;
};

export type PeticionAsistente = {
  /** null/ausente = conversación nueva */
  conversacionId?: string | null;
  /** nuevo mensaje del usuario */
  mensaje?: string;
  /** respuestas a las llamadas de la vuelta anterior */
  resultados?: ResultadoHerramienta[];
  /** tarjetas de las acciones resueltas, por id de llamada */
  vistas?: Record<string, VistaAccion>;
};

export type RespuestaAsistente = {
  conversacionId: string;
  texto: string;
  llamadas: LlamadaHerramienta[];
  modelo: string;
};

// ---------- historial guardado ----------
export type EstadoAccionGuardada = "hecho" | "cancelado" | "error";

export type MensajeGuardado =
  | { tipo: "usuario"; texto: string }
  | { tipo: "asistente"; texto: string }
  | { tipo: "consulta"; nombre: string; ok: boolean; detalle?: string | null }
  | {
      tipo: "accion";
      nombre: string;
      propuesta: VistaAccion;
      estado: EstadoAccionGuardada;
      detalle?: string | null;
    }
  | { tipo: "error"; texto: string };

export const COL_CONVERSACIONES = "conversacionesIA";
export const COL_ACCIONES_IA = "accionesIA";
