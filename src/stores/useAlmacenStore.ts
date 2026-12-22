// src/stores/useAlmacenStore.ts
import { create } from "zustand";
import {
  addDoc,
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  Timestamp,
  Unsubscribe,
  updateDoc,
} from "firebase/firestore";
import { db } from "@/firebase/config";
import type { Area, ConsumoMaterial } from "@/lib/flujo";
import { AREA_LABEL } from "@/lib/flujo";
import { actorActual, registrarActividad } from "@/lib/actividad";
import { auditar, cambio, diferencias } from "@/lib/auditoria";

const CAMPOS_MATERIAL = {
  nombre: "Nombre",
  codigo: "Código",
  categoria: "Categoría",
  unidad: "Unidad",
  stock: "Stock",
  stockMinimo: "Stock mínimo",
  costoUnitario: "Costo unitario (S/)",
  activo: "Activo",
};

// ======================
// TYPES
// ======================
export const UNIDADES = [
  "und",
  "lt",
  "ml",
  "gal",
  "kg",
  "g",
  "m",
  "pliego",
  "par",
] as const;
export type Unidad = (typeof UNIDADES)[number] | string;

export type Material = {
  id: string;
  nombre: string;
  codigo?: string | null;
  categoria: string;
  unidad: Unidad;
  stock: number;
  stockMinimo: number;
  costoUnitario: number;
  activo: boolean;
  actualizadoEn?: Date | null;
};

export type TipoMovimiento = "ENTRADA" | "SALIDA" | "AJUSTE";

export type Movimiento = {
  id: string;
  tipo: TipoMovimiento;
  materialId: string;
  materialNombre: string;
  unidad: string;
  /** positivo = entra, negativo = sale */
  cantidad: number;
  stockResultante: number;
  costoUnitario?: number | null;
  proveedor?: string | null;
  documento?: string | null;
  ordenNumero?: string | null;
  area?: Area | null;
  nota?: string | null;
  porNombre?: string | null;
  fecha: Date | null;
};

export type NivelStock = "AGOTADO" | "CRITICO" | "BAJO" | "OK";

export type MaterialInput = {
  nombre: string;
  codigo?: string;
  categoria: string;
  unidad: string;
  stockInicial?: number;
  stockMinimo: number;
  costoUnitario?: number;
};

export type EntradaInput = {
  materialId: string;
  cantidad: number;
  costoUnitario?: number;
  proveedor?: string;
  documento?: string;
  nota?: string;
};

export const CATEGORIAS_SUGERIDAS = [
  "Pintura",
  "Masilla y resanes",
  "Abrasivos",
  "Solventes",
  "Lubricantes",
  "Repuestos",
  "Consumibles",
  "Protección",
];

const COL_MAT = "materiales";
const COL_MOV = "movimientosAlmacen";

// ======================
// HELPERS
// ======================
function toDate(v: unknown): Date | null {
  if (!v) return null;
  if (v instanceof Timestamp) return v.toDate();
  if (v instanceof Date) return v;
  return new Date(v as string);
}

export function nivelStock(m: Pick<Material, "stock" | "stockMinimo">): NivelStock {
  if (m.stock <= 0) return "AGOTADO";
  if (m.stockMinimo > 0 && m.stock <= m.stockMinimo * 0.5) return "CRITICO";
  if (m.stock <= m.stockMinimo) return "BAJO";
  return "OK";
}

/** % de llenado respecto a 2× el mínimo (para barras/medidores) */
export function porcentajeStock(m: Pick<Material, "stock" | "stockMinimo">) {
  const ref = Math.max(m.stockMinimo * 2, 1);
  return Math.max(0, Math.min(100, (m.stock / ref) * 100));
}

export function redondear(n: number) {
  return Math.round(n * 1000) / 1000;
}

export function mapMaterial(id: string, d: Record<string, unknown>): Material {
  return {
    id,
    nombre: (d.nombre as string) || "",
    codigo: (d.codigo as string) || null,
    categoria: (d.categoria as string) || "General",
    unidad: (d.unidad as string) || "und",
    stock: Number(d.stock) || 0,
    stockMinimo: Number(d.stockMinimo) || 0,
    costoUnitario: Number(d.costoUnitario) || 0,
    activo: d.activo !== false,
    actualizadoEn: toDate(d.actualizadoEn),
  };
}

export function mapMovimiento(id: string, d: Record<string, unknown>): Movimiento {
  return {
    id,
    tipo: (d.tipo as TipoMovimiento) || "AJUSTE",
    materialId: (d.materialId as string) || "",
    materialNombre: (d.materialNombre as string) || "",
    unidad: (d.unidad as string) || "",
    cantidad: Number(d.cantidad) || 0,
    stockResultante: Number(d.stockResultante) || 0,
    costoUnitario: d.costoUnitario != null ? Number(d.costoUnitario) : null,
    proveedor: (d.proveedor as string) || null,
    documento: (d.documento as string) || null,
    ordenNumero: (d.ordenNumero as string) || null,
    area: (d.area as Area) || null,
    nota: (d.nota as string) || null,
    porNombre: (d.porNombre as string) || null,
    fecha: d.fecha instanceof Timestamp ? d.fecha.toDate() : new Date(),
  };
}

// ======================
// CONSUMO POR RECETA (lo usa el flujo de órdenes)
// ======================
/**
 * Descuenta del almacén los materiales que consume un área de una orden,
 * según la receta de cada servicio del catálogo × la cantidad del ítem.
 * Devuelve el detalle consumido (vacío si los servicios no tienen receta).
 */
export async function consumirMaterialesArea(params: {
  ordenId: string;
  ordenNumero: string;
  placa?: string | null;
  area: Area;
}): Promise<ConsumoMaterial[]> {
  const { ordenId, ordenNumero, placa, area } = params;

  // 1. Ítems de la orden
  const itemsSnap = await getDocs(collection(db, "ordenes", ordenId, "items"));
  const items = itemsSnap.docs.map((d) => d.data() as Record<string, unknown>);

  // 2. Necesidad total por material
  const necesidad = new Map<string, number>();
  const cacheServicios = new Map<string, Record<string, unknown> | null>();

  for (const it of items) {
    const servicioId = it.servicioCatalogoId as string | null;
    if (!servicioId) continue;
    if (!cacheServicios.has(servicioId)) {
      const s = await getDoc(doc(db, "catalogo", servicioId));
      cacheServicios.set(servicioId, s.exists() ? s.data() : null);
    }
    const serv = cacheServicios.get(servicioId);
    if (!serv || serv.area !== area) continue;
    const receta = (serv.receta as { materialId: string; cantidad: number }[]) || [];
    const cant = Number(it.cantidad) || 1;
    for (const r of receta) {
      if (!r.materialId || !(Number(r.cantidad) > 0)) continue;
      necesidad.set(
        r.materialId,
        (necesidad.get(r.materialId) || 0) + Number(r.cantidad) * cant,
      );
    }
  }

  if (necesidad.size === 0) return [];

  const actor = actorActual();

  // 3. Transacción: leer todo primero, luego escribir
  const consumo = await runTransaction(db, async (tx) => {
    const lecturas = await Promise.all(
      [...necesidad.keys()].map(async (id) => {
        const ref = doc(db, COL_MAT, id);
        const snap = await tx.get(ref);
        return { id, ref, snap };
      }),
    );

    const resultado: ConsumoMaterial[] = [];
    for (const { id, ref, snap } of lecturas) {
      if (!snap.exists()) continue;
      const m = mapMaterial(id, snap.data() as Record<string, unknown>);
      const cantidad = redondear(necesidad.get(id) || 0);
      // Se permite quedar en negativo para no frenar el taller;
      // el panel de almacén lo marcará como AGOTADO.
      const nuevoStock = redondear(m.stock - cantidad);

      tx.update(ref, { stock: nuevoStock, actualizadoEn: serverTimestamp() });
      tx.set(doc(collection(db, COL_MOV)), {
        tipo: "SALIDA",
        materialId: id,
        materialNombre: m.nombre,
        unidad: m.unidad,
        cantidad: -cantidad,
        stockResultante: nuevoStock,
        costoUnitario: m.costoUnitario,
        ordenNumero,
        area,
        nota: `Consumo automático · ${AREA_LABEL[area]}${placa ? ` · ${placa}` : ""}`,
        porNombre: actor.nombre,
        porUid: actor.uid,
        fecha: serverTimestamp(),
      });
      resultado.push({ materialId: id, nombre: m.nombre, unidad: m.unidad, cantidad });
    }
    return resultado;
  });

  if (consumo.length) {
    registrarActividad({
      tipo: "ALMACEN",
      mensaje: `Se descontaron ${consumo.length} material(es) por ${AREA_LABEL[area]}`,
      ordenNumero,
      placa: placa ?? null,
      paso: area,
      color: "#f97316",
    });
  }
  return consumo;
}

// ======================
// STORE
// ======================
type AlmacenState = {
  materiales: Material[];
  movimientos: Movimiento[];
  loading: boolean;
  error: string | null;
  _unsubs: Unsubscribe[];

  subscribe: () => void;
  unsubscribe: () => void;

  crearMaterial: (data: MaterialInput) => Promise<void>;
  actualizarMaterial: (
    id: string,
    data: Partial<Omit<MaterialInput, "stockInicial">> & { activo?: boolean },
  ) => Promise<void>;
  registrarEntrada: (data: EntradaInput) => Promise<void>;
  ajustarStock: (materialId: string, stockReal: number, nota?: string) => Promise<void>;
};

export const useAlmacenStore = create<AlmacenState>((set, get) => ({
  materiales: [],
  movimientos: [],
  loading: true,
  error: null,
  _unsubs: [],

  subscribe: () => {
    if (get()._unsubs.length) return;
    set({ loading: true, error: null });

    const u1 = onSnapshot(
      query(collection(db, COL_MAT), orderBy("nombre", "asc")),
      (snap) =>
        set({
          materiales: snap.docs.map((d) =>
            mapMaterial(d.id, d.data() as Record<string, unknown>),
          ),
          loading: false,
        }),
      (err) => {
        console.error("materiales onSnapshot:", err);
        set({ loading: false, error: err.message });
      },
    );
    const u2 = onSnapshot(
      query(collection(db, COL_MOV), orderBy("fecha", "desc"), limit(200)),
      (snap) =>
        set({
          movimientos: snap.docs.map((d) =>
            mapMovimiento(d.id, d.data() as Record<string, unknown>),
          ),
        }),
      (err) => console.error("movimientos onSnapshot:", err),
    );
    set({ _unsubs: [u1, u2] });
  },

  unsubscribe: () => {
    get()._unsubs.forEach((u) => u());
    set({ _unsubs: [] });
  },

  crearMaterial: async (data) => {
    if (!data.nombre?.trim()) throw new Error("El nombre es obligatorio");
    if (!data.unidad?.trim()) throw new Error("La unidad es obligatoria");
    if (data.stockMinimo < 0) throw new Error("El stock mínimo no puede ser negativo");

    const existe = get().materiales.some(
      (m) => m.nombre.toLowerCase() === data.nombre.trim().toLowerCase(),
    );
    if (existe) throw new Error("Ya existe un material con ese nombre");

    const stockInicial = Math.max(0, Number(data.stockInicial) || 0);
    const actor = actorActual();

    const nuevo = {
      nombre: data.nombre.trim(),
      codigo: data.codigo?.trim() || null,
      categoria: data.categoria?.trim() || "General",
      unidad: data.unidad.trim(),
      stock: stockInicial,
      stockMinimo: Number(data.stockMinimo) || 0,
      costoUnitario: Number(data.costoUnitario) || 0,
      activo: true,
    };
    const ref = await addDoc(collection(db, COL_MAT), {
      ...nuevo,
      creadoEn: serverTimestamp(),
      actualizadoEn: serverTimestamp(),
    });
    auditar({
      entidad: "MATERIAL",
      accion: "CREAR",
      entidadId: ref.id,
      titulo: `Material creado: ${nuevo.nombre}`,
      cambios: diferencias({}, nuevo, CAMPOS_MATERIAL),
    });

    if (stockInicial > 0) {
      await addDoc(collection(db, COL_MOV), {
        tipo: "ENTRADA",
        materialId: ref.id,
        materialNombre: data.nombre.trim(),
        unidad: data.unidad.trim(),
        cantidad: stockInicial,
        stockResultante: stockInicial,
        costoUnitario: Number(data.costoUnitario) || 0,
        nota: "Stock inicial",
        porNombre: actor.nombre,
        porUid: actor.uid,
        fecha: serverTimestamp(),
      });
    }
  },

  actualizarMaterial: async (id, data) => {
    const payload: Record<string, unknown> = { actualizadoEn: serverTimestamp() };
    if (data.nombre !== undefined) {
      if (!data.nombre.trim()) throw new Error("El nombre no puede estar vacío");
      payload.nombre = data.nombre.trim();
    }
    if (data.codigo !== undefined) payload.codigo = data.codigo.trim() || null;
    if (data.categoria !== undefined) payload.categoria = data.categoria.trim() || "General";
    if (data.unidad !== undefined) payload.unidad = data.unidad.trim();
    if (data.stockMinimo !== undefined) payload.stockMinimo = Math.max(0, Number(data.stockMinimo) || 0);
    if (data.costoUnitario !== undefined) payload.costoUnitario = Math.max(0, Number(data.costoUnitario) || 0);
    if (data.activo !== undefined) payload.activo = data.activo;
    const previo = get().materiales.find((m) => m.id === id);
    await updateDoc(doc(db, COL_MAT, id), payload);
    auditar({
      entidad: "MATERIAL",
      accion: "EDITAR",
      entidadId: id,
      titulo: `Material editado: ${(payload.nombre as string) ?? previo?.nombre ?? id}`,
      cambios: diferencias(previo as unknown as Record<string, unknown>, payload, CAMPOS_MATERIAL),
    });
  },

  registrarEntrada: async (data) => {
    const cantidad = Number(data.cantidad);
    if (!(cantidad > 0)) throw new Error("La cantidad debe ser mayor a 0");
    const actor = actorActual();
    const ref = doc(db, COL_MAT, data.materialId);

    const m = await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists()) throw new Error("Material no encontrado");
      const mat = mapMaterial(snap.id, snap.data() as Record<string, unknown>);
      const nuevoStock = redondear(mat.stock + cantidad);
      const costo =
        data.costoUnitario != null && data.costoUnitario >= 0
          ? Number(data.costoUnitario)
          : mat.costoUnitario;

      tx.update(ref, {
        stock: nuevoStock,
        costoUnitario: costo,
        actualizadoEn: serverTimestamp(),
      });
      tx.set(doc(collection(db, COL_MOV)), {
        tipo: "ENTRADA",
        materialId: mat.id,
        materialNombre: mat.nombre,
        unidad: mat.unidad,
        cantidad,
        stockResultante: nuevoStock,
        costoUnitario: costo,
        proveedor: data.proveedor?.trim() || null,
        documento: data.documento?.trim() || null,
        nota: data.nota?.trim() || null,
        porNombre: actor.nombre,
        porUid: actor.uid,
        fecha: serverTimestamp(),
      });
      return { ...mat, nuevoStock, costo };
    });

    auditar({
      entidad: "MATERIAL",
      accion: "CREAR",
      entidadId: m.id,
      titulo: `Ingreso de ${cantidad} ${m.unidad} de ${m.nombre}`,
      cambios: [
        cambio("Stock", m.stock, m.nuevoStock),
        ...(m.costo !== m.costoUnitario ? [cambio("Costo unitario (S/)", m.costoUnitario, m.costo)] : []),
        ...(data.proveedor?.trim() ? [cambio("Proveedor", null, data.proveedor.trim())] : []),
        ...(data.documento?.trim() ? [cambio("Documento", null, data.documento.trim())] : []),
      ],
    });
    registrarActividad({
      tipo: "ALMACEN",
      mensaje: `Ingreso de ${cantidad} ${m.unidad} de ${m.nombre}`,
      color: "#10b981",
    });
  },

  ajustarStock: async (materialId, stockReal, nota) => {
    if (!(stockReal >= 0)) throw new Error("El stock real no puede ser negativo");
    const actor = actorActual();
    const ref = doc(db, COL_MAT, materialId);

    const ajuste = await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists()) throw new Error("Material no encontrado");
      const mat = mapMaterial(snap.id, snap.data() as Record<string, unknown>);
      const diferencia = redondear(stockReal - mat.stock);
      if (diferencia === 0) return null;
      tx.update(ref, { stock: redondear(stockReal), actualizadoEn: serverTimestamp() });
      tx.set(doc(collection(db, COL_MOV)), {
        tipo: "AJUSTE",
        materialId: mat.id,
        materialNombre: mat.nombre,
        unidad: mat.unidad,
        cantidad: diferencia,
        stockResultante: redondear(stockReal),
        nota: nota?.trim() || "Ajuste por inventario físico",
        porNombre: actor.nombre,
        porUid: actor.uid,
        fecha: serverTimestamp(),
      });
      return { mat, diferencia };
    });
    if (ajuste) {
      auditar({
        entidad: "MATERIAL",
        accion: "AJUSTE",
        entidadId: materialId,
        titulo: `Ajuste de stock de ${ajuste.mat.nombre} (${ajuste.diferencia > 0 ? "+" : ""}${ajuste.diferencia} ${ajuste.mat.unidad})`,
        cambios: [
          cambio("Stock", ajuste.mat.stock, redondear(stockReal)),
          cambio("Motivo", null, nota?.trim() || "Ajuste por inventario físico"),
        ],
      });
    }
  },
}));

// ======================
// SALIDAS MANUALES (asignar a vehículo / entregar a técnico)
// ======================
export const COL_ENTREGAS = "entregasMaterial";

export type LineaSalida = { materialId: string; cantidad: number };

export type SalidaManualInput = {
  items: LineaSalida[];
  /** si se indica, queda registro en entregasMaterial (quién → a quién) */
  tecnico?: { uid: string; nombre: string } | null;
  ordenNumero?: string | null;
  placa?: string | null;
  nota?: string | null;
};

/**
 * Descuenta varios materiales en una sola transacción y deja el rastro:
 * un movimiento SALIDA por material y, si hay técnico, una entrega.
 * Permite stock negativo (igual que el consumo por receta) pero avisa al llamador.
 */
export async function salidaManual(input: SalidaManualInput) {
  const items = input.items
    .map((i) => ({ materialId: i.materialId, cantidad: redondear(Number(i.cantidad)) }))
    .filter((i) => i.materialId && i.cantidad > 0);
  if (!items.length) return [];

  // agrupa por material (por si se repite en la lista)
  const porMaterial = new Map<string, number>();
  for (const i of items) porMaterial.set(i.materialId, redondear((porMaterial.get(i.materialId) || 0) + i.cantidad));

  const actor = actorActual();
  const destino = input.tecnico
    ? `Entregado a ${input.tecnico.nombre}`
    : input.placa
      ? `Asignado al vehículo ${input.placa}`
      : "Salida manual";
  const nota = [destino, input.nota?.trim()].filter(Boolean).join(" · ");

  const detalle = await runTransaction(db, async (tx) => {
    const refs = [...porMaterial.keys()].map((id) => doc(db, COL_MAT, id));
    const snaps = await Promise.all(refs.map((r) => tx.get(r)));
    const out: Array<{ material: Material; cantidad: number; stockResultante: number }> = [];

    snaps.forEach((snap) => {
      if (!snap.exists()) throw new Error("Uno de los materiales ya no existe");
      const mat = mapMaterial(snap.id, snap.data() as Record<string, unknown>);
      const cantidad = porMaterial.get(mat.id)!;
      out.push({ material: mat, cantidad, stockResultante: redondear(mat.stock - cantidad) });
    });

    for (const o of out) {
      tx.update(doc(db, COL_MAT, o.material.id), {
        stock: o.stockResultante,
        actualizadoEn: serverTimestamp(),
      });
      tx.set(doc(collection(db, COL_MOV)), {
        tipo: "SALIDA",
        materialId: o.material.id,
        materialNombre: o.material.nombre,
        unidad: o.material.unidad,
        cantidad: -o.cantidad,
        stockResultante: o.stockResultante,
        costoUnitario: o.material.costoUnitario,
        ordenNumero: input.ordenNumero ?? null,
        placa: input.placa ?? null,
        tecnicoUid: input.tecnico?.uid ?? null,
        tecnicoNombre: input.tecnico?.nombre ?? null,
        nota,
        porNombre: actor.nombre,
        porUid: actor.uid,
        fecha: serverTimestamp(),
      });
      if (input.tecnico) {
        tx.set(doc(collection(db, COL_ENTREGAS)), {
          materialId: o.material.id,
          materialNombre: o.material.nombre,
          unidad: o.material.unidad,
          cantidad: o.cantidad,
          costoUnitario: o.material.costoUnitario,
          tecnicoUid: input.tecnico.uid,
          tecnicoNombre: input.tecnico.nombre,
          porUid: actor.uid,
          porNombre: actor.nombre,
          ordenNumero: input.ordenNumero ?? null,
          placa: input.placa ?? null,
          nota: input.nota?.trim() || null,
          fecha: serverTimestamp(),
        });
      }
    }
    return out;
  });

  const resumen = detalle.map((d) => `${d.cantidad} ${d.material.unidad} ${d.material.nombre}`).join(", ");
  auditar({
    entidad: input.tecnico ? "ENTREGA_MATERIAL" : "MATERIAL",
    accion: "ENTREGAR",
    entidadId: input.tecnico?.uid ?? input.placa ?? null,
    ordenNumero: input.ordenNumero ?? null,
    placa: input.placa ?? null,
    titulo: input.tecnico
      ? `Material entregado a ${input.tecnico.nombre}`
      : `Material asignado${input.placa ? ` al vehículo ${input.placa}` : ""}`,
    cambios: [
      ...detalle.map((d) =>
        cambio(`${d.material.nombre} (${d.material.unidad})`, `stock ${d.material.stock}`, `−${d.cantidad} → stock ${d.stockResultante}`),
      ),
      ...(input.nota?.trim() ? [cambio("Nota", null, input.nota.trim())] : []),
    ],
  });
  registrarActividad({
    tipo: "ALMACEN",
    mensaje: input.tecnico
      ? `${actor.nombre} entregó a ${input.tecnico.nombre}: ${resumen}`
      : `Material asignado${input.placa ? ` a ${input.placa}` : ""}: ${resumen}`,
    ordenNumero: input.ordenNumero ?? null,
    placa: input.placa ?? null,
    color: "#60a5fa",
  });

  return detalle;
}
