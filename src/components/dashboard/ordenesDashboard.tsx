"use client";

import { ESTADO_OT_LABEL, METODO_PAGO_LABEL, estadoOT, metodoPago } from "@/lib/etiquetas";
import { useEffect } from "react";
import { useCatalogoStore } from "@/stores/useCatalogoStore";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

import {
  type ResumenPagos,
  type ItemCotizacion,
  type OrdenTrabajo,
  type EstadoOT,
  type CrearOrdenInput,
  type CotizacionResumen,
  useOrdenesStore,
} from "@/stores/useOrdenesStore";

import { useMemo, useState } from "react";
import { useVehiculosStore } from "@/stores/useVehiculosStore";
import { Input } from "../ui/input";
import { Button } from "../ui/button";
import { Label } from "../ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../ui/select";
import {
  Search,
  ClipboardList,
  Car,
  User,
  Banknote,
  Calendar,
  Plus,
  X,
  Trash2,
} from "lucide-react";
import { formatDate } from "date-fns";
import { useAuthStore } from "@/stores/useAuthStore";
import FlujoTimeline from "@/components/flujo/FlujoTimeline";
import ProduccionOrden from "@/components/flujo/ProduccionOrden";
import FinanzasOrden from "@/components/flujo/FinanzasOrden";
import { FlujoSegmentos, AreaChip } from "@/components/kit";
import {
  AREAS,
  AREA_LABEL,
  PASOS,
  estadoPaso,
  resumenFlujo,
  type Area,
} from "@/lib/flujo";

const ESTADOS: EstadoOT[] = [
  "BORRADOR",
  "COTIZADA",
  "EN_PROCESO",
  "CONTROL_CALIDAD",
  "LISTO",
  "ENTREGADO",
  "CANCELADA",
];

const COLORES_ESTADO: Record<string, string> = {
  BORRADOR: "#94a3b8",
  COTIZADA: "#38bdf8",
  EN_PROCESO: "#f59e0b",
  CONTROL_CALIDAD: "#a78bfa",
  LISTO: "#34d399",
  ENTREGADO: "#10b981",
  CANCELADA: "#f87171",
};

const formatoSoles = (n: number) =>
  new Intl.NumberFormat("es-PE", {
    style: "currency",
    currency: "PEN",
    minimumFractionDigits: 2,
  }).format(n ?? 0);

function fmtDate(
  value: Date | string | null | undefined,
  pattern = "dd MMM yyyy",
) {
  if (!value) return "—";
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return "—";
  return formatDate(d, pattern);
}

// ======================
// CARD
// ======================
function OrdenCard({
  data,
  onClick,
}: {
  data: OrdenTrabajo;
  onClick: (ot: OrdenTrabajo) => void;
}) {
  const color = COLORES_ESTADO[data.estado] || "#94a3b8";
  const verMontos = useAuthStore((s) => s.can)("montos.view");

  return (
    <button
      type="button"
      onClick={() => onClick(data)}
      className="group relative flex flex-col gap-4 p-5 rounded-2xl border border-white/10 bg-white/[0.07] hover:bg-white/10 hover:border-brand-400/50 transition-all duration-200 text-left w-full"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-semibold text-brand-300 tracking-wide text-sm">
            {data.numero}
          </p>
          <div className="inline-flex items-center mt-1.5 px-2 py-0.5 rounded-md bg-amber-400/10 border border-amber-400/30">
            <span className="font-bold text-amber-300 tracking-wider text-xs">
              {data.placa}
            </span>
          </div>
        </div>
        <span
          className="text-[10px] px-2 py-1 rounded-md shrink-0 font-medium"
          style={{
            backgroundColor: `${color}22`,
            color,
          }}
        >
          {estadoOT(data.estado)}
        </span>
      </div>

      <div className="flex flex-col gap-2 text-sm text-white/80">
        <div className="flex items-center gap-2">
          <User size={14} className="text-white/60 shrink-0" />
          <span className="truncate">
            {data.clienteNombre || "Sin cliente"}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <Car size={14} className="text-white/60 shrink-0" />
          <span className="truncate">
            {[data.marca, data.modelo].filter(Boolean).join(" ") || "—"}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <Calendar size={14} className="text-white/60 shrink-0" />
          <span>{fmtDate(data.fechaIngreso)}</span>
        </div>
      </div>

      {data.areas.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {data.areas.map((a) => (
            <AreaChip key={a} area={a} estado={estadoPaso(data, a)} />
          ))}
        </div>
      )}
      {data.estado !== "CANCELADA" && (
        <div>
          <div className="flex justify-between text-[10px] text-white/60 mb-1">
            <span>Avance</span>
            <span className="tabular-nums">{resumenFlujo(data).progreso}%</span>
          </div>
          <FlujoSegmentos resumen={resumenFlujo(data)} size="sm" />
        </div>
      )}

      {verMontos && (
      <div className="flex items-center justify-between pt-3 border-t border-white/10 text-sm">
        <div className="flex items-center gap-1.5 text-white/65">
          <Banknote size={14} />
          <span className="text-xs">Total</span>
        </div>
        <div className="text-right">
          <p className="font-semibold text-white">{formatoSoles(data.total)}</p>
          {!(data.total > 0) ? (
            <p className="text-[11px] text-white/60">Sin cotizar</p>
          ) : data.saldoPendiente > 0 ? (
            <p className="text-[11px] text-rose-400">
              Saldo {formatoSoles(data.saldoPendiente)}
            </p>
          ) : (
            <p className="text-[11px] text-emerald-400/80">Pagado</p>
          )}
        </div>
      </div>
      )}

      <div className="absolute inset-x-0 bottom-0 h-0.5 bg-brand-500 scale-x-0 group-hover:scale-x-100 transition-transform duration-200 rounded-b-2xl" />
    </button>
  );
}

// ======================
// DASHBOARD
// ======================
export default function OrdenesDashboard() {
  const {
    ordenes,
    crearDesdePlaca,
    cambiarEstado,
    obtenerCotizacion,
    agregarItem,
    eliminarItem,
    registrarPago,
    eliminarPago,
    obtenerResumenPagos,
  } = useOrdenesStore();
  const { vehiculos } = useVehiculosStore();
  const { servicios } = useCatalogoStore();

  //PERMISOS
  const can = useAuthStore((s) => s.can);
  const canOrdenes = can("ordenes.write");
  const canCotiz = can("cotizacion.write");
  const canPagos = can("pagos.write");

  const [search, setSearch] = useState("");
  const [filtroEstado, setFiltroEstado] = useState<string>("TODOS");
  const [saving, setSaving] = useState(false);

  //PAGOS
  const [resumenPagos, setResumenPagos] = useState<ResumenPagos | null>(null);
  const [loadingPagos, setLoadingPagos] = useState(false);

  const [pagoMonto, setPagoMonto] = useState("");
  const [pagoMetodo, setPagoMetodo] = useState<string>("YAPE");
  const [pagoComprobante, setPagoComprobante] = useState("");
  const [pagoObs, setPagoObs] = useState("");
  const [pagoError, setPagoError] = useState("");

  const METODOS = [
    "EFECTIVO",
    "YAPE",
    "PLIN",
    "TRANSFERENCIA",
    "TARJETA",
    "OTRO",
  ];

  // Detalle
  const [openDetail, setOpenDetail] = useState(false);
  const [seleccionada, setSeleccionada] = useState<OrdenTrabajo | null>(null);
  const [estadoEdit, setEstadoEdit] = useState<EstadoOT>("BORRADOR");
  const [detailError, setDetailError] = useState("");

  // Crear
  const [openCreate, setOpenCreate] = useState(false);
  const [placaCreate, setPlacaCreate] = useState("");
  const [busquedaPlaca, setBusquedaPlaca] = useState("");
  const [obsCreate, setObsCreate] = useState("");
  const [kmCreate, setKmCreate] = useState("");
  const [areasCreate, setAreasCreate] = useState<Area[]>([]);
  const [createError, setCreateError] = useState("");

  // Form nuevo ítem
  const [tab, setTab] = useState("resumen");
  const [cotizacion, setCotizacion] = useState<CotizacionResumen | null>(null);
  const [loadingCot, setLoadingCot] = useState(false);

  const [itemNombre, setItemNombre] = useState("");
  const [itemDesc, setItemDesc] = useState("");
  const [itemCant, setItemCant] = useState("1");
  const [itemPrecio, setItemPrecio] = useState("");
  const [itemDescmto, setItemDescmto] = useState("0");
  const [itemCatalogoId, setItemCatalogoId] = useState("");
  const [itemError, setItemError] = useState("");


  const cargarCotizacion = async (numeroOT: string) => {
    try {
      setLoadingCot(true);
      const cot = await obtenerCotizacion(numeroOT);
      setCotizacion(cot);
    } catch (err: any) {
      setDetailError(err?.message || "Error al cargar cotización");
    } finally {
      setLoadingCot(false);
    }
  };

  const cargarPagos = async (numeroOT: string) => {
    try {
      setLoadingPagos(true);
      const r = await obtenerResumenPagos(numeroOT);
      setResumenPagos(r);
    } catch (err: any) {
      setDetailError(err?.message || "Error al cargar pagos");
    } finally {
      setLoadingPagos(false);
    }
  };


  const abrirDetalle = (ot: OrdenTrabajo) => {
    setSeleccionada(ot);
    setEstadoEdit(ot.estado);
    setDetailError("");
    setTab("flujo");
    setCotizacion(null);
    setResumenPagos(null);
    resetPagoForm();
    setOpenDetail(true);
    cargarCotizacion(ot.numero);
    cargarPagos(ot.numero);
  };

  const resetPagoForm = () => {
    setPagoMonto("");
    setPagoMetodo("YAPE");
    setPagoComprobante("");
    setPagoObs("");
    setPagoError("");
  };
  const dataFiltrada = useMemo(() => {
    let list = ordenes;
    if (filtroEstado !== "TODOS") {
      list = list.filter((o) => o.estado === filtroEstado);
    }
    if (!search.trim()) return list;
    const term = search.toLowerCase().trim();
    return list.filter(
      (o) =>
        o.numero?.toLowerCase().includes(term) ||
        o.placa?.toLowerCase().includes(term) ||
        o.clienteNombre?.toLowerCase().includes(term) ||
        o.marca?.toLowerCase().includes(term) ||
        o.modelo?.toLowerCase().includes(term) ||
        o.estado?.toLowerCase().includes(term),
    );
  }, [ordenes, search, filtroEstado]);

  const placasFiltradas = useMemo(() => {
    if (!busquedaPlaca.trim()) return vehiculos.slice(0, 10);
    const term = busquedaPlaca.toUpperCase().trim();
    return vehiculos
      .filter(
        (v) =>
          v.placa.includes(term) ||
          v.clienteNombre?.toUpperCase().includes(term) ||
          v.marca?.toUpperCase().includes(term),
      )
      .slice(0, 10);
  }, [vehiculos, busquedaPlaca]);

  const guardarEstado = async () => {
    if (!seleccionada || !canOrdenes) return;
    if (estadoEdit === seleccionada.estado) {
      setOpenDetail(false);
      return;
    }
    try {
      setSaving(true);
      setDetailError("");
      const actualizada = await cambiarEstado(seleccionada.numero, estadoEdit);
      setSeleccionada(actualizada);
    } catch (err: any) {
      setDetailError(err?.message || "No se pudo cambiar el estado");
    } finally {
      setSaving(false);
    }
  };

  const abrirCrear = () => {
    if (!canOrdenes) return;
    setPlacaCreate("");
    setBusquedaPlaca("");
    setObsCreate("");
    setKmCreate("");
    setAreasCreate([]);
    setCreateError("");
    setOpenCreate(true);
  };

  const guardarNueva = async () => {
    if (!placaCreate.trim()) {
      setCreateError("Selecciona o escribe una placa");
      return;
    }
    try {
      setSaving(true);
      setCreateError("");
      const input: CrearOrdenInput = {
        placa: placaCreate.trim().toUpperCase(),
        observaciones: obsCreate.trim() || undefined,
        kilometraje: kmCreate ? Number(kmCreate) : undefined,
        areas: areasCreate,
      };
      const ot = await crearDesdePlaca(input);
      setOpenCreate(false);
      abrirDetalle(ot);
    } catch (err: any) {
      setCreateError(err?.message || "Error al crear la orden");
    } finally {
      setSaving(false);
    }
  };
  const resetItemForm = () => {
    setItemNombre("");
    setItemDesc("");
    setItemCant("1");
    setItemPrecio("");
    setItemDescmto("0");
    setItemCatalogoId("");
    setItemError("");
  };

  const onPickCatalogo = (value: any) => {
    const catalogoID = value.id;
    setItemCatalogoId(value.nombre);
    const s = servicios.find((x) => x.id === catalogoID);
    if (s) {
      setItemNombre(s.nombre);
      setItemDesc(s.descripcion || "");
      setItemPrecio(String(s.precioBase ?? 0));
    }
  };

  const guardarItem = async () => {
    if (!seleccionada) return;
    if (!itemNombre.trim()) {
      setItemError("Nombre obligatorio");
      return;
    }
    const precio = Number(itemPrecio);
    const cantidad = Number(itemCant) || 1;
    const descuento = Number(itemDescmto) || 0;
    if (isNaN(precio) || precio < 0) {
      setItemError("Precio inválido");
      return;
    }

    try {
      setSaving(true);
      setItemError("");
      const cot = await agregarItem({
        numeroOT: seleccionada.numero,
        nombre: itemNombre.trim(),
        descripcion: itemDesc.trim() || undefined,
        cantidad,
        precioUnitario: precio,
        descuento,
        servicioCatalogoId: itemCatalogoId || undefined,
      });
      setCotizacion(cot);
      resetItemForm();
    } catch (err: any) {
      setItemError(err?.message || "No se pudo agregar el ítem");
    } finally {
      setSaving(false);
    }
  };

  const borrarItem = async (itemId: string) => {
    if (!seleccionada) return;
    try {
      setSaving(true);
      const cot = await eliminarItem(seleccionada.numero, itemId);
      setCotizacion(cot);
    } catch (err: any) {
      setItemError(err?.message || "No se pudo eliminar");
    } finally {
      setSaving(false);
    }
  };

  const guardarPago = async () => {
    if (!seleccionada) return;
    const monto = Number(pagoMonto);
    if (isNaN(monto) || monto <= 0) {
      setPagoError("El monto debe ser mayor a 0");
      return;
    }

    try {
      setSaving(true);
      setPagoError("");
      const r = await registrarPago({
        numeroOT: seleccionada.numero,
        monto,
        metodo: pagoMetodo,
        comprobante: pagoComprobante.trim() || undefined,
        observaciones: pagoObs.trim() || undefined,
      });
      setResumenPagos(r);
      resetPagoForm();
      // opcional: refrescar cotización por si lees totales de ahí
      await cargarCotizacion(seleccionada.numero);
    } catch (err: any) {
      setPagoError(err?.message || "No se pudo registrar el pago");
    } finally {
      setSaving(false);
    }
  };

  const borrarPago = async (pagoId: string) => {
    if (!seleccionada) return;
    try {
      setSaving(true);
      const r = await eliminarPago(seleccionada.numero, pagoId);
      setResumenPagos(r);
      await cargarCotizacion(seleccionada.numero);
    } catch (err: any) {
      setPagoError(err?.message || "No se pudo eliminar el pago");
    } finally {
      setSaving(false);
    }
  };

  useEffect(() => {
    if (!seleccionada) return;
    const fresh = ordenes.find((o) => o.id === seleccionada.id);
    if (fresh) setSeleccionada(fresh);
  }, [ordenes, seleccionada?.id]);

  const tabs = [
    { value: "flujo", label: "Flujo", show: true },
    { value: "resumen", label: "Resumen", show: true },
    // precios: quien cotiza o tiene "montos.view" (no el jefe de taller ni marketing)
    { value: "cotizacion", label: "Cotiz.", show: canCotiz || can("montos.view") },
    { value: "pagos", label: "Pagos", show: canPagos },
    { value: "produccion", label: "Producción", show: true },
    { value: "finanzas", label: "Margen", show: can("finanzas.margen") },
  ].filter((t) => t.show);

  return (
    <div className="flex-1 w-full flex flex-col gap-6 p-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="flex items-center justify-center w-10 h-10 rounded-xl bg-brand-500/15 text-brand-300">
            <ClipboardList size={20} />
          </div>
          <div>
            <h1 className="text-xl font-semibold text-white">
              Órdenes de trabajo
            </h1>
            <p className="text-sm text-white/65">
              {dataFiltrada.length} de {ordenes.length} órdenes
            </p>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
          <Select
            items={{ TODOS: "Todos los estados", ...ESTADO_OT_LABEL }}
            value={filtroEstado}
            onValueChange={(value) => {
              if (value != null) setFiltroEstado(value);
            }}
          >
            <SelectTrigger className="w-full sm:w-44 bg-white/[0.07] border-white/10">
              <SelectValue placeholder="Estado" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="TODOS">Todos los estados</SelectItem>
              {ESTADOS.map((e) => (
                <SelectItem key={e} value={e}>
                  {estadoOT(e)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <div className="relative w-full sm:w-64">
            <Search
              size={16}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-white/60"
            />
            <Input
              className="pl-9 bg-white/[0.07] border-white/10 placeholder:text-white/40"
              placeholder="OT, placa, cliente..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          {can("ordenes.write") && (
            <Button
              onClick={abrirCrear}
              className="bg-brand-600 hover:bg-brand-500 text-white shrink-0"
            >
              <Plus size={16} className="mr-1.5" />
              Nueva OT
            </Button>
          )}
        </div>
      </div>

      {/* Grid */}
      <div className="flex-1">
        {dataFiltrada.length === 0 ? (
          <div className="flex items-center justify-center h-64">
            <div className="flex flex-col items-center gap-3 text-center">
              <ClipboardList size={32} className="text-white/35" />
              <p className="text-white/65 text-sm">
                {search || filtroEstado !== "TODOS"
                  ? "No hay órdenes con ese filtro"
                  : "No hay órdenes registradas"}
              </p>
              {!search && filtroEstado === "TODOS" && canOrdenes && (
                <Button
                  onClick={abrirCrear}
                  variant="outline"
                  className="border-white/10 "
                >
                  <Plus size={14} className="mr-1.5" />
                  Crear primera OT
                </Button>
              )}
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {dataFiltrada.map((ot) => (
              <OrdenCard key={ot.id} data={ot} onClick={abrirDetalle} />
            ))}
          </div>
        )}
      </div>

      {/* MODAL DETALLE */}
      <Dialog open={openDetail} onOpenChange={setOpenDetail}>
        <DialogContent className="bg-zinc-900 md:top-2 border-white/10 text-white sm:max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{seleccionada?.numero}</DialogTitle>
            <DialogDescription className="text-white/65">
              {seleccionada?.placa} · {seleccionada?.clienteNombre || "—"}
            </DialogDescription>
          </DialogHeader>
          {seleccionada && (
            <Tabs value={tab} onValueChange={setTab} className="w-full">
              <TabsList className="grid w-full bg-white/[0.07]" style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))` }}>
                {tabs.map((t) => (
                  <TabsTrigger key={t.value} value={t.value}>
                    {t.label}
                  </TabsTrigger>
                ))}
              </TabsList>

              <TabsContent value="flujo" className="mt-4">
                <FlujoTimeline ordenId={seleccionada.id} />
              </TabsContent>

              <TabsContent
                value="resumen"
                className="flex flex-col gap-4 mt-4 text-sm"
              >
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <p className="text-xs text-white/60 mb-1">Vehículo</p>
                    <p className="text-white">
                      {[seleccionada.marca, seleccionada.modelo]
                        .filter(Boolean)
                        .join(" ") || "—"}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-white/60 mb-1">Ingreso</p>
                    <p className="text-white">
                      {fmtDate(seleccionada.fechaIngreso, "dd/MM/yyyy HH:mm")}
                    </p>
                  </div>
                </div>

                {can("montos.view") && (
                <div className="grid grid-cols-3 gap-2 rounded-xl bg-white/[0.07] p-3">
                  <div>
                    <p className="text-[10px] text-white/60">Total</p>
                    <p className="font-medium text-white">
                      {formatoSoles(seleccionada.total)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] text-white/60">Pagado</p>
                    <p className="font-medium text-emerald-400">
                      {formatoSoles(seleccionada.totalPagado)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] text-white/60">Saldo</p>
                    <p
                      className={`font-medium ${
                        seleccionada.saldoPendiente > 0
                          ? "text-rose-400"
                          : "text-white/65"
                      }`}
                    >
                      {formatoSoles(seleccionada.saldoPendiente)}
                    </p>
                  </div>
                </div>
                )}

                {seleccionada.observaciones && (
                  <div>
                    <p className="text-xs text-white/60 mb-1">Observaciones</p>
                    <p className="text-white/85">
                      {seleccionada.observaciones}
                    </p>
                  </div>
                )}
                {canOrdenes ? (
                  <>
                    <div className="space-y-2">
                      <Label>Estado OT</Label>
                      <Select
                        items={ESTADO_OT_LABEL}
                        value={estadoEdit}
                        onValueChange={(v) =>
                          v != null && setEstadoEdit(v as EstadoOT)
                        }
                      >
                        <SelectTrigger className="bg-white/[0.07] border-white/10">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {ESTADOS.map((e) => (
                            <SelectItem key={e} value={e}>
                              {estadoOT(e)}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    {detailError && (
                      <p className="text-sm text-rose-400">{detailError}</p>
                    )}

                    <div className="flex justify-end gap-2 pt-2">
                      <Button
                        variant="outline"
                        onClick={() => setOpenDetail(false)}
                        className="border-white/10 "
                      >
                        Cerrar
                      </Button>
                      <Button
                        onClick={guardarEstado}
                        disabled={saving || estadoEdit === seleccionada.estado}
                        className="bg-brand-600 hover:bg-brand-500 text-white disabled:opacity-40"
                      >
                        {saving ? "Guardando..." : "Actualizar estado"}
                      </Button>
                    </div>
                  </>
                ) : (
                  <div className="flex justify-end pt-2">
                    <Button
                      variant="outline"
                      onClick={() => setOpenDetail(false)}
                      className="border-white/10 "
                    >
                      Cerrar
                    </Button>
                  </div>
                )}
              </TabsContent>

              {/* ===== COTIZACIÓN ===== */}
              <TabsContent
                value="cotizacion"
                className="flex flex-col gap-4 mt-4"
              >
                {loadingCot ? (
                  <p className="text-sm text-white/65 text-center py-6">
                    Cargando ítems...
                  </p>
                ) : (
                  <>
                    {/* Lista de ítems */}
                    <div className="space-y-2 max-h-48 overflow-y-auto">
                      {!cotizacion?.items?.length ? (
                        <p className="text-sm text-white/60 text-center py-4">
                          Sin ítems. Agrega un servicio.
                        </p>
                      ) : (
                        cotizacion.items.map((it: ItemCotizacion) => (
                          <div
                            key={it.id}
                            className="flex items-start justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.07] p-3 text-sm"
                          >
                            <div className="min-w-0">
                              <p className="font-medium text-white truncate">
                                {it.nombre}
                              </p>
                              <p className="text-xs text-white/60">
                                {it.cantidad} ×{" "}
                                {formatoSoles(it.precioUnitario)}
                                {it.descuento > 0
                                  ? ` − desc. ${formatoSoles(it.descuento)}`
                                  : ""}
                              </p>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <span className="text-emerald-400 font-medium">
                                {formatoSoles(it.subtotal)}
                              </span>
                              {canCotiz && (
                                <Button
                                  type="button"
                                  size="icon"
                                  variant="ghost"
                                  className="h-8 w-8 text-rose-400 hover:bg-rose-500/10"
                                  disabled={saving}
                                  onClick={() => borrarItem(it.id)}
                                >
                                  <Trash2 size={14} />
                                </Button>
                              )}
                            </div>
                          </div>
                        ))
                      )}
                    </div>

                    {/* Totales cotización */}
                    {cotizacion && (
                      <div className="flex justify-between text-sm border-t border-white/10 pt-2">
                        <span className="text-white/65">Total cotizado</span>
                        <span className="font-semibold text-white">
                          {formatoSoles(cotizacion.total)}
                        </span>
                      </div>
                    )}

                    {/* Form agregar */}
                    {canCotiz && (
                      <div className="space-y-3 rounded-xl border border-white/10 p-3">
                        <p className="text-xs font-medium text-brand-300 uppercase tracking-wide">
                          Agregar ítem
                        </p>

                        {servicios.length > 0 && (
                          <div className="space-y-2">
                            <Label className="text-xs">Desde catálogo</Label>
                            <Select
                              items={{ manual: "Manual", ...Object.fromEntries(servicios.map((s) => [s.id, s.nombre])) }}
                              value={itemCatalogoId || "manual"}
                              onValueChange={(v) => {
                                if (v === "manual") {
                                  setItemCatalogoId("");
                                  return;
                                }
                                onPickCatalogo(v);
                              }}
                            >
                              <SelectTrigger className="bg-white/[0.07] border-white/10">
                                <SelectValue placeholder="Elegir servicio..." />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="manual">Manual</SelectItem>
                                {servicios.map((s) => (
                                  <SelectItem key={s.id} value={s}>
                                    {s.nombre} — {formatoSoles(s.precioBase)}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>
                        )}

                        <div className="space-y-2">
                          <Label className="text-xs">Nombre *</Label>
                          <Input
                            value={itemNombre}
                            onChange={(e) => setItemNombre(e.target.value)}
                            className="bg-white/[0.07] border-white/10 h-9"
                          />
                        </div>

                        <div className="grid grid-cols-3 gap-2">
                          <div className="space-y-1">
                            <Label className="text-xs">Cant.</Label>
                            <Input
                              type="number"
                              min="1"
                              value={itemCant}
                              onChange={(e) => setItemCant(e.target.value)}
                              className="bg-white/[0.07] border-white/10 h-9"
                            />
                          </div>
                          <div className="space-y-1">
                            <Label className="text-xs">Precio</Label>
                            <Input
                              type="number"
                              min="0"
                              step="0.01"
                              value={itemPrecio}
                              onChange={(e) => setItemPrecio(e.target.value)}
                              className="bg-white/[0.07] border-white/10 h-9"
                            />
                          </div>
                          <div className="space-y-1">
                            <Label className="text-xs">Desc.</Label>
                            <Input
                              type="number"
                              min="0"
                              step="0.01"
                              value={itemDescmto}
                              onChange={(e) => setItemDescmto(e.target.value)}
                              className="bg-white/[0.07] border-white/10 h-9"
                            />
                          </div>
                        </div>

                        {itemError && (
                          <p className="text-xs text-rose-400">{itemError}</p>
                        )}
                        {can("cotizacion.write") ? (
                          <Button
                            type="button"
                            onClick={guardarItem}
                            disabled={saving}
                            className="w-full bg-brand-600 hover:bg-brand-500 text-white h-9"
                          >
                            <Plus size={14} className="mr-1.5" />
                            {saving ? "Agregando..." : "Agregar a la OT"}
                          </Button>
                        ) : null}
                      </div>
                    )}
                  </>
                )}
              </TabsContent>

              {/*PAGOS*/}
              <TabsContent value="pagos" className="flex flex-col gap-4 mt-4">
                {loadingPagos ? (
                  <p className="text-sm text-white/65 text-center py-6">
                    Cargando pagos...
                  </p>
                ) : (
                  <>
                    {/* Resumen montos */}
                    <div className="grid grid-cols-3 gap-2 rounded-xl bg-white/[0.07] p-3 text-sm">
                      <div>
                        <p className="text-[10px] text-white/60">Total OT</p>
                        <p className="font-medium text-white">
                          {formatoSoles(
                            resumenPagos?.total ?? seleccionada?.total ?? 0,
                          )}
                        </p>
                      </div>
                      <div>
                        <p className="text-[10px] text-white/60">Cobrado</p>
                        <p className="font-medium text-emerald-400">
                          {formatoSoles(
                            resumenPagos?.totalPagado ??
                              seleccionada?.totalPagado ??
                              0,
                          )}
                        </p>
                      </div>
                      <div>
                        <p className="text-[10px] text-white/60">Saldo</p>
                        <p
                          className={`font-medium ${
                            (resumenPagos?.saldoPendiente ??
                              seleccionada?.saldoPendiente ??
                              0) > 0
                              ? "text-rose-400"
                              : "text-white/65"
                          }`}
                        >
                          {formatoSoles(
                            resumenPagos?.saldoPendiente ??
                              seleccionada?.saldoPendiente ??
                              0,
                          )}
                        </p>
                      </div>
                    </div>

                    {/* Historial de pagos */}
                    <div className="space-y-2 max-h-40 overflow-y-auto">
                      {!resumenPagos?.pagos?.length ? (
                        <p className="text-sm text-white/60 text-center py-4">
                          Aún no hay pagos registrados
                        </p>
                      ) : (
                        resumenPagos.pagos.map((p) => (
                          <div
                            key={p.id}
                            className="flex items-start justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.07] p-3 text-sm"
                          >
                            <div className="min-w-0">
                              <p className="font-medium text-white">
                                {formatoSoles(p.monto)}
                                <span className="ml-2 text-xs text-emerald-400/90 font-normal">
                                  {metodoPago(p.metodo)}
                                </span>
                              </p>
                              <p className="text-xs text-white/60">
                                {p.fecha
                                  ? fmtDate(p.fecha, "dd/MM/yyyy HH:mm")
                                  : "—"}
                                {p.comprobante ? ` · ${p.comprobante}` : ""}
                              </p>
                              {p.observaciones && (
                                <p className="text-xs text-white/65 mt-0.5 truncate">
                                  {p.observaciones}
                                </p>
                              )}
                            </div>
                            <Button
                              type="button"
                              size="icon"
                              variant="ghost"
                              className="h-8 w-8 text-rose-400 hover:bg-rose-500/10 shrink-0"
                              disabled={saving}
                              onClick={() => borrarPago(p.id)}
                            >
                              <Trash2 size={14} />
                            </Button>
                          </div>
                        ))
                      )}
                    </div>

                    {/* Form registrar pago */}
                    <div className="space-y-3 rounded-xl border border-white/10 p-3">
                      <p className="text-xs font-medium text-brand-300 uppercase tracking-wide">
                        Registrar pago
                      </p>

                      <div className="grid grid-cols-2 gap-2">
                        <div className="space-y-1">
                          <Label className="text-xs">Monto (S/) *</Label>
                          <Input
                            type="number"
                            min="0.01"
                            step="0.01"
                            value={pagoMonto}
                            onChange={(e) => setPagoMonto(e.target.value)}
                            placeholder="100.00"
                            className="bg-white/[0.07] border-white/10 h-9"
                          />
                        </div>
                        <div className="space-y-1">
                          <Label className="text-xs">Método *</Label>
                          <Select
                            items={METODO_PAGO_LABEL}
                            value={pagoMetodo}
                            onValueChange={(value) => {
                              if (value != null) setPagoMetodo(value);
                            }}
                          >
                            <SelectTrigger className="bg-white/[0.07] border-white/10 h-9">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {METODOS.map((m) => (
                                <SelectItem key={m} value={m}>
                                  {metodoPago(m)}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                      </div>

                      <div className="space-y-1">
                        <Label className="text-xs">Comprobante</Label>
                        <Input
                          value={pagoComprobante}
                          onChange={(e) => setPagoComprobante(e.target.value)}
                          placeholder="OP-123 / Nro operación"
                          className="bg-white/[0.07] border-white/10 h-9"
                        />
                      </div>

                      <div className="space-y-1">
                        <Label className="text-xs">Nota del pago</Label>
                        <Input
                          value={pagoObs}
                          onChange={(e) => setPagoObs(e.target.value)}
                          placeholder="Ej. Adelanto del 50%"
                          className="bg-white/[0.07] border-white/10 h-9"
                        />
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          {["Adelanto", "Pago parcial", "Cancelación del saldo"].map((t) => (
                            <button
                              key={t}
                              type="button"
                              onClick={() => setPagoObs(t)}
                              className="text-[10px] px-2 py-1 rounded-md border border-white/10 bg-white/[0.07] text-white/75 hover:text-white hover:bg-white/10 transition"
                            >
                              {t}
                            </button>
                          ))}
                          {(resumenPagos?.saldoPendiente ?? 0) > 0 && (
                            <button
                              type="button"
                              onClick={() => {
                                setPagoMonto(String(resumenPagos!.saldoPendiente));
                                setPagoObs("Cancelación del saldo");
                              }}
                              className="text-[10px] px-2 py-1 rounded-md border border-emerald-500/30 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20 transition"
                            >
                              Pagar saldo ({formatoSoles(resumenPagos!.saldoPendiente)})
                            </button>
                          )}
                        </div>
                        <p className="text-[10px] text-white/55">
                          La foto del comprobante se podrá adjuntar cuando se habilite el almacenamiento de archivos.
                        </p>
                      </div>

                      {pagoError && (
                        <p className="text-xs text-rose-400">{pagoError}</p>
                      )}

                      <Button
                        type="button"
                        onClick={guardarPago}
                        disabled={saving}
                        className="w-full bg-brand-600 hover:bg-brand-500 text-white h-9"
                      >
                        <Plus size={14} className="mr-1.5" />
                        {saving ? "Registrando..." : "Registrar pago"}
                      </Button>
                    </div>
                  </>
                )}
              </TabsContent>

              <TabsContent value="produccion" className="mt-4">
                <ProduccionOrden ordenId={seleccionada.id} />
              </TabsContent>

              {can("finanzas.margen") && (
                <TabsContent value="finanzas" className="mt-4">
                  <FinanzasOrden ordenId={seleccionada.id} />
                </TabsContent>
              )}
            </Tabs>
          )}
        </DialogContent>
      </Dialog>

      {/* MODAL CREAR */}
      <Dialog open={openCreate} onOpenChange={setOpenCreate}>
        <DialogContent className="bg-zinc-900 border-white/10 text-white sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Nueva orden de trabajo</DialogTitle>
            <DialogDescription className="text-white/65">
              La OT se crea a partir de una placa registrada
            </DialogDescription>
          </DialogHeader>

          <div className="flex flex-col gap-4 py-2">
            <div className="space-y-2">
              <Label>
                Placa <span className="text-rose-400">*</span>
              </Label>
              <Input
                value={busquedaPlaca || placaCreate}
                onChange={(e) => {
                  const v = e.target.value.toUpperCase();
                  setBusquedaPlaca(v);
                  setPlacaCreate(v);
                }}
                placeholder="ABC-123"
                className="bg-white/[0.07] border-white/10 font-semibold tracking-wider"
              />
              <div className="max-h-36 overflow-y-auto rounded-lg border border-white/10 p-1 space-y-1">
                {placasFiltradas.length === 0 ? (
                  <p className="text-xs text-white/60 p-2 text-center">
                    No hay vehículos. Registra uno primero.
                  </p>
                ) : (
                  placasFiltradas.map((v) => (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => {
                        setPlacaCreate(v.placa);
                        setBusquedaPlaca(v.placa);
                      }}
                      className={`w-full text-left px-3 py-2 rounded-md text-sm transition-colors ${
                        placaCreate === v.placa
                          ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/30"
                          : "hover:bg-white/[0.07] text-white/85"
                      }`}
                    >
                      <span className="font-semibold tracking-wide">
                        {v.placa}
                      </span>
                      <span className="text-white/60 ml-2 text-xs">
                        {v.marca} {v.modelo}
                        {v.clienteNombre ? ` · ${v.clienteNombre}` : ""}
                      </span>
                    </button>
                  ))
                )}
              </div>
            </div>

            <div className="space-y-2">
              <Label>Áreas de trabajo</Label>
              <div className="flex flex-wrap gap-2">
                {AREAS.map((a) => {
                  const on = areasCreate.includes(a);
                  return (
                    <button
                      key={a}
                      type="button"
                      onClick={() =>
                        setAreasCreate((prev) =>
                          on ? prev.filter((x) => x !== a) : [...prev, a],
                        )
                      }
                      className={`px-3 h-8 rounded-lg border text-xs transition active:scale-95 ${
                        on ? "font-medium" : "border-white/10 text-white/65 hover:text-white"
                      }`}
                      style={
                        on
                          ? {
                              color: PASOS[a].hex,
                              borderColor: `${PASOS[a].hex}66`,
                              backgroundColor: `${PASOS[a].hex}1a`,
                            }
                          : undefined
                      }
                    >
                      {on ? "✓ " : ""}
                      {AREA_LABEL[a]}
                    </button>
                  );
                })}
              </div>
              <p className="text-[11px] text-white/60">
                Puede ser solo planchado, solo pintura o ambos. Se puede cambiar después en la pestaña Flujo.
              </p>
            </div>

            <div className="space-y-2">
              <Label>Kilometraje</Label>
              <Input
                type="number"
                value={kmCreate}
                onChange={(e) => setKmCreate(e.target.value)}
                placeholder="45000"
                className="bg-white/[0.07] border-white/10"
              />
            </div>

            <div className="space-y-2">
              <Label>Observaciones</Label>
              <Input
                value={obsCreate}
                onChange={(e) => setObsCreate(e.target.value)}
                placeholder="Rayón lateral, etc."
                className="bg-white/[0.07] border-white/10"
              />
            </div>

            {createError && (
              <p className="text-sm text-rose-400">{createError}</p>
            )}
          </div>

          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setOpenCreate(false)}
              disabled={saving}
              className="border-white/10"
            >
              <X size={14} className="mr-1.5" />
              Cancelar
            </Button>
            <Button
              onClick={guardarNueva}
              disabled={saving}
              className="bg-brand-600 hover:bg-brand-500 text-white"
            >
              {saving ? "Creando..." : "Crear OT"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
