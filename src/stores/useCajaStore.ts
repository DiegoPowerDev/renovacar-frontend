// src/stores/useCajaStore.ts
// Libro de caja: ingresos (pagos de órdenes) y egresos (compras de almacén + gastos manuales).
// Se arma en el cliente con lo que ya existe; no duplica datos.
import { create } from "zustand";
import {
  addDoc,
  collection,
  collectionGroup,
  onSnapshot,
  query,
  serverTimestamp,
  Timestamp,
  where,
  type Unsubscribe,
} from "firebase/firestore";
import { db } from "@/firebase/config";
import { actorActual, registrarActividad } from "@/lib/actividad";
import { auditar, cambio } from "@/lib/auditoria";

export type TipoCaja = "INGRESO" | "EGRESO";
export type FuenteCaja = "PAGO" | "COMPRA" | "GASTO";

export type MovimientoCaja = {
  id: string;
  tipo: TipoCaja;
  fuente: FuenteCaja;
  monto: number;
  concepto: string;
  detalle: string | null;
  metodo: string | null;
  ordenId: string | null;
  porNombre: string | null;
  fecha: Date;
};

export const CATEGORIAS_GASTO = [
  "Planilla",
  "Alquiler",
  "Servicios (luz, agua, internet)",
  "Repuestos externos",
  "Herramientas",
  "Transporte",
  "Impuestos",
  "Otros",
];

const COL_EGRESOS = "egresos";

function toDate(v: unknown): Date {
  if (v instanceof Timestamp) return v.toDate();
  if (v instanceof Date) return v;
  if (typeof v === "string") return new Date(v);
  return new Date();
}

type CajaState = {
  pagos: MovimientoCaja[];
  compras: MovimientoCaja[];
  gastos: MovimientoCaja[];
  loading: boolean;
  error: string | null;
  _unsubs: Unsubscribe[];
  subscribe: () => void;
  unsubscribe: () => void;
  registrarGasto: (input: {
    concepto: string;
    categoria: string;
    monto: number;
    metodo: string;
    fecha?: string;
    nota?: string;
  }) => Promise<void>;
};

export const useCajaStore = create<CajaState>((set, get) => ({
  pagos: [],
  compras: [],
  gastos: [],
  loading: true,
  error: null,
  _unsubs: [],

  subscribe: () => {
    if (get()._unsubs.length) return;
    set({ loading: true, error: null });
    const onErr = (err: Error) => {
      console.error("caja onSnapshot:", err);
      set({ loading: false, error: err.message });
    };

    // Todos los pagos de todas las órdenes (collection group, sin orderBy → sin índice)
    const u1 = onSnapshot(
      collectionGroup(db, "pagos"),
      (snap) =>
        set({
          pagos: snap.docs.map((d) => {
            const x = d.data() as Record<string, unknown>;
            const ordenId = d.ref.parent.parent?.id ?? null;
            return {
              id: `p-${d.id}`,
              tipo: "INGRESO" as const,
              fuente: "PAGO" as const,
              monto: Number(x.monto) || 0,
              concepto: `Pago orden ${ordenId ?? ""}`.trim(),
              detalle: (x.observaciones as string) || null,
              metodo: (x.metodo as string) || null,
              ordenId,
              porNombre: (x.registradoPor as string) || null,
              fecha: toDate(x.fecha ?? x.creadoEn),
            };
          }),
          loading: false,
        }),
      onErr,
    );

    // Compras de mercadería = ingresos al almacén con costo
    const u2 = onSnapshot(
      query(collection(db, "movimientosAlmacen"), where("tipo", "==", "ENTRADA")),
      (snap) =>
        set({
          compras: snap.docs
            // el stock inicial al crear un material no es una compra del periodo
            .filter((d) => d.data().nota !== "Stock inicial")
            .map((d) => {
              const x = d.data() as Record<string, unknown>;
              const cantidad = Number(x.cantidad) || 0;
              const costo = Number(x.costoUnitario) || 0;
              return {
                id: `c-${d.id}`,
                tipo: "EGRESO" as const,
                fuente: "COMPRA" as const,
                monto: Math.round(cantidad * costo * 100) / 100,
                concepto: `Compra: ${cantidad} ${(x.unidad as string) || ""} ${(x.materialNombre as string) || ""}`.replace(/\s+/g, " "),
                detalle: [x.proveedor, x.documento].filter(Boolean).join(" · ") || null,
                metodo: null,
                ordenId: null,
                porNombre: (x.porNombre as string) || null,
                fecha: toDate(x.fecha),
              };
            })
            .filter((m) => m.monto > 0),
        }),
      onErr,
    );

    const u3 = onSnapshot(
      collection(db, COL_EGRESOS),
      (snap) =>
        set({
          gastos: snap.docs.map((d) => {
            const x = d.data() as Record<string, unknown>;
            return {
              id: `g-${d.id}`,
              tipo: "EGRESO" as const,
              fuente: "GASTO" as const,
              monto: Number(x.monto) || 0,
              concepto: (x.concepto as string) || "Gasto",
              detalle: [x.categoria, x.nota].filter(Boolean).join(" · ") || null,
              metodo: (x.metodo as string) || null,
              ordenId: null,
              porNombre: (x.porNombre as string) || null,
              fecha: toDate(x.fecha),
            };
          }),
        }),
      onErr,
    );

    set({ _unsubs: [u1, u2, u3] });
  },

  unsubscribe: () => {
    get()._unsubs.forEach((u) => u());
    set({ _unsubs: [] });
  },

  registrarGasto: async (input) => {
    const monto = Number(input.monto);
    if (!input.concepto?.trim()) throw new Error("Indica el concepto del gasto");
    if (!(monto > 0)) throw new Error("El monto debe ser mayor a 0");
    const actor = actorActual();
    await addDoc(collection(db, COL_EGRESOS), {
      concepto: input.concepto.trim(),
      categoria: input.categoria || "Otros",
      monto,
      metodo: input.metodo || "EFECTIVO",
      nota: input.nota?.trim() || null,
      porUid: actor.uid,
      porNombre: actor.nombre,
      fecha: input.fecha ? Timestamp.fromDate(new Date(`${input.fecha}T12:00:00`)) : serverTimestamp(),
      creadoEn: serverTimestamp(),
    });
    auditar({
      entidad: "CAJA",
      accion: "CREAR",
      titulo: `Gasto registrado: ${input.concepto.trim()}`,
      cambios: [
        cambio("Monto (S/)", null, monto),
        cambio("Categoría", null, input.categoria || "Otros"),
        cambio("Método", null, input.metodo || "EFECTIVO"),
        ...(input.fecha ? [cambio("Fecha", null, input.fecha)] : []),
        ...(input.nota?.trim() ? [cambio("Nota", null, input.nota.trim())] : []),
      ],
    });
    registrarActividad({
      tipo: "PAGO",
      mensaje: `Egreso registrado: ${input.concepto.trim()} (S/ ${monto.toFixed(2)})`,
      color: "#f43f5e",
    });
  },
}));
