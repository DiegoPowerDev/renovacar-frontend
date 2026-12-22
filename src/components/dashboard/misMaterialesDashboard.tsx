"use client";

// Vista del técnico: su cuota del periodo y el material que le entregaron.
import { useEffect } from "react";
import { format } from "date-fns";
import { es } from "date-fns/locale";
import { Boxes, PackageCheck, Target } from "lucide-react";
import { useAuthStore } from "@/stores/useAuthStore";
import { PERIODO_LABEL, usePersonalStore, usoDeCuota } from "@/stores/usePersonalStore";
import { Empty, ProgressRing, stagger, useAhora } from "@/components/kit";
import { cn } from "@/lib/utils";

export default function MisMaterialesDashboard() {
  const profile = useAuthStore((s) => s.profile);
  const { entregas, cuotas, subscribePropio, error } = usePersonalStore();
  const ahora = useAhora(60_000);
  const uid = profile?.uid ?? "";

  useEffect(() => {
    if (uid) subscribePropio(uid);
  }, [uid, subscribePropio]);

  const cuota = cuotas[uid];
  // en gestión el store trae a todos: aquí solo lo propio
  const mias = entregas.filter((e) => e.tecnicoUid === uid);
  const uso = usoDeCuota(cuota, mias, ahora);

  return (
    <div className="flex flex-col gap-6 p-4 md:p-6 lg:p-8">
      <header className="rv-fade-up">
        <h1 className="text-2xl font-semibold text-white flex items-center gap-2">
          <Boxes className="text-emerald-400" size={24} /> Mis materiales
        </h1>
        <p className="text-sm text-white/50 mt-0.5">Lo que te entregaron del almacén y lo que te queda de tu cuota.</p>
      </header>

      {error && <p className="text-sm text-rose-300">No se pudo cargar: {error}</p>}

      <section className="rounded-2xl border border-white/10 bg-white/[0.02] p-5">
        <p className="text-sm font-medium text-white flex items-center gap-2">
          <Target size={16} className="text-amber-300" />
          {cuota ? `Tu cuota ${PERIODO_LABEL[cuota.periodo]}` : "Cuota"}
        </p>
        {uso.length ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4 mt-4">
            {uso.map((u, i) => {
              const color = u.pct > 100 ? "#f43f5e" : u.pct > 80 ? "#f59e0b" : "#10b981";
              return (
                <div key={u.materialId} className="flex flex-col items-center text-center rv-fade-up" style={stagger(i, 60)}>
                  <ProgressRing value={Math.min(u.pct, 100)} size={96} stroke={8} color={color}>
                    <div className="flex flex-col items-center">
                      <span className="text-lg font-semibold text-white tabular-nums">{Math.max(u.restante, 0)}</span>
                      <span className="text-[10px] text-white/45">{u.unidad} libres</span>
                    </div>
                  </ProgressRing>
                  <p className="text-xs text-white/80 mt-2 truncate max-w-full">{u.materialNombre}</p>
                  <p className={cn("text-[11px]", u.restante < 0 ? "text-rose-300" : "text-white/40")}>
                    {u.usado} de {u.cantidad} {u.unidad}
                  </p>
                </div>
              );
            })}
          </div>
        ) : (
          <p className="text-xs text-white/40 mt-2">El dueño aún no te asignó una cuota de material.</p>
        )}
      </section>

      <section className="rounded-2xl border border-white/10 bg-white/[0.02] overflow-hidden">
        <p className="text-sm font-medium text-white px-5 py-4 border-b border-white/[0.06] flex items-center gap-2">
          <PackageCheck size={16} className="text-emerald-400" /> Material recibido
        </p>
        {mias.length === 0 ? (
          <Empty icon={<Boxes size={20} />} title="Aún no recibiste material" />
        ) : (
          <ul>
            {mias.map((e, i) => (
              <li key={e.id} className="flex items-center gap-4 px-5 py-3 border-b border-white/[0.04] rv-fade-in" style={stagger(i, 20, 300)}>
                <div className="min-w-0 flex-1">
                  <p className="text-sm text-white truncate">{e.materialNombre}</p>
                  <p className="text-[11px] text-white/40">
                    Entregado por {e.porNombre} · {format(e.fecha, "dd MMM HH:mm", { locale: es })}
                    {e.placa ? ` · ${e.placa}` : ""}
                  </p>
                </div>
                <span className="text-sm text-white tabular-nums">
                  {e.cantidad} <span className="text-white/40">{e.unidad}</span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
