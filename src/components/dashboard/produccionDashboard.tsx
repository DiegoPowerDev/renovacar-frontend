"use client";

// Control de producción (jefe de taller): ficha de cada vehículo activo,
// destajos (pago habilitado y retenciones, los paga el dueño) y retrabajos.
import { useEffect, useMemo, useState } from "react";
import { differenceInCalendarDays, format } from "date-fns";
import {
  AlarmClock,
  Coins,
  Factory,
  Hourglass,
  Loader2,
  RotateCcw,
  ShieldAlert,
  UserX,
  Wrench,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { AREA_LABEL, PASOS, estadoPaso, type Area } from "@/lib/flujo";
import { METODOS_PAGO, metodoPago } from "@/lib/etiquetas";
import { useAuthStore } from "@/stores/useAuthStore";
import { useOrdenesStore, type OrdenTrabajo } from "@/stores/useOrdenesStore";
import {
  ESTADO_DESTAJO_LABEL,
  montoPrincipal,
  useProduccionStore,
  type Destajo,
  type Retrabajo,
} from "@/stores/useProduccionStore";
import {
  EstadoPasoBadge,
  Empty,
  KpiTile,
  PlacaBadge,
  btnGhost,
  btnPrimary,
  formatoSoles,
  inputCls,
  selectCls,
  stagger,
  useAhora,
} from "@/components/kit";
import OrdenPanel from "@/components/flujo/OrdenPanel";

type Tab = "ficha" | "destajos" | "retrabajos";
type FiltroFicha = "TODAS" | "REVISAR" | "SIN_RESP" | "ATRASADAS";

const etapasProd = (o: OrdenTrabajo) => o.areas.filter((a) => a !== "MECANICA");

export default function ProduccionDashboard() {
  const can = useAuthStore((s) => s.can);
  const uid = useAuthStore((s) => s.profile?.uid);
  const ordenes = useOrdenesStore((s) => s.ordenes);
  const { destajos, retrabajos, subscribe, error } = useProduccionStore();
  const ahora = useAhora(60_000);
  const verDestajos = can("destajos.valorizar") || can("destajos.pagar");
  const [tab, setTab] = useState<Tab>("ficha");
  const [filtro, setFiltro] = useState<FiltroFicha>("TODAS");
  const [abierta, setAbierta] = useState<string | null>(null);

  useEffect(() => {
    if (uid) subscribe("gestion", uid);
  }, [uid, subscribe]);

  const activas = useMemo(
    () =>
      ordenes
        .filter((o) => o.estado !== "CANCELADA" && !o.entrega && etapasProd(o).length > 0)
        .sort((a, b) => (a.fechaPrometida?.getTime() ?? Infinity) - (b.fechaPrometida?.getTime() ?? Infinity)),
    [ordenes],
  );

  const atrasada = (o: OrdenTrabajo) => !!o.fechaPrometida && o.fechaPrometida.getTime() < ahora;
  const porRevisar = (o: OrdenTrabajo) => etapasProd(o).some((a) => estadoPaso(o, a) === "TERMINADO");
  const sinResp = (o: OrdenTrabajo) =>
    etapasProd(o).some((a) => estadoPaso(o, a) !== "APROBADO" && !o.flujo?.[a]?.responsableNombre);

  const visibles = activas.filter((o) =>
    filtro === "REVISAR" ? porRevisar(o) : filtro === "SIN_RESP" ? sinResp(o) : filtro === "ATRASADAS" ? atrasada(o) : true,
  );

  const habilitado = destajos.filter((d) => d.estado === "POR_AUTORIZAR");
  const retenido = destajos.filter((d) => d.estado === "PAGADO" && d.retencionEstado === "RETENIDA");
  const abiertos = retrabajos.filter((r) => r.estado === "ABIERTO");

  const tabs: { id: Tab; label: string; n?: number; show: boolean }[] = [
    { id: "ficha", label: "Ficha de producción", n: activas.length, show: true },
    { id: "destajos", label: "Destajos", n: habilitado.length + retenido.length, show: verDestajos },
    { id: "retrabajos", label: "Retrabajos", n: abiertos.length, show: true },
  ];

  return (
    <div className="flex flex-col gap-6 p-4 md:p-6 lg:p-8">
      <header className="rv-fade-up">
        <h1 className="text-2xl font-semibold text-white flex items-center gap-2">
          <Factory className="text-brand-300" size={24} /> Producción
        </h1>
        <p className="text-sm text-white/65 mt-0.5">
          Etapas de cada vehículo, quién lo trabaja, revisiones, destajos y retrabajos.
        </p>
      </header>

      {error && <p className="text-sm text-rose-300">No se pudo cargar todo: {error}</p>}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiTile index={0} label="Vehículos en producción" value={activas.length} icon={<Wrench size={18} />} color="#7d8cff" onClick={() => { setTab("ficha"); setFiltro("TODAS"); }} />
        <KpiTile index={1} label="Etapas por revisar" value={activas.filter(porRevisar).length} icon={<Hourglass size={18} />} color="#38bdf8" onClick={() => { setTab("ficha"); setFiltro("REVISAR"); }} />
        <KpiTile index={2} label="Atrasados" value={activas.filter(atrasada).length} icon={<AlarmClock size={18} />} color="#f43f5e" onClick={() => { setTab("ficha"); setFiltro("ATRASADAS"); }} />
        <KpiTile index={3} label="Retrabajos abiertos" value={abiertos.length} icon={<RotateCcw size={18} />} color="#f59e0b" onClick={() => setTab("retrabajos")} />
      </div>

      <div className="flex gap-1 border-b border-white/10 overflow-x-auto rv-scroll">
        {tabs
          .filter((t) => t.show)
          .map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={cn(
                "relative px-3 py-2.5 text-sm whitespace-nowrap transition-colors",
                tab === t.id ? "text-white" : "text-white/60 hover:text-white/85",
              )}
            >
              {t.label}
              {!!t.n && (
                <span className="ml-1.5 text-[10px] px-1.5 py-0.5 rounded-full bg-white/10 text-white/80 tabular-nums">{t.n}</span>
              )}
              {tab === t.id && <span className="absolute inset-x-2 -bottom-px h-0.5 bg-brand-400 rounded-full rv-fade-in" />}
            </button>
          ))}
      </div>

      {tab === "ficha" && (
        <section className="flex flex-col gap-4">
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ["TODAS", "Todas"],
                ["REVISAR", "Por revisar"],
                ["SIN_RESP", "Sin responsable"],
                ["ATRASADAS", "Atrasadas"],
              ] as [FiltroFicha, string][]
            ).map(([f, l]) => (
              <button
                key={f}
                type="button"
                onClick={() => setFiltro(f)}
                className={cn(
                  "text-xs px-3 h-7 rounded-full border transition",
                  filtro === f ? "bg-brand-600 border-brand-500 text-white" : "border-white/10 text-white/70 hover:text-white",
                )}
              >
                {l}
              </button>
            ))}
          </div>
          {visibles.length === 0 ? (
            <Empty icon={<Factory size={20} />} title="No hay vehículos en esta vista" hint="Las órdenes con etapas de producción aparecen aquí." />
          ) : (
            <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
              {visibles.map((o, i) => (
                <FichaVehiculo key={o.id} orden={o} index={i} atrasada={atrasada(o)} ahora={ahora} onAbrir={() => setAbierta(o.id)} />
              ))}
            </div>
          )}
        </section>
      )}

      {tab === "destajos" && verDestajos && <Destajos destajos={destajos} />}
      {tab === "retrabajos" && <Retrabajos retrabajos={retrabajos} />}

      <OrdenPanel ordenId={abierta} onClose={() => setAbierta(null)} />
    </div>
  );
}

// ---------------------------------------------------------------------
function FichaVehiculo({
  orden,
  index,
  atrasada,
  ahora,
  onAbrir,
}: {
  orden: OrdenTrabajo;
  index: number;
  atrasada: boolean;
  ahora: number;
  onAbrir: () => void;
}) {
  const etapas = etapasProd(orden);
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onAbrir}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onAbrir();
        }
      }}
      className="text-left rounded-2xl border border-white/10 bg-zinc-900/80 p-4 rv-fade-up rv-lift hover:border-white/20 transition-colors cursor-pointer outline-none focus-visible:border-brand-400/70"
      style={stagger(index, 50)}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <PlacaBadge placa={orden.placa} />
            <span className="text-sm font-semibold text-brand-300">{orden.numero}</span>
          </div>
          <p className="text-xs text-white/70 mt-1 truncate">
            {orden.clienteNombre || "—"} · {[orden.marca, orden.modelo].filter(Boolean).join(" ") || "—"}
          </p>
        </div>
        <div className="text-right shrink-0">
          <p className={cn("text-[11px]", atrasada ? "text-rose-300 font-medium" : "text-white/60")}>
            {orden.fechaPrometida ? `Entrega ${format(orden.fechaPrometida, "dd/MM")}` : "Sin fecha prometida"}
          </p>
          {atrasada && orden.fechaPrometida && (
            <p className="text-[10px] text-rose-300/90">{differenceInCalendarDays(ahora, orden.fechaPrometida)} día(s) de atraso</p>
          )}
        </div>
      </div>
      <div className="mt-3 overflow-x-auto rv-scroll">
        <table className="w-full text-[11px]">
          <thead>
            <tr className="text-white/50 text-left">
              <th className="font-normal py-1 pr-2">Etapa</th>
              <th className="font-normal py-1 pr-2">Responsable</th>
              <th className="font-normal py-1 pr-2">Inicio</th>
              <th className="font-normal py-1 pr-2">Fin</th>
              <th className="font-normal py-1 text-right">Estado</th>
            </tr>
          </thead>
          <tbody>
            {etapas.map((a) => {
              const reg = orden.flujo?.[a];
              const est = estadoPaso(orden, a);
              return (
                <tr key={a} className="border-t border-white/[0.06]">
                  <td className="py-1.5 pr-2 whitespace-nowrap">
                    <span className="inline-flex items-center gap-1.5 text-white/90">
                      <span className="size-2 rounded-full" style={{ backgroundColor: PASOS[a].hex }} />
                      {AREA_LABEL[a]}
                      {(reg?.reprocesos ?? 0) > 0 && <span className="text-rose-300">↺{reg?.reprocesos}</span>}
                    </span>
                  </td>
                  <td className="py-1.5 pr-2 text-white/80 truncate max-w-[110px]">
                    {reg?.responsableNombre || <span className="text-amber-300/90">—</span>}
                  </td>
                  <td className="py-1.5 pr-2 text-white/65 tabular-nums">{reg?.inicio ? format(reg.inicio, "dd/MM") : "—"}</td>
                  <td className="py-1.5 pr-2 text-white/65 tabular-nums">
                    {est === "APROBADO" && reg?.fin ? format(reg.fin, "dd/MM") : reg?.terminadoEn ? format(reg.terminadoEn, "dd/MM") : "—"}
                  </td>
                  <td className="py-1.5 text-right">
                    <EstadoPasoBadge estado={est} />
                  </td>
                </tr>
              );
            })}
            {(["CALIDAD", "ENTREGA"] as const).map((p) => (
              <tr key={p} className="border-t border-white/[0.06]">
                <td className="py-1.5 pr-2 text-white/70" colSpan={4}>
                  {PASOS[p].label}
                </td>
                <td className="py-1.5 text-right">
                  <EstadoPasoBadge estado={estadoPaso(orden, p)} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------
function Destajos({ destajos }: { destajos: Destajo[] }) {
  const can = useAuthStore((s) => s.can);
  const paga = can("destajos.pagar");
  const ahora = useAhora(60_000);
  const [filtro, setFiltro] = useState<"PENDIENTES" | "TODOS">("PENDIENTES");
  const activos = destajos.filter((d) => d.estado !== "ANULADO");
  const habilitado = activos.filter((d) => d.estado === "POR_AUTORIZAR");
  const retenido = activos.filter((d) => d.estado === "PAGADO" && d.retencionEstado === "RETENIDA");
  const mes = new Date(ahora);
  mes.setDate(1);
  mes.setHours(0, 0, 0, 0);
  const pagadoMes = activos
    .flatMap((d) => d.pagos)
    .filter((p) => p.fecha >= mes.getTime())
    .reduce((a, p) => a + p.monto, 0);

  const lista = filtro === "PENDIENTES" ? activos.filter((d) => d.estado !== "PAGADO" || d.retencionEstado === "RETENIDA") : activos;

  return (
    <section className="flex flex-col gap-4">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <KpiTile
          index={0}
          label="Pago habilitado (espera al dueño)"
          value={habilitado.reduce((a, d) => a + montoPrincipal(d), 0)}
          format={(n) => formatoSoles(n)}
          icon={<Coins size={18} />}
          color="#f59e0b"
          hint={`${habilitado.length} destajo(s)`}
        />
        <KpiTile
          index={1}
          label="Retención pendiente de liberación"
          value={retenido.reduce((a, d) => a + d.retencion, 0)}
          format={(n) => formatoSoles(n)}
          icon={<ShieldAlert size={18} />}
          color="#a78bfa"
          hint={`${retenido.length} destajo(s)`}
        />
        <KpiTile index={2} label="Pagado este mes" value={pagadoMes} format={(n) => formatoSoles(n)} icon={<Coins size={18} />} color="#10b981" />
      </div>
      {!paga && (
        <p className="text-xs text-white/65 bg-white/[0.05] border border-white/10 rounded-lg px-3 py-2">
          Los pagos de destajo los autoriza el dueño. Aquí ves qué está habilitado y qué queda retenido.
        </p>
      )}
      <div className="flex gap-1.5">
        {(
          [
            ["PENDIENTES", "Pendientes"],
            ["TODOS", "Todos"],
          ] as const
        ).map(([f, l]) => (
          <button
            key={f}
            type="button"
            onClick={() => setFiltro(f)}
            className={cn(
              "text-xs px-3 h-7 rounded-full border transition",
              filtro === f ? "bg-brand-600 border-brand-500 text-white" : "border-white/10 text-white/70 hover:text-white",
            )}
          >
            {l}
          </button>
        ))}
      </div>
      {lista.length === 0 ? (
        <Empty icon={<Coins size={20} />} title="No hay destajos en esta vista" hint="Se crean al asignar un responsable a destajo en una etapa." />
      ) : (
        <div className="flex flex-col gap-2">
          {lista.map((d, i) => (
            <FilaDestajo key={d.id} d={d} index={i} paga={paga} />
          ))}
        </div>
      )}
    </section>
  );
}

function FilaDestajo({ d, index, paga }: { d: Destajo; index: number; paga: boolean }) {
  const { pagarDestajo, liberarRetencion } = useProduccionStore();
  const [metodo, setMetodo] = useState("EFECTIVO");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const accion =
    d.estado === "POR_AUTORIZAR"
      ? { label: `Autorizar y pagar ${formatoSoles(montoPrincipal(d))}`, fn: () => pagarDestajo(d.id, metodo) }
      : d.estado === "PAGADO" && d.retencionEstado === "RETENIDA"
        ? { label: `Liberar retención ${formatoSoles(d.retencion)}`, fn: () => liberarRetencion(d.id, metodo) }
        : null;
  const color =
    d.estado === "POR_AUTORIZAR" ? "#f59e0b" : d.estado === "PAGADO" ? (d.retencionEstado === "RETENIDA" ? "#a78bfa" : "#10b981") : "#94a3b8";

  return (
    <div
      className="rounded-xl border border-white/10 bg-zinc-900/80 px-4 py-3 flex flex-col md:flex-row md:items-center gap-3 rv-fade-up"
      style={stagger(index, 35)}
    >
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-sm font-medium text-white">{d.trabajadorNombre}</span>
          <span className="text-[11px]" style={{ color: PASOS[d.etapa].hex }}>
            {AREA_LABEL[d.etapa]}
          </span>
          <PlacaBadge placa={d.placa} className="text-[10px]" />
          <span className="text-[11px] text-white/55">{d.ordenNumero}</span>
        </div>
        <p className="text-[11px] text-white/65 mt-1">
          Valorización {formatoSoles(d.valorizacion)}
          {d.retencion > 0 && <> · retención {formatoSoles(d.retencion)}</>}
          {d.reprocesos > 0 && <span className="text-rose-300"> · {d.reprocesos} reproceso(s)</span>}
          {d.pagos.length > 0 && (
            <>
              {" "}
              · pagado {formatoSoles(d.pagadoTotal)} ({d.pagos.map((p) => metodoPago(p.metodo)).join(", ")})
            </>
          )}
        </p>
      </div>
      <span
        className="text-[10px] font-medium px-2 py-0.5 rounded-md border self-start md:self-center"
        style={{ color, borderColor: `${color}55`, backgroundColor: `${color}1a` }}
      >
        {d.estado === "PAGADO" && d.retencionEstado === "RETENIDA"
          ? "Retención pendiente"
          : d.estado === "PAGADO" && d.retencionEstado === "LIBERADA"
            ? "Pagado + retención liberada"
            : ESTADO_DESTAJO_LABEL[d.estado]}
      </span>
      {paga && accion && (
        <div className="flex items-center gap-2">
          <select className={cn(selectCls, "h-8 w-32 text-xs")} value={metodo} onChange={(e) => setMetodo(e.target.value)}>
            {METODOS_PAGO.map((m) => (
              <option key={m} value={m}>
                {metodoPago(m)}
              </option>
            ))}
          </select>
          <button
            type="button"
            className={btnPrimary + " h-8 text-xs whitespace-nowrap"}
            disabled={busy}
            onClick={async () => {
              try {
                setBusy(true);
                setError("");
                await accion.fn();
              } catch (e) {
                setError(e instanceof Error ? e.message : "No se pudo registrar el pago");
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy && <Loader2 size={14} className="animate-spin" />} {accion.label}
          </button>
        </div>
      )}
      {error && <p className="text-[11px] text-rose-300 md:basis-full">{error}</p>}
    </div>
  );
}

// ---------------------------------------------------------------------
function Retrabajos({ retrabajos }: { retrabajos: Retrabajo[] }) {
  const can = useAuthStore((s) => s.can);
  const [filtro, setFiltro] = useState<"ABIERTO" | "TODOS">("ABIERTO");
  const lista = filtro === "ABIERTO" ? retrabajos.filter((r) => r.estado === "ABIERTO") : retrabajos;
  const costo = retrabajos.reduce((a, r) => a + r.costoEstimado, 0);
  const horas = retrabajos.reduce((a, r) => a + r.horasAdicionales, 0);
  const porEtapa = useMemo(() => {
    const m = new Map<Area, number>();
    retrabajos.forEach((r) => m.set(r.etapa, (m.get(r.etapa) ?? 0) + 1));
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }, [retrabajos]);

  return (
    <section className="flex flex-col gap-4">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <KpiTile index={0} label="Retrabajos registrados" value={retrabajos.length} icon={<RotateCcw size={18} />} color="#f59e0b" hint={`${retrabajos.filter((r) => r.estado === "ABIERTO").length} abiertos`} />
        <KpiTile index={1} label="Costo estimado por errores" value={costo} format={(n) => formatoSoles(n)} icon={<Coins size={18} />} color="#f43f5e" />
        <KpiTile index={2} label="Horas adicionales" value={horas} format={(n) => `${n.toFixed(1)} h`} icon={<Hourglass size={18} />} color="#38bdf8" />
      </div>
      {porEtapa.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {porEtapa.map(([a, n]) => (
            <span
              key={a}
              className="text-[11px] px-2.5 py-1 rounded-full border"
              style={{ color: PASOS[a].hex, borderColor: `${PASOS[a].hex}55`, backgroundColor: `${PASOS[a].hex}14` }}
            >
              {AREA_LABEL[a]}: {n}
            </span>
          ))}
        </div>
      )}
      <div className="flex gap-1.5">
        {(
          [
            ["ABIERTO", "Abiertos"],
            ["TODOS", "Todos"],
          ] as const
        ).map(([f, l]) => (
          <button
            key={f}
            type="button"
            onClick={() => setFiltro(f)}
            className={cn(
              "text-xs px-3 h-7 rounded-full border transition",
              filtro === f ? "bg-brand-600 border-brand-500 text-white" : "border-white/10 text-white/70 hover:text-white",
            )}
          >
            {l}
          </button>
        ))}
      </div>
      {lista.length === 0 ? (
        <Empty icon={<UserX size={20} />} title="Sin retrabajos en esta vista" hint="Se registran al devolver una etapa o en el control de calidad." />
      ) : (
        <div className="flex flex-col gap-2">
          {lista.map((r, i) => (
            <FilaRetrabajo key={r.id} r={r} index={i} editable={can("produccion.revisar")} />
          ))}
        </div>
      )}
    </section>
  );
}

function FilaRetrabajo({ r, index, editable }: { r: Retrabajo; index: number; editable: boolean }) {
  const editar = useProduccionStore((s) => s.editarRetrabajo);
  const [horas, setHoras] = useState(String(r.horasAdicionales || ""));
  const [costo, setCosto] = useState(String(r.costoEstimado || ""));
  const [busy, setBusy] = useState(false);
  const cambiado = horas !== String(r.horasAdicionales || "") || costo !== String(r.costoEstimado || "");

  return (
    <div className="rounded-xl border border-white/10 bg-zinc-900/80 px-4 py-3 rv-fade-up" style={stagger(index, 35)}>
      <div className="flex items-start gap-3 flex-wrap">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-[11px] font-medium" style={{ color: PASOS[r.etapa].hex }}>
              {AREA_LABEL[r.etapa]}
            </span>
            <PlacaBadge placa={r.placa} className="text-[10px]" />
            <span className="text-[11px] text-white/55">{r.ordenNumero}</span>
            <span className="text-[10px] px-1.5 py-0.5 rounded bg-white/[0.08] text-white/70">
              {r.origen === "CALIDAD" ? `Calidad${r.severidad ? ` · ${r.severidad === "RECHAZADO" ? "rechazado" : "observado"}` : ""}` : "Revisión de etapa"}
            </span>
          </div>
          <p className="text-sm text-white/90 mt-1">“{r.motivo}”</p>
          <p className="text-[11px] text-white/60 mt-0.5">
            Responsable: {r.responsableNombre || "—"} · registró {r.creadoPorNombre || "—"} · {format(r.fecha, "dd/MM HH:mm")}
          </p>
        </div>
        <span
          className={cn(
            "text-[10px] font-medium px-2 py-0.5 rounded-md border",
            r.estado === "ABIERTO"
              ? "text-amber-300 border-amber-500/30 bg-amber-500/10"
              : "text-emerald-300 border-emerald-500/30 bg-emerald-500/10",
          )}
        >
          {r.estado === "ABIERTO" ? "Abierto" : "Corregido"}
        </span>
      </div>
      <div className="flex items-center gap-2 mt-2">
        {editable ? (
          <>
            <input
              className={cn(inputCls, "h-8 w-28 text-xs")}
              inputMode="decimal"
              placeholder="Horas extra"
              value={horas}
              onChange={(e) => setHoras(e.target.value.replace(/[^\d.]/g, ""))}
            />
            <input
              className={cn(inputCls, "h-8 w-32 text-xs")}
              inputMode="decimal"
              placeholder="Costo S/"
              value={costo}
              onChange={(e) => setCosto(e.target.value.replace(/[^\d.]/g, ""))}
            />
            {cambiado && (
              <button
                type="button"
                className={btnGhost + " h-8 text-xs"}
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    await editar(r.id, { horasAdicionales: Number(horas) || 0, costoEstimado: Number(costo) || 0 });
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                {busy && <Loader2 size={14} className="animate-spin" />} Guardar
              </button>
            )}
          </>
        ) : (
          <p className="text-[11px] text-white/60">
            {r.horasAdicionales} h · {formatoSoles(r.costoEstimado)}
          </p>
        )}
      </div>
    </div>
  );
}
