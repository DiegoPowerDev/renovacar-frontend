// src/lib/asistente/ejecutor.ts — NAVEGADOR
// Ejecuta las herramientas del asistente con la sesión del usuario,
// reutilizando los stores. Las reglas de Firestore siguen aplicando:
// el asistente no puede hacer nada que el usuario no pueda hacer.

import { useAuthStore } from "@/stores/useAuthStore";
import { useOrdenesStore, fotosRecepcionFaltantes, type OrdenTrabajo } from "@/stores/useOrdenesStore";
import { useClientesStore } from "@/stores/useClientesStore";
import { useVehiculosStore } from "@/stores/useVehiculosStore";
import { useCatalogoStore } from "@/stores/useCatalogoStore";
import { useAlmacenStore, nivelStock, type Material } from "@/stores/useAlmacenStore";
import { useCajaStore } from "@/stores/useCajaStore";
import {
  usePersonalStore,
  usoDeCuota,
  ROLES_RECEPTORES,
  PERIODO_LABEL,
  type Persona,
} from "@/stores/usePersonalStore";
import { useRegistroStore } from "@/stores/useRegistroStore";
import {
  PASOS,
  AREAS,
  AREA_LABEL,
  faltantesParaTerminar,
  estadoPaso,
  type Area,
  ESTADO_PASO_LABEL,
  columnaTablero,
  pasosDeOrden,
  resumenFlujo,
  type PasoId,
} from "@/lib/flujo";
import { actorActual, conOrigen, registrarActividad } from "@/lib/actividad";
import type { Cliente } from "@/stores/useClientesStore";
import type { Vehiculo } from "@/stores/useVehiculosStore";
import { HERRAMIENTAS_POR_NOMBRE } from "@/lib/asistente/herramientas";
// ejecutorAdmin importa los resolvedores de este archivo (solo los usa al ejecutar, no al cargar)
import { ACCIONES_ADMIN, CONSULTAS_ADMIN, ETIQUETA_ADMIN } from "@/lib/asistente/ejecutorAdmin";
import { estadoCotizacion, estadoOT, metodoPago, nivelStockLabel, tipoMovimiento } from "@/lib/etiquetas";

type Args = Record<string, unknown>;

/** Tarjeta de confirmación que el chat muestra antes de una escritura */
export type Propuesta = {
  titulo: string;
  lineas: { etiqueta: string; valor: string }[];
  avisos: string[];
  tono: "emerald" | "sky" | "amber" | "rose" | "violet";
  ejecutar: () => Promise<unknown>;
};

// ---------------- utilidades ----------------
const norm = (s: unknown) =>
  String(s ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
const normPlaca = (s: unknown) => String(s ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
// sin "montos.view" (técnicos, áreas, jefe de taller) los importes no se revelan
const soles = (n: number) => (can("montos.view") ? `S/ ${(Number(n) || 0).toFixed(2)}` : "(oculto para tu rol)");
const red = (n: number) => Math.round(n * 100) / 100;
const fecha = (d?: Date | null) =>
  d ? d.toLocaleDateString("es-PE", { day: "2-digit", month: "short", year: "numeric" }) : null;
const fechaHora = (d?: Date | null) =>
  d
    ? d.toLocaleString("es-PE", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })
    : null;
const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const num = (v: unknown) => (typeof v === "number" ? v : Number(v));
const DIA = 86_400_000;

function can(p: Parameters<ReturnType<typeof useAuthStore.getState>["can"]>[0]) {
  return useAuthStore.getState().can(p);
}

/** Espera a que un store termine de cargar (suscripciones bajo demanda) */
async function esperar(listo: () => boolean, ms = 8000) {
  const t0 = Date.now();
  while (!listo() && Date.now() - t0 < ms) {
    await new Promise((r) => setTimeout(r, 150));
  }
}

const activa = (o: OrdenTrabajo) => o.estado !== "CANCELADA" && o.estado !== "ENTREGADO";

function etapaLabel(o: OrdenTrabajo) {
  const c = columnaTablero(o);
  if (c === "CANCELADA") return "Cancelada";
  if (c === "FINALIZADA") return "Finalizada";
  return PASOS[c].label;
}

function resumenOrden(o: OrdenTrabajo, ahora = Date.now()) {
  const r = resumenFlujo(o);
  return {
    numero: o.numero,
    placa: o.placa,
    vehiculo: [o.marca, o.modelo].filter(Boolean).join(" ") || null,
    cliente: o.clienteNombre || null,
    estado: estadoOT(o.estado),
    etapa_actual: etapaLabel(o),
    progreso: `${r.progreso}%`,
    areas: o.areas.map((a) => AREA_LABEL[a]),
    total: soles(o.total),
    pagado: soles(o.totalPagado),
    saldo: soles(o.saldoPendiente),
    ingreso: fecha(o.fechaIngreso),
    fecha_prometida: fecha(o.fechaPrometida),
    atrasada: !!(o.fechaPrometida && activa(o) && o.fechaPrometida.getTime() < ahora),
    observada: r.pasos.some((p) => p.estado === "OBSERVADO"),
  };
}

export async function resolverOrden(ref: unknown): Promise<OrdenTrabajo> {
  const txt = str(ref);
  if (!txt) throw new Error("Indica el número de orden o la placa");
  const ordenes = useOrdenesStore.getState().ordenes;
  const up = txt.toUpperCase();

  let o = ordenes.find((x) => x.numero.toUpperCase() === up);
  if (!o && /^\d+$/.test(txt)) {
    // "3" o "000003" → OT-AAAA-000003 más reciente
    o = ordenes.find((x) => Number(x.numero.split("-").pop()) === Number(txt));
  }
  if (!o) {
    const p = normPlaca(txt);
    const deLaPlaca = ordenes.filter((x) => normPlaca(x.placa) === p);
    o = deLaPlaca.find(activa) ?? deLaPlaca[0];
  }
  if (!o) {
    const st = useOrdenesStore.getState();
    o = (await st.findByNumero(up)) ?? (await st.findByPlaca(txt))[0] ?? undefined;
  }
  if (!o) throw new Error(`No encontré ninguna orden con "${txt}"`);
  return o;
}

export function resolverMaterial(ref: unknown): Material {
  const t = norm(ref);
  if (!t) throw new Error("Indica el material");
  const mats = useAlmacenStore.getState().materiales.filter((m) => m.activo !== false);
  const exacto = mats.find((m) => norm(m.codigo) === t || norm(m.nombre) === t);
  if (exacto) return exacto;
  const parcial = mats.filter((m) => norm(m.nombre).includes(t) || norm(m.codigo).includes(t));
  if (parcial.length === 1) return parcial[0];
  if (parcial.length > 1) {
    throw new Error(
      `"${String(ref)}" coincide con varios materiales: ${parcial
        .slice(0, 6)
        .map((m) => m.nombre)
        .join(", ")}. Pide al usuario que precise.`,
    );
  }
  throw new Error(`No existe el material "${String(ref)}" en el almacén`);
}

function resolverPersona(ref: unknown, lista: Persona[]): Persona {
  const t = norm(ref);
  if (!t) throw new Error("Indica el técnico");
  const exacto = lista.find((p) => norm(p.nombre) === t || norm(p.email) === t);
  if (exacto) return exacto;
  const parcial = lista.filter((p) => norm(p.nombre).includes(t) || norm(p.email).includes(t));
  if (parcial.length === 1) return parcial[0];
  if (parcial.length > 1) {
    throw new Error(`"${String(ref)}" coincide con: ${parcial.map((p) => p.nombre).join(", ")}. Pide que precise.`);
  }
  throw new Error(`No encontré al técnico "${String(ref)}"`);
}

function pasoValido(v: unknown): PasoId {
  const p = str(v).toUpperCase() as PasoId;
  if (!PASOS[p]) throw new Error(`Paso inválido: ${String(v)}`);
  return p;
}

export function resolverCliente(ref: unknown): Cliente {
  const t = norm(ref);
  const dig = String(ref ?? "").replace(/\D/g, "");
  if (!t) throw new Error("Indica el cliente");
  const cs = useClientesStore.getState().clientes;
  const exacto = cs.find(
    (c) =>
      norm(c.nombre) === t ||
      (dig.length >= 6 && [c.dniRuc, c.telefono, c.whatsapp].some((v) => String(v ?? "").replace(/\D/g, "") === dig)),
  );
  if (exacto) return exacto;
  const parcial = cs.filter((c) => norm(c.nombre).includes(t));
  if (parcial.length === 1) return parcial[0];
  if (parcial.length > 1) {
    throw new Error(`"${String(ref)}" coincide con varios clientes: ${parcial.slice(0, 6).map((c) => c.nombre).join(", ")}. Pide que precise (DNI o teléfono).`);
  }
  throw new Error(`No encontré al cliente "${String(ref)}". Si es nuevo, primero créalo con crear_cliente.`);
}

export function resolverVehiculo(ref: unknown): Vehiculo {
  const p = normPlaca(ref);
  if (!p) throw new Error("Indica la placa");
  const v = useVehiculosStore.getState().vehiculos.find((x) => normPlaca(x.placa) === p);
  if (!v) throw new Error(`No hay ningún vehículo con placa ${String(ref)}`);
  return v;
}

/** Línea "antes → después" para las tarjetas de edición */
const vacio = (v: unknown) => (v === null || v === undefined || v === "" ? "—" : String(v));
function cambio(etiqueta: string, antes: unknown, despues: unknown) {
  return { etiqueta, valor: `${vacio(antes)} → ${vacio(despues)}` };
}
const tiene = (a: Args, k: string) => a[k] !== undefined && a[k] !== null;

function rangoDias(desde: unknown, hasta: unknown) {
  const hoy = new Date();
  const ini = str(desde) ? new Date(`${str(desde)}T00:00:00`) : new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate());
  const finBase = str(hasta) ? new Date(`${str(hasta)}T00:00:00`) : new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate());
  if (isNaN(ini.getTime()) || isNaN(finBase.getTime())) throw new Error("Fecha inválida, usa AAAA-MM-DD");
  return { ini: ini.getTime(), fin: finBase.getTime() + DIA };
}

// ---------------- consultas ----------------
type Consulta = (a: Args) => Promise<unknown> | unknown;

const CONSULTAS: Record<string, Consulta> = {
  resumen_taller: () => {
    const ahora = Date.now();
    const ordenes = useOrdenesStore.getState().ordenes;
    const activas = ordenes.filter(activa);
    const porEtapa: Record<string, number> = {};
    for (const o of activas) {
      const e = etapaLabel(o);
      porEtapa[e] = (porEtapa[e] || 0) + 1;
    }
    const atrasadas = activas.filter((o) => o.fechaPrometida && o.fechaPrometida.getTime() < ahora);
    const observadas = activas.filter((o) => resumenFlujo(o).pasos.some((p) => p.estado === "OBSERVADO"));
    const fechaEntrega = (o: OrdenTrabajo) => o.entrega?.fecha ?? o.flujo?.ENTREGA?.fin ?? null;
    const entregadas7 = ordenes.filter((o) => {
      const f = fechaEntrega(o);
      return f && ahora - f.getTime() < 7 * DIA;
    });
    const ingresosHoy = ordenes.filter(
      (o) => o.fechaIngreso && new Date(o.fechaIngreso).toDateString() === new Date(ahora).toDateString(),
    );
    return {
      vehiculos_en_taller: activas.length,
      por_etapa: porEtapa,
      ingresaron_hoy: ingresosHoy.map((o) => `${o.numero} · ${o.placa}`),
      atrasadas: atrasadas.map((o) => resumenOrden(o, ahora)),
      observadas: observadas.map((o) => `${o.numero} · ${o.placa} · ${etapaLabel(o)}`),
      entregadas_ultimos_7_dias: entregadas7.length,
      saldo_por_cobrar_en_taller: soles(activas.reduce((a, o) => a + Math.max(0, o.saldoPendiente), 0)),
    };
  },

  buscar_ordenes: (a) => {
    const t = norm(a.texto);
    const tp = normPlaca(a.texto);
    const etapa = str(a.etapa).toUpperCase();
    const limite = Math.min(Math.max(num(a.limite) || 15, 1), 50);
    let lista = useOrdenesStore.getState().ordenes;
    if (!a.incluir_entregadas && !etapa) lista = lista.filter(activa);
    if (t) {
      lista = lista.filter(
        (o) =>
          norm(o.numero).includes(t) ||
          (tp && normPlaca(o.placa).includes(tp)) ||
          norm(o.clienteNombre).includes(t) ||
          norm(`${o.marca ?? ""} ${o.modelo ?? ""}`).includes(t),
      );
    }
    if (etapa) lista = lista.filter((o) => columnaTablero(o) === etapa);
    if (a.con_saldo) lista = lista.filter((o) => o.saldoPendiente > 0 && o.estado !== "CANCELADA");
    const ahora = Date.now();
    return {
      encontradas: lista.length,
      mostrando: Math.min(lista.length, limite),
      ordenes: lista.slice(0, limite).map((o) => resumenOrden(o, ahora)),
    };
  },

  detalle_orden: async (a) => {
    const o = await resolverOrden(a.numero_o_placa);
    const r = resumenFlujo(o);
    let pagos: unknown = "sin permiso para ver pagos";
    try {
      const rp = await useOrdenesStore.getState().obtenerResumenPagos(o.numero);
      pagos = rp.pagos.map((p) => ({
        monto: soles(p.monto),
        metodo: metodoPago(p.metodo),
        fecha: fechaHora(p.fecha),
        nota: p.observaciones || null,
        registrado_por: p.registradoPor || null,
      }));
    } catch {
      /* reglas: el rol no puede leer pagos */
    }
    let cotizacion: unknown = null;
    try {
      const c = await useOrdenesStore.getState().obtenerCotizacion(o.numero);
      cotizacion = {
        estado: estadoCotizacion(c.estadoCotizacion),
        items: c.items.map((i) => `${i.cantidad} × ${i.nombre} · ${soles(i.precioUnitario)}${i.descuento ? ` (−${soles(i.descuento)})` : ""} = ${soles(i.subtotal)}`),
        total: soles(c.total),
      };
    } catch {
      /* sin acceso */
    }
    return {
      ...resumenOrden(o),
      cotizacion,
      kilometraje: o.kilometraje ?? null,
      combustible: o.nivelCombustible ?? null,
      observaciones: o.observaciones || null,
      origen: (o.origen || "").toUpperCase() === "LAIA" ? "Chatbot LAIA" : "Manual",
      pasos: r.pasos.map((p) => {
        const reg = o.flujo?.[p.id];
        return {
          paso: PASOS[p.id].label,
          estado: ESTADO_PASO_LABEL[p.estado],
          disponible: p.desbloqueado,
          por: reg?.porNombre || null,
          inicio: fechaHora(reg?.inicio),
          fin: fechaHora(reg?.fin),
          nota: reg?.nota || null,
          materiales_consumidos: reg?.consumo?.map((c) => `${c.cantidad} ${c.unidad} ${c.nombre}`) ?? null,
        };
      }),
      piezas: o.piezas.map((p) => ({
        pieza: p.nombre,
        trabajos: p.trabajos.map((t) => AREA_LABEL[t]),
        nota: p.nota || null,
      })),
      materiales_asignados: o.materialesAsignados.map(
        (m) => `${m.cantidad} ${m.unidad} ${m.nombre}${m.tecnicoNombre ? ` → ${m.tecnicoNombre}` : ""}`,
      ),
      control_calidad: o.controlCalidad
        ? { aprobado: o.controlCalidad.aprobado, inspector: o.controlCalidad.inspector, nota: o.controlCalidad.observaciones }
        : null,
      entrega: o.entrega
        ? { fecha: fechaHora(o.entrega.fecha), recibido_por: o.entrega.recibidoPor, entregado_por: o.entrega.entregadoPor }
        : null,
      pagos,
    };
  },

  buscar_cliente: (a) => {
    const t = norm(a.texto);
    const digitos = String(a.texto ?? "").replace(/\D/g, "");
    const clientes = useClientesStore.getState().clientes.filter(
      (c) =>
        norm(c.nombre).includes(t) ||
        (digitos.length >= 4 &&
          [c.dniRuc, c.telefono, c.whatsapp].some((v) => String(v ?? "").replace(/\D/g, "").includes(digitos))),
    );
    const vehiculos = useVehiculosStore.getState().vehiculos;
    const ordenes = useOrdenesStore.getState().ordenes;
    return {
      encontrados: clientes.length,
      clientes: clientes.slice(0, 10).map((c) => ({
        nombre: c.nombre,
        dni_ruc: c.dniRuc || null,
        telefono: c.telefono || c.whatsapp || null,
        correo: c.correo || null,
        vehiculos: vehiculos
          .filter((v) => v.clienteId === c.id)
          .map((v) => `${v.placa} · ${v.marca} ${v.modelo}${v.anio ? ` ${v.anio}` : ""}`),
        ordenes: ordenes
          .filter((o) => o.clienteId === c.id)
          .slice(0, 8)
          .map((o) => `${o.numero} · ${o.placa} · ${etapaLabel(o)} · saldo ${soles(o.saldoPendiente)}`),
      })),
    };
  },

  stock_almacen: (a) => {
    const t = norm(a.texto);
    let mats = useAlmacenStore.getState().materiales.filter((m) => m.activo !== false);
    if (t) mats = mats.filter((m) => [m.nombre, m.codigo, m.categoria].some((v) => norm(v).includes(t)));
    if (a.solo_bajo) mats = mats.filter((m) => nivelStock(m) !== "OK");
    return {
      total: mats.length,
      materiales: mats.slice(0, 60).map((m) => ({
        nombre: m.nombre,
        codigo: m.codigo || null,
        categoria: m.categoria,
        stock: `${m.stock} ${m.unidad}`,
        minimo: `${m.stockMinimo} ${m.unidad}`,
        nivel: nivelStockLabel(nivelStock(m)),
        costo_unitario: soles(m.costoUnitario),
      })),
    };
  },

  movimientos_almacen: (a) => {
    const dias = Math.min(Math.max(num(a.dias) || 7, 1), 90);
    const desde = Date.now() - dias * DIA;
    const tipo = str(a.tipo).toUpperCase();
    const t = norm(a.material);
    const movs = useAlmacenStore
      .getState()
      .movimientos.filter(
        (m) =>
          m.fecha &&
          m.fecha.getTime() >= desde &&
          (!tipo || m.tipo === tipo) &&
          (!t || norm(m.materialNombre).includes(t)),
      );
    return {
      nota: "Se consideran los últimos 200 movimientos cargados.",
      total: movs.length,
      movimientos: movs.slice(0, 60).map((m) => ({
        fecha: fechaHora(m.fecha),
        tipo: tipoMovimiento(m.tipo),
        material: m.materialNombre,
        cantidad: `${m.cantidad > 0 ? "+" : ""}${m.cantidad} ${m.unidad}`,
        stock_resultante: m.stockResultante,
        orden: m.ordenNumero || null,
        nota: m.nota || null,
        por: m.porNombre || null,
      })),
    };
  },

  resumen_caja: async (a) => {
    const caja = useCajaStore.getState();
    caja.subscribe();
    await esperar(() => !useCajaStore.getState().loading);
    const { pagos, compras, gastos, error } = useCajaStore.getState();
    if (error) throw new Error(`No se pudo leer la caja: ${error}`);
    const { ini, fin } = rangoDias(a.desde, a.hasta);
    const en = <T extends { fecha: Date }>(xs: T[]) =>
      xs
        .filter((x) => x.fecha.getTime() >= ini && x.fecha.getTime() < fin)
        .sort((x, y) => y.fecha.getTime() - x.fecha.getTime());
    const p = en(pagos);
    const c = en(compras);
    const g = en(gastos);
    const suma = (xs: { monto: number }[]) => red(xs.reduce((s, x) => s + x.monto, 0));
    const agrupar = (xs: { monto: number }[], k: (x: never) => string) => {
      const m: Record<string, string> = {};
      const tot: Record<string, number> = {};
      for (const x of xs) {
        const key = k(x as never) || "—";
        tot[key] = (tot[key] || 0) + x.monto;
      }
      for (const [kk, v] of Object.entries(tot)) m[kk] = soles(v);
      return m;
    };
    return {
      desde: new Date(ini).toLocaleDateString("es-PE"),
      hasta: new Date(fin - 1).toLocaleDateString("es-PE"),
      ingresos: soles(suma(p)),
      compras_mercaderia: soles(suma(c)),
      gastos: soles(suma(g)),
      balance: soles(suma(p) - suma(c) - suma(g)),
      ingresos_por_metodo: agrupar(p, (x: { metodo: string | null }) => (x.metodo ? metodoPago(x.metodo) : "—")),
      gastos_por_categoria: agrupar(g, (x: { detalle: string | null }) => (x.detalle ?? "Otros").split(" · ")[0]),
      ultimos_ingresos: p.slice(0, 10).map((x) => `${fechaHora(x.fecha)} · ${soles(x.monto)} · ${x.metodo ? metodoPago(x.metodo) : ""} · ${x.concepto}`),
      ultimos_gastos: g.slice(0, 10).map((x) => `${fechaHora(x.fecha)} · ${soles(x.monto)} · ${x.concepto}`),
    };
  },

  por_cobrar: () => {
    const ahora = Date.now();
    const lista = useOrdenesStore
      .getState()
      .ordenes.filter((o) => o.estado !== "CANCELADA" && o.saldoPendiente > 0)
      .sort((x, y) => y.saldoPendiente - x.saldoPendiente);
    return {
      total_por_cobrar: soles(lista.reduce((s, o) => s + o.saldoPendiente, 0)),
      ordenes: lista.slice(0, 40).map((o) => ({
        numero: o.numero,
        placa: o.placa,
        cliente: o.clienteNombre || null,
        total: soles(o.total),
        pagado: soles(o.totalPagado),
        saldo: soles(o.saldoPendiente),
        dias_desde_ingreso: o.fechaIngreso ? Math.floor((ahora - o.fechaIngreso.getTime()) / DIA) : null,
        etapa: etapaLabel(o),
      })),
    };
  },

  entregas_material: async (a) => {
    const st = usePersonalStore.getState();
    const gestion = can("materiales.asignar");
    const uid = useAuthStore.getState().profile?.uid;
    if (gestion) st.subscribeGestion();
    else if (uid) st.subscribePropio(uid);
    await esperar(() => !usePersonalStore.getState().loading);
    const { entregas, cuotas, error } = usePersonalStore.getState();
    if (error) throw new Error(`No se pudo leer el historial: ${error}`);
    const dias = Math.min(Math.max(num(a.dias) || 7, 1), 120);
    const desde = Date.now() - dias * DIA;
    const t = norm(a.tecnico);
    const lista = entregas.filter(
      (e) => e.fecha.getTime() >= desde && (!t || norm(e.tecnicoNombre).includes(t)),
    );
    const totales: Record<string, Record<string, number>> = {};
    for (const e of lista) {
      totales[e.tecnicoNombre] ??= {};
      const k = `${e.materialNombre} (${e.unidad})`;
      totales[e.tecnicoNombre][k] = red((totales[e.tecnicoNombre][k] || 0) + e.cantidad);
    }
    const ahora = Date.now();
    const cuotasTxt = Object.values(cuotas)
      .filter((c) => !t || norm(c.nombre).includes(t))
      .map((c) => ({
        tecnico: c.nombre,
        periodo: PERIODO_LABEL[c.periodo],
        uso: usoDeCuota(c, entregas, ahora).map(
          (u) => `${u.materialNombre}: ${u.usado}/${u.cantidad} ${u.unidad} (quedan ${u.restante})`,
        ),
      }));
    return {
      dias,
      total_entregas: lista.length,
      totales_por_tecnico: totales,
      cuotas: cuotasTxt,
      ultimas: lista.slice(0, 40).map((e) => ({
        fecha: fechaHora(e.fecha),
        tecnico: e.tecnicoNombre,
        material: `${e.cantidad} ${e.unidad} ${e.materialNombre}`,
        entregado_por: e.porNombre,
        orden: e.ordenNumero || e.placa || null,
        nota: e.nota || null,
      })),
    };
  },

  catalogo_servicios: (a) => {
    const t = norm(a.texto);
    const mats = new Map(useAlmacenStore.getState().materiales.map((m) => [m.id, m]));
    return {
      servicios: useCatalogoStore
        .getState()
        .servicios.filter((s) => !t || norm(s.nombre).includes(t))
        .slice(0, 50)
        .map((s) => ({
          nombre: s.nombre,
          precio_base: soles(s.precioBase),
          area: s.area ? AREA_LABEL[s.area] : null,
          receta: s.receta.map((r) => {
            const m = mats.get(r.materialId);
            return `${r.cantidad} ${m?.unidad ?? ""} ${m?.nombre ?? "material eliminado"}`.trim();
          }),
        })),
    };
  },

  buscar_vehiculo: (a) => {
    const t = norm(a.texto);
    const tp = normPlaca(a.texto);
    const ordenes = useOrdenesStore.getState().ordenes;
    const vs = useVehiculosStore
      .getState()
      .vehiculos.filter(
        (v) => (tp && normPlaca(v.placa).includes(tp)) || norm(`${v.marca} ${v.modelo}`).includes(t),
      );
    return {
      encontrados: vs.length,
      vehiculos: vs.slice(0, 15).map((v) => ({
        placa: v.placa,
        marca: v.marca,
        modelo: v.modelo,
        anio: v.anio ?? null,
        color: v.color ?? null,
        vin: v.vin ?? null,
        dueno: v.cliente?.nombre || v.clienteNombre || null,
        telefono_dueno: v.cliente?.telefono || v.cliente?.whatsapp || null,
        ordenes: ordenes
          .filter((o) => normPlaca(o.placa) === normPlaca(v.placa))
          .slice(0, 8)
          .map((o) => `${o.numero} · ${etapaLabel(o)} · ${fecha(o.fechaIngreso) ?? ""} · saldo ${soles(o.saldoPendiente)}`),
      })),
    };
  },

  abrir_registro_vehiculo: (a) => {
    useRegistroStore.getState().abrir(normPlaca(a.placa) ? str(a.placa).toUpperCase() : "");
    return { ok: true, mensaje: "Se abrió el formulario de registro en pantalla." };
  },
};

// ---------------- acciones (requieren confirmación) ----------------
type Preparador = (a: Args) => Promise<Propuesta>;

function exigirPermisoPaso(paso: PasoId, revision = false) {
  const esEtapa = !!PASOS[paso].area && paso !== "MECANICA";
  const ok = esEtapa && revision ? can("produccion.revisar") : can(PASOS[paso].permiso) || (esEtapa && can("produccion.revisar"));
  if (!ok) {
    throw new Error(
      esEtapa && revision
        ? `Aprobar o devolver ${PASOS[paso].label} le corresponde al jefe de taller`
        : `Tu rol no puede actuar sobre el paso ${PASOS[paso].label}`,
    );
  }
}

const ACCIONES: Record<string, Preparador> = {
  registrar_pago: async (a) => {
    const o = await resolverOrden(a.numero_o_placa);
    const monto = red(num(a.monto));
    if (!(monto > 0)) throw new Error("El monto debe ser mayor a 0");
    const metodo = str(a.metodo).toUpperCase() || "EFECTIVO";
    const nota = str(a.nota);
    const avisos: string[] = [];
    if (o.estado === "CANCELADA") throw new Error("La orden está cancelada");
    if (!(o.total > 0)) avisos.push("La orden aún no tiene cotización: se registrará como adelanto.");
    else if (monto > o.saldoPendiente) avisos.push(`El monto supera el saldo pendiente (${soles(o.saldoPendiente)}).`);
    return {
      titulo: "Registrar pago",
      tono: "emerald",
      lineas: [
        { etiqueta: "Orden", valor: `${o.numero} · ${o.placa}` },
        { etiqueta: "Cliente", valor: o.clienteNombre || "—" },
        { etiqueta: "Monto", valor: soles(monto) },
        { etiqueta: "Método", valor: metodoPago(metodo) },
        ...(nota ? [{ etiqueta: "Nota", valor: nota }] : []),
        { etiqueta: "Saldo", valor: `${soles(o.saldoPendiente)} → ${soles(Math.max(0, o.saldoPendiente - monto))}` },
      ],
      avisos,
      ejecutar: async () => {
        const r = await useOrdenesStore.getState().registrarPago({
          numeroOT: o.numero,
          monto,
          metodo,
          observaciones: nota || undefined,
          registradoPor: actorActual().nombre,
        });
        return { ok: true, orden: r.numero, total_pagado: soles(r.totalPagado), saldo_pendiente: soles(r.saldoPendiente) };
      },
    };
  },

  iniciar_paso: async (a) => {
    const o = await resolverOrden(a.numero_o_placa);
    const paso = pasoValido(a.paso);
    exigirPermisoPaso(paso);
    if (!PASOS[paso].conProceso) throw new Error(`${PASOS[paso].label} no tiene fase "en proceso"; usa aprobar_paso`);
    if (!pasosDeOrden(o).includes(paso)) throw new Error(`La orden ${o.numero} no pasa por ${PASOS[paso].label}`);
    if (paso !== "MECANICA" && !o.flujo?.[paso]?.responsableNombre) {
      throw new Error(`${PASOS[paso].label} no tiene responsable: se asigna desde la ficha de la orden en la app`);
    }
    return {
      titulo: `Iniciar ${PASOS[paso].label}`,
      tono: "sky",
      lineas: [
        { etiqueta: "Orden", valor: `${o.numero} · ${o.placa}` },
        { etiqueta: "Vehículo", valor: [o.marca, o.modelo].filter(Boolean).join(" ") || "—" },
        { etiqueta: "Paso", valor: `${PASOS[paso].label} → En proceso` },
      ],
      avisos: ["Se descontarán del almacén los materiales de la receta del área."],
      ejecutar: async () => {
        await useOrdenesStore.getState().iniciarPaso(o.numero, paso);
        return { ok: true, orden: o.numero, paso: PASOS[paso].label, estado: "En proceso" };
      },
    };
  },

  aprobar_paso: async (a) => {
    const o = await resolverOrden(a.numero_o_placa);
    const paso = pasoValido(a.paso);
    exigirPermisoPaso(paso, true);
    if (!pasosDeOrden(o).includes(paso)) throw new Error(`La orden ${o.numero} no pasa por ${PASOS[paso].label}`);
    const nota = str(a.nota);
    const recibidoPor = str(a.recibido_por);
    const km = num(a.kilometraje);
    const docs = a.documentacion_completa === true;
    if (paso === "CALIDAD") {
      throw new Error("El control de calidad se registra con el checklist y las fotos finales en la app (orden → Flujo → Calidad)");
    }
    if (PASOS[paso].area && paso !== "MECANICA") {
      const faltan = faltantesParaTerminar(o.flujo?.[paso]);
      if (faltan.length) throw new Error(`No se puede aprobar ${PASOS[paso].label}: falta ${faltan.join(" y ")} (se hace en la app)`);
    }
    if (paso === "RECEPCION") {
      const faltan = fotosRecepcionFaltantes(o);
      if (faltan.length) throw new Error(`Faltan fotos de recepción en la app: ${faltan.join(", ")}`);
    }
    if (paso === "ENTREGA" && !recibidoPor) {
      throw new Error("Para la entrega falta el nombre de quien recibe el vehículo: pregúntalo");
    }
    if (paso === "ENTREGA" && !docs) {
      throw new Error("Antes de entregar, confirma con el usuario que la documentación está completa (comprobante, tarjeta, llaves)");
    }
    const avisos: string[] = [];
    if (PASOS[paso].area && !o.flujo?.[paso]?.consumo) {
      avisos.push("El área no se había iniciado: se descontarán los materiales de la receta.");
    }
    return {
      titulo: `Aprobar ${PASOS[paso].label}`,
      tono: "violet",
      lineas: [
        { etiqueta: "Orden", valor: `${o.numero} · ${o.placa}` },
        { etiqueta: "Cliente", valor: o.clienteNombre || "—" },
        { etiqueta: "Paso", valor: `${PASOS[paso].label} → Aprobado` },
        ...(recibidoPor ? [{ etiqueta: "Recibe", valor: recibidoPor }] : []),
        ...(km > 0 ? [{ etiqueta: "Kilometraje", valor: String(km) }] : []),
        ...(nota ? [{ etiqueta: "Nota", valor: nota }] : []),
      ],
      avisos,
      ejecutar: async () => {
        await useOrdenesStore.getState().aprobarPaso(o.numero, paso, {
          nota: nota || undefined,
          recibidoPor: recibidoPor || undefined,
          kilometraje: km > 0 ? km : undefined,
          documentacionCompleta: docs,
        });
        return { ok: true, orden: o.numero, paso: PASOS[paso].label, estado: "Aprobado" };
      },
    };
  },

  observar_paso: async (a) => {
    const o = await resolverOrden(a.numero_o_placa);
    const paso = pasoValido(a.paso);
    exigirPermisoPaso(paso, true);
    const nota = str(a.nota);
    if (!nota) throw new Error("Falta el motivo de la observación: pregúntalo");
    return {
      titulo: `Observar ${PASOS[paso].label}`,
      tono: "rose",
      lineas: [
        { etiqueta: "Orden", valor: `${o.numero} · ${o.placa}` },
        { etiqueta: "Paso", valor: `${PASOS[paso].label} → Observado` },
        { etiqueta: "Motivo", valor: nota },
      ],
      avisos: [],
      ejecutar: async () => {
        await useOrdenesStore.getState().observarPaso(o.numero, paso, nota);
        return { ok: true, orden: o.numero, paso: PASOS[paso].label, estado: "Observado" };
      },
    };
  },

  entregar_material: async (a) => {
    const st = usePersonalStore.getState();
    st.subscribeGestion();
    await esperar(() => !usePersonalStore.getState().loading);
    const { personal, cuotas, entregas } = usePersonalStore.getState();
    const receptores = personal.filter((p) => p.activo && p.roles.some((r) => ROLES_RECEPTORES.includes(r)));
    const tecnico = resolverPersona(a.tecnico, receptores);

    const crudos = Array.isArray(a.items) ? (a.items as Args[]) : [];
    if (!crudos.length) throw new Error("Indica al menos un material y su cantidad");
    const items = crudos.map((it) => {
      const m = resolverMaterial(it.material);
      const cantidad = red(num(it.cantidad));
      if (!(cantidad > 0)) throw new Error(`Cantidad inválida para ${m.nombre}`);
      return { m, cantidad };
    });

    let orden: OrdenTrabajo | null = null;
    if (str(a.numero_o_placa)) orden = await resolverOrden(a.numero_o_placa);
    const nota = str(a.nota);

    const avisos: string[] = [];
    const uso = usoDeCuota(cuotas[tecnico.uid], entregas, Date.now());
    for (const { m, cantidad } of items) {
      if (m.stock - cantidad < 0) avisos.push(`${m.nombre}: el stock quedará negativo (${red(m.stock - cantidad)} ${m.unidad}).`);
      const u = uso.find((x) => x.materialId === m.id);
      if (u && cantidad > u.restante) avisos.push(`${m.nombre}: supera la cuota de ${tecnico.nombre} (quedan ${u.restante} ${u.unidad}).`);
    }

    return {
      titulo: "Entregar material",
      tono: "amber",
      lineas: [
        { etiqueta: "Técnico", valor: tecnico.nombre },
        ...items.map(({ m, cantidad }) => ({
          etiqueta: m.nombre,
          valor: `${cantidad} ${m.unidad} (stock ${m.stock} → ${red(m.stock - cantidad)})`,
        })),
        ...(orden ? [{ etiqueta: "Orden", valor: `${orden.numero} · ${orden.placa}` }] : []),
        ...(nota ? [{ etiqueta: "Nota", valor: nota }] : []),
      ],
      avisos,
      ejecutar: async () => {
        await usePersonalStore.getState().entregar({
          tecnico: { uid: tecnico.uid, nombre: tecnico.nombre },
          items: items.map(({ m, cantidad }) => ({ materialId: m.id, cantidad })),
          ordenNumero: orden?.numero ?? null,
          placa: orden?.placa ?? null,
          nota: nota || null,
        });
        return {
          ok: true,
          tecnico: tecnico.nombre,
          entregado: items.map(({ m, cantidad }) => `${cantidad} ${m.unidad} ${m.nombre}`),
        };
      },
    };
  },

  registrar_entrada_almacen: async (a) => {
    const m = resolverMaterial(a.material);
    const cantidad = red(num(a.cantidad));
    if (!(cantidad > 0)) throw new Error("La cantidad debe ser mayor a 0");
    const costo = num(a.costo_unitario);
    const proveedor = str(a.proveedor);
    const documento = str(a.documento);
    const nota = str(a.nota);
    return {
      titulo: "Ingreso de mercadería",
      tono: "sky",
      lineas: [
        { etiqueta: "Material", valor: m.nombre },
        { etiqueta: "Cantidad", valor: `+${cantidad} ${m.unidad}` },
        { etiqueta: "Stock", valor: `${m.stock} → ${red(m.stock + cantidad)} ${m.unidad}` },
        ...(costo > 0 ? [{ etiqueta: "Costo unitario", valor: soles(costo) }, { etiqueta: "Total", valor: soles(costo * cantidad) }] : []),
        ...(proveedor ? [{ etiqueta: "Proveedor", valor: proveedor }] : []),
        ...(documento ? [{ etiqueta: "Documento", valor: documento }] : []),
        ...(nota ? [{ etiqueta: "Nota", valor: nota }] : []),
      ],
      avisos: [],
      ejecutar: async () => {
        await useAlmacenStore.getState().registrarEntrada({
          materialId: m.id,
          cantidad,
          costoUnitario: costo > 0 ? costo : undefined,
          proveedor: proveedor || undefined,
          documento: documento || undefined,
          nota: nota || undefined,
        });
        return { ok: true, material: m.nombre, stock_nuevo: `${red(m.stock + cantidad)} ${m.unidad}` };
      },
    };
  },

  registrar_gasto: async (a) => {
    const concepto = str(a.concepto);
    const categoria = str(a.categoria) || "Otros";
    const monto = red(num(a.monto));
    const metodo = str(a.metodo).toUpperCase() || "EFECTIVO";
    const nota = str(a.nota);
    if (!concepto) throw new Error("Falta el concepto del gasto");
    if (!(monto > 0)) throw new Error("El monto debe ser mayor a 0");
    return {
      titulo: "Registrar gasto",
      tono: "rose",
      lineas: [
        { etiqueta: "Concepto", valor: concepto },
        { etiqueta: "Categoría", valor: categoria },
        { etiqueta: "Monto", valor: soles(monto) },
        { etiqueta: "Método", valor: metodoPago(metodo) },
        ...(nota ? [{ etiqueta: "Nota", valor: nota }] : []),
      ],
      avisos: [],
      ejecutar: async () => {
        await useCajaStore.getState().registrarGasto({ concepto, categoria, monto, metodo, nota: nota || undefined });
        return { ok: true, gasto: concepto, monto: soles(monto) };
      },
    };
  },

  // ---------- órdenes ----------
  editar_orden: async (a) => {
    const o = await resolverOrden(a.numero_o_placa);
    const data: Parameters<ReturnType<typeof useOrdenesStore.getState>["editarDatos"]>[1] = {};
    const lineas = [{ etiqueta: "Orden", valor: `${o.numero} · ${o.placa}` }];
    if (a.fecha_prometida !== undefined) {
      const f = str(a.fecha_prometida);
      if (f && isNaN(new Date(`${f}T12:00:00`).getTime())) throw new Error("Fecha prometida inválida, usa AAAA-MM-DD");
      data.fechaPrometida = f || null;
      lineas.push(cambio("Fecha prometida", fecha(o.fechaPrometida), f ? fecha(new Date(`${f}T12:00:00`)) : null));
    }
    if (a.observaciones !== undefined) {
      data.observaciones = str(a.observaciones) || null;
      lineas.push(cambio("Observaciones", o.observaciones, data.observaciones));
    }
    if (tiene(a, "kilometraje")) {
      const km = num(a.kilometraje);
      if (!(km >= 0)) throw new Error("Kilometraje inválido");
      data.kilometraje = km;
      lineas.push(cambio("Kilometraje", o.kilometraje, km));
    }
    if (tiene(a, "combustible")) {
      data.nivelCombustible = str(a.combustible);
      lineas.push(cambio("Combustible", o.nivelCombustible, data.nivelCombustible));
    }
    if (lineas.length === 1) throw new Error("No indicaste qué cambiar en la orden");
    return {
      titulo: "Editar orden",
      tono: "sky",
      lineas,
      avisos: [],
      ejecutar: async () => {
        await useOrdenesStore.getState().editarDatos(o.numero, data);
        return { ok: true, orden: o.numero };
      },
    };
  },

  cambiar_estado_orden: async (a) => {
    const o = await resolverOrden(a.numero_o_placa);
    const accion = str(a.accion).toUpperCase();
    if (accion === "CANCELAR") {
      const motivo = str(a.motivo);
      if (!motivo) throw new Error("Falta el motivo de la cancelación: pregúntalo");
      if (o.estado === "CANCELADA") throw new Error("La orden ya está cancelada");
      if (o.estado === "ENTREGADO" || o.entrega) throw new Error("La orden ya fue entregada, no se puede cancelar");
      const avisos: string[] = [];
      if (o.totalPagado > 0) avisos.push(`La orden tiene ${soles(o.totalPagado)} pagados: gestiona la devolución aparte.`);
      if (o.areas.some((ar) => estadoPaso(o, ar) !== "PENDIENTE")) avisos.push("Hay áreas iniciadas: el material ya descontado no vuelve al almacén.");
      return {
        titulo: "Cancelar orden",
        tono: "rose",
        lineas: [
          { etiqueta: "Orden", valor: `${o.numero} · ${o.placa}` },
          { etiqueta: "Cliente", valor: o.clienteNombre || "—" },
          cambio("Estado", estadoOT(o.estado), "Cancelada"),
          { etiqueta: "Motivo", valor: motivo },
        ],
        avisos,
        ejecutar: async () => {
          await useOrdenesStore.getState().cancelarOrden(o.numero, motivo);
          return { ok: true, orden: o.numero, estado: "Cancelada" };
        },
      };
    }
    if (accion === "REACTIVAR") {
      if (o.estado !== "CANCELADA") throw new Error(`La orden no está cancelada (estado: ${estadoOT(o.estado)})`);
      return {
        titulo: "Reactivar orden",
        tono: "emerald",
        lineas: [
          { etiqueta: "Orden", valor: `${o.numero} · ${o.placa}` },
          { etiqueta: "Cliente", valor: o.clienteNombre || "—" },
          { etiqueta: "Estado", valor: "Cancelada → según su avance" },
        ],
        avisos: o.estadoCotizacion === "RECHAZADA" ? ["La cotización rechazada vuelve a borrador."] : [],
        ejecutar: async () => {
          const estado = await useOrdenesStore.getState().reactivarOrden(o.numero);
          return { ok: true, orden: o.numero, estado: estadoOT(estado) };
        },
      };
    }
    throw new Error("Acción inválida: usa CANCELAR o REACTIVAR");
  },

  actualizar_areas_orden: async (a) => {
    const o = await resolverOrden(a.numero_o_placa);
    const pedidas = (Array.isArray(a.areas) ? a.areas : []).map((x) => str(x).toUpperCase());
    const nuevas = AREAS.filter((ar) => pedidas.includes(ar));
    if (!nuevas.length) throw new Error("Indica al menos una etapa: desarmado, planchado, preparado, pintura, armado o pulido");
    for (const ar of o.areas) {
      if (!nuevas.includes(ar) && estadoPaso(o, ar) !== "PENDIENTE") {
        throw new Error(`No se puede quitar ${AREA_LABEL[ar]}: ya está iniciada o aprobada`);
      }
    }
    const txt = (xs: Area[]) => xs.map((x) => AREA_LABEL[x]).join(", ") || "ninguna";
    if (txt(nuevas) === txt(o.areas)) throw new Error("La orden ya tiene esas áreas");
    return {
      titulo: "Áreas de la orden",
      tono: "violet",
      lineas: [
        { etiqueta: "Orden", valor: `${o.numero} · ${o.placa}` },
        cambio("Áreas", txt(o.areas), txt(nuevas)),
      ],
      avisos: [],
      ejecutar: async () => {
        await useOrdenesStore.getState().actualizarAreas(o.numero, nuevas);
        return { ok: true, orden: o.numero, areas: nuevas.map((x) => AREA_LABEL[x]) };
      },
    };
  },

  agregar_item_cotizacion: async (a) => {
    const o = await resolverOrden(a.numero_o_placa);
    if (o.estado === "CANCELADA") throw new Error("La orden está cancelada");
    let servicio = null as ReturnType<typeof useCatalogoStore.getState>["servicios"][number] | null;
    if (str(a.servicio)) {
      const t = norm(a.servicio);
      const ss = useCatalogoStore.getState().servicios;
      const exactos = ss.filter((x) => norm(x.nombre) === t);
      const parciales = exactos.length ? exactos : ss.filter((x) => norm(x.nombre).includes(t));
      if (!parciales.length) throw new Error(`No existe el servicio "${String(a.servicio)}" en el catálogo`);
      if (parciales.length > 1) throw new Error(`"${String(a.servicio)}" coincide con: ${parciales.slice(0, 6).map((x) => x.nombre).join(", ")}. Pide que precise.`);
      servicio = parciales[0];
    }
    const nombre = str(a.nombre) || servicio?.nombre || "";
    if (!nombre) throw new Error("Falta el nombre del ítem o el servicio del catálogo");
    const cantidad = tiene(a, "cantidad") ? num(a.cantidad) : 1;
    const precio = tiene(a, "precio_unitario") ? num(a.precio_unitario) : servicio?.precioBase;
    const descuento = tiene(a, "descuento") ? num(a.descuento) : 0;
    if (!(cantidad > 0)) throw new Error("Cantidad inválida");
    if (precio === undefined || !(precio >= 0)) throw new Error("Falta el precio unitario: pregúntalo");
    const subtotal = red(cantidad * precio - descuento);
    if (subtotal < 0) throw new Error("El descuento supera el subtotal");
    const avisos: string[] = [];
    if (o.estadoCotizacion === "ACEPTADA") avisos.push("La cotización ya estaba aceptada: el total de la orden cambiará.");
    return {
      titulo: "Agregar a la cotización",
      tono: "sky",
      lineas: [
        { etiqueta: "Orden", valor: `${o.numero} · ${o.placa}` },
        { etiqueta: "Ítem", valor: nombre + (servicio ? " (catálogo)" : "") },
        { etiqueta: "Cantidad", valor: String(cantidad) },
        { etiqueta: "Precio unitario", valor: soles(precio) },
        ...(descuento ? [{ etiqueta: "Descuento", valor: soles(descuento) }] : []),
        { etiqueta: "Subtotal", valor: soles(subtotal) },
        cambio("Total orden", soles(o.total), soles(o.total + subtotal)),
      ],
      avisos,
      ejecutar: async () => {
        const c = await useOrdenesStore.getState().agregarItem({
          numeroOT: o.numero,
          nombre,
          descripcion: str(a.descripcion) || undefined,
          cantidad,
          precioUnitario: precio,
          descuento,
          servicioCatalogoId: servicio?.id,
        });
        return { ok: true, orden: o.numero, total: soles(c.total), saldo: soles(c.saldoPendiente) };
      },
    };
  },

  quitar_item_cotizacion: async (a) => {
    const o = await resolverOrden(a.numero_o_placa);
    const items = await useOrdenesStore.getState().listarItems(o.numero);
    const t = norm(a.item);
    const exactos = items.filter((i) => norm(i.nombre) === t);
    const cand = exactos.length ? exactos : items.filter((i) => norm(i.nombre).includes(t));
    if (!cand.length) throw new Error(`La cotización no tiene un ítem "${String(a.item)}". Ítems: ${items.map((i) => i.nombre).join(", ") || "ninguno"}`);
    if (cand.length > 1) throw new Error(`Hay varios ítems que coinciden: ${cand.map((i) => `${i.nombre} (${soles(i.subtotal)})`).join(", ")}. Pide que precise.`);
    const it = cand[0];
    return {
      titulo: "Quitar de la cotización",
      tono: "rose",
      lineas: [
        { etiqueta: "Orden", valor: `${o.numero} · ${o.placa}` },
        { etiqueta: "Ítem", valor: `${it.cantidad} × ${it.nombre}` },
        { etiqueta: "Subtotal", valor: soles(it.subtotal) },
        cambio("Total orden", soles(o.total), soles(Math.max(0, o.total - it.subtotal))),
      ],
      avisos: o.estadoCotizacion === "ACEPTADA" ? ["La cotización ya estaba aceptada."] : [],
      ejecutar: async () => {
        const c = await useOrdenesStore.getState().eliminarItem(o.numero, it.id);
        return { ok: true, orden: o.numero, total: soles(c.total), saldo: soles(c.saldoPendiente) };
      },
    };
  },

  cambiar_estado_cotizacion: async (a) => {
    const o = await resolverOrden(a.numero_o_placa);
    const estado = str(a.estado).toUpperCase() as "BORRADOR" | "ENVIADA" | "RECHAZADA";
    if (!["BORRADOR", "ENVIADA", "RECHAZADA"].includes(estado)) {
      throw new Error("Estado inválido. Para aceptar la cotización usa aprobar_paso con COTIZACION");
    }
    if (o.estadoCotizacion === estado) throw new Error(`La cotización ya está ${estadoCotizacion(estado).toLowerCase()}`);
    if (o.estadoCotizacion === "ACEPTADA") throw new Error("La cotización ya fue aceptada; no se puede cambiar desde aquí");
    return {
      titulo: "Estado de cotización",
      tono: estado === "RECHAZADA" ? "rose" : "sky",
      lineas: [
        { etiqueta: "Orden", valor: `${o.numero} · ${o.placa}` },
        cambio("Cotización", estadoCotizacion(o.estadoCotizacion), estadoCotizacion(estado)),
        { etiqueta: "Total", valor: soles(o.total) },
      ],
      avisos: estado === "RECHAZADA" ? ["Al rechazarla, la orden queda cancelada."] : [],
      ejecutar: async () => {
        await useOrdenesStore.getState().cambiarEstadoCotizacion(o.numero, estado);
        registrarActividad({
          tipo: "ORDEN",
          mensaje: `Cotización ${estadoCotizacion(estado).toLowerCase()}`,
          ordenNumero: o.numero,
          placa: o.placa,
          color: estado === "RECHAZADA" ? "#f43f5e" : "#38bdf8",
        });
        return { ok: true, orden: o.numero, cotizacion: estadoCotizacion(estado) };
      },
    };
  },

  // ---------- almacén ----------
  crear_material: async (a) => {
    const nombre = str(a.nombre);
    const unidad = str(a.unidad);
    const categoria = str(a.categoria) || "General";
    const minimo = num(a.stock_minimo);
    const inicial = tiene(a, "stock_inicial") ? num(a.stock_inicial) : 0;
    const costo = tiene(a, "costo_unitario") ? num(a.costo_unitario) : 0;
    if (!nombre) throw new Error("Falta el nombre del material");
    if (!unidad) throw new Error("Falta la unidad (litro, kg, unidad…)");
    if (!(minimo >= 0)) throw new Error("Falta el stock mínimo");
    if (!(inicial >= 0) || !(costo >= 0)) throw new Error("Stock inicial y costo no pueden ser negativos");
    if (useAlmacenStore.getState().materiales.some((m) => norm(m.nombre) === norm(nombre))) {
      throw new Error(`Ya existe un material llamado "${nombre}"`);
    }
    return {
      titulo: "Nuevo material",
      tono: "sky",
      lineas: [
        { etiqueta: "Nombre", valor: nombre },
        ...(str(a.codigo) ? [{ etiqueta: "Código", valor: str(a.codigo) }] : []),
        { etiqueta: "Categoría", valor: categoria },
        { etiqueta: "Unidad", valor: unidad },
        { etiqueta: "Stock inicial", valor: `${inicial} ${unidad}` },
        { etiqueta: "Stock mínimo", valor: `${minimo} ${unidad}` },
        { etiqueta: "Costo unitario", valor: soles(costo) },
      ],
      avisos: [],
      ejecutar: async () => {
        await useAlmacenStore.getState().crearMaterial({
          nombre,
          codigo: str(a.codigo) || undefined,
          categoria,
          unidad,
          stockInicial: inicial,
          stockMinimo: minimo,
          costoUnitario: costo,
        });
        registrarActividad({ tipo: "ALMACEN", mensaje: `Material creado: ${nombre}`, color: "#10b981" });
        return { ok: true, material: nombre };
      },
    };
  },

  editar_material: async (a) => {
    const m = resolverMaterial(a.material);
    const data: Parameters<ReturnType<typeof useAlmacenStore.getState>["actualizarMaterial"]>[1] = {};
    const lineas = [{ etiqueta: "Material", valor: m.nombre }];
    if (tiene(a, "nombre") && str(a.nombre) !== m.nombre) {
      if (!str(a.nombre)) throw new Error("El nombre no puede quedar vacío");
      data.nombre = str(a.nombre);
      lineas.push(cambio("Nombre", m.nombre, data.nombre));
    }
    if (tiene(a, "codigo")) {
      data.codigo = str(a.codigo);
      lineas.push(cambio("Código", m.codigo, data.codigo));
    }
    if (tiene(a, "categoria")) {
      data.categoria = str(a.categoria);
      lineas.push(cambio("Categoría", m.categoria, data.categoria));
    }
    if (tiene(a, "unidad")) {
      data.unidad = str(a.unidad);
      lineas.push(cambio("Unidad", m.unidad, data.unidad));
    }
    if (tiene(a, "stock_minimo")) {
      if (!(num(a.stock_minimo) >= 0)) throw new Error("Stock mínimo inválido");
      data.stockMinimo = num(a.stock_minimo);
      lineas.push(cambio("Stock mínimo", m.stockMinimo, data.stockMinimo));
    }
    if (tiene(a, "costo_unitario")) {
      if (!(num(a.costo_unitario) >= 0)) throw new Error("Costo inválido");
      data.costoUnitario = num(a.costo_unitario);
      lineas.push(cambio("Costo unitario", soles(m.costoUnitario), soles(data.costoUnitario)));
    }
    if (typeof a.activo === "boolean") {
      data.activo = a.activo;
      lineas.push(cambio("Activo", m.activo !== false ? "Sí" : "No", a.activo ? "Sí" : "No"));
    }
    if (lineas.length === 1) throw new Error("No indicaste qué cambiar del material");
    const avisos: string[] = [];
    if (data.unidad && data.unidad !== m.unidad) avisos.push("Cambiar la unidad no convierte el stock ni las recetas existentes.");
    if (data.activo === false) avisos.push("Un material inactivo deja de aparecer en entregas y registros.");
    return {
      titulo: "Editar material",
      tono: "sky",
      lineas,
      avisos,
      ejecutar: async () => {
        await useAlmacenStore.getState().actualizarMaterial(m.id, data);
        registrarActividad({ tipo: "ALMACEN", mensaje: `Material editado: ${data.nombre ?? m.nombre}`, color: "#38bdf8" });
        return { ok: true, material: data.nombre ?? m.nombre };
      },
    };
  },

  ajustar_stock: async (a) => {
    const m = resolverMaterial(a.material);
    const real = red(num(a.stock_real));
    if (!(real >= 0)) throw new Error("El stock real no puede ser negativo");
    const dif = red(real - m.stock);
    if (dif === 0) throw new Error(`El stock de ${m.nombre} ya es ${real} ${m.unidad}`);
    const nota = str(a.nota);
    return {
      titulo: "Ajuste de inventario",
      tono: "amber",
      lineas: [
        { etiqueta: "Material", valor: m.nombre },
        cambio("Stock", `${m.stock} ${m.unidad}`, `${real} ${m.unidad}`),
        { etiqueta: "Diferencia", valor: `${dif > 0 ? "+" : ""}${dif} ${m.unidad}` },
        ...(nota ? [{ etiqueta: "Motivo", valor: nota }] : []),
      ],
      avisos: [],
      ejecutar: async () => {
        await useAlmacenStore.getState().ajustarStock(m.id, real, nota || undefined);
        registrarActividad({
          tipo: "ALMACEN",
          mensaje: `Ajuste de inventario: ${m.nombre} ${dif > 0 ? "+" : ""}${dif} ${m.unidad}`,
          color: "#f59e0b",
        });
        return { ok: true, material: m.nombre, stock: `${real} ${m.unidad}` };
      },
    };
  },

  // ---------- clientes ----------
  crear_cliente: async (a) => {
    const nombre = str(a.nombre);
    if (!nombre) throw new Error("Falta el nombre del cliente");
    const dni = str(a.dni_ruc);
    if (dni && useClientesStore.getState().clientes.some((c) => (c.dniRuc ?? "") === dni)) {
      throw new Error(`Ya existe un cliente con DNI/RUC ${dni}`);
    }
    const datos = { dniRuc: dni, telefono: str(a.telefono), whatsapp: str(a.whatsapp), correo: str(a.correo) };
    const avisos: string[] = [];
    if (useClientesStore.getState().clientes.some((c) => norm(c.nombre) === norm(nombre))) {
      avisos.push("Ya hay un cliente con el mismo nombre: revisa que no sea el mismo.");
    }
    return {
      titulo: "Nuevo cliente",
      tono: "emerald",
      lineas: [
        { etiqueta: "Nombre", valor: nombre },
        { etiqueta: "DNI/RUC", valor: vacio(datos.dniRuc) },
        { etiqueta: "Teléfono", valor: vacio(datos.telefono) },
        ...(datos.whatsapp ? [{ etiqueta: "WhatsApp", valor: datos.whatsapp }] : []),
        ...(datos.correo ? [{ etiqueta: "Correo", valor: datos.correo }] : []),
      ],
      avisos,
      ejecutar: async () => {
        const c = await useClientesStore.getState().create({
          nombre,
          dniRuc: datos.dniRuc || undefined,
          telefono: datos.telefono || undefined,
          whatsapp: datos.whatsapp || undefined,
          correo: datos.correo || undefined,
        });
        registrarActividad({ tipo: "CLIENTE", mensaje: `Cliente registrado: ${c.nombre}`, color: "#10b981" });
        return { ok: true, cliente: c.nombre };
      },
    };
  },

  editar_cliente: async (a) => {
    const c = resolverCliente(a.cliente);
    const data: Partial<Record<"nombre" | "dniRuc" | "telefono" | "whatsapp" | "correo", string>> = {};
    const lineas = [{ etiqueta: "Cliente", valor: c.nombre }];
    const campos: [string, keyof typeof data, string, unknown][] = [
      ["nombre", "nombre", "Nombre", c.nombre],
      ["dni_ruc", "dniRuc", "DNI/RUC", c.dniRuc],
      ["telefono", "telefono", "Teléfono", c.telefono],
      ["whatsapp", "whatsapp", "WhatsApp", c.whatsapp],
      ["correo", "correo", "Correo", c.correo],
    ];
    for (const [arg, campo, etiqueta, antes] of campos) {
      if (!tiene(a, arg)) continue;
      const v = str(a[arg]);
      if ((antes ?? "") === v) continue;
      if (campo === "nombre" && !v) throw new Error("El nombre no puede quedar vacío");
      data[campo] = v;
      lineas.push(cambio(etiqueta, antes, v));
    }
    if (lineas.length === 1) throw new Error("No hay cambios para este cliente");
    return {
      titulo: "Editar cliente",
      tono: "sky",
      lineas,
      avisos: [],
      ejecutar: async () => {
        const r = await useClientesStore.getState().update(c.id, data);
        registrarActividad({ tipo: "CLIENTE", mensaje: `Cliente editado: ${r.nombre}`, color: "#38bdf8" });
        return { ok: true, cliente: r.nombre };
      },
    };
  },

  // ---------- vehículos ----------
  crear_vehiculo: async (a) => {
    const placa = str(a.placa).toUpperCase();
    const marca = str(a.marca);
    const modelo = str(a.modelo);
    if (!placa || !marca || !modelo) throw new Error("Placa, marca y modelo son obligatorios");
    if (useVehiculosStore.getState().vehiculos.some((v) => normPlaca(v.placa) === normPlaca(placa))) {
      throw new Error(`Ya existe un vehículo con placa ${placa}`);
    }
    const c = resolverCliente(a.cliente);
    const anio = tiene(a, "anio") ? Math.trunc(num(a.anio)) : undefined;
    if (anio !== undefined && !(anio > 1950 && anio <= new Date().getFullYear() + 1)) throw new Error("Año inválido");
    return {
      titulo: "Nuevo vehículo",
      tono: "emerald",
      lineas: [
        { etiqueta: "Placa", valor: placa },
        { etiqueta: "Vehículo", valor: `${marca} ${modelo}${anio ? ` ${anio}` : ""}` },
        ...(str(a.color) ? [{ etiqueta: "Color", valor: str(a.color) }] : []),
        ...(str(a.vin) ? [{ etiqueta: "VIN", valor: str(a.vin) }] : []),
        { etiqueta: "Dueño", valor: c.nombre },
      ],
      avisos: [],
      ejecutar: async () => {
        const v = await useVehiculosStore.getState().create({
          placa,
          marca,
          modelo,
          anio,
          color: str(a.color) || undefined,
          vin: str(a.vin) || undefined,
          clienteId: c.id,
        });
        registrarActividad({ tipo: "VEHICULO", mensaje: `Vehículo registrado: ${v.marca} ${v.modelo}`, placa: v.placa, color: "#10b981" });
        return { ok: true, placa: v.placa, dueno: c.nombre };
      },
    };
  },

  editar_vehiculo: async (a) => {
    const v = resolverVehiculo(a.placa);
    const data: Parameters<ReturnType<typeof useVehiculosStore.getState>["update"]>[1] = {};
    const lineas = [{ etiqueta: "Vehículo", valor: `${v.placa} · ${v.marca} ${v.modelo}` }];
    const avisos: string[] = [];
    if (tiene(a, "nueva_placa") && normPlaca(a.nueva_placa) !== normPlaca(v.placa)) {
      const np = str(a.nueva_placa).toUpperCase();
      if (useVehiculosStore.getState().vehiculos.some((x) => normPlaca(x.placa) === normPlaca(np))) {
        throw new Error(`Ya existe un vehículo con placa ${np}`);
      }
      data.placa = np;
      lineas.push(cambio("Placa", v.placa, np));
      avisos.push("Las órdenes de este vehículo también pasarán a la nueva placa.");
    }
    for (const [arg, etiqueta, antes] of [
      ["marca", "Marca", v.marca],
      ["modelo", "Modelo", v.modelo],
      ["color", "Color", v.color],
      ["vin", "VIN", v.vin],
    ] as const) {
      if (!tiene(a, arg) || str(a[arg]) === (antes ?? "")) continue;
      if ((arg === "marca" || arg === "modelo") && !str(a[arg])) throw new Error(`${etiqueta} no puede quedar vacío`);
      data[arg] = str(a[arg]);
      lineas.push(cambio(etiqueta, antes, data[arg]));
    }
    if (tiene(a, "anio") && Math.trunc(num(a.anio)) !== v.anio) {
      const anio = Math.trunc(num(a.anio));
      if (!(anio > 1950 && anio <= new Date().getFullYear() + 1)) throw new Error("Año inválido");
      data.anio = anio;
      lineas.push(cambio("Año", v.anio, anio));
    }
    if (tiene(a, "nuevo_dueno")) {
      const c = resolverCliente(a.nuevo_dueno);
      if (c.id !== v.clienteId) {
        data.clienteId = c.id;
        lineas.push(cambio("Dueño", v.cliente?.nombre || v.clienteNombre, c.nombre));
        avisos.push("Las órdenes anteriores conservan al cliente original.");
      }
    }
    if (lineas.length === 1) throw new Error("No hay cambios para este vehículo");
    return {
      titulo: "Editar vehículo",
      tono: "sky",
      lineas,
      avisos,
      ejecutar: async () => {
        const r = await useVehiculosStore.getState().update(v.id, data);
        registrarActividad({ tipo: "VEHICULO", mensaje: `Vehículo editado: ${r.marca} ${r.modelo}`, placa: r.placa, color: "#38bdf8" });
        return { ok: true, placa: r.placa };
      },
    };
  },
};

// ---------------- API pública ----------------
export function esEscritura(nombre: string) {
  return HERRAMIENTAS_POR_NOMBRE.get(nombre)?.escritura === true;
}

/** Ejecuta una consulta; los errores se devuelven al modelo como { error } */
export async function ejecutarConsulta(nombre: string, args: Args): Promise<unknown> {
  const fn = CONSULTAS[nombre] ?? CONSULTAS_ADMIN[nombre];
  if (!fn) return { error: `Herramienta desconocida: ${nombre}` };
  const h = HERRAMIENTAS_POR_NOMBRE.get(nombre);
  if (h && h.permisos.length && !h.permisos.some((p) => can(p))) {
    return { error: "Tu rol no tiene acceso a esta información" };
  }
  try {
    return await fn(args ?? {});
  } catch (err) {
    return { error: err instanceof Error ? err.message : String(err) };
  }
}

/** Valida y arma la tarjeta de confirmación de una acción */
export async function prepararAccion(nombre: string, args: Args): Promise<Propuesta> {
  const fn = ACCIONES[nombre] ?? ACCIONES_ADMIN[nombre];
  if (!fn) throw new Error(`Acción desconocida: ${nombre}`);
  const h = HERRAMIENTAS_POR_NOMBRE.get(nombre);
  if (h && !h.permisos.some((p) => can(p))) throw new Error("Tu rol no puede realizar esta acción");
  const p = await fn(args ?? {});
  return { ...p, ejecutar: () => conOrigen("asistente", p.ejecutar) };
}

/** Etiqueta corta para mostrar qué consultó el asistente */
export const ETIQUETA_HERRAMIENTA: Record<string, string> = {
  resumen_taller: "Revisando el taller",
  buscar_ordenes: "Buscando órdenes",
  detalle_orden: "Leyendo la orden",
  buscar_cliente: "Buscando cliente",
  stock_almacen: "Consultando almacén",
  movimientos_almacen: "Revisando movimientos",
  resumen_caja: "Revisando caja",
  por_cobrar: "Revisando cuentas por cobrar",
  entregas_material: "Revisando entregas",
  catalogo_servicios: "Consultando catálogo",
  abrir_registro_vehiculo: "Abriendo registro",
  buscar_vehiculo: "Buscando vehículo",
  registrar_pago: "Pago",
  iniciar_paso: "Iniciar paso",
  aprobar_paso: "Aprobar paso",
  observar_paso: "Observar paso",
  entregar_material: "Entrega de material",
  registrar_entrada_almacen: "Ingreso de mercadería",
  registrar_gasto: "Gasto",
  ...ETIQUETA_ADMIN,
};
