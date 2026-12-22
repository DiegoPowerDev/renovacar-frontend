"use client";

// Subida y galería de fotos de evidencia (R2).
import { useRef, useState } from "react";
import { format } from "date-fns";
import { Camera, ImagePlus, Loader2, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { subirFoto } from "@/lib/fotos";
import type { Foto } from "@/lib/flujo";

/** Botón que abre la cámara (o la galería) y sube las fotos elegidas */
export function SubirFotos({
  ordenId,
  paso,
  etiqueta,
  onSubidas,
  multiple = true,
  label = "Agregar fotos",
  className,
  compacto = false,
  disabled = false,
  onError,
}: {
  ordenId: string;
  paso: string;
  etiqueta?: string | null;
  onSubidas: (fotos: Foto[]) => Promise<void> | void;
  multiple?: boolean;
  label?: string;
  className?: string;
  compacto?: boolean;
  disabled?: boolean;
  /** si se pasa, el error lo muestra el contenedor */
  onError?: (msg: string) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [subiendo, setSubiendo] = useState<{ hechas: number; total: number } | null>(null);
  const [errorLocal, setErrorLocal] = useState("");
  const setError = (m: string) => (onError ? onError(m) : setErrorLocal(m));

  const elegir = async (lista: FileList | null) => {
    if (!lista?.length) return;
    const archivos = Array.from(lista).slice(0, 10);
    setError("");
    setSubiendo({ hechas: 0, total: archivos.length });
    const subidas: Foto[] = [];
    try {
      for (const a of archivos) {
        subidas.push(await subirFoto(a, { ordenId, paso, etiqueta }));
        setSubiendo({ hechas: subidas.length, total: archivos.length });
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo subir la foto");
    }
    try {
      if (subidas.length) await onSubidas(subidas);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo guardar la foto");
    } finally {
      setSubiendo(null);
      if (input.current) input.current.value = "";
    }
  };

  return (
    <div className={cn("flex flex-col gap-1", className)}>
      <input
        ref={input}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
        capture="environment"
        multiple={multiple}
        className="hidden"
        onChange={(e) => elegir(e.target.files)}
      />
      <button
        type="button"
        disabled={disabled || !!subiendo}
        onClick={() => input.current?.click()}
        className={cn(
          "inline-flex items-center justify-center gap-1.5 rounded-lg border border-dashed transition active:scale-[0.98] disabled:opacity-50",
          "border-brand-400/40 bg-brand-500/10 text-brand-200 hover:bg-brand-500/20 hover:border-brand-300/60",
          compacto ? "h-8 px-2.5 text-[11px]" : "h-9 px-3 text-xs",
        )}
      >
        {subiendo ? (
          <>
            <Loader2 size={14} className="animate-spin" />
            Subiendo {subiendo.hechas + 1 > subiendo.total ? subiendo.total : subiendo.hechas + 1}/{subiendo.total}…
          </>
        ) : (
          <>
            {multiple ? <ImagePlus size={14} /> : <Camera size={14} />}
            {label}
          </>
        )}
      </button>
      {errorLocal && <p className="text-[11px] text-rose-300">{errorLocal}</p>}
    </div>
  );
}

/** Miniaturas; al tocar se abre la foto completa en otra pestaña */
export function GaleriaFotos({
  fotos,
  onQuitar,
  className,
  tam = 64,
}: {
  fotos: Foto[];
  onQuitar?: (f: Foto) => void;
  className?: string;
  tam?: number;
}) {
  if (!fotos.length) return null;
  return (
    <div className={cn("flex flex-wrap gap-2", className)}>
      {fotos.map((f, i) => (
        <div
          key={f.key || f.url}
          className="relative group rounded-lg overflow-hidden border border-white/10 bg-white/[0.05] rv-pop"
          style={{ width: tam, height: tam, animationDelay: `${Math.min(i, 10) * 30}ms` }}
        >
          <a
            href={f.url}
            target="_blank"
            rel="noreferrer"
            title={[f.porNombre, f.fecha ? format(f.fecha, "dd/MM HH:mm") : null].filter(Boolean).join(" · ")}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={f.url} alt={f.etiqueta || "Evidencia"} loading="lazy" className="size-full object-cover" />
          </a>
          {onQuitar && (
            <button
              type="button"
              onClick={() => onQuitar(f)}
              className="absolute top-0.5 right-0.5 size-5 rounded-full bg-black/75 text-white/90 flex items-center justify-center opacity-0 group-hover:opacity-100 focus:opacity-100 transition"
              aria-label="Quitar foto"
            >
              <X size={12} />
            </button>
          )}
        </div>
      ))}
    </div>
  );
}
