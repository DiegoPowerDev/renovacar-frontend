"use client";

// Comercial: leads desde el primer contacto hasta que el vehículo ingresa al
// taller. Por etapa (tablero por estado), lista, e indicadores por vendedor y fuente.
import { useEffect, useMemo, useState } from "react";
import { format, formatDistanceToNowStrict, startOfMonth, startOfYear, subMonths } from "date-fns";
import { es } from "date-fns/locale";
import {
  AlertTriangle,
  CalendarClock,
  Coins,
  Megaphone,
  Percent,
  Plus,
  Search,
  UserPlus,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  ESTADOS_EMBUDO,
  ESTADO_LEAD,
  ES_CERRADO,
  FUENTES,
  FUENTE_LEAD,
  MOTIVO_PERDIDA,
  alcanzo,
  alertasLead,
  embudo,
  type EstadoLead,
  type FuenteLead,
  type Lead,
  type MotivoPerdida,
} from "@/lib/leads";
import { useAuthStore } from "@/stores/useAuthStore";
import { useLeadsStore } from "@/stores/useLeadsStore";
import { useOrdenesStore } from "@/stores/useOrdenesStore";
import { usePersonalStore } from "@/stores/usePersonalStore";
import { Empty, KpiTile, PlacaBadge, SidePanel, btnPrimary, formatoSoles, inputCls, selectCls, stagger, useAhora } from "@/components/kit";
import LeadPanel, { ChipEstado, ChipFuente, type OpcionResponsable } from "@/components/comercial/LeadPanel";
import NuevoLead from "@/components/comercial/NuevoLead";

type Tab = "embudo" | "lista" | "indicadores";
type Periodo = "MES" | "MES_ANT" | "3M" | "ANIO" | "TODO";
const PERIODOS: { id: Periodo; label: string }[] = [
  { id: "MES", label: "Este mes" },
  { id: "MES_ANT", label: "Mes anterior" },
  { id: "3M", label: "3 meses" },
  { id: "ANIO", label: "Este año" },
  { id: "TODO", label: "Todo" },
];

function rango(p: Periodo): [Date | null, Date | null] {
  const hoy = new Date();
  if (p === "MES") return [startOfMonth(hoy), null];
  if (p === "MES_ANT") return [startOfMonth(subMonths(hoy, 1)), startOfMonth(hoy)];
  if (p === "3M") return [startOfMonth(subMonths(hoy, 2)), null];
  if (p === "ANIO") return [startOfYear(hoy), null];
  return [null, null];
}
const enRango = (d: Date, [a, b]: [Date | null, Date | null]) => (!a || d >= a) && (!b || d < b);
const mesDe = (d: Date) => format(d, "yyyy-MM");
const pct = (n: number | null | undefined) => (n == null || !Number.isFinite(n) ? "—" : `${Math.round(n * 100)}%`);

const ROLES_COMERCIALES = ["comercial", "admin", "dueno"];

export default function ComercialDashboard() {
  const profile = useAuthStore((s) => s.profile);
  const can = useAuthStore((s) => s.can);
  const { leads, inversiones, cargando, error, subscribe } = useLeadsStore();
  const ordenes = useOrdenesStore((s) => s.ordenes);
  const personal = usePersonalStore((s) => s.personal);
  const ahora = useAhora(60_000);
  const [tab, setTab] = useState<Tab>("embudo");
  const [periodo, setPeriodo] = useState<Periodo>("MES");
  const [resp, setResp] = useState<string>("TODOS");
  const [fuente, setFuente] = useState<FuenteLead | "TODAS">("TODAS");
  const [texto, setTexto] = useState("");
  const [soloAlertas, setSoloAlertas] = useState(false);
  const [abierto, setAbierto] = useState<string | null>(null);
  const [nuevo, setNuevo] = useState(false);

  useEffect(() => {
    subscribe();
  }, [subscribe]);
  const verPersonal = can("materiales.asignar");
  useEffect(() => {
    if (verPersonal) usePersonalStore.getState().subscribeGestion();
  }, [verPersonal]);

  const miNombre = profile?.nombre || profile?.email || "Yo";
  const responsables: OpcionResponsable[] = useMemo(() => {
    const m = new Map<string, OpcionResponsable>();
    if (profile) m.set(miNombre, { uid: profile.uid, nombre: miNombre });
    personal
      .filter((p) => p.activo && p.roles.some((r) => ROLES_COMERCIALES.includes(r)))
      .forEach((p) => m.set(p.nombre, { uid: p.uid, nombre: p.nombre }));
    leads.forEach((l) => l.responsableNombre && !m.has(l.responsableNombre) && m.set(l.responsableNombre, { uid: l.responsableUid, nombre: l.responsableNombre }));
    return [...m.values()].sort((a, b) => a.nombre.localeCompare(b.nombre));
  }, [profile, miNombre, personal, leads]);

  const r = rango(periodo);
  const pasaFiltros = (l: Lead) => {
    if (resp === "MIOS" && l.responsableUid !== profile?.uid && l.responsableNombre !== miNombre) return false;
    if (resp === "SIN" && l.responsableNombre) return false;
    if (!["TODOS", "MIOS", "SIN"].includes(resp) && l.responsableNombre !== resp) return false;
    if (fuente !== "TODAS" && l.fuente !== fuente) return false;
    if (soloAlertas && !alertasLead(l, ahora).length) return false;
    const t = texto.trim().toLowerCase();
    if (t && ![l.numero, l.nombre, l.telefono, l.placa, l.marca, l.modelo, l.servicio].some((v) => v?.toLowerCase().includes(t))) return false;
    return true;
  };

  const delPeriodo = leads.filter((l) => enRango(l.creadoEn, r));
  const activos = leads.filter((l) => !ES_CERRADO(l.estado));
  const conAlerta = activos.filter((l) => alertasLead(l, ahora).length);
  const sinContactar = conAlerta.filter((l) => alertasLead(l, ahora).some((a) => a.tipo === "SIN_CONTACTO"));
  const enJuego = activos.filter((l) => ["COTIZACION_ENVIADA", "SEGUIMIENTO", "GANADO"].includes(l.estado));
  const montoEnJuego = enJuego.reduce((a, l) => a + (l.montoCotizado ?? 0), 0);
  const ingresadosPer = delPeriodo.filter((l) => l.estado === "VEHICULO_INGRESADO");
  const sel = abierto ? leads.find((l) => l.id === abierto) : null;

  return (
    <div className="flex flex-col gap-6 p-4 md:p-6 lg:p-8">
      <header className="rv-fade-up flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-white flex items-center gap-2">
            <Megaphone className="text-brand-300" size={24} /> Comercial
          </h1>
          <p className="text-sm text-white/65 mt-0.5">Del primer contacto al vehículo en el taller: leads, seguimiento y conversión.</p>
        </div>
        <button type="button" data-tour="nuevo-lead" className={cn(btnPrimary, "h-10 px-5")} onClick={() => setNuevo(true)}>
          <UserPlus size={16} /> Nuevo lead
        </button>
      </header>

      {error && <p className="text-sm text-rose-300">No se pudo cargar: {error}</p>}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiTile index={0} label="Leads del periodo" value={delPeriodo.length} hint={`${activos.length} activos en total`} icon={<Megaphone size={18} />} color="#38bdf8" onClick={() => setTab("lista")} />
        <KpiTile
          index={1}
          label="Sin contactar"
          value={sinContactar.length}
          hint={conAlerta.length ? `${conAlerta.length} con alguna alerta` : "Todo al día"}
          icon={<AlertTriangle size={18} />}
          color="#f43f5e"
          onClick={() => {
            setSoloAlertas(true);
            setTab("lista");
          }}
        />
        <KpiTile index={2} label="Cotizado en seguimiento" value={montoEnJuego} format={(n) => formatoSoles(n, 0)} hint={`${enJuego.length} lead(s)`} icon={<Coins size={18} />} color="#f59e0b" />
        <KpiTile
          index={3}
          label="Conversión lead → vehículo"
          value={delPeriodo.length ? Math.round((ingresadosPer.length / delPeriodo.length) * 100) : 0}
          format={(n) => (delPeriodo.length ? `${n}%` : "—")}
          hint={`${ingresadosPer.length} vehículo(s) ingresados`}
          icon={<Percent size={18} />}
          color="#10b981"
          onClick={() => setTab("indicadores")}
        />
      </div>

      <div className="flex flex-wrap items-center gap-2 justify-between">
        <div data-tour="pestanas" className="flex gap-1 border-b border-white/10">
          {(
            [
              ["embudo", "Por etapa"],
              ["lista", "Lista"],
              ["indicadores", "Indicadores"],
            ] as [Tab, string][]
          ).map(([id, l]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={cn("relative px-3 py-2.5 text-sm transition-colors", tab === id ? "text-white" : "text-white/60 hover:text-white/85")}
            >
              {l}
              {tab === id && <span className="absolute inset-x-2 -bottom-px h-0.5 bg-brand-400 rounded-full rv-fade-in" />}
            </button>
          ))}
        </div>
        {tab !== "embudo" && (
          <div className="flex gap-1 rounded-xl border border-white/10 bg-white/[0.05] p-1">
            {PERIODOS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setPeriodo(p.id)}
                className={cn("px-3 h-8 rounded-lg text-xs transition-colors", periodo === p.id ? "bg-brand-600 text-white" : "text-white/70 hover:text-white hover:bg-white/10")}
              >
                {p.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {tab !== "indicadores" && (
        <div className="flex flex-wrap gap-2 items-center">
          <label className="relative flex-1 min-w-[220px]">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-white/45" />
            <input className={cn(inputCls, "pl-9")} placeholder="Buscar nombre, teléfono, placa, servicio…" value={texto} onChange={(e) => setTexto(e.target.value)} />
          </label>
          <select className={cn(selectCls, "w-auto")} value={resp} onChange={(e) => setResp(e.target.value)}>
            <option value="TODOS">Todos los responsables</option>
            <option value="MIOS">Mis leads</option>
            <option value="SIN">Sin responsable</option>
            {responsables.map((o) => (
              <option key={o.nombre} value={o.nombre}>
                {o.nombre}
              </option>
            ))}
          </select>
          <select className={cn(selectCls, "w-auto")} value={fuente} onChange={(e) => setFuente(e.target.value as FuenteLead | "TODAS")}>
            <option value="TODAS">Todas las fuentes</option>
            {FUENTES.map((f) => (
              <option key={f} value={f}>
                {FUENTE_LEAD[f].label}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => setSoloAlertas((v) => !v)}
            className={cn(
              "h-9 px-3 rounded-lg border text-sm inline-flex items-center gap-2 transition-colors",
              soloAlertas ? "border-rose-400/50 bg-rose-400/15 text-rose-100" : "border-white/10 bg-white/[0.07] text-white/80 hover:bg-white/10",
            )}
          >
            <AlertTriangle size={14} /> Con alertas {conAlerta.length ? `(${conAlerta.length})` : ""}
          </button>
        </div>
      )}

      {cargando && !leads.length ? (
        <div className="h-48 rounded-2xl bg-white/[0.05] animate-pulse" />
      ) : tab === "embudo" ? (
        <Tablero leads={leads.filter(pasaFiltros)} ahora={ahora} onOpen={setAbierto} onNuevo={() => setNuevo(true)} />
      ) : tab === "lista" ? (
        <Lista leads={delPeriodo.filter(pasaFiltros)} ahora={ahora} onOpen={setAbierto} />
      ) : (
        <Indicadores leads={delPeriodo} periodo={r} inversiones={inversiones} ordenes={ordenes} puedeInvertir={can("leads.write")} />
      )}

      <SidePanel open={!!sel || nuevo} onClose={() => { setAbierto(null); setNuevo(false); }} width="max-w-lg">
        {nuevo ? (
          <NuevoLead
            responsables={responsables}
            responsableInicial={can("finanzas.margen") ? "" : miNombre}
            onClose={() => setNuevo(false)}
            onCreado={(l) => {
              setNuevo(false);
              setTab("embudo");
              setAbierto(l.id);
            }}
            onAbrirExistente={(id) => {
              setNuevo(false);
              setAbierto(id);
            }}
          />
        ) : sel ? (
          <LeadPanel key={sel.id} lead={sel} responsables={responsables} onClose={() => setAbierto(null)} />
        ) : null}
      </SidePanel>
    </div>
  );
}

// ---------------------------------------------------------------
// Tablero por estado
// ---------------------------------------------------------------
const COLUMNAS: EstadoLead[] = [...ESTADOS_EMBUDO, "PERDIDO"];

function Tablero({ leads, ahora, onOpen, onNuevo }: { leads: Lead[]; ahora: number; onOpen: (id: string) => void; onNuevo: () => void }) {
  // cerrados: solo los de los últimos 30 días para no saturar
  const limite = ahora - 30 * 864e5;
  const porEstado = (e: EstadoLead) =>
    leads.filter((l) => l.estado === e && (!ES_CERRADO(e) || (l.actualizadoEn ?? l.creadoEn).getTime() >= limite));
  if (!leads.length)
    return (
      <Empty icon={<Megaphone size={20} />} title="Aún no hay leads" hint="Registra el primero con “Nuevo lead”: cada consulta de Meta, WhatsApp o referido." />
    );
  return (
    <div className="flex gap-3 overflow-x-auto rv-scroll pb-2 -mx-1 px-1 snap-x">
      {COLUMNAS.map((e, ci) => {
        const items = porEstado(e);
        const est = ESTADO_LEAD[e];
        const monto = items.reduce((a, l) => a + (l.montoCotizado ?? 0), 0);
        return (
          <section key={e} className="w-64 shrink-0 snap-start flex flex-col rounded-2xl border border-white/10 bg-white/[0.035] rv-fade-up" style={stagger(ci, 40)}>
            <header className="px-3 py-2.5 border-b border-white/[0.07] flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-white flex items-center gap-1.5">
                <span className="size-2 rounded-full" style={{ backgroundColor: est.hex }} /> {est.label}
              </span>
              <span className="text-[10px] text-white/55 tabular-nums">
                {items.length}
                {monto > 0 && ` · ${formatoSoles(monto, 0)}`}
              </span>
            </header>
            <div className="flex flex-col gap-2 p-2 max-h-[60vh] overflow-y-auto rv-scroll">
              {items.map((l, i) => (
                <TarjetaLead key={l.id} l={l} ahora={ahora} onOpen={onOpen} i={i} />
              ))}
              {!items.length &&
                (e === "NUEVO" ? (
                  <button type="button" onClick={onNuevo} className="text-xs text-white/50 hover:text-white py-4 inline-flex items-center justify-center gap-1">
                    <Plus size={13} /> Nuevo lead
                  </button>
                ) : (
                  <p className="text-[11px] text-white/35 text-center py-4">—</p>
                ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}

function TarjetaLead({ l, ahora, onOpen, i }: { l: Lead; ahora: number; onOpen: (id: string) => void; i: number }) {
  const alertas = alertasLead(l, ahora);
  return (
    <button
      type="button"
      onClick={() => onOpen(l.id)}
      className={cn(
        "text-left rounded-xl border bg-zinc-950/60 p-2.5 transition-colors hover:bg-white/[0.06] rv-fade-in",
        alertas.length ? "border-rose-400/35" : "border-white/10 hover:border-white/20",
      )}
      style={stagger(i, 25, 300)}
    >
      <div className="flex items-start justify-between gap-2">
        <p className="text-sm text-white font-medium leading-tight truncate">{l.nombre}</p>
        {l.placa && <PlacaBadge placa={l.placa} className="scale-[0.8] origin-top-right shrink-0" />}
      </div>
      <p className="text-[11px] text-white/60 truncate mt-0.5">
        {l.servicio || [l.marca, l.modelo].filter(Boolean).join(" ") || l.telefono || "—"}
      </p>
      <div className="mt-1.5 flex items-center justify-between gap-2">
        <ChipFuente fuente={l.fuente} />
        <span className="text-[10px] text-white/45 truncate">{l.responsableNombre ?? "Sin responsable"}</span>
      </div>
      {(l.montoCotizado != null || l.diagnosticoFecha) && (
        <p className="mt-1 text-[11px] text-white/70 flex items-center gap-2">
          {l.estado === "DIAGNOSTICO_AGENDADO" && l.diagnosticoFecha && (
            <span className="inline-flex items-center gap-1">
              <CalendarClock size={11} /> {format(l.diagnosticoFecha, "d MMM HH:mm", { locale: es })}
            </span>
          )}
          {l.montoCotizado != null && <span className="tabular-nums text-amber-200/90">{formatoSoles(l.montoCotizado, 0)}</span>}
        </p>
      )}
      {alertas.map((a) => (
        <p key={a.tipo} className="mt-1 text-[10px] flex items-center gap-1" style={{ color: a.hex }}>
          <AlertTriangle size={10} /> {a.texto}
        </p>
      ))}
    </button>
  );
}

// ---------------------------------------------------------------
// Lista
// ---------------------------------------------------------------
function Lista({ leads, ahora, onOpen }: { leads: Lead[]; ahora: number; onOpen: (id: string) => void }) {
  if (!leads.length) return <Empty icon={<Search size={20} />} title="No hay leads con estos filtros" />;
  return (
    <div className="overflow-x-auto rv-scroll rounded-2xl border border-white/10 rv-fade-up">
      <table className="w-full text-sm min-w-[860px]">
        <thead className="bg-white/[0.05] text-white/60 text-xs">
          <tr className="text-left">
            <th className="font-medium px-4 py-2.5">Lead</th>
            <th className="font-medium px-3 py-2.5">Vehículo / servicio</th>
            <th className="font-medium px-3 py-2.5">Fuente</th>
            <th className="font-medium px-3 py-2.5">Responsable</th>
            <th className="font-medium px-3 py-2.5">Estado</th>
            <th className="font-medium px-3 py-2.5">Último contacto</th>
            <th className="font-medium px-4 py-2.5 text-right">Cotizado</th>
          </tr>
        </thead>
        <tbody>
          {leads.map((l, i) => {
            const alertas = alertasLead(l, ahora);
            return (
              <tr key={l.id} onClick={() => onOpen(l.id)} className="border-t border-white/[0.06] hover:bg-white/[0.05] cursor-pointer rv-fade-in" style={stagger(i, 15, 300)}>
                <td className="px-4 py-2.5">
                  <p className="text-white/90 text-sm">{l.nombre}</p>
                  <p className="text-[11px] text-white/50">
                    <span className="font-mono">{l.numero}</span> · {l.telefono ?? "sin teléfono"}
                  </p>
                </td>
                <td className="px-3 py-2.5">
                  <div className="flex items-center gap-2">
                    {l.placa && <PlacaBadge placa={l.placa} className="scale-90 origin-left" />}
                    <span className="text-xs text-white/75 truncate max-w-[220px]">{l.servicio || [l.marca, l.modelo].filter(Boolean).join(" ") || "—"}</span>
                  </div>
                </td>
                <td className="px-3 py-2.5">
                  <ChipFuente fuente={l.fuente} />
                </td>
                <td className="px-3 py-2.5 text-xs text-white/75">{l.responsableNombre ?? <span className="text-amber-200/80">Sin asignar</span>}</td>
                <td className="px-3 py-2.5">
                  <ChipEstado estado={l.estado} />
                  {alertas[0] && (
                    <p className="text-[10px] mt-0.5" style={{ color: alertas[0].hex }}>
                      {alertas[0].texto}
                    </p>
                  )}
                </td>
                <td className="px-3 py-2.5 text-xs text-white/60">
                  {l.ultimoContacto ? formatDistanceToNowStrict(l.ultimoContacto, { addSuffix: true, locale: es }) : "Nunca"}
                </td>
                <td className="px-4 py-2.5 text-right tabular-nums text-white/85">{l.montoCotizado != null ? formatoSoles(l.montoCotizado) : "—"}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

// ---------------------------------------------------------------
// Indicadores
// ---------------------------------------------------------------
function Indicadores({
  leads,
  periodo,
  inversiones,
  ordenes,
  puedeInvertir,
}: {
  leads: Lead[];
  periodo: [Date | null, Date | null];
  inversiones: import("@/stores/useLeadsStore").Inversion[];
  ordenes: import("@/stores/useOrdenesStore").OrdenTrabajo[];
  puedeInvertir: boolean;
}) {
  const pasos = embudo(leads);
  const max = Math.max(pasos[0]?.n ?? 0, 1);
  const totalOrden = new Map(ordenes.map((o) => [o.numero, o.estado === "CANCELADA" ? 0 : o.total || 0]));
  const facturacion = (ls: Lead[]) => ls.reduce((a, l) => a + (l.ordenNumero ? totalOrden.get(l.ordenNumero) ?? 0 : 0), 0);

  const [desde, hasta] = periodo;
  const mesesPeriodo = (m: string) => {
    const d = new Date(`${m}-15T12:00:00`);
    return (!desde || d >= startOfMonth(desde)) && (!hasta || d < hasta);
  };
  const inversionDe = (f: FuenteLead) => inversiones.filter((i) => i.fuente === f && mesesPeriodo(i.mes)).reduce((a, i) => a + i.monto, 0);

  const vendedores = (() => {
    const m = new Map<string, Lead[]>();
    leads.forEach((l) => {
      const k = l.responsableNombre ?? "Sin responsable";
      m.set(k, [...(m.get(k) ?? []), l]);
    });
    return [...m.entries()]
      .map(([nombre, ls]) => {
        const ing = ls.filter((l) => l.estado === "VEHICULO_INGRESADO");
        return {
          nombre,
          asignados: ls.length,
          contactados: ls.filter((l) => alcanzo(l, "CONTACTADO")).length,
          llamadas: ls.reduce((a, l) => a + l.llamadas, 0),
          seguimientos: ls.reduce((a, l) => a + l.seguimientos, 0),
          diagnosticos: ls.filter((l) => alcanzo(l, "DIAGNOSTICO_REALIZADO")).length,
          cotizaciones: ls.filter((l) => alcanzo(l, "COTIZACION_ENVIADA")).length,
          ventas: ls.filter((l) => alcanzo(l, "GANADO")).length,
          ingresados: ing.length,
          facturacion: facturacion(ing),
        };
      })
      .sort((a, b) => b.facturacion - a.facturacion || b.asignados - a.asignados);
  })();

  const fuentes = FUENTES.map((f) => {
    const ls = leads.filter((l) => l.fuente === f);
    const ing = ls.filter((l) => l.estado === "VEHICULO_INGRESADO");
    const inv = inversionDe(f);
    return { f, leads: ls.length, ingresados: ing.length, venta: facturacion(ing), inversion: inv };
  }).filter((x) => x.leads || x.inversion);

  const perdidos = leads.filter((l) => l.estado === "PERDIDO");
  const motivos = (Object.keys(MOTIVO_PERDIDA) as MotivoPerdida[])
    .map((m) => ({ m, n: perdidos.filter((l) => l.motivoPerdida === m).length }))
    .filter((x) => x.n)
    .sort((a, b) => b.n - a.n);
  const ingTotal = leads.filter((l) => l.estado === "VEHICULO_INGRESADO");
  const ventaTotal = facturacion(ingTotal);

  return (
    <div className="flex flex-col gap-5">
      <div className="grid gap-4 lg:grid-cols-[1.3fr_1fr]">
        <section className="rounded-2xl border border-white/10 bg-white/[0.05] p-4 rv-fade-up">
          <p className="text-[11px] uppercase tracking-wider text-brand-300 mb-3">Del primer contacto al taller</p>
          <div className="flex flex-col gap-2.5">
            {pasos.map((p, i) => (
              <div key={p.id} className="grid grid-cols-[110px_1fr_auto] items-center gap-3">
                <span className="text-xs text-white/80">{p.label}</span>
                <div className="h-6 rounded-lg bg-white/[0.06] overflow-hidden">
                  <div
                    className="h-full rounded-lg flex items-center px-2 text-[11px] font-medium text-zinc-950 transition-[width] duration-700 ease-out"
                    style={{ width: `${Math.max((p.n / max) * 100, p.n ? 6 : 0)}%`, backgroundColor: p.hex, transitionDelay: `${i * 70}ms` }}
                  >
                    {p.n > 0 && p.n}
                  </div>
                </div>
                <span className="text-[11px] text-white/60 w-16 text-right tabular-nums">{p.tasa == null ? "" : `${pct(p.tasa)} ↓`}</span>
              </div>
            ))}
          </div>
          <div className="mt-4 grid grid-cols-3 gap-2 text-center">
            <Mini label="Lead → vehículo" v={pct(leads.length ? ingTotal.length / leads.length : null)} />
            <Mini label="Venta generada" v={formatoSoles(ventaTotal, 0)} />
            <Mini label="Ticket promedio" v={ingTotal.length ? formatoSoles(ventaTotal / ingTotal.length, 0) : "—"} />
          </div>
        </section>

        <section className="rounded-2xl border border-white/10 bg-white/[0.05] p-4 rv-fade-up" style={stagger(1)}>
          <p className="text-[11px] uppercase tracking-wider text-brand-300 mb-3">Motivos de pérdida · {perdidos.length}</p>
          {!motivos.length ? (
            <p className="text-xs text-white/50">Sin leads perdidos en el periodo.</p>
          ) : (
            <div className="flex flex-col gap-2">
              {motivos.map(({ m, n }) => (
                <div key={m}>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="text-white/80">{MOTIVO_PERDIDA[m]}</span>
                    <span className="text-white/60 tabular-nums">
                      {n} · {pct(n / perdidos.length)}
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full bg-white/[0.07] overflow-hidden">
                    <div className="h-full rounded-full bg-rose-400/80" style={{ width: `${(n / perdidos.length) * 100}%` }} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      <section className="flex flex-col gap-2 rv-fade-up" style={stagger(2)}>
        <p className="text-[11px] uppercase tracking-wider text-brand-300">Por vendedor</p>
        <div className="overflow-x-auto rv-scroll rounded-2xl border border-white/10">
          <table className="w-full text-xs min-w-[900px]">
            <thead className="bg-white/[0.05] text-white/60">
              <tr className="text-right">
                <th className="font-medium px-4 py-2 text-left">Responsable</th>
                <th className="font-medium px-2 py-2">Leads</th>
                <th className="font-medium px-2 py-2">Contactados</th>
                <th className="font-medium px-2 py-2">Llamadas</th>
                <th className="font-medium px-2 py-2">Seguimientos</th>
                <th className="font-medium px-2 py-2">Diagnósticos</th>
                <th className="font-medium px-2 py-2">Cotizaciones</th>
                <th className="font-medium px-2 py-2">Ventas</th>
                <th className="font-medium px-2 py-2">Ingresados</th>
                <th className="font-medium px-2 py-2">Facturación</th>
                <th className="font-medium px-4 py-2">Conversión</th>
              </tr>
            </thead>
            <tbody>
              {vendedores.map((v) => (
                <tr key={v.nombre} className="border-t border-white/[0.06] text-right tabular-nums text-white/85">
                  <td className="px-4 py-2 text-left text-white">{v.nombre}</td>
                  <td className="px-2 py-2">{v.asignados}</td>
                  <td className="px-2 py-2">{v.contactados}</td>
                  <td className="px-2 py-2">{v.llamadas}</td>
                  <td className="px-2 py-2">{v.seguimientos}</td>
                  <td className="px-2 py-2">{v.diagnosticos}</td>
                  <td className="px-2 py-2">{v.cotizaciones}</td>
                  <td className="px-2 py-2">{v.ventas}</td>
                  <td className="px-2 py-2">{v.ingresados}</td>
                  <td className="px-2 py-2">{formatoSoles(v.facturacion, 0)}</td>
                  <td className="px-4 py-2 text-emerald-200">{pct(v.asignados ? v.ingresados / v.asignados : null)}</td>
                </tr>
              ))}
              {!vendedores.length && (
                <tr>
                  <td colSpan={11} className="px-4 py-6 text-center text-white/50">
                    Sin leads en el periodo.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section className="flex flex-col gap-2 rv-fade-up" style={stagger(3)}>
        <p className="text-[11px] uppercase tracking-wider text-brand-300">Por fuente · costo por lead</p>
        <div className="overflow-x-auto rv-scroll rounded-2xl border border-white/10">
          <table className="w-full text-xs min-w-[760px]">
            <thead className="bg-white/[0.05] text-white/60">
              <tr className="text-right">
                <th className="font-medium px-4 py-2 text-left">Fuente</th>
                <th className="font-medium px-2 py-2">Leads</th>
                <th className="font-medium px-2 py-2">Ingresados</th>
                <th className="font-medium px-2 py-2">Conversión</th>
                <th className="font-medium px-2 py-2">Venta atribuida</th>
                <th className="font-medium px-2 py-2">Inversión</th>
                <th className="font-medium px-2 py-2">Costo por lead</th>
                <th className="font-medium px-4 py-2">Costo por vehículo</th>
              </tr>
            </thead>
            <tbody>
              {fuentes.map((x) => (
                <tr key={x.f} className="border-t border-white/[0.06] text-right tabular-nums text-white/85">
                  <td className="px-4 py-2 text-left">
                    <ChipFuente fuente={x.f} />
                  </td>
                  <td className="px-2 py-2">{x.leads}</td>
                  <td className="px-2 py-2">{x.ingresados}</td>
                  <td className="px-2 py-2">{pct(x.leads ? x.ingresados / x.leads : null)}</td>
                  <td className="px-2 py-2">{formatoSoles(x.venta, 0)}</td>
                  <td className="px-2 py-2">{x.inversion ? formatoSoles(x.inversion, 0) : "—"}</td>
                  <td className="px-2 py-2">{x.inversion && x.leads ? formatoSoles(x.inversion / x.leads) : "—"}</td>
                  <td className="px-4 py-2">{x.inversion && x.ingresados ? formatoSoles(x.inversion / x.ingresados) : "—"}</td>
                </tr>
              ))}
              {!fuentes.length && (
                <tr>
                  <td colSpan={8} className="px-4 py-6 text-center text-white/50">
                    Sin datos en el periodo.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {puedeInvertir && <EditorInversion inversiones={inversiones} />}
    </div>
  );
}

function Mini({ label, v }: { label: string; v: string }) {
  return (
    <div className="rounded-lg bg-white/[0.05] py-2">
      <p className="text-[10px] uppercase tracking-wider text-white/50">{label}</p>
      <p className="text-sm font-medium tabular-nums text-white">{v}</p>
    </div>
  );
}

const FUENTES_PAGADAS: FuenteLead[] = ["META_ADS", "FACEBOOK", "INSTAGRAM", "TIKTOK", "OTRO"];

function EditorInversion({ inversiones }: { inversiones: import("@/stores/useLeadsStore").Inversion[] }) {
  const guardarInversion = useLeadsStore((s) => s.guardarInversion);
  const [mes, setMes] = useState(mesDe(new Date()));
  const [valores, setValores] = useState<Record<string, string>>({});
  const [guardando, setGuardando] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const actual = (f: FuenteLead) => inversiones.find((i) => i.mes === mes && i.fuente === f)?.monto;

  return (
    <section className="rounded-2xl border border-white/10 bg-white/[0.04] p-4 flex flex-col gap-3 rv-fade-up" style={stagger(4)}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[11px] uppercase tracking-wider text-brand-300 flex items-center gap-2">
          <Coins size={13} /> Inversión en publicidad (para el costo por lead)
        </p>
        <input type="month" className={cn(inputCls, "w-auto")} value={mes} onChange={(e) => { setMes(e.target.value); setValores({}); }} />
      </div>
      <div className="grid grid-cols-2 md:grid-cols-5 gap-2">
        {FUENTES_PAGADAS.map((f) => {
          const v = valores[f] ?? (actual(f) != null ? String(actual(f)) : "");
          return (
            <label key={f} className="flex flex-col gap-1">
              <span className="text-[11px] text-white/65">{FUENTE_LEAD[f].label}</span>
              <input
                className={inputCls}
                inputMode="decimal"
                placeholder="S/ 0"
                value={v}
                onChange={(e) => setValores({ ...valores, [f]: e.target.value.replace(/[^\d.]/g, "") })}
                onBlur={async () => {
                  if (valores[f] == null || Number(valores[f] || 0) === (actual(f) ?? 0)) return;
                  setGuardando(f);
                  setMsg(null);
                  try {
                    await guardarInversion(mes, f, Number(valores[f] || 0));
                    setMsg(`Guardado ${FUENTE_LEAD[f].label}`);
                  } catch (e) {
                    setMsg((e as Error).message);
                  } finally {
                    setGuardando(null);
                  }
                }}
              />
            </label>
          );
        })}
      </div>
      <p className="text-[11px] text-white/50 flex items-center gap-2">
        {guardando ? `Guardando ${FUENTE_LEAD[guardando as FuenteLead].label}…` : msg ?? "Se guarda al salir de cada casilla."}
      </p>
    </section>
  );
}
