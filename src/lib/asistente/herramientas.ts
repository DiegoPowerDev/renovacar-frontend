// src/lib/asistente/herramientas.ts
// Catálogo de herramientas del asistente. Lógica pura (sin Firebase):
// el servidor lo usa para decidir qué herramientas ofrecer al modelo
// según los roles del usuario, y el navegador para ejecutarlas.
//
// Los esquemas usan el subconjunto de JSON Schema que aceptan tanto
// Gemini (functionDeclarations) como Claude (input_schema), para poder
// cambiar de proveedor sin tocar este archivo.

import type { Permission } from "@/lib/roles";
import { HERRAMIENTAS_ADMIN } from "@/lib/asistente/herramientasAdmin";

export type EsquemaParam = {
  type: "object";
  properties: Record<string, unknown>;
  required?: string[];
};

export type Herramienta = {
  nombre: string;
  descripcion: string;
  parametros: EsquemaParam;
  /** basta con uno de estos permisos para ofrecerla (vacío = cualquiera con sesión) */
  permisos: Permission[];
  /** true = modifica datos: requiere confirmación del usuario */
  escritura: boolean;
};

const ETAPAS_ENUM = ["DESARMADO", "PLANCHADO", "PREPARADO", "PINTURA", "ARMADO", "PULIDO"];
const PASOS_ENUM = ["RECEPCION", "COTIZACION", "MECANICA", ...ETAPAS_ENUM, "CALIDAD", "PAGO", "ENTREGA"];
const METODOS_ENUM = ["EFECTIVO", "YAPE", "PLIN", "TRANSFERENCIA", "TARJETA", "OTRO"];

const PERMISOS_FLUJO: Permission[] = [
  "ordenes.write",
  "cotizacion.write",
  "area.mecanica",
  "area.desarmado",
  "area.planchado",
  "area.preparado",
  "area.pintura",
  "area.armado",
  "area.pulido",
  "produccion.revisar",
  "calidad.write",
  "pagos.write",
  "entrega.write",
];

export const HERRAMIENTAS: Herramienta[] = [
  // ---------------- CONSULTAS ----------------
  {
    nombre: "resumen_taller",
    descripcion:
      "Panorama general del taller ahora: cuántos vehículos hay en cada etapa, órdenes atrasadas (fecha prometida vencida), observadas, listas para entregar y entregas recientes. Úsala para preguntas generales como '¿cómo va el taller?'.",
    parametros: { type: "object", properties: {} },
    permisos: ["stats.view"],
    escritura: false,
  },
  {
    nombre: "buscar_ordenes",
    descripcion:
      "Lista órdenes de trabajo con filtros. Devuelve número, placa, vehículo, cliente, estado, paso actual, progreso, total y saldo. Sin filtros devuelve las más recientes.",
    parametros: {
      type: "object",
      properties: {
        texto: {
          type: "string",
          description: "Placa, número de orden, nombre de cliente, marca o modelo (búsqueda parcial)",
        },
        etapa: {
          type: "string",
          enum: [...PASOS_ENUM, "FINALIZADA", "CANCELADA"],
          description: "Solo órdenes cuyo paso actual es este",
        },
        con_saldo: { type: "boolean", description: "Solo órdenes con saldo pendiente de pago" },
        incluir_entregadas: {
          type: "boolean",
          description: "Incluir órdenes ya entregadas o canceladas (por defecto no)",
        },
        limite: { type: "integer", description: "Máximo de resultados (por defecto 15, máximo 50)" },
      },
    },
    permisos: ["stats.view"],
    escritura: false,
  },
  {
    nombre: "detalle_orden",
    descripcion:
      "Detalle completo de una orden por número (OT-2026-000003) o placa (la orden más reciente de esa placa): cada paso del flujo con su estado, quién lo aprobó, fechas y notas; piezas a trabajar; materiales asignados y consumidos; pagos realizados y saldo.",
    parametros: {
      type: "object",
      properties: {
        numero_o_placa: { type: "string", description: "Número de orden o placa del vehículo" },
      },
      required: ["numero_o_placa"],
    },
    permisos: ["stats.view"],
    escritura: false,
  },
  {
    nombre: "buscar_cliente",
    descripcion:
      "Busca clientes por nombre, DNI/RUC o teléfono. Devuelve sus datos de contacto, vehículos y órdenes.",
    parametros: {
      type: "object",
      properties: { texto: { type: "string", description: "Nombre, DNI/RUC o teléfono" } },
      required: ["texto"],
    },
    permisos: ["clientes.write", "ordenes.write", "caja.view"],
    escritura: false,
  },
  {
    nombre: "stock_almacen",
    descripcion:
      "Consulta materiales del almacén: stock actual, stock mínimo, unidad, costo y nivel (AGOTADO, CRITICO, BAJO, OK).",
    parametros: {
      type: "object",
      properties: {
        texto: { type: "string", description: "Nombre, código o categoría del material" },
        solo_bajo: { type: "boolean", description: "Solo materiales agotados, críticos o bajos" },
      },
    },
    permisos: ["almacen.view"],
    escritura: false,
  },
  {
    nombre: "movimientos_almacen",
    descripcion:
      "Movimientos recientes del almacén (entradas de mercadería, salidas por consumo o entrega, ajustes).",
    parametros: {
      type: "object",
      properties: {
        dias: { type: "integer", description: "Últimos N días (por defecto 7)" },
        tipo: { type: "string", enum: ["ENTRADA", "SALIDA", "AJUSTE"] },
        material: { type: "string", description: "Filtrar por nombre de material" },
      },
    },
    permisos: ["almacen.view"],
    escritura: false,
  },
  {
    nombre: "resumen_caja",
    descripcion:
      "Ingresos (pagos de clientes), compras de mercadería y gastos en un rango de fechas, con totales por método de pago y por categoría.",
    parametros: {
      type: "object",
      properties: {
        desde: { type: "string", description: "Fecha inicial AAAA-MM-DD (por defecto hoy)" },
        hasta: { type: "string", description: "Fecha final AAAA-MM-DD inclusive (por defecto hoy)" },
      },
    },
    permisos: ["caja.view"],
    escritura: false,
  },
  {
    nombre: "por_cobrar",
    descripcion:
      "Órdenes con saldo pendiente de pago, ordenadas de mayor a menor deuda, con días desde el ingreso y total por cobrar.",
    parametros: { type: "object", properties: {} },
    permisos: ["caja.view", "pagos.write"],
    escritura: false,
  },
  {
    nombre: "entregas_material",
    descripcion:
      "Historial de materiales entregados a técnicos (quién entregó, a quién, qué y cuánto) y uso de su cuota. Un técnico solo ve lo suyo.",
    parametros: {
      type: "object",
      properties: {
        tecnico: { type: "string", description: "Nombre del técnico (opcional)" },
        dias: { type: "integer", description: "Últimos N días (por defecto 7)" },
      },
    },
    permisos: ["materiales.asignar", "tecnico.panel"],
    escritura: false,
  },
  {
    nombre: "catalogo_servicios",
    descripcion: "Servicios del catálogo con su precio base, área y receta de materiales.",
    parametros: {
      type: "object",
      properties: { texto: { type: "string", description: "Filtrar por nombre" } },
    },
    permisos: ["stats.view"],
    escritura: false,
  },
  {
    nombre: "buscar_vehiculo",
    descripcion:
      "Busca vehículos por placa, marca o modelo. Devuelve datos del vehículo, su dueño y sus órdenes.",
    parametros: {
      type: "object",
      properties: { texto: { type: "string", description: "Placa (parcial), marca o modelo" } },
      required: ["texto"],
    },
    permisos: ["stats.view"],
    escritura: false,
  },
  {
    nombre: "abrir_registro_vehiculo",
    descripcion:
      "Abre en pantalla el asistente de 'Registrar vehículo' (ingreso al taller) con la placa precargada, para que el usuario complete etapas, piezas y materiales. No guarda nada por sí sola.",
    parametros: {
      type: "object",
      properties: { placa: { type: "string", description: "Placa del vehículo (opcional)" } },
    },
    permisos: ["ordenes.write"],
    escritura: false,
  },

  // ---------------- ACCIONES (con confirmación) ----------------
  {
    nombre: "registrar_pago",
    descripcion:
      "Registra un pago (total, parcial o adelanto) en una orden. El usuario verá una tarjeta para confirmar antes de guardarlo.",
    parametros: {
      type: "object",
      properties: {
        numero_o_placa: { type: "string", description: "Número de orden o placa" },
        monto: { type: "number", description: "Monto en soles (S/)" },
        metodo: { type: "string", enum: METODOS_ENUM },
        nota: { type: "string", description: "Nota u observación del pago (opcional)" },
      },
      required: ["numero_o_placa", "monto", "metodo"],
    },
    permisos: ["pagos.write"],
    escritura: true,
  },
  {
    nombre: "iniciar_paso",
    descripcion:
      "Marca una etapa de producción como 'en proceso' (DESARMADO, PLANCHADO, PREPARADO, PINTURA, ARMADO o PULIDO; descuenta los materiales de la receta). La etapa debe tener responsable asignado. Requiere confirmación.",
    parametros: {
      type: "object",
      properties: {
        numero_o_placa: { type: "string" },
        paso: { type: "string", enum: PASOS_ENUM },
      },
      required: ["numero_o_placa", "paso"],
    },
    permisos: PERMISOS_FLUJO,
    escritura: true,
  },
  {
    nombre: "aprobar_paso",
    descripcion:
      "Aprueba un paso del flujo. En etapas de producción es la revisión del jefe de taller y exige responsable y fotos de evidencia subidas en la app. La recepción exige las fotos de ingreso, kilometraje y combustible. El control de calidad NO se aprueba aquí (se hace con el checklist en la app). Para ENTREGA se necesita quién recibe y confirmar que la documentación está completa. Requiere confirmación.",
    parametros: {
      type: "object",
      properties: {
        numero_o_placa: { type: "string" },
        paso: { type: "string", enum: PASOS_ENUM },
        nota: { type: "string", description: "Nota opcional" },
        recibido_por: { type: "string", description: "Solo para ENTREGA: quién recibe el vehículo" },
        kilometraje: { type: "number", description: "Solo para ENTREGA: kilometraje de salida" },
        documentacion_completa: {
          type: "boolean",
          description: "Solo para ENTREGA: el usuario confirma que la documentación está completa (comprobante, tarjeta, llaves)",
        },
      },
      required: ["numero_o_placa", "paso"],
    },
    permisos: PERMISOS_FLUJO,
    escritura: true,
  },
  {
    nombre: "observar_paso",
    descripcion:
      "Marca un paso como observado (hay algo que corregir) con nota obligatoria. En etapas de producción devuelve la etapa al responsable y registra un retrabajo. Requiere confirmación.",
    parametros: {
      type: "object",
      properties: {
        numero_o_placa: { type: "string" },
        paso: { type: "string", enum: PASOS_ENUM },
        nota: { type: "string", description: "Qué hay que corregir" },
      },
      required: ["numero_o_placa", "paso", "nota"],
    },
    permisos: PERMISOS_FLUJO,
    escritura: true,
  },
  {
    nombre: "entregar_material",
    descripcion:
      "Entrega materiales del almacén a un técnico (se descuenta el stock y queda en el historial). Requiere confirmación.",
    parametros: {
      type: "object",
      properties: {
        tecnico: { type: "string", description: "Nombre del técnico que recibe" },
        items: {
          type: "array",
          description: "Materiales a entregar",
          items: {
            type: "object",
            properties: {
              material: { type: "string", description: "Nombre o código del material" },
              cantidad: { type: "number" },
            },
            required: ["material", "cantidad"],
          },
        },
        numero_o_placa: { type: "string", description: "Orden o placa asociada (opcional)" },
        nota: { type: "string" },
      },
      required: ["tecnico", "items"],
    },
    permisos: ["materiales.asignar"],
    escritura: true,
  },
  {
    nombre: "registrar_entrada_almacen",
    descripcion:
      "Registra el ingreso de mercadería al almacén (suma stock). Requiere confirmación.",
    parametros: {
      type: "object",
      properties: {
        material: { type: "string", description: "Nombre o código del material existente" },
        cantidad: { type: "number" },
        costo_unitario: { type: "number", description: "Costo unitario en S/ (opcional)" },
        proveedor: { type: "string" },
        documento: { type: "string", description: "Factura o guía (opcional)" },
        nota: { type: "string" },
      },
      required: ["material", "cantidad"],
    },
    permisos: ["almacen.write"],
    escritura: true,
  },
  {
    nombre: "registrar_gasto",
    descripcion:
      "Registra un gasto o egreso de caja (planilla, alquiler, servicios, etc.). Requiere confirmación.",
    parametros: {
      type: "object",
      properties: {
        concepto: { type: "string" },
        categoria: {
          type: "string",
          enum: [
            "Planilla",
            "Alquiler",
            "Servicios (luz, agua, internet)",
            "Repuestos externos",
            "Herramientas",
            "Transporte",
            "Impuestos",
            "Otros",
          ],
        },
        monto: { type: "number" },
        metodo: { type: "string", enum: METODOS_ENUM },
        nota: { type: "string" },
      },
      required: ["concepto", "categoria", "monto", "metodo"],
    },
    permisos: ["caja.view"],
    escritura: true,
  },

  // ---- órdenes: datos, estado, áreas y cotización ----
  {
    nombre: "editar_orden",
    descripcion:
      "Edita datos generales de una orden: fecha prometida, observaciones, kilometraje o nivel de combustible. Envía solo los campos que cambian. Requiere confirmación.",
    parametros: {
      type: "object",
      properties: {
        numero_o_placa: { type: "string" },
        fecha_prometida: { type: "string", description: "AAAA-MM-DD, o vacío para quitarla" },
        observaciones: { type: "string", description: "Texto completo que reemplaza las observaciones" },
        kilometraje: { type: "number" },
        combustible: { type: "string", enum: ["Reserva", "1/4", "1/2", "3/4", "Lleno"] },
      },
      required: ["numero_o_placa"],
    },
    permisos: ["ordenes.write"],
    escritura: true,
  },
  {
    nombre: "cambiar_estado_orden",
    descripcion:
      "Cancela una orden (con motivo obligatorio) o reactiva una orden cancelada. El avance por pasos se cambia con iniciar_paso / aprobar_paso / observar_paso. Requiere confirmación.",
    parametros: {
      type: "object",
      properties: {
        numero_o_placa: { type: "string" },
        accion: { type: "string", enum: ["CANCELAR", "REACTIVAR"] },
        motivo: { type: "string", description: "Obligatorio para CANCELAR" },
      },
      required: ["numero_o_placa", "accion"],
    },
    permisos: ["ordenes.write"],
    escritura: true,
  },
  {
    nombre: "actualizar_areas_orden",
    descripcion:
      "Define por qué etapas de producción pasa una orden (DESARMADO, PLANCHADO, PREPARADO, PINTURA, ARMADO, PULIDO; se trabajan en ese orden). Envía la lista completa final. No se puede quitar una etapa ya iniciada. Requiere confirmación.",
    parametros: {
      type: "object",
      properties: {
        numero_o_placa: { type: "string" },
        areas: { type: "array", items: { type: "string", enum: ETAPAS_ENUM } },
      },
      required: ["numero_o_placa", "areas"],
    },
    permisos: ["ordenes.write"],
    escritura: true,
  },
  {
    nombre: "agregar_item_cotizacion",
    descripcion:
      "Agrega un ítem (servicio o repuesto) a la cotización de una orden. Si es un servicio del catálogo, indica su nombre en 'servicio' y el precio se toma del catálogo salvo que se indique otro. Requiere confirmación.",
    parametros: {
      type: "object",
      properties: {
        numero_o_placa: { type: "string" },
        servicio: { type: "string", description: "Nombre de un servicio del catálogo (opcional)" },
        nombre: { type: "string", description: "Nombre del ítem si no es del catálogo" },
        cantidad: { type: "number", description: "Por defecto 1" },
        precio_unitario: { type: "number", description: "S/ por unidad" },
        descuento: { type: "number", description: "Descuento en S/ sobre la línea" },
        descripcion: { type: "string" },
      },
      required: ["numero_o_placa"],
    },
    permisos: ["cotizacion.write"],
    escritura: true,
  },
  {
    nombre: "quitar_item_cotizacion",
    descripcion: "Quita un ítem de la cotización de una orden (por su nombre). Requiere confirmación.",
    parametros: {
      type: "object",
      properties: {
        numero_o_placa: { type: "string" },
        item: { type: "string", description: "Nombre del ítem a quitar" },
      },
      required: ["numero_o_placa", "item"],
    },
    permisos: ["cotizacion.write"],
    escritura: true,
  },
  {
    nombre: "cambiar_estado_cotizacion",
    descripcion:
      "Cambia el estado de la cotización: BORRADOR, ENVIADA (enviada al cliente) o RECHAZADA (el cliente no aceptó; cancela la orden). Para ACEPTARLA usa aprobar_paso con paso COTIZACION. Requiere confirmación.",
    parametros: {
      type: "object",
      properties: {
        numero_o_placa: { type: "string" },
        estado: { type: "string", enum: ["BORRADOR", "ENVIADA", "RECHAZADA"] },
      },
      required: ["numero_o_placa", "estado"],
    },
    permisos: ["cotizacion.write"],
    escritura: true,
  },

  // ---- almacén ----
  {
    nombre: "crear_material",
    descripcion: "Crea un material nuevo en el almacén. Requiere confirmación.",
    parametros: {
      type: "object",
      properties: {
        nombre: { type: "string" },
        categoria: { type: "string", description: "Ej.: Pintura, Lijas, Masillas, Repuestos, Lubricantes, Consumibles" },
        unidad: { type: "string", description: "Ej.: unidad, litro, galón, kg, metro, caja, par" },
        stock_minimo: { type: "number" },
        stock_inicial: { type: "number" },
        costo_unitario: { type: "number" },
        codigo: { type: "string" },
      },
      required: ["nombre", "unidad", "stock_minimo"],
    },
    permisos: ["almacen.write"],
    escritura: true,
  },
  {
    nombre: "editar_material",
    descripcion:
      "Edita un material del almacén: nombre, código, categoría, unidad, stock mínimo, costo unitario o activarlo/desactivarlo. Envía solo lo que cambia. Para corregir la cantidad en stock usa ajustar_stock. Requiere confirmación.",
    parametros: {
      type: "object",
      properties: {
        material: { type: "string", description: "Nombre o código actual" },
        nombre: { type: "string" },
        codigo: { type: "string" },
        categoria: { type: "string" },
        unidad: { type: "string" },
        stock_minimo: { type: "number" },
        costo_unitario: { type: "number" },
        activo: { type: "boolean" },
      },
      required: ["material"],
    },
    permisos: ["almacen.write"],
    escritura: true,
  },
  {
    nombre: "ajustar_stock",
    descripcion:
      "Corrige el stock de un material al valor contado en el inventario físico (queda como AJUSTE en los movimientos). Requiere confirmación.",
    parametros: {
      type: "object",
      properties: {
        material: { type: "string" },
        stock_real: { type: "number", description: "Cantidad real contada" },
        nota: { type: "string", description: "Motivo del ajuste" },
      },
      required: ["material", "stock_real"],
    },
    permisos: ["almacen.write"],
    escritura: true,
  },

  // ---- clientes ----
  {
    nombre: "crear_cliente",
    descripcion: "Registra un cliente nuevo. Requiere confirmación.",
    parametros: {
      type: "object",
      properties: {
        nombre: { type: "string" },
        dni_ruc: { type: "string" },
        telefono: { type: "string" },
        whatsapp: { type: "string" },
        correo: { type: "string" },
      },
      required: ["nombre"],
    },
    permisos: ["clientes.write"],
    escritura: true,
  },
  {
    nombre: "editar_cliente",
    descripcion:
      "Edita los datos de un cliente existente (nombre, DNI/RUC, teléfono, WhatsApp, correo). Envía solo lo que cambia. Requiere confirmación.",
    parametros: {
      type: "object",
      properties: {
        cliente: { type: "string", description: "Nombre, DNI/RUC o teléfono actual del cliente" },
        nombre: { type: "string" },
        dni_ruc: { type: "string" },
        telefono: { type: "string" },
        whatsapp: { type: "string" },
        correo: { type: "string" },
      },
      required: ["cliente"],
    },
    permisos: ["clientes.write"],
    escritura: true,
  },

  // ---- vehículos ----
  {
    nombre: "crear_vehiculo",
    descripcion:
      "Registra un vehículo nuevo a nombre de un cliente existente (si el cliente no existe, primero crear_cliente). Para ingresarlo al taller con etapas y piezas usa abrir_registro_vehiculo. Requiere confirmación.",
    parametros: {
      type: "object",
      properties: {
        placa: { type: "string" },
        marca: { type: "string" },
        modelo: { type: "string" },
        anio: { type: "integer" },
        color: { type: "string" },
        vin: { type: "string" },
        cliente: { type: "string", description: "Nombre, DNI/RUC o teléfono del dueño" },
      },
      required: ["placa", "marca", "modelo", "cliente"],
    },
    permisos: ["vehiculos.write"],
    escritura: true,
  },
  {
    nombre: "editar_vehiculo",
    descripcion:
      "Edita un vehículo: placa, marca, modelo, año, color, VIN o cambia su dueño a otro cliente existente. Envía solo lo que cambia. Requiere confirmación.",
    parametros: {
      type: "object",
      properties: {
        placa: { type: "string", description: "Placa actual" },
        nueva_placa: { type: "string" },
        marca: { type: "string" },
        modelo: { type: "string" },
        anio: { type: "integer" },
        color: { type: "string" },
        vin: { type: "string" },
        nuevo_dueno: { type: "string", description: "Nombre, DNI/RUC o teléfono del nuevo dueño" },
      },
      required: ["placa"],
    },
    permisos: ["vehiculos.write"],
    escritura: true,
  },
];

// Resto de lo que se hace a mano en la app (cuentas, comercial, marketing, producción…)
HERRAMIENTAS.push(...HERRAMIENTAS_ADMIN);

export const HERRAMIENTAS_POR_NOMBRE = new Map(HERRAMIENTAS.map((h) => [h.nombre, h]));

/** Herramientas que un usuario con estos permisos puede usar */
export function herramientasPermitidas(tiene: (p: Permission) => boolean): Herramienta[] {
  return HERRAMIENTAS.filter((h) => h.permisos.length === 0 || h.permisos.some(tiene));
}
