"use client";

import { useState } from "react";
import { Car, Loader2, UserPlus, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { FUENTES, FUENTE_LEAD, type FuenteLead, type Lead } from "@/lib/leads";
import { useLeadsStore } from "@/stores/useLeadsStore";
import { useVehiculosStore } from "@/stores/useVehiculosStore";
import { btnGhost, btnPrimary, inputCls } from "@/components/kit";
import { SelectResponsable, type OpcionResponsable } from "./LeadPanel";

export default function NuevoLead({
  responsables,
  responsableInicial,
  onClose,
  onCreado,
  onAbrirExistente,
}: {
  responsables: OpcionResponsable[];
  responsableInicial: string;
  onClose: () => void;
  onCreado: (l: Lead) => void;
  onAbrirExistente: (id: string) => void;
}) {
  const crearLead = useLeadsStore((s) => s.crearLead);
  const vehiculos = useVehiculosStore((s) => s.vehiculos);
  const [f, setF] = useState({
    nombre: "",
    telefono: "",
    placa: "",
    marca: "",
    modelo: "",
    servicio: "",
    fuente: "META_ADS" as FuenteLead,
    responsable: responsableInicial,
    notas: "",
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [duplicado, setDuplicado] = useState<{ id: string; texto: string } | null>(null);

  const placaNorm = f.placa.toUpperCase().replace(/\s+/g, "");
  const vehiculo = placaNorm ? vehiculos.find((v) => v.placa === placaNorm) : undefined;

  const guardar = async (forzar = false) => {
    setBusy(true);
    setError(null);
    try {
      const r = responsables.find((x) => x.nombre === f.responsable);
      const l = await crearLead({
        ...f,
        responsable: f.responsable ? { uid: r?.uid ?? null, nombre: f.responsable } : null,
        forzar,
      });
      onCreado(l);
    } catch (e) {
      const m = (e as Error).message;
      if (m.startsWith("DUPLICADO:")) {
        const [, id, ...resto] = m.split(":");
        setDuplicado({ id, texto: resto.join(":") });
      } else setError(m);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="p-5 flex flex-col gap-3">
      <div className="flex items-start justify-between">
        <div>
          <h2 className="text-lg font-semibold text-white flex items-center gap-2">
            <UserPlus size={18} className="text-brand-300" /> Nuevo lead
          </h2>
          <p className="text-xs text-white/60">Con teléfono o placa basta para empezar.</p>
        </div>
        <button type="button" onClick={onClose} className="text-white/60 hover:text-white" aria-label="Cerrar">
          <X size={18} />
        </button>
      </div>

      <Campo label="Nombre *">
        <input className={inputCls} autoFocus value={f.nombre} onChange={(e) => setF({ ...f, nombre: e.target.value })} placeholder="Ej. María Torres" />
      </Campo>
      <div className="grid grid-cols-2 gap-2">
        <Campo label="Teléfono / WhatsApp">
          <input className={inputCls} inputMode="tel" value={f.telefono} onChange={(e) => setF({ ...f, telefono: e.target.value })} placeholder="999 999 999" />
        </Campo>
        <Campo label="Placa (si la tiene)">
          <input className={cn(inputCls, "uppercase font-mono")} value={f.placa} onChange={(e) => setF({ ...f, placa: e.target.value })} placeholder="ABC-123" />
        </Campo>
      </div>
      {vehiculo && (
        <p className="text-[11px] text-sky-200/90 flex items-center gap-1.5 rv-fade-in">
          <Car size={13} /> Placa ya registrada: {vehiculo.marca} {vehiculo.modelo} · {vehiculo.clienteNombre || "sin cliente"}
        </p>
      )}
      <div className="grid grid-cols-2 gap-2">
        <Campo label="Marca">
          <input className={inputCls} value={f.marca} onChange={(e) => setF({ ...f, marca: e.target.value })} placeholder={vehiculo?.marca ?? "Toyota"} />
        </Campo>
        <Campo label="Modelo">
          <input className={inputCls} value={f.modelo} onChange={(e) => setF({ ...f, modelo: e.target.value })} placeholder={vehiculo?.modelo ?? "Yaris"} />
        </Campo>
      </div>
      <Campo label="Servicio de interés">
        <input className={inputCls} value={f.servicio} onChange={(e) => setF({ ...f, servicio: e.target.value })} placeholder="Pintura completa, choque en puerta…" />
      </Campo>
      <Campo label="Fuente *">
        <div className="flex flex-wrap gap-1.5">
          {FUENTES.map((x) => (
            <button
              key={x}
              type="button"
              onClick={() => setF({ ...f, fuente: x })}
              className={cn("h-7 px-2.5 rounded-full border text-xs transition-colors", f.fuente === x ? "text-white" : "border-white/10 text-white/70 hover:text-white")}
              style={f.fuente === x ? { borderColor: `${FUENTE_LEAD[x].hex}90`, backgroundColor: `${FUENTE_LEAD[x].hex}26` } : undefined}
            >
              {FUENTE_LEAD[x].label}
            </button>
          ))}
        </div>
      </Campo>
      <Campo label="Responsable">
        <SelectResponsable value={f.responsable} onChange={(v) => setF({ ...f, responsable: v })} opciones={responsables} />
      </Campo>
      <Campo label="Notas">
        <textarea className={cn(inputCls, "h-16 py-2 resize-none")} value={f.notas} onChange={(e) => setF({ ...f, notas: e.target.value })} />
      </Campo>

      {duplicado && (
        <div className="rounded-xl border border-amber-400/30 bg-amber-400/10 p-3 text-xs text-amber-100 flex flex-col gap-2 rv-pop">
          <p>{duplicado.texto}</p>
          <div className="flex gap-2 justify-end">
            <button type="button" className={cn(btnGhost, "h-8 text-xs")} onClick={() => onAbrirExistente(duplicado.id)}>
              Abrir el existente
            </button>
            <button type="button" className={cn(btnPrimary, "h-8 text-xs")} disabled={busy} onClick={() => guardar(true)}>
              Crear de todos modos
            </button>
          </div>
        </div>
      )}
      {error && <p className="text-xs text-rose-300">{error}</p>}
      <div className="flex justify-end gap-2">
        <button type="button" className={btnGhost} onClick={onClose}>
          Cancelar
        </button>
        <button type="button" className={btnPrimary} disabled={busy} onClick={() => guardar(false)}>
          {busy && <Loader2 size={14} className="animate-spin" />} Registrar lead
        </button>
      </div>
    </div>
  );
}

function Campo({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-[11px] text-white/60">{label}</span>
      {children}
    </label>
  );
}
