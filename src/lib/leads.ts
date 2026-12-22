// src/lib/leads.ts
// Módulo comercial: el lead recorre el embudo hasta que su vehículo ingresa
// al taller (o se pierde, con motivo obligatorio). Lógica pura.

export type EstadoLead =
  | "NUEVO"
  | "CONTACTADO"
  | "RESPONDIO"
  | "DIAGNOSTICO_AGENDADO"
  | "DIAGNOSTICO_REALIZADO"
  | "COTIZACION_ENVIADA"
  | "SEGUIMIENTO"
  | "GANADO"
  | "VEHICULO_INGRESADO"
  | "PERDIDO";

/** Orden del embudo (PERDIDO va aparte) */
export const ESTADOS_EMBUDO: EstadoLead[] = [
  "NUEVO",
  "CONTACTADO",
  "RESPONDIO",
  "DIAGNOSTICO_AGENDADO",
  "DIAGNOSTICO_REALIZADO",
  "COTIZACION_ENVIADA",
  "SEGUIMIENTO",
  "GANADO",
  "VEHICULO_INGRESADO",
];

export const ESTADO_LEAD: Record<EstadoLead, { label: string; hex: string; corto: string }> = {
  NUEVO: { label: "Nuevo", corto: "Nuevo", hex: "#38bdf8" },
  CONTACTADO: { label: "Contactado", corto: "Contactado", hex: "#60a5fa" },
  RESPONDIO: { label: "Respondió", corto: "Respondió", hex: "#818cf8" },
  DIAGNOSTICO_AGENDADO: { label: "Diagnóstico agendado", corto: "Diag. agendado", hex: "#a78bfa" },
  DIAGNOSTICO_REALIZADO: { label: "Diagnóstico realizado", corto: "Diag. realizado", hex: "#c084fc" },
  COTIZACION_ENVIADA: { label: "Cotización enviada", corto: "Cotizado", hex: "#f59e0b" },
  SEGUIMIENTO: { label: "Seguimiento", corto: "Seguimiento", hex: "#fb923c" },
  GANADO: { label: "Ganado", corto: "Ganado", hex: "#34d399" },
  VEHICULO_INGRESADO: { label: "Vehículo ingresado", corto: "Ingresado", hex: "#10b981" },
  PERDIDO: { label: "Perdido", corto: "Perdido", hex: "#f43f5e" },
};

export const ES_CERRADO = (e: EstadoLead) => e === "VEHICULO_INGRESADO" || e === "PERDIDO";

export type FuenteLead =
  | "META_ADS"
  | "FACEBOOK"
  | "INSTAGRAM"
  | "TIKTOK"
  | "WHATSAPP"
  | "REFERIDO"
  | "ORGANICO"
  | "OTRO";

export const FUENTE_LEAD: Record<FuenteLead, { label: string; hex: string }> = {
  META_ADS: { label: "Meta Ads", hex: "#3b82f6" },
  FACEBOOK: { label: "Facebook", hex: "#60a5fa" },
  INSTAGRAM: { label: "Instagram", hex: "#e879f9" },
  TIKTOK: { label: "TikTok", hex: "#22d3ee" },
  WHATSAPP: { label: "WhatsApp", hex: "#34d399" },
  REFERIDO: { label: "Referido", hex: "#f59e0b" },
  ORGANICO: { label: "Orgánico", hex: "#a3e635" },
  OTRO: { label: "Otro", hex: "#94a3b8" },
};
export const FUENTES = Object.keys(FUENTE_LEAD) as FuenteLead[];

export type MotivoPerdida = "PRECIO" | "NO_RESPONDIO" | "COMPETENCIA" | "POSTERGO" | "NO_REQUIERE" | "OTRO";
export const MOTIVO_PERDIDA: Record<MotivoPerdida, string> = {
  PRECIO: "Precio",
  NO_RESPONDIO: "No respondió",
  COMPETENCIA: "Eligió competencia",
  POSTERGO: "Postergó",
  NO_REQUIERE: "No requiere servicio",
  OTRO: "Otro",
};

export type TipoInteraccion = "LLAMADA" | "WHATSAPP" | "MENSAJE" | "VISITA" | "SEGUIMIENTO" | "NOTA" | "ESTADO";
export const INTERACCION: Record<TipoInteraccion, { label: string; verbo: string }> = {
  LLAMADA: { label: "Llamada", verbo: "Llamó" },
  WHATSAPP: { label: "WhatsApp", verbo: "Escribió por WhatsApp" },
  MENSAJE: { label: "Mensaje / redes", verbo: "Respondió por redes" },
  VISITA: { label: "Visita", verbo: "Atendió visita" },
  SEGUIMIENTO: { label: "Seguimiento", verbo: "Hizo seguimiento" },
  NOTA: { label: "Nota", verbo: "Anotó" },
  ESTADO: { label: "Cambio de estado", verbo: "Cambió el estado" },
};
/** Interacciones que el cliente puede elegir al registrar contacto */
export const TIPOS_CONTACTO: TipoInteraccion[] = ["LLAMADA", "WHATSAPP", "MENSAJE", "VISITA", "SEGUIMIENTO", "NOTA"];

export type Lead = {
  id: string;
  numero: string;
  nombre: string;
  telefono: string | null;
  placa: string | null;
  marca: string | null;
  modelo: string | null;
  servicio: string | null;
  fuente: FuenteLead;
  responsableUid: string | null;
  responsableNombre: string | null;
  estado: EstadoLead;
  notas: string | null;
  /** cita de diagnóstico */
  diagnosticoFecha: Date | null;
  /** monto de la cotización enviada */
  montoCotizado: number | null;
  /** próximo seguimiento acordado */
  proximoSeguimiento: Date | null;
  motivoPerdida: MotivoPerdida | null;
  detallePerdida: string | null;
  clienteId: string | null;
  ordenNumero: string | null;
  /** fecha en que llegó a cada estado (para tasas y tiempos) */
  hitos: Partial<Record<EstadoLead, Date>>;
  contactos: number;
  llamadas: number;
  seguimientos: number;
  ultimoContacto: Date | null;
  creadoPorNombre: string | null;
  creadoEn: Date;
  actualizadoEn: Date | null;
};

export type Interaccion = {
  id: string;
  tipo: TipoInteraccion;
  nota: string | null;
  estadoAntes: EstadoLead | null;
  estadoDespues: EstadoLead | null;
  porUid: string | null;
  porNombre: string | null;
  fecha: Date;
};

const HORA = 3_600_000;
const DIA = 24 * HORA;

/** Horas sin contactar a un lead nuevo antes de alertar */
export const ALERTA_SIN_CONTACTO_H = 24;
/** Días sin seguimiento a una cotización enviada antes de alertar */
export const ALERTA_COTIZACION_DIAS = 3;

export type AlertaLead = { tipo: "SIN_CONTACTO" | "COTIZACION_SIN_SEGUIMIENTO" | "SEGUIMIENTO_VENCIDO" | "DIAGNOSTICO_HOY"; texto: string; hex: string };

/** Alertas de un lead activo (vacío si está bien) */
export function alertasLead(l: Lead, ahora = Date.now()): AlertaLead[] {
  if (ES_CERRADO(l.estado)) return [];
  const out: AlertaLead[] = [];
  if (l.estado === "NUEVO" && ahora - l.creadoEn.getTime() > ALERTA_SIN_CONTACTO_H * HORA) {
    const h = Math.floor((ahora - l.creadoEn.getTime()) / HORA);
    out.push({ tipo: "SIN_CONTACTO", texto: `Sin contactar hace ${h >= 48 ? `${Math.floor(h / 24)} días` : `${h} h`}`, hex: "#f43f5e" });
  }
  if (l.estado === "COTIZACION_ENVIADA" || l.estado === "SEGUIMIENTO") {
    const ref = Math.max(l.ultimoContacto?.getTime() ?? 0, l.hitos.COTIZACION_ENVIADA?.getTime() ?? 0);
    if (ref && ahora - ref > ALERTA_COTIZACION_DIAS * DIA) {
      out.push({ tipo: "COTIZACION_SIN_SEGUIMIENTO", texto: `Cotización sin seguimiento hace ${Math.floor((ahora - ref) / DIA)} días`, hex: "#f59e0b" });
    }
  }
  if (l.proximoSeguimiento && l.proximoSeguimiento.getTime() < ahora - HORA) {
    out.push({ tipo: "SEGUIMIENTO_VENCIDO", texto: "Seguimiento acordado vencido", hex: "#fb923c" });
  }
  if (l.estado === "DIAGNOSTICO_AGENDADO" && l.diagnosticoFecha) {
    const d = l.diagnosticoFecha;
    const hoy = new Date(ahora);
    if (d.toDateString() === hoy.toDateString()) {
      out.push({ tipo: "DIAGNOSTICO_HOY", texto: `Diagnóstico hoy ${d.toLocaleTimeString("es-PE", { hour: "2-digit", minute: "2-digit" })}`, hex: "#a78bfa" });
    }
  }
  return out;
}

/** ¿El lead llegó (alguna vez) a este estado o más allá? */
export function alcanzo(l: Lead, e: EstadoLead): boolean {
  if (l.hitos[e]) return true;
  const i = ESTADOS_EMBUDO.indexOf(e);
  const j = ESTADOS_EMBUDO.indexOf(l.estado);
  return i >= 0 && j >= i;
}

export type PasoEmbudo = { id: string; label: string; n: number; tasa: number | null; hex: string };

/** Embudo: Leads → Contactados → Diagnósticos → Cotizaciones → Ventas → Ingresados */
export function embudo(leads: Lead[]): PasoEmbudo[] {
  const pasos: { id: string; label: string; e: EstadoLead | null; hex: string }[] = [
    { id: "LEADS", label: "Leads", e: null, hex: "#38bdf8" },
    { id: "CONTACTADOS", label: "Contactados", e: "CONTACTADO", hex: "#60a5fa" },
    { id: "DIAGNOSTICOS", label: "Diagnósticos", e: "DIAGNOSTICO_REALIZADO", hex: "#a78bfa" },
    { id: "COTIZACIONES", label: "Cotizaciones", e: "COTIZACION_ENVIADA", hex: "#f59e0b" },
    { id: "VENTAS", label: "Ventas", e: "GANADO", hex: "#34d399" },
    { id: "INGRESADOS", label: "Vehículos ingresados", e: "VEHICULO_INGRESADO", hex: "#10b981" },
  ];
  let previo: number | null = null;
  return pasos.map((p) => {
    const n = p.e ? leads.filter((l) => alcanzo(l, p.e!)).length : leads.length;
    const tasa = previo == null ? null : previo > 0 ? n / previo : 0;
    previo = n;
    return { id: p.id, label: p.label, n, tasa, hex: p.hex };
  });
}

export function normalizarTelefono(t: string | null | undefined) {
  const d = (t ?? "").replace(/\D/g, "");
  return d.length > 9 && d.startsWith("51") ? d.slice(2) : d;
}

export function enlaceWhatsApp(t: string | null | undefined, texto?: string) {
  const d = normalizarTelefono(t);
  if (!d) return null;
  const num = d.length === 9 ? `51${d}` : d;
  return `https://wa.me/${num}${texto ? `?text=${encodeURIComponent(texto)}` : ""}`;
}
