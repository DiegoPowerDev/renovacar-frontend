"use client";

// Recorrido guiado: oscurece la pantalla (sin blur) dejando un "foco" sobre el
// elemento del paso, y muestra una tarjeta al lado. El foco se desliza animado
// de un elemento al siguiente.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Check, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { btnGhost, btnPrimary } from "@/components/kit";
import { useTutorialStore } from "@/stores/useTutorialStore";
import { useAuthStore } from "@/stores/useAuthStore";

type Caja = { top: number; left: number; width: number; height: number };
const PAD = 6;
const MARGEN = 12;

function visible(el: Element) {
  const r = el.getBoundingClientRect();
  if (r.width < 2 || r.height < 2) return false;
  const st = getComputedStyle(el);
  return st.visibility !== "hidden" && st.display !== "none";
}

function buscar(target?: string | string[]): HTMLElement | null {
  if (!target) return null;
  for (const sel of Array.isArray(target) ? target : [target]) {
    let lista: NodeListOf<Element>;
    try {
      lista = document.querySelectorAll(sel);
    } catch {
      continue; // selector no soportado
    }
    for (const el of lista) if (visible(el)) return el as HTMLElement;
  }
  return null;
}

export default function Recorrido() {
  const { recorrido, paso, ir, terminar } = useTutorialStore();
  const uid = useAuthStore((s) => s.profile?.uid);
  const [caja, setCaja] = useState<Caja | null>(null);
  const [vp, setVp] = useState({ w: 1280, h: 800 });
  const [altoTarjeta, setAltoTarjeta] = useState(200);
  const tarjetaRef = useRef<HTMLDivElement>(null);
  const elRef = useRef<HTMLElement | null>(null);

  const actual = recorrido?.pasos[paso];
  const total = recorrido?.pasos.length ?? 0;
  const ultimo = paso === total - 1;

  // busca el elemento del paso (espera un poco por si la sección se está montando)
  useEffect(() => {
    if (!actual) return;
    elRef.current = null; // el bucle de animación deja el foco centrado mientras busca
    let intentos = 0;
    let t: ReturnType<typeof setTimeout>;
    const intentar = () => {
      const el = buscar(actual.target);
      if (el) {
        elRef.current = el;
        const r = el.getBoundingClientRect();
        if (r.top < 0 || r.bottom > window.innerHeight || r.left < 0 || r.right > window.innerWidth)
          el.scrollIntoView({ behavior: "smooth", block: "center", inline: "nearest" });
        return;
      }
      if (actual.target && intentos++ < 8) t = setTimeout(intentar, 150);
    };
    intentar();
    return () => clearTimeout(t);
  }, [actual]);

  // sigue la posición del elemento (scroll, animaciones, cambios de tamaño)
  useEffect(() => {
    if (!recorrido) return;
    let raf = 0;
    const loop = () => {
      setVp((v) => (v.w === window.innerWidth && v.h === window.innerHeight ? v : { w: window.innerWidth, h: window.innerHeight }));
      const el = elRef.current;
      if (el && el.isConnected && visible(el)) {
        const r = el.getBoundingClientRect();
        setCaja((c) =>
          c && Math.abs(c.top - r.top) < 0.5 && Math.abs(c.left - r.left) < 0.5 && Math.abs(c.width - r.width) < 0.5 && Math.abs(c.height - r.height) < 0.5
            ? c
            : { top: r.top, left: r.left, width: r.width, height: r.height },
        );
      } else setCaja((c) => (c ? null : c));
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [recorrido]);

  useLayoutEffect(() => {
    if (tarjetaRef.current) setAltoTarjeta(tarjetaRef.current.offsetHeight);
  }, [paso, recorrido, vp.w]);

  const cerrar = () => {
    if (recorrido && uid) {
      const st = useTutorialStore.getState();
      if (recorrido.id === "bienvenida") st.marcarBienvenida(uid);
      else st.marcarSeccion(uid, recorrido.id);
    }
    terminar();
  };
  const siguiente = () => (ultimo ? cerrar() : ir(paso + 1));
  const atras = () => paso > 0 && ir(paso - 1);

  useEffect(() => {
    if (!recorrido) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") cerrar();
      else if (e.key === "ArrowRight" || e.key === "Enter") siguiente();
      else if (e.key === "ArrowLeft") atras();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (!recorrido || !actual) return null;

  // foco: el elemento con un margen, o un punto en el centro si no hay elemento
  const foco: Caja = caja
    ? { top: caja.top - PAD, left: caja.left - PAD, width: caja.width + PAD * 2, height: caja.height + PAD * 2 }
    : { top: vp.h / 2, left: vp.w / 2, width: 0, height: 0 };

  // posición de la tarjeta: abajo, arriba, a la derecha, a la izquierda o centrada
  const ancho = Math.min(360, vp.w - MARGEN * 2);
  let top: number;
  let left: number;
  if (!caja) {
    top = (vp.h - altoTarjeta) / 2;
    left = (vp.w - ancho) / 2;
  } else {
    const abajo = foco.top + foco.height + MARGEN;
    const arriba = foco.top - MARGEN - altoTarjeta;
    const derecha = foco.left + foco.width + MARGEN;
    const izquierda = foco.left - MARGEN - ancho;
    const centradoH = foco.left + foco.width / 2 - ancho / 2;
    const centradoV = foco.top + foco.height / 2 - altoTarjeta / 2;
    if (derecha + ancho <= vp.w - MARGEN && foco.height > vp.h * 0.45) {
      // elementos altos (menú lateral): al costado
      left = derecha;
      top = centradoV;
    } else if (abajo + altoTarjeta <= vp.h - MARGEN) {
      top = abajo;
      left = centradoH;
    } else if (arriba >= MARGEN) {
      top = arriba;
      left = centradoH;
    } else if (derecha + ancho <= vp.w - MARGEN) {
      left = derecha;
      top = centradoV;
    } else if (izquierda >= MARGEN) {
      left = izquierda;
      top = centradoV;
    } else {
      top = vp.h - altoTarjeta - MARGEN;
      left = (vp.w - ancho) / 2;
    }
  }
  left = Math.max(MARGEN, Math.min(left, vp.w - ancho - MARGEN));
  top = Math.max(MARGEN, Math.min(top, vp.h - altoTarjeta - MARGEN));

  const transicion = "top 420ms cubic-bezier(.2,.8,.2,1), left 420ms cubic-bezier(.2,.8,.2,1), width 420ms cubic-bezier(.2,.8,.2,1), height 420ms cubic-bezier(.2,.8,.2,1)";

  return (
    <div className="fixed inset-0 z-[70]" role="dialog" aria-modal="true" aria-label={`Tutorial: ${recorrido.titulo}`}>
      {/* captura los clics: durante el recorrido no se interactúa con la página */}
      <div className="absolute inset-0" onClick={(e) => e.stopPropagation()} />

      {/* foco */}
      <div
        aria-hidden
        className="absolute pointer-events-none rounded-2xl rv-fade-in"
        style={{
          ...foco,
          transition: transicion,
          boxShadow: "0 0 0 9999px rgb(3 6 15 / 0.76)",
        }}
      >
        {caja && (
          <span className="absolute inset-0 rounded-2xl border-2 border-brand-300/80 shadow-[0_0_24px_rgb(129_140_248/0.45)] rv-breathe" />
        )}
      </div>

      {/* tarjeta */}
      <div
        ref={tarjetaRef}
        className="absolute rounded-2xl border border-white/15 bg-zinc-900 shadow-2xl shadow-black/60 p-4 flex flex-col gap-3"
        style={{ top, left, width: ancho, transition: "top 420ms cubic-bezier(.2,.8,.2,1), left 420ms cubic-bezier(.2,.8,.2,1)" }}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-[10px] uppercase tracking-[0.14em] text-brand-300">
            {recorrido.titulo} · {paso + 1} de {total}
          </span>
          <button type="button" onClick={cerrar} className="text-white/50 hover:text-white p-1 -m-1 rounded-md" aria-label="Cerrar tutorial">
            <X size={15} />
          </button>
        </div>
        <div key={`${recorrido.id}-${paso}`} className="rv-fade-up flex flex-col gap-1.5">
          <p className="text-base font-semibold text-white leading-snug">{actual.titulo}</p>
          <p className="text-sm text-white/75 leading-relaxed">{actual.texto}</p>
        </div>
        <div className="h-1 rounded-full bg-white/10 overflow-hidden">
          <div className="h-full rounded-full bg-brand-500 transition-[width] duration-500 ease-out" style={{ width: `${((paso + 1) / total) * 100}%` }} />
        </div>
        <div className="flex items-center justify-between gap-2">
          <button type="button" onClick={cerrar} className="text-xs text-white/55 hover:text-white">
            {ultimo ? "Cerrar" : "Saltar tutorial"}
          </button>
          <div className="flex gap-2">
            {paso > 0 && (
              <button type="button" className={cn(btnGhost, "h-9 px-3")} onClick={atras}>
                <ArrowLeft size={15} /> Atrás
              </button>
            )}
            <button type="button" className={cn(btnPrimary, "h-9 px-4")} onClick={siguiente} autoFocus>
              {ultimo ? (
                <>
                  <Check size={15} /> Entendido
                </>
              ) : (
                <>
                  Siguiente <ArrowRight size={15} />
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
