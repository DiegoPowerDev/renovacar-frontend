"use client";

// Componentes visuales reutilizables (animaciones solo con transform/opacity).
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import {
  AREA_LABEL,
  ESTADO_PASO_LABEL,
  PASOS,
  type Area,
  type EstadoPaso,
  type ResumenFlujo,
} from "@/lib/flujo";

export const formatoSoles = (n: number, dec = 2) =>
  new Intl.NumberFormat("es-PE", {
    style: "currency",
    currency: "PEN",
    minimumFractionDigits: dec,
    maximumFractionDigits: dec,
  }).format(n ?? 0);

/** "Ahora" en ms, refrescado cada `cada` ms (evita Date.now() durante el render) */
export function useAhora(cada = 60_000) {
  const [ahora, setAhora] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setAhora(Date.now()), cada);
    return () => clearInterval(id);
  }, [cada]);
  return ahora;
}

/** Retardo escalonado para listas animadas */
export const stagger = (i: number, step = 40, max = 600): CSSProperties => ({
  animationDelay: `${Math.min(i * step, max)}ms`,
});

// ---------------------------------------------------------------
// Número animado (cuenta desde el valor anterior al nuevo)
// ---------------------------------------------------------------
export function AnimatedNumber({
  value,
  format = (n) => Math.round(n).toLocaleString("es-PE"),
  duration = 900,
  className,
}: {
  value: number;
  format?: (n: number) => string;
  duration?: number;
  className?: string;
}) {
  const [display, setDisplay] = useState(0);
  const fromRef = useRef(0);

  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const from = fromRef.current;
    if (reduce || from === value) {
      fromRef.current = value;
      setDisplay(value);
      return;
    }
    let raf = 0;
    const start = performance.now();
    const tick = (t: number) => {
      const p = Math.min(1, (t - start) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      const v = from + (value - from) * eased;
      // Si el valor final es entero, los intermedios también (un format propio como `${n}%`
      // mostraría 24.857149…% durante la animación)
      setDisplay(Number.isInteger(value) ? Math.round(v) : v);
      fromRef.current = v;
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, duration]);

  return <span className={cn("tabular-nums", className)}>{format(display)}</span>;
}

// ---------------------------------------------------------------
// Anillo de progreso SVG
// ---------------------------------------------------------------
export function ProgressRing({
  value,
  size = 120,
  stroke = 10,
  color = "#10b981",
  track = "rgb(255 255 255 / 0.08)",
  children,
}: {
  value: number;
  size?: number;
  stroke?: number;
  color?: string;
  track?: string;
  children?: ReactNode;
}) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const [v, setV] = useState(0);
  // arranca en 0 y anima al valor real en el siguiente frame
  useEffect(() => {
    const id = requestAnimationFrame(() => setV(Math.max(0, Math.min(100, value))));
    return () => cancelAnimationFrame(id);
  }, [value]);

  return (
    <div className="relative inline-flex items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={track} strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c - (v / 100) * c}
          style={{ transition: "stroke-dashoffset 1s cubic-bezier(0.22, 1, 0.36, 1)" }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">{children}</div>
    </div>
  );
}

// ---------------------------------------------------------------
// Barra de progreso simple (anima con transform: scaleX)
// ---------------------------------------------------------------
export function Bar({
  value,
  color = "#10b981",
  className,
  shimmer = false,
  marker,
}: {
  value: number;
  color?: string;
  className?: string;
  shimmer?: boolean;
  /** marca vertical (0..100), p.ej. stock mínimo */
  marker?: number;
}) {
  const [v, setV] = useState(0);
  useEffect(() => {
    const id = requestAnimationFrame(() => setV(Math.max(0, Math.min(100, value))));
    return () => cancelAnimationFrame(id);
  }, [value]);
  return (
    <div className={cn("relative h-2 w-full rounded-full bg-white/8 overflow-hidden", className)}>
      <div
        className={cn("absolute inset-y-0 left-0 w-full rounded-full origin-left", shimmer && "rv-shimmer")}
        style={{
          backgroundColor: color,
          transform: `scaleX(${v / 100})`,
          transition: "transform 0.9s cubic-bezier(0.22, 1, 0.36, 1)",
        }}
      />
      {marker != null && (
        <div
          className="absolute inset-y-0 w-0.5 bg-white/60"
          style={{ left: `${Math.max(0, Math.min(100, marker))}%` }}
          title="Stock mínimo"
        />
      )}
    </div>
  );
}

// ---------------------------------------------------------------
// Barra segmentada del flujo (un segmento por paso)
// ---------------------------------------------------------------
export function FlujoSegmentos({
  resumen,
  className,
  size = "md",
}: {
  resumen: ResumenFlujo;
  className?: string;
  size?: "sm" | "md";
}) {
  return (
    <div className={cn("flex w-full gap-1", className)}>
      {resumen.pasos.map((p, i) => {
        const cfg = PASOS[p.id];
        const bg =
          p.estado === "APROBADO"
            ? cfg.hex
            : p.estado === "EN_PROCESO"
              ? cfg.hex
              : p.estado === "OBSERVADO"
                ? "#f43f5e"
                : "rgb(255 255 255 / 0.08)";
        return (
          <div
            key={p.id}
            title={`${cfg.label}: ${ESTADO_PASO_LABEL[p.estado]}`}
            className={cn(
              "flex-1 rounded-full rv-grow-x",
              size === "sm" ? "h-1.5" : "h-2",
              p.estado === "EN_PROCESO" && "rv-shimmer opacity-70",
              p.estado === "PENDIENTE" && p.desbloqueado && "ring-1 ring-white/25",
            )}
            style={{ backgroundColor: bg, ...stagger(i, 60) }}
          />
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------
// Insignias
// ---------------------------------------------------------------
export function PlacaBadge({ placa, className }: { placa: string; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center px-2 py-0.5 rounded-md bg-white text-black font-mono font-bold tracking-wider text-xs border-2 border-black/80 shadow-[0_0_0_1px_rgba(255,255,255,0.4)]",
        className,
      )}
    >
      {placa}
    </span>
  );
}

const ESTADO_ESTILO: Record<EstadoPaso, string> = {
  PENDIENTE: "bg-white/[0.07] text-white/65 border-white/10",
  EN_PROCESO: "bg-amber-500/15 text-amber-300 border-amber-500/30",
  TERMINADO: "bg-sky-500/15 text-sky-300 border-sky-500/30",
  APROBADO: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
  OBSERVADO: "bg-rose-500/15 text-rose-300 border-rose-500/30",
};

export function EstadoPasoBadge({ estado }: { estado: EstadoPaso }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 text-[10px] font-medium px-2 py-0.5 rounded-md border", ESTADO_ESTILO[estado])}>
      {estado === "EN_PROCESO" && <LiveDot color="#fbbf24" />}
      {ESTADO_PASO_LABEL[estado]}
    </span>
  );
}

export function AreaChip({
  area,
  estado,
  className,
}: {
  area: Area;
  estado?: EstadoPaso;
  className?: string;
}) {
  const cfg = PASOS[area];
  const dot =
    estado === "APROBADO"
      ? "#10b981"
      : estado === "EN_PROCESO"
        ? "#fbbf24"
        : estado === "TERMINADO"
          ? "#38bdf8"
          : estado === "OBSERVADO"
          ? "#f43f5e"
          : "rgb(255 255 255 / 0.3)";
  return (
    <span
      className={cn("inline-flex items-center gap-1.5 text-[10px] font-medium px-2 py-0.5 rounded-full border", className)}
      style={{ color: cfg.hex, borderColor: `${cfg.hex}55`, backgroundColor: `${cfg.hex}14` }}
      title={estado ? `${AREA_LABEL[area]}: ${ESTADO_PASO_LABEL[estado]}` : AREA_LABEL[area]}
    >
      {estado && <span className="size-1.5 rounded-full" style={{ backgroundColor: dot }} />}
      {AREA_LABEL[area]}
    </span>
  );
}

/** Punto "en vivo" con onda */
export function LiveDot({ color = "#10b981", className }: { color?: string; className?: string }) {
  return (
    <span className={cn("relative inline-flex size-2", className)}>
      <span className="absolute inset-0 rounded-full rv-ping" style={{ backgroundColor: color }} />
      <span className="relative inline-flex size-2 rounded-full" style={{ backgroundColor: color }} />
    </span>
  );
}

// ---------------------------------------------------------------
// Tarjeta KPI
// ---------------------------------------------------------------
export function KpiTile({
  label,
  value,
  format,
  icon,
  hint,
  color = "#10b981",
  index = 0,
  onClick,
}: {
  label: string;
  value: number;
  format?: (n: number) => string;
  icon: ReactNode;
  hint?: ReactNode;
  color?: string;
  index?: number;
  onClick?: () => void;
}) {
  const Comp = onClick ? "button" : "div";
  return (
    <Comp
      data-tour="kpi"
      type={onClick ? "button" : undefined}
      onClick={onClick}
      className={cn(
        "relative overflow-hidden text-left rounded-2xl border border-white/10 bg-white/[0.06] p-4 rv-fade-up",
        onClick && "rv-lift hover:border-white/25 hover:bg-white/[0.07] cursor-pointer",
      )}
      style={stagger(index, 70)}
    >
      <div
        aria-hidden
        className="absolute inset-x-0 top-0 h-px"
        style={{ background: `linear-gradient(90deg, transparent, ${color}99, transparent)` }}
      />
      <div
        aria-hidden
        className="absolute inset-0 opacity-60"
        style={{ background: `radial-gradient(220px 120px at 100% 0%, ${color}1f, transparent 70%)` }}
      />
      <div className="relative flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-xs text-white/65">{label}</p>
          <p className="text-2xl font-semibold text-white mt-1">
            <AnimatedNumber value={value} format={format} />
          </p>
          {hint && <div className="text-[11px] text-white/60 mt-1">{hint}</div>}
        </div>
        <div
          className="flex items-center justify-center size-10 rounded-xl shrink-0"
          style={{ backgroundColor: `${color}26`, color }}
        >
          {icon}
        </div>
      </div>
    </Comp>
  );
}

// ---------------------------------------------------------------
// Panel lateral (sheet) sin blur
// ---------------------------------------------------------------
export function SidePanel({
  open,
  onClose,
  children,
  width = "max-w-xl",
}: {
  open: boolean;
  onClose: () => void;
  children: ReactNode;
  width?: string;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <button
        type="button"
        aria-label="Cerrar"
        className="absolute inset-0 bg-black/70 rv-fade-in"
        onClick={onClose}
      />
      <aside
        className={cn(
          "relative z-10 h-full w-full overflow-y-auto bg-zinc-950 border-l border-white/10 shadow-2xl rv-slide-in-right rv-scroll",
          width,
        )}
      >
        {children}
      </aside>
    </div>
  );
}

/** Estado vacío */
export function Empty({ icon, title, hint }: { icon: ReactNode; title: string; hint?: string }) {
  return (
    <div className="flex flex-col items-center justify-center text-center py-10 px-4 rv-fade-in">
      <div className="size-12 rounded-2xl bg-white/[0.07] border border-white/10 flex items-center justify-center text-white/60 mb-3">
        {icon}
      </div>
      <p className="text-sm text-white/80">{title}</p>
      {hint && <p className="text-xs text-white/60 mt-1 max-w-xs">{hint}</p>}
    </div>
  );
}

/** Estilos comunes de formularios oscuros */
export const inputCls =
  "w-full h-9 rounded-lg border border-white/10 bg-white/[0.07] px-3 text-sm text-white placeholder:text-white/40 outline-none focus:border-brand-400/70 focus:bg-white/[0.07] transition-colors";
export const selectCls = cn(inputCls, "appearance-none pr-8 [&>option]:bg-zinc-900");
export const btnPrimary =
  "inline-flex items-center justify-center gap-2 h-9 px-4 rounded-lg bg-brand-600 text-white text-sm font-semibold hover:bg-brand-500 active:scale-[0.98] transition disabled:opacity-40 disabled:pointer-events-none";
export const btnGhost =
  "inline-flex items-center justify-center gap-2 h-9 px-3 rounded-lg border border-white/10 bg-white/[0.07] text-white/85 text-sm hover:bg-white/10 hover:text-white active:scale-[0.98] transition disabled:opacity-40 disabled:pointer-events-none";
export const btnDanger =
  "inline-flex items-center justify-center gap-2 h-9 px-3 rounded-lg border border-rose-500/30 bg-rose-500/10 text-rose-300 text-sm hover:bg-rose-500/20 active:scale-[0.98] transition disabled:opacity-40 disabled:pointer-events-none";
