"use client";

import { useMemo, useState } from "react";
import { format, formatDistanceToNow } from "date-fns";
import { es } from "date-fns/locale";
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  Boxes,
  CircleDollarSign,
  FlaskConical,
  History,
  Loader2,
  Package,
  PackagePlus,
  Pencil,
  Plus,
  Save,
  Search,
  SlidersHorizontal,
  Trash2,
  TriangleAlert,
  Warehouse,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  CATEGORIAS_SUGERIDAS,
  UNIDADES,
  nivelStock,
  porcentajeStock,
  useAlmacenStore,
  type Material,
  type NivelStock,
  type TipoMovimiento,
} from "@/stores/useAlmacenStore";
import { useCatalogoStore, type RecetaItem } from "@/stores/useCatalogoStore";
import { useAuthStore } from "@/stores/useAuthStore";
import { AREAS, AREA_LABEL, PASOS, type Area } from "@/lib/flujo";
import {
  AreaChip,
  Bar,
  Empty,
  KpiTile,
  LiveDot,
  btnGhost,
  btnPrimary,
  formatoSoles,
  inputCls,
  selectCls,
  stagger,
  useAhora,
} from "@/components/kit";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { IrVisualizador } from "@/components/flujo/IrVisualizador";

const NIVEL: Record<NivelStock, { label: string; hex: string; cls: string }> = {
  AGOTADO: { label: "Agotado", hex: "#f43f5e", cls: "bg-rose-500/15 text-rose-300 border-rose-500/30" },
  CRITICO: { label: "Crítico", hex: "#fb923c", cls: "bg-orange-500/15 text-orange-300 border-orange-500/30" },
  BAJO: { label: "Bajo", hex: "#fbbf24", cls: "bg-amber-500/15 text-amber-300 border-amber-500/30" },
  OK: { label: "OK", hex: "#10b981", cls: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30" },
};

const TIPO_MOV: Record<TipoMovimiento, { label: string; hex: string; icon: typeof ArrowDownToLine }> = {
  ENTRADA: { label: "Ingreso", hex: "#10b981", icon: ArrowDownToLine },
  SALIDA: { label: "Consumo", hex: "#fb923c", icon: ArrowUpFromLine },
  AJUSTE: { label: "Ajuste", hex: "#a78bfa", icon: SlidersHorizontal },
};

const fmtCant = (n: number) =>
  Number.isInteger(n) ? n.toLocaleString("es-PE") : n.toLocaleString("es-PE", { maximumFractionDigits: 3 });

const dialogCls = "bg-zinc-950 border border-white/10 text-white sm:max-w-md";

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-[11px] text-white/65">{label}</span>
      {children}
    </label>
  );
}

// =====================================================================
// Diálogo: crear / editar material
// =====================================================================
function MaterialDialog({
  open,
  onClose,
  material,
}: {
  open: boolean;
  onClose: () => void;
  material: Material | null;
}) {
  const { crearMaterial, actualizarMaterial } = useAlmacenStore();
  const editando = !!material;
  const [f, setF] = useState({
    nombre: material?.nombre ?? "",
    codigo: material?.codigo ?? "",
    categoria: material?.categoria ?? CATEGORIAS_SUGERIDAS[0],
    unidad: material?.unidad ?? "und",
    stockInicial: "",
    stockMinimo: material ? String(material.stockMinimo) : "",
    costoUnitario: material ? String(material.costoUnitario) : "",
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setF((p) => ({ ...p, [k]: e.target.value }));

  const guardar = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setBusy(true);
      setError("");
      const base = {
        nombre: f.nombre,
        codigo: f.codigo,
        categoria: f.categoria,
        unidad: f.unidad,
        stockMinimo: Number(f.stockMinimo) || 0,
        costoUnitario: Number(f.costoUnitario) || 0,
      };
      if (editando) await actualizarMaterial(material!.id, base);
      else await crearMaterial({ ...base, stockInicial: Number(f.stockInicial) || 0 });
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "No se pudo guardar");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className={dialogCls}>
        <DialogHeader>
          <DialogTitle>{editando ? "Editar material" : "Nuevo material"}</DialogTitle>
          <DialogDescription className="text-white/65">
            {editando ? "El stock se modifica con ingresos o ajustes." : "Registra un insumo del almacén."}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={guardar} className="flex flex-col gap-3">
          <Field label="Nombre *">
            <input className={inputCls} value={f.nombre} onChange={set("nombre")} autoFocus placeholder="Ej. Masilla poliéster" />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Categoría">
              <input className={inputCls} list="categorias" value={f.categoria} onChange={set("categoria")} />
              <datalist id="categorias">
                {CATEGORIAS_SUGERIDAS.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </Field>
            <Field label="Código / SKU">
              <input className={inputCls} value={f.codigo} onChange={set("codigo")} placeholder="Opcional" />
            </Field>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <Field label="Unidad *">
              <select className={selectCls} value={f.unidad} onChange={set("unidad")}>
                {UNIDADES.map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Stock mínimo">
              <input className={inputCls} inputMode="decimal" value={f.stockMinimo} onChange={set("stockMinimo")} placeholder="0" />
            </Field>
            <Field label="Costo unit. S/">
              <input className={inputCls} inputMode="decimal" value={f.costoUnitario} onChange={set("costoUnitario")} placeholder="0.00" />
            </Field>
          </div>
          {!editando && (
            <Field label="Stock inicial">
              <input className={inputCls} inputMode="decimal" value={f.stockInicial} onChange={set("stockInicial")} placeholder="0" />
            </Field>
          )}
          {error && <p className="text-xs text-rose-300 rv-pop">{error}</p>}
          <div className="flex justify-end gap-2 pt-1">
            <button type="button" className={btnGhost} onClick={onClose}>
              Cancelar
            </button>
            <button type="submit" className={btnPrimary} disabled={busy}>
              {busy ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />} Guardar
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// =====================================================================
// Diálogo: ingreso de mercadería / ajuste
// =====================================================================
function MovimientoDialog({
  open,
  onClose,
  modo,
  materialId,
}: {
  open: boolean;
  onClose: () => void;
  modo: "ENTRADA" | "AJUSTE";
  materialId: string | null;
}) {
  const { materiales, registrarEntrada, ajustarStock } = useAlmacenStore();
  const [matId, setMatId] = useState(materialId ?? "");
  const [cantidad, setCantidad] = useState("");
  const [costo, setCosto] = useState("");
  const [proveedor, setProveedor] = useState("");
  const [documento, setDocumento] = useState("");
  const [nota, setNota] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const mat = materiales.find((m) => m.id === matId);

  const guardar = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setBusy(true);
      setError("");
      if (!matId) throw new Error("Selecciona un material");
      if (modo === "ENTRADA") {
        await registrarEntrada({
          materialId: matId,
          cantidad: Number(cantidad),
          costoUnitario: costo ? Number(costo) : undefined,
          proveedor,
          documento,
          nota,
        });
      } else {
        if (cantidad === "") throw new Error("Indica el stock contado");
        await ajustarStock(matId, Number(cantidad), nota);
      }
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "No se pudo registrar");
    } finally {
      setBusy(false);
    }
  };

  const nuevo =
    mat && cantidad !== "" && !Number.isNaN(Number(cantidad))
      ? modo === "ENTRADA"
        ? mat.stock + Number(cantidad)
        : Number(cantidad)
      : null;

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className={dialogCls}>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            {modo === "ENTRADA" ? (
              <>
                <PackagePlus size={18} className="text-emerald-400" /> Ingreso de mercadería
              </>
            ) : (
              <>
                <SlidersHorizontal size={18} className="text-violet-400" /> Ajuste de inventario
              </>
            )}
          </DialogTitle>
          <DialogDescription className="text-white/65">
            {modo === "ENTRADA"
              ? "Suma stock al material y queda registrado en movimientos."
              : "Corrige el stock con lo contado físicamente."}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={guardar} className="flex flex-col gap-3">
          <Field label="Material *">
            <select className={selectCls} value={matId} onChange={(e) => setMatId(e.target.value)}>
              <option value="">Selecciona…</option>
              {materiales
                .filter((m) => m.activo)
                .map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.nombre} ({fmtCant(m.stock)} {m.unidad})
                  </option>
                ))}
            </select>
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label={modo === "ENTRADA" ? `Cantidad ${mat ? `(${mat.unidad})` : ""} *` : "Stock contado *"}>
              <input
                className={inputCls}
                inputMode="decimal"
                value={cantidad}
                onChange={(e) => setCantidad(e.target.value)}
                autoFocus
              />
            </Field>
            {modo === "ENTRADA" && (
              <Field label="Costo unit. S/">
                <input
                  className={inputCls}
                  inputMode="decimal"
                  value={costo}
                  onChange={(e) => setCosto(e.target.value)}
                  placeholder={mat ? String(mat.costoUnitario) : "0.00"}
                />
              </Field>
            )}
          </div>
          {modo === "ENTRADA" && (
            <div className="grid grid-cols-2 gap-3">
              <Field label="Proveedor">
                <input className={inputCls} value={proveedor} onChange={(e) => setProveedor(e.target.value)} />
              </Field>
              <Field label="Factura / guía">
                <input className={inputCls} value={documento} onChange={(e) => setDocumento(e.target.value)} />
              </Field>
            </div>
          )}
          <Field label="Nota">
            <input className={inputCls} value={nota} onChange={(e) => setNota(e.target.value)} />
          </Field>

          {mat && nuevo != null && (
            <div className="rounded-xl bg-white/[0.06] border border-white/10 p-3 rv-fade-in">
              <div className="flex justify-between text-xs mb-2">
                <span className="text-white/65">
                  {fmtCant(mat.stock)} → <span className="text-white font-semibold">{fmtCant(nuevo)}</span> {mat.unidad}
                </span>
                <span className={cn("px-1.5 rounded border text-[10px]", NIVEL[nivelStock({ stock: nuevo, stockMinimo: mat.stockMinimo })].cls)}>
                  {NIVEL[nivelStock({ stock: nuevo, stockMinimo: mat.stockMinimo })].label}
                </span>
              </div>
              <Bar
                value={porcentajeStock({ stock: nuevo, stockMinimo: mat.stockMinimo })}
                color={NIVEL[nivelStock({ stock: nuevo, stockMinimo: mat.stockMinimo })].hex}
                marker={50}
              />
            </div>
          )}

          {error && <p className="text-xs text-rose-300 rv-pop">{error}</p>}
          <div className="flex justify-end gap-2 pt-1">
            <button type="button" className={btnGhost} onClick={onClose}>
              Cancelar
            </button>
            <button type="submit" className={btnPrimary} disabled={busy}>
              {busy ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
              {modo === "ENTRADA" ? "Registrar ingreso" : "Ajustar"}
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// =====================================================================
// Tarjeta de material
// =====================================================================
function MaterialCard({
  m,
  index,
  canWrite,
  onIngreso,
  onAjuste,
  onEditar,
}: {
  m: Material;
  index: number;
  canWrite: boolean;
  onIngreso: () => void;
  onAjuste: () => void;
  onEditar: () => void;
}) {
  const nivel = nivelStock(m);
  const cfg = NIVEL[nivel];
  return (
    <div
      className={cn(
        "relative rounded-2xl border bg-white/[0.055] p-4 flex flex-col gap-3 rv-fade-up rv-lift",
        nivel === "OK" ? "border-white/10" : "border-current/30",
        !m.activo && "opacity-50",
      )}
      style={{ ...stagger(index, 35), color: nivel === "OK" ? undefined : cfg.hex }}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm font-medium text-white truncate">{m.nombre}</p>
          <p className="text-[11px] text-white/60 truncate">
            {m.categoria}
            {m.codigo ? ` · ${m.codigo}` : ""}
          </p>
        </div>
        <span className={cn("shrink-0 inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-md border", cfg.cls)}>
          {nivel !== "OK" && <LiveDot color={cfg.hex} className="size-1.5" />}
          {cfg.label}
        </span>
      </div>

      <div className="flex items-end justify-between">
        <p className="text-2xl font-semibold text-white tabular-nums leading-none">
          {fmtCant(m.stock)} <span className="text-xs font-normal text-white/60">{m.unidad}</span>
        </p>
        <p className="text-[10px] text-white/60 text-right">
          mín. {fmtCant(m.stockMinimo)}
          <br />
          {formatoSoles(m.stock * m.costoUnitario)}
        </p>
      </div>

      <Bar value={porcentajeStock(m)} color={cfg.hex} marker={50} shimmer={nivel === "CRITICO" || nivel === "AGOTADO"} />

      {canWrite && (
        <div className="flex gap-1.5">
          <button type="button" onClick={onIngreso} className={cn(btnGhost, "flex-1 h-8 text-xs text-emerald-300")}>
            <PackagePlus size={14} /> Ingreso
          </button>
          <button type="button" onClick={onAjuste} className={cn(btnGhost, "h-8 px-2.5")} title="Ajustar stock">
            <SlidersHorizontal size={14} />
          </button>
          <button type="button" onClick={onEditar} className={cn(btnGhost, "h-8 px-2.5")} title="Editar">
            <Pencil size={14} />
          </button>
        </div>
      )}
    </div>
  );
}

// =====================================================================
// Editor de recetas
// =====================================================================
function RecetasTab({ canWrite }: { canWrite: boolean }) {
  const servicios = useCatalogoStore((s) => s.servicios);
  const update = useCatalogoStore((s) => s.update);
  const materiales = useAlmacenStore((s) => s.materiales);
  const matById = useMemo(() => new Map(materiales.map((m) => [m.id, m])), [materiales]);

  const [selId, setSelId] = useState<string | null>(servicios[0]?.id ?? null);
  const [filtro, setFiltro] = useState("");
  const sel = servicios.find((s) => s.id === selId) ?? null;

  const [area, setArea] = useState<Area | "">(sel?.area ?? "");
  const [receta, setReceta] = useState<RecetaItem[]>(sel?.receta ?? []);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const seleccionar = (id: string) => {
    const s = servicios.find((x) => x.id === id);
    setSelId(id);
    setArea(s?.area ?? "");
    setReceta(s?.receta.map((r) => ({ ...r })) ?? []);
    setMsg(null);
  };

  const costo = receta.reduce((acc, r) => acc + (matById.get(r.materialId)?.costoUnitario ?? 0) * r.cantidad, 0);
  const cambios =
    !!sel && (area !== (sel.area ?? "") || JSON.stringify(receta) !== JSON.stringify(sel.receta));

  const guardar = async () => {
    if (!sel) return;
    try {
      setBusy(true);
      setMsg(null);
      const limpia = receta.filter((r) => r.materialId && r.cantidad > 0);
      await update(sel.id, { area: area || null, receta: limpia });
      setReceta(limpia);
      setMsg({ ok: true, text: "Receta guardada" });
    } catch (e: unknown) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : "No se pudo guardar" });
    } finally {
      setBusy(false);
    }
  };

  const lista = servicios.filter((s) => s.nombre.toLowerCase().includes(filtro.toLowerCase()));

  if (servicios.length === 0) {
    return (
      <Empty
        icon={<FlaskConical size={20} />}
        title="No hay servicios en el catálogo"
        hint="Crea servicios en Catálogo para configurar qué materiales consume cada uno."
      />
    );
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[300px_1fr] gap-4">
      {/* lista de servicios */}
      <div className="rounded-2xl border border-white/10 bg-white/[0.045] p-2 flex flex-col gap-1 max-h-[60vh] overflow-y-auto rv-scroll">
        <div className="relative p-1">
          <Search size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-white/50" />
          <input className={cn(inputCls, "pl-8 h-8 text-xs")} placeholder="Buscar servicio" value={filtro} onChange={(e) => setFiltro(e.target.value)} />
        </div>
        {lista.map((s, i) => (
          <button
            key={s.id}
            type="button"
            onClick={() => seleccionar(s.id)}
            className={cn(
              "text-left rounded-xl px-3 py-2.5 transition-colors rv-fade-up",
              s.id === selId ? "bg-white/10" : "hover:bg-white/[0.07]",
            )}
            style={stagger(i, 25)}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm text-white truncate">{s.nombre}</span>
              {s.receta.length > 0 ? (
                <span className="text-[10px] text-emerald-300 shrink-0">{s.receta.length} mat.</span>
              ) : (
                <span className="text-[10px] text-amber-300/80 shrink-0">sin receta</span>
              )}
            </div>
            <div className="mt-1">
              {s.area ? <AreaChip area={s.area} /> : <span className="text-[10px] text-white/50">Sin área</span>}
            </div>
          </button>
        ))}
      </div>

      {/* editor */}
      {sel ? (
        <div key={sel.id} className="rounded-2xl border border-white/10 bg-white/[0.045] p-5 flex flex-col gap-4 rv-fade-in">
          <div>
            <p className="text-lg font-semibold text-white">{sel.nombre}</p>
            <p className="text-xs text-white/60">Precio base {formatoSoles(sel.precioBase)}</p>
          </div>

          <div>
            <p className="text-[11px] text-white/65 mb-1.5">Área que ejecuta el servicio</p>
            <div className="flex flex-wrap gap-1.5">
              {AREAS.map((a) => (
                <button
                  key={a}
                  type="button"
                  disabled={!canWrite}
                  onClick={() => setArea(area === a ? "" : a)}
                  className={cn(
                    "px-3 h-8 rounded-lg border text-xs transition active:scale-95",
                    area === a ? "font-medium" : "border-white/10 text-white/65 hover:text-white",
                  )}
                  style={
                    area === a
                      ? { color: PASOS[a].hex, borderColor: `${PASOS[a].hex}66`, backgroundColor: `${PASOS[a].hex}1a` }
                      : undefined
                  }
                >
                  {AREA_LABEL[a]}
                </button>
              ))}
            </div>
            {!area && (
              <p className="text-[11px] text-amber-300/80 mt-1.5">
                Sin área, la receta no se descontará automáticamente.
              </p>
            )}
          </div>

          <div>
            <div className="flex items-center justify-between mb-2">
              <p className="text-[11px] text-white/65">Materiales por cada unidad del servicio</p>
              <p className="text-[11px] text-white/65">
                Costo materiales: <span className="text-white">{formatoSoles(costo)}</span>
                {sel.precioBase > 0 && (
                  <span className={cn("ml-1.5", costo / sel.precioBase > 0.5 ? "text-amber-300" : "text-emerald-300")}>
                    ({Math.round((costo / sel.precioBase) * 100)}% del precio)
                  </span>
                )}
              </p>
            </div>

            <div className="flex flex-col gap-2">
              {receta.length === 0 && (
                <p className="text-xs text-white/50 py-3 text-center border border-dashed border-white/10 rounded-xl">
                  Aún no hay materiales en esta receta
                </p>
              )}
              {receta.map((r, i) => {
                const m = matById.get(r.materialId);
                return (
                  <div key={i} className="flex items-center gap-2 rv-fade-up" style={stagger(i, 30)}>
                    <select
                      className={cn(selectCls, "flex-1")}
                      value={r.materialId}
                      disabled={!canWrite}
                      onChange={(e) =>
                        setReceta((rs) => rs.map((x, j) => (j === i ? { ...x, materialId: e.target.value } : x)))
                      }
                    >
                      <option value="">Material…</option>
                      {materiales
                        .filter((mm) => mm.activo || mm.id === r.materialId)
                        .map((mm) => (
                          <option
                            key={mm.id}
                            value={mm.id}
                            disabled={mm.id !== r.materialId && receta.some((x) => x.materialId === mm.id)}
                          >
                            {mm.nombre}
                          </option>
                        ))}
                    </select>
                    <input
                      className={cn(inputCls, "w-24 text-right")}
                      inputMode="decimal"
                      disabled={!canWrite}
                      value={r.cantidad || ""}
                      placeholder="0"
                      onChange={(e) =>
                        setReceta((rs) =>
                          rs.map((x, j) => (j === i ? { ...x, cantidad: Number(e.target.value.replace(",", ".")) || 0 } : x)),
                        )
                      }
                    />
                    <span className="w-12 text-xs text-white/60">{m?.unidad ?? ""}</span>
                    {canWrite && (
                      <button
                        type="button"
                        className="p-2 rounded-lg text-white/60 hover:text-rose-300 hover:bg-rose-500/10"
                        onClick={() => setReceta((rs) => rs.filter((_, j) => j !== i))}
                        aria-label="Quitar"
                      >
                        <Trash2 size={15} />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            {canWrite && (
              <button
                type="button"
                className={cn(btnGhost, "mt-3 h-8 text-xs")}
                disabled={materiales.length === 0}
                onClick={() => setReceta((rs) => [...rs, { materialId: "", cantidad: 1 }])}
              >
                <Plus size={14} /> Agregar material
              </button>
            )}
            {materiales.length === 0 && (
              <p className="text-[11px] text-white/60 mt-2">Primero registra materiales en Inventario.</p>
            )}
          </div>

          {canWrite && (
            <div className="flex items-center justify-end gap-3 pt-2 border-t border-white/[0.08]">
              {msg && <span className={cn("text-xs rv-pop", msg.ok ? "text-emerald-300" : "text-rose-300")}>{msg.text}</span>}
              <button type="button" className={btnPrimary} disabled={!cambios || busy} onClick={guardar}>
                {busy ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />} Guardar receta
              </button>
            </div>
          )}
        </div>
      ) : (
        <Empty icon={<FlaskConical size={20} />} title="Selecciona un servicio" />
      )}
    </div>
  );
}

// =====================================================================
// Movimientos
// =====================================================================
function MovimientosTab() {
  const movimientos = useAlmacenStore((s) => s.movimientos);
  const [tipo, setTipo] = useState<TipoMovimiento | "TODOS">("TODOS");
  const [q, setQ] = useState("");
  const lista = movimientos.filter(
    (m) =>
      (tipo === "TODOS" || m.tipo === tipo) &&
      (!q.trim() ||
        [m.materialNombre, m.ordenNumero, m.proveedor, m.documento, m.nota]
          .filter(Boolean)
          .some((v) => String(v).toLowerCase().includes(q.toLowerCase()))),
  );

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-2">
        <div className="relative">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-white/50" />
          <input className={cn(inputCls, "pl-8 w-60")} placeholder="Material, OT, proveedor…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <div className="flex rounded-lg border border-white/10 bg-white/[0.07] p-0.5">
          {(["TODOS", "ENTRADA", "SALIDA", "AJUSTE"] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTipo(t)}
              className={cn(
                "px-3 h-8 rounded-md text-xs transition-colors",
                tipo === t ? "bg-white text-black font-medium" : "text-white/75 hover:text-white",
              )}
            >
              {t === "TODOS" ? "Todos" : TIPO_MOV[t].label}
            </button>
          ))}
        </div>
      </div>

      {lista.length === 0 ? (
        <Empty icon={<History size={20} />} title="Sin movimientos" hint="Los ingresos, consumos por orden y ajustes aparecerán aquí." />
      ) : (
        <div className="rounded-2xl border border-white/10 overflow-hidden">
          {lista.map((m, i) => {
            const t = TIPO_MOV[m.tipo];
            const Icon = t.icon;
            return (
              <div
                key={m.id}
                className="flex items-center gap-3 px-4 py-3 border-b border-white/[0.08] last:border-0 bg-white/[0.04] hover:bg-white/[0.05] transition-colors rv-fade-up"
                style={stagger(i, 20, 400)}
              >
                <span className="size-9 rounded-xl flex items-center justify-center shrink-0" style={{ backgroundColor: `${t.hex}22`, color: t.hex }}>
                  <Icon size={16} />
                </span>
                <div className="flex-1 min-w-0">
                  <p className="text-sm text-white truncate">
                    {m.materialNombre}
                    {m.ordenNumero && (
                      <IrVisualizador numero={m.ordenNumero} className="ml-2">
                        <span className="text-[11px] text-emerald-400">{m.ordenNumero}</span>
                      </IrVisualizador>
                    )}
                    {m.area && <AreaChip area={m.area} className="ml-2 align-middle" />}
                  </p>
                  <p className="text-[11px] text-white/60 truncate">
                    {t.label}
                    {m.proveedor ? ` · ${m.proveedor}` : ""}
                    {m.documento ? ` · ${m.documento}` : ""}
                    {m.nota ? ` · ${m.nota}` : ""}
                    {m.porNombre ? ` · ${m.porNombre}` : ""}
                  </p>
                </div>
                <div className="text-right shrink-0">
                  <p className="text-sm font-semibold tabular-nums" style={{ color: m.cantidad >= 0 ? "#34d399" : "#fb923c" }}>
                    {m.cantidad >= 0 ? "+" : ""}
                    {fmtCant(m.cantidad)} {m.unidad}
                  </p>
                  <p className="text-[10px] text-white/55" title={m.fecha ? format(m.fecha, "dd/MM/yyyy HH:mm") : ""}>
                    queda {fmtCant(m.stockResultante)} ·{" "}
                    {m.fecha ? formatDistanceToNow(m.fecha, { addSuffix: true, locale: es }) : ""}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// =====================================================================
// Pantalla principal
// =====================================================================
export default function AlmacenDashboard() {
  const { materiales, movimientos, loading, error } = useAlmacenStore();
  const can = useAuthStore((s) => s.can);
  const canWrite = can("almacen.write");
  const canRecetas = canWrite || can("catalogo.write");

  const [tab, setTab] = useState<"inventario" | "movimientos" | "recetas">("inventario");
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("TODAS");
  const [soloAlertas, setSoloAlertas] = useState(false);

  const [matDialog, setMatDialog] = useState<{ open: boolean; material: Material | null }>({ open: false, material: null });
  const [movDialog, setMovDialog] = useState<{ open: boolean; modo: "ENTRADA" | "AJUSTE"; materialId: string | null }>({
    open: false,
    modo: "ENTRADA",
    materialId: null,
  });

  const ahora = useAhora();
  const activos = materiales.filter((m) => m.activo);
  const alertas = activos.filter((m) => nivelStock(m) !== "OK");
  const agotados = activos.filter((m) => nivelStock(m) === "AGOTADO");
  const valor = activos.reduce((acc, m) => acc + Math.max(0, m.stock) * m.costoUnitario, 0);
  const consumo30 = movimientos
    .filter((m) => m.tipo === "SALIDA" && m.fecha && m.fecha.getTime() > ahora - 30 * 86400000)
    .reduce((acc, m) => acc + Math.abs(m.cantidad) * (m.costoUnitario ?? 0), 0);

  const categorias = useMemo(() => [...new Set(materiales.map((m) => m.categoria))].sort(), [materiales]);

  const ordenNivel: Record<NivelStock, number> = { AGOTADO: 0, CRITICO: 1, BAJO: 2, OK: 3 };
  const lista = materiales
    .filter((m) => cat === "TODAS" || m.categoria === cat)
    .filter((m) => !soloAlertas || nivelStock(m) !== "OK")
    .filter((m) => !q.trim() || `${m.nombre} ${m.codigo ?? ""} ${m.categoria}`.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => ordenNivel[nivelStock(a)] - ordenNivel[nivelStock(b)] || a.nombre.localeCompare(b.nombre));

  return (
    <div className="flex flex-col p-4 md:p-6 gap-5">
      {/* Cabecera */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-3 rv-fade-up">
        <div>
          <h1 className="text-xl font-semibold text-white flex items-center gap-2">
            <Warehouse size={22} className="text-brand-300" /> Almacén
          </h1>
          <p className="text-sm text-white/65">Stock, ingresos de mercadería y consumo por servicio</p>
        </div>
        {canWrite && (
          <div className="flex gap-2">
            <button type="button" className={btnGhost} onClick={() => setMatDialog({ open: true, material: null })}>
              <Plus size={15} /> Material
            </button>
            <button type="button" className={btnPrimary} onClick={() => setMovDialog({ open: true, modo: "ENTRADA", materialId: null })}>
              <PackagePlus size={15} /> Registrar ingreso
            </button>
          </div>
        )}
      </div>

      {error && <p className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/20 rounded-lg px-3 py-2">{error}</p>}

      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiTile index={0} label="Materiales activos" value={activos.length} icon={<Boxes size={18} />} color="#38bdf8" />
        <KpiTile
          index={1}
          label="Con stock bajo"
          value={alertas.length}
          icon={<TriangleAlert size={18} />}
          color={alertas.length ? "#fb923c" : "#10b981"}
          hint={agotados.length ? <span className="text-rose-300">{agotados.length} agotado(s)</span> : "Todo en orden"}
          onClick={() => {
            setTab("inventario");
            setSoloAlertas(true);
          }}
        />
        <KpiTile index={2} label="Valor del inventario" value={valor} format={(n) => formatoSoles(n, 0)} icon={<CircleDollarSign size={18} />} color="#10b981" />
        <KpiTile index={3} label="Consumo últimos 30 días" value={consumo30} format={(n) => formatoSoles(n, 0)} icon={<ArrowUpFromLine size={18} />} color="#e879f9" />
      </div>

      {/* Banner de alertas */}
      {alertas.length > 0 && (
        <div className="rounded-2xl border border-orange-500/30 bg-orange-500/[0.07] p-4 rv-fade-up">
          <div className="flex items-center gap-2 mb-3">
            <LiveDot color="#fb923c" />
            <p className="text-sm font-medium text-orange-200">Materiales por reponer</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {alertas
              .sort((a, b) => ordenNivel[nivelStock(a)] - ordenNivel[nivelStock(b)])
              .slice(0, 12)
              .map((m, i) => {
                const n = NIVEL[nivelStock(m)];
                return (
                  <button
                    key={m.id}
                    type="button"
                    disabled={!canWrite}
                    onClick={() => setMovDialog({ open: true, modo: "ENTRADA", materialId: m.id })}
                    className={cn("inline-flex items-center gap-2 text-xs px-2.5 py-1.5 rounded-lg border transition hover:brightness-125 rv-pop", n.cls)}
                    style={stagger(i, 40)}
                    title={canWrite ? "Registrar ingreso" : undefined}
                  >
                    <span className="font-medium">{m.nombre}</span>
                    <span className="opacity-80 tabular-nums">
                      {fmtCant(m.stock)}/{fmtCant(m.stockMinimo)} {m.unidad}
                    </span>
                    {canWrite && <PackagePlus size={13} />}
                  </button>
                );
              })}
          </div>
        </div>
      )}

      {/* Tabs */}
      <div className="flex gap-1 border-b border-white/10 overflow-x-auto rv-scroll">
        {(
          [
            { id: "inventario", label: "Inventario", icon: Package },
            { id: "movimientos", label: "Movimientos", icon: History },
            { id: "recetas", label: "Recetas por servicio", icon: FlaskConical },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={cn(
              "relative shrink-0 whitespace-nowrap inline-flex items-center gap-2 px-4 h-10 text-sm transition-colors",
              tab === t.id ? "text-white" : "text-white/65 hover:text-white/85",
            )}
          >
            <t.icon size={15} /> {t.label}
            {tab === t.id && <span className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-brand-400 rv-grow-x" />}
          </button>
        ))}
      </div>

      {tab === "inventario" && (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap gap-2">
            <div className="relative">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-white/50" />
              <input className={cn(inputCls, "pl-8 w-60")} placeholder="Buscar material" value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
            <select className={cn(selectCls, "w-48")} value={cat} onChange={(e) => setCat(e.target.value)}>
              <option value="TODAS">Todas las categorías</option>
              {categorias.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => setSoloAlertas((v) => !v)}
              className={cn(
                "inline-flex items-center gap-2 h-9 px-3 rounded-lg border text-xs transition-colors",
                soloAlertas ? "bg-orange-500/20 border-orange-500/40 text-orange-200" : "bg-white/[0.07] border-white/10 text-white/80",
              )}
            >
              <TriangleAlert size={14} /> Solo alertas
            </button>
          </div>

          {loading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
              {Array.from({ length: 8 }).map((_, i) => (
                <div key={i} className="h-40 rounded-2xl bg-white/[0.06] rv-breathe" />
              ))}
            </div>
          ) : lista.length === 0 ? (
            <Empty
              icon={<Package size={20} />}
              title={materiales.length ? "Sin resultados" : "Aún no hay materiales"}
              hint={materiales.length ? "Prueba con otro filtro." : "Registra tu primer material con el botón «Material»."}
            />
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
              {lista.map((m, i) => (
                <MaterialCard
                  key={m.id}
                  m={m}
                  index={i}
                  canWrite={canWrite}
                  onIngreso={() => setMovDialog({ open: true, modo: "ENTRADA", materialId: m.id })}
                  onAjuste={() => setMovDialog({ open: true, modo: "AJUSTE", materialId: m.id })}
                  onEditar={() => setMatDialog({ open: true, material: m })}
                />
              ))}
            </div>
          )}
        </div>
      )}

      {tab === "movimientos" && <MovimientosTab />}
      {tab === "recetas" && <RecetasTab canWrite={canRecetas} />}

      {/* key fuerza estado limpio cada vez que se abre */}
      {matDialog.open && (
        <MaterialDialog
          key={matDialog.material?.id ?? "nuevo"}
          open
          material={matDialog.material}
          onClose={() => setMatDialog({ open: false, material: null })}
        />
      )}
      {movDialog.open && (
        <MovimientoDialog
          key={`${movDialog.modo}-${movDialog.materialId ?? "x"}`}
          open
          modo={movDialog.modo}
          materialId={movDialog.materialId}
          onClose={() => setMovDialog((d) => ({ ...d, open: false }))}
        />
      )}
    </div>
  );
}
