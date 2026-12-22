"use client";

// Marketing (Giorgia; lo revisa Jadhyra): de la inversión y el contenido publicado
// hasta los vehículos que llegaron al taller (secciones 4, 24 y 26 del ERP).
import { useEffect, useState } from "react";
import { addMonths, format, startOfMonth, startOfYear, subMonths } from "date-fns";
import { es } from "date-fns/locale";
import {
  Car,
  Clapperboard,
  Coins,
  ExternalLink,
  Eye,
  Heart,
  ImageIcon,
  Loader2,
  Megaphone,
  Pencil,
  Plus,
  Search,
  Target,
  Trash2,
  TrendingUp,
  Users,
  Video,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { FUENTE_LEAD, FUENTES, alcanzo, embudo, type FuenteLead, type Lead } from "@/lib/leads";
import { FUENTES_META, PLATAFORMAS, TIPOS_CONTENIDO, TIPO_CONTENIDO, type Contenido, type TipoContenido } from "@/lib/marketing";
import { useAuthStore } from "@/stores/useAuthStore";
import { useLeadsStore } from "@/stores/useLeadsStore";
import { useMarketingStore, type ContenidoInput } from "@/stores/useMarketingStore";
import { useOrdenesStore } from "@/stores/useOrdenesStore";
import { useVehiculosStore } from "@/stores/useVehiculosStore";
import { useClientesStore } from "@/stores/useClientesStore";
import { Empty, KpiTile, SidePanel, btnDanger, btnGhost, btnPrimary, formatoSoles, inputCls, selectCls, stagger } from "@/components/kit";
import { ChipFuente } from "@/components/comercial/LeadPanel";

type Tab = "resultados" | "contenidos" | "equipo";
type Periodo = "MES" | "MES_ANT" | "3M" | "ANIO" | "TODO";
const PERIODOS: { id: Periodo; label: string }[] = [
  { id: "MES", label: "Este mes" },
  { id: "MES_ANT", label: "Mes anterior" },
  { id: "3M", label: "3 meses" },
  { id: "ANIO", label: "Este año" },
  { id: "TODO", label: "Todo" },
];
type Rango = [Date | null, Date | null];
function rango(p: Periodo): Rango {
  const hoy = new Date();
  if (p === "MES") return [startOfMonth(hoy), null];
  if (p === "MES_ANT") return [startOfMonth(subMonths(hoy, 1)), startOfMonth(hoy)];
  if (p === "3M") return [startOfMonth(subMonths(hoy, 2)), null];
  if (p === "ANIO") return [startOfYear(hoy), null];
  return [null, null];
}
const en = (d: Date | null | undefined, [a, b]: Rango) => !!d && (!a || d >= a) && (!b || d < b);
const mesEnRango = (m: string, [a, b]: Rango) => {
  const [y, mm] = m.split("-").map(Number);
  const ini = new Date(y, mm - 1, 1);
  return (!a || addMonths(ini, 1) > a) && (!b || ini < b);
};
const pct = (n: number | null) => (n == null || !Number.isFinite(n) ? "—" : `${Math.round(n * 100)}%`);
const miles = (n: number) => n.toLocaleString("es-PE");

export default function MarketingDashboard() {
  const can = useAuthStore((s) => s.can);
  const puedeEditar = can("marketing.write");
  const { contenidos, entregas, cargando, error, subscribe } = useMarketingStore();
  const { leads, inversiones, subscribe: subLeads } = useLeadsStore();
  const ordenes = useOrdenesStore((s) => s.ordenes);
  const [tab, setTab] = useState<Tab>("resultados");
  const [periodo, setPeriodo] = useState<Periodo>("MES");
  const [form, setForm] = useState<Contenido | "nuevo" | null>(null);

  useEffect(() => {
    subscribe();
    subLeads();
  }, [subscribe, subLeads]);

  const r = rango(periodo);
  const leadsP = leads.filter((l) => en(l.creadoEn, r));
  const contP = contenidos.filter((c) => en(c.fecha, r));
  const totalOrden = new Map(ordenes.map((o) => [o.numero, o.estado === "CANCELADA" ? 0 : o.total || 0]));
  const venta = (ls: Lead[]) => ls.reduce((a, l) => a + (l.estado === "VEHICULO_INGRESADO" && l.ordenNumero ? totalOrden.get(l.ordenNumero) ?? 0 : 0), 0);
  const inversion = (fs: FuenteLead[]) => inversiones.filter((i) => fs.includes(i.fuente) && mesEnRango(i.mes, r)).reduce((a, i) => a + i.monto, 0);

  return (
    <div className="flex flex-col gap-6 p-4 md:p-6 lg:p-8">
      <header className="rv-fade-up flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-white flex items-center gap-2">
            <Clapperboard className="text-pink-300" size={24} /> Marketing
          </h1>
          <p className="text-sm text-white/65 mt-0.5">No basta con las vistas: cuántos vehículos llegaron gracias a cada acción.</p>
        </div>
        {puedeEditar && (
          <button type="button" className={cn(btnPrimary, "h-10 px-5")} onClick={() => setForm("nuevo")} data-tour="nuevo-contenido">
            <Plus size={16} /> Registrar contenido
          </button>
        )}
      </header>

      {error && <p className="text-sm text-rose-300">No se pudo cargar: {error}</p>}

      <div className="flex flex-wrap items-center gap-2 justify-between">
        <div className="flex gap-1 border-b border-white/10" data-tour="pestanas">
          {(
            [
              ["resultados", "Resultados"],
              ["contenidos", "Contenidos"],
              ["equipo", "Actividad del equipo"],
            ] as [Tab, string][]
          ).map(([id, l]) => (
            <button key={id} type="button" onClick={() => setTab(id)} className={cn("relative px-3 py-2.5 text-sm transition-colors", tab === id ? "text-white" : "text-white/60 hover:text-white/85")}>
              {l}
              {tab === id && <span className="absolute inset-x-2 -bottom-px h-0.5 bg-pink-400 rounded-full rv-fade-in" />}
            </button>
          ))}
        </div>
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
      </div>

      {cargando && !contenidos.length && !leads.length ? (
        <div className="h-48 rounded-2xl bg-white/[0.05] animate-pulse" />
      ) : tab === "resultados" ? (
        <Resultados leadsP={leadsP} contP={contP} venta={venta} inversion={inversion} />
      ) : tab === "contenidos" ? (
        <Contenidos lista={contP} puedeEditar={puedeEditar} onEditar={setForm} onNuevo={() => setForm("nuevo")} />
      ) : (
        <Equipo leadsP={leadsP} contP={contP} entregasP={entregas.filter((e) => en(e.fecha, r))} r={r} />
      )}

      <SidePanel open={!!form} onClose={() => setForm(null)} width="max-w-md">
        {form && <FormContenido key={form === "nuevo" ? "nuevo" : form.id} contenido={form === "nuevo" ? null : form} onClose={() => setForm(null)} />}
      </SidePanel>
    </div>
  );
}

// ---------------------------------------------------------------
// Resultados (KPI de marketing)
// ---------------------------------------------------------------
function Resultados({
  leadsP,
  contP,
  venta,
  inversion,
}: {
  leadsP: Lead[];
  contP: Contenido[];
  venta: (ls: Lead[]) => number;
  inversion: (fs: FuenteLead[]) => number;
}) {
  const verMontos = useAuthStore((s) => s.can)("montos.view");
  const leadsMeta = leadsP.filter((l) => FUENTES_META.includes(l.fuente));
  const invMeta = inversion(FUENTES_META);
  const invTotal = inversion(FUENTES);
  const ingresados = leadsP.filter((l) => l.estado === "VEHICULO_INGRESADO");
  const ventaMeta = venta(leadsMeta);
  const roas = invMeta > 0 && ventaMeta > 0 ? ventaMeta / invMeta : null;
  const vistas = contP.reduce((a, c) => a + c.visualizaciones, 0);
  const inter = contP.reduce((a, c) => a + c.interacciones, 0);
  const pasos = embudo(leadsP);
  const max = Math.max(pasos[0]?.n ?? 0, 1);

  const filas = PLATAFORMAS.map((f) => {
    const ls = leadsP.filter((l) => l.fuente === f);
    const cs = contP.filter((c) => c.plataforma === f);
    const ing = ls.filter((l) => l.estado === "VEHICULO_INGRESADO");
    return {
      f,
      contenidos: cs.length,
      vistas: cs.reduce((a, c) => a + c.visualizaciones, 0),
      inter: cs.reduce((a, c) => a + c.interacciones, 0),
      inversion: inversion([f]),
      leads: ls.length,
      ventas: ls.filter((l) => alcanzo(l, "GANADO")).length,
      ingresados: ing.length,
      venta: venta(ing),
    };
  }).filter((x) => x.contenidos || x.leads || x.inversion);

  return (
    <div className="flex flex-col gap-5">
      {/* la pregunta clave */}
      <section className="rounded-2xl border border-emerald-400/25 bg-emerald-500/[0.07] p-4 flex flex-wrap items-center gap-4 rv-fade-up">
        <span className="size-12 rounded-2xl bg-emerald-500/15 text-emerald-300 flex items-center justify-center">
          <Car size={24} />
        </span>
        <div className="flex-1 min-w-[220px]">
          <p className="text-xs uppercase tracking-wider text-emerald-200/80">¿Cuántos vehículos llegaron gracias a marketing?</p>
          <p className="text-2xl font-semibold text-white mt-0.5">
            {ingresados.length} vehículo{ingresados.length === 1 ? "" : "s"}
            {verMontos && <span className="text-base font-normal text-white/70"> · {formatoSoles(venta(ingresados), 0)} en ventas</span>}
          </p>
          <p className="text-xs text-white/60 mt-0.5">
            De {leadsP.length} lead(s) del periodo{vistas ? ` y ${miles(vistas)} visualizaciones` : ""}.
          </p>
        </div>
      </section>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiTile index={0} label="Inversión Meta" value={invMeta} format={(n) => formatoSoles(n, 0)} hint={`Total publicidad ${formatoSoles(invTotal, 0)}`} icon={<Coins size={18} />} color="#f59e0b" />
        <KpiTile index={1} label="Leads" value={leadsP.length} hint={`${leadsMeta.length} desde Meta`} icon={<Megaphone size={18} />} color="#38bdf8" />
        <KpiTile
          index={2}
          label="Costo por lead"
          value={invTotal && leadsP.length ? invTotal / leadsP.length : 0}
          format={(n) => (invTotal && leadsP.length ? formatoSoles(n) : "—")}
          hint={invMeta && leadsMeta.length ? `Meta: ${formatoSoles(invMeta / leadsMeta.length)}` : "Registra la inversión en Comercial › Indicadores"}
          icon={<Target size={18} />}
          color="#a78bfa"
        />
        <KpiTile
          index={3}
          label="ROAS Meta"
          value={roas ?? 0}
          format={(n) => (roas == null ? "—" : `${n.toFixed(1)}×`)}
          hint={roas == null ? "Cuando haya inversión y ventas de Meta" : verMontos ? `Venta atribuida ${formatoSoles(ventaMeta, 0)}` : "Venta atribuida ÷ inversión"}
          icon={<TrendingUp size={18} />}
          color="#10b981"
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-[1.2fr_1fr]">
        <section className="rounded-2xl border border-white/10 bg-white/[0.05] p-4 rv-fade-up" style={stagger(1)}>
          <p className="text-[11px] uppercase tracking-wider text-pink-300 mb-3">De la publicidad al taller</p>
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
                <span className="text-[11px] text-white/60 w-12 text-right tabular-nums">{p.tasa == null ? "" : pct(p.tasa)}</span>
              </div>
            ))}
          </div>
        </section>
        <section className="rounded-2xl border border-white/10 bg-white/[0.05] p-4 grid grid-cols-2 gap-3 content-start rv-fade-up" style={stagger(2)}>
          <p className="col-span-2 text-[11px] uppercase tracking-wider text-pink-300">Contenido del periodo</p>
          <Mini icon={<Clapperboard size={15} />} label="Publicados" v={miles(contP.length)} />
          <Mini icon={<Video size={15} />} label="Videos y reels" v={miles(contP.filter((c) => c.tipo === "VIDEO" || c.tipo === "REEL").length)} />
          <Mini icon={<Eye size={15} />} label="Visualizaciones" v={miles(vistas)} />
          <Mini icon={<Heart size={15} />} label="Interacciones" v={miles(inter)} hint={vistas ? `${pct(inter / vistas)} de las vistas` : undefined} />
        </section>
      </div>

      <section className="flex flex-col gap-2 rv-fade-up" style={stagger(3)}>
        <p className="text-[11px] uppercase tracking-wider text-pink-300">Por plataforma · del contenido al vehículo</p>
        <div className="overflow-x-auto rv-scroll rounded-2xl border border-white/10">
          <table className="w-full text-xs min-w-[860px]">
            <thead className="bg-white/[0.05] text-white/60">
              <tr className="text-right">
                <th className="font-medium px-4 py-2 text-left">Plataforma</th>
                <th className="font-medium px-2 py-2">Contenidos</th>
                <th className="font-medium px-2 py-2">Vistas</th>
                <th className="font-medium px-2 py-2">Interacc.</th>
                <th className="font-medium px-2 py-2">Inversión</th>
                <th className="font-medium px-2 py-2">Leads</th>
                <th className="font-medium px-2 py-2">Costo/lead</th>
                <th className="font-medium px-2 py-2">Ventas</th>
                <th className="font-medium px-2 py-2">Vehículos</th>
                {verMontos && <th className="font-medium px-2 py-2">Venta</th>}
                <th className="font-medium px-4 py-2">Costo/vehículo</th>
              </tr>
            </thead>
            <tbody>
              {filas.map((x) => (
                <tr key={x.f} className="border-t border-white/[0.06] text-right tabular-nums text-white/85">
                  <td className="px-4 py-2 text-left">
                    <ChipFuente fuente={x.f} />
                  </td>
                  <td className="px-2 py-2">{x.contenidos}</td>
                  <td className="px-2 py-2">{miles(x.vistas)}</td>
                  <td className="px-2 py-2">{miles(x.inter)}</td>
                  <td className="px-2 py-2">{x.inversion ? formatoSoles(x.inversion, 0) : "—"}</td>
                  <td className="px-2 py-2">{x.leads}</td>
                  <td className="px-2 py-2">{x.inversion && x.leads ? formatoSoles(x.inversion / x.leads) : "—"}</td>
                  <td className="px-2 py-2">{x.ventas}</td>
                  <td className="px-2 py-2 text-emerald-200">{x.ingresados}</td>
                  {verMontos && <td className="px-2 py-2">{formatoSoles(x.venta, 0)}</td>}
                  <td className="px-4 py-2">{x.inversion && x.ingresados ? formatoSoles(x.inversion / x.ingresados) : "—"}</td>
                </tr>
              ))}
              {!filas.length && (
                <tr>
                  <td colSpan={11} className="px-4 py-6 text-center text-white/50">
                    Sin contenidos, leads ni inversión en el periodo.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <p className="text-[11px] text-white/45">La inversión mensual por plataforma se registra en Comercial › Indicadores.</p>
      </section>
    </div>
  );
}

function Mini({ icon, label, v, hint }: { icon: React.ReactNode; label: string; v: string; hint?: string }) {
  return (
    <div className="rounded-xl bg-white/[0.05] px-3 py-2.5">
      <p className="text-[11px] text-white/60 flex items-center gap-1.5">
        {icon} {label}
      </p>
      <p className="text-lg font-semibold text-white tabular-nums">{v}</p>
      {hint && <p className="text-[10px] text-white/45">{hint}</p>}
    </div>
  );
}

// ---------------------------------------------------------------
// Contenidos
// ---------------------------------------------------------------
function Contenidos({
  lista,
  puedeEditar,
  onEditar,
  onNuevo,
}: {
  lista: Contenido[];
  puedeEditar: boolean;
  onEditar: (c: Contenido) => void;
  onNuevo: () => void;
}) {
  const [tipo, setTipo] = useState<TipoContenido | "TODOS">("TODOS");
  const [texto, setTexto] = useState("");
  const t = texto.trim().toLowerCase();
  const filtrados = lista.filter((c) => (tipo === "TODOS" || c.tipo === tipo) && (!t || [c.titulo, c.notas, c.porNombre].some((x) => x?.toLowerCase().includes(t))));

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-2 items-center">
        <label className="relative flex-1 min-w-[220px]">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-white/45" />
          <input className={cn(inputCls, "pl-9")} placeholder="Buscar por título, nota o persona…" value={texto} onChange={(e) => setTexto(e.target.value)} />
        </label>
        <div className="flex flex-wrap gap-1">
          {(["TODOS", ...TIPOS_CONTENIDO] as const).map((x) => (
            <button
              key={x}
              type="button"
              onClick={() => setTipo(x)}
              className={cn("h-8 px-2.5 rounded-full border text-xs transition-colors", tipo === x ? "border-pink-400/60 bg-pink-500/15 text-white" : "border-white/10 text-white/70 hover:text-white")}
            >
              {x === "TODOS" ? "Todos" : TIPO_CONTENIDO[x].label}
            </button>
          ))}
        </div>
      </div>
      {!filtrados.length ? (
        <div className="flex flex-col items-center gap-3">
          <Empty icon={<Clapperboard size={20} />} title="Sin contenidos en el periodo" hint="Registra cada video, foto o campaña que se publica para medir de dónde llegan los vehículos." />
          {puedeEditar && (
            <button type="button" className={btnPrimary} onClick={onNuevo}>
              <Plus size={15} /> Registrar contenido
            </button>
          )}
        </div>
      ) : (
        <div className="grid gap-2.5 md:grid-cols-2 xl:grid-cols-3">
          {filtrados.map((c, i) => {
            const tc = TIPO_CONTENIDO[c.tipo];
            return (
              <article key={c.id} className="rounded-2xl border border-white/10 bg-white/[0.045] p-3.5 flex flex-col gap-2 rv-fade-up" style={stagger(i, 30, 400)}>
                <div className="flex items-start justify-between gap-2">
                  <span className="text-[10px] px-2 py-0.5 rounded-full font-medium" style={{ color: tc.hex, backgroundColor: `${tc.hex}1f` }}>
                    {tc.label}
                  </span>
                  <ChipFuente fuente={c.plataforma} />
                </div>
                <p className="text-sm text-white font-medium leading-snug">{c.titulo}</p>
                {c.notas && <p className="text-xs text-white/60 line-clamp-2">{c.notas}</p>}
                <div className="flex items-center gap-3 text-xs text-white/75 tabular-nums">
                  <span className="inline-flex items-center gap-1">
                    <Eye size={13} /> {miles(c.visualizaciones)}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Heart size={13} /> {miles(c.interacciones)}
                  </span>
                  {c.enlace && (
                    <a href={c.enlace} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-sky-300 hover:text-sky-200 ml-auto">
                      Ver <ExternalLink size={12} />
                    </a>
                  )}
                </div>
                <div className="flex items-center justify-between gap-2 pt-1 border-t border-white/[0.06]">
                  <span className="text-[11px] text-white/50">
                    {format(c.fecha, "d MMM yyyy", { locale: es })} · {c.porNombre}
                  </span>
                  {puedeEditar && (
                    <button type="button" onClick={() => onEditar(c)} className="text-[11px] text-white/60 hover:text-white inline-flex items-center gap-1">
                      <Pencil size={12} /> Métricas / editar
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

function FormContenido({ contenido, onClose }: { contenido: Contenido | null; onClose: () => void }) {
  const { crear, editar, eliminar } = useMarketingStore();
  const [f, setF] = useState({
    tipo: contenido?.tipo ?? ("VIDEO" as TipoContenido),
    plataforma: contenido?.plataforma ?? ("INSTAGRAM" as FuenteLead),
    titulo: contenido?.titulo ?? "",
    enlace: contenido?.enlace ?? "",
    fecha: format(contenido?.fecha ?? new Date(), "yyyy-MM-dd"),
    visualizaciones: contenido ? String(contenido.visualizaciones) : "",
    interacciones: contenido ? String(contenido.interacciones) : "",
    notas: contenido?.notas ?? "",
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmar, setConfirmar] = useState(false);

  const guardar = async () => {
    setBusy(true);
    setError(null);
    try {
      const input: ContenidoInput = {
        tipo: f.tipo,
        plataforma: f.plataforma,
        titulo: f.titulo,
        enlace: f.enlace,
        fecha: new Date(`${f.fecha}T12:00:00`),
        visualizaciones: Number(f.visualizaciones) || 0,
        interacciones: Number(f.interacciones) || 0,
        notas: f.notas,
      };
      if (contenido) await editar(contenido.id, input);
      else await crear(input);
      onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="p-5 flex flex-col gap-3.5">
      <div className="flex items-start justify-between">
        <div>
          <h2 className="text-lg font-semibold text-white flex items-center gap-2">
            <ImageIcon size={18} className="text-pink-300" /> {contenido ? "Editar contenido" : "Registrar contenido"}
          </h2>
          <p className="text-xs text-white/55">Actualiza las vistas e interacciones cuando tengas los datos de la plataforma.</p>
        </div>
        <button type="button" onClick={onClose} className="text-white/55 hover:text-white" aria-label="Cerrar">
          <X size={18} />
        </button>
      </div>
      <Campo label="Tipo">
        <div className="flex flex-wrap gap-1.5">
          {TIPOS_CONTENIDO.map((x) => (
            <button
              key={x}
              type="button"
              onClick={() => setF({ ...f, tipo: x })}
              className={cn("h-7 px-2.5 rounded-full border text-xs transition-colors", f.tipo === x ? "text-white" : "border-white/10 text-white/70 hover:text-white")}
              style={f.tipo === x ? { borderColor: `${TIPO_CONTENIDO[x].hex}90`, backgroundColor: `${TIPO_CONTENIDO[x].hex}26` } : undefined}
            >
              {TIPO_CONTENIDO[x].label}
            </button>
          ))}
        </div>
      </Campo>
      <div className="grid grid-cols-2 gap-3">
        <Campo label="Plataforma">
          <select className={selectCls} value={f.plataforma} onChange={(e) => setF({ ...f, plataforma: e.target.value as FuenteLead })}>
            {PLATAFORMAS.map((p) => (
              <option key={p} value={p}>
                {FUENTE_LEAD[p].label}
              </option>
            ))}
          </select>
        </Campo>
        <Campo label="Fecha de publicación">
          <input type="date" className={inputCls} value={f.fecha} onChange={(e) => setF({ ...f, fecha: e.target.value })} />
        </Campo>
      </div>
      <Campo label="Título o descripción *">
        <input className={inputCls} value={f.titulo} onChange={(e) => setF({ ...f, titulo: e.target.value })} placeholder="Antes y después: pintura completa Hilux" />
      </Campo>
      <Campo label="Enlace (opcional)">
        <input className={inputCls} value={f.enlace} onChange={(e) => setF({ ...f, enlace: e.target.value })} placeholder="https://instagram.com/…" />
      </Campo>
      <div className="grid grid-cols-2 gap-3">
        <Campo label="Visualizaciones">
          <input className={inputCls} inputMode="numeric" value={f.visualizaciones} onChange={(e) => setF({ ...f, visualizaciones: e.target.value.replace(/\D/g, "") })} placeholder="0" />
        </Campo>
        <Campo label="Interacciones">
          <input className={inputCls} inputMode="numeric" value={f.interacciones} onChange={(e) => setF({ ...f, interacciones: e.target.value.replace(/\D/g, "") })} placeholder="0" />
        </Campo>
      </div>
      <Campo label="Notas">
        <textarea className={cn(inputCls, "h-16 py-2 resize-none")} value={f.notas} onChange={(e) => setF({ ...f, notas: e.target.value })} />
      </Campo>
      {error && <p className="text-xs text-rose-300">{error}</p>}
      <div className="flex items-center justify-between gap-2 pt-1">
        {contenido ? (
          confirmar ? (
            <span className="flex items-center gap-2 text-xs text-rose-200">
              ¿Eliminar?
              <button
                type="button"
                className={cn(btnDanger, "h-8 text-xs")}
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    await eliminar(contenido.id);
                    onClose();
                  } catch (e) {
                    setError((e as Error).message);
                    setBusy(false);
                  }
                }}
              >
                Sí, eliminar
              </button>
              <button type="button" className="text-white/60 hover:text-white" onClick={() => setConfirmar(false)}>
                No
              </button>
            </span>
          ) : (
            <button type="button" className="text-xs text-white/55 hover:text-rose-300 inline-flex items-center gap-1" onClick={() => setConfirmar(true)}>
              <Trash2 size={13} /> Eliminar
            </button>
          )
        ) : (
          <span />
        )}
        <div className="flex gap-2">
          <button type="button" className={btnGhost} onClick={onClose}>
            Cancelar
          </button>
          <button type="button" className={btnPrimary} disabled={busy} onClick={guardar}>
            {busy && <Loader2 size={14} className="animate-spin" />} {contenido ? "Guardar" : "Registrar"}
          </button>
        </div>
      </div>
    </div>
  );
}

function Campo({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-[11px] text-white/65">{label}</span>
      {children}
    </label>
  );
}

// ---------------------------------------------------------------
// Actividad del equipo (dashboard de Giorgia, revisado por Jadhyra)
// ---------------------------------------------------------------
function Equipo({
  leadsP,
  contP,
  entregasP,
  r,
}: {
  leadsP: Lead[];
  contP: Contenido[];
  entregasP: { porNombre: string }[];
  r: Rango;
}) {
  const vehiculos = useVehiculosStore((s) => s.vehiculos);
  const clientes = useClientesStore((s) => s.clientes);
  const fichas = [...vehiculos, ...clientes];
  const nombres = new Set<string>();
  leadsP.forEach((l) => {
    if (l.creadoPorNombre) nombres.add(l.creadoPorNombre);
    if (l.responsableNombre) nombres.add(l.responsableNombre);
  });
  contP.forEach((c) => nombres.add(c.porNombre));
  entregasP.forEach((e) => nombres.add(e.porNombre));
  fichas.forEach((x) => {
    if (x.creadoPorNombre && en(x.creadoEn, r)) nombres.add(x.creadoPorNombre);
    if (x.actualizadoPorNombre && en(x.actualizadoEn, r)) nombres.add(x.actualizadoPorNombre);
  });

  const filas = [...nombres]
    .filter((n) => n && n !== "—")
    .map((n) => {
      const recibidos = leadsP.filter((l) => l.creadoPorNombre === n);
      const asignados = leadsP.filter((l) => l.responsableNombre === n);
      const cs = contP.filter((c) => c.porNombre === n);
      return {
        n,
        recibidos: recibidos.length,
        atendidos: asignados.filter((l) => l.contactos > 0).length,
        seguimientos: asignados.reduce((a, l) => a + l.seguimientos + l.llamadas, 0),
        derivados: recibidos.filter((l) => l.responsableNombre && l.responsableNombre !== n).length,
        contenidos: cs.length,
        videos: cs.filter((c) => c.tipo === "VIDEO" || c.tipo === "REEL").length,
        fotos: cs.filter((c) => c.tipo === "FOTO" || c.tipo === "HISTORIA").length,
        campanas: cs.filter((c) => c.tipo === "CAMPANA").length,
        creadas: fichas.filter((x) => x.creadoPorNombre === n && en(x.creadoEn, r)).length,
        actualizadas: fichas.filter((x) => x.actualizadoPorNombre === n && en(x.actualizadoEn, r)).length,
        materiales: entregasP.filter((e) => e.porNombre === n).length,
      };
    })
    .sort((a, b) => b.contenidos + b.recibidos - (a.contenidos + a.recibidos));

  const cols: [keyof (typeof filas)[number], string][] = [
    ["recibidos", "Leads recibidos"],
    ["atendidos", "Leads atendidos"],
    ["seguimientos", "Contactos y seguim."],
    ["derivados", "Derivados a ventas"],
    ["contenidos", "Contenidos"],
    ["videos", "Videos"],
    ["fotos", "Fotos"],
    ["campanas", "Campañas"],
    ["creadas", "Fichas creadas"],
    ["actualizadas", "Fichas actualizadas"],
    ["materiales", "Materiales entregados"],
  ];

  return (
    <section className="flex flex-col gap-2 rv-fade-up">
      <p className="text-[11px] uppercase tracking-wider text-pink-300 flex items-center gap-2">
        <Users size={13} /> Actividad por persona en el periodo
      </p>
      {!filas.length ? (
        <Empty icon={<Users size={20} />} title="Sin actividad en el periodo" />
      ) : (
        <div className="overflow-x-auto rv-scroll rounded-2xl border border-white/10">
          <table className="w-full text-xs min-w-[1000px]">
            <thead className="bg-white/[0.05] text-white/60">
              <tr className="text-right">
                <th className="font-medium px-4 py-2 text-left">Persona</th>
                {cols.map(([, l]) => (
                  <th key={l} className="font-medium px-2 py-2">
                    {l}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filas.map((f, i) => (
                <tr key={f.n} className="border-t border-white/[0.06] text-right tabular-nums text-white/85 rv-fade-in" style={stagger(i, 25, 300)}>
                  <td className="px-4 py-2 text-left text-white">{f.n}</td>
                  {cols.map(([k]) => (
                    <td key={k} className={cn("px-2 py-2", !f[k] && "text-white/30")}>
                      {f[k]}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="text-[11px] text-white/45">
        Leads atendidos y seguimientos cuentan los leads asignados a la persona. Fichas: vehículos y clientes creados o actualizados por ella.
      </p>
    </section>
  );
}
