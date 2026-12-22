"use client";

// Vista del técnico / destajero: sus etapas asignadas. Desde aquí inicia,
// registra avance e incidencias, sube evidencia y termina cada trabajo.
import { useEffect, useMemo, useState } from "react";
import { format } from "date-fns";
import { CheckCircle2, ClipboardList, Coins, Hammer } from "lucide-react";
import { cn } from "@/lib/utils";
import { AREA_LABEL, PASOS, estadoPaso, pasoDesbloqueado, type Area } from "@/lib/flujo";
import { useAuthStore } from "@/stores/useAuthStore";
import { useOrdenesStore, type OrdenTrabajo } from "@/stores/useOrdenesStore";
import { montoPrincipal, useProduccionStore } from "@/stores/useProduccionStore";
import { EstadoPasoBadge, Empty, PlacaBadge, formatoSoles, stagger } from "@/components/kit";
import { EtapaFicha } from "@/components/flujo/PanelesPaso";

type Trabajo = { orden: OrdenTrabajo; etapa: Area };

export default function MisTrabajosDashboard() {
  const uid = useAuthStore((s) => s.profile?.uid);
  const ordenes = useOrdenesStore((s) => s.ordenes);
  const { destajos, subscribe } = useProduccionStore();
  const [verHechos, setVerHechos] = useState(false);

  useEffect(() => {
    if (uid) subscribe("propio", uid);
  }, [uid, subscribe]);

  const trabajos = useMemo(() => {
    const out: Trabajo[] = [];
    for (const o of ordenes) {
      if (o.estado === "CANCELADA") continue;
      for (const a of o.areas) {
        if (o.flujo?.[a]?.responsableUid === uid) out.push({ orden: o, etapa: a });
      }
    }
    return out;
  }, [ordenes, uid]);

  const pendientes = trabajos.filter((t) => estadoPaso(t.orden, t.etapa) !== "APROBADO");
  const hechos = trabajos.filter((t) => estadoPaso(t.orden, t.etapa) === "APROBADO");
  const mios = destajos.filter((d) => d.trabajadorUid === uid && d.estado !== "ANULADO");
  const porCobrar = mios.filter((d) => d.estado === "POR_AUTORIZAR").reduce((a, d) => a + montoPrincipal(d), 0);
  const retenido = mios.filter((d) => d.retencionEstado === "RETENIDA").reduce((a, d) => a + d.retencion, 0);

  return (
    <div className="flex flex-col gap-6 p-4 md:p-6 lg:p-8">
      <header className="rv-fade-up">
        <h1 className="text-2xl font-semibold text-white flex items-center gap-2">
          <Hammer className="text-brand-300" size={24} /> Mis trabajos
        </h1>
        <p className="text-sm text-white/65 mt-0.5">
          Las etapas que tienes asignadas. Sube fotos de evidencia para poder terminarlas.
        </p>
      </header>

      {mios.length > 0 && (
        <div className="grid grid-cols-2 gap-3 max-w-lg">
          <div className="rounded-2xl border border-white/10 bg-white/[0.06] p-4">
            <p className="text-xs text-white/65 flex items-center gap-1.5">
              <Coins size={13} className="text-amber-300" /> Por cobrar (aprobado)
            </p>
            <p className="text-xl font-semibold text-white mt-1">{formatoSoles(porCobrar)}</p>
          </div>
          <div className="rounded-2xl border border-white/10 bg-white/[0.06] p-4">
            <p className="text-xs text-white/65">Retención de garantía</p>
            <p className="text-xl font-semibold text-white mt-1">{formatoSoles(retenido)}</p>
          </div>
        </div>
      )}

      {pendientes.length === 0 ? (
        <Empty
          icon={<ClipboardList size={20} />}
          title="No tienes trabajos pendientes"
          hint="Cuando el jefe de taller te asigne una etapa aparecerá aquí."
        />
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {pendientes.map((t, i) => {
            const bloqueada = !pasoDesbloqueado(t.orden, t.etapa);
            const d = mios.find((x) => x.ordenId === t.orden.id && x.etapa === t.etapa);
            return (
              <article
                key={`${t.orden.id}-${t.etapa}`}
                className={cn("rounded-2xl border border-white/10 bg-zinc-900/85 p-4 rv-fade-up", bloqueada && "opacity-70")}
                style={stagger(i, 50)}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-semibold" style={{ color: PASOS[t.etapa].hex }}>
                        {AREA_LABEL[t.etapa]}
                      </span>
                      <PlacaBadge placa={t.orden.placa} />
                    </div>
                    <p className="text-xs text-white/70 mt-1">
                      {[t.orden.marca, t.orden.modelo].filter(Boolean).join(" ") || "—"} · {t.orden.numero}
                    </p>
                    {t.orden.fechaPrometida && (
                      <p className="text-[11px] text-white/55">Entrega prometida {format(t.orden.fechaPrometida, "dd/MM")}</p>
                    )}
                    {d && (
                      <p className="text-[11px] text-amber-200/90 mt-0.5">Destajo {formatoSoles(d.valorizacion)}</p>
                    )}
                  </div>
                  <EstadoPasoBadge estado={estadoPaso(t.orden, t.etapa)} />
                </div>
                {t.orden.piezas.some((p) => p.trabajos.includes(t.etapa)) && (
                  <p className="text-[11px] text-white/65 mt-2">
                    Piezas:{" "}
                    {t.orden.piezas
                      .filter((p) => p.trabajos.includes(t.etapa))
                      .map((p) => p.nombre)
                      .join(", ")}
                  </p>
                )}
                {t.orden.flujo?.[t.etapa]?.nota && estadoPaso(t.orden, t.etapa) === "OBSERVADO" && (
                  <p className="text-xs mt-2 px-2.5 py-1.5 rounded-lg border text-rose-200 bg-rose-500/10 border-rose-500/20">
                    Corregir: “{t.orden.flujo?.[t.etapa]?.nota}”
                  </p>
                )}
                {bloqueada ? (
                  <p className="text-[11px] text-white/60 mt-3">Aún no te toca: espera que termine la etapa anterior.</p>
                ) : (
                  <EtapaFicha orden={t.orden} paso={t.etapa} />
                )}
              </article>
            );
          })}
        </div>
      )}

      {hechos.length > 0 && (
        <section>
          <button
            type="button"
            onClick={() => setVerHechos((v) => !v)}
            className="text-sm text-white/75 hover:text-white flex items-center gap-2"
          >
            <CheckCircle2 size={15} className="text-emerald-400" /> Trabajos aprobados ({hechos.length}) {verHechos ? "▲" : "▼"}
          </button>
          {verHechos && (
            <ul className="mt-3 flex flex-col gap-1.5">
              {hechos.map((t) => (
                <li
                  key={`${t.orden.id}-${t.etapa}`}
                  className="flex items-center gap-2 text-xs text-white/80 rounded-lg border border-white/[0.08] bg-white/[0.04] px-3 py-2"
                >
                  <span style={{ color: PASOS[t.etapa].hex }}>{AREA_LABEL[t.etapa]}</span>
                  <PlacaBadge placa={t.orden.placa} className="text-[10px]" />
                  <span className="text-white/55 ml-auto">
                    {t.orden.flujo?.[t.etapa]?.fin ? format(t.orden.flujo[t.etapa]!.fin!, "dd/MM/yy") : ""}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
