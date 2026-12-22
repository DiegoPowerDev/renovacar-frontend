"use client";

// Vista superior de un auto con piezas clicables. Color de la pieza = trabajo principal.
import { cn } from "@/lib/utils";
import { PASOS, type Area } from "@/lib/flujo";
import { PIEZAS, PIEZA_IDS, type PiezaId } from "@/lib/piezas";

export function colorPieza(trabajos: Area[] | undefined) {
  if (!trabajos?.length) return null;
  if (trabajos.includes("PINTURA")) return PASOS.PINTURA.hex;
  if (trabajos.includes("PLANCHADO")) return PASOS.PLANCHADO.hex;
  return PASOS.MECANICA.hex;
}

export default function DiagramaAuto({
  seleccion,
  onToggle,
  activa,
  className,
  etiquetas = true,
}: {
  seleccion: Partial<Record<PiezaId, Area[]>>;
  onToggle?: (id: PiezaId) => void;
  /** pieza resaltada (hover en la lista) */
  activa?: PiezaId | null;
  className?: string;
  etiquetas?: boolean;
}) {
  const interactivo = !!onToggle;
  return (
    <svg viewBox="0 0 200 420" className={cn("w-full h-auto select-none", className)} role="img" aria-label="Diagrama del vehículo">
      {/* llantas */}
      {[
        [18, 86],
        [168, 86],
        [18, 318],
        [168, 318],
      ].map(([x, y]) => (
        <rect key={`${x}-${y}`} x={x} y={y} width={14} height={44} rx={5} fill="rgb(255 255 255 / 0.12)" />
      ))}
      {/* silueta */}
      <path
        d="M40 14 Q100 -4 160 14 L176 60 L178 300 L172 372 L164 404 Q100 424 36 404 L28 372 L22 300 L24 60 Z"
        fill="rgb(255 255 255 / 0.03)"
        stroke="rgb(255 255 255 / 0.15)"
        strokeWidth={1.5}
      />
      {PIEZA_IDS.map((id) => {
        const p = PIEZAS[id];
        const trabajos = seleccion[id];
        const color = colorPieza(trabajos);
        const esVidrio = id === "PARABRISAS" || id === "LUNETA";
        const resaltada = activa === id;
        return (
          <g
            key={id}
            onClick={interactivo ? () => onToggle(id) : undefined}
            className={cn(interactivo && "cursor-pointer group")}
            role={interactivo ? "button" : undefined}
            aria-label={interactivo ? p.nombre : undefined}
            aria-pressed={interactivo ? !!color : undefined}
            tabIndex={interactivo ? 0 : undefined}
            onKeyDown={
              interactivo
                ? (e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      onToggle(id);
                    }
                  }
                : undefined
            }
          >
            <title>{p.nombre}</title>
            <path
              d={p.forma.d}
              fill={color ? `${color}55` : esVidrio ? "rgb(56 189 248 / 0.08)" : "rgb(255 255 255 / 0.05)"}
              stroke={color ?? (resaltada ? "rgb(255 255 255 / 0.8)" : "rgb(255 255 255 / 0.22)")}
              strokeWidth={color || resaltada ? 2 : 1}
              strokeLinejoin="round"
              className={cn(
                "transition-[fill,stroke] duration-200",
                interactivo && !color && "group-hover:fill-white/15 group-hover:stroke-white/60",
                (color || resaltada) && "rv-glow",
              )}
            />
            {etiquetas && color && (
              <circle cx={p.forma.label.x} cy={p.forma.label.y} r={4} fill={color} className="rv-pop" style={{ transformOrigin: `${p.forma.label.x}px ${p.forma.label.y}px` }} />
            )}
          </g>
        );
      })}
    </svg>
  );
}
