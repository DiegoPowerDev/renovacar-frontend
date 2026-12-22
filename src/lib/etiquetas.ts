// src/lib/etiquetas.ts
// Nombres legibles para los valores internos (estados, métodos, tipos).
// La UI nunca debe mostrar "EN_PROCESO": usa siempre estas funciones.

export const ESTADO_OT_LABEL: Record<string, string> = {
  BORRADOR: "Borrador",
  COTIZADA: "Cotizada",
  EN_PROCESO: "En proceso",
  CONTROL_CALIDAD: "Control de calidad",
  LISTO: "Listo para entregar",
  ENTREGADO: "Entregado",
  CANCELADA: "Cancelada",
};

export const ESTADO_COTIZACION_LABEL: Record<string, string> = {
  BORRADOR: "Borrador",
  ENVIADA: "Enviada",
  ACEPTADA: "Aceptada",
  RECHAZADA: "Rechazada",
};

/** Etapas de producción (plantillas antiguas) */
export const ESTADO_ETAPA_LABEL: Record<string, string> = {
  PENDIENTE: "Pendiente",
  EN_PROCESO: "En proceso",
  PAUSADO: "Pausado",
  TERMINADO: "Terminado",
};

export const METODO_PAGO_LABEL: Record<string, string> = {
  EFECTIVO: "Efectivo",
  YAPE: "Yape",
  PLIN: "Plin",
  TRANSFERENCIA: "Transferencia",
  TARJETA: "Tarjeta",
  OTRO: "Otro",
};

export const TIPO_MOVIMIENTO_LABEL: Record<string, string> = {
  ENTRADA: "Entrada",
  SALIDA: "Salida",
  AJUSTE: "Ajuste",
};

export const NIVEL_STOCK_LABEL: Record<string, string> = {
  AGOTADO: "Agotado",
  CRITICO: "Crítico",
  BAJO: "Bajo",
  OK: "Normal",
};

/** Último recurso para valores sin traducción: "EN_PROCESO" → "En proceso" */
export function humanizar(v: string | null | undefined): string {
  if (!v) return "—";
  const t = String(v).replace(/_/g, " ").toLowerCase().trim();
  return t.charAt(0).toUpperCase() + t.slice(1);
}

const de = (mapa: Record<string, string>) => (v: string | null | undefined) =>
  (v && mapa[v]) || humanizar(v);

export const estadoOT = de(ESTADO_OT_LABEL);
export const estadoCotizacion = de(ESTADO_COTIZACION_LABEL);
export const estadoEtapa = de(ESTADO_ETAPA_LABEL);
export const metodoPago = de(METODO_PAGO_LABEL);
export const tipoMovimiento = de(TIPO_MOVIMIENTO_LABEL);
export const nivelStockLabel = de(NIVEL_STOCK_LABEL);

export const METODOS_PAGO = Object.keys(METODO_PAGO_LABEL);
