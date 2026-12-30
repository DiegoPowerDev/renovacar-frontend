// src/lib/asistente/ejecutorAdmin.ts — NAVEGADOR
// Ejecución de las herramientas de herramientasAdmin.ts con la sesión del superadmin,
// usando los mismos stores que la app (mismas validaciones, auditoría y reglas).
// Las escrituras devuelven una tarjeta de confirmación; nada se ejecuta sin ella.

import { collection, getDocs, limit, orderBy, query, Timestamp, where } from "firebase/firestore";
import { db } from "@/firebase/config";
import { useAuthStore } from "@/stores/useAuthStore";
import { useUsersAdminStore, type CuentaAdmin } from "@/stores/useUsersAdminStore";
import { useLeadsStore } from "@/stores/useLeadsStore";
import { useMarketingStore } from "@/stores/useMarketingStore";
import { useProduccionStore, montoPrincipal, ESTADO_DESTAJO_LABEL, type Destajo } from "@/stores/useProduccionStore";
import { usePersonalStore, PERIODO_LABEL, type Persona } from "@/stores/usePersonalStore";
import { useCatalogoStore, type ServicioCatalogo } from "@/stores/useCatalogoStore";
import { useFinanzasStore } from "@/stores/useFinanzasStore";
import { useOrdenesStore, type OrdenTrabajo } from "@/stores/useOrdenesStore";
import { useClientesStore } from "@/stores/useClientesStore";
import { useVehiculosStore } from "@/stores/useVehiculosStore";
import { useDashboardStore } from "@/stores/dashboardStore";
import { useRegistroStore } from "@/stores/useRegistroStore";
import { ALL_ROLES, ROLE_INFO, type AppRole } from "@/lib/roles";
import { AREA_LABEL, type Area } from "@/lib/flujo";
import {
  ESTADO_LEAD,
  FUENTE_LEAD,
  INTERACCION,
  MOTIVO_PERDIDA,
  ES_CERRADO,
  alertasLead,
  alcanzo,
  embudo,
  type EstadoLead,
  type FuenteLead,
  type Lead,
  type MotivoPerdida,
  type TipoInteraccion,
} from "@/lib/leads";
import { TIPO_CONTENIDO, type Contenido, type TipoContenido } from "@/lib/marketing";
import { COL_AUDITORIA, ENTIDAD_LABEL, ACCION_LABEL, mapAuditoria } from "@/lib/auditoria";
import { finanzasOrden, indexarFuentes, resumirFinanzas, type TipoCostoOrden } from "@/lib/finanzas";
import { metodoPago } from "@/lib/etiquetas";
import { screens } from "@/content/screens";
import type { Propuesta } from "@/lib/asistente/ejecutor";
import { resolverCliente, resolverMaterial, resolverOrden, resolverVehiculo } from "@/lib/asistente/ejecutor";

type Args = Record<string, unknown>;
type Consulta = (a: Args) => Promise<unknown> | unknown;
type Preparador = (a: Args) => Promise<Omit<Propuesta, "ejecutar"> & { ejecutar: () => Promise<unknown> }>;

// ---------------- utilidades ----------------
const norm = (s: unknown) =>
  String(s ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const num = (v: unknown) => (typeof v === "number" ? v : Number(v));
const tiene = (a: Args, k: string) => a[k] !== undefined && a[k] !== null && a[k] !== "";
const soles = (n: number) => `S/ ${(Number(n) || 0).toFixed(2)}`;
const fecha = (d?: Date | null) => (d ? d.toLocaleDateString("es-PE", { day: "2-digit", month: "short", year: "numeric" }) : null);
const fechaHora = (d?: Date | null) =>
  d ? d.toLocaleString("es-PE", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }) : null;
const DIA = 86_400_000;
const vacio = (v: unknown) => (v === null || v === undefined || v === "" ? "—" : String(v));
const cambio = (etiqueta: string, antes: unknown, despues: unknown) => ({ etiqueta, valor: `${vacio(antes)} → ${vacio(despues)}` });
const rolLabel = (r: string) => ROLE_INFO[r as AppRole]?.label ?? r;

async function esperar(listo: () => boolean, ms = 8000) {
  const t0 = Date.now();
  while (!listo() && Date.now() - t0 < ms) await new Promise((r) => setTimeout(r, 150));
}

/** Fecha AAAA-MM-DD (opcional HH:mm) en hora local */
function leerFecha(v: unknown, etiqueta = "fecha"): Date {
  const t = str(v);
  const m = t.match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{1,2}):(\d{2}))?$/);
  if (!m) throw new Error(`La ${etiqueta} debe tener el formato AAAA-MM-DD`);
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), m[4] ? Number(m[4]) : 12, m[5] ? Number(m[5]) : 0);
}

/** Elige uno entre varios candidatos por texto; error claro si es ambiguo */
function elegir<T>(ref: unknown, lista: T[], claves: (x: T) => (string | null | undefined)[], que: string, nombre: (x: T) => string): T {
  const t = norm(ref);
  if (!t) throw new Error(`Indica ${que}`);
  const exacto = lista.filter((x) => claves(x).some((c) => norm(c) === t));
  if (exacto.length === 1) return exacto[0];
  const parcial = exacto.length ? exacto : lista.filter((x) => claves(x).some((c) => norm(c).includes(t)));
  if (parcial.length === 1) return parcial[0];
  if (parcial.length > 1) {
    throw new Error(`"${String(ref)}" coincide con varios: ${parcial.slice(0, 6).map(nombre).join(", ")}. Pide al usuario que precise.`);
  }
  throw new Error(`No encontré ${que} "${String(ref)}"`);
}

// ---------------- carga bajo demanda ----------------
async function cuentas(): Promise<CuentaAdmin[]> {
  await useUsersAdminStore.getState().fetchUsers();
  const { users, error } = useUsersAdminStore.getState();
  if (error) throw new Error(error);
  return users;
}
async function leads(): Promise<Lead[]> {
  useLeadsStore.getState().subscribe();
  await esperar(() => !useLeadsStore.getState().cargando);
  return useLeadsStore.getState().leads;
}
async function contenidos(): Promise<Contenido[]> {
  useMarketingStore.getState().subscribe();
  await esperar(() => !useMarketingStore.getState().cargando);
  return useMarketingStore.getState().contenidos;
}
async function produccion() {
  const uid = useAuthStore.getState().user?.uid ?? "";
  useProduccionStore.getState().subscribe("gestion", uid);
  await esperar(() => !useProduccionStore.getState().loading);
  return useProduccionStore.getState();
}
async function personal(): Promise<Persona[]> {
  usePersonalStore.getState().subscribeGestion();
  await esperar(() => !usePersonalStore.getState().loading);
  return usePersonalStore.getState().personal.filter((p) => p.activo);
}
async function finanzas() {
  useFinanzasStore.getState().subscribe();
  await esperar(() => !useFinanzasStore.getState().cargando);
  return useFinanzasStore.getState();
}

const resolverCuenta = async (ref: unknown) =>
  elegir(ref, await cuentas(), (u) => [u.email, u.nombre], "la cuenta", (u) => `${u.nombre} (${u.email})`);
const resolverPersonaNombre = async (ref: unknown) =>
  elegir(ref, await personal(), (p) => [p.nombre, p.email], "a la persona", (p) => p.nombre);

async function resolverLead(ref: unknown): Promise<Lead> {
  const ls = await leads();
  const t = str(ref);
  const up = t.toUpperCase();
  const dig = t.replace(/\D/g, "");
  const placa = up.replace(/[^A-Z0-9]/g, "");
  const directo = ls.filter(
    (l) =>
      l.numero.toUpperCase() === up ||
      (dig.length >= 6 && (l.telefono ?? "").replace(/\D/g, "").endsWith(dig)) ||
      (placa.length >= 5 && (l.placa ?? "").replace(/[^A-Z0-9]/g, "") === placa),
  );
  const activos = directo.filter((l) => !ES_CERRADO(l.estado));
  if (activos.length === 1) return activos[0];
  if (directo.length === 1) return directo[0];
  return elegir(ref, activos.length ? ls.filter((l) => !ES_CERRADO(l.estado)) : ls, (l) => [l.nombre, l.numero], "el lead", (l) => `${l.numero} ${l.nombre}`);
}

const resolverContenido = async (ref: unknown) =>
  elegir(ref, await contenidos(), (c) => [c.titulo], "el contenido", (c) => `"${c.titulo}"`);

function resolverServicio(ref: unknown): ServicioCatalogo {
  return elegir(ref, useCatalogoStore.getState().servicios, (s) => [s.nombre], "el servicio", (s) => s.nombre);
}

function etapaValida(v: unknown): Area {
  const e = str(v).toUpperCase() as Area;
  if (!AREA_LABEL[e] || e === "MECANICA") throw new Error(`Etapa inválida: ${String(v)}`);
  return e;
}

function rolesValidos(v: unknown): AppRole[] {
  const lista = Array.isArray(v) ? v : [];
  const malos = lista.filter((r) => !ALL_ROLES.includes(String(r) as AppRole));
  if (malos.length) throw new Error(`Roles no válidos: ${malos.join(", ")}. Usa listar_roles.`);
  return [...new Set(lista.map((r) => String(r) as AppRole))];
}

function recetaDe(v: unknown) {
  const crudos = Array.isArray(v) ? (v as Args[]) : [];
  return crudos.map((it) => {
    const m = resolverMaterial(it.material);
    const cantidad = num(it.cantidad);
    if (!(cantidad > 0)) throw new Error(`Cantidad inválida para ${m.nombre}`);
    return { materialId: m.id, cantidad, nombre: m.nombre, unidad: m.unidad };
  });
}

function avisosRoles(u: CuentaAdmin | null, nuevos: AppRole[]) {
  const avisos: string[] = [];
  const yo = useAuthStore.getState().user?.uid;
  if (nuevos.includes("superadmin") && !u?.roles.includes("superadmin")) avisos.push("Superadmin da acceso total, incluidas las cuentas y el asistente.");
  if (u?.roles.includes("superadmin") && !nuevos.includes("superadmin")) {
    avisos.push(u.uid === yo ? "No puedes quitarte tu propio rol de superadmin." : "Perderá el acceso total y el asistente.");
  }
  if (nuevos.includes("tecnico") && nuevos.length <= 2) avisos.push("Como técnico solo verá sus trabajos asignados y sus materiales, sin montos.");
  return avisos;
}

function destajosDe(lista: Destajo[], o: OrdenTrabajo, a: Args) {
  let ds = lista.filter((d) => d.ordenNumero === o.numero && d.estado !== "ANULADO");
  if (tiene(a, "etapa")) ds = ds.filter((d) => d.etapa === etapaValida(a.etapa));
  if (tiene(a, "trabajador")) ds = ds.filter((d) => norm(d.trabajadorNombre).includes(norm(a.trabajador)));
  return ds;
}

const resumenDestajo = (d: Destajo) => ({
  orden: d.ordenNumero,
  placa: d.placa,
  etapa: AREA_LABEL[d.etapa],
  trabajador: d.trabajadorNombre,
  trabajo: d.tipoTrabajo || null,
  valorizacion: soles(d.valorizacion),
  retencion: soles(d.retencion),
  a_pagar_ahora: soles(montoPrincipal(d)),
  pagado: soles(d.pagadoTotal),
  estado: ESTADO_DESTAJO_LABEL[d.estado],
  retencion_estado: d.retencionEstado === "RETENIDA" ? "retenida" : d.retencionEstado === "LIBERADA" ? "liberada" : "sin retención",
});

const resumenLead = (l: Lead) => ({
  numero: l.numero,
  nombre: l.nombre,
  telefono: l.telefono,
  placa: l.placa,
  vehiculo: [l.marca, l.modelo].filter(Boolean).join(" ") || null,
  servicio: l.servicio,
  fuente: FUENTE_LEAD[l.fuente]?.label ?? l.fuente,
  estado: ESTADO_LEAD[l.estado]?.label ?? l.estado,
  responsable: l.responsableNombre,
  cotizado: l.montoCotizado != null ? soles(l.montoCotizado) : null,
  contactos: l.contactos,
  ultimo_contacto: fechaHora(l.ultimoContacto),
  proximo_seguimiento: fecha(l.proximoSeguimiento),
  orden: l.ordenNumero,
  motivo_perdida: l.motivoPerdida ? MOTIVO_PERDIDA[l.motivoPerdida] : null,
  llego: fecha(l.creadoEn),
  alertas: alertasLead(l).map((x) => x.texto),
});

// =====================================================================
// CONSULTAS
// =====================================================================
export const CONSULTAS_ADMIN: Record<string, Consulta> = {
  listar_usuarios: async (a) => {
    const t = norm(a.buscar);
    const us = (await cuentas()).filter(
      (u) => !t || [u.nombre, u.email, ...u.roles.map(rolLabel), ...u.roles].some((x) => norm(x).includes(t)),
    );
    return {
      total: us.length,
      cuentas: us.map((u) => ({
        nombre: u.nombre,
        email: u.email,
        roles: u.roles.map(rolLabel),
        activo: u.activo,
        ultimo_acceso: fechaHora(u.ultimoAcceso),
        sin_perfil: u.sinPerfil || undefined,
      })),
    };
  },

  listar_roles: () =>
    ALL_ROLES.map((r) => ({ rol: r, nombre: ROLE_INFO[r].label, grupo: ROLE_INFO[r].grupo, que_permite: ROLE_INFO[r].desc })),

  historial_cambios: async (a) => {
    const dias = Math.min(Math.max(Math.round(num(a.dias)) || 7, 1), 90);
    const desde = new Date(Date.now() - dias * DIA);
    const snap = await getDocs(
      query(collection(db, COL_AUDITORIA), where("fecha", ">=", Timestamp.fromDate(desde)), orderBy("fecha", "desc"), limit(400)),
    );
    const t = norm(a.buscar);
    const p = norm(a.persona);
    const items = snap.docs
      .map((d) => mapAuditoria(d.id, d.data()))
      .filter((r) => !p || norm(r.porNombre).includes(p))
      .filter(
        (r) =>
          !t ||
          [r.titulo, r.ordenNumero, r.placa, r.porNombre, ENTIDAD_LABEL[r.entidad], ...r.cambios.flatMap((c) => [c.label, c.antes, c.despues])].some((x) =>
            norm(x).includes(t),
          ),
      );
    return {
      dias,
      total: items.length,
      registros: items.slice(0, 40).map((r) => ({
        fecha: fechaHora(r.fecha),
        quien: r.porNombre,
        modulo: ENTIDAD_LABEL[r.entidad],
        accion: ACCION_LABEL[r.accion],
        que: r.titulo,
        desde_asistente: r.origen === "asistente" || undefined,
        cambios: r.cambios.slice(0, 8).map((c) => `${c.label}: ${c.antes || "—"} → ${c.despues || "—"}`),
      })),
    };
  },

  buscar_leads: async (a) => {
    const t = norm(a.buscar);
    const dias = num(a.dias);
    const estado = str(a.estado).toUpperCase();
    const fuente = str(a.fuente).toUpperCase();
    const lista = (await leads()).filter(
      (l) =>
        (!t || [l.nombre, l.numero, l.telefono, l.placa, l.servicio, l.responsableNombre].some((x) => norm(x).includes(t))) &&
        (!estado || (estado === "ACTIVOS" ? !ES_CERRADO(l.estado) : l.estado === estado)) &&
        (!fuente || l.fuente === fuente) &&
        (!(dias > 0) || l.creadoEn.getTime() >= Date.now() - dias * DIA),
    );
    return { total: lista.length, leads: lista.slice(0, 30).map(resumenLead) };
  },

  resumen_comercial: async (a) => {
    const dias = Math.max(Math.round(num(a.dias)) || 30, 1);
    const desde = Date.now() - dias * DIA;
    const ls = (await leads()).filter((l) => l.creadoEn.getTime() >= desde);
    const cs = (await contenidos()).filter((c) => c.fecha.getTime() >= desde);
    const mesDesde = new Date(desde);
    const claveDesde = `${mesDesde.getFullYear()}-${String(mesDesde.getMonth() + 1).padStart(2, "0")}`;
    const inv = useLeadsStore.getState().inversiones.filter((i) => i.mes >= claveDesde);
    const invTotal = inv.reduce((s, i) => s + i.monto, 0);
    const totalOrden = new Map(useOrdenesStore.getState().ordenes.map((o) => [o.numero, o.estado === "CANCELADA" ? 0 : o.total]));
    const ingresados = ls.filter((l) => l.estado === "VEHICULO_INGRESADO");
    const porFuente = Object.entries(
      ls.reduce<Record<string, Lead[]>>((acc, l) => ((acc[l.fuente] ??= []).push(l), acc), {}),
    ).map(([f, xs]) => ({
      fuente: FUENTE_LEAD[f as FuenteLead]?.label ?? f,
      leads: xs.length,
      ventas: xs.filter((l) => alcanzo(l, "GANADO")).length,
      vehiculos_ingresados: xs.filter((l) => l.estado === "VEHICULO_INGRESADO").length,
      inversion: soles(inv.filter((i) => i.fuente === f).reduce((s, i) => s + i.monto, 0)),
    }));
    return {
      periodo: `últimos ${dias} días`,
      embudo: embudo(ls).map((p) => ({ paso: p.label, cantidad: p.n, tasa: p.tasa == null ? null : `${Math.round(p.tasa * 100)}%` })),
      perdidos: ls.filter((l) => l.estado === "PERDIDO").length,
      vehiculos_por_marketing: ingresados.length,
      venta_de_esos_vehiculos: soles(ingresados.reduce((s, l) => s + (l.ordenNumero ? totalOrden.get(l.ordenNumero) ?? 0 : 0), 0)),
      inversion_publicidad: soles(invTotal),
      costo_por_lead: invTotal && ls.length ? soles(invTotal / ls.length) : null,
      por_fuente: porFuente,
      contenidos_publicados: cs.length,
      visualizaciones: cs.reduce((s, c) => s + c.visualizaciones, 0),
      interacciones: cs.reduce((s, c) => s + c.interacciones, 0),
    };
  },

  listar_contenidos: async (a) => {
    const t = norm(a.buscar);
    const dias = num(a.dias);
    const cs = (await contenidos()).filter(
      (c) => (!t || norm(c.titulo).includes(t) || norm(c.notas).includes(t)) && (!(dias > 0) || c.fecha.getTime() >= Date.now() - dias * DIA),
    );
    return {
      total: cs.length,
      contenidos: cs.slice(0, 30).map((c) => ({
        titulo: c.titulo,
        tipo: TIPO_CONTENIDO[c.tipo]?.label ?? c.tipo,
        plataforma: FUENTE_LEAD[c.plataforma]?.label ?? c.plataforma,
        fecha: fecha(c.fecha),
        visualizaciones: c.visualizaciones,
        interacciones: c.interacciones,
        por: c.porNombre,
      })),
    };
  },

  listar_destajos: async (a) => {
    const { destajos } = await produccion();
    let ds = destajos;
    if (tiene(a, "estado")) ds = ds.filter((d) => d.estado === str(a.estado).toUpperCase());
    if (tiene(a, "trabajador")) ds = ds.filter((d) => norm(d.trabajadorNombre).includes(norm(a.trabajador)));
    if (tiene(a, "numero_o_placa")) {
      const o = await resolverOrden(a.numero_o_placa);
      ds = ds.filter((d) => d.ordenNumero === o.numero);
    }
    const porAutorizar = ds.filter((d) => d.estado === "POR_AUTORIZAR");
    return {
      total: ds.length,
      por_autorizar: porAutorizar.length,
      monto_por_autorizar: soles(porAutorizar.reduce((s, d) => s + montoPrincipal(d), 0)),
      destajos: ds.slice(0, 40).map(resumenDestajo),
    };
  },

  listar_retrabajos: async (a) => {
    const { retrabajos } = await produccion();
    const rs = tiene(a, "estado") ? retrabajos.filter((r) => r.estado === str(a.estado).toUpperCase()) : retrabajos;
    return {
      total: rs.length,
      retrabajos: rs.slice(0, 40).map((r) => ({
        orden: r.ordenNumero,
        placa: r.placa,
        etapa: AREA_LABEL[r.etapa],
        responsable: r.responsableNombre,
        motivo: r.motivo,
        horas_adicionales: r.horasAdicionales,
        costo_estimado: soles(r.costoEstimado),
        estado: r.estado === "ABIERTO" ? "abierto" : "corregido",
        fecha: fecha(r.fecha),
      })),
    };
  },

  finanzas_orden: async (a) => {
    const f = await finanzas();
    const idx = indexarFuentes({ materiales: f.materiales, destajos: f.destajos, retrabajos: f.retrabajos, costos: f.costos });
    const fila = (o: OrdenTrabajo) => finanzasOrden(o, idx.get(o.numero));
    const pct = (p: number | null) => (p == null ? null : `${Math.round(p * 100)}%`);
    if (tiene(a, "numero_o_placa")) {
      const o = await resolverOrden(a.numero_o_placa);
      const x = fila(o);
      return {
        orden: o.numero,
        placa: o.placa,
        venta: soles(x.venta),
        cobrado: soles(x.cobrado),
        por_cobrar: soles(x.pendiente),
        costo_materiales: soles(x.costoMateriales),
        costo_destajos: soles(x.costoDestajos),
        costo_mano_obra_planilla: soles(x.costoManoObra),
        costo_reprocesos: soles(x.costoReprocesos),
        otros_costos: soles(x.costoOtros),
        costo_total: soles(x.costoTotal),
        margen: soles(x.margen),
        margen_pct: pct(x.margenPct),
        costos_cargados: f.costos
          .filter((c) => c.ordenNumero === o.numero && !c.anulado)
          .map((c) => ({ concepto: c.concepto, monto: soles(c.monto), pagado: c.pagado })),
      };
    }
    const hoy = new Date();
    const ini = new Date(hoy.getFullYear(), hoy.getMonth(), 1).getTime();
    const delMes = useOrdenesStore.getState().ordenes.filter((o) => (o.fechaIngreso?.getTime() ?? 0) >= ini);
    const r = resumirFinanzas(delMes.map(fila));
    return {
      periodo: "este mes (órdenes ingresadas)",
      ordenes: r.ordenes,
      venta: soles(r.venta),
      cobrado: soles(r.cobrado),
      por_cobrar: soles(r.pendiente),
      costo_total: soles(r.costoTotal),
      margen: soles(r.margen),
      margen_pct: pct(r.margenPct),
      ticket_promedio: soles(r.ticketPromedio),
    };
  },

  listar_pagos_orden: async (a) => {
    const o = await resolverOrden(a.numero_o_placa);
    const r = await useOrdenesStore.getState().obtenerResumenPagos(o.numero);
    return {
      orden: o.numero,
      total: soles(r.total),
      pagado: soles(r.totalPagado),
      saldo: soles(r.saldoPendiente),
      pagos: r.pagos.map((p) => ({ fecha: fechaHora(p.fecha), monto: soles(p.monto), metodo: metodoPago(p.metodo), por: p.registradoPor ?? null, nota: p.observaciones ?? null })),
    };
  },

  abrir_pantalla: async (a) => {
    if (tiene(a, "numero_o_placa")) {
      const o = await resolverOrden(a.numero_o_placa);
      if (!useRegistroStore.getState().irAVisualizador({ numero: o.numero })) throw new Error("No tienes acceso al visualizador");
      return { ok: true, abierto: "Visualizador", orden: o.numero, placa: o.placa };
    }
    const can = useAuthStore.getState().can;
    const visibles = screens.filter((s) => s.enable !== false && (!s.permission || can(s.permission)));
    const s = elegir(a.seccion, visibles, (x) => [x.title], "la sección", (x) => x.title);
    useDashboardStore.getState().setSection(s.title);
    return { ok: true, abierto: s.title };
  },
};

// =====================================================================
// ACCIONES (con tarjeta de confirmación)
// =====================================================================
export const ACCIONES_ADMIN: Record<string, Preparador> = {
  // ---------------- cuentas ----------------
  crear_usuario: async (a) => {
    const nombre = str(a.nombre);
    const email = str(a.email).toLowerCase();
    const password = typeof a.password === "string" ? a.password : "";
    const roles = rolesValidos(a.roles);
    if (!nombre) throw new Error("Falta el nombre");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("Correo inválido");
    if (password.length < 6) throw new Error("La contraseña debe tener al menos 6 caracteres");
    if (!roles.length) throw new Error("Indica al menos un rol");
    if ((await cuentas()).some((u) => u.email.toLowerCase() === email)) throw new Error(`Ya existe una cuenta con ${email}`);
    return {
      titulo: "Crear cuenta",
      tono: "sky",
      lineas: [
        { etiqueta: "Nombre", valor: nombre },
        { etiqueta: "Correo", valor: email },
        { etiqueta: "Roles", valor: roles.map(rolLabel).join(", ") },
        { etiqueta: "Contraseña", valor: `${"•".repeat(Math.min(password.length, 10))} (${password.length} caracteres)` },
      ],
      avisos: [...avisosRoles(null, roles), "Comparte la contraseña con la persona por un medio privado; podrá cambiarla en su perfil."],
      ejecutar: async () => {
        const u = await useUsersAdminStore.getState().createUser({ email, password, nombre, roles, activo: true });
        return { ok: true, cuenta: u.email, roles: u.roles.map(rolLabel) };
      },
    };
  },

  cambiar_roles_usuario: async (a) => {
    const u = await resolverCuenta(a.usuario);
    let nuevos: AppRole[];
    if (tiene(a, "roles") && Array.isArray(a.roles) && (a.roles as unknown[]).length) nuevos = rolesValidos(a.roles);
    else {
      const agregar = rolesValidos(a.agregar);
      const quitar = new Set(rolesValidos(a.quitar));
      if (!agregar.length && !quitar.size) throw new Error("Indica los roles nuevos, o qué roles agregar o quitar");
      nuevos = [...new Set([...u.roles.filter((r) => !quitar.has(r)), ...agregar])];
    }
    if (!nuevos.length) throw new Error("La cuenta debe quedar con al menos un rol (o desactívala)");
    const igual = nuevos.length === u.roles.length && nuevos.every((r) => u.roles.includes(r));
    if (igual) throw new Error(`${u.nombre} ya tiene exactamente esos roles`);
    return {
      titulo: "Cambiar roles",
      tono: "violet",
      lineas: [
        { etiqueta: "Cuenta", valor: `${u.nombre} · ${u.email}` },
        cambio("Roles", u.roles.map(rolLabel).join(", "), nuevos.map(rolLabel).join(", ")),
      ],
      avisos: [...avisosRoles(u, nuevos), "El cambio aplica en su próxima acción; si tiene la app abierta, verá el menú nuevo al recargar."],
      ejecutar: async () => {
        await useUsersAdminStore.getState().updateUser(u.uid, { roles: nuevos });
        return { ok: true, cuenta: u.email, roles: nuevos.map(rolLabel) };
      },
    };
  },

  cambiar_acceso_usuario: async (a) => {
    const u = await resolverCuenta(a.usuario);
    const activo = a.activo === true;
    if (u.activo === activo) throw new Error(`La cuenta de ${u.nombre} ya está ${activo ? "activa" : "desactivada"}`);
    const yo = useAuthStore.getState().user?.uid;
    if (!activo && u.uid === yo) throw new Error("No puedes desactivar tu propia cuenta");
    return {
      titulo: activo ? "Activar cuenta" : "Desactivar cuenta",
      tono: activo ? "emerald" : "rose",
      lineas: [
        { etiqueta: "Cuenta", valor: `${u.nombre} · ${u.email}` },
        cambio("Acceso", u.activo ? "Activa" : "Desactivada", activo ? "Activa" : "Desactivada"),
      ],
      avisos: activo ? [] : ["No podrá entrar a la plataforma hasta que se reactive. Sus datos e historial se conservan."],
      ejecutar: async () => {
        await useUsersAdminStore.getState().updateUser(u.uid, { activo });
        return { ok: true, cuenta: u.email, activo };
      },
    };
  },

  editar_usuario: async (a) => {
    const u = await resolverCuenta(a.usuario);
    const patch: { nombre?: string; email?: string; password?: string } = {};
    const lineas = [{ etiqueta: "Cuenta", valor: `${u.nombre} · ${u.email}` }];
    if (tiene(a, "nombre") && str(a.nombre) !== u.nombre) {
      patch.nombre = str(a.nombre);
      lineas.push(cambio("Nombre", u.nombre, patch.nombre));
    }
    if (tiene(a, "email") && str(a.email).toLowerCase() !== u.email.toLowerCase()) {
      patch.email = str(a.email).toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(patch.email)) throw new Error("Correo inválido");
      lineas.push(cambio("Correo", u.email, patch.email));
    }
    if (tiene(a, "nueva_password")) {
      const pw = String(a.nueva_password);
      if (pw.length < 6) throw new Error("La contraseña debe tener al menos 6 caracteres");
      patch.password = pw;
      lineas.push({ etiqueta: "Contraseña", valor: `Nueva (${pw.length} caracteres)` });
    }
    if (!Object.keys(patch).length) throw new Error("No hay cambios que aplicar");
    return {
      titulo: "Editar cuenta",
      tono: "sky",
      lineas,
      avisos: patch.password ? ["Se cerrarán sus sesiones abiertas; deberá entrar con la contraseña nueva."] : [],
      ejecutar: async () => {
        await useUsersAdminStore.getState().updateUser(u.uid, patch);
        return { ok: true, cuenta: patch.email ?? u.email, cambios: Object.keys(patch).map((k) => (k === "password" ? "contraseña" : k)) };
      },
    };
  },

  eliminar_usuario: async (a) => {
    const u = await resolverCuenta(a.usuario);
    if (u.uid === useAuthStore.getState().user?.uid) throw new Error("No puedes eliminar tu propia cuenta");
    return {
      titulo: "Eliminar cuenta",
      tono: "rose",
      lineas: [
        { etiqueta: "Cuenta", valor: `${u.nombre} · ${u.email}` },
        { etiqueta: "Roles", valor: u.roles.map(rolLabel).join(", ") },
      ],
      avisos: ["No se puede deshacer. Si la persona puede volver, es mejor desactivar la cuenta.", "Lo que registró (órdenes, pagos, historial) se conserva."],
      ejecutar: async () => {
        await useUsersAdminStore.getState().deleteUser(u.uid);
        return { ok: true, eliminada: u.email };
      },
    };
  },

  // ---------------- comercial ----------------
  crear_lead: async (a) => {
    const nombre = str(a.nombre);
    const fuente = str(a.fuente).toUpperCase() as FuenteLead;
    if (!nombre) throw new Error("Falta el nombre");
    if (!FUENTE_LEAD[fuente]) throw new Error("Fuente inválida");
    if (!tiene(a, "telefono") && !tiene(a, "placa")) throw new Error("Indica al menos el teléfono o la placa");
    const resp = tiene(a, "responsable") ? await resolverPersonaNombre(a.responsable) : null;
    await leads();
    return {
      titulo: "Registrar lead",
      tono: "sky",
      lineas: [
        { etiqueta: "Nombre", valor: nombre },
        ...(tiene(a, "telefono") ? [{ etiqueta: "Teléfono", valor: str(a.telefono) }] : []),
        ...(tiene(a, "placa") ? [{ etiqueta: "Placa", valor: str(a.placa).toUpperCase() }] : []),
        ...(tiene(a, "servicio") ? [{ etiqueta: "Necesita", valor: str(a.servicio) }] : []),
        { etiqueta: "Llegó por", valor: FUENTE_LEAD[fuente].label },
        { etiqueta: "Responsable", valor: resp?.nombre ?? "Sin asignar" },
      ],
      avisos: [],
      ejecutar: async () => {
        try {
          const l = await useLeadsStore.getState().crearLead({
            nombre,
            telefono: str(a.telefono) || undefined,
            placa: str(a.placa) || undefined,
            marca: str(a.marca) || undefined,
            modelo: str(a.modelo) || undefined,
            servicio: str(a.servicio) || undefined,
            fuente,
            responsable: resp ? { uid: resp.uid, nombre: resp.nombre } : null,
            notas: str(a.notas) || undefined,
          });
          return { ok: true, lead: l.numero };
        } catch (e) {
          const m = e instanceof Error ? e.message : String(e);
          throw new Error(m.startsWith("DUPLICADO:") ? m.split(":").slice(2).join(":") : m);
        }
      },
    };
  },

  editar_lead: async (a) => {
    const l = await resolverLead(a.lead);
    const patch: Record<string, unknown> = {};
    const lineas = [{ etiqueta: "Lead", valor: `${l.numero} · ${l.nombre}` }];
    for (const [k, etq, actual] of [
      ["nombre", "Nombre", l.nombre],
      ["telefono", "Teléfono", l.telefono],
      ["placa", "Placa", l.placa],
      ["servicio", "Necesita", l.servicio],
      ["notas", "Notas", l.notas],
    ] as const) {
      if (tiene(a, k)) {
        patch[k] = str(a[k]);
        lineas.push(cambio(etq, actual, patch[k]));
      }
    }
    if (tiene(a, "fuente")) {
      const f = str(a.fuente).toUpperCase() as FuenteLead;
      if (!FUENTE_LEAD[f]) throw new Error("Fuente inválida");
      patch.fuente = f;
      lineas.push(cambio("Fuente", FUENTE_LEAD[l.fuente].label, FUENTE_LEAD[f].label));
    }
    if (tiene(a, "responsable")) {
      const p = await resolverPersonaNombre(a.responsable);
      patch.responsable = { uid: p.uid, nombre: p.nombre };
      lineas.push(cambio("Responsable", l.responsableNombre, p.nombre));
    }
    if (tiene(a, "proximo_seguimiento")) {
      patch.proximoSeguimiento = leerFecha(a.proximo_seguimiento, "fecha del seguimiento");
      lineas.push(cambio("Próximo seguimiento", fecha(l.proximoSeguimiento), fecha(patch.proximoSeguimiento as Date)));
    }
    if (lineas.length === 1) throw new Error("No hay cambios que aplicar");
    return {
      titulo: "Editar lead",
      tono: "sky",
      lineas,
      avisos: [],
      ejecutar: async () => {
        await useLeadsStore.getState().editarLead(l.id, patch);
        return { ok: true, lead: l.numero };
      },
    };
  },

  cambiar_estado_lead: async (a) => {
    const l = await resolverLead(a.lead);
    const estado = str(a.estado).toUpperCase() as EstadoLead;
    if (!ESTADO_LEAD[estado] || estado === "VEHICULO_INGRESADO") {
      throw new Error("Estado inválido (para el ingreso del vehículo usa abrir_registro_vehiculo)");
    }
    if (l.estado === estado) throw new Error(`El lead ya está en ${ESTADO_LEAD[estado].label}`);
    const motivo = str(a.motivo_perdida).toUpperCase() as MotivoPerdida;
    if (estado === "PERDIDO" && !MOTIVO_PERDIDA[motivo]) throw new Error("Para marcarlo perdido indica el motivo");
    const extra = {
      montoCotizado: tiene(a, "monto_cotizado") ? num(a.monto_cotizado) : undefined,
      diagnosticoFecha: tiene(a, "fecha_diagnostico") ? leerFecha(a.fecha_diagnostico, "fecha del diagnóstico") : undefined,
      motivoPerdida: estado === "PERDIDO" ? motivo : undefined,
      detallePerdida: str(a.detalle) || undefined,
      nota: str(a.nota) || undefined,
    };
    return {
      titulo: "Cambiar estado del lead",
      tono: estado === "PERDIDO" ? "rose" : estado === "GANADO" ? "emerald" : "violet",
      lineas: [
        { etiqueta: "Lead", valor: `${l.numero} · ${l.nombre}` },
        cambio("Estado", ESTADO_LEAD[l.estado].label, ESTADO_LEAD[estado].label),
        ...(extra.montoCotizado != null ? [{ etiqueta: "Cotizado", valor: soles(extra.montoCotizado) }] : []),
        ...(extra.diagnosticoFecha ? [{ etiqueta: "Diagnóstico", valor: fechaHora(extra.diagnosticoFecha) ?? "" }] : []),
        ...(extra.motivoPerdida ? [{ etiqueta: "Motivo", valor: MOTIVO_PERDIDA[extra.motivoPerdida] }] : []),
        ...(extra.nota ? [{ etiqueta: "Nota", valor: extra.nota }] : []),
      ],
      avisos: [],
      ejecutar: async () => {
        await useLeadsStore.getState().cambiarEstado(l.id, estado, extra);
        return { ok: true, lead: l.numero, estado: ESTADO_LEAD[estado].label };
      },
    };
  },

  registrar_contacto_lead: async (a) => {
    const l = await resolverLead(a.lead);
    const tipo = str(a.tipo).toUpperCase() as TipoInteraccion;
    if (!INTERACCION[tipo] || tipo === "ESTADO") throw new Error("Tipo de contacto inválido");
    const prox = tiene(a, "proximo_seguimiento") ? leerFecha(a.proximo_seguimiento, "fecha del seguimiento") : null;
    return {
      titulo: "Registrar contacto",
      tono: "sky",
      lineas: [
        { etiqueta: "Lead", valor: `${l.numero} · ${l.nombre}` },
        { etiqueta: "Contacto", valor: INTERACCION[tipo].label },
        ...(str(a.nota) ? [{ etiqueta: "Nota", valor: str(a.nota) }] : []),
        ...(prox ? [{ etiqueta: "Próximo seguimiento", valor: fecha(prox) ?? "" }] : []),
      ],
      avisos: l.estado === "NUEVO" ? ["El lead pasará a Contactado."] : [],
      ejecutar: async () => {
        await useLeadsStore.getState().registrarContacto(l.id, tipo, str(a.nota) || undefined, prox);
        return { ok: true, lead: l.numero };
      },
    };
  },

  guardar_inversion_publicidad: async (a) => {
    const mes = str(a.mes);
    const fuente = str(a.fuente).toUpperCase() as FuenteLead;
    const monto = num(a.monto);
    if (!/^\d{4}-\d{2}$/.test(mes)) throw new Error("El mes debe ser AAAA-MM");
    if (!FUENTE_LEAD[fuente]) throw new Error("Fuente inválida");
    if (!(monto >= 0)) throw new Error("Monto inválido");
    await leads();
    const previo = useLeadsStore.getState().inversiones.find((i) => i.mes === mes && i.fuente === fuente);
    return {
      titulo: "Inversión en publicidad",
      tono: "amber",
      lineas: [
        { etiqueta: "Mes", valor: mes },
        { etiqueta: "Plataforma", valor: FUENTE_LEAD[fuente].label },
        previo ? cambio("Monto", soles(previo.monto), soles(monto)) : { etiqueta: "Monto", valor: soles(monto) },
      ],
      avisos: previo ? ["Reemplaza el monto ya registrado para ese mes."] : [],
      ejecutar: async () => {
        await useLeadsStore.getState().guardarInversion(mes, fuente, monto);
        return { ok: true, mes, fuente: FUENTE_LEAD[fuente].label, monto: soles(monto) };
      },
    };
  },

  // ---------------- marketing ----------------
  registrar_contenido: async (a) => {
    const tipo = str(a.tipo).toUpperCase() as TipoContenido;
    const plataforma = str(a.plataforma).toUpperCase() as FuenteLead;
    const titulo = str(a.titulo);
    if (!titulo) throw new Error("Falta el título");
    if (!TIPO_CONTENIDO[tipo]) throw new Error("Tipo de contenido inválido");
    if (!FUENTE_LEAD[plataforma]) throw new Error("Plataforma inválida");
    const f = tiene(a, "fecha") ? leerFecha(a.fecha) : new Date();
    const datos = {
      tipo,
      plataforma,
      titulo,
      fecha: f,
      enlace: str(a.enlace) || null,
      visualizaciones: Math.max(0, Math.round(num(a.visualizaciones)) || 0),
      interacciones: Math.max(0, Math.round(num(a.interacciones)) || 0),
      notas: str(a.notas) || null,
    };
    return {
      titulo: "Registrar contenido",
      tono: "violet",
      lineas: [
        { etiqueta: "Título", valor: titulo },
        { etiqueta: "Tipo", valor: TIPO_CONTENIDO[tipo].label },
        { etiqueta: "Plataforma", valor: FUENTE_LEAD[plataforma].label },
        { etiqueta: "Fecha", valor: fecha(f) ?? "" },
        { etiqueta: "Vistas / interacciones", valor: `${datos.visualizaciones} / ${datos.interacciones}` },
      ],
      avisos: [],
      ejecutar: async () => {
        await contenidos();
        await useMarketingStore.getState().crear(datos);
        return { ok: true, contenido: titulo };
      },
    };
  },

  editar_contenido: async (a) => {
    const c = await resolverContenido(a.contenido);
    const patch: Record<string, unknown> = {};
    const lineas = [{ etiqueta: "Contenido", valor: c.titulo }];
    if (tiene(a, "titulo")) {
      patch.titulo = str(a.titulo);
      lineas.push(cambio("Título", c.titulo, patch.titulo));
    }
    if (tiene(a, "tipo")) {
      const t = str(a.tipo).toUpperCase() as TipoContenido;
      if (!TIPO_CONTENIDO[t]) throw new Error("Tipo inválido");
      patch.tipo = t;
      lineas.push(cambio("Tipo", TIPO_CONTENIDO[c.tipo].label, TIPO_CONTENIDO[t].label));
    }
    if (tiene(a, "plataforma")) {
      const p = str(a.plataforma).toUpperCase() as FuenteLead;
      if (!FUENTE_LEAD[p]) throw new Error("Plataforma inválida");
      patch.plataforma = p;
      lineas.push(cambio("Plataforma", FUENTE_LEAD[c.plataforma].label, FUENTE_LEAD[p].label));
    }
    if (tiene(a, "fecha")) {
      patch.fecha = leerFecha(a.fecha);
      lineas.push(cambio("Fecha", fecha(c.fecha), fecha(patch.fecha as Date)));
    }
    if (tiene(a, "enlace")) {
      patch.enlace = str(a.enlace);
      lineas.push(cambio("Enlace", c.enlace, patch.enlace));
    }
    if (tiene(a, "visualizaciones")) {
      patch.visualizaciones = Math.max(0, Math.round(num(a.visualizaciones)));
      lineas.push(cambio("Visualizaciones", c.visualizaciones, patch.visualizaciones));
    }
    if (tiene(a, "interacciones")) {
      patch.interacciones = Math.max(0, Math.round(num(a.interacciones)));
      lineas.push(cambio("Interacciones", c.interacciones, patch.interacciones));
    }
    if (tiene(a, "notas")) {
      patch.notas = str(a.notas);
      lineas.push(cambio("Notas", c.notas, patch.notas));
    }
    if (lineas.length === 1) throw new Error("No hay cambios que aplicar");
    return {
      titulo: "Editar contenido",
      tono: "violet",
      lineas,
      avisos: [],
      ejecutar: async () => {
        await useMarketingStore.getState().editar(c.id, patch);
        return { ok: true, contenido: (patch.titulo as string) ?? c.titulo };
      },
    };
  },

  eliminar_contenido: async (a) => {
    const c = await resolverContenido(a.contenido);
    return {
      titulo: "Eliminar contenido",
      tono: "rose",
      lineas: [
        { etiqueta: "Contenido", valor: c.titulo },
        { etiqueta: "Publicado", valor: `${fecha(c.fecha)} · ${FUENTE_LEAD[c.plataforma]?.label ?? c.plataforma}` },
      ],
      avisos: ["Dejará de contar en las métricas de marketing."],
      ejecutar: async () => {
        await useMarketingStore.getState().eliminar(c.id);
        return { ok: true, eliminado: c.titulo };
      },
    };
  },

  // ---------------- producción ----------------
  asignar_responsable: async (a) => {
    const o = await resolverOrden(a.numero_o_placa);
    const etapa = etapaValida(a.etapa);
    if (!o.areas.includes(etapa)) throw new Error(`La orden ${o.numero} no incluye ${AREA_LABEL[etapa]}`);
    const p = await resolverPersonaNombre(a.persona);
    const modalidad = str(a.modalidad).toUpperCase() === "PLANILLA" ? "PLANILLA" : "DESTAJO";
    const valorizacion = tiene(a, "valorizacion") ? num(a.valorizacion) : undefined;
    const retencion = tiene(a, "retencion") ? num(a.retencion) : undefined;
    if (modalidad === "DESTAJO" && !(Number(valorizacion) > 0)) throw new Error("Para destajo indica la valorización (cuánto se le paga)");
    const actual = o.flujo?.[etapa]?.responsableNombre;
    return {
      titulo: `Responsable de ${AREA_LABEL[etapa]}`,
      tono: "sky",
      lineas: [
        { etiqueta: "Orden", valor: `${o.numero} · ${o.placa}` },
        cambio("Responsable", actual, p.nombre),
        { etiqueta: "Modalidad", valor: modalidad === "DESTAJO" ? "Destajo" : "Planilla" },
        ...(modalidad === "DESTAJO" ? [{ etiqueta: "Valorización", valor: soles(valorizacion ?? 0) }] : []),
        ...(retencion ? [{ etiqueta: "Retención", valor: soles(retencion) }] : []),
        ...(str(a.tipo_trabajo) ? [{ etiqueta: "Trabajo", valor: str(a.tipo_trabajo) }] : []),
      ],
      avisos: actual && actual !== p.nombre ? [`Reemplaza a ${actual} como responsable.`] : [],
      ejecutar: async () => {
        await useProduccionStore.getState().asignarResponsable(o.numero, etapa, {
          persona: { uid: p.uid, nombre: p.nombre },
          modalidad,
          valorizacion,
          retencion,
          tipoTrabajo: str(a.tipo_trabajo) || undefined,
          piezas: Array.isArray(a.piezas) ? (a.piezas as unknown[]).map(String) : undefined,
        });
        return { ok: true, orden: o.numero, etapa: AREA_LABEL[etapa], responsable: p.nombre };
      },
    };
  },

  registrar_avance: async (a) => {
    const o = await resolverOrden(a.numero_o_placa);
    const etapa = etapaValida(a.etapa);
    const texto = str(a.texto);
    if (!texto) throw new Error("Falta el texto del avance");
    const tipo = (["AVANCE", "INCIDENCIA", "MATERIAL"].includes(str(a.tipo).toUpperCase()) ? str(a.tipo).toUpperCase() : "AVANCE") as
      | "AVANCE"
      | "INCIDENCIA"
      | "MATERIAL";
    return {
      titulo: tipo === "INCIDENCIA" ? "Registrar incidencia" : tipo === "MATERIAL" ? "Pedido de material" : "Registrar avance",
      tono: tipo === "INCIDENCIA" ? "amber" : "sky",
      lineas: [
        { etiqueta: "Orden", valor: `${o.numero} · ${o.placa}` },
        { etiqueta: "Etapa", valor: AREA_LABEL[etapa] },
        { etiqueta: "Texto", valor: texto },
      ],
      avisos: [],
      ejecutar: async () => {
        await useProduccionStore.getState().registrarAvance(o.numero, etapa, { tipo, texto });
        return { ok: true, orden: o.numero, etapa: AREA_LABEL[etapa] };
      },
    };
  },

  terminar_etapa: async (a) => {
    const o = await resolverOrden(a.numero_o_placa);
    const etapa = etapaValida(a.etapa);
    const aprobar = a.aprobar === true;
    return {
      titulo: `Terminar ${AREA_LABEL[etapa]}`,
      tono: "violet",
      lineas: [
        { etiqueta: "Orden", valor: `${o.numero} · ${o.placa}` },
        { etiqueta: "Etapa", valor: `${AREA_LABEL[etapa]} → ${aprobar ? "Aprobada" : "Terminada (por revisar)"}` },
        ...(str(a.nota) ? [{ etiqueta: "Nota", valor: str(a.nota) }] : []),
      ],
      avisos: ["Necesita las fotos de evidencia de la etapa subidas en la app."],
      ejecutar: async () => {
        await useProduccionStore.getState().terminarEtapa(o.numero, etapa, { nota: str(a.nota) || undefined, aprobar });
        return { ok: true, orden: o.numero, etapa: AREA_LABEL[etapa], estado: aprobar ? "aprobada" : "terminada" };
      },
    };
  },

  pagar_destajo: async (a) => {
    const o = await resolverOrden(a.numero_o_placa);
    const { destajos } = await produccion();
    const liberar = a.liberar_retencion === true;
    const metodo = str(a.metodo).toUpperCase() || "EFECTIVO";
    const candidatos = destajosDe(destajos, o, a).filter((d) =>
      liberar ? d.retencionEstado === "RETENIDA" && d.estado === "PAGADO" : d.estado === "POR_AUTORIZAR",
    );
    if (!candidatos.length) {
      throw new Error(liberar ? `No hay retenciones pendientes en ${o.numero}` : `No hay destajos por autorizar en ${o.numero}`);
    }
    if (candidatos.length > 1) {
      throw new Error(`Hay varios: ${candidatos.map((d) => `${AREA_LABEL[d.etapa]} (${d.trabajadorNombre})`).join(", ")}. Indica la etapa o el trabajador.`);
    }
    const d = candidatos[0];
    const monto = liberar ? d.retencion : montoPrincipal(d);
    return {
      titulo: liberar ? "Liberar retención" : "Pagar destajo",
      tono: "emerald",
      lineas: [
        { etiqueta: "Trabajador", valor: d.trabajadorNombre },
        { etiqueta: "Orden", valor: `${d.ordenNumero} · ${AREA_LABEL[d.etapa]}` },
        { etiqueta: "Monto", valor: soles(monto) },
        { etiqueta: "Método", valor: metodoPago(metodo) },
        ...(!liberar && d.retencion ? [{ etiqueta: "Queda retenido", valor: soles(d.retencion) }] : []),
      ],
      avisos: ["Se registra como egreso en caja."],
      ejecutar: async () => {
        const st = useProduccionStore.getState();
        if (liberar) await st.liberarRetencion(d.id, metodo);
        else await st.pagarDestajo(d.id, metodo);
        return { ok: true, trabajador: d.trabajadorNombre, monto: soles(monto) };
      },
    };
  },

  editar_retrabajo: async (a) => {
    const o = await resolverOrden(a.numero_o_placa);
    const { retrabajos } = await produccion();
    let rs = retrabajos.filter((r) => r.ordenNumero === o.numero);
    if (tiene(a, "etapa")) rs = rs.filter((r) => r.etapa === etapaValida(a.etapa));
    if (!rs.length) throw new Error(`No hay retrabajos en ${o.numero}`);
    if (rs.length > 1) throw new Error(`Hay varios retrabajos: ${rs.map((r) => AREA_LABEL[r.etapa]).join(", ")}. Indica la etapa.`);
    const r = rs[0];
    const input: { horasAdicionales?: number; costoEstimado?: number } = {};
    if (tiene(a, "horas_adicionales")) input.horasAdicionales = num(a.horas_adicionales);
    if (tiene(a, "costo_estimado")) input.costoEstimado = num(a.costo_estimado);
    if (!Object.keys(input).length) throw new Error("Indica las horas o el costo");
    return {
      titulo: "Editar retrabajo",
      tono: "amber",
      lineas: [
        { etiqueta: "Orden", valor: `${o.numero} · ${AREA_LABEL[r.etapa]}` },
        ...(input.horasAdicionales != null ? [cambio("Horas adicionales", r.horasAdicionales, input.horasAdicionales)] : []),
        ...(input.costoEstimado != null ? [cambio("Costo estimado", soles(r.costoEstimado), soles(input.costoEstimado))] : []),
      ],
      avisos: [],
      ejecutar: async () => {
        await useProduccionStore.getState().editarRetrabajo(r.id, input);
        return { ok: true, orden: o.numero };
      },
    };
  },

  autorizar_entrega_con_saldo: async (a) => {
    const o = await resolverOrden(a.numero_o_placa);
    const motivo = str(a.motivo);
    if (!motivo) throw new Error("Indica el motivo de la autorización");
    if (!(o.saldoPendiente > 0)) throw new Error(`${o.numero} no tiene saldo pendiente`);
    return {
      titulo: "Autorizar entrega con saldo",
      tono: "amber",
      lineas: [
        { etiqueta: "Orden", valor: `${o.numero} · ${o.placa}` },
        { etiqueta: "Cliente", valor: o.clienteNombre || "—" },
        { etiqueta: "Saldo pendiente", valor: soles(o.saldoPendiente) },
        { etiqueta: "Motivo", valor: motivo },
      ],
      avisos: ["El vehículo podrá entregarse sin cobrar el saldo; la deuda sigue registrada."],
      ejecutar: async () => {
        await useProduccionStore.getState().autorizarSaldo(o.numero, motivo);
        return { ok: true, orden: o.numero };
      },
    };
  },

  fijar_cuota_material: async (a) => {
    const p = await resolverPersonaNombre(a.persona);
    const periodo = str(a.periodo).toUpperCase() as keyof typeof PERIODO_LABEL;
    if (!PERIODO_LABEL[periodo]) throw new Error("Periodo inválido (DIA, SEMANA o MES)");
    const items = recetaDe(a.items).map((x) => ({ materialId: x.materialId, materialNombre: x.nombre, unidad: x.unidad, cantidad: x.cantidad }));
    if (!items.length) throw new Error("Indica al menos un material");
    return {
      titulo: "Fijar cuota de materiales",
      tono: "sky",
      lineas: [
        { etiqueta: "Trabajador", valor: p.nombre },
        { etiqueta: "Periodo", valor: PERIODO_LABEL[periodo] },
        ...items.map((i) => ({ etiqueta: i.materialNombre, valor: `${i.cantidad} ${i.unidad}` })),
      ],
      avisos: ["Reemplaza la cuota anterior de esta persona."],
      ejecutar: async () => {
        await usePersonalStore.getState().guardarCuota({ uid: p.uid, nombre: p.nombre, periodo, items });
        return { ok: true, trabajador: p.nombre };
      },
    };
  },

  // ---------------- catálogo ----------------
  crear_servicio: async (a) => {
    const nombre = str(a.nombre);
    const precio = num(a.precio);
    if (!nombre) throw new Error("Falta el nombre");
    if (!(precio >= 0)) throw new Error("Precio inválido");
    if (useCatalogoStore.getState().servicios.some((s) => norm(s.nombre) === norm(nombre))) throw new Error(`Ya existe el servicio "${nombre}"`);
    const area = tiene(a, "area") ? etapaValida(a.area) : null;
    const receta = recetaDe(a.receta);
    return {
      titulo: "Crear servicio",
      tono: "sky",
      lineas: [
        { etiqueta: "Servicio", valor: nombre },
        { etiqueta: "Precio", valor: soles(precio) },
        { etiqueta: "Área", valor: area ? AREA_LABEL[area] : "—" },
        { etiqueta: "Receta", valor: receta.length ? receta.map((r) => `${r.nombre} ${r.cantidad} ${r.unidad}`).join(", ") : "Sin materiales" },
      ],
      avisos: [],
      ejecutar: async () => {
        const st = useCatalogoStore.getState();
        const s = await st.create({ nombre, precioBase: precio, area, descripcion: str(a.descripcion) || undefined });
        if (receta.length) await st.update(s.id, { receta: receta.map((r) => ({ materialId: r.materialId, cantidad: r.cantidad })) });
        return { ok: true, servicio: nombre };
      },
    };
  },

  editar_servicio: async (a) => {
    const s = resolverServicio(a.servicio);
    const patch: Record<string, unknown> = {};
    const lineas = [{ etiqueta: "Servicio", valor: s.nombre }];
    if (tiene(a, "nombre")) {
      patch.nombre = str(a.nombre);
      lineas.push(cambio("Nombre", s.nombre, patch.nombre));
    }
    if (tiene(a, "precio")) {
      const p = num(a.precio);
      if (!(p >= 0)) throw new Error("Precio inválido");
      patch.precioBase = p;
      lineas.push(cambio("Precio", soles(s.precioBase), soles(p)));
    }
    if (tiene(a, "area")) {
      const ar = etapaValida(a.area);
      patch.area = ar;
      lineas.push(cambio("Área", s.area ? AREA_LABEL[s.area] : null, AREA_LABEL[ar]));
    }
    if (tiene(a, "descripcion")) {
      patch.descripcion = str(a.descripcion);
      lineas.push(cambio("Descripción", s.descripcion, patch.descripcion));
    }
    if (typeof a.activo === "boolean") {
      patch.activo = a.activo;
      lineas.push(cambio("Activo", s.activo ? "Sí" : "No", a.activo ? "Sí" : "No"));
    }
    if (Array.isArray(a.receta)) {
      const receta = recetaDe(a.receta);
      patch.receta = receta.map((r) => ({ materialId: r.materialId, cantidad: r.cantidad }));
      lineas.push({ etiqueta: "Receta nueva", valor: receta.length ? receta.map((r) => `${r.nombre} ${r.cantidad} ${r.unidad}`).join(", ") : "Sin materiales" });
    }
    if (lineas.length === 1) throw new Error("No hay cambios que aplicar");
    return {
      titulo: "Editar servicio",
      tono: "sky",
      lineas,
      avisos: patch.precioBase != null ? ["El precio nuevo aplica a las cotizaciones siguientes; las ya hechas no cambian."] : [],
      ejecutar: async () => {
        await useCatalogoStore.getState().update(s.id, patch);
        return { ok: true, servicio: (patch.nombre as string) ?? s.nombre };
      },
    };
  },

  eliminar_servicio: async (a) => {
    const s = resolverServicio(a.servicio);
    return {
      titulo: "Eliminar servicio",
      tono: "rose",
      lineas: [
        { etiqueta: "Servicio", valor: s.nombre },
        { etiqueta: "Precio", valor: soles(s.precioBase) },
      ],
      avisos: ["Si alguna orden lo usa no se podrá borrar; en ese caso desactívalo."],
      ejecutar: async () => {
        await useCatalogoStore.getState().destroy(s.id);
        return { ok: true, eliminado: s.nombre };
      },
    };
  },

  // ---------------- costos, pagos y fichas ----------------
  agregar_costo_orden: async (a) => {
    const o = await resolverOrden(a.numero_o_placa);
    const tipo = str(a.tipo).toUpperCase() as TipoCostoOrden;
    const TIPOS: Record<TipoCostoOrden, string> = { MANO_OBRA: "Mano de obra", REPUESTO: "Repuesto", TERCERO: "Servicio de tercero", OTRO: "Otro" };
    if (!TIPOS[tipo]) throw new Error("Tipo de costo inválido");
    const concepto = str(a.concepto);
    const monto = num(a.monto);
    if (!concepto) throw new Error("Falta el concepto");
    if (!(monto > 0)) throw new Error("El monto debe ser mayor a 0");
    const pagado = a.pagado === true;
    const metodo = str(a.metodo).toUpperCase() || "EFECTIVO";
    return {
      titulo: "Agregar costo a la orden",
      tono: "amber",
      lineas: [
        { etiqueta: "Orden", valor: `${o.numero} · ${o.placa}` },
        { etiqueta: "Tipo", valor: TIPOS[tipo] },
        { etiqueta: "Concepto", valor: concepto },
        { etiqueta: "Monto", valor: soles(monto) },
        { etiqueta: "Pagado", valor: pagado ? `Sí (${metodoPago(metodo)})` : "No, por pagar" },
      ],
      avisos: pagado ? ["También se registra el gasto en caja."] : [],
      ejecutar: async () => {
        await finanzas();
        await useFinanzasStore.getState().agregarCosto(o, { tipo, concepto, monto, pagado, metodo: pagado ? metodo : undefined });
        return { ok: true, orden: o.numero, concepto, monto: soles(monto) };
      },
    };
  },

  anular_costo_orden: async (a) => {
    const o = await resolverOrden(a.numero_o_placa);
    const motivo = str(a.motivo);
    if (!motivo) throw new Error("Indica el motivo");
    const { costos } = await finanzas();
    const c = elegir(
      a.concepto,
      costos.filter((x) => x.ordenNumero === o.numero && !x.anulado),
      (x) => [x.concepto],
      "el costo",
      (x) => `${x.concepto} (${soles(x.monto)})`,
    );
    return {
      titulo: "Anular costo",
      tono: "rose",
      lineas: [
        { etiqueta: "Orden", valor: `${o.numero} · ${o.placa}` },
        { etiqueta: "Costo", valor: `${c.concepto} · ${soles(c.monto)}` },
        { etiqueta: "Motivo", valor: motivo },
      ],
      avisos: c.pagado ? ["El gasto de caja asociado no se borra: corrígelo aparte si corresponde."] : [],
      ejecutar: async () => {
        await useFinanzasStore.getState().anularCosto(c.id, motivo);
        return { ok: true, anulado: c.concepto };
      },
    };
  },

  eliminar_pago: async (a) => {
    const o = await resolverOrden(a.numero_o_placa);
    const monto = num(a.monto);
    const r = await useOrdenesStore.getState().obtenerResumenPagos(o.numero);
    let ps = r.pagos.filter((p) => Math.abs(p.monto - monto) < 0.005);
    if (tiene(a, "fecha")) {
      const d = leerFecha(a.fecha);
      ps = ps.filter((p) => p.fecha && p.fecha.toDateString() === d.toDateString());
    }
    if (!ps.length) throw new Error(`No hay un pago de ${soles(monto)} en ${o.numero}. Usa listar_pagos_orden.`);
    if (ps.length > 1) throw new Error(`Hay ${ps.length} pagos de ${soles(monto)}; indica la fecha (AAAA-MM-DD).`);
    const p = ps[0];
    return {
      titulo: "Eliminar pago",
      tono: "rose",
      lineas: [
        { etiqueta: "Orden", valor: `${o.numero} · ${o.placa}` },
        { etiqueta: "Pago", valor: `${soles(p.monto)} · ${metodoPago(p.metodo)} · ${fechaHora(p.fecha) ?? ""}` },
        { etiqueta: "Saldo", valor: `${soles(r.saldoPendiente)} → ${soles(r.saldoPendiente + p.monto)}` },
      ],
      avisos: ["Úsalo solo para corregir un pago mal registrado. Queda en el historial de cambios."],
      ejecutar: async () => {
        const res = await useOrdenesStore.getState().eliminarPago(o.numero, p.id);
        return { ok: true, orden: o.numero, saldo_pendiente: soles(res.saldoPendiente) };
      },
    };
  },

  eliminar_cliente: async (a) => {
    const c = resolverCliente(a.cliente);
    const vehs = useVehiculosStore.getState().vehiculos.filter((v) => v.clienteId === c.id);
    if (vehs.length) throw new Error(`${c.nombre} tiene vehículos (${vehs.map((v) => v.placa).join(", ")}): elimínalos o cámbialos de dueño primero`);
    return {
      titulo: "Eliminar cliente",
      tono: "rose",
      lineas: [
        { etiqueta: "Cliente", valor: c.nombre },
        { etiqueta: "DNI/RUC", valor: c.dniRuc || "—" },
      ],
      avisos: ["No se puede deshacer."],
      ejecutar: async () => {
        await useClientesStore.getState().remove(c.id);
        return { ok: true, eliminado: c.nombre };
      },
    };
  },

  eliminar_vehiculo: async (a) => {
    const v = resolverVehiculo(a.placa);
    const ots = useOrdenesStore.getState().ordenes.filter((o) => o.placa === v.placa);
    if (ots.length) throw new Error(`${v.placa} tiene órdenes (${ots.map((o) => o.numero).join(", ")}): no se puede eliminar`);
    return {
      titulo: "Eliminar vehículo",
      tono: "rose",
      lineas: [
        { etiqueta: "Placa", valor: v.placa },
        { etiqueta: "Vehículo", valor: [v.marca, v.modelo].filter(Boolean).join(" ") },
        { etiqueta: "Dueño", valor: v.clienteNombre || "—" },
      ],
      avisos: ["No se puede deshacer."],
      ejecutar: async () => {
        await useVehiculosStore.getState().remove(v.placa);
        return { ok: true, eliminado: v.placa };
      },
    };
  },
};

/** Etiquetas cortas para el chat */
export const ETIQUETA_ADMIN: Record<string, string> = {
  listar_usuarios: "Revisando cuentas",
  listar_roles: "Revisando roles",
  historial_cambios: "Revisando historial de cambios",
  buscar_leads: "Buscando leads",
  resumen_comercial: "Revisando comercial",
  listar_contenidos: "Revisando contenidos",
  listar_destajos: "Revisando destajos",
  listar_retrabajos: "Revisando retrabajos",
  finanzas_orden: "Revisando finanzas",
  listar_pagos_orden: "Revisando pagos",
  abrir_pantalla: "Abriendo pantalla",
  crear_usuario: "Crear cuenta",
  cambiar_roles_usuario: "Cambiar roles",
  cambiar_acceso_usuario: "Acceso de cuenta",
  editar_usuario: "Editar cuenta",
  eliminar_usuario: "Eliminar cuenta",
  crear_lead: "Nuevo lead",
  editar_lead: "Editar lead",
  cambiar_estado_lead: "Estado del lead",
  registrar_contacto_lead: "Contacto con lead",
  guardar_inversion_publicidad: "Inversión en publicidad",
  registrar_contenido: "Nuevo contenido",
  editar_contenido: "Editar contenido",
  eliminar_contenido: "Eliminar contenido",
  asignar_responsable: "Asignar responsable",
  registrar_avance: "Avance de etapa",
  terminar_etapa: "Terminar etapa",
  pagar_destajo: "Pago de destajo",
  editar_retrabajo: "Editar retrabajo",
  autorizar_entrega_con_saldo: "Entrega con saldo",
  fijar_cuota_material: "Cuota de materiales",
  crear_servicio: "Nuevo servicio",
  editar_servicio: "Editar servicio",
  eliminar_servicio: "Eliminar servicio",
  agregar_costo_orden: "Costo de orden",
  anular_costo_orden: "Anular costo",
  eliminar_pago: "Eliminar pago",
  eliminar_cliente: "Eliminar cliente",
  eliminar_vehiculo: "Eliminar vehículo",
};
