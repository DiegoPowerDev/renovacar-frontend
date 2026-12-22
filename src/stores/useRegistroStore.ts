// src/stores/useRegistroStore.ts
// Registro de ingreso de un vehículo: vehículo/cliente + etapas + piezas + materiales,
// todo en un solo paso. También guarda qué orden mostrar en el visualizador.
import { create } from "zustand";
import { doc, serverTimestamp, updateDoc } from "firebase/firestore";
import { db } from "@/firebase/config";
import type { Area } from "@/lib/flujo";
import type { MaterialAsignado, PiezaTrabajo } from "@/lib/piezas";
import { useVehiculosStore } from "@/stores/useVehiculosStore";
import { useOrdenesStore, type OrdenTrabajo } from "@/stores/useOrdenesStore";
import { useAlmacenStore, salidaManual } from "@/stores/useAlmacenStore";
import { useAuthStore } from "@/stores/useAuthStore";
import { useDashboardStore } from "@/stores/dashboardStore";

export type LineaMaterialRegistro = {
  materialId: string;
  cantidad: number;
  tecnico?: { uid: string; nombre: string } | null;
};

export type RegistroInput = {
  placa: string;
  /** null = el vehículo ya existe */
  vehiculoNuevo: {
    marca: string;
    modelo: string;
    anio?: number;
    color?: string;
    clienteId?: string;
    cliente?: { nombre: string; dniRuc?: string; telefono?: string };
  } | null;
  areas: Area[];
  piezas: PiezaTrabajo[];
  materiales: LineaMaterialRegistro[];
  kilometraje?: number;
  nivelCombustible?: string;
  fechaPrometida?: string;
  observaciones?: string;
  /** lead comercial que origina el ingreso */
  leadId?: string | null;
};

/** Datos de un lead para precargar el asistente */
export type LeadOrigen = {
  id: string;
  numero: string;
  nombre: string;
  telefono: string | null;
  marca: string | null;
  modelo: string | null;
  servicio: string | null;
  responsableUid: string | null;
  responsableNombre: string | null;
};

type RegistroState = {
  abierto: boolean;
  placaInicial: string;
  leadOrigen: LeadOrigen | null;
  /** orden seleccionada en el visualizador (número o id); la comparten todas las pantallas */
  ordenFoco: string | null;
  abrir: (placa?: string, lead?: LeadOrigen | null) => void;
  cerrar: () => void;
  enfocar: (numero: string | null) => void;
  /** Abre el visualizador con la orden elegida (por número, o la más reciente de la placa). false si no se puede */
  irAVisualizador: (ref: { numero?: string | null; placa?: string | null }) => boolean;
  registrar: (input: RegistroInput) => Promise<{ orden: OrdenTrabajo; avisos: string[] }>;
};

export const useRegistroStore = create<RegistroState>((set, get) => ({
  abierto: false,
  placaInicial: "",
  leadOrigen: null,
  ordenFoco: null,
  abrir: (placa = "", lead = null) => set({ abierto: true, placaInicial: placa, leadOrigen: lead }),
  cerrar: () => set({ abierto: false, placaInicial: "", leadOrigen: null }),
  enfocar: (numero) => set({ ordenFoco: numero }),
  irAVisualizador: ({ numero, placa }) => {
    if (!useAuthStore.getState().can("stats.view")) return false;
    let destino = numero?.trim() || null;
    if (!destino && placa) {
      const p = placa.toUpperCase().trim();
      const deLaPlaca = useOrdenesStore
        .getState()
        .ordenes.filter((o) => o.placa === p && o.estado !== "CANCELADA")
        .sort((a, b) => (b.fechaIngreso?.getTime() ?? 0) - (a.fechaIngreso?.getTime() ?? 0));
      // primero la que sigue en el taller; si no, la última
      destino = (deLaPlaca.find((o) => o.estado !== "ENTREGADO") ?? deLaPlaca[0])?.numero ?? null;
    }
    if (!destino) return false;
    set({ ordenFoco: destino });
    useDashboardStore.getState().setSection("Visualizador");
    return true;
  },

  registrar: async (input) => {
    const placa = input.placa.toUpperCase().trim();
    if (!placa) throw new Error("Ingresa la placa");
    if (!input.areas.length) throw new Error("Elige al menos una etapa del taller");

    // 1) Vehículo (y cliente) si no existe
    if (input.vehiculoNuevo) {
      const v = input.vehiculoNuevo;
      await useVehiculosStore.getState().create({
        placa,
        marca: v.marca,
        modelo: v.modelo,
        anio: v.anio,
        color: v.color,
        clienteId: v.clienteId,
        cliente: v.clienteId ? undefined : v.cliente,
      });
    }

    // 2) Orden con etapas y piezas
    const orden = await useOrdenesStore.getState().crearDesdePlaca({
      placa,
      areas: input.areas,
      piezas: input.piezas,
      kilometraje: input.kilometraje,
      nivelCombustible: input.nivelCombustible,
      fechaPrometida: input.fechaPrometida,
      observaciones: input.observaciones,
    });

    // 3) Materiales asignados: se descuentan del almacén (agrupados por técnico)
    const avisos: string[] = [];
    const lineas = input.materiales.filter((m) => m.materialId && m.cantidad > 0);
    if (lineas.length) {
      const grupos = new Map<string, LineaMaterialRegistro[]>();
      for (const l of lineas) {
        const k = l.tecnico?.uid ?? "";
        grupos.set(k, [...(grupos.get(k) || []), l]);
      }
      try {
        for (const g of grupos.values()) {
          await salidaManual({
            items: g.map((l) => ({ materialId: l.materialId, cantidad: l.cantidad })),
            tecnico: g[0].tecnico ?? null,
            ordenNumero: orden.numero,
            placa,
            nota: "Registro de ingreso",
          });
        }
        const mats = useAlmacenStore.getState().materiales;
        const asignados: MaterialAsignado[] = lineas.map((l) => {
          const m = mats.find((x) => x.id === l.materialId);
          return {
            materialId: l.materialId,
            nombre: m?.nombre ?? "",
            unidad: m?.unidad ?? "",
            cantidad: l.cantidad,
            tecnicoUid: l.tecnico?.uid ?? null,
            tecnicoNombre: l.tecnico?.nombre ?? null,
          };
        });
        await updateDoc(doc(db, "ordenes", orden.id), {
          materialesAsignados: asignados,
          actualizadoEn: serverTimestamp(),
        });
        orden.materialesAsignados = asignados;
        const sinStock = asignados.filter((a) => {
          const m = mats.find((x) => x.id === a.materialId);
          return m && m.stock < 0;
        });
        if (sinStock.length) {
          avisos.push(`Stock negativo en: ${sinStock.map((s) => s.nombre).join(", ")}. Registra el ingreso en Almacén.`);
        }
      } catch (err) {
        // la orden ya existe: no se pierde el registro, solo se avisa
        avisos.push(`La orden se creó, pero no se pudo descontar el material: ${(err as Error).message}`);
      }
    }

    // 4) Lead comercial: la orden guarda su responsable y el lead se cierra como ingresado
    const lead = input.leadId ? get().leadOrigen : null;
    if (lead && lead.id === input.leadId) {
      try {
        await updateDoc(doc(db, "ordenes", orden.id), {
          leadId: lead.id,
          leadNumero: lead.numero,
          responsableComercialUid: lead.responsableUid,
          responsableComercialNombre: lead.responsableNombre,
          actualizadoEn: serverTimestamp(),
        });
        const { useLeadsStore } = await import("@/stores/useLeadsStore");
        await useLeadsStore.getState().marcarIngresado(lead.id, { numero: orden.numero, placa, clienteId: orden.clienteId || null });
      } catch (err) {
        avisos.push(`La orden se creó, pero no se pudo cerrar el lead ${lead.numero}: ${(err as Error).message}`);
      }
    }

    return { orden, avisos };
  },
}));
