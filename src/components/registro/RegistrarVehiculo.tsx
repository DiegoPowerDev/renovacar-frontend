"use client";

// Asistente "Registrar vehículo": vehículo y cliente → etapas → piezas → materiales → resumen.
import { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Boxes,
  Car,
  Check,
  CheckCircle2,
  CircleAlert,
  Gauge,
  Layers,
  Loader2,
  MonitorPlay,
  Plus,
  Search,
  Trash2,
  UserRound,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { AREAS, AREA_LABEL, PASOS, pasosDeOrden, type Area } from "@/lib/flujo";
import { PIEZAS, PIEZA_IDS, TRABAJOS_PIEZA, type PiezaId, type PiezaTrabajo } from "@/lib/piezas";
import { PASO_ICON } from "@/components/flujo/pasoMeta";
import DiagramaAuto, { colorPieza } from "@/components/registro/DiagramaAuto";
import { AreaChip, PlacaBadge, btnGhost, btnPrimary, inputCls, selectCls, stagger } from "@/components/kit";
import { useRegistroStore } from "@/stores/useRegistroStore";
import { useVehiculosStore } from "@/stores/useVehiculosStore";
import { useClientesStore } from "@/stores/useClientesStore";
import { useAlmacenStore, nivelStock, redondear, type Material } from "@/stores/useAlmacenStore";
import { usePersonalStore, ROLES_RECEPTORES, type Persona } from "@/stores/usePersonalStore";
import { useAuthStore } from "@/stores/useAuthStore";
import { useDashboardStore } from "@/stores/dashboardStore";
import type { OrdenTrabajo } from "@/stores/useOrdenesStore";

const PASOS_WIZARD = [
  { id: "vehiculo", label: "Vehículo", icon: Car },
  { id: "etapas", label: "Etapas", icon: Layers },
  { id: "piezas", label: "Piezas", icon: Gauge },
  { id: "materiales", label: "Materiales", icon: Boxes },
  { id: "resumen", label: "Confirmar", icon: Check },
] as const;

const COMBUSTIBLE = ["Reserva", "1/4", "1/2", "3/4", "Lleno"];

type Linea = { key: number; materialId: string; cantidad: string; tecnicoUid: string };

// =====================================================================
// Contenedor: solo monta el asistente cuando está abierto (estado limpio)
// =====================================================================
export default function RegistrarVehiculo() {
  const abierto = useRegistroStore((s) => s.abierto);
  if (!abierto) return null;
  return <Asistente />;
}

function Asistente() {
  const { placaInicial, leadOrigen, cerrar, registrar, enfocar } = useRegistroStore();
  const setSection = useDashboardStore((s) => s.setSection);
  const can = useAuthStore((s) => s.can);
  const vehiculos = useVehiculosStore((s) => s.vehiculos);
  const clientes = useClientesStore((s) => s.clientes);
  const materiales = useAlmacenStore((s) => s.materiales);
  const personal = usePersonalStore((s) => s.personal);
  const puedeAsignar = can("materiales.asignar");

  // ----- estado -----
  const [paso, setPaso] = useState(0);
  const [placa, setPlaca] = useState(placaInicial);
  const [marca, setMarca] = useState(leadOrigen?.marca ?? "");
  const [modelo, setModelo] = useState(leadOrigen?.modelo ?? "");
  const [anio, setAnio] = useState("");
  const [color, setColor] = useState("");
  // desde un lead: si el teléfono ya es de un cliente se usa ese; si no, cliente nuevo precargado
  const clienteDelLead = leadOrigen?.telefono
    ? clientes.find((c) => {
        const t = (leadOrigen.telefono ?? "").replace(/\D/g, "").slice(-9);
        return t.length >= 6 && [c.telefono, c.whatsapp].some((x) => (x ?? "").replace(/\D/g, "").slice(-9) === t);
      })
    : undefined;
  const [clienteModo, setClienteModo] = useState<"existente" | "nuevo">(leadOrigen && !clienteDelLead ? "nuevo" : "existente");
  const [clienteId, setClienteId] = useState(clienteDelLead?.id ?? "");
  const [buscaCliente, setBuscaCliente] = useState("");
  const [cNombre, setCNombre] = useState(leadOrigen?.nombre ?? "");
  const [cDni, setCDni] = useState("");
  const [cTel, setCTel] = useState(leadOrigen?.telefono ?? "");
  const [km, setKm] = useState("");
  const [combustible, setCombustible] = useState("");
  const [areas, setAreas] = useState<Area[]>([]);
  const [fechaPrometida, setFechaPrometida] = useState("");
  const [observaciones, setObservaciones] = useState(
    leadOrigen ? [leadOrigen.servicio, `Lead ${leadOrigen.numero}`].filter(Boolean).join(" · ") : "",
  );
  const [piezas, setPiezas] = useState<Partial<Record<PiezaId, Area[]>>>({});
  const [piezaHover, setPiezaHover] = useState<PiezaId | null>(null);
  const [lineas, setLineas] = useState<Linea[]>([]);
  const [buscaMat, setBuscaMat] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resultado, setResultado] = useState<{ orden: OrdenTrabajo; avisos: string[] } | null>(null);

  // personal que recibe material (solo quien puede asignar puede leer usuarios)
  useEffect(() => {
    if (puedeAsignar) usePersonalStore.getState().subscribeGestion();
  }, [puedeAsignar]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !enviando && cerrar();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [cerrar, enviando]);

  const placaNorm = placa.toUpperCase().trim();
  const existente = useMemo(() => vehiculos.find((v) => v.placa === placaNorm) || null, [vehiculos, placaNorm]);
  const receptores = useMemo(
    () => personal.filter((p) => p.activo && p.roles.some((r) => ROLES_RECEPTORES.includes(r))),
    [personal],
  );

  const piezasLista: PiezaTrabajo[] = useMemo(
    () =>
      PIEZA_IDS.filter((id) => piezas[id]?.length).map((id) => ({
        id,
        nombre: PIEZAS[id].nombre,
        trabajos: piezas[id]!,
      })),
    [piezas],
  );

  // ----- validación por paso -----
  const errorPaso = (p: number): string | null => {
    if (p === 0) {
      if (!placaNorm || placaNorm.length < 5) return "Ingresa una placa válida";
      if (!existente) {
        if (!marca.trim() || !modelo.trim()) return "Marca y modelo son obligatorios";
        if (clienteModo === "existente" && !clienteId) return "Elige el cliente o registra uno nuevo";
        if (clienteModo === "nuevo" && !cNombre.trim()) return "Ingresa el nombre del cliente";
      }
    }
    if (p === 1 && !areas.length) return "Elige al menos una etapa";
    if (p === 3) {
      const mal = lineas.find((l) => l.materialId && !(Number(l.cantidad) > 0));
      if (mal) return "Revisa las cantidades de los materiales";
    }
    return null;
  };
  const errorActual = errorPaso(paso);

  const siguiente = () => {
    if (errorActual) {
      setError(errorActual);
      return;
    }
    setError(null);
    setPaso((p) => Math.min(p + 1, PASOS_WIZARD.length - 1));
  };
  const irA = (p: number) => {
    // solo hacia atrás o a pasos ya válidos
    for (let i = 0; i < p; i++) if (errorPaso(i)) return;
    setError(null);
    setPaso(p);
  };

  // ----- acciones -----
  const toggleArea = (a: Area) =>
    setAreas((prev) => (prev.includes(a) ? prev.filter((x) => x !== a) : AREAS.filter((x) => x === a || prev.includes(x))));

  /** trabajo por defecto de una pieza según las etapas elegidas */
  const trabajoPorDefecto = (): Area[] => {
    const carroceria = areas.filter((a) => TRABAJOS_PIEZA.includes(a));
    return carroceria.length ? carroceria : TRABAJOS_PIEZA;
  };

  const togglePieza = (id: PiezaId) =>
    setPiezas((prev) => {
      const next = { ...prev };
      if (next[id]?.length) delete next[id];
      else next[id] = trabajoPorDefecto();
      return next;
    });

  const toggleTrabajo = (id: PiezaId, a: Area) =>
    setPiezas((prev) => {
      const actual = prev[id] || [];
      const nuevo = actual.includes(a) ? actual.filter((x) => x !== a) : TRABAJOS_PIEZA.filter((x) => x === a || actual.includes(x));
      const next = { ...prev };
      if (nuevo.length) next[id] = nuevo;
      else delete next[id];
      return next;
    });

  // etapas que piden las piezas y no están marcadas
  const areasFaltantes = useMemo(() => {
    const req = new Set<Area>();
    piezasLista.forEach((p) => p.trabajos.forEach((t) => req.add(t)));
    return AREAS.filter((a) => req.has(a) && !areas.includes(a));
  }, [piezasLista, areas]);

  const agregarMaterial = (m: Material) => {
    setLineas((prev) => {
      if (prev.some((l) => l.materialId === m.id)) return prev;
      return [...prev, { key: Date.now() + prev.length, materialId: m.id, cantidad: "1", tecnicoUid: "" }];
    });
    setBuscaMat("");
  };
  const editarLinea = (key: number, patch: Partial<Linea>) =>
    setLineas((prev) => prev.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  const quitarLinea = (key: number) => setLineas((prev) => prev.filter((l) => l.key !== key));

  const confirmar = async () => {
    for (let i = 0; i < PASOS_WIZARD.length - 1; i++) {
      const e = errorPaso(i);
      if (e) {
        setPaso(i);
        setError(e);
        return;
      }
    }
    setEnviando(true);
    setError(null);
    try {
      const areasFinales = AREAS.filter((a) => areas.includes(a) || areasFaltantes.includes(a));
      const r = await registrar({
        placa: placaNorm,
        vehiculoNuevo: existente
          ? null
          : {
              marca,
              modelo,
              anio: anio ? Number(anio) : undefined,
              color: color || undefined,
              clienteId: clienteModo === "existente" ? clienteId : undefined,
              cliente: clienteModo === "nuevo" ? { nombre: cNombre, dniRuc: cDni || undefined, telefono: cTel || undefined } : undefined,
            },
        areas: areasFinales,
        piezas: piezasLista,
        materiales: lineas.map((l) => {
          const t = receptores.find((p) => p.uid === l.tecnicoUid);
          return {
            materialId: l.materialId,
            cantidad: redondear(Number(l.cantidad)),
            tecnico: t ? { uid: t.uid, nombre: t.nombre } : null,
          };
        }),
        kilometraje: km ? Number(km) : undefined,
        nivelCombustible: combustible || undefined,
        fechaPrometida: fechaPrometida || undefined,
        observaciones: observaciones || undefined,
        leadId: leadOrigen?.id ?? null,
      });
      setResultado(r);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setEnviando(false);
    }
  };

  const verEnVisualizador = () => {
    if (!resultado) return;
    enfocar(resultado.orden.numero);
    setSection("Visualizador");
    cerrar();
  };

  // ----- render -----
  return (
    <div className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center sm:p-4">
      <button
        type="button"
        aria-label="Cerrar"
        className="absolute inset-0 bg-black/75 rv-fade-in"
        onClick={() => !enviando && cerrar()}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Registrar vehículo"
        className="relative z-10 w-full sm:max-w-4xl h-[94dvh] sm:h-[min(92dvh,780px)] flex flex-col rounded-t-2xl sm:rounded-2xl border border-white/10 bg-zinc-950 shadow-2xl rv-pop overflow-hidden"
      >
        {/* ===== Cabecera ===== */}
        <div className="relative shrink-0 px-5 pt-4 pb-3 border-b border-white/[0.09]">
          <div
            aria-hidden
            className="absolute inset-0 opacity-70 pointer-events-none"
            style={{ background: "radial-gradient(500px 120px at 0% 0%, rgb(16 185 129 / 0.12), transparent 70%)" }}
          />
          <div className="relative flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="size-10 rounded-xl bg-emerald-500/15 text-emerald-300 flex items-center justify-center shrink-0">
                <Car size={20} />
              </div>
              <div className="min-w-0">
                <h2 className="text-base font-semibold text-white">Registrar vehículo</h2>
                <p className="text-xs text-white/65 truncate">
                  {resultado
                    ? "Ingreso registrado"
                    : leadOrigen
                      ? `Desde el lead ${leadOrigen.numero} · ${leadOrigen.nombre}`
                      : "Etapas, piezas a trabajar y material asignado"}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={cerrar}
              disabled={enviando}
              className="p-2 rounded-lg text-white/65 hover:text-white hover:bg-white/10 transition-colors"
              aria-label="Cerrar"
            >
              <X size={18} />
            </button>
          </div>

          {!resultado && (
            <ol className="relative mt-4 grid grid-cols-5 gap-1">
              {/* línea de progreso */}
              <div aria-hidden className="absolute left-[10%] right-[10%] top-4 h-0.5 bg-white/10 rounded-full" />
              <div
                aria-hidden
                className="absolute left-[10%] top-4 h-0.5 bg-brand-400 rounded-full origin-left transition-transform duration-500 ease-out"
                style={{ width: "80%", transform: `scaleX(${paso / (PASOS_WIZARD.length - 1)})` }}
              />
              {PASOS_WIZARD.map((p, i) => {
                const hecho = i < paso;
                const actual = i === paso;
                const Icon = p.icon;
                return (
                  <li key={p.id} className="relative flex flex-col items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => irA(i)}
                      className={cn(
                        "relative size-8 rounded-full flex items-center justify-center border transition-all duration-300",
                        hecho && "bg-brand-600 border-brand-400 text-white",
                        actual && "bg-zinc-950 border-emerald-400 text-emerald-300 scale-110",
                        !hecho && !actual && "bg-zinc-900 border-white/15 text-white/60 hover:text-white/80",
                      )}
                      aria-current={actual ? "step" : undefined}
                    >
                      {actual && <span className="absolute inset-0 rounded-full border border-emerald-400 rv-ping" />}
                      {hecho ? <Check size={14} strokeWidth={3} /> : <Icon size={14} />}
                    </button>
                    <span className={cn("text-[11px] transition-colors", actual ? "text-white" : "text-white/60")}>{p.label}</span>
                  </li>
                );
              })}
            </ol>
          )}
        </div>

        {/* ===== Cuerpo ===== */}
        <div className="flex-1 overflow-y-auto rv-scroll">
          <div key={resultado ? "ok" : paso} className="p-5 rv-fade-up">
            {resultado ? (
              <Exito resultado={resultado} />
            ) : paso === 0 ? (
              <PasoVehiculo
                placa={placa}
                setPlaca={setPlaca}
                existente={existente}
                marca={marca}
                setMarca={setMarca}
                modelo={modelo}
                setModelo={setModelo}
                anio={anio}
                setAnio={setAnio}
                color={color}
                setColor={setColor}
                clienteModo={clienteModo}
                setClienteModo={setClienteModo}
                clienteId={clienteId}
                setClienteId={setClienteId}
                buscaCliente={buscaCliente}
                setBuscaCliente={setBuscaCliente}
                clientes={clientes}
                cNombre={cNombre}
                setCNombre={setCNombre}
                cDni={cDni}
                setCDni={setCDni}
                cTel={cTel}
                setCTel={setCTel}
                km={km}
                setKm={setKm}
                combustible={combustible}
                setCombustible={setCombustible}
              />
            ) : paso === 1 ? (
              <PasoEtapas
                areas={areas}
                toggleArea={toggleArea}
                fechaPrometida={fechaPrometida}
                setFechaPrometida={setFechaPrometida}
                observaciones={observaciones}
                setObservaciones={setObservaciones}
              />
            ) : paso === 2 ? (
              <PasoPiezas
                piezas={piezas}
                piezasLista={piezasLista}
                togglePieza={togglePieza}
                toggleTrabajo={toggleTrabajo}
                piezaHover={piezaHover}
                setPiezaHover={setPiezaHover}
                areasFaltantes={areasFaltantes}
                agregarAreas={() => setAreas((prev) => AREAS.filter((a) => prev.includes(a) || areasFaltantes.includes(a)))}
              />
            ) : paso === 3 ? (
              <PasoMateriales
                materiales={materiales}
                lineas={lineas}
                buscaMat={buscaMat}
                setBuscaMat={setBuscaMat}
                agregar={agregarMaterial}
                editar={editarLinea}
                quitar={quitarLinea}
                areas={areas}
                receptores={receptores}
                puedeAsignar={puedeAsignar}
              />
            ) : (
              <PasoResumen
                placa={placaNorm}
                vehiculo={
                  existente
                    ? `${existente.marca} ${existente.modelo}`
                    : `${marca} ${modelo}${anio ? ` ${anio}` : ""}`
                }
                cliente={
                  existente
                    ? existente.clienteNombre || "—"
                    : clienteModo === "nuevo"
                      ? `${cNombre} (nuevo)`
                      : clientes.find((c) => c.id === clienteId)?.nombre || "—"
                }
                nuevo={!existente}
                areas={AREAS.filter((a) => areas.includes(a) || areasFaltantes.includes(a))}
                piezas={piezasLista}
                lineas={lineas}
                materiales={materiales}
                receptores={receptores}
                km={km}
                combustible={combustible}
                fechaPrometida={fechaPrometida}
                observaciones={observaciones}
                irA={irA}
              />
            )}
          </div>
        </div>

        {/* ===== Pie ===== */}
        <div className="shrink-0 px-5 py-3 border-t border-white/[0.09] flex items-center gap-3">
          {error && (
            <p className="flex-1 min-w-0 flex items-center gap-2 text-xs text-rose-300 rv-fade-in" role="alert">
              <CircleAlert size={14} className="shrink-0" />
              <span className="truncate">{error}</span>
            </p>
          )}
          {!error && <div className="flex-1" />}
          {resultado ? (
            <>
              <button type="button" className={btnGhost} onClick={cerrar}>
                Cerrar
              </button>
              <button type="button" className={btnPrimary} onClick={verEnVisualizador}>
                <MonitorPlay size={16} /> Ver en el visualizador
              </button>
            </>
          ) : (
            <>
              {paso > 0 && (
                <button type="button" className={btnGhost} onClick={() => (setError(null), setPaso((p) => p - 1))} disabled={enviando}>
                  <ArrowLeft size={16} /> Atrás
                </button>
              )}
              {paso < PASOS_WIZARD.length - 1 ? (
                <button type="button" className={btnPrimary} onClick={siguiente}>
                  Siguiente <ArrowRight size={16} />
                </button>
              ) : (
                <button type="button" className={btnPrimary} onClick={confirmar} disabled={enviando}>
                  {enviando ? <Loader2 size={16} className="rv-spin" /> : <CheckCircle2 size={16} />}
                  {enviando ? "Registrando…" : "Registrar ingreso"}
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

// =====================================================================
// Paso 1: Vehículo y cliente
// =====================================================================
type Setter<T> = (v: T) => void;

function Campo({ label, children, className }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <label className={cn("flex flex-col gap-1.5", className)}>
      <span className="text-xs text-white/70">{label}</span>
      {children}
    </label>
  );
}

function PasoVehiculo(p: {
  placa: string;
  setPlaca: Setter<string>;
  existente: ReturnType<typeof useVehiculosStore.getState>["vehiculos"][number] | null;
  marca: string;
  setMarca: Setter<string>;
  modelo: string;
  setModelo: Setter<string>;
  anio: string;
  setAnio: Setter<string>;
  color: string;
  setColor: Setter<string>;
  clienteModo: "existente" | "nuevo";
  setClienteModo: Setter<"existente" | "nuevo">;
  clienteId: string;
  setClienteId: Setter<string>;
  buscaCliente: string;
  setBuscaCliente: Setter<string>;
  clientes: ReturnType<typeof useClientesStore.getState>["clientes"];
  cNombre: string;
  setCNombre: Setter<string>;
  cDni: string;
  setCDni: Setter<string>;
  cTel: string;
  setCTel: Setter<string>;
  km: string;
  setKm: Setter<string>;
  combustible: string;
  setCombustible: Setter<string>;
}) {
  const filtrados = useMemo(() => {
    const t = p.buscaCliente.trim().toLowerCase();
    const base = t
      ? p.clientes.filter(
          (c) => c.nombre.toLowerCase().includes(t) || c.dniRuc?.includes(t) || c.telefono?.includes(t),
        )
      : p.clientes;
    return base.slice(0, 6);
  }, [p.clientes, p.buscaCliente]);

  const placaValida = p.placa.trim().length >= 5;

  return (
    <div className="grid gap-6 md:grid-cols-[1fr_1fr]">
      <div className="flex flex-col gap-4">
        <Campo label="Placa">
          <div className="relative">
            <input
              autoFocus
              value={p.placa}
              onChange={(e) => p.setPlaca(e.target.value.toUpperCase())}
              placeholder="ABC-123"
              maxLength={10}
              className={cn(inputCls, "h-12 text-lg font-mono tracking-[0.2em] uppercase pr-28")}
            />
            {placaValida && (
              <span
                key={p.existente ? "si" : "no"}
                className={cn(
                  "absolute right-2 top-1/2 -translate-y-1/2 text-[10px] font-medium px-2 py-1 rounded-md rv-pop",
                  p.existente ? "bg-sky-500/15 text-sky-300" : "bg-emerald-500/15 text-emerald-300",
                )}
              >
                {p.existente ? "Ya registrado" : "Vehículo nuevo"}
              </span>
            )}
          </div>
        </Campo>

        {p.existente ? (
          <div className="rounded-xl border border-sky-500/25 bg-sky-500/[0.06] p-4 rv-fade-up">
            <div className="flex items-center gap-3">
              <PlacaBadge placa={p.existente.placa} />
              <div className="min-w-0">
                <p className="text-sm text-white font-medium truncate">
                  {p.existente.marca} {p.existente.modelo} {p.existente.anio ?? ""}
                </p>
                <p className="text-xs text-white/65 truncate flex items-center gap-1">
                  <UserRound size={12} /> {p.existente.clienteNombre || "Sin cliente"}
                </p>
              </div>
            </div>
            <p className="text-[11px] text-white/65 mt-3">Se abrirá una nueva orden para este vehículo.</p>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3">
            <Campo label="Marca">
              <input value={p.marca} onChange={(e) => p.setMarca(e.target.value)} className={inputCls} placeholder="Toyota" />
            </Campo>
            <Campo label="Modelo">
              <input value={p.modelo} onChange={(e) => p.setModelo(e.target.value)} className={inputCls} placeholder="Yaris" />
            </Campo>
            <Campo label="Año">
              <input
                value={p.anio}
                onChange={(e) => p.setAnio(e.target.value.replace(/\D/g, "").slice(0, 4))}
                className={inputCls}
                placeholder="2020"
                inputMode="numeric"
              />
            </Campo>
            <Campo label="Color">
              <input value={p.color} onChange={(e) => p.setColor(e.target.value)} className={inputCls} placeholder="Plata" />
            </Campo>
          </div>
        )}

        <div className="grid grid-cols-2 gap-3">
          <Campo label="Kilometraje">
            <input
              value={p.km}
              onChange={(e) => p.setKm(e.target.value.replace(/\D/g, ""))}
              className={inputCls}
              placeholder="85000"
              inputMode="numeric"
            />
          </Campo>
          <div className="flex flex-col gap-1.5">
            <span className="text-xs text-white/70" id="rv-combustible">Combustible</span>
            <div className="flex gap-1" role="group" aria-labelledby="rv-combustible">
              {COMBUSTIBLE.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => p.setCombustible(p.combustible === c ? "" : c)}
                  aria-pressed={p.combustible === c}
                  className={cn(
                    "flex-1 h-9 rounded-md text-[10px] border transition-colors",
                    p.combustible === c
                      ? "bg-emerald-500/20 border-emerald-500/50 text-emerald-200"
                      : "bg-white/[0.07] border-white/10 text-white/65 hover:text-white",
                  )}
                >
                  {c}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Cliente */}
      <div className={cn("flex flex-col gap-3", p.existente && "opacity-40 pointer-events-none")}>
        <div className="flex items-center justify-between">
          <p className="text-sm text-white font-medium">Cliente</p>
          <div className="flex p-0.5 rounded-lg bg-white/[0.07] border border-white/10 text-xs">
            {(["existente", "nuevo"] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => p.setClienteModo(m)}
                className={cn(
                  "px-3 h-7 rounded-md transition-colors",
                  p.clienteModo === m ? "bg-white/10 text-white" : "text-white/65 hover:text-white",
                )}
              >
                {m === "existente" ? "Existente" : "Nuevo"}
              </button>
            ))}
          </div>
        </div>

        {p.clienteModo === "existente" ? (
          <>
            <div className="relative">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-white/50" />
              <input
                value={p.buscaCliente}
                onChange={(e) => p.setBuscaCliente(e.target.value)}
                placeholder="Buscar por nombre, DNI/RUC o teléfono"
                className={cn(inputCls, "pl-8")}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              {filtrados.map((c, i) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => p.setClienteId(c.id)}
                  className={cn(
                    "flex items-center gap-3 rounded-lg border px-3 py-2 text-left transition-colors rv-fade-up",
                    p.clienteId === c.id
                      ? "border-emerald-500/50 bg-emerald-500/10"
                      : "border-white/10 bg-white/[0.05] hover:bg-white/[0.06]",
                  )}
                  style={stagger(i, 30)}
                >
                  <div className="size-8 rounded-full bg-white/10 flex items-center justify-center text-xs text-white/80 shrink-0">
                    {c.nombre.slice(0, 1).toUpperCase()}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm text-white truncate">{c.nombre}</p>
                    <p className="text-[11px] text-white/60 truncate">{[c.dniRuc, c.telefono].filter(Boolean).join(" · ") || "Sin datos"}</p>
                  </div>
                  {p.clienteId === c.id && <CheckCircle2 size={16} className="text-emerald-400 rv-pop" />}
                </button>
              ))}
              {!filtrados.length && (
                <button type="button" onClick={() => p.setClienteModo("nuevo")} className="text-xs text-brand-300 hover:underline py-3">
                  No hay coincidencias · Registrar cliente nuevo
                </button>
              )}
            </div>
          </>
        ) : (
          <div className="grid gap-3 rv-fade-up">
            <Campo label="Nombre completo / razón social">
              <input value={p.cNombre} onChange={(e) => p.setCNombre(e.target.value)} className={inputCls} placeholder="Juan Pérez" />
            </Campo>
            <div className="grid grid-cols-2 gap-3">
              <Campo label="DNI / RUC">
                <input value={p.cDni} onChange={(e) => p.setCDni(e.target.value.replace(/\D/g, "").slice(0, 11))} className={inputCls} inputMode="numeric" />
              </Campo>
              <Campo label="Teléfono">
                <input value={p.cTel} onChange={(e) => p.setCTel(e.target.value)} className={inputCls} inputMode="tel" />
              </Campo>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// =====================================================================
// Paso 2: Etapas
// =====================================================================
const AREA_DESC: Record<Area, string> = {
  MECANICA: "Motor, frenos, suspensión, diagnóstico",
  DESARMADO: "Retiro de piezas, molduras y accesorios",
  PLANCHADO: "Abolladuras, enderezado y resanes",
  PREPARADO: "Masillado, lijado y fondeado",
  PINTURA: "Aplicación de color y barniz",
  ARMADO: "Montaje de piezas, luces y sensores",
  PULIDO: "Pulido, limpieza y acabado",
};

function PasoEtapas(p: {
  areas: Area[];
  toggleArea: (a: Area) => void;
  fechaPrometida: string;
  setFechaPrometida: Setter<string>;
  observaciones: string;
  setObservaciones: Setter<string>;
}) {
  const recorrido = pasosDeOrden({ areas: p.areas });
  return (
    <div className="flex flex-col gap-6">
      <div>
        <p className="text-sm text-white font-medium">¿Por qué etapas del taller pasará?</p>
        <p className="text-xs text-white/65 mt-0.5">Elige las que necesite este trabajo. Se trabajan en este orden, una después de otra.</p>
      </div>
      <div className="grid gap-3 grid-cols-2 sm:grid-cols-3">
        {AREAS.map((a, i) => {
          const on = p.areas.includes(a);
          const cfg = PASOS[a];
          const Icon = PASO_ICON[a];
          return (
            <button
              key={a}
              type="button"
              onClick={() => p.toggleArea(a)}
              aria-pressed={on}
              className="relative text-left rounded-2xl border p-4 transition-all duration-300 rv-fade-up rv-lift overflow-hidden"
              style={{
                ...stagger(i, 70),
                borderColor: on ? `${cfg.hex}99` : "rgb(255 255 255 / 0.1)",
                backgroundColor: on ? `${cfg.hex}14` : "rgb(255 255 255 / 0.03)",
              }}
            >
              <div
                aria-hidden
                className="absolute inset-0 transition-opacity duration-300"
                style={{ opacity: on ? 1 : 0, background: `radial-gradient(200px 100px at 100% 0%, ${cfg.hex}2e, transparent 70%)` }}
              />
              <div className="relative flex items-start justify-between">
                <div
                  className="size-11 rounded-xl flex items-center justify-center transition-transform duration-300"
                  style={{ backgroundColor: `${cfg.hex}26`, color: cfg.hex, transform: on ? "scale(1.08)" : "scale(1)" }}
                >
                  <Icon size={22} />
                </div>
                <span
                  className="size-5 rounded-full border flex items-center justify-center transition-colors"
                  style={{ borderColor: on ? cfg.hex : "rgb(255 255 255 / 0.2)", backgroundColor: on ? cfg.hex : "transparent" }}
                >
                  {on && <Check size={12} strokeWidth={3} className="text-black rv-pop" />}
                </span>
              </div>
              <p className="relative text-sm font-semibold text-white mt-3">{AREA_LABEL[a]}</p>
              <p className="relative text-[11px] text-white/65 mt-0.5">{AREA_DESC[a]}</p>
            </button>
          );
        })}
      </div>

      {/* recorrido resultante */}
      <div className="rounded-xl border border-white/10 bg-white/[0.04] p-4">
        <p className="text-[11px] uppercase tracking-wider text-white/55 mb-3">Recorrido del vehículo</p>
        <div className="flex items-center gap-1 overflow-x-auto rv-scroll pb-1">
          {recorrido.map((id, i) => {
            const cfg = PASOS[id];
            const Icon = PASO_ICON[id];
            return (
              <div key={id} className="flex items-center gap-1 shrink-0 rv-pop" style={stagger(i, 50)}>
                <div className="flex flex-col items-center gap-1 w-16">
                  <div className="size-8 rounded-full flex items-center justify-center border" style={{ borderColor: `${cfg.hex}66`, color: cfg.hex, backgroundColor: `${cfg.hex}14` }}>
                    <Icon size={14} />
                  </div>
                  <span className="text-[10px] text-white/75 text-center leading-tight">{cfg.label}</span>
                </div>
                {i < recorrido.length - 1 && <div className="w-4 h-px bg-white/20 mb-4" />}
              </div>
            );
          })}
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-[200px_1fr]">
        <Campo label="Fecha prometida de entrega">
          <input type="date" value={p.fechaPrometida} onChange={(e) => p.setFechaPrometida(e.target.value)} className={cn(inputCls, "[color-scheme:dark]")} />
        </Campo>
        <Campo label="Observaciones de ingreso">
          <input
            value={p.observaciones}
            onChange={(e) => p.setObservaciones(e.target.value)}
            className={inputCls}
            placeholder="Rayón en puerta, cliente solicita presupuesto…"
          />
        </Campo>
      </div>
    </div>
  );
}

// =====================================================================
// Paso 3: Piezas
// =====================================================================
function PasoPiezas(p: {
  piezas: Partial<Record<PiezaId, Area[]>>;
  piezasLista: PiezaTrabajo[];
  togglePieza: (id: PiezaId) => void;
  toggleTrabajo: (id: PiezaId, a: Area) => void;
  piezaHover: PiezaId | null;
  setPiezaHover: Setter<PiezaId | null>;
  areasFaltantes: Area[];
  agregarAreas: () => void;
}) {
  return (
    <div className="grid gap-6 md:grid-cols-[260px_1fr]">
      <div className="flex flex-col items-center">
        <p className="text-[11px] uppercase tracking-wider text-white/55 mb-2">Frente</p>
        <DiagramaAuto
          seleccion={p.piezas}
          onToggle={p.togglePieza}
          activa={p.piezaHover}
          className="max-w-[190px] md:max-w-[240px]"
        />
        <p className="text-[11px] uppercase tracking-wider text-white/55 mt-2">Posterior</p>
        <div className="flex gap-3 mt-3">
          {TRABAJOS_PIEZA.map((a) => (
            <span key={a} className="flex items-center gap-1.5 text-[10px] text-white/65">
              <span className="size-2 rounded-full" style={{ backgroundColor: PASOS[a].hex }} /> {AREA_LABEL[a]}
            </span>
          ))}
        </div>
      </div>

      <div className="flex flex-col gap-3 min-w-0">
        <div>
          <p className="text-sm text-white font-medium">Piezas a trabajar</p>
          <p className="text-xs text-white/65 mt-0.5">Toca las piezas en el diagrama. Luego indica qué trabajo lleva cada una.</p>
        </div>

        {p.areasFaltantes.length > 0 && (
          <div className="flex items-center gap-3 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 rv-fade-in">
            <CircleAlert size={16} className="text-amber-300 shrink-0" />
            <p className="text-xs text-amber-100 flex-1">
              Hay piezas con {p.areasFaltantes.map((a) => AREA_LABEL[a].toLowerCase()).join(" y ")}, pero esa etapa no está marcada.
              Se agregará al registrar.
            </p>
            <button type="button" onClick={p.agregarAreas} className="text-xs text-amber-200 underline shrink-0">
              Agregar ahora
            </button>
          </div>
        )}

        {p.piezasLista.length === 0 ? (
          <div className="rounded-xl border border-dashed border-white/15 py-10 text-center">
            <p className="text-sm text-white/65">Ninguna pieza seleccionada</p>
            <p className="text-xs text-white/55 mt-1">Este paso es opcional.</p>
          </div>
        ) : (
          <ul className="flex flex-col gap-2">
            {p.piezasLista.map((pz, i) => (
              <li
                key={pz.id}
                onMouseEnter={() => p.setPiezaHover(pz.id)}
                onMouseLeave={() => p.setPiezaHover(null)}
                className="flex items-center gap-3 rounded-lg border border-white/10 bg-white/[0.05] px-3 py-2 rv-fade-up"
                style={stagger(i, 30)}
              >
                <span className="size-2.5 rounded-full shrink-0" style={{ backgroundColor: colorPieza(pz.trabajos) ?? "#fff" }} />
                <span className="text-sm text-white flex-1 min-w-0 truncate">{pz.nombre}</span>
                <div className="flex gap-1">
                  {TRABAJOS_PIEZA.map((a) => {
                    const on = pz.trabajos.includes(a);
                    return (
                      <button
                        key={a}
                        type="button"
                        onClick={() => p.toggleTrabajo(pz.id, a)}
                        className="text-[10px] px-2 h-6 rounded-md border transition-colors"
                        style={{
                          color: on ? PASOS[a].hex : "rgb(255 255 255 / 0.35)",
                          borderColor: on ? `${PASOS[a].hex}66` : "rgb(255 255 255 / 0.1)",
                          backgroundColor: on ? `${PASOS[a].hex}1a` : "transparent",
                        }}
                      >
                        {AREA_LABEL[a]}
                      </button>
                    );
                  })}
                </div>
                <button
                  type="button"
                  onClick={() => p.togglePieza(pz.id)}
                  className="p-1 rounded text-white/50 hover:text-rose-300"
                  aria-label={`Quitar ${pz.nombre}`}
                >
                  <X size={14} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

// =====================================================================
// Paso 4: Materiales
// =====================================================================
function PasoMateriales(p: {
  materiales: Material[];
  lineas: Linea[];
  buscaMat: string;
  setBuscaMat: Setter<string>;
  agregar: (m: Material) => void;
  editar: (key: number, patch: Partial<Linea>) => void;
  quitar: (key: number) => void;
  areas: Area[];
  receptores: Persona[];
  puedeAsignar: boolean;
}) {
  const activos = useMemo(() => p.materiales.filter((m) => m.activo), [p.materiales]);
  const yaAgregados = useMemo(() => new Set(p.lineas.map((l) => l.materialId)), [p.lineas]);

  const resultados = useMemo(() => {
    const t = p.buscaMat.trim().toLowerCase();
    if (!t) return [];
    return activos
      .filter((m) => !yaAgregados.has(m.id) && (m.nombre.toLowerCase().includes(t) || m.codigo?.toLowerCase().includes(t) || m.categoria.toLowerCase().includes(t)))
      .slice(0, 8);
  }, [activos, p.buscaMat, yaAgregados]);

  // sugeridos: categorías que coinciden con las etapas elegidas
  const sugeridos = useMemo(() => {
    const claves = p.areas.flatMap((a) =>
      a === "PINTURA" ? ["pintura", "solvente", "abrasivo", "protección"] : a === "PLANCHADO" ? ["masilla", "abrasivo", "resane"] : ["lubricante", "repuesto"],
    );
    return activos
      .filter((m) => !yaAgregados.has(m.id) && claves.some((k) => m.categoria.toLowerCase().includes(k)))
      .slice(0, 8);
  }, [activos, p.areas, yaAgregados]);

  const costo = p.lineas.reduce((acc, l) => {
    const m = p.materiales.find((x) => x.id === l.materialId);
    return acc + (m ? m.costoUnitario * (Number(l.cantidad) || 0) : 0);
  }, 0);

  return (
    <div className="flex flex-col gap-4">
      <div>
        <p className="text-sm text-white font-medium">Material asignado al vehículo</p>
        <p className="text-xs text-white/65 mt-0.5">
          Se descuenta del almacén al registrar. {p.puedeAsignar ? "Opcional: indica qué técnico lo recibe." : ""}
        </p>
      </div>

      <div className="relative">
        <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-white/50" />
        <input
          value={p.buscaMat}
          onChange={(e) => p.setBuscaMat(e.target.value)}
          placeholder="Buscar material por nombre, código o categoría"
          className={cn(inputCls, "pl-8")}
        />
        {resultados.length > 0 && (
          <div className="absolute z-10 mt-1 w-full rounded-lg border border-white/10 bg-zinc-900 shadow-xl overflow-hidden rv-fade-in">
            {resultados.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => p.agregar(m)}
                className="w-full flex items-center gap-3 px-3 py-2 text-left hover:bg-white/[0.07]"
              >
                <Plus size={14} className="text-emerald-400" />
                <span className="text-sm text-white flex-1 truncate">{m.nombre}</span>
                <StockTag m={m} />
              </button>
            ))}
          </div>
        )}
      </div>

      {sugeridos.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] text-white/55 mr-1">Sugeridos:</span>
          {sugeridos.map((m, i) => (
            <button
              key={m.id}
              type="button"
              onClick={() => p.agregar(m)}
              className="inline-flex items-center gap-1 text-[11px] px-2 h-6 rounded-full border border-white/10 bg-white/[0.07] text-white/80 hover:text-white hover:border-brand-400/50 transition-colors rv-pop"
              style={stagger(i, 30)}
            >
              <Plus size={11} /> {m.nombre}
            </button>
          ))}
        </div>
      )}

      {p.lineas.length === 0 ? (
        <div className="rounded-xl border border-dashed border-white/15 py-10 text-center">
          <Boxes className="mx-auto text-white/40" size={28} />
          <p className="text-sm text-white/65 mt-2">Sin materiales asignados</p>
          <p className="text-xs text-white/55 mt-1">Este paso es opcional: el consumo por receta se descuenta solo durante el trabajo.</p>
        </div>
      ) : (
        <ul className="flex flex-col gap-2">
          {p.lineas.map((l, i) => {
            const m = p.materiales.find((x) => x.id === l.materialId);
            if (!m) return null;
            const cant = Number(l.cantidad) || 0;
            const queda = redondear(m.stock - cant);
            return (
              <li
                key={l.key}
                className="grid grid-cols-[1fr_auto_auto] sm:grid-cols-[1fr_110px_180px_auto] items-center gap-2 rounded-lg border border-white/10 bg-white/[0.05] px-3 py-2 rv-fade-up"
                style={stagger(i, 30)}
              >
                <div className="min-w-0">
                  <p className="text-sm text-white truncate">{m.nombre}</p>
                  <p className={cn("text-[11px]", queda < 0 ? "text-rose-300" : queda <= m.stockMinimo ? "text-amber-300" : "text-white/60")}>
                    Stock {m.stock} → {queda} {m.unidad}
                    {queda < 0 && " · insuficiente"}
                  </p>
                </div>
                <div className="flex items-center gap-1">
                  <input
                    value={l.cantidad}
                    onChange={(e) => p.editar(l.key, { cantidad: e.target.value.replace(/[^\d.]/g, "") })}
                    className={cn(inputCls, "h-8 w-16 text-right")}
                    inputMode="decimal"
                    aria-label={`Cantidad de ${m.nombre}`}
                  />
                  <span className="text-[11px] text-white/60 w-8">{m.unidad}</span>
                </div>
                {p.puedeAsignar ? (
                  <select
                    value={l.tecnicoUid}
                    onChange={(e) => p.editar(l.key, { tecnicoUid: e.target.value })}
                    className={cn(selectCls, "h-8 text-xs hidden sm:block")}
                    aria-label="Técnico que recibe"
                  >
                    <option value="">Sin técnico</option>
                    {p.receptores.map((t) => (
                      <option key={t.uid} value={t.uid}>
                        {t.nombre}
                      </option>
                    ))}
                  </select>
                ) : (
                  <span className="hidden sm:block" />
                )}
                <button type="button" onClick={() => p.quitar(l.key)} className="p-1.5 rounded text-white/50 hover:text-rose-300" aria-label="Quitar">
                  <Trash2 size={14} />
                </button>
              </li>
            );
          })}
          <li className="flex justify-end text-xs text-white/65 pt-1">
            Costo estimado del material: <span className="text-white ml-1 font-medium">S/ {costo.toFixed(2)}</span>
          </li>
        </ul>
      )}
    </div>
  );
}

function StockTag({ m }: { m: Material }) {
  const n = nivelStock(m);
  const cls =
    n === "OK" ? "text-emerald-300 bg-emerald-500/10" : n === "BAJO" ? "text-amber-300 bg-amber-500/10" : "text-rose-300 bg-rose-500/10";
  return (
    <span className={cn("text-[10px] px-1.5 py-0.5 rounded", cls)}>
      {m.stock} {m.unidad}
    </span>
  );
}

// =====================================================================
// Paso 5: Resumen
// =====================================================================
function PasoResumen(p: {
  placa: string;
  vehiculo: string;
  cliente: string;
  nuevo: boolean;
  areas: Area[];
  piezas: PiezaTrabajo[];
  lineas: Linea[];
  materiales: Material[];
  receptores: Persona[];
  km: string;
  combustible: string;
  fechaPrometida: string;
  observaciones: string;
  irA: (p: number) => void;
}) {
  const seleccion = Object.fromEntries(p.piezas.map((x) => [x.id, x.trabajos])) as Partial<Record<PiezaId, Area[]>>;
  return (
    <div className="grid gap-4 md:grid-cols-[1fr_200px]">
      <div className="flex flex-col gap-3">
        <Bloque titulo="Vehículo" onEditar={() => p.irA(0)} i={0}>
          <div className="flex items-center gap-3">
            <PlacaBadge placa={p.placa} />
            <div className="min-w-0">
              <p className="text-sm text-white truncate">
                {p.vehiculo} {p.nuevo && <span className="text-[10px] text-emerald-300 ml-1">nuevo</span>}
              </p>
              <p className="text-xs text-white/65 truncate">{p.cliente}</p>
            </div>
          </div>
          <p className="text-[11px] text-white/60 mt-2">
            {[p.km && `${Number(p.km).toLocaleString("es-PE")} km`, p.combustible && `Combustible ${p.combustible}`, p.fechaPrometida && `Entrega prometida ${p.fechaPrometida}`]
              .filter(Boolean)
              .join(" · ") || "Sin datos de ingreso"}
          </p>
          {p.observaciones && <p className="text-xs text-white/75 mt-1">“{p.observaciones}”</p>}
        </Bloque>

        <Bloque titulo="Etapas" onEditar={() => p.irA(1)} i={1}>
          <div className="flex flex-wrap gap-1.5">
            {p.areas.map((a) => (
              <AreaChip key={a} area={a} />
            ))}
          </div>
        </Bloque>

        <Bloque titulo={`Piezas (${p.piezas.length})`} onEditar={() => p.irA(2)} i={2}>
          {p.piezas.length ? (
            <div className="flex flex-wrap gap-1.5">
              {p.piezas.map((pz) => (
                <span key={pz.id} className="text-[11px] px-2 py-0.5 rounded-md bg-white/[0.07] border border-white/10 text-white/85">
                  {pz.nombre} · {pz.trabajos.map((t) => AREA_LABEL[t]).join(" + ")}
                </span>
              ))}
            </div>
          ) : (
            <p className="text-xs text-white/60">Sin piezas de carrocería</p>
          )}
        </Bloque>

        <Bloque titulo={`Materiales (${p.lineas.length})`} onEditar={() => p.irA(3)} i={3}>
          {p.lineas.length ? (
            <ul className="text-xs text-white/85 flex flex-col gap-1">
              {p.lineas.map((l) => {
                const m = p.materiales.find((x) => x.id === l.materialId);
                const t = p.receptores.find((x) => x.uid === l.tecnicoUid);
                return (
                  <li key={l.key} className="flex justify-between gap-2">
                    <span className="truncate">{m?.nombre}</span>
                    <span className="text-white/65 shrink-0">
                      {l.cantidad} {m?.unidad}
                      {t ? ` → ${t.nombre}` : ""}
                    </span>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-xs text-white/60">Sin material asignado</p>
          )}
        </Bloque>
      </div>
      <div className="hidden md:flex flex-col items-center rounded-xl border border-white/10 bg-white/[0.04] p-3">
        <DiagramaAuto seleccion={seleccion} className="max-w-[170px]" />
      </div>
    </div>
  );
}

function Bloque({ titulo, onEditar, children, i }: { titulo: string; onEditar: () => void; children: React.ReactNode; i: number }) {
  return (
    <div className="rounded-xl border border-white/10 bg-white/[0.05] p-3 rv-fade-up" style={stagger(i, 60)}>
      <div className="flex items-center justify-between mb-2">
        <p className="text-[11px] uppercase tracking-wider text-white/60">{titulo}</p>
        <button type="button" onClick={onEditar} className="text-[11px] text-brand-300 hover:underline">
          Editar
        </button>
      </div>
      {children}
    </div>
  );
}

// =====================================================================
// Éxito
// =====================================================================
function Exito({ resultado }: { resultado: { orden: OrdenTrabajo; avisos: string[] } }) {
  const { orden, avisos } = resultado;
  return (
    <div className="flex flex-col items-center text-center py-8">
      <div className="relative">
        <span className="absolute inset-0 rounded-full bg-emerald-500/25 rv-ping" />
        <div className="relative size-20 rounded-full bg-emerald-500 text-black flex items-center justify-center rv-pop">
          <Check size={40} strokeWidth={3} />
        </div>
      </div>
      <h3 className="text-xl font-semibold text-white mt-6 rv-fade-up" style={stagger(2, 80)}>
        Vehículo registrado
      </h3>
      <p className="text-sm text-white/70 mt-1 rv-fade-up" style={stagger(3, 80)}>
        Se creó la orden <span className="text-white font-mono">{orden.numero}</span> para{" "}
        <span className="text-white font-mono">{orden.placa}</span>
      </p>
      <div className="flex flex-wrap justify-center gap-1.5 mt-4 rv-fade-up" style={stagger(4, 80)}>
        {orden.areas.map((a) => (
          <AreaChip key={a} area={a} />
        ))}
      </div>
      <p className="text-xs text-white/60 mt-4 max-w-sm rv-fade-up" style={stagger(5, 80)}>
        El siguiente paso es la recepción y la cotización. El vehículo ya aparece en el tablero y en el visualizador.
      </p>
      {avisos.map((a) => (
        <p key={a} className="mt-4 max-w-md text-xs text-amber-200 bg-amber-500/10 border border-amber-500/30 rounded-lg px-3 py-2 flex gap-2 text-left">
          <CircleAlert size={14} className="shrink-0 mt-0.5" /> {a}
        </p>
      ))}
    </div>
  );
}
