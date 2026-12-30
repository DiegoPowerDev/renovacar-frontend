// src/stores/useAsistenteStore.ts
// Estado del chat del asistente y ciclo de herramientas:
// servidor (modelo) → llamadas → consultas al instante / acciones con confirmación → servidor…
// Cada vuelta queda guardada en el servidor (historial por usuario).
import { create } from "zustand";
import { collection, doc, getDoc, getDocs, orderBy, query, where, type Timestamp } from "firebase/firestore";
import { db } from "@/firebase/config";
import { useAuthStore } from "@/stores/useAuthStore";
import {
  ejecutarConsulta,
  esEscritura,
  prepararAccion,
  type Propuesta,
} from "@/lib/asistente/ejecutor";
import {
  COL_CONVERSACIONES,
  type LlamadaHerramienta,
  type MensajeGuardado,
  type PeticionAsistente,
  type RespuestaAsistente,
  type ResultadoHerramienta,
  type VistaAccion,
} from "@/lib/asistente/protocolo";

export type EstadoAccion = "pendiente" | "ejecutando" | "hecho" | "cancelado" | "error";

export type MensajeChat =
  | { id: string; tipo: "usuario"; texto: string }
  | { id: string; tipo: "asistente"; texto: string }
  | { id: string; tipo: "consulta"; nombre: string; ok: boolean; detalle?: string | null }
  | {
      id: string;
      tipo: "accion";
      llamadaId: string;
      nombre: string;
      propuesta: Omit<Propuesta, "ejecutar">;
      estado: EstadoAccion;
      detalle?: string | null;
    }
  | { id: string; tipo: "error"; texto: string };

export type VistaPanel = "chat" | "historial";

/** máximo de idas y vueltas con herramientas por cada mensaje del usuario */
const MAX_VUELTAS = 8;

let seq = 0;
const nid = () => `m${Date.now().toString(36)}${(seq++).toString(36)}`;

// Fuera del estado (no serializable): ejecutores de las acciones pendientes
const ejecutores = new Map<string, () => Promise<unknown>>();

type Lote = {
  /** resultados ya listos de la vuelta actual */
  resultados: ResultadoHerramienta[];
  /** tarjetas de las acciones (para el historial) */
  vistas: Record<string, VistaAccion>;
  /** ids de llamadas que esperan confirmación */
  esperando: Set<string>;
  vuelta: number;
};

type AsistenteState = {
  abierto: boolean;
  vista: VistaPanel;
  mensajes: MensajeChat[];
  pensando: boolean;
  cargando: boolean;
  modelo: string | null;
  conversacionId: string | null;
  /** conversación de otro usuario abierta por el superadmin */
  soloLectura: { nombre: string } | null;
  _lote: Lote | null;
  /** uid de la sesión que abrió el chat (se limpia al cambiar de usuario) */
  _uid: string | null;
  /** cambia al empezar/abrir otra conversación: descarta respuestas viejas */
  _epoca: number;
  /** uid para el que ya se restauró la última conversación al abrir */
  _restaurado: string | null;

  abrir: () => void;
  cerrar: () => void;
  alternar: () => void;
  verHistorial: (v: boolean) => void;
  nueva: () => void;
  abrirConversacion: (id: string) => Promise<void>;
  enviar: (texto: string) => Promise<void>;
  confirmar: (mensajeId: string) => Promise<void>;
  cancelar: (mensajeId: string) => void;
};

class ErrorServidor extends Error {
  constructor(
    message: string,
    public conversacionId: string | null,
  ) {
    super(message);
  }
}

async function llamarServidor(p: PeticionAsistente): Promise<RespuestaAsistente> {
  const user = useAuthStore.getState().user;
  if (!user) throw new Error("Sesión expirada. Vuelve a iniciar sesión.");
  const token = await user.getIdToken();
  const res = await fetch("/api/asistente", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
    body: JSON.stringify(p),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ErrorServidor(data?.error || `Error ${res.status}`, data?.conversacionId ?? null);
  return data as RespuestaAsistente;
}

/** Mensaje guardado → mensaje del chat */
function aChat(id: string, m: MensajeGuardado): MensajeChat {
  if (m.tipo === "accion") {
    return {
      id,
      tipo: "accion",
      llamadaId: id,
      nombre: m.nombre,
      propuesta: {
        titulo: m.propuesta?.titulo ?? "Acción",
        lineas: m.propuesta?.lineas ?? [],
        avisos: m.propuesta?.avisos ?? [],
        tono: (m.propuesta?.tono as Propuesta["tono"]) || "emerald",
      },
      estado: m.estado,
      detalle: m.detalle ?? null,
    };
  }
  return { ...m, id } as MensajeChat;
}

export const useAsistenteStore = create<AsistenteState>((set, get) => {
  const agregar = (m: MensajeChat) => set((s) => ({ mensajes: [...s.mensajes, m] }));
  const actualizar = (id: string, cambios: Partial<MensajeChat>) =>
    set((s) => ({
      mensajes: s.mensajes.map((m) => (m.id === id ? ({ ...m, ...cambios } as MensajeChat) : m)),
    }));

  /** Una ida al servidor; procesa las llamadas que devuelva */
  async function turno(p: Omit<PeticionAsistente, "conversacionId">, vuelta: number) {
    const epoca = get()._epoca;
    set({ pensando: true });
    try {
      const r = await llamarServidor({ ...p, conversacionId: get().conversacionId });
      if (get()._epoca !== epoca) return; // cambió la conversación mientras esperaba
      set({ conversacionId: r.conversacionId, modelo: r.modelo });
      if (r.texto) agregar({ id: nid(), tipo: "asistente", texto: r.texto });
      if (r.llamadas.length) await procesarLlamadas(r.llamadas, vuelta);
      else if (!r.texto) agregar({ id: nid(), tipo: "asistente", texto: "…" });
    } catch (err) {
      if (get()._epoca !== epoca) return;
      if (err instanceof ErrorServidor && err.conversacionId) set({ conversacionId: err.conversacionId });
      agregar({ id: nid(), tipo: "error", texto: err instanceof Error ? err.message : String(err) });
    } finally {
      if (get()._epoca === epoca && !get()._lote) set({ pensando: false });
    }
  }

  async function procesarLlamadas(llamadas: LlamadaHerramienta[], vuelta: number) {
    const lote: Lote = { resultados: [], vistas: {}, esperando: new Set(), vuelta };

    for (const l of llamadas) {
      if (!esEscritura(l.nombre)) {
        const resultado = await ejecutarConsulta(l.nombre, l.args);
        const err = (resultado as { error?: string })?.error;
        agregar({ id: nid(), tipo: "consulta", nombre: l.nombre, ok: !err, detalle: err });
        lote.resultados.push({ id: l.id, nombre: l.nombre, resultado });
        continue;
      }
      try {
        const prop = await prepararAccion(l.nombre, l.args);
        const id = nid();
        ejecutores.set(id, prop.ejecutar);
        const { ejecutar: _omit, ...propuesta } = prop;
        void _omit;
        agregar({ id, tipo: "accion", llamadaId: l.id, nombre: l.nombre, propuesta, estado: "pendiente" });
        lote.vistas[l.id] = propuesta;
        lote.esperando.add(l.id);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        // sin tarjeta: el modelo recibe el motivo y lo explica o pregunta
        agregar({ id: nid(), tipo: "consulta", nombre: l.nombre, ok: false, detalle: msg });
        lote.resultados.push({ id: l.id, nombre: l.nombre, resultado: { error: msg } });
      }
    }

    if (lote.esperando.size) {
      set({ _lote: lote, pensando: false });
      return;
    }
    await continuar(lote);
  }

  async function continuar(lote: Lote) {
    set({ _lote: null });
    if (lote.vuelta + 1 >= MAX_VUELTAS) {
      agregar({
        id: nid(),
        tipo: "error",
        texto: "El asistente hizo demasiadas consultas seguidas. Intenta con una pregunta más concreta.",
      });
      set({ pensando: false });
      return;
    }
    await turno({ resultados: lote.resultados, vistas: lote.vistas }, lote.vuelta + 1);
  }

  async function resolverLlamada(llamadaId: string, nombre: string, resultado: unknown) {
    const lote = get()._lote;
    if (!lote || !lote.esperando.has(llamadaId)) return;
    lote.resultados.push({ id: llamadaId, nombre, resultado });
    lote.esperando.delete(llamadaId);
    if (lote.esperando.size === 0) {
      set({ pensando: true });
      await continuar(lote);
    }
  }

  /** Abre la conversación propia más reciente (si hay) */
  async function restaurarUltima(uid: string) {
    const epoca = get()._epoca;
    set({ cargando: true });
    try {
      const snap = await getDocs(query(collection(db, COL_CONVERSACIONES), where("uid", "==", uid)));
      const ms = (v: unknown) => (v as Timestamp | undefined)?.toMillis?.() ?? 0;
      const ultima = snap.docs
        .map((d) => ({ id: d.id, t: ms(d.data().actualizadoEn) }))
        .sort((a, b) => b.t - a.t)[0];
      // si mientras tanto empezó a escribir o abrió otra, no la pisa
      const s = get();
      if (s._epoca !== epoca || s.mensajes.length || s.conversacionId) {
        if (s._epoca === epoca) set({ cargando: false });
        return;
      }
      if (ultima) await get().abrirConversacion(ultima.id);
      else set({ cargando: false });
    } catch {
      if (get()._epoca === epoca) set({ cargando: false });
    }
  }

  return {
    abierto: false,
    vista: "chat",
    mensajes: [],
    pensando: false,
    cargando: false,
    modelo: null,
    conversacionId: null,
    soloLectura: null,
    _lote: null,
    _uid: null,
    _epoca: 0,
    _restaurado: null,

    abrir: () => {
      const uid = useAuthStore.getState().user?.uid ?? null;
      if (get()._uid !== uid) get().nueva();
      set({ abierto: true, _uid: uid });
      // Primera apertura de la sesión: retoma la última conversación.
      // Una conversación nueva solo se empieza con el botón «Nueva conversación».
      if (uid && get()._restaurado !== uid) {
        set({ _restaurado: uid });
        const s = get();
        if (!s.conversacionId && !s.mensajes.length) void restaurarUltima(uid);
      }
    },
    cerrar: () => set({ abierto: false }),
    alternar: () => (get().abierto ? get().cerrar() : get().abrir()),
    verHistorial: (v) => set({ vista: v ? "historial" : "chat" }),

    nueva: () => {
      ejecutores.clear();
      set((s) => ({
        mensajes: [],
        pensando: false,
        cargando: false,
        conversacionId: null,
        soloLectura: null,
        vista: "chat",
        _lote: null,
        _uid: useAuthStore.getState().user?.uid ?? null,
        _epoca: s._epoca + 1,
      }));
    },

    abrirConversacion: async (id) => {
      get().nueva();
      const epoca = get()._epoca;
      set({ cargando: true, conversacionId: id });
      try {
        const ref = doc(db, COL_CONVERSACIONES, id);
        const [conv, msgs] = await Promise.all([
          getDoc(ref),
          getDocs(query(collection(ref, "mensajes"), orderBy("n", "asc"))),
        ]);
        if (get()._epoca !== epoca) return;
        if (!conv.exists()) throw new Error("La conversación no existe");
        const d = conv.data();
        const mio = d.uid === useAuthStore.getState().user?.uid;
        set({
          mensajes: msgs.docs.map((m) => aChat(m.id, m.data() as MensajeGuardado)),
          modelo: (d.modelo as string) ?? null,
          soloLectura: mio ? null : { nombre: (d.usuarioNombre as string) || "otro usuario" },
          cargando: false,
        });
      } catch (err) {
        if (get()._epoca !== epoca) return;
        set({ cargando: false, conversacionId: null });
        agregar({ id: nid(), tipo: "error", texto: err instanceof Error ? err.message : String(err) });
      }
    },

    enviar: async (texto) => {
      const t = texto.trim();
      if (!t || get().pensando || get()._lote || get().soloLectura || get().cargando) return;
      agregar({ id: nid(), tipo: "usuario", texto: t });
      await turno({ mensaje: t }, 0);
    },

    confirmar: async (mensajeId) => {
      const m = get().mensajes.find((x) => x.id === mensajeId);
      const fn = ejecutores.get(mensajeId);
      if (!m || m.tipo !== "accion" || m.estado !== "pendiente" || !fn) return;
      actualizar(mensajeId, { estado: "ejecutando" });
      let resultado: unknown;
      try {
        const r = await fn();
        actualizar(mensajeId, { estado: "hecho" });
        // Explícito para el modelo: ya se confirmó y guardó; no debe volver a pedirlo
        resultado = {
          confirmado_y_guardado: true,
          mensaje: "El usuario confirmó la tarjeta y la acción ya se guardó. No pidas confirmación; informa lo hecho.",
          ...(r && typeof r === "object" && !Array.isArray(r) ? r : { resultado: r }),
        };
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        actualizar(mensajeId, { estado: "error", detalle: msg });
        resultado = { error: msg };
      }
      ejecutores.delete(mensajeId);
      await resolverLlamada(m.llamadaId, m.nombre, resultado);
    },

    cancelar: (mensajeId) => {
      const m = get().mensajes.find((x) => x.id === mensajeId);
      if (!m || m.tipo !== "accion" || m.estado !== "pendiente") return;
      actualizar(mensajeId, { estado: "cancelado" });
      ejecutores.delete(mensajeId);
      void resolverLlamada(m.llamadaId, m.nombre, {
        cancelado: true,
        mensaje: "El usuario canceló esta acción. No se guardó nada.",
      });
    },
  };
});
