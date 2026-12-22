"use client";

// Envuelve una placa o un número de OT para abrir el visualizador con esa orden.
// Sin permiso para el visualizador, muestra el contenido tal cual.
import type React from "react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { useAuthStore } from "@/stores/useAuthStore";
import { useRegistroStore } from "@/stores/useRegistroStore";

export function IrVisualizador({
  numero,
  placa,
  children,
  className,
  dentroDeBoton = false,
}: {
  numero?: string | null;
  placa?: string | null;
  children: ReactNode;
  className?: string;
  /** dentro de otro botón no se puede anidar <button>: se usa un span accesible */
  dentroDeBoton?: boolean;
}) {
  const puede = useAuthStore((s) => s.can)("stats.view");
  const ir = useRegistroStore((s) => s.irAVisualizador);
  if (!puede || (!numero && !placa)) return <>{children}</>;
  const Tag = dentroDeBoton ? "span" : "button";
  return (
    <Tag
      {...(dentroDeBoton ? { role: "link", tabIndex: 0 } : { type: "button" as const })}
      title="Ver en el visualizador"
      onClick={(e: React.MouseEvent) => {
        e.stopPropagation();
        ir({ numero, placa });
      }}
      onKeyDown={(e: React.KeyboardEvent) => {
        if (dentroDeBoton && (e.key === "Enter" || e.key === " ")) {
          e.preventDefault();
          e.stopPropagation();
          ir({ numero, placa });
        }
      }}
      className={cn(
        "inline-flex items-center rounded-md hover:underline underline-offset-2 hover:brightness-125 focus-visible:outline focus-visible:outline-1 focus-visible:outline-brand-400 transition",
        className,
      )}
    >
      {children}
    </Tag>
  );
}

/** Props para que una fila completa de tabla abra el visualizador */
export function useFilaVisualizador() {
  const puede = useAuthStore((s) => s.can)("stats.view");
  const ir = useRegistroStore((s) => s.irAVisualizador);
  return (ref: { numero?: string | null; placa?: string | null }) =>
    puede
      ? {
          onClick: () => ir(ref),
          title: "Ver en el visualizador",
          className: "cursor-pointer",
        }
      : { className: "" };
}
