import { create } from "zustand";
import { doc, updateDoc } from "firebase/firestore";
import { db } from "@/firebase/config";
import type { PasoTour } from "@/content/tutorial";

export type Recorrido = {
  id: string; // "bienvenida" | nombre de la sección
  titulo: string;
  pasos: PasoTour[];
};

const clave = (uid: string) => `rv-tutorial:${uid}`;

type Guardado = { bienvenida?: boolean; secciones?: string[] };

function leer(uid: string): Guardado {
  if (typeof window === "undefined") return {};
  try {
    return JSON.parse(localStorage.getItem(clave(uid)) || "{}") as Guardado;
  } catch {
    return {};
  }
}
function escribir(uid: string, g: Guardado) {
  try {
    localStorage.setItem(clave(uid), JSON.stringify(g));
  } catch {
    /* modo privado: no pasa nada */
  }
}

type State = {
  recorrido: Recorrido | null;
  paso: number;
  ayudaAbierta: boolean;
  iniciar: (r: Recorrido) => void;
  ir: (paso: number) => void;
  terminar: () => void;
  abrirAyuda: () => void;
  cerrarAyuda: () => void;
  /** ¿ya vio la bienvenida? (en este equipo o en su cuenta) */
  vioBienvenida: (uid: string, enPerfil?: boolean) => boolean;
  marcarBienvenida: (uid: string) => void;
  vioSeccion: (uid: string, seccion: string) => boolean;
  marcarSeccion: (uid: string, seccion: string) => void;
};

export const useTutorialStore = create<State>((set) => ({
  recorrido: null,
  paso: 0,
  ayudaAbierta: false,
  iniciar: (r) => set({ recorrido: r, paso: 0, ayudaAbierta: false }),
  ir: (paso) => set({ paso }),
  terminar: () => set({ recorrido: null, paso: 0 }),
  abrirAyuda: () => set({ ayudaAbierta: true }),
  cerrarAyuda: () => set({ ayudaAbierta: false }),

  vioBienvenida: (uid, enPerfil) => !!enPerfil || !!leer(uid).bienvenida,
  marcarBienvenida: (uid) => {
    escribir(uid, { ...leer(uid), bienvenida: true });
    // también en su cuenta, para que no vuelva a salir en otro equipo
    updateDoc(doc(db, "usuarios", uid), { tutorialVisto: true }).catch(() => {});
  },
  vioSeccion: (uid, seccion) => (leer(uid).secciones ?? []).includes(seccion),
  marcarSeccion: (uid, seccion) => {
    const g = leer(uid);
    if ((g.secciones ?? []).includes(seccion)) return;
    escribir(uid, { ...g, secciones: [...(g.secciones ?? []), seccion] });
  },
}));
