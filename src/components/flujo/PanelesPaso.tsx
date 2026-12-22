"use client";

// Paneles de cada paso del flujo: ficha de producción, recepción con fotos,
// control de calidad con checklist, entrega con condiciones y excepción de saldo.
import { useEffect, useMemo, useState } from "react";
import { format, formatDistanceToNow } from "date-fns";
import { es } from "date-fns/locale";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  CircleDashed,
  Coins,
  Flag,
  Loader2,
  MessageSquarePlus,
  Play,
  RotateCcw,
  ShieldCheck,
  UserCog,
  XCircle,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  AREA_LABEL,
  CHECKLIST_QC,
  FOTOS_RECEPCION,
  PASOS,
  RESULTADO_QC_LABEL,
  checklistEntrega,
  claveQC,
  estadoPaso,
  etapasDeObservaciones,
  faltantesParaTerminar,
  pasoDesbloqueado,
  type Area,
  type ChecklistQC,
  type MarcaQC,
  type Modalidad,
  type PasoId,
  type ResultadoQC,
  type TipoAvance,
} from "@/lib/flujo";
import { useAuthStore } from "@/stores/useAuthStore";
import { useOrdenesStore, fotosRecepcionFaltantes, type OrdenTrabajo } from "@/stores/useOrdenesStore";
import {
  ESTADO_DESTAJO_LABEL,
  idDestajo,
  puedeTrabajarEtapa,
  useProduccionStore,
} from "@/stores/useProduccionStore";
import { btnDanger, btnGhost, btnPrimary, formatoSoles, inputCls, selectCls } from "@/components/kit";
import { GaleriaFotos, SubirFotos } from "./Fotos";
import { leerCostoPlanilla } from "@/stores/useFinanzasStore";

const COMBUSTIBLE = ["Reserva", "1/4", "1/2", "3/4", "Lleno"];

function useAccion() {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  const run = async (key: string, fn: () => Promise<unknown>, after?: () => void) => {
    try {
      setBusy(key);
      setError("");
      await fn();
      after?.();
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo completar la acción");
    } finally {
      setBusy(null);
    }
  };
  return { busy, error, setError, run };
}

function ErrorMsg({ msg }: { msg: string }) {
  if (!msg) return null;
  return (
    <p className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/25 rounded-lg px-3 py-2 rv-pop">{msg}</p>
  );
}

function Spin({ on }: { on: boolean }) {
  return on ? <Loader2 size={14} className="animate-spin" /> : null;
}

const fecha = (d?: Date | null) => (d ? format(d, "dd/MM HH:mm") : "—");

// =====================================================================
// FICHA DE PRODUCCIÓN (una etapa)
// =====================================================================
export function EtapaFicha({ orden, paso }: { orden: OrdenTrabajo; paso: Area }) {
  const can = useAuthStore((s) => s.can);
  const uid = useAuthStore((s) => s.profile?.uid);
  const personal = useProduccionStore((s) => s.personal);
  const destajo = useProduccionStore((s) => s.destajos.find((d) => d.id === idDestajo(orden.id, paso)));
  const prod = useProduccionStore();
  const iniciarPaso = useOrdenesStore((s) => s.iniciarPaso);
  const { busy, error, run } = useAccion();

  const reg = orden.flujo?.[paso];
  const est = estadoPaso(orden, paso);
  const cfg = PASOS[paso];
  const desbloqueado = pasoDesbloqueado(orden, paso);
  const cancelada = orden.estado === "CANCELADA";
  const revisor = can("produccion.revisar");
  const valoriza = can("destajos.valorizar");
  const trabaja = puedeTrabajarEtapa(orden, paso, uid, can) || revisor;
  const verDinero = valoriza || can("destajos.pagar") || (!!uid && destajo?.trabajadorUid === uid);
  const abierta = !cancelada && est !== "APROBADO";
  const faltan = faltantesParaTerminar(reg);

  const [form, setForm] = useState<null | "asignar" | "avance" | "terminar" | "devolver">(null);
  // asignación
  const [personaUid, setPersonaUid] = useState(reg?.responsableUid ?? "");
  const [nombreLibre, setNombreLibre] = useState(reg?.responsableUid ? "" : (reg?.responsableNombre ?? ""));
  const [modalidad, setModalidad] = useState<Modalidad>(reg?.modalidad ?? "DESTAJO");
  const [valorizacion, setValorizacion] = useState(destajo ? String(destajo.valorizacion) : "");
  const [retencion, setRetencion] = useState(destajo ? String(destajo.retencion) : "");
  const [tipoTrabajo, setTipoTrabajo] = useState(destajo?.tipoTrabajo ?? "");
  // planilla: costo de mano de obra definido a mano (solo quien valoriza)
  const [costoPl, setCostoPl] = useState<Awaited<ReturnType<typeof leerCostoPlanilla>>>(null);
  const [recarga, setRecarga] = useState(0);
  const [plHoras, setPlHoras] = useState("");
  const [plTarifa, setPlTarifa] = useState("");
  const [plMonto, setPlMonto] = useState("");
  useEffect(() => {
    if (!valoriza) return;
    let vivo = true;
    leerCostoPlanilla(orden.id, paso)
      .then((c) => vivo && setCostoPl(c))
      .catch(() => undefined);
    return () => {
      vivo = false;
    };
  }, [valoriza, orden.id, paso, recarga]);
  // avance / terminar / devolver
  const [tipoAvance, setTipoAvance] = useState<TipoAvance>("AVANCE");
  const [texto, setTexto] = useState("");
  const [horas, setHoras] = useState("");
  const [costo, setCosto] = useState("");

  const cerrar = () => {
    setForm(null);
    setTexto("");
    setHoras("");
    setCosto("");
  };

  const abrirAsignar = () => {
    setPersonaUid(reg?.responsableUid ?? "");
    setNombreLibre(reg?.responsableUid ? "" : (reg?.responsableNombre ?? ""));
    setModalidad(reg?.modalidad ?? (valoriza ? "DESTAJO" : "PLANILLA"));
    setValorizacion(destajo && destajo.estado !== "ANULADO" ? String(destajo.valorizacion) : "");
    setRetencion(destajo && destajo.estado !== "ANULADO" ? String(destajo.retencion) : "");
    setTipoTrabajo(destajo?.tipoTrabajo ?? "");
    const pl = costoPl && !costoPl.anulado ? costoPl : null;
    setPlHoras(pl?.horas ? String(pl.horas) : "");
    setPlTarifa(pl?.tarifaHora ? String(pl.tarifaHora) : "");
    setPlMonto(pl ? String(pl.monto) : "");
    setForm(form === "asignar" ? null : "asignar");
  };

  const val = Number(valorizacion) || 0;
  const plCalculado = (Number(plHoras) || 0) * (Number(plTarifa) || 0);
  const plTotal = plMonto.trim() !== "" ? Number(plMonto) || 0 : Math.round(plCalculado * 100) / 100;
  const persona = personal.find((p) => p.uid === personaUid);

  return (
    <div className="mt-3 flex flex-col gap-3">
      {/* Ficha */}
      <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-[11px] rounded-lg bg-white/[0.05] border border-white/[0.08] px-3 py-2">
        <div className="col-span-2 flex items-center justify-between gap-2">
          <span className="text-white/60">Responsable</span>
          <span className="text-white font-medium truncate">
            {reg?.responsableNombre || <span className="text-amber-300 font-normal">Sin asignar</span>}
            {reg?.modalidad && (
              <span className="ml-1.5 text-[10px] px-1.5 py-0.5 rounded bg-white/[0.08] text-white/70 font-normal">
                {reg.modalidad === "DESTAJO" ? "Destajo" : "Planilla"}
              </span>
            )}
          </span>
        </div>
        <span className="text-white/60">Inicio</span>
        <span className="text-white/85 text-right tabular-nums">{fecha(reg?.inicio)}</span>
        <span className="text-white/60">{est === "APROBADO" ? "Fin" : "Terminado"}</span>
        <span className="text-white/85 text-right tabular-nums">
          {fecha(est === "APROBADO" ? reg?.fin : reg?.terminadoEn)}
        </span>
        {(reg?.reprocesos ?? 0) > 0 && (
          <>
            <span className="text-white/60">Reprocesos</span>
            <span className="text-rose-300 text-right">{reg?.reprocesos}</span>
          </>
        )}
        {reg?.revisadoPor && est === "APROBADO" && (
          <>
            <span className="text-white/60">Revisó</span>
            <span className="text-white/85 text-right truncate">{reg.revisadoPor}</span>
          </>
        )}
      </div>

      {/* Mano de obra de planilla */}
      {valoriza && reg?.modalidad === "PLANILLA" && (
        <div className="flex items-center gap-2 text-[11px] rounded-lg border border-violet-400/20 bg-violet-400/[0.07] px-3 py-2">
          <Coins size={14} className="text-violet-300 shrink-0" />
          <p className="flex-1 text-white/85">
            {costoPl && !costoPl.anulado ? (
              <>
                Mano de obra {formatoSoles(costoPl.monto)}
                {costoPl.horas && costoPl.tarifaHora && Math.abs(costoPl.horas * costoPl.tarifaHora - costoPl.monto) < 0.01 ? (
                  <span className="text-white/60">
                    {" "}
                    · {costoPl.horas} h × {formatoSoles(costoPl.tarifaHora)}
                  </span>
                ) : null}
              </>
            ) : (
              <span className="text-amber-200/90">Planilla sin costo de mano de obra: defínelo para que el margen sea real.</span>
            )}
          </p>
          {abierta ? (
            <button type="button" onClick={abrirAsignar} className="text-violet-200 hover:text-white underline-offset-2 hover:underline shrink-0">
              {costoPl && !costoPl.anulado ? "Cambiar" : "Definir"}
            </button>
          ) : null}
        </div>
      )}

      {/* Destajo */}
      {destajo && destajo.estado !== "ANULADO" && verDinero && (
        <div className="flex items-center gap-2 text-[11px] rounded-lg border border-amber-500/20 bg-amber-500/[0.07] px-3 py-2">
          <Coins size={14} className="text-amber-300 shrink-0" />
          <div className="flex-1 min-w-0">
            <p className="text-white/85">
              Destajo {formatoSoles(destajo.valorizacion)}
              {destajo.retencion > 0 && (
                <span className="text-white/60"> · retención {formatoSoles(destajo.retencion)}</span>
              )}
            </p>
            <p className="text-white/60">
              {ESTADO_DESTAJO_LABEL[destajo.estado]}
              {destajo.estado === "PAGADO" && destajo.retencionEstado === "RETENIDA" && " · retención pendiente de liberación"}
              {destajo.estado === "POR_AUTORIZAR" && " · espera autorización del dueño"}
            </p>
          </div>
        </div>
      )}

      {/* Evidencia */}
      {(reg?.evidencias?.length ?? 0) > 0 && (
        <GaleriaFotos
          fotos={reg!.evidencias!}
          onQuitar={
            abierta && trabaja
              ? (f) => run(`quitar-${f.key}`, () => prod.quitarEvidencia(orden.numero, paso, f.key))
              : undefined
          }
        />
      )}

      {/* Avances */}
      {(reg?.avances?.length ?? 0) > 0 && (
        <ul className="flex flex-col gap-1.5">
          {reg!.avances!.slice(-4).map((a) => (
            <li
              key={a.id}
              className={cn(
                "text-[11px] rounded-lg px-2.5 py-1.5 border",
                a.tipo === "INCIDENCIA"
                  ? "border-rose-500/25 bg-rose-500/[0.08] text-rose-100"
                  : a.tipo === "MATERIAL"
                    ? "border-orange-500/25 bg-orange-500/[0.08] text-orange-100"
                    : "border-white/[0.08] bg-white/[0.04] text-white/85",
              )}
            >
              <span className="font-medium">
                {a.tipo === "INCIDENCIA" ? "Incidencia" : a.tipo === "MATERIAL" ? "Pide material" : "Avance"}
              </span>
              <span className="text-white/55">
                {" "}
                · {a.porNombre} · {formatDistanceToNow(a.fecha, { addSuffix: true, locale: es })}
              </span>
              <p className="mt-0.5 whitespace-pre-wrap">{a.texto}</p>
            </li>
          ))}
          {reg!.avances!.length > 4 && (
            <li className="text-[10px] text-white/55">+{reg!.avances!.length - 4} anteriores</li>
          )}
        </ul>
      )}

      {/* Acciones */}
      {abierta && desbloqueado && (
        <div className="flex flex-wrap gap-2">
          {revisor && est !== "TERMINADO" && (
            <button type="button" className={btnGhost + " h-8 text-xs"} disabled={!!busy} onClick={abrirAsignar}>
              <UserCog size={14} /> {reg?.responsableNombre ? "Cambiar responsable" : "Asignar responsable"}
            </button>
          )}
          {trabaja && (est === "PENDIENTE" || est === "OBSERVADO") && reg?.responsableNombre && (
            <button
              type="button"
              className={btnGhost + " h-8 text-xs"}
              disabled={!!busy}
              onClick={() => run("ini", () => iniciarPaso(orden.numero, paso))}
            >
              {busy === "ini" ? <Loader2 size={14} className="animate-spin" /> : <Play size={14} />}
              {est === "OBSERVADO" ? "Retomar (corrección)" : "Iniciar trabajo"}
            </button>
          )}
          {trabaja && (est === "EN_PROCESO" || est === "OBSERVADO" || est === "TERMINADO") && (
            <SubirFotos
              ordenId={orden.id}
              paso={paso}
              compacto
              label="Fotos de evidencia"
              onSubidas={(f) => prod.agregarEvidencia(orden.numero, paso, f)}
            />
          )}
          {trabaja && (est === "EN_PROCESO" || est === "OBSERVADO") && (
            <button
              type="button"
              className={btnGhost + " h-8 text-xs"}
              disabled={!!busy}
              onClick={() => setForm(form === "avance" ? null : "avance")}
            >
              <MessageSquarePlus size={14} /> Avance / incidencia
            </button>
          )}
          {trabaja && est === "EN_PROCESO" && (
            <button
              type="button"
              className={btnPrimary + " h-8 text-xs"}
              disabled={!!busy || faltan.length > 0}
              title={faltan.length ? `Falta: ${faltan.join(" y ")}` : undefined}
              onClick={() => setForm(form === "terminar" ? null : "terminar")}
            >
              <Flag size={14} /> Terminar etapa
            </button>
          )}
          {revisor && est === "TERMINADO" && (
            <>
              <button
                type="button"
                className={btnPrimary + " h-8 text-xs"}
                disabled={!!busy}
                onClick={() => run("rev-ok", () => prod.revisarEtapa(orden.numero, paso, { aprobado: true }))}
              >
                <Spin on={busy === "rev-ok"} /> <Check size={14} /> Aprobar revisión
              </button>
              <button
                type="button"
                className={btnDanger + " h-8 text-xs"}
                disabled={!!busy}
                onClick={() => setForm(form === "devolver" ? null : "devolver")}
              >
                <RotateCcw size={14} /> Devolver
              </button>
            </>
          )}
        </div>
      )}

      {abierta && desbloqueado && est === "EN_PROCESO" && faltan.length > 0 && trabaja && (
        <p className="text-[11px] text-white/60">Para terminar: {faltan.join(" y ")}.</p>
      )}
      {abierta && est === "TERMINADO" && !revisor && (
        <p className="text-[11px] text-sky-300/90">Terminado · espera la revisión del jefe de taller.</p>
      )}

      {/* Formularios */}
      {form === "asignar" && (
        <form
          className="flex flex-col gap-2 rounded-xl border border-white/10 bg-white/[0.04] p-3 rv-fade-up"
          onSubmit={(e) => {
            e.preventDefault();
            const nombre = persona?.nombre ?? nombreLibre.trim();
            run(
              "asignar",
              () =>
                prod.asignarResponsable(orden.numero, paso, {
                  persona: { uid: persona?.uid ?? null, nombre },
                  modalidad,
                  valorizacion: Number(valorizacion),
                  retencion: Number(retencion || 0),
                  tipoTrabajo,
                  ...(modalidad === "PLANILLA" && valoriza
                    ? { costoPlanilla: { monto: plTotal, horas: Number(plHoras) || null, tarifaHora: Number(plTarifa) || null } }
                    : {}),
                }),
              () => {
                cerrar();
                setRecarga((n) => n + 1);
              },
            );
          }}
        >
          <label className="text-[11px] text-white/65">Responsable de {cfg.label.toLowerCase()}</label>
          <select className={selectCls} value={personaUid} onChange={(e) => setPersonaUid(e.target.value)}>
            <option value="">Otra persona (sin cuenta)…</option>
            {personal.map((p) => (
              <option key={p.uid} value={p.uid}>
                {p.nombre}
              </option>
            ))}
          </select>
          {!personaUid && (
            <input
              className={inputCls}
              placeholder="Nombre del trabajador *"
              value={nombreLibre}
              onChange={(e) => setNombreLibre(e.target.value)}
            />
          )}
          <div className="grid grid-cols-2 gap-1 p-0.5 rounded-lg bg-white/[0.06]">
            {(["DESTAJO", "PLANILLA"] as Modalidad[]).map((m) => (
              <button
                key={m}
                type="button"
                disabled={m === "DESTAJO" && !valoriza}
                onClick={() => setModalidad(m)}
                className={cn(
                  "h-7 rounded-md text-xs transition disabled:opacity-40",
                  modalidad === m ? "bg-brand-600 text-white" : "text-white/70 hover:text-white",
                )}
              >
                {m === "DESTAJO" ? "Destajo" : "Planilla / sueldo fijo"}
              </button>
            ))}
          </div>
          {modalidad === "DESTAJO" && (
            <>
              <input
                className={inputCls}
                placeholder="Tipo de trabajo (opcional)"
                value={tipoTrabajo}
                onChange={(e) => setTipoTrabajo(e.target.value)}
              />
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[10px] text-white/60">Valorización S/ *</label>
                  <input
                    className={inputCls}
                    inputMode="decimal"
                    placeholder="0.00"
                    value={valorizacion}
                    onChange={(e) => setValorizacion(e.target.value.replace(/[^\d.]/g, ""))}
                  />
                </div>
                <div>
                  <label className="text-[10px] text-white/60">Retención de garantía S/</label>
                  <input
                    className={inputCls}
                    inputMode="decimal"
                    placeholder="0.00"
                    value={retencion}
                    onChange={(e) => setRetencion(e.target.value.replace(/[^\d.]/g, ""))}
                  />
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {[
                  { l: "Sin retención", v: 0 },
                  { l: "25%", v: 0.25 },
                  { l: "La mitad", v: 0.5 },
                ].map((r) => (
                  <button
                    key={r.l}
                    type="button"
                    disabled={!val}
                    onClick={() => setRetencion(String(Math.round(val * r.v * 100) / 100))}
                    className="text-[10px] px-2 h-6 rounded-md border border-white/10 bg-white/[0.05] text-white/75 hover:text-white disabled:opacity-40"
                  >
                    {r.l}
                  </button>
                ))}
                {val > 0 && (
                  <span className="text-[10px] text-white/60 self-center ml-auto">
                    Se paga al aprobar: {formatoSoles(Math.max(0, val - (Number(retencion) || 0)))}
                  </span>
                )}
              </div>
            </>
          )}
          {modalidad === "PLANILLA" && valoriza && (
            <div className="flex flex-col gap-2 rounded-lg border border-violet-400/20 bg-violet-400/[0.05] p-2.5 rv-fade-in">
              <p className="text-[11px] text-white/75">
                Costo de mano de obra de esta etapa <span className="text-white/50">(sueldo definido a mano, entra al margen)</span>
              </p>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="text-[10px] text-white/60">Horas</label>
                  <input
                    className={inputCls}
                    inputMode="decimal"
                    placeholder="0"
                    value={plHoras}
                    onChange={(e) => {
                      setPlHoras(e.target.value.replace(/[^\d.]/g, ""));
                      setPlMonto("");
                    }}
                  />
                </div>
                <div>
                  <label className="text-[10px] text-white/60">S/ por hora</label>
                  <input
                    className={inputCls}
                    inputMode="decimal"
                    placeholder="0.00"
                    value={plTarifa}
                    onChange={(e) => {
                      setPlTarifa(e.target.value.replace(/[^\d.]/g, ""));
                      setPlMonto("");
                    }}
                  />
                </div>
                <div>
                  <label className="text-[10px] text-white/60">Total S/</label>
                  <input
                    className={inputCls}
                    inputMode="decimal"
                    placeholder={plCalculado > 0 ? plCalculado.toFixed(2) : "0.00"}
                    value={plMonto}
                    onChange={(e) => setPlMonto(e.target.value.replace(/[^\d.]/g, ""))}
                  />
                </div>
              </div>
              <p className="text-[10px] text-white/55">
                {plTotal > 0
                  ? `Se cargará ${formatoSoles(plTotal)} como mano de obra de ${cfg.label.toLowerCase()}.`
                  : "Puedes dejarlo vacío y definirlo después."}
              </p>
            </div>
          )}
          <div className="flex gap-2 justify-end">
            <button type="button" className={btnGhost + " h-8 text-xs"} onClick={cerrar}>
              Cancelar
            </button>
            <button type="submit" className={btnPrimary + " h-8 text-xs"} disabled={!!busy}>
              <Spin on={busy === "asignar"} /> Guardar
            </button>
          </div>
        </form>
      )}

      {form === "avance" && (
        <form
          className="flex flex-col gap-2 rounded-xl border border-white/10 bg-white/[0.04] p-3 rv-fade-up"
          onSubmit={(e) => {
            e.preventDefault();
            run("avance", () => prod.registrarAvance(orden.numero, paso, { tipo: tipoAvance, texto }), cerrar);
          }}
        >
          <div className="grid grid-cols-3 gap-1 p-0.5 rounded-lg bg-white/[0.06]">
            {(
              [
                ["AVANCE", "Avance"],
                ["INCIDENCIA", "Incidencia"],
                ["MATERIAL", "Pedir material"],
              ] as [TipoAvance, string][]
            ).map(([t, l]) => (
              <button
                key={t}
                type="button"
                onClick={() => setTipoAvance(t)}
                className={cn(
                  "h-7 rounded-md text-[11px] transition",
                  tipoAvance === t ? "bg-brand-600 text-white" : "text-white/70 hover:text-white",
                )}
              >
                {l}
              </button>
            ))}
          </div>
          <textarea
            className={cn(inputCls, "h-auto min-h-16 py-2 resize-none")}
            placeholder={
              tipoAvance === "MATERIAL"
                ? "¿Qué material y cuánto necesitas?"
                : tipoAvance === "INCIDENCIA"
                  ? "¿Qué pasó?"
                  : "¿Qué se avanzó?"
            }
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            autoFocus
          />
          <div className="flex gap-2 justify-end">
            <button type="button" className={btnGhost + " h-8 text-xs"} onClick={cerrar}>
              Cancelar
            </button>
            <button type="submit" className={btnPrimary + " h-8 text-xs"} disabled={!!busy || !texto.trim()}>
              <Spin on={busy === "avance"} /> Registrar
            </button>
          </div>
        </form>
      )}

      {form === "terminar" && (
        <form
          className="flex flex-col gap-2 rounded-xl border border-white/10 bg-white/[0.04] p-3 rv-fade-up"
          onSubmit={(e) => {
            e.preventDefault();
            run("terminar", () => prod.terminarEtapa(orden.numero, paso, { nota: texto }), cerrar);
          }}
        >
          <p className="text-[11px] text-white/70">
            Se marcará como terminada con {reg?.evidencias?.length ?? 0} foto(s) de evidencia.
            {revisor ? " Como jefe de taller puedes aprobarla de una vez." : " El jefe de taller la revisará."}
          </p>
          <textarea
            className={cn(inputCls, "h-auto min-h-14 py-2 resize-none")}
            placeholder="Observaciones (opcional)"
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
          />
          <div className="flex flex-wrap gap-2 justify-end">
            <button type="button" className={btnGhost + " h-8 text-xs"} onClick={cerrar}>
              Cancelar
            </button>
            <button type="submit" className={(revisor ? btnGhost : btnPrimary) + " h-8 text-xs"} disabled={!!busy}>
              <Spin on={busy === "terminar"} /> Terminar
            </button>
            {revisor && (
              <button
                type="button"
                className={btnPrimary + " h-8 text-xs"}
                disabled={!!busy}
                onClick={() =>
                  run("terminar-ok", () => prod.terminarEtapa(orden.numero, paso, { nota: texto, aprobar: true }), cerrar)
                }
              >
                <Spin on={busy === "terminar-ok"} /> Terminar y aprobar
              </button>
            )}
          </div>
        </form>
      )}

      {form === "devolver" && (
        <form
          className="flex flex-col gap-2 rounded-xl border border-rose-500/20 bg-rose-500/[0.05] p-3 rv-fade-up"
          onSubmit={(e) => {
            e.preventDefault();
            run(
              "devolver",
              () =>
                prod.revisarEtapa(orden.numero, paso, {
                  aprobado: false,
                  nota: texto,
                  horasAdicionales: Number(horas) || 0,
                  costoEstimado: Number(costo) || 0,
                }),
              cerrar,
            );
          }}
        >
          <p className="text-[11px] text-rose-200/90">Se registra un retrabajo y la etapa vuelve al responsable.</p>
          <textarea
            className={cn(inputCls, "h-auto min-h-14 py-2 resize-none")}
            placeholder="¿Qué hay que corregir? *"
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            autoFocus
          />
          <div className="grid grid-cols-2 gap-2">
            <input
              className={inputCls}
              inputMode="decimal"
              placeholder="Horas extra (estim.)"
              value={horas}
              onChange={(e) => setHoras(e.target.value.replace(/[^\d.]/g, ""))}
            />
            <input
              className={inputCls}
              inputMode="decimal"
              placeholder="Costo estimado S/"
              value={costo}
              onChange={(e) => setCosto(e.target.value.replace(/[^\d.]/g, ""))}
            />
          </div>
          <div className="flex gap-2 justify-end">
            <button type="button" className={btnGhost + " h-8 text-xs"} onClick={cerrar}>
              Cancelar
            </button>
            <button type="submit" className={btnDanger + " h-8 text-xs"} disabled={!!busy || !texto.trim()}>
              <Spin on={busy === "devolver"} /> Devolver para corregir
            </button>
          </div>
        </form>
      )}

      <ErrorMsg msg={error} />
    </div>
  );
}

// =====================================================================
// RECEPCIÓN: evidencia inicial
// =====================================================================
export function RecepcionPanel({ orden }: { orden: OrdenTrabajo }) {
  const can = useAuthStore((s) => s.can);
  const prod = useProduccionStore();
  const aprobarPaso = useOrdenesStore((s) => s.aprobarPaso);
  const { busy, error, setError, run } = useAccion();
  const reg = orden.flujo?.RECEPCION;
  const est = estadoPaso(orden, "RECEPCION");
  const editable = can("ordenes.write") && est !== "APROBADO" && orden.estado !== "CANCELADA";
  const fotos = reg?.evidencias ?? [];
  const porSlot = new Map(fotos.map((f) => [f.etiqueta, f]));
  const danos = fotos.filter((f) => f.etiqueta === "dano");
  const faltan = fotosRecepcionFaltantes(orden);

  const [km, setKm] = useState(orden.kilometraje != null ? String(orden.kilometraje) : "");
  const [comb, setComb] = useState(orden.nivelCombustible ?? "");
  const [acc, setAcc] = useState(orden.recepcion?.accesorios ?? "");
  const [dan, setDan] = useState(orden.recepcion?.danos ?? "");
  const cambiado =
    km !== (orden.kilometraje != null ? String(orden.kilometraje) : "") ||
    comb !== (orden.nivelCombustible ?? "") ||
    acc !== (orden.recepcion?.accesorios ?? "") ||
    dan !== (orden.recepcion?.danos ?? "");

  const guardar = () =>
    prod.guardarRecepcion(orden.numero, {
      kilometraje: km ? Number(km) : null,
      nivelCombustible: comb || null,
      accesorios: acc,
      danos: dan,
    });

  if (!editable) {
    return (
      <div className="mt-3 flex flex-col gap-2">
        {fotos.length > 0 && <GaleriaFotos fotos={fotos} tam={56} />}
        <p className="text-[11px] text-white/65">
          Km: <span className="text-white/85">{orden.kilometraje ?? "—"}</span> · Combustible:{" "}
          <span className="text-white/85">{orden.nivelCombustible || "—"}</span>
          {orden.recepcion?.accesorios && <> · Accesorios: <span className="text-white/85">{orden.recepcion.accesorios}</span></>}
        </p>
        {orden.recepcion?.danos && <p className="text-[11px] text-white/65">Daños: {orden.recepcion.danos}</p>}
      </div>
    );
  }

  return (
    <div className="mt-3 flex flex-col gap-3">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {FOTOS_RECEPCION.map((s) => {
          const f = porSlot.get(s.id);
          return (
            <div
              key={s.id}
              className={cn(
                "relative rounded-lg border overflow-hidden aspect-[4/3] flex flex-col items-center justify-center text-center",
                f ? "border-emerald-500/30" : s.obligatoria ? "border-amber-500/30 border-dashed" : "border-white/10 border-dashed",
              )}
            >
              {f ? (
                <a href={f.url} target="_blank" rel="noreferrer" className="absolute inset-0">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={f.url} alt={s.label} className="size-full object-cover" />
                </a>
              ) : null}
              <div className={cn("relative z-10 w-full px-1.5 py-1", f ? "mt-auto bg-black/70" : "")}>
                <p className="text-[10px] text-white/85 leading-tight">
                  {s.label}
                  {s.obligatoria && !f && <span className="text-amber-300"> *</span>}
                </p>
                <SubirFotos
                  ordenId={orden.id}
                  paso="RECEPCION"
                  etiqueta={s.id}
                  multiple={false}
                  compacto
                  label={f ? "Cambiar" : "Foto"}
                  className="mt-1 items-center"
                  onError={setError}
                  onSubidas={(fs) => prod.agregarEvidencia(orden.numero, "RECEPCION", fs)}
                />
              </div>
            </div>
          );
        })}
      </div>

      <div className="flex items-center gap-2 flex-wrap">
        <SubirFotos
          ordenId={orden.id}
          paso="RECEPCION"
          etiqueta="dano"
          compacto
          label="Fotos de daños específicos"
          onSubidas={(fs) => prod.agregarEvidencia(orden.numero, "RECEPCION", fs)}
        />
        <GaleriaFotos
          fotos={danos}
          tam={44}
          onQuitar={(f) => run(`q-${f.key}`, () => prod.quitarEvidencia(orden.numero, "RECEPCION", f.key))}
        />
      </div>

      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className="text-[10px] text-white/60">Kilometraje *</label>
          <input
            className={inputCls}
            inputMode="numeric"
            placeholder="0"
            value={km}
            onChange={(e) => setKm(e.target.value.replace(/[^\d]/g, ""))}
          />
        </div>
        <div>
          <label className="text-[10px] text-white/60">Combustible *</label>
          <select className={selectCls} value={comb} onChange={(e) => setComb(e.target.value)}>
            <option value="">—</option>
            {COMBUSTIBLE.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
      </div>
      <input
        className={inputCls}
        placeholder="Accesorios / objetos relevantes (gata, llanta de repuesto, radio…)"
        value={acc}
        onChange={(e) => setAcc(e.target.value)}
      />
      <textarea
        className={cn(inputCls, "h-auto min-h-14 py-2 resize-none")}
        placeholder="Daños específicos que trae el vehículo"
        value={dan}
        onChange={(e) => setDan(e.target.value)}
      />

      {faltan.length > 0 && (
        <p className="text-[11px] text-amber-300/90">Faltan fotos: {faltan.join(", ")}.</p>
      )}
      <div className="flex flex-wrap gap-2 justify-end">
        {cambiado && (
          <button type="button" className={btnGhost + " h-8 text-xs"} disabled={!!busy} onClick={() => run("guardar", guardar)}>
            <Spin on={busy === "guardar"} /> Guardar datos
          </button>
        )}
        <button
          type="button"
          className={btnPrimary + " h-8 text-xs"}
          disabled={!!busy || faltan.length > 0 || !km || !comb}
          onClick={() =>
            run("aprobar", async () => {
              if (cambiado) await guardar();
              await aprobarPaso(orden.numero, "RECEPCION");
            })
          }
        >
          <Spin on={busy === "aprobar"} /> <Check size={14} /> Aprobar recepción
        </button>
      </div>
      <ErrorMsg msg={error} />
    </div>
  );
}

// =====================================================================
// CONTROL DE CALIDAD
// =====================================================================
const MARCAS: { v: MarcaQC; l: string; cls: string }[] = [
  { v: "ok", l: "OK", cls: "bg-emerald-500/20 text-emerald-200 border-emerald-500/40" },
  { v: "obs", l: "Obs.", cls: "bg-rose-500/20 text-rose-200 border-rose-500/40" },
  { v: "na", l: "N/A", cls: "bg-white/10 text-white/75 border-white/20" },
];

export function CalidadPanel({ orden }: { orden: OrdenTrabajo }) {
  const can = useAuthStore((s) => s.can);
  const prod = useProduccionStore();
  const { busy, error, run } = useAccion();
  const est = estadoPaso(orden, "CALIDAD");
  const desbloqueado = pasoDesbloqueado(orden, "CALIDAD");
  const editable = can("calidad.write") && desbloqueado && est !== "APROBADO" && orden.estado !== "CANCELADA";
  const fotos = orden.flujo?.CALIDAD?.evidencias ?? [];
  const cc = orden.controlCalidad;

  const [abierto, setAbierto] = useState(false);
  const [check, setCheck] = useState<ChecklistQC>({});
  const [resultado, setResultado] = useState<ResultadoQC | null>(null);
  const [obs, setObs] = useState("");
  const [devolver, setDevolver] = useState<Area[]>([]);
  const [horas, setHoras] = useState("");
  const [costo, setCosto] = useState("");

  const total = CHECKLIST_QC.reduce((a, s) => a + s.items.length, 0);
  const marcados = Object.keys(check).length;
  const conObs = Object.values(check).filter((m) => m === "obs").length;
  const sugeridas = useMemo(() => etapasDeObservaciones(check, orden.areas), [check, orden.areas]);


  const marcarSeccion = (sid: (typeof CHECKLIST_QC)[number]["id"], m: MarcaQC) =>
    setCheck((c) => {
      const n = { ...c };
      CHECKLIST_QC.find((s) => s.id === sid)!.items.forEach((it) => (n[claveQC(sid, it)] = m));
      return n;
    });

  const enviar = () =>
    run(
      "qc",
      () =>
        prod.registrarInspeccion(orden.numero, {
          resultado: resultado!,
          checklist: check,
          observaciones: obs,
          devolverA: resultado === "APROBADO" ? [] : devolver,
          horasAdicionales: Number(horas) || 0,
          costoEstimado: Number(costo) || 0,
        }),
      () => {
        setAbierto(false);
        setCheck({});
        setResultado(null);
        setObs("");
        setDevolver([]);
      },
    );

  return (
    <div className="mt-3 flex flex-col gap-3">
      {cc && (
        <div
          className={cn(
            "text-[11px] rounded-lg border px-3 py-2",
            cc.aprobado
              ? "border-emerald-500/25 bg-emerald-500/[0.07] text-emerald-100"
              : cc.resultado === "RECHAZADO"
                ? "border-rose-500/25 bg-rose-500/[0.07] text-rose-100"
                : "border-amber-500/25 bg-amber-500/[0.07] text-amber-100",
          )}
        >
          <p className="font-medium flex items-center gap-1.5">
            {cc.aprobado ? <CheckCircle2 size={13} /> : cc.resultado === "RECHAZADO" ? <XCircle size={13} /> : <AlertTriangle size={13} />}
            Última inspección: {RESULTADO_QC_LABEL[cc.resultado ?? (cc.aprobado ? "APROBADO" : "OBSERVADO")]}
            <span className="font-normal text-white/60">
              · {cc.inspector || "—"} · {fecha(cc.fecha)} · intento {cc.intentos ?? 1}
            </span>
          </p>
          {cc.observaciones && <p className="mt-0.5 text-white/80">“{cc.observaciones}”</p>}
        </div>
      )}

      {fotos.length > 0 && (
        <div>
          <p className="text-[10px] uppercase tracking-wider text-white/55 mb-1.5">Fotos finales</p>
          <GaleriaFotos
            fotos={fotos}
            tam={56}
            onQuitar={editable ? (f) => run(`q-${f.key}`, () => prod.quitarEvidencia(orden.numero, "CALIDAD", f.key)) : undefined}
          />
        </div>
      )}

      {editable && (
        <div className="flex flex-wrap gap-2">
          <SubirFotos
            ordenId={orden.id}
            paso="CALIDAD"
            compacto
            label="Fotos finales"
            onSubidas={(fs) => prod.agregarEvidencia(orden.numero, "CALIDAD", fs)}
          />
          <button
            type="button"
            className={btnPrimary + " h-8 text-xs"}
            onClick={() => setAbierto((a) => !a)}
          >
            <ShieldCheck size={14} /> {abierto ? "Ocultar checklist" : "Hacer inspección"}
          </button>
        </div>
      )}

      {editable && abierto && (
        <div className="flex flex-col gap-3 rounded-xl border border-white/10 bg-white/[0.04] p-3 rv-fade-up">
          {CHECKLIST_QC.map((sec) => (
            <div key={sec.id}>
              <div className="flex items-center justify-between mb-1.5">
                <p className="text-xs font-medium text-white">{sec.label}</p>
                <div className="flex gap-1">
                  <button
                    type="button"
                    className="text-[10px] text-emerald-300/90 hover:text-emerald-200"
                    onClick={() => marcarSeccion(sec.id, "ok")}
                  >
                    Todo OK
                  </button>
                  <span className="text-white/30">·</span>
                  <button
                    type="button"
                    className="text-[10px] text-white/60 hover:text-white"
                    onClick={() => marcarSeccion(sec.id, "na")}
                  >
                    No aplica
                  </button>
                </div>
              </div>
              <div className="flex flex-col gap-1">
                {sec.items.map((it) => {
                  const k = claveQC(sec.id, it);
                  return (
                    <div key={k} className="flex items-center justify-between gap-2">
                      <span className="text-[11px] text-white/80">{it}</span>
                      <div className="flex gap-1">
                        {MARCAS.map((m) => (
                          <button
                            key={m.v}
                            type="button"
                            onClick={() => setCheck((c) => ({ ...c, [k]: m.v }))}
                            className={cn(
                              "text-[10px] px-2 h-6 rounded-md border transition",
                              check[k] === m.v ? m.cls : "border-white/10 text-white/50 hover:text-white/80",
                            )}
                          >
                            {m.l}
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}

          <p className="text-[11px] text-white/60">
            {marcados}/{total} ítems revisados{conObs > 0 && <span className="text-rose-300"> · {conObs} con observación</span>}
          </p>

          <div className="grid grid-cols-3 gap-1.5">
            {(["APROBADO", "OBSERVADO", "RECHAZADO"] as ResultadoQC[]).map((r) => (
              <button
                key={r}
                type="button"
                disabled={r === "APROBADO" && conObs > 0}
                onClick={() => {
                  setResultado(r);
                  // Sugiere las etapas según los ítems observados
                  if (r !== "APROBADO" && !devolver.length) setDevolver(sugeridas);
                }}
                className={cn(
                  "h-9 rounded-lg border text-xs font-medium transition disabled:opacity-35",
                  resultado === r
                    ? r === "APROBADO"
                      ? "bg-emerald-500/25 border-emerald-500/50 text-emerald-100"
                      : r === "OBSERVADO"
                        ? "bg-amber-500/25 border-amber-500/50 text-amber-100"
                        : "bg-rose-500/25 border-rose-500/50 text-rose-100"
                    : "border-white/10 text-white/70 hover:text-white",
                )}
              >
                {r === "APROBADO" ? "🟢" : r === "OBSERVADO" ? "🟡" : "🔴"} {RESULTADO_QC_LABEL[r]}
              </button>
            ))}
          </div>

          {resultado && resultado !== "APROBADO" && (
            <div className="flex flex-col gap-2">
              <p className="text-[11px] text-white/70">Vuelve a corrección en:</p>
              <div className="flex flex-wrap gap-1.5">
                {orden.areas.map((a) => {
                  const on = devolver.includes(a);
                  return (
                    <button
                      key={a}
                      type="button"
                      onClick={() => setDevolver((d) => (on ? d.filter((x) => x !== a) : [...d, a]))}
                      className="text-[11px] px-2.5 py-1 rounded-full border transition"
                      style={
                        on
                          ? { color: PASOS[a].hex, borderColor: `${PASOS[a].hex}88`, backgroundColor: `${PASOS[a].hex}22` }
                          : { color: "rgb(255 255 255 / 0.6)", borderColor: "rgb(255 255 255 / 0.15)" }
                      }
                    >
                      {on ? "✓ " : ""}
                      {AREA_LABEL[a]}
                    </button>
                  );
                })}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input
                  className={inputCls}
                  inputMode="decimal"
                  placeholder="Horas extra (estim.)"
                  value={horas}
                  onChange={(e) => setHoras(e.target.value.replace(/[^\d.]/g, ""))}
                />
                <input
                  className={inputCls}
                  inputMode="decimal"
                  placeholder="Costo estimado S/"
                  value={costo}
                  onChange={(e) => setCosto(e.target.value.replace(/[^\d.]/g, ""))}
                />
              </div>
            </div>
          )}

          <textarea
            className={cn(inputCls, "h-auto min-h-14 py-2 resize-none")}
            placeholder={resultado && resultado !== "APROBADO" ? "Qué se observó *" : "Observaciones (opcional)"}
            value={obs}
            onChange={(e) => setObs(e.target.value)}
          />
          {resultado === "APROBADO" && fotos.length === 0 && (
            <p className="text-[11px] text-amber-300/90">Sube al menos una foto final para aprobar.</p>
          )}
          <div className="flex justify-end">
            <button
              type="button"
              className={(resultado && resultado !== "APROBADO" ? btnDanger : btnPrimary) + " h-8 text-xs"}
              disabled={
                !!busy ||
                !resultado ||
                marcados < total ||
                (resultado === "APROBADO" && fotos.length === 0) ||
                (resultado !== "APROBADO" && (!obs.trim() || !devolver.length))
              }
              title={marcados < total ? "Revisa todos los ítems del checklist" : undefined}
              onClick={enviar}
            >
              <Spin on={busy === "qc"} />
              {resultado === "APROBADO" ? "Aprobar control de calidad" : resultado ? "Registrar y devolver" : "Elige un resultado"}
            </button>
          </div>
        </div>
      )}
      <ErrorMsg msg={error} />
    </div>
  );
}

// =====================================================================
// PAGO: entrega autorizada con saldo
// =====================================================================
export function PagoExtra({ orden }: { orden: OrdenTrabajo }) {
  const can = useAuthStore((s) => s.can);
  const prod = useProduccionStore();
  const { busy, error, run } = useAccion();
  const [abierto, setAbierto] = useState(false);
  const [motivo, setMotivo] = useState("");
  const est = estadoPaso(orden, "PAGO");

  if (orden.excepcionSaldo) {
    return (
      <p className="mt-2 text-[11px] rounded-lg border border-amber-500/25 bg-amber-500/[0.08] text-amber-100 px-2.5 py-1.5">
        Entrega autorizada con saldo de {formatoSoles(orden.excepcionSaldo.monto)} por {orden.excepcionSaldo.porNombre || "—"}:{" "}
        “{orden.excepcionSaldo.motivo}”
      </p>
    );
  }
  if (
    !can("excepciones.aprobar") ||
    est === "APROBADO" ||
    !(orden.saldoPendiente > 0) ||
    orden.estadoCotizacion !== "ACEPTADA" ||
    orden.estado === "CANCELADA"
  ) {
    return null;
  }
  return (
    <div className="mt-2 flex flex-col gap-2">
      {!abierto ? (
        <button type="button" className={btnGhost + " h-8 text-xs self-start"} onClick={() => setAbierto(true)}>
          <Coins size={14} /> Autorizar entrega con saldo
        </button>
      ) : (
        <form
          className="flex flex-col gap-2 rounded-xl border border-amber-500/25 bg-amber-500/[0.06] p-3 rv-fade-up"
          onSubmit={(e) => {
            e.preventDefault();
            run("saldo", () => prod.autorizarSaldo(orden.numero, motivo), () => setAbierto(false));
          }}
        >
          <p className="text-[11px] text-amber-100/90">
            Excepción: permite entregar con {formatoSoles(orden.saldoPendiente)} pendiente. Queda registrado a tu nombre.
          </p>
          <textarea
            className={cn(inputCls, "h-auto min-h-14 py-2 resize-none")}
            placeholder="Motivo *"
            value={motivo}
            onChange={(e) => setMotivo(e.target.value)}
            autoFocus
          />
          <div className="flex gap-2 justify-end">
            <button type="button" className={btnGhost + " h-8 text-xs"} onClick={() => setAbierto(false)}>
              Cancelar
            </button>
            <button type="submit" className={btnPrimary + " h-8 text-xs"} disabled={!!busy || !motivo.trim()}>
              <Spin on={busy === "saldo"} /> Autorizar
            </button>
          </div>
        </form>
      )}
      <ErrorMsg msg={error} />
    </div>
  );
}

// =====================================================================
// ENTREGA: checklist obligatorio
// =====================================================================
export function EntregaPanel({ orden }: { orden: OrdenTrabajo }) {
  const can = useAuthStore((s) => s.can);
  const aprobarPaso = useOrdenesStore((s) => s.aprobarPaso);
  const { busy, error, run } = useAccion();
  const [docs, setDocs] = useState(false);
  const [recibido, setRecibido] = useState("");
  const [km, setKm] = useState("");
  const [nota, setNota] = useState("");
  const entregada = !!orden.entrega;
  const condiciones = checklistEntrega({
    ...orden,
    fotosFinales: orden.flujo?.CALIDAD?.evidencias?.length ?? 0,
    documentacionCompleta: entregada ? !!orden.entrega?.documentacion || true : docs,
  });
  const listo = condiciones.every((c) => c.ok);
  const editable = can("entrega.write") && !entregada && orden.estado !== "CANCELADA";

  if (entregada) {
    return (
      <p className="mt-2 text-[11px] text-white/70">
        Entregado a <span className="text-white">{orden.entrega?.recibidoPor || "—"}</span> por {orden.entrega?.entregadoPor || "—"} ·{" "}
        {fecha(orden.entrega?.fecha)}
      </p>
    );
  }

  return (
    <div className="mt-3 flex flex-col gap-2">
      <ul className="flex flex-col gap-1">
        {condiciones.map((c) => (
          <li key={c.id} className="flex items-center gap-2 text-[11px]">
            {c.id === "documentacion" && editable ? (
              <button
                type="button"
                onClick={() => setDocs((d) => !d)}
                className={cn(
                  "size-4 rounded border flex items-center justify-center shrink-0 transition",
                  docs ? "bg-emerald-500 border-emerald-500 text-black" : "border-white/30",
                )}
                aria-pressed={docs}
                aria-label="Documentación completa"
              >
                {docs && <Check size={11} strokeWidth={3} />}
              </button>
            ) : c.ok ? (
              <CheckCircle2 size={14} className="text-emerald-400 shrink-0" />
            ) : (
              <CircleDashed size={14} className="text-white/40 shrink-0" />
            )}
            <span className={c.ok ? "text-white/90" : "text-white/60"}>{c.label}</span>
            {c.detalle && <span className="text-white/50">· {c.detalle}</span>}
            {c.id === "documentacion" && editable && (
              <span className="text-white/45">(comprobante, tarjeta, llaves)</span>
            )}
          </li>
        ))}
      </ul>
      {editable && pasoDesbloqueado(orden, "ENTREGA") && (
        <form
          className="flex flex-col gap-2 mt-1"
          onSubmit={(e) => {
            e.preventDefault();
            run("entregar", () =>
              aprobarPaso(orden.numero, "ENTREGA", {
                recibidoPor: recibido,
                kilometraje: km ? Number(km) : undefined,
                nota,
                documentacionCompleta: docs,
              }),
            );
          }}
        >
          <div className="grid grid-cols-2 gap-2">
            <input className={inputCls} placeholder="Recibido por *" value={recibido} onChange={(e) => setRecibido(e.target.value)} />
            <input
              className={inputCls}
              placeholder="Kilometraje"
              inputMode="numeric"
              value={km}
              onChange={(e) => setKm(e.target.value.replace(/[^\d]/g, ""))}
            />
          </div>
          <input className={inputCls} placeholder="Nota (opcional)" value={nota} onChange={(e) => setNota(e.target.value)} />
          <button
            type="submit"
            className={btnPrimary + " h-8 text-xs self-end"}
            disabled={!!busy || !listo || !recibido.trim()}
            title={!listo ? "Completa las condiciones de entrega" : undefined}
          >
            <Spin on={busy === "entregar"} /> Confirmar entrega
          </button>
        </form>
      )}
      <ErrorMsg msg={error} />
    </div>
  );
}

/** Pasos con panel propio (sin los botones genéricos) */
export function tienePanel(paso: PasoId) {
  return (PASOS[paso].area && paso !== "MECANICA") || paso === "RECEPCION" || paso === "CALIDAD" || paso === "ENTREGA";
}

