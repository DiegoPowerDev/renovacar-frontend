"use client";

// Historial de auditoría (solo dueño / superadmin): quién cambió qué y cuándo,
// con los valores antes y después. Los registros no se pueden editar ni borrar.
import { useEffect, useMemo, useState } from "react";
import { format, isToday, isYesterday, startOfDay, subDays } from "date-fns";
import { es } from "date-fns/locale";
import {
  collection,
  limit,
  onSnapshot,
  orderBy,
  query,
  Timestamp,
  where,
} from "firebase/firestore";
import {
  ChevronDown,
  Eye,
  Search,
  ShieldAlert,
  ScrollText,
  Trash2,
  Users,
  Bot,
} from "lucide-react";
import { db } from "@/firebase/config";
import { cn } from "@/lib/utils";
import { ROLE_INFO, type AppRole } from "@/lib/roles";
import {
  ACCION_LABEL,
  ACCIONES_SENSIBLES,
  COL_AUDITORIA,
  ENTIDAD_COLOR,
  ENTIDAD_LABEL,
  mapAuditoria,
  type EntidadAuditoria,
  type RegistroAuditoria,
} from "@/lib/auditoria";
import { Empty, KpiTile, PlacaBadge, inputCls, selectCls, stagger } from "@/components/kit";
import { IrVisualizador } from "@/components/flujo/IrVisualizador";

type Rango = "7" | "30" | "90" | "365";
const RANGOS: { id: Rango; label: string }[] = [
  { id: "7", label: "7 días" },
  { id: "30", label: "30 días" },
  { id: "90", label: "3 meses" },
  { id: "365", label: "1 año" },
];
const LIMITE = 1500;

function etiquetaDia(d: Date) {
  if (isToday(d)) return "Hoy";
  if (isYesterday(d)) return "Ayer";
  return format(d, "EEEE d 'de' MMMM", { locale: es });
}

export default function AuditoriaDashboard() {
  const [rango, setRango] = useState<Rango>("30");
  const [items, setItems] = useState<RegistroAuditoria[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [entidad, setEntidad] = useState<EntidadAuditoria | "TODAS">("TODAS");
  const [persona, setPersona] = useState("TODAS");
  const [soloSensibles, setSoloSensibles] = useState(false);
  const [texto, setTexto] = useState("");
  const [abierto, setAbierto] = useState<string | null>(null);

  useEffect(() => {
    const desde = startOfDay(subDays(new Date(), Number(rango) - 1));
    const q = query(
      collection(db, COL_AUDITORIA),
      where("fecha", ">=", Timestamp.fromDate(desde)),
      orderBy("fecha", "desc"),
      limit(LIMITE),
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        setItems(snap.docs.map((d) => mapAuditoria(d.id, d.data())));
        setCargando(false);
        setError(null);
      },
      (err) => {
        setCargando(false);
        setError(err.code === "permission-denied" ? "Solo el dueño puede ver este historial." : err.message);
      },
    );
    return unsub;
  }, [rango]);

  const personas = useMemo(() => {
    const m = new Map<string, string>();
    items.forEach((i) => i.porUid && m.set(i.porUid, i.porNombre));
    return [...m].sort((a, b) => a[1].localeCompare(b[1]));
  }, [items]);

  const porEntidad = useMemo(() => {
    const m = new Map<EntidadAuditoria, number>();
    items.forEach((i) => m.set(i.entidad, (m.get(i.entidad) ?? 0) + 1));
    return [...m].sort((a, b) => b[1] - a[1]);
  }, [items]);

  const filtrados = useMemo(() => {
    const t = texto.trim().toLowerCase();
    return items.filter((i) => {
      if (entidad !== "TODAS" && i.entidad !== entidad) return false;
      if (persona !== "TODAS" && i.porUid !== persona) return false;
      if (soloSensibles && !ACCIONES_SENSIBLES.includes(i.accion)) return false;
      if (!t) return true;
      return [
        i.titulo,
        i.porNombre,
        i.ordenNumero,
        i.placa,
        ...i.cambios.flatMap((c) => [c.label, c.antes, c.despues]),
      ]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(t));
    });
  }, [items, entidad, persona, soloSensibles, texto]);

  const grupos = useMemo(() => {
    const out: { dia: string; items: RegistroAuditoria[] }[] = [];
    for (const i of filtrados) {
      const dia = i.fecha ? etiquetaDia(i.fecha) : "Sin fecha";
      const g = out[out.length - 1];
      if (g && g.dia === dia) g.items.push(i);
      else out.push({ dia, items: [i] });
    }
    return out;
  }, [filtrados]);

  const hoy = items.filter((i) => i.fecha && isToday(i.fecha)).length;
  const sensibles = items.filter((i) => ACCIONES_SENSIBLES.includes(i.accion)).length;
  const eliminaciones = items.filter((i) => i.accion === "ELIMINAR" || i.accion === "ANULAR").length;

  let indice = 0;

  return (
    <div className="flex flex-col gap-6 p-4 md:p-6 lg:p-8">
      <header className="rv-fade-up flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-white flex items-center gap-2">
            <ScrollText className="text-brand-300" size={24} /> Auditoría
          </h1>
          <p className="text-sm text-white/65 mt-0.5">
            Quién cambió qué y cuándo, con el valor anterior y el nuevo. Nadie puede editar ni borrar este historial.
          </p>
        </div>
        <div className="flex gap-1 rounded-xl border border-white/10 bg-white/[0.05] p-1">
          {RANGOS.map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => {
                setCargando(true);
                setRango(r.id);
              }}
              className={cn(
                "px-3 h-8 rounded-lg text-xs transition-colors",
                rango === r.id ? "bg-brand-600 text-white" : "text-white/70 hover:text-white hover:bg-white/10",
              )}
            >
              {r.label}
            </button>
          ))}
        </div>
      </header>

      {error && <p className="text-sm text-rose-300 rv-fade-in">{error}</p>}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiTile index={0} label="Cambios hoy" value={hoy} icon={<Eye size={18} />} color="#7d8cff" />
        <KpiTile
          index={1}
          label="Acciones sensibles"
          value={sensibles}
          hint="Eliminaciones, ajustes, roles y autorizaciones"
          icon={<ShieldAlert size={18} />}
          color="#f59e0b"
          onClick={() => setSoloSensibles((v) => !v)}
        />
        <KpiTile index={2} label="Eliminados o anulados" value={eliminaciones} icon={<Trash2 size={18} />} color="#f43f5e" />
        <KpiTile index={3} label="Personas con cambios" value={personas.length} icon={<Users size={18} />} color="#2dd4bf" />
      </div>

      <section className="flex flex-col gap-3 rv-fade-up" style={stagger(2)}>
        <div className="grid gap-2 md:grid-cols-[1fr_220px_auto]">
          <label className="relative">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-white/45" />
            <input
              className={cn(inputCls, "pl-9")}
              placeholder="Buscar por orden, placa, persona, material, valor…"
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
            />
          </label>
          <select className={selectCls} value={persona} onChange={(e) => setPersona(e.target.value)}>
            <option value="TODAS">Todas las personas</option>
            {personas.map(([uid, nombre]) => (
              <option key={uid} value={uid}>
                {nombre}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => setSoloSensibles((v) => !v)}
            className={cn(
              "h-9 px-3 rounded-lg border text-sm inline-flex items-center gap-2 transition-colors",
              soloSensibles
                ? "border-amber-400/50 bg-amber-400/15 text-amber-200"
                : "border-white/10 bg-white/[0.07] text-white/80 hover:bg-white/10",
            )}
          >
            <ShieldAlert size={15} /> Solo sensibles
          </button>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <Chip activo={entidad === "TODAS"} onClick={() => setEntidad("TODAS")} color="#7d8cff">
            Todo <span className="tabular-nums opacity-70">{items.length}</span>
          </Chip>
          {porEntidad.map(([e, n]) => (
            <Chip key={e} activo={entidad === e} onClick={() => setEntidad(entidad === e ? "TODAS" : e)} color={ENTIDAD_COLOR[e]}>
              {ENTIDAD_LABEL[e]} <span className="tabular-nums opacity-70">{n}</span>
            </Chip>
          ))}
        </div>
      </section>

      {cargando ? (
        <div className="flex flex-col gap-2">
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} className="h-16 rounded-xl bg-white/[0.05] animate-pulse" style={{ animationDelay: `${i * 90}ms` }} />
          ))}
        </div>
      ) : !filtrados.length ? (
        <Empty
          icon={<ScrollText size={20} />}
          title={items.length ? "Ningún cambio coincide con los filtros" : "Aún no hay cambios registrados en este periodo"}
          hint="Cada creación, edición, eliminación, pago, ajuste o entrega de material queda aquí."
        />
      ) : (
        <div className="flex flex-col gap-5">
          {grupos.map((g) => (
            <section key={g.dia} className="flex flex-col gap-2">
              <h2 className="text-xs font-semibold uppercase tracking-wide text-brand-300 first-letter:uppercase sticky top-0 py-1 bg-zinc-950/95 z-[1]">
                {g.dia} <span className="text-white/45 font-normal normal-case">· {g.items.length}</span>
              </h2>
              {g.items.map((i) => (
                <Fila
                  key={i.id}
                  r={i}
                  index={indice++}
                  abierto={abierto === i.id}
                  onToggle={() => setAbierto(abierto === i.id ? null : i.id)}
                />
              ))}
            </section>
          ))}
          {items.length >= LIMITE && (
            <p className="text-xs text-white/55 text-center">
              Se muestran los {LIMITE} cambios más recientes del periodo. Elige un rango menor para ver más detalle.
            </p>
          )}
        </div>
      )}
    </div>
  );
}

function Chip({
  activo,
  onClick,
  color,
  children,
}: {
  activo: boolean;
  onClick: () => void;
  color: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "h-7 px-2.5 rounded-full border text-xs inline-flex items-center gap-1.5 transition-colors",
        activo ? "text-white" : "text-white/70 border-white/10 bg-white/[0.04] hover:text-white hover:bg-white/10",
      )}
      style={activo ? { borderColor: `${color}80`, backgroundColor: `${color}26` } : undefined}
    >
      <span className="size-1.5 rounded-full" style={{ backgroundColor: color }} />
      {children}
    </button>
  );
}

function Fila({
  r,
  index,
  abierto,
  onToggle,
}: {
  r: RegistroAuditoria;
  index: number;
  abierto: boolean;
  onToggle: () => void;
}) {
  const color = ENTIDAD_COLOR[r.entidad] ?? "#94a3b8";
  const sensible = ACCIONES_SENSIBLES.includes(r.accion);
  const rol = r.porRoles.map((x) => ROLE_INFO[x as AppRole]?.label).filter(Boolean)[0];
  const tieneDetalle = r.cambios.length > 0;

  return (
    <div
      className={cn(
        "rounded-xl border bg-white/[0.045] rv-fade-up transition-colors",
        sensible ? "border-amber-400/25" : "border-white/10",
        abierto && "bg-white/[0.07]",
      )}
      style={stagger(index, 25, 400)}
    >
      <button
        type="button"
        onClick={tieneDetalle ? onToggle : undefined}
        className={cn("w-full text-left px-4 py-3 flex items-start gap-3", tieneDetalle && "cursor-pointer")}
      >
        <span className="mt-1.5 size-2.5 rounded-full shrink-0" style={{ backgroundColor: color, boxShadow: `0 0 0 3px ${color}26` }} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="text-sm font-medium text-white">{r.titulo}</span>
            {sensible && (
              <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-amber-400/15 text-amber-200 border border-amber-400/30">
                {ACCION_LABEL[r.accion]}
              </span>
            )}
            {r.origen === "asistente" && (
              <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-brand-500/15 text-brand-200 inline-flex items-center gap-1">
                <Bot size={11} /> vía asistente
              </span>
            )}
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-white/65">
            <span>
              <span className="text-white/90">{r.porNombre}</span>
              {rol && <span className="text-white/50"> · {rol}</span>}
            </span>
            <span className="tabular-nums">{r.fecha ? format(r.fecha, "HH:mm") : "—"}</span>
            <span style={{ color }}>{ENTIDAD_LABEL[r.entidad]}</span>
            {r.ordenNumero && (
              <IrVisualizador numero={r.ordenNumero} dentroDeBoton>
                <span className="text-brand-300 font-mono">{r.ordenNumero}</span>
              </IrVisualizador>
            )}
            {r.placa && (
              <IrVisualizador numero={r.ordenNumero} placa={r.placa} dentroDeBoton>
                <PlacaBadge placa={r.placa} className="scale-90 origin-left" />
              </IrVisualizador>
            )}
          </div>
        </div>
        {tieneDetalle && (
          <span className="flex items-center gap-1 text-[11px] text-white/55 shrink-0 mt-0.5">
            {r.cambios.length} {r.cambios.length === 1 ? "dato" : "datos"}
            <ChevronDown size={15} className={cn("transition-transform duration-200", abierto && "rotate-180")} />
          </span>
        )}
      </button>
      {abierto && tieneDetalle && (
        <div className="px-4 pb-3 rv-fade-in">
          <div className="rounded-lg border border-white/10 overflow-hidden">
            <table className="w-full text-xs">
              <thead className="bg-white/[0.05] text-white/60">
                <tr>
                  <th className="text-left font-medium px-3 py-2 w-1/4">Dato</th>
                  <th className="text-left font-medium px-3 py-2">Antes</th>
                  <th className="text-left font-medium px-3 py-2">Después</th>
                </tr>
              </thead>
              <tbody>
                {r.cambios.map((c, k) => (
                  <tr key={`${c.campo}-${k}`} className="border-t border-white/5 align-top">
                    <td className="px-3 py-2 text-white/75">{c.label}</td>
                    <td className="px-3 py-2 text-rose-200/90 line-through decoration-rose-300/40 break-words">
                      {c.antes === "—" ? <span className="no-underline text-white/35">—</span> : c.antes}
                    </td>
                    <td className="px-3 py-2 text-emerald-200 break-words">{c.despues}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
