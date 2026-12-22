// src/stores/useFinanzasStore.ts
// Costos por orden en tiempo real: salidas de almacén, destajos, retrabajos y
// costos adicionales cargados a mano. Lo usa Finanzas y la pestaña de la orden.
import { create } from "zustand";
import {
  addDoc,
  collection,
  doc,
  getDoc,
  onSnapshot,
  setDoc,
  query,
  serverTimestamp,
  Timestamp,
  updateDoc,
  where,
  type Unsubscribe,
} from "firebase/firestore";
import { db } from "@/firebase/config";
import { AREA_LABEL, type Area } from "@/lib/flujo";
import { actorActual, registrarActividad } from "@/lib/actividad";
import { auditar, cambio } from "@/lib/auditoria";
import {
  TIPO_COSTO_LABEL,
  idCostoPlanilla,
  type CostoMaterial,
  type CostoOrden,
  type DestajoCosto,
  type RetrabajoCosto,
  type TipoCostoOrden,
} from "@/lib/finanzas";
import type { OrdenTrabajo } from "@/stores/useOrdenesStore";

export const COL_COSTOS_ORDEN = "costosOrden";

const toDate = (v: unknown) =>
  v instanceof Timestamp ? v.toDate() : v instanceof Date ? v : typeof v === "number" ? new Date(v) : new Date();
const num = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);

/** Categoría de caja del gasto cuando el costo se pagó */
const CATEGORIA_CAJA: Record<TipoCostoOrden, string> = {
  MANO_OBRA: "Planilla",
  REPUESTO: "Repuestos externos",
  TERCERO: "Otros",
  OTRO: "Otros",
};

export type AgregarCostoInput = {
  tipo: TipoCostoOrden;
  concepto: string;
  monto: number;
  /** si ya salió plata de caja: además se registra el gasto */
  pagado: boolean;
  metodo?: string;
};

type State = {
  materiales: CostoMaterial[];
  destajos: DestajoCosto[];
  retrabajos: RetrabajoCosto[];
  costos: CostoOrden[];
  cargando: boolean;
  error: string | null;
  _unsubs: Unsubscribe[];
  subscribe: () => void;
  unsubscribe: () => void;
  agregarCosto: (orden: OrdenTrabajo, input: AgregarCostoInput) => Promise<void>;
  anularCosto: (id: string, motivo: string) => Promise<void>;
};

export const useFinanzasStore = create<State>((set, get) => ({
  materiales: [],
  destajos: [],
  retrabajos: [],
  costos: [],
  cargando: true,
  error: null,
  _unsubs: [],

  subscribe: () => {
    if (get()._unsubs.length) return;
    const pendientes = new Set(["materiales", "destajos", "retrabajos", "costos"]);
    const listo = (k: string) => {
      pendientes.delete(k);
      if (!pendientes.size) set({ cargando: false });
    };
    const fallo = (k: string) => (err: { message: string }) => {
      console.warn(`finanzas/${k}:`, err);
      set({ error: err.message });
      listo(k);
    };

    const unsubs: Unsubscribe[] = [
      onSnapshot(
        query(collection(db, "movimientosAlmacen"), where("tipo", "==", "SALIDA")),
        (snap) => {
          const out: CostoMaterial[] = [];
          snap.docs.forEach((d) => {
            const x = d.data();
            if (!x.ordenNumero) return;
            const cantidad = Math.abs(num(x.cantidad));
            const cu = num(x.costoUnitario);
            out.push({
              id: d.id,
              ordenNumero: String(x.ordenNumero),
              materialNombre: String(x.materialNombre || "Material"),
              unidad: String(x.unidad || ""),
              cantidad,
              costoUnitario: cu,
              costo: Math.round(cantidad * cu * 100) / 100,
              automatico: !!x.area,
              area: (x.area as Area) ?? null,
              fecha: toDate(x.fecha),
            });
          });
          set({ materiales: out });
          listo("materiales");
        },
        fallo("materiales"),
      ),
      onSnapshot(
        collection(db, "destajos"),
        (snap) => {
          set({
            destajos: snap.docs.map((d) => {
              const x = d.data();
              return {
                ordenNumero: String(x.ordenNumero || ""),
                etapa: x.etapa as Area,
                trabajadorNombre: String(x.trabajadorNombre || ""),
                valorizacion: num(x.valorizacion),
                pagadoTotal: num(x.pagadoTotal),
                estado: String(x.estado || "EN_CURSO"),
              };
            }),
          });
          listo("destajos");
        },
        fallo("destajos"),
      ),
      onSnapshot(
        collection(db, "retrabajos"),
        (snap) => {
          set({
            retrabajos: snap.docs.map((d) => {
              const x = d.data();
              return {
                ordenNumero: String(x.ordenNumero || ""),
                etapa: x.etapa as Area,
                costoEstimado: num(x.costoEstimado),
                estado: String(x.estado || "ABIERTO"),
              };
            }),
          });
          listo("retrabajos");
        },
        fallo("retrabajos"),
      ),
      onSnapshot(
        collection(db, COL_COSTOS_ORDEN),
        (snap) => {
          set({
            costos: snap.docs
              .map((d) => {
                const x = d.data();
                return {
                  id: d.id,
                  ordenId: String(x.ordenId || ""),
                  ordenNumero: String(x.ordenNumero || ""),
                  placa: (x.placa as string) ?? null,
                  tipo: (x.tipo as TipoCostoOrden) || "OTRO",
                  concepto: String(x.concepto || ""),
                  monto: num(x.monto),
                  pagado: !!x.pagado,
                  porNombre: (x.porNombre as string) ?? null,
                  fecha: toDate(x.fecha),
                  anulado: !!x.anulado,
                  motivoAnulacion: (x.motivoAnulacion as string) ?? null,
                  origen: x.origen === "PLANILLA" ? ("PLANILLA" as const) : null,
                  etapa: (x.etapa as Area) ?? null,
                  trabajadorNombre: (x.trabajadorNombre as string) ?? null,
                  horas: x.horas != null ? num(x.horas) : null,
                  tarifaHora: x.tarifaHora != null ? num(x.tarifaHora) : null,
                };
              })
              .sort((a, b) => b.fecha.getTime() - a.fecha.getTime()),
          });
          listo("costos");
        },
        fallo("costos"),
      ),
    ];
    set({ _unsubs: unsubs, cargando: true, error: null });
  },

  unsubscribe: () => {
    get()._unsubs.forEach((u) => u());
    set({ _unsubs: [], materiales: [], destajos: [], retrabajos: [], costos: [], cargando: true });
  },

  agregarCosto: async (orden, input) => {
    const concepto = input.concepto?.trim();
    const monto = Math.round(Number(input.monto) * 100) / 100;
    if (!concepto) throw new Error("Escribe el concepto del costo");
    if (!(monto > 0)) throw new Error("El monto debe ser mayor a 0");
    const actor = actorActual();
    const ref = await addDoc(collection(db, COL_COSTOS_ORDEN), {
      ordenId: orden.id,
      ordenNumero: orden.numero,
      placa: orden.placa,
      tipo: input.tipo,
      concepto,
      monto,
      pagado: !!input.pagado,
      anulado: false,
      porUid: actor.uid,
      porNombre: actor.nombre,
      fecha: serverTimestamp(),
    });
    if (input.pagado) {
      await addDoc(collection(db, "egresos"), {
        concepto: `${concepto} · ${orden.numero} · ${orden.placa}`,
        categoria: CATEGORIA_CAJA[input.tipo],
        monto,
        metodo: input.metodo || "EFECTIVO",
        nota: `Costo cargado a la orden ${orden.numero}`,
        ordenNumero: orden.numero,
        costoOrdenId: ref.id,
        porUid: actor.uid,
        porNombre: actor.nombre,
        fecha: serverTimestamp(),
        creadoEn: serverTimestamp(),
      });
    }
    auditar({
      entidad: "COSTO_ORDEN",
      accion: "CREAR",
      entidadId: ref.id,
      ordenNumero: orden.numero,
      placa: orden.placa,
      titulo: `Costo cargado a la orden: ${concepto}`,
      cambios: [
        cambio("Tipo", null, TIPO_COSTO_LABEL[input.tipo]),
        cambio("Monto (S/)", null, monto),
        cambio("Pagado de caja", null, !!input.pagado),
      ],
    });
    registrarActividad({
      tipo: "PAGO",
      mensaje: `Costo de S/ ${monto.toFixed(2)} cargado a la orden: ${concepto}`,
      ordenNumero: orden.numero,
      placa: orden.placa,
      color: "#fb7185",
    });
  },

  anularCosto: async (id, motivo) => {
    const m = motivo?.trim();
    if (!m) throw new Error("Escribe por qué se anula el costo");
    const c = get().costos.find((x) => x.id === id);
    if (!c) throw new Error("Costo no encontrado");
    if (c.anulado) throw new Error("El costo ya está anulado");
    const actor = actorActual();
    await updateDoc(doc(db, COL_COSTOS_ORDEN, id), {
      anulado: true,
      motivoAnulacion: m,
      anuladoPorUid: actor.uid,
      anuladoPorNombre: actor.nombre,
      anuladoEn: serverTimestamp(),
    });
    auditar({
      entidad: "COSTO_ORDEN",
      accion: "ANULAR",
      entidadId: id,
      ordenNumero: c.ordenNumero,
      placa: c.placa,
      titulo: `Costo anulado: ${c.concepto}`,
      cambios: [cambio("Monto (S/)", c.monto, null), cambio("Motivo", null, m)],
    });
  },
}));

// ----------------------------------------------------------------
// Mano de obra de planilla por etapa (sueldos definidos a mano)
// ----------------------------------------------------------------
export type CostoPlanillaInput = {
  /** total de la etapa; si viene horas × tarifa y no monto, se calcula */
  monto?: number | null;
  horas?: number | null;
  tarifaHora?: number | null;
  trabajadorNombre: string;
};

type OrdenRef = Pick<OrdenTrabajo, "id" | "numero" | "placa">;

/** Lee el costo de planilla de una etapa (null si no hay) */
export async function leerCostoPlanilla(ordenId: string, area: Area) {
  const snap = await getDoc(doc(db, COL_COSTOS_ORDEN, idCostoPlanilla(ordenId, area)));
  if (!snap.exists()) return null;
  const x = snap.data();
  return {
    monto: num(x.monto),
    horas: x.horas != null ? num(x.horas) : null,
    tarifaHora: x.tarifaHora != null ? num(x.tarifaHora) : null,
    anulado: !!x.anulado,
    trabajadorNombre: (x.trabajadorNombre as string) ?? null,
  };
}

const r2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Guarda (o corrige) el costo de mano de obra de planilla de una etapa.
 * Monto 0 o vacío = sin costo (queda anulado). Deja rastro en la auditoría.
 */
export async function guardarCostoPlanilla(orden: OrdenRef, area: Area, input: CostoPlanillaInput) {
  const horas = input.horas != null && Number(input.horas) > 0 ? r2(Number(input.horas)) : null;
  const tarifaHora = input.tarifaHora != null && Number(input.tarifaHora) > 0 ? r2(Number(input.tarifaHora)) : null;
  let monto = input.monto != null && Number.isFinite(Number(input.monto)) ? r2(Number(input.monto)) : 0;
  if (!(monto > 0) && horas && tarifaHora) monto = r2(horas * tarifaHora);
  if (monto < 0) throw new Error("El costo de mano de obra no puede ser negativo");
  const previo = await leerCostoPlanilla(orden.id, area);
  if (!previo && !(monto > 0)) return;
  const etapa = AREA_LABEL[area] ?? area;
  const actor = actorActual();
  await setDoc(doc(db, COL_COSTOS_ORDEN, idCostoPlanilla(orden.id, area)), {
    ordenId: orden.id,
    ordenNumero: orden.numero,
    placa: orden.placa,
    tipo: "MANO_OBRA",
    origen: "PLANILLA",
    etapa: area,
    trabajadorNombre: input.trabajadorNombre,
    concepto: `${etapa} · ${input.trabajadorNombre}${horas ? ` · ${horas} h` : ""}`,
    horas,
    tarifaHora,
    monto,
    pagado: false,
    anulado: !(monto > 0),
    motivoAnulacion: monto > 0 ? null : "Sin costo de planilla",
    porUid: actor.uid,
    porNombre: actor.nombre,
    fecha: serverTimestamp(),
  });
  const antes = previo && !previo.anulado ? previo.monto : null;
  const despues = monto > 0 ? monto : null;
  if (antes === despues && previo?.trabajadorNombre === input.trabajadorNombre) return;
  auditar({
    entidad: "COSTO_ORDEN",
    accion: previo ? (despues == null ? "ANULAR" : "EDITAR") : "CREAR",
    entidadId: idCostoPlanilla(orden.id, area),
    ordenNumero: orden.numero,
    placa: orden.placa,
    titulo: `Mano de obra de planilla · ${etapa}`,
    cambios: [
      cambio("Trabajador", previo?.trabajadorNombre ?? null, input.trabajadorNombre),
      cambio("Costo (S/)", antes, despues),
      ...(horas || previo?.horas ? [cambio("Horas", previo?.horas ?? null, horas)] : []),
      ...(tarifaHora || previo?.tarifaHora ? [cambio("S/ por hora", previo?.tarifaHora ?? null, tarifaHora)] : []),
    ].filter((c) => c.antes !== c.despues),
  });
}
