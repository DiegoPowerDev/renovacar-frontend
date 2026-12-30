"use client";

// Botón "?" (arriba a la derecha), centro de ayuda con el manual de cada
// sección, recorrido de bienvenida automático la primera vez y una sugerencia
// discreta la primera vez que se entra a cada sección.
import { useEffect, useMemo, useRef, useState } from "react";
import { BookOpen, ChevronDown, CircleHelp, Lightbulb, PlayCircle, Route, Search, Sparkles, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { SidePanel, btnGhost, btnPrimary, inputCls, stagger } from "@/components/kit";
import { screens, type Screens } from "@/content/screens";
import { FLUJO_TALLER, GUIAS, pasosBienvenida } from "@/content/tutorial";
import { ALL_ROLES, ROLE_INFO } from "@/lib/roles";
import { useAuthStore } from "@/stores/useAuthStore";
import { useDashboardStore } from "@/stores/dashboardStore";
import { useTutorialStore } from "@/stores/useTutorialStore";
import Recorrido from "./Recorrido";

function useSecciones() {
  const can = useAuthStore((s) => s.can);
  return useMemo(() => screens.filter((s) => s.enable && (!s.permission || can(s.permission))), [can]);
}

/** Lanza el recorrido de una sección (navegando a ella si hace falta). */
function useIniciarSeccion() {
  const setSection = useDashboardStore((s) => s.setSection);
  const iniciar = useTutorialStore((s) => s.iniciar);
  return (titulo: string) => {
    const g = GUIAS[titulo];
    if (!g) return;
    setSection(titulo);
    iniciar({ id: titulo, titulo, pasos: g.pasos });
  };
}

function useIniciarBienvenida() {
  const profile = useAuthStore((s) => s.profile);
  const can = useAuthStore((s) => s.can);
  const secciones = useSecciones();
  const iniciar = useTutorialStore((s) => s.iniciar);
  return () => {
    if (!profile) return;
    const rol = ALL_ROLES.find((r) => profile.roles.includes(r)) ?? "viewer";
    iniciar({
      id: "bienvenida",
      titulo: "Bienvenida",
      pasos: pasosBienvenida({
        nombre: profile.nombre || profile.email,
        rol: ROLE_INFO[rol].label,
        secciones: secciones.map((s) => s.title),
        puedeRegistrar: can("ordenes.write"),
        conAsistente: profile.roles.includes("superadmin"),
      }),
    });
  };
}

export default function Ayuda() {
  const profile = useAuthStore((s) => s.profile);
  const section = useDashboardStore((s) => s.section);
  const { recorrido, ayudaAbierta, abrirAyuda, cerrarAyuda, vioBienvenida, vioSeccion, marcarSeccion } = useTutorialStore();
  const secciones = useSecciones();
  const iniciarBienvenida = useIniciarBienvenida();
  const iniciarSeccion = useIniciarSeccion();
  const [sugerencia, setSugerencia] = useState<string | null>(null);
  const lanzada = useRef(false);

  const uid = profile?.uid;
  const yaVioBienvenida = uid ? vioBienvenida(uid, profile?.tutorialVisto) : true;
  const actual = secciones.find((s) => s.title.toLowerCase() === section) ?? secciones[0];

  // primera vez: recorrido de bienvenida
  const bienvenidaRef = useRef(iniciarBienvenida);
  useEffect(() => {
    bienvenidaRef.current = iniciarBienvenida;
  });
  useEffect(() => {
    if (!uid || yaVioBienvenida || lanzada.current) return;
    const t = setTimeout(() => {
      lanzada.current = true;
      bienvenidaRef.current();
    }, 900);
    return () => clearTimeout(t);
  }, [uid, yaVioBienvenida]);

  // primera vez en una sección: sugerir su recorrido
  useEffect(() => {
    if (!uid || !yaVioBienvenida || recorrido || !actual || !GUIAS[actual.title] || vioSeccion(uid, actual.title)) return;
    const titulo = actual.title;
    const t = setTimeout(() => setSugerencia(titulo), 800);
    const fin = setTimeout(() => {
      setSugerencia((s) => (s === titulo ? null : s));
      marcarSeccion(uid, titulo);
    }, 14000);
    return () => {
      clearTimeout(t);
      clearTimeout(fin);
    };
  }, [uid, yaVioBienvenida, recorrido, actual, vioSeccion, marcarSeccion]);

  // solo se muestra en la sección para la que se sugirió
  const sugerenciaVisible = sugerencia && sugerencia === actual?.title ? sugerencia : null;

  const descartar = () => {
    if (uid && sugerencia) marcarSeccion(uid, sugerencia);
    setSugerencia(null);
  };

  if (!profile) return null;

  return (
    <>
      <button
        type="button"
        data-tour="ayuda"
        onClick={() => (ayudaAbierta ? cerrarAyuda() : abrirAyuda())}
        title="Ayuda y tutorial"
        aria-label="Ayuda y tutorial"
        className={cn(
          "fixed z-[45] top-2.5 right-3 md:top-4 md:right-5 size-9 rounded-xl border flex items-center justify-center transition-colors",
          "border-white/15 bg-zinc-900/90 text-white/80 hover:text-white hover:border-brand-300/60 hover:bg-zinc-800",
          ayudaAbierta && "border-brand-300/60 text-white",
        )}
      >
        <CircleHelp size={19} />
        {sugerenciaVisible && <span className="absolute -top-0.5 -right-0.5 size-2.5 rounded-full bg-brand-400 ring-2 ring-zinc-950 rv-breathe" />}
      </button>

      {sugerenciaVisible && !recorrido && !ayudaAbierta && (
        <div className="fixed z-[45] top-14 right-3 md:top-16 md:right-5 w-[min(300px,calc(100vw-1.5rem))] rounded-2xl border border-brand-400/30 bg-zinc-900 shadow-2xl shadow-black/50 p-3.5 flex flex-col gap-2.5 rv-pop">
          <div className="flex items-start gap-2.5">
            <span className="size-8 shrink-0 rounded-lg bg-brand-500/15 text-brand-300 flex items-center justify-center">
              <Lightbulb size={16} />
            </span>
            <div className="min-w-0">
              <p className="text-sm font-medium text-white">¿Primera vez en {sugerenciaVisible}?</p>
              <p className="text-xs text-white/65 mt-0.5 leading-relaxed">{GUIAS[sugerenciaVisible]?.resumen}</p>
            </div>
            <button type="button" onClick={descartar} className="text-white/45 hover:text-white -mt-0.5" aria-label="Cerrar">
              <X size={14} />
            </button>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" className={cn(btnGhost, "h-8 text-xs")} onClick={descartar}>
              Ahora no
            </button>
            <button
              type="button"
              className={cn(btnPrimary, "h-8 text-xs")}
              onClick={() => {
                const s = sugerenciaVisible;
                setSugerencia(null);
                iniciarSeccion(s);
              }}
            >
              <PlayCircle size={14} /> Ver recorrido
            </button>
          </div>
        </div>
      )}

      <SidePanel open={ayudaAbierta} onClose={cerrarAyuda} width="max-w-md">
        <CentroAyuda
          actual={actual}
          secciones={secciones}
          onBienvenida={iniciarBienvenida}
          onSeccion={iniciarSeccion}
          onClose={cerrarAyuda}
        />
      </SidePanel>

      <Recorrido />
    </>
  );
}

function CentroAyuda({
  actual,
  secciones,
  onBienvenida,
  onSeccion,
  onClose,
}: {
  actual?: Screens;
  secciones: Screens[];
  onBienvenida: () => void;
  onSeccion: (titulo: string) => void;
  onClose: () => void;
}) {
  const setSection = useDashboardStore((s) => s.setSection);
  const [texto, setTexto] = useState("");
  const [abierta, setAbierta] = useState<string | null>(null);
  const guiaActual = actual ? GUIAS[actual.title] : undefined;
  const t = texto.trim().toLowerCase();
  const filtradas = secciones.filter((s) => {
    const g = GUIAS[s.title];
    return !t || [s.title, g?.resumen, ...(g?.tareas ?? [])].some((x) => x?.toLowerCase().includes(t));
  });
  const ActualIcon = actual?.icon;

  return (
    <div className="flex flex-col gap-5 p-5">
      <header className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-white flex items-center gap-2">
            <CircleHelp size={20} className="text-brand-300" /> Centro de ayuda
          </h2>
          <p className="text-xs text-white/60 mt-0.5">Cómo funciona el sistema y cada una de tus secciones.</p>
        </div>
        <button type="button" onClick={onClose} className="text-white/55 hover:text-white p-1" aria-label="Cerrar">
          <X size={18} />
        </button>
      </header>

      {/* Esta sección */}
      {actual && guiaActual && (
        <section className="rounded-2xl border border-brand-400/25 bg-brand-500/[0.07] p-4 flex flex-col gap-3 rv-fade-up">
          <div className="flex items-center gap-2.5">
            {ActualIcon && (
              <span className="size-9 rounded-xl bg-brand-500/15 text-brand-300 flex items-center justify-center">
                <ActualIcon size={18} />
              </span>
            )}
            <div>
              <p className="text-[10px] uppercase tracking-[0.14em] text-brand-300">Estás en</p>
              <p className="text-sm font-semibold text-white">{actual.title}</p>
            </div>
          </div>
          <p className="text-sm text-white/80 leading-relaxed">{guiaActual.resumen}</p>
          <ul className="flex flex-col gap-1.5">
            {guiaActual.tareas.map((x) => (
              <li key={x} className="text-xs text-white/75 flex gap-2">
                <span className="mt-1.5 size-1.5 rounded-full bg-brand-400 shrink-0" /> {x}
              </li>
            ))}
          </ul>
          {guiaActual.consejo && (
            <p className="text-xs text-amber-100/90 rounded-lg bg-amber-400/10 border border-amber-400/20 px-3 py-2 flex gap-2">
              <Lightbulb size={14} className="shrink-0 mt-0.5 text-amber-300" /> {guiaActual.consejo}
            </p>
          )}
          <button type="button" className={cn(btnPrimary, "self-start")} onClick={() => onSeccion(actual.title)}>
            <PlayCircle size={15} /> Ver recorrido de esta sección
          </button>
        </section>
      )}

      {/* Accesos */}
      <div className="grid grid-cols-2 gap-2">
        <button type="button" onClick={onBienvenida} className="rounded-xl border border-white/10 bg-white/[0.05] hover:bg-white/[0.09] p-3 text-left transition-colors rv-fade-up" style={stagger(1)}>
          <Sparkles size={16} className="text-brand-300" />
          <p className="text-sm text-white font-medium mt-1.5">Recorrido de bienvenida</p>
          <p className="text-[11px] text-white/55">Menú, registro, asistente y cuenta</p>
        </button>
        <a href="#flujo-taller" className="rounded-xl border border-white/10 bg-white/[0.05] hover:bg-white/[0.09] p-3 text-left transition-colors rv-fade-up" style={stagger(2)}>
          <Route size={16} className="text-emerald-300" />
          <p className="text-sm text-white font-medium mt-1.5">Cómo avanza un vehículo</p>
          <p className="text-[11px] text-white/55">Del registro a la entrega</p>
        </a>
      </div>

      {/* Manual */}
      <section className="flex flex-col gap-2.5">
        <p className="text-[11px] uppercase tracking-[0.14em] text-white/55 flex items-center gap-2">
          <BookOpen size={13} /> Manual por sección
        </p>
        <label className="relative">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-white/45" />
          <input className={cn(inputCls, "pl-9")} placeholder="¿Qué quieres hacer? Ej. pago, cotización, stock…" value={texto} onChange={(e) => setTexto(e.target.value)} />
        </label>
        <div className="flex flex-col gap-1.5">
          {filtradas.map((s, i) => {
            const g = GUIAS[s.title];
            const Icon = s.icon;
            const open = abierta === s.title || (!!t && filtradas.length <= 3);
            return (
              <div key={s.title} className={cn("rounded-xl border transition-colors rv-fade-in", open ? "border-white/15 bg-white/[0.06]" : "border-white/[0.08] bg-white/[0.03]")} style={stagger(i, 25, 300)}>
                <button type="button" onClick={() => setAbierta(open ? null : s.title)} className="w-full flex items-center gap-3 px-3 py-2.5 text-left">
                  <Icon size={16} className="text-white/70 shrink-0" />
                  <span className="flex-1 min-w-0">
                    <span className="block text-sm text-white">{s.title}</span>
                    {!open && g && <span className="block text-[11px] text-white/50 truncate">{g.resumen}</span>}
                  </span>
                  <ChevronDown size={15} className={cn("text-white/50 transition-transform duration-300", open && "rotate-180")} />
                </button>
                {open && g && (
                  <div className="px-3 pb-3 flex flex-col gap-2.5 rv-fade-up">
                    <p className="text-xs text-white/75 leading-relaxed">{g.resumen}</p>
                    <ul className="flex flex-col gap-1">
                      {g.tareas.map((x) => (
                        <li key={x} className="text-xs text-white/70 flex gap-2">
                          <span className="mt-1.5 size-1 rounded-full bg-white/50 shrink-0" /> {x}
                        </li>
                      ))}
                    </ul>
                    {g.consejo && <p className="text-[11px] text-amber-100/85">💡 {g.consejo}</p>}
                    <div className="flex gap-2">
                      <button
                        type="button"
                        className={cn(btnGhost, "h-8 text-xs")}
                        onClick={() => {
                          setSection(s.title);
                          onClose();
                        }}
                      >
                        Ir a {s.title}
                      </button>
                      <button type="button" className={cn(btnPrimary, "h-8 text-xs")} onClick={() => onSeccion(s.title)}>
                        <PlayCircle size={14} /> Recorrido
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
          {!filtradas.length && <p className="text-xs text-white/50 py-3 text-center">Nada coincide con “{texto}”.</p>}
        </div>
      </section>

      {/* Flujo del taller */}
      <section id="flujo-taller" className="flex flex-col gap-2.5 scroll-mt-4">
        <p className="text-[11px] uppercase tracking-[0.14em] text-white/55 flex items-center gap-2">
          <Route size={13} /> Cómo avanza un vehículo
        </p>
        <ol className="relative flex flex-col gap-3 pl-6">
          <span aria-hidden className="absolute left-[9px] top-2 bottom-2 w-px bg-white/10" />
          {FLUJO_TALLER.map((p, i) => (
            <li key={p.titulo} className="relative rv-fade-up" style={stagger(i, 50)}>
              <span className="absolute -left-6 top-0.5 size-[18px] rounded-full border-2 bg-zinc-950 flex items-center justify-center text-[9px] font-semibold" style={{ borderColor: p.hex, color: p.hex }}>
                {i + 1}
              </span>
              <p className="text-sm text-white">{p.titulo}</p>
              <p className="text-xs text-white/60">{p.texto}</p>
            </li>
          ))}
        </ol>
        <p className="text-[11px] text-white/50">Cada paso lo aprueba el área responsable con sus fotos. Si algo no está bien, se observa y vuelve a la persona que lo hizo.</p>
      </section>
    </div>
  );
}
