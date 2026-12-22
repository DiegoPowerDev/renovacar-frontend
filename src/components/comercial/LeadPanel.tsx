"use client";

// Ficha de un lead: datos, alertas, contacto (llamar / WhatsApp), cambio de
// estado con sus datos obligatorios, conversión a vehículo ingresado e historial.
import { useEffect, useMemo, useState } from "react";
import { format, formatDistanceToNow } from "date-fns";
import { es } from "date-fns/locale";
import { collection, onSnapshot, orderBy, query } from "firebase/firestore";
import {
  AlertTriangle,
  CalendarClock,
  Car,
  Check,
  Loader2,
  MessageCircle,
  Pencil,
  Phone,
  Plus,
  X,
  XCircle,
} from "lucide-react";
import { db } from "@/firebase/config";
import { cn } from "@/lib/utils";
import {
  ESTADOS_EMBUDO,
  ESTADO_LEAD,
  ES_CERRADO,
  FUENTES,
  FUENTE_LEAD,
  INTERACCION,
  MOTIVO_PERDIDA,
  TIPOS_CONTACTO,
  alertasLead,
  enlaceWhatsApp,
  type EstadoLead,
  type FuenteLead,
  type Interaccion,
  type Lead,
  type MotivoPerdida,
  type TipoInteraccion,
} from "@/lib/leads";
import { COL_LEADS, mapInteraccion, useLeadsStore } from "@/stores/useLeadsStore";
import { useVehiculosStore } from "@/stores/useVehiculosStore";
import { useOrdenesStore } from "@/stores/useOrdenesStore";
import { useRegistroStore } from "@/stores/useRegistroStore";
import { PlacaBadge, btnDanger, btnGhost, btnPrimary, formatoSoles, inputCls, selectCls } from "@/components/kit";
import { IrVisualizador } from "@/components/flujo/IrVisualizador";

export type OpcionResponsable = { uid: string | null; nombre: string };

const aLocal = (d: Date | null | undefined) => (d ? format(d, "yyyy-MM-dd'T'HH:mm") : "");
const deLocal = (v: string) => (v ? new Date(v) : null);

export function ChipEstado({ estado, className }: { estado: EstadoLead; className?: string }) {
  const e = ESTADO_LEAD[estado];
  return (
    <span
      className={cn("inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded-md border whitespace-nowrap", className)}
      style={{ color: e.hex, borderColor: `${e.hex}55`, backgroundColor: `${e.hex}1a` }}
    >
      <span className="size-1.5 rounded-full" style={{ backgroundColor: e.hex }} />
      {e.label}
    </span>
  );
}

export function ChipFuente({ fuente }: { fuente: FuenteLead }) {
  const f = FUENTE_LEAD[fuente];
  return (
    <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-white/[0.07] text-white/75 whitespace-nowrap">
      <span className="inline-block size-1.5 rounded-full mr-1 align-middle" style={{ backgroundColor: f.hex }} />
      {f.label}
    </span>
  );
}

type Form = null | "contacto" | "estado" | "perdido" | "editar";

export default function LeadPanel({
  lead,
  responsables,
  onClose,
}: {
  lead: Lead;
  responsables: OpcionResponsable[];
  onClose: () => void;
}) {
  const { cambiarEstado, registrarContacto, editarLead } = useLeadsStore();
  const vehiculo = useVehiculosStore((s) => (lead.placa ? s.vehiculos.find((v) => v.placa === lead.placa) : undefined));
  const ordenes = useOrdenesStore((s) => s.ordenes);
  const ordenesPlaca = lead.placa ? ordenes.filter((o) => o.placa === lead.placa) : [];
  const abrirRegistro = useRegistroStore((s) => s.abrir);
  const [historial, setHistorial] = useState<Interaccion[] | null>(null);
  const [form, setForm] = useState<Form>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // contacto
  const [tipo, setTipo] = useState<TipoInteraccion>("LLAMADA");
  const [nota, setNota] = useState("");
  const [proximo, setProximo] = useState("");
  // estado
  const [destino, setDestino] = useState<EstadoLead>("CONTACTADO");
  const [fechaDiag, setFechaDiag] = useState("");
  const [monto, setMonto] = useState("");
  const [motivo, setMotivo] = useState<MotivoPerdida | "">("");
  const [detalle, setDetalle] = useState("");
  // editar
  const [ed, setEd] = useState({ nombre: "", telefono: "", placa: "", marca: "", modelo: "", servicio: "", fuente: "OTRO" as FuenteLead, responsable: "", notas: "" });

  useEffect(() => {
    const q = query(collection(db, COL_LEADS, lead.id, "interacciones"), orderBy("fecha", "desc"));
    return onSnapshot(
      q,
      (snap) => setHistorial(snap.docs.map((d) => mapInteraccion(d.id, d.data()))),
      () => setHistorial([]),
    );
  }, [lead.id]);

  const alertas = alertasLead(lead);
  const cerrado = ES_CERRADO(lead.estado);
  const wa = enlaceWhatsApp(lead.telefono, `Hola ${lead.nombre.split(" ")[0]}, te escribimos de Renova Car.`);
  const idx = ESTADOS_EMBUDO.indexOf(lead.estado);
  const siguiente = idx >= 0 && idx < ESTADOS_EMBUDO.length - 2 ? ESTADOS_EMBUDO[idx + 1] : null;
  const opcionesEstado = useMemo(
    () => ESTADOS_EMBUDO.filter((e) => e !== lead.estado && e !== "VEHICULO_INGRESADO"),
    [lead.estado],
  );

  const correr = async (fn: () => Promise<unknown>, after?: () => void) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
      setForm(null);
      after?.();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const abrirContacto = (t: TipoInteraccion) => {
    setTipo(t);
    setNota("");
    setProximo(aLocal(lead.proximoSeguimiento));
    setError(null);
    setForm("contacto");
  };
  const abrirEstado = (e: EstadoLead) => {
    setDestino(e);
    setFechaDiag(aLocal(lead.diagnosticoFecha));
    setMonto(lead.montoCotizado ? String(lead.montoCotizado) : "");
    setNota("");
    setError(null);
    setForm("estado");
  };
  const abrirEditar = () => {
    setEd({
      nombre: lead.nombre,
      telefono: lead.telefono ?? "",
      placa: lead.placa ?? "",
      marca: lead.marca ?? "",
      modelo: lead.modelo ?? "",
      servicio: lead.servicio ?? "",
      fuente: lead.fuente,
      responsable: lead.responsableNombre ?? "",
      notas: lead.notas ?? "",
    });
    setError(null);
    setForm("editar");
  };
  const registrarIngreso = () => {
    abrirRegistro(lead.placa ?? "", {
      id: lead.id,
      numero: lead.numero,
      nombre: lead.nombre,
      telefono: lead.telefono,
      marca: lead.marca,
      modelo: lead.modelo,
      servicio: lead.servicio,
      responsableUid: lead.responsableUid,
      responsableNombre: lead.responsableNombre,
    });
  };

  return (
    <div className="p-5 flex flex-col gap-4">
      {/* Encabezado */}
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs text-white/55 font-mono">{lead.numero}</p>
          <h2 className="text-lg font-semibold text-white truncate">{lead.nombre}</h2>
          <div className="mt-1 flex flex-wrap items-center gap-1.5">
            <ChipEstado estado={lead.estado} />
            <ChipFuente fuente={lead.fuente} />
            <span className="text-[11px] text-white/50">
              {formatDistanceToNow(lead.creadoEn, { addSuffix: true, locale: es })}
              {lead.creadoPorNombre && ` · por ${lead.creadoPorNombre}`}
            </span>
          </div>
        </div>
        <button type="button" onClick={onClose} className="text-white/60 hover:text-white" aria-label="Cerrar">
          <X size={18} />
        </button>
      </div>

      {alertas.map((a) => (
        <p
          key={a.tipo}
          className="flex items-center gap-2 text-xs rounded-lg border px-3 py-2 rv-fade-in"
          style={{ color: a.hex, borderColor: `${a.hex}40`, backgroundColor: `${a.hex}12` }}
        >
          <AlertTriangle size={14} /> {a.texto}
        </p>
      ))}

      {/* Contacto rápido */}
      {!cerrado && (
        <div className="grid grid-cols-3 gap-2">
          {lead.telefono ? (
            <a href={`tel:${lead.telefono}`} onClick={() => abrirContacto("LLAMADA")} className={cn(btnGhost, "h-10")}>
              <Phone size={15} /> Llamar
            </a>
          ) : (
            <button type="button" disabled className={cn(btnGhost, "h-10")}>
              <Phone size={15} /> Sin teléfono
            </button>
          )}
          {wa ? (
            <a href={wa} target="_blank" rel="noreferrer" onClick={() => abrirContacto("WHATSAPP")} className={cn(btnGhost, "h-10 text-emerald-200 border-emerald-500/30")}>
              <MessageCircle size={15} /> WhatsApp
            </a>
          ) : (
            <button type="button" disabled className={cn(btnGhost, "h-10")}>
              <MessageCircle size={15} /> WhatsApp
            </button>
          )}
          <button type="button" onClick={() => abrirContacto("SEGUIMIENTO")} className={cn(btnGhost, "h-10")}>
            <Plus size={15} /> Contacto
          </button>
        </div>
      )}

      {/* Datos */}
      <div className="grid grid-cols-2 gap-x-3 gap-y-2 text-xs rounded-xl border border-white/10 bg-white/[0.04] p-3">
        <Dato label="Teléfono" v={lead.telefono} />
        <div>
          <p className="text-[10px] text-white/50">Placa</p>
          {lead.placa ? <PlacaBadge placa={lead.placa} className="scale-90 origin-left" /> : <p className="text-white/45">—</p>}
        </div>
        <Dato label="Vehículo" v={[lead.marca, lead.modelo].filter(Boolean).join(" ") || null} />
        <Dato label="Responsable" v={lead.responsableNombre} vacio="Sin asignar" />
        <div className="col-span-2">
          <Dato label="Servicio de interés" v={lead.servicio} />
        </div>
        {lead.diagnosticoFecha && <Dato label="Diagnóstico" v={format(lead.diagnosticoFecha, "EEE d MMM · HH:mm", { locale: es })} />}
        {lead.montoCotizado != null && <Dato label="Cotizado" v={formatoSoles(lead.montoCotizado)} />}
        {lead.proximoSeguimiento && <Dato label="Próximo seguimiento" v={format(lead.proximoSeguimiento, "EEE d MMM · HH:mm", { locale: es })} />}
        <Dato label="Contactos" v={`${lead.contactos} (${lead.llamadas} llamadas · ${lead.seguimientos} seguimientos)`} />
        {lead.estado === "PERDIDO" && lead.motivoPerdida && (
          <div className="col-span-2">
            <Dato label="Motivo de pérdida" v={[MOTIVO_PERDIDA[lead.motivoPerdida], lead.detallePerdida].filter(Boolean).join(" · ")} />
          </div>
        )}
        {lead.ordenNumero && (
          <div className="min-w-0">
            <p className="text-[10px] text-white/50">Ingresó con</p>
            <IrVisualizador numero={lead.ordenNumero} className="text-sm text-emerald-300 font-mono">
              {lead.ordenNumero}
            </IrVisualizador>
          </div>
        )}
        {lead.notas && (
          <div className="col-span-2">
            <Dato label="Notas" v={lead.notas} />
          </div>
        )}
      </div>

      {vehiculo && (
        <p className="text-[11px] text-sky-200/90 rounded-lg border border-sky-400/20 bg-sky-400/[0.07] px-3 py-2 flex items-center gap-2">
          <Car size={14} className="shrink-0" />
          Esta placa ya está registrada: {vehiculo.marca} {vehiculo.modelo} · {vehiculo.clienteNombre || "sin cliente"} ·{" "}
          {ordenesPlaca.length} orden(es) anteriores.
        </p>
      )}

      {/* Acciones */}
      {!cerrado && !form && (
        <div className="flex flex-wrap gap-2 rv-fade-in">
          {siguiente && (
            <button type="button" className={btnPrimary} onClick={() => abrirEstado(siguiente)}>
              <Check size={15} /> {ESTADO_LEAD[siguiente].label}
            </button>
          )}
          <select
            className={cn(selectCls, "w-auto h-9")}
            value=""
            onChange={(e) => e.target.value && abrirEstado(e.target.value as EstadoLead)}
          >
            <option value="">Mover a…</option>
            {opcionesEstado.map((e) => (
              <option key={e} value={e}>
                {ESTADO_LEAD[e].label}
              </option>
            ))}
          </select>
          {["GANADO", "COTIZACION_ENVIADA", "SEGUIMIENTO", "DIAGNOSTICO_REALIZADO"].includes(lead.estado) && (
            <button type="button" className={cn(btnPrimary, "bg-emerald-600 hover:bg-emerald-500")} onClick={registrarIngreso}>
              <Car size={15} /> Registrar ingreso del vehículo
            </button>
          )}
          <button type="button" className={btnGhost} onClick={abrirEditar}>
            <Pencil size={14} /> Editar
          </button>
          <button
            type="button"
            className={btnDanger}
            onClick={() => {
              setMotivo("");
              setDetalle("");
              setError(null);
              setForm("perdido");
            }}
          >
            <XCircle size={15} /> Perdido
          </button>
        </div>
      )}
      {lead.estado === "PERDIDO" && !form && (
        <button type="button" className={cn(btnGhost, "self-start")} onClick={() => abrirEstado("SEGUIMIENTO")}>
          Reabrir lead
        </button>
      )}

      {form === "contacto" && (
        <Caja titulo="Registrar contacto" onCancel={() => setForm(null)}>
          <div className="flex flex-wrap gap-1.5">
            {TIPOS_CONTACTO.map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTipo(t)}
                className={cn(
                  "h-7 px-2.5 rounded-full border text-xs transition-colors",
                  tipo === t ? "border-brand-400/60 bg-brand-500/20 text-white" : "border-white/10 text-white/70 hover:text-white",
                )}
              >
                {INTERACCION[t].label}
              </button>
            ))}
          </div>
          <textarea
            className={cn(inputCls, "h-20 py-2 resize-none")}
            placeholder={tipo === "NOTA" ? "Nota *" : "¿Qué se habló? (opcional)"}
            value={nota}
            onChange={(e) => setNota(e.target.value)}
          />
          <label className="text-[11px] text-white/60 flex items-center gap-2">
            <CalendarClock size={13} /> Próximo seguimiento (opcional)
          </label>
          <input type="datetime-local" className={inputCls} value={proximo} onChange={(e) => setProximo(e.target.value)} />
          {lead.estado === "NUEVO" && tipo !== "NOTA" && (
            <p className="text-[11px] text-white/55">El lead pasará a “Contactado”.</p>
          )}
          <Botones busy={busy} error={error} onCancel={() => setForm(null)} label="Guardar contacto" onOk={() => correr(() => registrarContacto(lead.id, tipo, nota, deLocal(proximo)))} />
        </Caja>
      )}

      {form === "estado" && (
        <Caja titulo={`Mover a “${ESTADO_LEAD[destino].label}”`} onCancel={() => setForm(null)}>
          {destino === "DIAGNOSTICO_AGENDADO" && (
            <>
              <label className="text-[11px] text-white/60">Fecha y hora del diagnóstico *</label>
              <input type="datetime-local" className={inputCls} value={fechaDiag} onChange={(e) => setFechaDiag(e.target.value)} />
            </>
          )}
          {destino === "COTIZACION_ENVIADA" && (
            <>
              <label className="text-[11px] text-white/60">Monto cotizado S/ *</label>
              <input className={inputCls} inputMode="decimal" placeholder="0.00" value={monto} onChange={(e) => setMonto(e.target.value.replace(/[^\d.]/g, ""))} />
            </>
          )}
          <input className={inputCls} placeholder="Comentario (opcional)" value={nota} onChange={(e) => setNota(e.target.value)} />
          <Botones
            busy={busy}
            error={error}
            onCancel={() => setForm(null)}
            label="Confirmar"
            onOk={() =>
              correr(() =>
                cambiarEstado(lead.id, destino, {
                  diagnosticoFecha: deLocal(fechaDiag),
                  montoCotizado: monto ? Number(monto) : null,
                  nota,
                }),
              )
            }
          />
        </Caja>
      )}

      {form === "perdido" && (
        <Caja titulo="Marcar como perdido" onCancel={() => setForm(null)} peligro>
          <label className="text-[11px] text-white/60">Motivo *</label>
          <div className="grid grid-cols-2 gap-1.5">
            {(Object.keys(MOTIVO_PERDIDA) as MotivoPerdida[]).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMotivo(m)}
                className={cn(
                  "h-8 rounded-lg border text-xs transition-colors",
                  motivo === m ? "border-rose-400/60 bg-rose-500/20 text-white" : "border-white/10 text-white/75 hover:text-white",
                )}
              >
                {MOTIVO_PERDIDA[m]}
              </button>
            ))}
          </div>
          <input className={inputCls} placeholder={motivo === "OTRO" ? "Describe el motivo *" : "Detalle (opcional)"} value={detalle} onChange={(e) => setDetalle(e.target.value)} />
          <Botones
            busy={busy}
            error={error}
            onCancel={() => setForm(null)}
            label="Marcar perdido"
            peligro
            onOk={() => correr(() => cambiarEstado(lead.id, "PERDIDO", { motivoPerdida: motivo || null, detallePerdida: detalle }))}
          />
        </Caja>
      )}

      {form === "editar" && (
        <Caja titulo="Editar datos" onCancel={() => setForm(null)}>
          <input className={inputCls} placeholder="Nombre *" value={ed.nombre} onChange={(e) => setEd({ ...ed, nombre: e.target.value })} />
          <div className="grid grid-cols-2 gap-2">
            <input className={inputCls} placeholder="Teléfono" value={ed.telefono} onChange={(e) => setEd({ ...ed, telefono: e.target.value })} />
            <input className={cn(inputCls, "uppercase")} placeholder="Placa" value={ed.placa} onChange={(e) => setEd({ ...ed, placa: e.target.value })} />
            <input className={inputCls} placeholder="Marca" value={ed.marca} onChange={(e) => setEd({ ...ed, marca: e.target.value })} />
            <input className={inputCls} placeholder="Modelo" value={ed.modelo} onChange={(e) => setEd({ ...ed, modelo: e.target.value })} />
          </div>
          <input className={inputCls} placeholder="Servicio de interés" value={ed.servicio} onChange={(e) => setEd({ ...ed, servicio: e.target.value })} />
          <div className="grid grid-cols-2 gap-2">
            <select className={selectCls} value={ed.fuente} onChange={(e) => setEd({ ...ed, fuente: e.target.value as FuenteLead })}>
              {FUENTES.map((f) => (
                <option key={f} value={f}>
                  {FUENTE_LEAD[f].label}
                </option>
              ))}
            </select>
            <SelectResponsable value={ed.responsable} onChange={(v) => setEd({ ...ed, responsable: v })} opciones={responsables} />
          </div>
          <textarea className={cn(inputCls, "h-16 py-2 resize-none")} placeholder="Notas" value={ed.notas} onChange={(e) => setEd({ ...ed, notas: e.target.value })} />
          <Botones
            busy={busy}
            error={error}
            onCancel={() => setForm(null)}
            label="Guardar"
            onOk={() =>
              correr(() => {
                const r = responsables.find((x) => x.nombre === ed.responsable);
                return editarLead(lead.id, {
                  nombre: ed.nombre,
                  telefono: ed.telefono,
                  placa: ed.placa,
                  marca: ed.marca,
                  modelo: ed.modelo,
                  servicio: ed.servicio,
                  fuente: ed.fuente,
                  notas: ed.notas,
                  responsable: ed.responsable ? { uid: r?.uid ?? null, nombre: ed.responsable } : null,
                });
              })
            }
          />
        </Caja>
      )}

      {/* Historial */}
      <section>
        <p className="text-[11px] uppercase tracking-wider text-brand-300 mb-2">Historial</p>
        {historial == null ? (
          <Loader2 size={16} className="animate-spin text-white/50" />
        ) : !historial.length ? (
          <p className="text-xs text-white/50">Sin movimientos.</p>
        ) : (
          <ol className="relative border-l border-white/10 ml-1.5 flex flex-col gap-3">
            {historial.map((h, i) => {
              const color = h.estadoDespues ? ESTADO_LEAD[h.estadoDespues].hex : "#94a3b8";
              return (
                <li key={h.id} className="pl-4 rv-fade-in" style={{ animationDelay: `${Math.min(i, 10) * 30}ms` }}>
                  <span className="absolute -left-[5px] mt-1.5 size-2.5 rounded-full border-2 border-zinc-950" style={{ backgroundColor: color }} />
                  <p className="text-xs text-white/90">
                    {h.tipo === "ESTADO" && h.estadoDespues ? (
                      <>
                        {h.estadoAntes ? `${ESTADO_LEAD[h.estadoAntes].label} → ` : ""}
                        <span style={{ color }}>{ESTADO_LEAD[h.estadoDespues].label}</span>
                      </>
                    ) : (
                      <>
                        {INTERACCION[h.tipo].label}
                        {h.estadoDespues && <span className="text-white/55"> · pasó a {ESTADO_LEAD[h.estadoDespues].label.toLowerCase()}</span>}
                      </>
                    )}
                  </p>
                  {h.nota && <p className="text-xs text-white/70 mt-0.5 whitespace-pre-wrap">{h.nota}</p>}
                  <p className="text-[10px] text-white/45 mt-0.5">
                    {format(h.fecha, "dd/MM/yy HH:mm")} · {h.porNombre ?? "—"}
                  </p>
                </li>
              );
            })}
          </ol>
        )}
      </section>
    </div>
  );
}

export function SelectResponsable({
  value,
  onChange,
  opciones,
}: {
  value: string;
  onChange: (v: string) => void;
  opciones: OpcionResponsable[];
}) {
  return (
    <select className={selectCls} value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">Sin responsable</option>
      {opciones.map((o) => (
        <option key={o.nombre} value={o.nombre}>
          {o.nombre}
        </option>
      ))}
    </select>
  );
}

function Dato({ label, v, vacio = "—" }: { label: string; v: string | null | undefined; vacio?: string }) {
  return (
    <div className="min-w-0">
      <p className="text-[10px] text-white/50">{label}</p>
      <p className={cn("break-words", v ? "text-white/90" : "text-white/45")}>{v || vacio}</p>
    </div>
  );
}

function Caja({ titulo, children, onCancel, peligro }: { titulo: string; children: React.ReactNode; onCancel: () => void; peligro?: boolean }) {
  return (
    <div className={cn("rounded-xl border p-3 flex flex-col gap-2 rv-pop", peligro ? "border-rose-400/30 bg-rose-500/[0.06]" : "border-brand-400/25 bg-brand-500/[0.07]")}>
      <div className="flex items-center justify-between">
        <p className="text-sm text-white font-medium">{titulo}</p>
        <button type="button" onClick={onCancel} className="text-white/50 hover:text-white" aria-label="Cancelar">
          <X size={15} />
        </button>
      </div>
      {children}
    </div>
  );
}

function Botones({
  busy,
  error,
  onCancel,
  onOk,
  label,
  peligro,
}: {
  busy: boolean;
  error: string | null;
  onCancel: () => void;
  onOk: () => void;
  label: string;
  peligro?: boolean;
}) {
  return (
    <>
      {error && <p className="text-xs text-rose-300">{error}</p>}
      <div className="flex justify-end gap-2">
        <button type="button" className={btnGhost} onClick={onCancel}>
          Cancelar
        </button>
        <button type="button" className={cn(btnPrimary, peligro && "bg-rose-600 hover:bg-rose-500")} disabled={busy} onClick={onOk}>
          {busy && <Loader2 size={14} className="animate-spin" />} {label}
        </button>
      </div>
    </>
  );
}
