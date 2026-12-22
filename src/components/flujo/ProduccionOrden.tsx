"use client";

// Resumen de producción de una orden: ficha por etapa, destajos,
// retrabajos y toda la evidencia fotográfica agrupada por paso.
import { useEffect } from "react";
import { format } from "date-fns";
import { Camera, RotateCcw } from "lucide-react";
import { AREA_LABEL, FOTOS_RECEPCION, PASOS, estadoPaso, pasosDeOrden } from "@/lib/flujo";
import { useAuthStore } from "@/stores/useAuthStore";
import { useOrdenesStore } from "@/stores/useOrdenesStore";
import { ESTADO_DESTAJO_LABEL, useProduccionStore } from "@/stores/useProduccionStore";
import { EstadoPasoBadge, formatoSoles } from "@/components/kit";
import { GaleriaFotos } from "./Fotos";

export default function ProduccionOrden({ ordenId }: { ordenId: string }) {
  const orden = useOrdenesStore((s) => s.ordenes.find((o) => o.id === ordenId));
  const can = useAuthStore((s) => s.can);
  const uid = useAuthStore((s) => s.profile?.uid);
  const { destajos, retrabajos, subscribe } = useProduccionStore();
  const gestion = can("produccion.revisar") || can("destajos.valorizar") || can("destajos.pagar");
  const verDinero = can("destajos.valorizar") || can("destajos.pagar");

  useEffect(() => {
    if (uid) subscribe(gestion ? "gestion" : "propio", uid);
  }, [uid, gestion, subscribe]);

  if (!orden) return <p className="text-sm text-white/60">Orden no encontrada.</p>;

  const etapas = orden.areas;
  const dest = destajos.filter((d) => d.ordenId === orden.id && d.estado !== "ANULADO");
  const retr = retrabajos.filter((r) => r.ordenId === orden.id);
  const pasosConFotos = pasosDeOrden(orden).filter((p) => (orden.flujo?.[p]?.evidencias?.length ?? 0) > 0);
  const etiquetaRecepcion = new Map<string, string>(FOTOS_RECEPCION.map((f) => [f.id, f.label]));

  return (
    <div className="flex flex-col gap-5">
      <section>
        <p className="text-[11px] uppercase tracking-wider text-white/55 mb-2">Ficha de producción</p>
        {etapas.length === 0 ? (
          <p className="text-sm text-white/60">Esta orden no tiene etapas de producción.</p>
        ) : (
          <div className="overflow-x-auto rv-scroll rounded-xl border border-white/10">
            <table className="w-full text-[11px]">
              <thead className="bg-white/[0.05]">
                <tr className="text-white/55 text-left">
                  <th className="font-normal px-3 py-2">Etapa</th>
                  <th className="font-normal px-2 py-2">Responsable</th>
                  <th className="font-normal px-2 py-2">Inicio</th>
                  <th className="font-normal px-2 py-2">Fin</th>
                  <th className="font-normal px-3 py-2 text-right">Estado</th>
                </tr>
              </thead>
              <tbody>
                {etapas.map((a) => {
                  const reg = orden.flujo?.[a];
                  const est = estadoPaso(orden, a);
                  return (
                    <tr key={a} className="border-t border-white/[0.06]">
                      <td className="px-3 py-2 whitespace-nowrap text-white/90">
                        <span className="inline-flex items-center gap-1.5">
                          <span className="size-2 rounded-full" style={{ backgroundColor: PASOS[a].hex }} />
                          {AREA_LABEL[a]}
                          {(reg?.reprocesos ?? 0) > 0 && <span className="text-rose-300">↺{reg?.reprocesos}</span>}
                        </span>
                      </td>
                      <td className="px-2 py-2 text-white/80">{reg?.responsableNombre || "—"}</td>
                      <td className="px-2 py-2 text-white/65 tabular-nums">{reg?.inicio ? format(reg.inicio, "dd/MM") : "—"}</td>
                      <td className="px-2 py-2 text-white/65 tabular-nums">
                        {est === "APROBADO" && reg?.fin ? format(reg.fin, "dd/MM") : "—"}
                      </td>
                      <td className="px-3 py-2 text-right">
                        <EstadoPasoBadge estado={est} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {verDinero && dest.length > 0 && (
        <section>
          <p className="text-[11px] uppercase tracking-wider text-white/55 mb-2">Destajos</p>
          <ul className="flex flex-col gap-1.5">
            {dest.map((d) => (
              <li key={d.id} className="flex items-center gap-2 text-xs rounded-lg border border-white/[0.08] bg-white/[0.04] px-3 py-2">
                <span style={{ color: PASOS[d.etapa].hex }}>{AREA_LABEL[d.etapa]}</span>
                <span className="text-white/85">{d.trabajadorNombre}</span>
                <span className="text-white/60 ml-auto">
                  {formatoSoles(d.valorizacion)}
                  {d.retencion > 0 && ` (ret. ${formatoSoles(d.retencion)})`} · {ESTADO_DESTAJO_LABEL[d.estado]}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {retr.length > 0 && (
        <section>
          <p className="text-[11px] uppercase tracking-wider text-white/55 mb-2 flex items-center gap-1.5">
            <RotateCcw size={12} /> Retrabajos ({retr.length})
          </p>
          <ul className="flex flex-col gap-1.5">
            {retr.map((r) => (
              <li key={r.id} className="text-xs rounded-lg border border-white/[0.08] bg-white/[0.04] px-3 py-2">
                <span style={{ color: PASOS[r.etapa].hex }}>{AREA_LABEL[r.etapa]}</span>
                <span className="text-white/55"> · {r.origen === "CALIDAD" ? "Calidad" : "Revisión"} · {format(r.fecha, "dd/MM")}</span>
                <span className={r.estado === "ABIERTO" ? "text-amber-300" : "text-emerald-300"}>
                  {" "}
                  · {r.estado === "ABIERTO" ? "Abierto" : "Corregido"}
                </span>
                <p className="text-white/85 mt-0.5">“{r.motivo}”</p>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section>
        <p className="text-[11px] uppercase tracking-wider text-white/55 mb-2 flex items-center gap-1.5">
          <Camera size={12} /> Evidencia fotográfica
        </p>
        {pasosConFotos.length === 0 ? (
          <p className="text-sm text-white/60">Aún no hay fotos.</p>
        ) : (
          <div className="flex flex-col gap-3">
            {pasosConFotos.map((p) => (
              <div key={p}>
                <p className="text-xs text-white/80 mb-1.5">
                  {p === "CALIDAD" ? "Fotos finales (calidad)" : PASOS[p].label}
                  <span className="text-white/50"> · {orden.flujo?.[p]?.evidencias?.length}</span>
                </p>
                <GaleriaFotos
                  tam={60}
                  fotos={(orden.flujo?.[p]?.evidencias ?? []).map((f) => ({
                    ...f,
                    etiqueta: p === "RECEPCION" ? (etiquetaRecepcion.get(f.etiqueta ?? "") ?? "Daño") : f.etiqueta,
                  }))}
                />
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
