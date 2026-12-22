"use client";

import { ESTADO_OT_LABEL, estadoOT } from "@/lib/etiquetas";
import { useMemo, useState } from "react";
import { useStatsStore, type StatsFiltros } from "@/stores/useStatsStore"; // ajusta la ruta
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Users,
  Car,
  Wrench,
  CheckCircle2,
  PackageCheck,
  AlertCircle,
  Search,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  LineChart,
  Line,
  Legend,
  Cell,
} from "recharts";
import { formatDate } from "date-fns";
import { useClientesStore } from "@/stores/useClientesStore";
import { useVehiculosStore } from "@/stores/useVehiculosStore";
import { useOrdenesStore } from "@/stores/useOrdenesStore";
import AvanceOverview from "@/components/dashboard/avanceOverview";
import { useAuthStore } from "@/stores/useAuthStore";
import { cn } from "@/lib/utils";
import { useFilaVisualizador } from "@/components/flujo/IrVisualizador";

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
    minimumFractionDigits: 0,
  }).format(n);

const now = new Date();
const initialDate = formatDate(now, "yyyy-MM-dd");

function KpiCard({
  title,
  value,
  icon: Icon,
  subtitle,
  accent = "emerald",
}: {
  title: string;
  value: string | number;
  icon: any;
  subtitle?: string;
  accent?: "emerald" | "amber" | "sky" | "rose" | "violet";
}) {
  const accents = {
    emerald: "bg-emerald-500/15 text-emerald-400",
    amber: "bg-amber-500/15 text-amber-400",
    sky: "bg-sky-500/15 text-sky-400",
    rose: "bg-rose-500/15 text-rose-400",
    violet: "bg-violet-500/15 text-violet-400",
  };

  return (
    <Card>
      <CardContent className="p-5">
        <div className="flex items-start justify-between">
          <div>
            <p className="text-sm text-white/65">{title}</p>
            <p className="text-2xl font-semibold text-white mt-1">{value}</p>
            {subtitle && (
              <p className="text-xs text-white/60 mt-1">{subtitle}</p>
            )}
          </div>
          <div
            className={`flex items-center justify-center w-10 h-10 rounded-xl ${accents[accent]}`}
          >
            <Icon size={18} />
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

export default function MainDashboard() {
  const [filtros, setFiltros] = useState<StatsFiltros>({
    desde: initialDate,
    hasta: initialDate,
    estado: "",
    placa: "",
  });

  const [openMobile, setOpenMobile] = useState(true);

  const [aplicados, setAplicados] = useState<StatsFiltros>({});
  const clientes = useClientesStore((s) => s.clientes);
  const vehiculos = useVehiculosStore((s) => s.vehiculos);
  const ordenes = useOrdenesStore((s) => s.ordenes);
  const computeDashboard = useStatsStore((s) => s.computeDashboard);
  // precios, cobros y saldos solo para quien tiene "montos.view"
  const verMontos = useAuthStore((s) => s.can)("montos.view");
  const fila = useFilaVisualizador();
  const aplicarFiltros = () => setAplicados({ ...filtros });
  const limpiarFiltros = () => {
    const vacios = {
      desde: initialDate,
      hasta: initialDate,
      estado: "",
      placa: "",
    };
    setFiltros(vacios);
    setAplicados({});
  };

  const data = useMemo(() => {
    return computeDashboard(aplicados);
  }, [clientes, vehiculos, ordenes, aplicados, computeDashboard]);

  const pieData =
    data?.porEstado.map((e) => ({
      name: estadoOT(e.estado),
      value: e.cantidad,
      color: COLORES_ESTADO[e.estado] || "#94a3b8",
    })) || [];

  return (
    <div className="flex-1 w-full min-h-full flex flex-col p-4 md:p-6 gap-4">
      {/* Header */}
      <div className="flex h-16 flex-col lg:flex-row lg:items-center justify-between gap-4 shrink-0">
        <div>
          <h1 className="text-xl font-semibold text-white">Dashboard</h1>
          <p className="text-sm text-white/65">
            Resumen operativo de Renova Car Service
          </p>
        </div>
      </div>

      {/* Avance en vivo (flujo, áreas, almacén, actividad) */}
      <AvanceOverview />

      <div className="flex items-center gap-3 pt-2 shrink-0">
        <p className="text-xs uppercase tracking-wider text-white/60">
          Estadísticas por período
        </p>
        <div className="h-px flex-1 bg-white/10" />
      </div>

      {/* Filtros */}
      <Card className="flex h-fit bg-white/10 p-4 shrink-0">
        <CardContent className="text-white grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="flex md:hidden justify-between">
            <div>Filtros</div>{" "}
            <div onClick={() => setOpenMobile(!openMobile)}>
              {openMobile ? <ChevronUp /> : <ChevronDown />}
            </div>
          </div>
          {openMobile && (
            <>
              <div>
                <label className="text-xs text-white/60 mb-1 block">
                  Desde
                </label>
                <Input
                  type="date"
                  value={filtros.desde || ""}
                  onChange={(e) =>
                    setFiltros((f) => ({ ...f, desde: e.target.value }))
                  }
                  className="bg-white/[0.07] text-white border-white/10"
                />
              </div>
              <div>
                <label className="text-xs text-white/60 mb-1 block">
                  Hasta
                </label>
                <Input
                  type="date"
                  value={filtros.hasta || ""}
                  onChange={(e) =>
                    setFiltros((f) => ({ ...f, hasta: e.target.value }))
                  }
                  className="bg-white/[0.07] border-white/10 text-white"
                />
              </div>
              <div>
                <label className="text-xs text-white/60 mb-1 block">
                  Estado
                </label>
                <Select
                  items={{ TODOS: "Todos", ...ESTADO_OT_LABEL }}
                  value={filtros.estado || "TODOS"}
                  onValueChange={(v) =>
                    setFiltros((f: any) => ({
                      ...f,
                      estado: v === "TODOS" ? "" : v,
                    }))
                  }
                >
                  <SelectTrigger className="bg-white/[0.07] border-white/10">
                    <SelectValue placeholder="Todos" />
                  </SelectTrigger>
                  <SelectContent side="top">
                    <SelectItem value="TODOS">Todos</SelectItem>
                    {Object.entries(ESTADO_OT_LABEL).map(([v, l]) => (
                      <SelectItem key={v} value={v}>
                        {l}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <label className="text-xs text-white/60 mb-1 block">
                  Placa
                </label>
                <div className="relative">
                  <Search
                    size={14}
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-white/60"
                  />
                  <Input
                    placeholder="ABC-123"
                    value={filtros.placa || ""}
                    onChange={(e) =>
                      setFiltros((f) => ({ ...f, placa: e.target.value }))
                    }
                    className="pl-9 bg-white/[0.07] border-white/10"
                  />
                </div>
              </div>
              <div className="flex items-end gap-2">
                <Button
                  onClick={aplicarFiltros}
                  className="flex-1 bg-brand-600 hover:bg-brand-500 text-white"
                >
                  Filtrar
                </Button>
                <Button
                  variant="outline"
                  onClick={limpiarFiltros}
                  className="border-white/10 text-black"
                >
                  Limpiar
                </Button>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      <div className="flex-1 w-full overflow-y-auto lg:px-12 py-4 flex flex-col gap-4">
        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4">
          <KpiCard
            title="Clientes"
            value={data.resumen.clientes}
            icon={Users}
            accent="sky"
          />
          <KpiCard
            title="Vehículos"
            value={data.resumen.vehiculos}
            icon={Car}
            accent="violet"
          />
          <KpiCard
            title="En proceso"
            value={data.resumen.enProceso}
            icon={Wrench}
            accent="amber"
          />
          <KpiCard
            title="Listos"
            value={data.resumen.listas}
            icon={PackageCheck}
            accent="emerald"
          />
          <KpiCard
            title="Entregados"
            value={data.resumen.entregadas}
            icon={CheckCircle2}
            accent="emerald"
          />
          {verMontos && (
            <KpiCard
              title="Por cobrar"
              value={formatoSoles(data.finanzas.totalPorCobrar)}
              icon={AlertCircle}
              accent="rose"
              subtitle={`${data.finanzas.margenCobrado}% cobrado`}
            />
          )}
        </div>

        {/* Finanzas + Estados */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {/* Finanzas */}
          {verMontos && (
            <Card className="lg:col-span-1">
              <CardHeader className="pb-2">
                <CardTitle className="text-base text-white">Finanzas</CardTitle>
                <CardDescription>Resumen del período</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex justify-between items-center">
                  <span className="text-sm text-white/65">Facturado</span>
                  <span className="font-semibold text-white">
                    {formatoSoles(data.finanzas.totalFacturado)}
                  </span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-sm text-white/65">Cobrado</span>
                  <span className="font-semibold text-emerald-400">
                    {formatoSoles(data.finanzas.totalCobrado)}
                  </span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-sm text-white/65">Por cobrar</span>
                  <span className="font-semibold text-rose-400">
                    {formatoSoles(data.finanzas.totalPorCobrar)}
                  </span>
                </div>
                <div className="pt-2 border-t border-white/10">
                  <div className="flex justify-between text-xs text-white/60 mb-1">
                    <span>Progreso de cobro</span>
                    <span>{data.finanzas.margenCobrado}%</span>
                  </div>
                  <div className="h-2 rounded-full bg-white/10 overflow-hidden">
                    <div
                      className="h-full bg-emerald-500 rounded-full transition-all"
                      style={{ width: `${data.finanzas.margenCobrado}%` }}
                    />
                  </div>
                </div>
              </CardContent>
            </Card>
          )}

          {/* Gráfico por estado */}
          <Card className={verMontos ? "lg:col-span-2" : "lg:col-span-3"}>
            <CardHeader className="pb-2">
              <CardTitle className="text-base text-white">
                Órdenes por estado
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="h-56 ">
                {pieData.length === 0 ? (
                  <div className="flex items-center justify-center h-full text-white/60 text-sm">
                    Sin datos
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={pieData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#fafafa20" />
                      <XAxis
                        dataKey="name"
                        tick={{ fill: "white", fontSize: 11 }}
                      />
                      <YAxis
                        tick={{ fill: "white", fontSize: 11 }}
                        allowDecimals={false}
                      />
                      <Tooltip
                        cursor={{ fill: "#82181a30" }}
                        contentStyle={{
                          fontSize: "14px",
                          background: "black",
                          color: "white",
                          border: "1px solid #333",
                          borderRadius: 8,
                        }}
                      />
                      <Bar
                        fill="white"
                        dataKey="value"
                        name="Órdenes"
                        radius={[6, 6, 0, 0]}
                      >
                        {pieData.map((entry, i) => (
                          <Cell key={i} fill={entry.color} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </div>
            </CardContent>
          </Card>
        </div>
        {/* Ventas por día + Taller */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {verMontos && (
            <Card className="lg:col-span-2">
              <CardHeader className="pb-2">
                <CardTitle className="text-base text-white">
                  Facturación por día
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="h-56">
                  {data.ventasPorDia.length === 0 ? (
                    <div className="flex items-center justify-center h-full text-white/60 text-sm">
                      Sin datos en el período
                    </div>
                  ) : (
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={data.ventasPorDia}>
                        <CartesianGrid
                          strokeDasharray="3 3"
                          stroke="#ffffff10"
                        />
                        <XAxis
                          dataKey="fecha"
                          tick={{ fill: "#ffffff60", fontSize: 10 }}
                          tickFormatter={(v) =>
                            formatDate(new Date(v), "dd/MM")
                          }
                          axisLine={false}
                        />
                        <YAxis
                          tick={{ fill: "#ffffff60", fontSize: 11 }}
                          axisLine={false}
                        />
                        <Tooltip
                          contentStyle={{
                            background: "#1a1a1a",
                            border: "1px solid #333",
                            borderRadius: 8,
                          }}
                          formatter={(value: any) => formatoSoles(value)}
                          labelFormatter={(l: any) =>
                            formatDate(new Date(l), "dd MMM yyyy")
                          }
                        />
                        <Legend />
                        <Line
                          type="monotone"
                          dataKey="facturado"
                          stroke="#10b981"
                          strokeWidth={2}
                          dot={false}
                          name="Facturado"
                        />
                        <Line
                          type="monotone"
                          dataKey="cobrado"
                          stroke="#38bdf8"
                          strokeWidth={2}
                          dot={false}
                          name="Cobrado"
                        />
                      </LineChart>
                    </ResponsiveContainer>
                  )}
                </div>
              </CardContent>
            </Card>
          )}

          {/* Vehículos en taller */}
          <Card className={verMontos ? "" : "lg:col-span-3"}>
            <CardHeader className="pb-2">
              <CardTitle className="text-base text-white">En taller</CardTitle>
              <CardDescription>
                {data.vehiculosEnTaller.total} vehículo(s) activos
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="space-y-2 max-h-52 overflow-y-auto">
                {data.vehiculosEnTaller.porEtapa.length === 0 ? (
                  <p className="text-sm text-white/60">Nada en producción</p>
                ) : (
                  data.vehiculosEnTaller.porEtapa.map((e) => (
                    <div
                      key={e.etapa}
                      className="flex items-center justify-between py-2 border-b border-white/[0.08] last:border-0"
                    >
                      <span className="text-sm text-white/80">
                        {estadoOT(e.etapa)}
                      </span>
                      <span className="text-sm font-medium text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-md">
                        {e.cantidad}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </CardContent>
          </Card>
        </div>
        {/* Últimas órdenes */}
        <Card className="">
          <CardHeader className="pb-2">
            <CardTitle className="text-base text-white">
              Últimas órdenes
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="overflow-x-auto">
              <table className="w-full text-sm table-fixed">
                <thead>
                  <tr className="text-left text-white/60 border-b border-white/10">
                    {/* Las 7 columnas exactas con el ancho arbitrario válido */}
                    <th className="pb-3 font-medium w-[100px]!">OT</th>
                    <th className="pb-3 font-medium w-[100px]!">Placa</th>
                    <th className="pb-3 font-medium w-[100px]!">Cliente</th>
                    <th className="pb-3 font-medium w-[100px]!">Estado</th>
                    {verMontos && (
                      <th className="pb-3 font-medium  w-[100px]!">Total</th>
                    )}
                    {verMontos && (
                      <th className="pb-3 font-medium  w-[100px]!">Saldo</th>
                    )}
                    <th className="pb-3 font-medium  w-[100px]!">Fecha</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.08]">
                  {data.ultimasOrdenes.map((ot) => (
                    <tr
                      key={ot.numero}
                      {...fila({ numero: ot.numero })}
                      className={cn("border-b border-white/[0.08] hover:bg-white/[0.07] transition-colors", fila({ numero: ot.numero }).className)}
                    >
                      <td className="py-3 font-medium text-emerald-400 truncate">
                        {ot.numero}
                      </td>
                      <td className="py-3 text-white truncate">{ot.placa}</td>
                      <td className="py-3 text-white/80 truncate">
                        {ot.cliente}
                      </td>
                      <td className="py-3 truncate">
                        <span
                          className="text-xs px-2 py-1 rounded-md inline-block"
                          style={{
                            backgroundColor: `${COLORES_ESTADO[ot.estado] || "#94a3b8"}20`,
                            color: COLORES_ESTADO[ot.estado] || "#94a3b8",
                          }}
                        >
                          {estadoOT(ot.estado)}
                        </span>
                      </td>
                      {verMontos && (
                        <>
                          <td className="py-3  text-white truncate">
                            {formatoSoles(ot.total)}
                          </td>
                          <td className="py-3  truncate">
                            <span
                              className={
                                ot.saldoPendiente > 0
                                  ? "text-rose-400"
                                  : "text-white/60"
                              }
                            >
                              {formatoSoles(ot.saldoPendiente)}
                            </span>
                          </td>
                        </>
                      )}
                      <td className="py-3  text-white/65 truncate">
                        {formatDate(
                          new Date(ot.fecha || Date.now()),
                          "dd/MM/yyyy",
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
