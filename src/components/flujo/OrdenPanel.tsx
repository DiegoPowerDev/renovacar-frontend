"use client";

import { differenceInCalendarDays, format } from "date-fns";
import { Bot, CalendarClock, Car, Hand, User, X } from "lucide-react";
import { useOrdenesStore } from "@/stores/useOrdenesStore";
import { useAuthStore } from "@/stores/useAuthStore";
import { PlacaBadge, SidePanel, formatoSoles } from "@/components/kit";
import FlujoTimeline from "./FlujoTimeline";

/** Panel lateral con el detalle y el flujo de una orden */
export default function OrdenPanel({
  ordenId,
  onClose,
}: {
  ordenId: string | null;
  onClose: () => void;
}) {
  const verMontos = useAuthStore((s) => s.can)("montos.view");
  const orden = useOrdenesStore((s) =>
    ordenId ? s.ordenes.find((o) => o.id === ordenId) : undefined,
  );

  return (
    <SidePanel open={!!ordenId && !!orden} onClose={onClose}>
      {orden && (
        <div className="flex flex-col">
          <header className="sticky top-0 z-10 bg-zinc-950 border-b border-white/10 px-5 py-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <PlacaBadge placa={orden.placa} />
                  <span className="text-sm font-semibold text-emerald-400">{orden.numero}</span>
                  <span
                    className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-md bg-white/[0.07] border border-white/10 text-white/65"
                    title="Origen del pedido"
                  >
                    {orden.origen === "LAIA" || orden.origen === "laia" ? (
                      <>
                        <Bot size={11} /> Chatbot
                      </>
                    ) : (
                      <>
                        <Hand size={11} /> Manual
                      </>
                    )}
                  </span>
                </div>
                <p className="text-sm text-white mt-2 flex items-center gap-1.5">
                  <User size={13} className="text-white/60" />
                  {orden.clienteNombre || "—"}
                </p>
                <p className="text-xs text-white/65 mt-0.5 flex items-center gap-1.5">
                  <Car size={13} className="text-white/60" />
                  {[orden.marca, orden.modelo].filter(Boolean).join(" ") || "—"}
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="p-2 rounded-lg text-white/75 hover:bg-white/10 hover:text-white"
                aria-label="Cerrar"
              >
                <X size={18} />
              </button>
            </div>

            <div className={`grid ${verMontos ? "grid-cols-3" : "grid-cols-2"} gap-2 mt-4 text-center`}>
              <div className="rounded-lg bg-white/[0.07] px-2 py-2">
                <p className="text-[10px] text-white/60">Ingreso</p>
                <p className="text-xs text-white mt-0.5">
                  {orden.fechaIngreso ? format(orden.fechaIngreso, "dd/MM/yy") : "—"}
                </p>
                {orden.fechaIngreso && !orden.entrega && (
                  <p className="text-[10px] text-white/60">
                    {differenceInCalendarDays(new Date(), orden.fechaIngreso)} días
                  </p>
                )}
              </div>
              <div className="rounded-lg bg-white/[0.07] px-2 py-2">
                <p className="text-[10px] text-white/60 flex items-center justify-center gap-1">
                  <CalendarClock size={10} /> Prometida
                </p>
                <p
                  className={
                    "text-xs mt-0.5 " +
                    (orden.fechaPrometida && !orden.entrega && orden.fechaPrometida < new Date()
                      ? "text-rose-300"
                      : "text-white")
                  }
                >
                  {orden.fechaPrometida ? format(orden.fechaPrometida, "dd/MM/yy") : "—"}
                </p>
              </div>
              {verMontos && (
              <div className="rounded-lg bg-white/[0.07] px-2 py-2">
                <p className="text-[10px] text-white/60">Total</p>
                <p className="text-xs text-white mt-0.5">{formatoSoles(orden.total)}</p>
                {orden.saldoPendiente > 0 && (
                  <p className="text-[10px] text-amber-300">saldo {formatoSoles(orden.saldoPendiente)}</p>
                )}
              </div>
              )}
            </div>
            {orden.observaciones && (
              <p className="text-xs text-white/65 mt-3 bg-white/[0.05] rounded-lg px-3 py-2 border border-white/[0.08]">
                {orden.observaciones}
              </p>
            )}
          </header>

          <div className="p-5">
            <FlujoTimeline ordenId={orden.id} />
          </div>
        </div>
      )}
    </SidePanel>
  );
}
