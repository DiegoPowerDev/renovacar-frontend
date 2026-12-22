"use client";

// Personal: el dueño / administrador entrega materiales a los técnicos (se descuenta del
// almacén), ve el historial de quién entregó qué a quién y fija cuotas por persona.
import { useEffect, useMemo, useState } from "react";
import { format } from "date-fns";
import { es } from "date-fns/locale";
import {
  ArrowRight,
  Boxes,
  CheckCircle2,
  CircleAlert,
  HandCoins,
  History,
  Loader2,
  PackageCheck,
  Plus,
  Save,
  Search,
  Target,
  Trash2,
  Users,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { ROLE_INFO } from "@/lib/roles";
import { useAuthStore } from "@/stores/useAuthStore";
import { useAlmacenStore, redondear, type Material } from "@/stores/useAlmacenStore";
import { useOrdenesStore } from "@/stores/useOrdenesStore";
import {
  PERIODO_LABEL,
  ROLES_RECEPTORES,
  usePersonalStore,
  usoDeCuota,
  type CuotaItem,
  type PeriodoCuota,
  type Persona,
} from "@/stores/usePersonalStore";
import {
  Bar,
  Empty,
  KpiTile,
  ProgressRing,
  btnGhost,
  btnPrimary,
  formatoSoles,
  inputCls,
  selectCls,
  stagger,
  useAhora,
} from "@/components/kit";
import { IrVisualizador } from "@/components/flujo/IrVisualizador";

type Tab = "entregar" | "historial" | "cuotas";

const fmt = (d: Date) => format(d, "dd MMM yyyy · HH:mm", { locale: es });

function iniciales(nombre: string) {
  return nombre
    .split(/[\s@._-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0])
    .join("")
    .toUpperCase();
}

function rolDe(p: Persona) {
  return ROLES_RECEPTORES.find((r) => p.roles.includes(r)) ?? p.roles[0];
}

function Avatar({ persona, size = "size-9" }: { persona: Persona; size?: string }) {
  const info = ROLE_INFO[rolDe(persona)];
  return (
    <div
      className={cn(size, "rounded-full flex items-center justify-center text-xs font-semibold shrink-0 border")}
      style={{ color: info.hex, borderColor: `${info.hex}66`, backgroundColor: `${info.hex}1f` }}
    >
      {iniciales(persona.nombre)}
    </div>
  );
}

export default function PersonalDashboard() {
  const can = useAuthStore((s) => s.can);
  const { personal, entregas, cuotas, loading, error, subscribeGestion } = usePersonalStore();
  const materiales = useAlmacenStore((s) => s.materiales);
  const ahora = useAhora(60_000);
  const [tab, setTab] = useState<Tab>("entregar");

  useEffect(() => {
    subscribeGestion();
  }, [subscribeGestion]);

  const receptores = useMemo(
    () => personal.filter((p) => p.activo && p.roles.some((r) => ROLES_RECEPTORES.includes(r))),
    [personal],
  );

  const kpis = useMemo(() => {
    const hoy = new Date(ahora);
    hoy.setHours(0, 0, 0, 0);
    const mes = new Date(hoy);
    mes.setDate(1);
    const deHoy = entregas.filter((e) => e.fecha >= hoy);
    const delMes = entregas.filter((e) => e.fecha >= mes);
    const excedidos = receptores.filter((p) => usoDeCuota(cuotas[p.uid], entregas, ahora).some((u) => u.restante < 0)).length;
    return {
      hoy: deHoy.length,
      costoMes: delMes.reduce((a, e) => a + e.cantidad * e.costoUnitario, 0),
      excedidos,
    };
  }, [entregas, receptores, cuotas, ahora]);

  const TABS: { id: Tab; label: string; icon: typeof HandCoins }[] = [
    { id: "entregar", label: "Entregar material", icon: HandCoins },
    { id: "historial", label: "Historial de entregas", icon: History },
    { id: "cuotas", label: "Cuotas del personal", icon: Target },
  ];

  return (
    <div className="flex flex-col gap-6 p-4 md:p-6 lg:p-8">
      <header className="rv-fade-up">
        <h1 className="text-2xl font-semibold text-white flex items-center gap-2">
          <Users className="text-brand-300" size={24} /> Personal y materiales
        </h1>
        <p className="text-sm text-white/65 mt-0.5">
          Entrega de materiales a técnicos con descuento automático del almacén y registro de quién entregó qué.
        </p>
      </header>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiTile index={0} label="Personal que recibe material" value={receptores.length} icon={<Users size={18} />} color="#60a5fa" />
        <KpiTile index={1} label="Entregas de hoy" value={kpis.hoy} icon={<PackageCheck size={18} />} color="#10b981" />
        <KpiTile
          index={2}
          label="Material entregado este mes"
          value={kpis.costoMes}
          format={(n) => formatoSoles(n)}
          icon={<Boxes size={18} />}
          color="#f59e0b"
        />
        <KpiTile
          index={3}
          label="Cuotas excedidas"
          value={kpis.excedidos}
          icon={<CircleAlert size={18} />}
          color="#f43f5e"
          onClick={() => setTab("cuotas")}
        />
      </div>

      <div className="flex gap-1 p-1 rounded-xl bg-white/[0.05] border border-white/10 w-fit max-w-full overflow-x-auto rv-scroll">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={cn(
              "relative flex items-center gap-2 h-9 px-3 rounded-lg text-sm whitespace-nowrap transition-colors",
              tab === t.id ? "bg-white/10 text-white" : "text-white/65 hover:text-white",
            )}
          >
            <t.icon size={15} /> {t.label}
          </button>
        ))}
      </div>

      {error && (
        <p className="text-sm text-rose-300 bg-rose-500/10 border border-rose-500/30 rounded-lg px-3 py-2">
          No se pudo cargar el personal: {error}
        </p>
      )}

      <div key={tab} className="rv-fade-in">
        {loading ? (
          <div className="flex items-center gap-2 text-white/65 text-sm py-10 justify-center">
            <Loader2 size={16} className="rv-spin" /> Cargando…
          </div>
        ) : tab === "entregar" ? (
          <TabEntregar receptores={receptores} materiales={materiales} ahora={ahora} />
        ) : tab === "historial" ? (
          <TabHistorial receptores={receptores} />
        ) : (
          <TabCuotas receptores={receptores} materiales={materiales} puedeEditar={can("cuotas.fijar")} ahora={ahora} />
        )}
      </div>
    </div>
  );
}

// =====================================================================
// Buscador de materiales reutilizable
// =====================================================================
function BuscadorMaterial({
  materiales,
  excluir,
  onElegir,
}: {
  materiales: Material[];
  excluir: Set<string>;
  onElegir: (m: Material) => void;
}) {
  const [t, setT] = useState("");
  const res = useMemo(() => {
    const q = t.trim().toLowerCase();
    if (!q) return [];
    return materiales
      .filter((m) => m.activo && !excluir.has(m.id) && (m.nombre.toLowerCase().includes(q) || m.categoria.toLowerCase().includes(q) || m.codigo?.toLowerCase().includes(q)))
      .slice(0, 8);
  }, [materiales, excluir, t]);
  return (
    <div className="relative">
      <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-white/50" />
      <input value={t} onChange={(e) => setT(e.target.value)} placeholder="Agregar material…" className={cn(inputCls, "pl-8")} />
      {res.length > 0 && (
        <div className="absolute z-20 mt-1 w-full rounded-lg border border-white/10 bg-zinc-900 shadow-xl overflow-hidden rv-fade-in">
          {res.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => {
                onElegir(m);
                setT("");
              }}
              className="w-full flex items-center gap-3 px-3 py-2 text-left hover:bg-white/[0.07]"
            >
              <Plus size={14} className="text-emerald-400" />
              <span className="text-sm text-white flex-1 truncate">{m.nombre}</span>
              <span className="text-[11px] text-white/60">
                {m.stock} {m.unidad}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// =====================================================================
// Entregar
// =====================================================================
type LineaEntrega = { materialId: string; cantidad: string };

function TabEntregar({ receptores, materiales, ahora }: { receptores: Persona[]; materiales: Material[]; ahora: number }) {
  const { entregas, cuotas, entregar } = usePersonalStore();
  const ordenes = useOrdenesStore((s) => s.ordenes);
  const [uid, setUid] = useState<string | null>(null);
  const [lineas, setLineas] = useState<LineaEntrega[]>([]);
  const [ordenNumero, setOrdenNumero] = useState("");
  const [nota, setNota] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null);

  const persona = receptores.find((p) => p.uid === uid) ?? null;
  const uso = useMemo(() => (persona ? usoDeCuota(cuotas[persona.uid], entregas, ahora) : []), [persona, cuotas, entregas, ahora]);
  const activas = useMemo(() => ordenes.filter((o) => o.estado !== "ENTREGADO" && o.estado !== "CANCELADA"), [ordenes]);

  const elegir = (p: Persona) => {
    setUid(p.uid);
    setMsg(null);
    // precarga los materiales de su cuota que aún tiene disponibles
    const u = usoDeCuota(cuotas[p.uid], entregas, ahora);
    setLineas(u.filter((x) => x.restante > 0).map((x) => ({ materialId: x.materialId, cantidad: "" })));
  };

  const enviar = async () => {
    if (!persona) return;
    setEnviando(true);
    setMsg(null);
    try {
      const orden = activas.find((o) => o.numero === ordenNumero);
      const items = lineas.map((l) => ({ materialId: l.materialId, cantidad: redondear(Number(l.cantidad)) })).filter((l) => l.cantidad > 0);
      await entregar({
        tecnico: { uid: persona.uid, nombre: persona.nombre },
        items,
        ordenNumero: orden?.numero ?? null,
        placa: orden?.placa ?? null,
        nota,
      });
      setMsg({ ok: true, texto: `Entregado a ${persona.nombre}: ${items.length} material(es). El almacén ya se actualizó.` });
      setLineas([]);
      setNota("");
      setOrdenNumero("");
    } catch (e) {
      setMsg({ ok: false, texto: (e as Error).message });
    } finally {
      setEnviando(false);
    }
  };

  if (!receptores.length) {
    return (
      <Empty
        icon={<Users size={20} />}
        title="No hay técnicos registrados"
        hint="Desde Superadmin crea cuentas con el rol Técnico (o Mecánica, Planchado, Pintura) para poder entregarles material."
      />
    );
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[300px_1fr]">
      {/* personas */}
      <div className="flex flex-col gap-2">
        <p className="text-[11px] uppercase tracking-wider text-white/55 px-1">¿A quién se entrega?</p>
        {receptores.map((p, i) => {
          const u = usoDeCuota(cuotas[p.uid], entregas, ahora);
          const max = u.length ? Math.max(...u.map((x) => x.pct)) : 0;
          const sel = p.uid === uid;
          return (
            <button
              key={p.uid}
              type="button"
              onClick={() => elegir(p)}
              className={cn(
                "flex items-center gap-3 rounded-xl border px-3 py-2.5 text-left transition-colors rv-fade-up",
                sel ? "border-emerald-500/50 bg-emerald-500/10" : "border-white/10 bg-white/[0.05] hover:bg-white/[0.06]",
              )}
              style={stagger(i, 40)}
            >
              <Avatar persona={p} />
              <div className="min-w-0 flex-1">
                <p className="text-sm text-white truncate">{p.nombre}</p>
                <p className="text-[11px] truncate" style={{ color: ROLE_INFO[rolDe(p)].hex }}>
                  {ROLE_INFO[rolDe(p)].label}
                </p>
              </div>
              {u.length > 0 ? (
                <ProgressRing value={Math.min(max, 100)} size={34} stroke={4} color={max > 100 ? "#f43f5e" : max > 80 ? "#f59e0b" : "#10b981"}>
                  <span className="text-[9px] text-white/80 tabular-nums">{Math.round(max)}%</span>
                </ProgressRing>
              ) : (
                <span className="text-[10px] text-white/50">Sin cuota</span>
              )}
            </button>
          );
        })}
      </div>

      {/* formulario */}
      <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-4 md:p-5">
        {!persona ? (
          <div className="h-full min-h-[260px] flex flex-col items-center justify-center text-center">
            <HandCoins className="text-white/35" size={36} />
            <p className="text-sm text-white/70 mt-3">Elige a la persona que recibe el material</p>
            <p className="text-xs text-white/55 mt-1">Verás su cuota disponible y lo que ya recibió en el periodo.</p>
          </div>
        ) : (
          <div key={persona.uid} className="flex flex-col gap-4 rv-fade-up">
            <div className="flex items-center gap-3">
              <Avatar persona={persona} size="size-11" />
              <div className="min-w-0">
                <p className="text-base font-semibold text-white truncate">{persona.nombre}</p>
                <p className="text-xs text-white/65">
                  {cuotas[persona.uid] ? `Cuota ${PERIODO_LABEL[cuotas[persona.uid].periodo]}` : "Sin cuota fijada por el dueño"}
                </p>
              </div>
            </div>

            <BuscadorMaterial
              materiales={materiales}
              excluir={new Set(lineas.map((l) => l.materialId))}
              onElegir={(m) => setLineas((prev) => [...prev, { materialId: m.id, cantidad: "1" }])}
            />

            {lineas.length === 0 ? (
              <p className="text-xs text-white/55 text-center py-6 border border-dashed border-white/10 rounded-xl">Agrega los materiales a entregar</p>
            ) : (
              <ul className="flex flex-col gap-2">
                {lineas.map((l, i) => {
                  const m = materiales.find((x) => x.id === l.materialId);
                  if (!m) return null;
                  const c = uso.find((u) => u.materialId === l.materialId);
                  const cant = Number(l.cantidad) || 0;
                  const quedaCuota = c ? redondear(c.restante - cant) : null;
                  const quedaStock = redondear(m.stock - cant);
                  return (
                    <li key={l.materialId} className="rounded-xl border border-white/10 bg-white/[0.05] px-3 py-2.5 rv-fade-up" style={stagger(i, 30)}>
                      <div className="flex items-center gap-3">
                        <div className="min-w-0 flex-1">
                          <p className="text-sm text-white truncate">{m.nombre}</p>
                          <p className={cn("text-[11px]", quedaStock < 0 ? "text-rose-300" : "text-white/60")}>
                            Almacén: {m.stock} → {quedaStock} {m.unidad}
                          </p>
                        </div>
                        <input
                          value={l.cantidad}
                          onChange={(e) =>
                            setLineas((prev) => prev.map((x) => (x.materialId === l.materialId ? { ...x, cantidad: e.target.value.replace(/[^\d.]/g, "") } : x)))
                          }
                          placeholder="0"
                          className={cn(inputCls, "h-8 w-20 text-right")}
                          inputMode="decimal"
                          aria-label={`Cantidad de ${m.nombre}`}
                        />
                        <span className="text-[11px] text-white/60 w-8">{m.unidad}</span>
                        <button
                          type="button"
                          onClick={() => setLineas((prev) => prev.filter((x) => x.materialId !== l.materialId))}
                          className="p-1.5 rounded text-white/50 hover:text-rose-300"
                          aria-label="Quitar"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                      {c && (
                        <div className="mt-2">
                          <Bar value={Math.min(((c.usado + cant) / c.cantidad) * 100, 100)} color={quedaCuota! < 0 ? "#f43f5e" : "#10b981"} />
                          <p className={cn("text-[10px] mt-1", quedaCuota! < 0 ? "text-rose-300" : "text-white/60")}>
                            Cuota {c.cantidad} {m.unidad} {PERIODO_LABEL[cuotas[persona.uid].periodo]} · ya recibió {c.usado}
                            {quedaCuota! < 0 ? ` · excede en ${Math.abs(quedaCuota!)} ${m.unidad}` : ` · le quedarán ${quedaCuota}`}
                          </p>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="flex flex-col gap-1.5">
                <span className="text-xs text-white/70">Para la orden (opcional)</span>
                <select value={ordenNumero} onChange={(e) => setOrdenNumero(e.target.value)} className={selectCls}>
                  <option value="">Uso general del taller</option>
                  {activas.map((o) => (
                    <option key={o.id} value={o.numero}>
                      {o.placa} · {o.numero}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1.5">
                <span className="text-xs text-white/70">Nota</span>
                <input value={nota} onChange={(e) => setNota(e.target.value)} className={inputCls} placeholder="Turno mañana, reposición…" />
              </label>
            </div>

            {msg && (
              <p
                className={cn(
                  "text-xs rounded-lg px-3 py-2 flex items-center gap-2 rv-fade-in",
                  msg.ok ? "bg-emerald-500/10 text-emerald-200 border border-emerald-500/30" : "bg-rose-500/10 text-rose-200 border border-rose-500/30",
                )}
                role="status"
              >
                {msg.ok ? <CheckCircle2 size={14} /> : <CircleAlert size={14} />} {msg.texto}
              </p>
            )}

            <div className="flex justify-end">
              <button
                type="button"
                className={btnPrimary}
                onClick={enviar}
                disabled={enviando || !lineas.some((l) => Number(l.cantidad) > 0)}
              >
                {enviando ? <Loader2 size={16} className="rv-spin" /> : <PackageCheck size={16} />}
                Entregar y descontar del almacén
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// =====================================================================
// Historial
// =====================================================================
type Rango = "HOY" | "7D" | "30D" | "TODO";

function TabHistorial({ receptores }: { receptores: Persona[] }) {
  const entregas = usePersonalStore((s) => s.entregas);
  const ahora = useAhora(60_000);
  const [tecnico, setTecnico] = useState("");
  const [rango, setRango] = useState<Rango>("30D");
  const [busca, setBusca] = useState("");

  const filtradas = useMemo(() => {
    const desde =
      rango === "HOY"
        ? new Date(new Date(ahora).setHours(0, 0, 0, 0)).getTime()
        : rango === "7D"
          ? ahora - 7 * 86400000
          : rango === "30D"
            ? ahora - 30 * 86400000
            : 0;
    const t = busca.trim().toLowerCase();
    return entregas.filter(
      (e) =>
        e.fecha.getTime() >= desde &&
        (!tecnico || e.tecnicoUid === tecnico) &&
        (!t ||
          e.materialNombre.toLowerCase().includes(t) ||
          e.porNombre.toLowerCase().includes(t) ||
          e.tecnicoNombre.toLowerCase().includes(t) ||
          (e.placa || "").toLowerCase().includes(t)),
    );
  }, [entregas, tecnico, rango, busca, ahora]);

  // resumen: cuánto recibió cada persona en el rango
  const porPersona = useMemo(() => {
    const m = new Map<string, { nombre: string; costo: number; n: number }>();
    filtradas.forEach((e) => {
      const x = m.get(e.tecnicoUid) || { nombre: e.tecnicoNombre, costo: 0, n: 0 };
      x.costo += e.cantidad * e.costoUnitario;
      x.n += 1;
      m.set(e.tecnicoUid, x);
    });
    return [...m.values()].sort((a, b) => b.costo - a.costo);
  }, [filtradas]);
  const maxCosto = Math.max(1, ...porPersona.map((p) => p.costo));

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col md:flex-row gap-2">
        <div className="relative md:w-72">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-white/50" />
          <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Material, persona o placa" className={cn(inputCls, "pl-8")} />
        </div>
        <select value={tecnico} onChange={(e) => setTecnico(e.target.value)} className={cn(selectCls, "md:w-56")}>
          <option value="">Todo el personal</option>
          {receptores.map((p) => (
            <option key={p.uid} value={p.uid}>
              {p.nombre}
            </option>
          ))}
        </select>
        <div className="flex gap-1 p-0.5 rounded-lg bg-white/[0.07] border border-white/10 w-fit">
          {(["HOY", "7D", "30D", "TODO"] as Rango[]).map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setRango(r)}
              className={cn("px-3 h-8 rounded-md text-xs transition-colors", rango === r ? "bg-white/10 text-white" : "text-white/65 hover:text-white")}
            >
              {r === "HOY" ? "Hoy" : r === "7D" ? "7 días" : r === "30D" ? "30 días" : "Todo"}
            </button>
          ))}
        </div>
      </div>

      {porPersona.length > 0 && (
        <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {porPersona.map((p, i) => (
            <div key={p.nombre} className="rv-fade-up" style={stagger(i, 40)}>
              <div className="flex justify-between text-xs mb-1">
                <span className="text-white/85 truncate">{p.nombre}</span>
                <span className="text-white/65 tabular-nums">
                  {p.n} entrega(s) · {formatoSoles(p.costo)}
                </span>
              </div>
              <Bar value={(p.costo / maxCosto) * 100} color="#60a5fa" />
            </div>
          ))}
        </div>
      )}

      {filtradas.length === 0 ? (
        <Empty icon={<History size={20} />} title="Sin entregas en este periodo" />
      ) : (
        <div className="rounded-2xl border border-white/10 overflow-hidden">
          <div className="overflow-x-auto rv-scroll">
            <table className="w-full text-sm min-w-[760px]">
              <thead>
                <tr className="text-left text-[11px] uppercase tracking-wider text-white/60 bg-white/[0.05]">
                  <th className="px-4 py-2.5 font-medium">Fecha</th>
                  <th className="px-4 py-2.5 font-medium">Entregó</th>
                  <th className="px-4 py-2.5 font-medium" />
                  <th className="px-4 py-2.5 font-medium">Recibió</th>
                  <th className="px-4 py-2.5 font-medium">Material</th>
                  <th className="px-4 py-2.5 font-medium text-right">Cantidad</th>
                  <th className="px-4 py-2.5 font-medium">Orden</th>
                </tr>
              </thead>
              <tbody>
                {filtradas.map((e, i) => (
                  <tr key={e.id} className="border-t border-white/[0.08] hover:bg-white/[0.04] rv-fade-in" style={stagger(i, 15, 300)}>
                    <td className="px-4 py-2.5 text-white/70 whitespace-nowrap">{fmt(e.fecha)}</td>
                    <td className="px-4 py-2.5 text-white/85">{e.porNombre}</td>
                    <td className="px-1 py-2.5 text-white/40">
                      <ArrowRight size={14} />
                    </td>
                    <td className="px-4 py-2.5 text-white">{e.tecnicoNombre}</td>
                    <td className="px-4 py-2.5 text-white/85">
                      {e.materialNombre}
                      {e.nota && <span className="block text-[11px] text-white/55">{e.nota}</span>}
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums text-white">
                      {e.cantidad} <span className="text-white/60">{e.unidad}</span>
                    </td>
                    <td className="px-4 py-2.5 text-white/70 whitespace-nowrap">
                      {e.placa ? (
                        <IrVisualizador numero={e.ordenNumero} placa={e.placa}>
                          {e.placa} · {e.ordenNumero}
                        </IrVisualizador>
                      ) : (
                        "General"
                      )}
                    </td>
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

// =====================================================================
// Cuotas
// =====================================================================
function TabCuotas({
  receptores,
  materiales,
  puedeEditar,
  ahora,
}: {
  receptores: Persona[];
  materiales: Material[];
  puedeEditar: boolean;
  ahora: number;
}) {
  if (!receptores.length) {
    return <Empty icon={<Target size={20} />} title="No hay personal que reciba material" />;
  }
  return (
    <div className="flex flex-col gap-3">
      {!puedeEditar && (
        <p className="text-xs text-amber-200 bg-amber-500/10 border border-amber-500/30 rounded-lg px-3 py-2">
          Solo el dueño puede fijar o cambiar las cuotas. Aquí puedes ver el consumo de cada persona.
        </p>
      )}
      <div className="grid gap-3 lg:grid-cols-2">
        {receptores.map((p, i) => (
          <CuotaCard key={p.uid} persona={p} materiales={materiales} puedeEditar={puedeEditar} ahora={ahora} index={i} />
        ))}
      </div>
    </div>
  );
}

function CuotaCard({
  persona,
  materiales,
  puedeEditar,
  ahora,
  index,
}: {
  persona: Persona;
  materiales: Material[];
  puedeEditar: boolean;
  ahora: number;
  index: number;
}) {
  const { cuotas, entregas, guardarCuota } = usePersonalStore();
  const cuota = cuotas[persona.uid];
  const [editando, setEditando] = useState(false);
  const [periodo, setPeriodo] = useState<PeriodoCuota>(cuota?.periodo ?? "SEMANA");
  const [items, setItems] = useState<CuotaItem[]>(cuota?.items ?? []);
  const [guardando, setGuardando] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const uso = usoDeCuota(cuota, entregas, ahora);

  const empezar = () => {
    setPeriodo(cuota?.periodo ?? "SEMANA");
    setItems(cuota?.items ?? []);
    setErr(null);
    setEditando(true);
  };

  const guardar = async () => {
    setGuardando(true);
    setErr(null);
    try {
      await guardarCuota({ uid: persona.uid, nombre: persona.nombre, periodo, items });
      setEditando(false);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setGuardando(false);
    }
  };

  return (
    <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-4 rv-fade-up" style={stagger(index, 50)}>
      <div className="flex items-center gap-3">
        <Avatar persona={persona} />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium text-white truncate">{persona.nombre}</p>
          <p className="text-[11px] text-white/65">
            {cuota ? `Cuota ${PERIODO_LABEL[cuota.periodo]}${cuota.actualizadoPorNombre ? ` · fijada por ${cuota.actualizadoPorNombre}` : ""}` : "Sin cuota"}
          </p>
        </div>
        {puedeEditar && !editando && (
          <button type="button" className={btnGhost} onClick={empezar}>
            {cuota ? "Editar" : "Fijar cuota"}
          </button>
        )}
      </div>

      {editando ? (
        <div className="mt-4 flex flex-col gap-3 rv-fade-in">
          <div className="flex gap-1 p-0.5 rounded-lg bg-white/[0.07] border border-white/10 w-fit">
            {(["DIA", "SEMANA", "MES"] as PeriodoCuota[]).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setPeriodo(p)}
                className={cn("px-3 h-7 rounded-md text-xs transition-colors", periodo === p ? "bg-white/10 text-white" : "text-white/65 hover:text-white")}
              >
                {PERIODO_LABEL[p]}
              </button>
            ))}
          </div>
          {items.map((it) => (
            <div key={it.materialId} className="flex items-center gap-2">
              <span className="text-sm text-white flex-1 truncate">{it.materialNombre}</span>
              <input
                value={String(it.cantidad)}
                onChange={(e) =>
                  setItems((prev) =>
                    prev.map((x) => (x.materialId === it.materialId ? { ...x, cantidad: Number(e.target.value.replace(/[^\d.]/g, "")) || 0 } : x)),
                  )
                }
                className={cn(inputCls, "h-8 w-20 text-right")}
                inputMode="decimal"
                aria-label={`Cuota de ${it.materialNombre}`}
              />
              <span className="text-[11px] text-white/60 w-8">{it.unidad}</span>
              <button
                type="button"
                onClick={() => setItems((prev) => prev.filter((x) => x.materialId !== it.materialId))}
                className="p-1.5 rounded text-white/50 hover:text-rose-300"
                aria-label="Quitar"
              >
                <Trash2 size={14} />
              </button>
            </div>
          ))}
          <BuscadorMaterial
            materiales={materiales}
            excluir={new Set(items.map((i) => i.materialId))}
            onElegir={(m) => setItems((prev) => [...prev, { materialId: m.id, materialNombre: m.nombre, unidad: m.unidad, cantidad: 1 }])}
          />
          {err && <p className="text-xs text-rose-300">{err}</p>}
          <div className="flex justify-end gap-2">
            <button type="button" className={btnGhost} onClick={() => setEditando(false)} disabled={guardando}>
              Cancelar
            </button>
            <button type="button" className={btnPrimary} onClick={guardar} disabled={guardando}>
              {guardando ? <Loader2 size={15} className="rv-spin" /> : <Save size={15} />} Guardar cuota
            </button>
          </div>
        </div>
      ) : uso.length ? (
        <ul className="mt-4 flex flex-col gap-3">
          {uso.map((u) => (
            <li key={u.materialId}>
              <div className="flex justify-between text-xs mb-1">
                <span className="text-white/85 truncate">{u.materialNombre}</span>
                <span className={cn("tabular-nums", u.restante < 0 ? "text-rose-300" : "text-white/65")}>
                  {u.usado} / {u.cantidad} {u.unidad}
                </span>
              </div>
              <Bar value={Math.min(u.pct, 100)} color={u.pct > 100 ? "#f43f5e" : u.pct > 80 ? "#f59e0b" : "#10b981"} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-xs text-white/55 mt-4">{puedeEditar ? "Fija cuánto material puede recibir esta persona por periodo." : "El dueño aún no fijó una cuota."}</p>
      )}
    </div>
  );
}
