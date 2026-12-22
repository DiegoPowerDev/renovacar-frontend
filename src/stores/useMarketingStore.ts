// Contenidos de marketing (Giorgia) y entregas de material (para la actividad
// por persona). Se suscribe al abrir la pantalla de Marketing.
import { create } from "zustand";
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  Timestamp,
  updateDoc,
  type Unsubscribe,
} from "firebase/firestore";
import { db } from "@/firebase/config";
import { actorActual } from "@/lib/actividad";
import { auditar, cambio, diferencias } from "@/lib/auditoria";
import { FUENTE_LEAD, type FuenteLead } from "@/lib/leads";
import { TIPO_CONTENIDO, mapContenido, type Contenido, type TipoContenido } from "@/lib/marketing";
import { COL_ENTREGAS } from "@/stores/useAlmacenStore";
import { mapEntrega, type EntregaMaterial } from "@/stores/usePersonalStore";

export const COL_CONTENIDOS = "contenidosMarketing";

export type ContenidoInput = {
  tipo: TipoContenido;
  plataforma: FuenteLead;
  titulo: string;
  enlace?: string | null;
  fecha: Date;
  visualizaciones?: number;
  interacciones?: number;
  notas?: string | null;
};

const ETIQUETAS: Record<string, string> = {
  tipo: "Tipo",
  plataforma: "Plataforma",
  titulo: "Título",
  enlace: "Enlace",
  fecha: "Fecha",
  visualizaciones: "Visualizaciones",
  interacciones: "Interacciones",
  notas: "Notas",
};

type State = {
  contenidos: Contenido[];
  entregas: EntregaMaterial[];
  cargando: boolean;
  error: string | null;
  _unsubs: Unsubscribe[];
  subscribe: () => void;
  unsubscribe: () => void;
  crear: (input: ContenidoInput) => Promise<void>;
  editar: (id: string, input: Partial<ContenidoInput>) => Promise<void>;
  eliminar: (id: string) => Promise<void>;
};

function limpiar(input: Partial<ContenidoInput>) {
  const out: Record<string, unknown> = {};
  if (input.tipo !== undefined) out.tipo = input.tipo;
  if (input.plataforma !== undefined) out.plataforma = input.plataforma;
  if (input.titulo !== undefined) {
    if (!input.titulo.trim()) throw new Error("Escribe un título o descripción corta");
    out.titulo = input.titulo.trim();
  }
  if (input.enlace !== undefined) {
    const e = input.enlace?.trim() || null;
    if (e && !/^https?:\/\//i.test(e)) throw new Error("El enlace debe empezar con http:// o https://");
    out.enlace = e;
  }
  if (input.fecha !== undefined) out.fecha = Timestamp.fromDate(input.fecha);
  for (const k of ["visualizaciones", "interacciones"] as const)
    if (input[k] !== undefined) {
      const n = Math.round(Number(input[k]) || 0);
      if (n < 0) throw new Error("Las métricas no pueden ser negativas");
      out[k] = n;
    }
  if (input.notas !== undefined) out.notas = input.notas?.trim() || null;
  return out;
}

const legible = (c: Partial<Contenido> | Record<string, unknown>) => {
  const x = { ...c } as Record<string, unknown>;
  if (x.tipo) x.tipo = TIPO_CONTENIDO[x.tipo as TipoContenido]?.label ?? x.tipo;
  if (x.plataforma) x.plataforma = FUENTE_LEAD[x.plataforma as FuenteLead]?.label ?? x.plataforma;
  if (x.fecha instanceof Timestamp) x.fecha = x.fecha.toDate();
  return x;
};

export const useMarketingStore = create<State>((set, get) => ({
  contenidos: [],
  entregas: [],
  cargando: false,
  error: null,
  _unsubs: [],

  subscribe: () => {
    if (get()._unsubs.length) return;
    set({ cargando: true, error: null });
    const u1 = onSnapshot(
      query(collection(db, COL_CONTENIDOS), orderBy("fecha", "desc"), limit(1000)),
      (snap) => set({ contenidos: snap.docs.map((d) => mapContenido(d.id, d.data())), cargando: false }),
      (e) => set({ error: e.message, cargando: false }),
    );
    // entregas de material (actividad por persona); si no tiene permiso, queda vacío
    const u2 = onSnapshot(
      query(collection(db, COL_ENTREGAS), orderBy("fecha", "desc"), limit(1000)),
      (snap) => set({ entregas: snap.docs.map((d) => mapEntrega(d.id, d.data() as Record<string, unknown>)) }),
      () => set({ entregas: [] }),
    );
    set({ _unsubs: [u1, u2] });
  },

  unsubscribe: () => {
    get()._unsubs.forEach((u) => u());
    set({ _unsubs: [], contenidos: [], entregas: [] });
  },

  crear: async (input) => {
    const datos = limpiar(input);
    for (const k of ["tipo", "plataforma", "titulo", "fecha"]) if (datos[k] == null) throw new Error("Faltan datos del contenido");
    const actor = actorActual();
    const ref = await addDoc(collection(db, COL_CONTENIDOS), {
      visualizaciones: 0,
      interacciones: 0,
      enlace: null,
      notas: null,
      ...datos,
      porUid: actor.uid,
      porNombre: actor.nombre,
      creadoEn: serverTimestamp(),
      actualizadoEn: serverTimestamp(),
    });
    auditar({
      entidad: "MARKETING",
      accion: "CREAR",
      entidadId: ref.id,
      titulo: `Contenido registrado: ${datos.titulo}`,
      cambios: diferencias({}, legible(datos), ETIQUETAS),
    });
  },

  editar: async (id, input) => {
    const previo = get().contenidos.find((c) => c.id === id);
    if (!previo) throw new Error("Contenido no encontrado");
    const datos = limpiar(input);
    if (!Object.keys(datos).length) return;
    await updateDoc(doc(db, COL_CONTENIDOS, id), { ...datos, actualizadoEn: serverTimestamp() });
    const antes: Record<string, unknown> = {};
    for (const k of Object.keys(datos)) antes[k] = (previo as unknown as Record<string, unknown>)[k];
    auditar({
      entidad: "MARKETING",
      accion: "EDITAR",
      entidadId: id,
      titulo: `Contenido editado: ${previo.titulo}`,
      cambios: diferencias(legible(antes), legible(datos), ETIQUETAS),
    });
  },

  eliminar: async (id) => {
    const previo = get().contenidos.find((c) => c.id === id);
    await deleteDoc(doc(db, COL_CONTENIDOS, id));
    auditar({
      entidad: "MARKETING",
      accion: "ELIMINAR",
      entidadId: id,
      titulo: `Contenido eliminado: ${previo?.titulo ?? id}`,
      cambios: previo ? [cambio("Título", previo.titulo, null), cambio("Plataforma", FUENTE_LEAD[previo.plataforma].label, null)] : [],
    });
  },
}));
