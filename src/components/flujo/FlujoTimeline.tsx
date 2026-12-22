"use client";

import { useEffect, useMemo, useState } from "react";
import { formatDistanceToNow, format } from "date-fns";
import { es } from "date-fns/locale";
import {
  Check,
  Loader2,
  Lock,
  MessageSquareWarning,
  Package,
  Play,
  Undo2,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  AREAS,
  AREAS_TODAS,
  AREA_LABEL,
  PASOS,
  estadoPaso,
  prerequisitos,
  resumenFlujo,
  type Area,
  type PasoId,
} from "@/lib/flujo";
import { useOrdenesStore, type OrdenTrabajo } from "@/stores/useOrdenesStore";
import { useAuthStore } from "@/stores/useAuthStore";
import { useCatalogoStore } from "@/stores/useCatalogoStore";
import { useAlmacenStore } from "@/stores/useAlmacenStore";
import {
  AreaChip,
  Bar,
  EstadoPasoBadge,
  ProgressRing,
  btnDanger,
  btnGhost,
  btnPrimary,
  formatoSoles,
  inputCls,
  selectCls,
  stagger,
} from "@/components/kit";
import { PASO_ICON, RESPONSABLE } from "./pasoMeta";
import { useProduccionStore } from "@/stores/useProduccionStore";
import { CalidadPanel, EntregaPanel, EtapaFicha, PagoExtra, RecepcionPanel, tienePanel } from "./PanelesPaso";

type Accion = { paso: PasoId; tipo: "aprobar" | "observar" } | null;

function hace(d?: Date | null) {
  if (!d) return null;
  return formatDistanceToNow(d, { addSuffix: true, locale: es });
}

export default function FlujoTimeline({ ordenId }: { ordenId: string }) {
  // Siempre leer la orden del store: se actualiza en tiempo real
  const orden = useOrdenesStore((s) => s.ordenes.find((o) => o.id === ordenId));
  const { iniciarPaso, aprobarPaso, observarPaso, actualizarAreas } = useOrdenesStore();
  const can = useAuthStore((s) => s.can);
  const servicios = useCatalogoStore((s) => s.servicios);
  const materiales = useAlmacenStore((s) => s.materiales);

  const [accion, setAccion] = useState<Accion>(null);
  const [nota, setNota] = useState("");
  const [devolverA, setDevolverA] = useState<Area | "">("");
  const [recibidoPor, setRecibidoPor] = useState("");
  const [km, setKm] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");

  const resumen = useMemo(() => (orden ? resumenFlujo(orden) : null), [orden]);

  // Destajos, retrabajos y personal para la ficha de producción
  const uid = useAuthStore((s) => s.profile?.uid);
  const gestion = can("produccion.revisar") || can("destajos.valorizar") || can("destajos.pagar");
  const subscribeProd = useProduccionStore((s) => s.subscribe);
  useEffect(() => {
    if (uid) subscribeProd(gestion ? "gestion" : "propio", uid);
  }, [uid, gestion, subscribeProd]);

  if (!orden || !resumen) {
    return <p className="text-sm text-white/60">Orden no encontrada.</p>;
  }

  const cancelada = orden.estado === "CANCELADA";

  const run = async (key: string, fn: () => Promise<void>) => {
    try {
      setBusy(key);
      setError("");
      await fn();
      setAccion(null);
      setNota("");
      setDevolverA("");
      setRecibidoPor("");
      setKm("");
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "No se pudo completar la acción");
    } finally {
      setBusy(null);
    }
  };

  const abrir = (paso: PasoId, tipo: "aprobar" | "observar") => {
    setError("");
    setNota("");
    setAccion((a) => (a?.paso === paso && a.tipo === tipo ? null : { paso, tipo }));
  };

  // Áreas: editable mientras el área no haya empezado
  const puedeEditarAreas = can("ordenes.write") && !cancelada && !orden.entrega;
  const toggleArea = (a: Area) =>
    run(`areas-${a}`, () =>
      actualizarAreas(
        orden.numero,
        orden.areas.includes(a) ? orden.areas.filter((x) => x !== a) : [...orden.areas, a],
      ),
    );

  /** materiales que se descontarán al iniciar un área (vista previa) */
  const previewConsumo = (area: Area) => {
    // La lista de ítems no está en el store; mostramos la receta de los
    // servicios del catálogo de esa área como referencia.
    const servs = servicios.filter((s) => s.area === area && s.receta.length);
    if (!servs.length) return null;
    const nombres = new Map(materiales.map((m) => [m.id, m]));
    return servs.slice(0, 3).map((s) => (
      <span key={s.id} className="block">
        {s.nombre}:{" "}
        {s.receta
          .map((r) => {
            const m = nombres.get(r.materialId);
            return m ? `${r.cantidad} ${m.unidad} ${m.nombre}` : null;
          })
          .filter(Boolean)
          .join(", ")}
      </span>
    ));
  };

  return (
    <div className="flex flex-col gap-5">
      {/* Cabecera: progreso + áreas */}
      <div className="flex items-center gap-4 p-4 rounded-2xl border border-white/10 bg-white/[0.05] rv-fade-up">
        <ProgressRing
          value={resumen.progreso}
          size={84}
          stroke={8}
          color={cancelada ? "#f43f5e" : resumen.terminado ? "#10b981" : "#fbbf24"}
        >
          <span className="text-lg font-semibold text-white tabular-nums">{resumen.progreso}%</span>
        </ProgressRing>
        <div className="min-w-0 flex-1">
          <p className="text-sm text-white font-medium">
            {cancelada
              ? "Orden cancelada"
              : resumen.terminado
                ? "Flujo completado 🎉"
                : `${resumen.aprobados} de ${resumen.total} pasos aprobados`}
          </p>
          <p className="text-xs text-white/60 mt-0.5">
            {resumen.actuales.length > 0 && !cancelada
              ? `Ahora: ${resumen.actuales.map((p) => PASOS[p].label).join(" · ")}`
              : "—"}
          </p>
          <div className="flex flex-wrap gap-1.5 mt-2.5">
            {[...AREAS_TODAS.filter((a) => !AREAS.includes(a) && orden.areas.includes(a)), ...AREAS].map((a) => {
              const activa = orden.areas.includes(a);
              const est = activa ? estadoPaso(orden, a) : undefined;
              const bloqueada = activa && est !== "PENDIENTE";
              if (!puedeEditarAreas) {
                return activa ? <AreaChip key={a} area={a} estado={est} /> : null;
              }
              return (
                <button
                  key={a}
                  type="button"
                  disabled={!!busy || bloqueada}
                  onClick={() => toggleArea(a)}
                  title={
                    bloqueada
                      ? "No se puede quitar: el área ya empezó"
                      : activa
                        ? "Quitar área"
                        : "Agregar área"
                  }
                  className={cn(
                    "text-[11px] px-2.5 py-1 rounded-full border transition active:scale-95",
                    activa ? "font-medium" : "border-dashed border-white/20 text-white/60 hover:text-white/80",
                    bloqueada && "cursor-not-allowed",
                  )}
                  style={
                    activa
                      ? {
                          color: PASOS[a].hex,
                          borderColor: `${PASOS[a].hex}66`,
                          backgroundColor: `${PASOS[a].hex}1a`,
                        }
                      : undefined
                  }
                >
                  {busy === `areas-${a}` ? "…" : activa ? "✓ " : "+ "}
                  {AREA_LABEL[a]}
                </button>
              );
            })}
            {orden.areas.length === 0 && !puedeEditarAreas && (
              <span className="text-[11px] text-white/60">Sin áreas asignadas</span>
            )}
          </div>
        </div>
      </div>

      {orden.areas.length === 0 && !cancelada && (
        <p className="text-xs text-amber-300/90 bg-amber-500/10 border border-amber-500/20 rounded-lg px-3 py-2 rv-fade-in">
          Esta orden no tiene áreas. Agrega las etapas de producción que lleva el trabajo.
        </p>
      )}

      {error && (
        <p className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/25 rounded-lg px-3 py-2 rv-pop">
          {error}
        </p>
      )}

      {/* Línea de tiempo */}
      <ol className="relative">
        {resumen.pasos.map((p, i) => {
          const cfg = PASOS[p.id];
          const Icon = PASO_ICON[p.id];
          const reg = orden.flujo?.[p.id];
          const ultimo = i === resumen.pasos.length - 1;
          const permitido = can(cfg.permiso);
          const activo = p.desbloqueado && p.estado !== "APROBADO" && !cancelada;
          const faltan = prerequisitos(orden, p.id)
            .filter((x) => estadoPaso(orden, x) !== "APROBADO")
            .map((x) => PASOS[x].label);

          const conPanel = tienePanel(p.id);
          const puedeIniciar =
            !conPanel && activo && permitido && cfg.conProceso && (p.estado === "PENDIENTE" || p.estado === "OBSERVADO");
          const puedeAprobar =
            !conPanel &&
            activo &&
            permitido &&
            (cfg.conProceso ? p.estado === "EN_PROCESO" || p.estado === "OBSERVADO" : true);
          const puedeObservar =
            !conPanel &&
            permitido &&
            !cancelada &&
            p.desbloqueado &&
            p.id !== "ENTREGA" &&
            (p.estado !== "APROBADO" || (p.id === "CALIDAD" && !orden.entrega));

          const color =
            p.estado === "APROBADO"
              ? cfg.hex
              : p.estado === "OBSERVADO"
                ? "#f43f5e"
                : p.estado === "EN_PROCESO" || p.estado === "TERMINADO"
                  ? cfg.hex
                  : activo
                    ? "rgb(255 255 255 / 0.6)"
                    : "rgb(255 255 255 / 0.2)";

          const accionAqui = accion?.paso === p.id ? accion.tipo : null;

          return (
            <li key={p.id} className="relative flex gap-3 pb-5 rv-fade-up" style={stagger(i, 55)}>
              {/* conector */}
              {!ultimo && (
                <div className="absolute left-[19px] top-10 bottom-0 w-0.5 bg-white/8 overflow-hidden">
                  <div
                    className="w-full h-full origin-top"
                    style={{
                      backgroundColor: cfg.hex,
                      transform: `scaleY(${p.estado === "APROBADO" ? 1 : p.estado === "EN_PROCESO" ? 0.5 : 0})`,
                      transition: "transform 0.8s cubic-bezier(0.22, 1, 0.36, 1)",
                    }}
                  />
                </div>
              )}

              {/* nodo (self-start: no estirarse a la altura de la fila) */}
              <div className="relative shrink-0 self-start size-10">
                {activo && (
                  <span
                    className="absolute inset-0 rounded-full rv-ping"
                    style={{ backgroundColor: `${p.estado === "EN_PROCESO" ? cfg.hex : "#ffffff"}55` }}
                  />
                )}
                <div
                  className={cn(
                    "relative size-10 rounded-full flex items-center justify-center border-2 transition-colors duration-500",
                    p.estado === "APROBADO" && "rv-pop",
                  )}
                  style={{
                    borderColor: color,
                    backgroundColor: p.estado === "APROBADO" ? cfg.hex : "rgb(9 9 11)",
                    color: p.estado === "APROBADO" ? "#000" : color,
                  }}
                >
                  {p.estado === "APROBADO" ? (
                    <Check size={18} strokeWidth={3} />
                  ) : !p.desbloqueado ? (
                    <Lock size={14} />
                  ) : (
                    <Icon size={17} />
                  )}
                </div>
              </div>

              {/* contenido */}
              <div
                className={cn(
                  "flex-1 min-w-0 rounded-xl border px-3.5 py-3 transition-colors",
                  activo ? "border-white/15 bg-white/[0.05]" : "border-white/[0.08] bg-white/[0.04]",
                  !p.desbloqueado && "opacity-60",
                )}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-white flex items-center gap-2">
                      {cfg.label}
                    </p>
                    <p className="text-[11px] text-white/60">{cfg.descripcion}</p>
                  </div>
                  <EstadoPasoBadge estado={p.estado} />
                </div>

                {/* detalle registrado */}
                {reg?.porNombre && p.estado !== "PENDIENTE" && (
                  <p className="text-[11px] text-white/65 mt-2">
                    {p.estado === "APROBADO"
                      ? "Aprobado"
                      : p.estado === "EN_PROCESO"
                        ? "Iniciado"
                        : p.estado === "TERMINADO"
                          ? "Terminado"
                          : "Observado"}{" "}
                    por{" "}
                    <span className="text-white/85">{reg.porNombre}</span>{" "}
                    {hace(p.estado === "APROBADO" ? reg.fin : reg.inicio) ?? ""}
                    {p.estado === "APROBADO" && reg.inicio && reg.fin && cfg.conProceso && (
                      <span className="text-white/55">
                        {" "}· duró {formatDistanceToNow(reg.inicio, { locale: es }).replace("alrededor de ", "")}
                      </span>
                    )}
                  </p>
                )}
                {p.id === "CALIDAD" && orden.controlCalidad?.fecha && p.estado === "APROBADO" && !reg?.porNombre && (
                  <p className="text-[11px] text-white/65 mt-2">
                    Inspector: {orden.controlCalidad.inspector || "—"} ·{" "}
                    {format(orden.controlCalidad.fecha, "dd/MM/yyyy HH:mm")}
                  </p>
                )}
                {reg?.nota && (
                  <p
                    className={cn(
                      "text-xs mt-2 px-2.5 py-1.5 rounded-lg border",
                      p.estado === "OBSERVADO"
                        ? "text-rose-200 bg-rose-500/10 border-rose-500/20"
                        : "text-white/80 bg-white/[0.07] border-white/10",
                    )}
                  >
                    “{reg.nota}”
                  </p>
                )}

                {/* consumo de materiales */}
                {reg?.consumo && reg.consumo.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {reg.consumo.map((c) => (
                      <span
                        key={c.materialId}
                        className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-md bg-orange-500/10 text-orange-200 border border-orange-500/20"
                      >
                        <Package size={10} /> −{c.cantidad} {c.unidad} {c.nombre}
                      </span>
                    ))}
                  </div>
                )}

                {/* pago: barra de avance */}
                {p.id === "PAGO" && orden.total > 0 && can("montos.view") && (
                  <div className="mt-2.5">
                    <div className="flex justify-between text-[11px] mb-1">
                      <span className="text-white/65">
                        Pagado {formatoSoles(orden.totalPagado)} de {formatoSoles(orden.total)}
                      </span>
                      <span className={orden.saldoPendiente > 0 ? "text-amber-300" : "text-emerald-300"}>
                        {orden.saldoPendiente > 0 ? `Saldo ${formatoSoles(orden.saldoPendiente)}` : "Pagado completo"}
                      </span>
                    </div>
                    <Bar
                      value={(orden.totalPagado / orden.total) * 100}
                      color={orden.saldoPendiente > 0 ? "#fbbf24" : "#2dd4bf"}
                    />
                  </div>
                )}

                {/* bloqueos / responsable */}
                {!p.desbloqueado && faltan.length > 0 && !cancelada && (
                  <p className="text-[11px] text-white/60 mt-2 flex items-center gap-1">
                    <Lock size={11} /> Espera: {faltan.join(", ")}
                  </p>
                )}
                {activo && !permitido && !conPanel && (
                  <p className="text-[11px] text-white/60 mt-2">
                    Lo aprueba: <span className="text-white/75">{RESPONSABLE[cfg.permiso] ?? cfg.permiso}</span>
                  </p>
                )}

                {/* acciones */}
                {(puedeIniciar || puedeAprobar || puedeObservar) && (
                  <div className="flex flex-wrap gap-2 mt-3">
                    {puedeIniciar && (
                      <button
                        type="button"
                        className={btnGhost + " h-8 text-xs"}
                        disabled={!!busy}
                        onClick={() => run(`ini-${p.id}`, () => iniciarPaso(orden.numero, p.id))}
                      >
                        {busy === `ini-${p.id}` ? <Loader2 size={14} className="animate-spin" /> : <Play size={14} />}
                        {p.estado === "OBSERVADO" ? "Retomar trabajo" : "Iniciar trabajo"}
                      </button>
                    )}
                    {puedeAprobar && (
                      <button
                        type="button"
                        className={btnPrimary + " h-8 text-xs"}
                        disabled={
                          !!busy ||
                          (p.id === "PAGO" && ((orden.saldoPendiente > 0 && !orden.excepcionSaldo) || !(orden.total > 0)))
                        }
                        title={p.id === "PAGO" && orden.saldoPendiente > 0 ? "Aún hay saldo pendiente" : undefined}
                        onClick={() => abrir(p.id, "aprobar")}
                      >
                        <Check size={14} /> Aprobar
                      </button>
                    )}
                    {puedeObservar && (
                      <button
                        type="button"
                        className={btnDanger + " h-8 text-xs"}
                        disabled={!!busy}
                        onClick={() => abrir(p.id, "observar")}
                      >
                        {p.id === "CALIDAD" ? <Undo2 size={14} /> : <MessageSquareWarning size={14} />}
                        {p.id === "CALIDAD" ? "Observar / devolver" : "Observar"}
                      </button>
                    )}
                  </div>
                )}

                {/* paneles propios */}
                {cfg.area && cfg.area !== "MECANICA" && orden.areas.includes(cfg.area) && (
                  <EtapaFicha orden={orden} paso={cfg.area} />
                )}
                {p.id === "RECEPCION" && <RecepcionPanel orden={orden} />}
                {p.id === "CALIDAD" && (p.desbloqueado || orden.controlCalidad) && <CalidadPanel orden={orden} />}
                {p.id === "ENTREGA" && <EntregaPanel orden={orden} />}
                {p.id === "PAGO" && <PagoExtra orden={orden} />}

                {/* aviso de consumo al iniciar */}
                {puedeIniciar && cfg.area && !reg?.consumo && previewConsumo(cfg.area) && (
                  <p className="text-[10px] text-white/55 mt-2 leading-relaxed">
                    Al iniciar se descontará del almacén según la receta de los servicios de esta orden.
                  </p>
                )}

                {/* formulario inline */}
                {accionAqui && (
                  <form
                    className="mt-3 flex flex-col gap-2 rv-fade-up"
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (accionAqui === "aprobar") {
                        run(`ok-${p.id}`, () =>
                          aprobarPaso(orden.numero, p.id, {
                            nota,
                            recibidoPor,
                            kilometraje: km ? Number(km) : undefined,
                          }),
                        );
                      } else {
                        run(`obs-${p.id}`, () =>
                          observarPaso(orden.numero, p.id, nota, {
                            devolverA: devolverA || undefined,
                          }),
                        );
                      }
                    }}
                  >
                    {accionAqui === "aprobar" && p.id === "ENTREGA" && (
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          className={inputCls}
                          placeholder="Recibido por *"
                          value={recibidoPor}
                          onChange={(e) => setRecibidoPor(e.target.value)}
                          autoFocus
                        />
                        <input
                          className={inputCls}
                          placeholder="Kilometraje"
                          inputMode="numeric"
                          value={km}
                          onChange={(e) => setKm(e.target.value.replace(/[^\d]/g, ""))}
                        />
                      </div>
                    )}
                    {accionAqui === "observar" && p.id === "CALIDAD" && orden.areas.length > 0 && (
                      <select
                        className={selectCls}
                        value={devolverA}
                        onChange={(e) => setDevolverA(e.target.value as Area | "")}
                      >
                        <option value="">Solo dejar observación</option>
                        {orden.areas.map((a) => (
                          <option key={a} value={a}>
                            Devolver a {AREA_LABEL[a]}
                          </option>
                        ))}
                      </select>
                    )}
                    <textarea
                      className={cn(inputCls, "h-auto min-h-16 py-2 resize-none")}
                      placeholder={
                        accionAqui === "observar"
                          ? "Motivo de la observación *"
                          : "Nota (opcional)"
                      }
                      value={nota}
                      onChange={(e) => setNota(e.target.value)}
                      autoFocus={p.id !== "ENTREGA"}
                    />
                    <div className="flex gap-2 justify-end">
                      <button type="button" className={btnGhost + " h-8 text-xs"} onClick={() => setAccion(null)}>
                        Cancelar
                      </button>
                      <button
                        type="submit"
                        disabled={!!busy || (accionAqui === "observar" && !nota.trim())}
                        className={(accionAqui === "aprobar" ? btnPrimary : btnDanger) + " h-8 text-xs"}
                      >
                        {busy ? <Loader2 size={14} className="animate-spin" /> : null}
                        {accionAqui === "aprobar"
                          ? p.id === "ENTREGA"
                            ? "Confirmar entrega"
                            : `Aprobar ${cfg.label.toLowerCase()}`
                          : "Enviar observación"}
                      </button>
                    </div>
                  </form>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

export type { OrdenTrabajo };
