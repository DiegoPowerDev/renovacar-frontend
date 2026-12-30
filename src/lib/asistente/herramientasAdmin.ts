// src/lib/asistente/herramientasAdmin.ts
// Herramientas que completan el asistente para que pueda hacer todo lo que se hace
// a mano en la app (el asistente es solo del superadmin): cuentas y roles, comercial,
// marketing, producción, destajos, cuotas, catálogo, costos, pagos y navegación.
// Lógica pura (sin Firebase): la ejecución vive en ejecutorAdmin.ts.

import type { Herramienta } from "@/lib/asistente/herramientas";
import { ALL_ROLES } from "@/lib/roles";

const ETAPAS = ["DESARMADO", "PLANCHADO", "PREPARADO", "PINTURA", "ARMADO", "PULIDO"];
const METODOS = ["EFECTIVO", "YAPE", "PLIN", "TRANSFERENCIA", "TARJETA", "OTRO"];
const FUENTES = ["META_ADS", "FACEBOOK", "INSTAGRAM", "TIKTOK", "WHATSAPP", "REFERIDO", "ORGANICO", "OTRO"];
const ESTADOS_LEAD = [
  "NUEVO",
  "CONTACTADO",
  "RESPONDIO",
  "DIAGNOSTICO_AGENDADO",
  "DIAGNOSTICO_REALIZADO",
  "COTIZACION_ENVIADA",
  "SEGUIMIENTO",
  "GANADO",
  "PERDIDO",
];
const MOTIVOS = ["PRECIO", "NO_RESPONDIO", "COMPETENCIA", "POSTERGO", "NO_REQUIERE", "OTRO"];
const CONTACTOS = ["LLAMADA", "WHATSAPP", "MENSAJE", "VISITA", "SEGUIMIENTO", "NOTA"];
const TIPOS_CONTENIDO = ["VIDEO", "REEL", "FOTO", "HISTORIA", "PUBLICACION", "CAMPANA", "OTRO"];
const ROLES = ALL_ROLES as string[];
const usuarioRef = { type: "string", description: "Nombre o correo de la cuenta" };
const ordenRef = { type: "string", description: "Número de OT o placa" };
const leadRef = { type: "string", description: "Número de lead (LD-…), nombre, teléfono o placa" };

const consulta = (h: Omit<Herramienta, "escritura">): Herramienta => ({ ...h, escritura: false });
const accion = (h: Omit<Herramienta, "escritura">): Herramienta => ({ ...h, escritura: true });

export const HERRAMIENTAS_ADMIN: Herramienta[] = [
  // ================= CONSULTAS =================
  consulta({
    nombre: "listar_usuarios",
    descripcion: "Lista las cuentas de la plataforma con sus roles, si están activas y su último acceso. Úsala antes de cambiar roles o accesos.",
    parametros: { type: "object", properties: { buscar: { type: "string", description: "Filtra por nombre, correo o rol" } } },
    permisos: ["users.manage"],
  }),
  consulta({
    nombre: "listar_roles",
    descripcion: "Roles disponibles con lo que permite cada uno. Úsala para explicar o elegir roles al crear o editar cuentas.",
    parametros: { type: "object", properties: {} },
    permisos: ["users.manage"],
  }),
  consulta({
    nombre: "historial_cambios",
    descripcion:
      "Auditoría: quién cambió qué y cuándo (órdenes, pagos, clientes, vehículos, almacén, leads, cuentas…). Filtra por texto (placa, OT, persona, concepto) y días hacia atrás.",
    parametros: {
      type: "object",
      properties: {
        buscar: { type: "string" },
        dias: { type: "integer", description: "Días hacia atrás (por defecto 7, máximo 90)" },
        persona: { type: "string", description: "Nombre de quien hizo el cambio" },
      },
    },
    permisos: ["auditoria.view"],
  }),
  consulta({
    nombre: "buscar_leads",
    descripcion: "Busca leads (clientes interesados) por texto, estado, fuente o días desde que llegaron. Devuelve su estado, responsable, contactos y alertas.",
    parametros: {
      type: "object",
      properties: {
        buscar: { type: "string" },
        estado: { type: "string", enum: [...ESTADOS_LEAD, "VEHICULO_INGRESADO", "ACTIVOS"] },
        fuente: { type: "string", enum: FUENTES },
        dias: { type: "integer" },
      },
    },
    permisos: ["leads.write"],
  }),
  consulta({
    nombre: "resumen_comercial",
    descripcion: "Indicadores comerciales y de marketing de un periodo: leads, contactados, diagnósticos, cotizaciones, ventas, vehículos ingresados, por fuente, inversión en publicidad, costo por lead y contenidos publicados.",
    parametros: { type: "object", properties: { dias: { type: "integer", description: "Por defecto 30" } } },
    permisos: ["leads.write", "marketing.view"],
  }),
  consulta({
    nombre: "listar_contenidos",
    descripcion: "Contenidos de marketing publicados (videos, reels, fotos, campañas) con vistas e interacciones.",
    parametros: { type: "object", properties: { buscar: { type: "string" }, dias: { type: "integer" } } },
    permisos: ["marketing.view"],
  }),
  consulta({
    nombre: "listar_destajos",
    descripcion: "Trabajos a destajo: valorización, retención, estado (en curso, por autorizar, pagado) y lo pagado. Filtra por estado, trabajador u orden.",
    parametros: {
      type: "object",
      properties: {
        estado: { type: "string", enum: ["EN_CURSO", "POR_AUTORIZAR", "PAGADO", "ANULADO"] },
        trabajador: { type: "string" },
        numero_o_placa: { type: "string" },
      },
    },
    permisos: ["destajos.pagar", "destajos.valorizar", "produccion.revisar"],
  }),
  consulta({
    nombre: "listar_retrabajos",
    descripcion: "Retrabajos (etapas devueltas para corregir) con motivo, responsable, horas y costo estimado.",
    parametros: { type: "object", properties: { estado: { type: "string", enum: ["ABIERTO", "CORREGIDO"] } } },
    permisos: ["produccion.revisar", "finanzas.margen"],
  }),
  consulta({
    nombre: "finanzas_orden",
    descripcion: "Venta, cobrado, costos (materiales, destajos, mano de obra, reprocesos, otros) y margen de una orden; sin orden, el resumen del mes.",
    parametros: { type: "object", properties: { numero_o_placa: ordenRef } },
    permisos: ["finanzas.margen"],
  }),
  consulta({
    nombre: "listar_pagos_orden",
    descripcion: "Pagos registrados de una orden (fecha, monto, método, quién). Úsala antes de eliminar un pago.",
    parametros: { type: "object", properties: { numero_o_placa: ordenRef }, required: ["numero_o_placa"] },
    permisos: ["pagos.write", "caja.view"],
  }),
  consulta({
    nombre: "abrir_pantalla",
    descripcion:
      "Lleva al usuario a una sección de la app (Propietarios, Dashboard, Tablero, Visualizador, Comercial, Marketing, Órdenes, Producción, Finanzas, Almacén, Personal, Registros, Clientes, Vehículos, Catálogo, Historial, Auditoría, Perfil, Superadmin). Con numero_o_placa abre el visualizador con ese vehículo.",
    parametros: { type: "object", properties: { seccion: { type: "string" }, numero_o_placa: { type: "string" } } },
    permisos: [],
  }),

  // ================= CUENTAS Y ROLES =================
  accion({
    nombre: "crear_usuario",
    descripcion: "Crea una cuenta para un trabajador con correo, contraseña inicial (mín. 6) y roles. Requiere confirmación.",
    parametros: {
      type: "object",
      properties: {
        nombre: { type: "string" },
        email: { type: "string" },
        password: { type: "string" },
        roles: { type: "array", items: { type: "string", enum: ROLES } },
      },
      required: ["nombre", "email", "password", "roles"],
    },
    permisos: ["users.manage"],
  }),
  accion({
    nombre: "cambiar_roles_usuario",
    descripcion:
      "Cambia los roles (permisos) de una cuenta: roles = lista completa nueva, o agregar / quitar roles sueltos. Requiere confirmación.",
    parametros: {
      type: "object",
      properties: {
        usuario: usuarioRef,
        roles: { type: "array", items: { type: "string", enum: ROLES }, description: "Reemplaza todos los roles" },
        agregar: { type: "array", items: { type: "string", enum: ROLES } },
        quitar: { type: "array", items: { type: "string", enum: ROLES } },
      },
      required: ["usuario"],
    },
    permisos: ["users.manage"],
  }),
  accion({
    nombre: "cambiar_acceso_usuario",
    descripcion: "Activa o desactiva una cuenta (desactivada no puede entrar). Requiere confirmación.",
    parametros: {
      type: "object",
      properties: { usuario: usuarioRef, activo: { type: "boolean" } },
      required: ["usuario", "activo"],
    },
    permisos: ["users.manage"],
  }),
  accion({
    nombre: "editar_usuario",
    descripcion: "Cambia el nombre, el correo o la contraseña de una cuenta. Envía solo lo que cambia. Requiere confirmación.",
    parametros: {
      type: "object",
      properties: {
        usuario: usuarioRef,
        nombre: { type: "string" },
        email: { type: "string" },
        nueva_password: { type: "string" },
      },
      required: ["usuario"],
    },
    permisos: ["users.manage"],
  }),
  accion({
    nombre: "eliminar_usuario",
    descripcion: "Elimina una cuenta por completo (no se puede deshacer; mejor desactivar si puede volver). Requiere confirmación.",
    parametros: { type: "object", properties: { usuario: usuarioRef }, required: ["usuario"] },
    permisos: ["users.manage"],
  }),

  // ================= COMERCIAL =================
  accion({
    nombre: "crear_lead",
    descripcion: "Registra un lead (persona interesada): nombre, teléfono o placa y de dónde llegó. Requiere confirmación.",
    parametros: {
      type: "object",
      properties: {
        nombre: { type: "string" },
        telefono: { type: "string" },
        placa: { type: "string" },
        marca: { type: "string" },
        modelo: { type: "string" },
        servicio: { type: "string", description: "Qué necesita (pintura, planchado…)" },
        fuente: { type: "string", enum: FUENTES },
        responsable: { type: "string", description: "Vendedor a cargo (nombre)" },
        notas: { type: "string" },
      },
      required: ["nombre", "fuente"],
    },
    permisos: ["leads.write"],
  }),
  accion({
    nombre: "editar_lead",
    descripcion: "Edita datos de un lead (teléfono, placa, servicio, responsable, notas, próximo seguimiento AAAA-MM-DD). Requiere confirmación.",
    parametros: {
      type: "object",
      properties: {
        lead: leadRef,
        nombre: { type: "string" },
        telefono: { type: "string" },
        placa: { type: "string" },
        servicio: { type: "string" },
        fuente: { type: "string", enum: FUENTES },
        responsable: { type: "string" },
        notas: { type: "string" },
        proximo_seguimiento: { type: "string", description: "AAAA-MM-DD" },
      },
      required: ["lead"],
    },
    permisos: ["leads.write"],
  }),
  accion({
    nombre: "cambiar_estado_lead",
    descripcion:
      "Mueve un lead a otro estado. COTIZACION_ENVIADA admite monto_cotizado; DIAGNOSTICO_AGENDADO, fecha_diagnostico; PERDIDO exige motivo_perdida. Para el ingreso del vehículo usa abrir_registro_vehiculo. Requiere confirmación.",
    parametros: {
      type: "object",
      properties: {
        lead: leadRef,
        estado: { type: "string", enum: ESTADOS_LEAD },
        monto_cotizado: { type: "number" },
        fecha_diagnostico: { type: "string", description: "AAAA-MM-DD HH:mm" },
        motivo_perdida: { type: "string", enum: MOTIVOS },
        detalle: { type: "string" },
        nota: { type: "string" },
      },
      required: ["lead", "estado"],
    },
    permisos: ["leads.write"],
  }),
  accion({
    nombre: "registrar_contacto_lead",
    descripcion: "Registra un contacto con un lead (llamada, WhatsApp, visita, seguimiento o nota) y opcionalmente el próximo seguimiento. Requiere confirmación.",
    parametros: {
      type: "object",
      properties: {
        lead: leadRef,
        tipo: { type: "string", enum: CONTACTOS },
        nota: { type: "string" },
        proximo_seguimiento: { type: "string", description: "AAAA-MM-DD" },
      },
      required: ["lead", "tipo"],
    },
    permisos: ["leads.write"],
  }),
  accion({
    nombre: "guardar_inversion_publicidad",
    descripcion: "Registra o corrige lo invertido en publicidad en un mes y plataforma (reemplaza el monto de ese mes). Requiere confirmación.",
    parametros: {
      type: "object",
      properties: {
        mes: { type: "string", description: "AAAA-MM" },
        fuente: { type: "string", enum: FUENTES },
        monto: { type: "number" },
      },
      required: ["mes", "fuente", "monto"],
    },
    permisos: ["leads.write"],
  }),

  // ================= MARKETING =================
  accion({
    nombre: "registrar_contenido",
    descripcion: "Registra un contenido publicado (video, reel, foto, historia, publicación o campaña) con su plataforma, fecha y métricas. Requiere confirmación.",
    parametros: {
      type: "object",
      properties: {
        titulo: { type: "string" },
        tipo: { type: "string", enum: TIPOS_CONTENIDO },
        plataforma: { type: "string", enum: FUENTES },
        fecha: { type: "string", description: "AAAA-MM-DD (por defecto hoy)" },
        enlace: { type: "string" },
        visualizaciones: { type: "integer" },
        interacciones: { type: "integer" },
        notas: { type: "string" },
      },
      required: ["titulo", "tipo", "plataforma"],
    },
    permisos: ["marketing.write"],
  }),
  accion({
    nombre: "editar_contenido",
    descripcion: "Actualiza un contenido (p. ej. sus vistas e interacciones). Se identifica por su título. Requiere confirmación.",
    parametros: {
      type: "object",
      properties: {
        contenido: { type: "string", description: "Título (o parte) del contenido" },
        titulo: { type: "string" },
        tipo: { type: "string", enum: TIPOS_CONTENIDO },
        plataforma: { type: "string", enum: FUENTES },
        fecha: { type: "string" },
        enlace: { type: "string" },
        visualizaciones: { type: "integer" },
        interacciones: { type: "integer" },
        notas: { type: "string" },
      },
      required: ["contenido"],
    },
    permisos: ["marketing.write"],
  }),
  accion({
    nombre: "eliminar_contenido",
    descripcion: "Elimina un contenido de marketing. Requiere confirmación.",
    parametros: { type: "object", properties: { contenido: { type: "string" } }, required: ["contenido"] },
    permisos: ["marketing.write"],
  }),

  // ================= PRODUCCIÓN Y DESTAJOS =================
  accion({
    nombre: "asignar_responsable",
    descripcion:
      "Asigna quién hace una etapa de producción y cómo se paga: DESTAJO (con valorización y retención opcional) o PLANILLA. Requiere confirmación.",
    parametros: {
      type: "object",
      properties: {
        numero_o_placa: ordenRef,
        etapa: { type: "string", enum: ETAPAS },
        persona: { type: "string", description: "Nombre del trabajador" },
        modalidad: { type: "string", enum: ["DESTAJO", "PLANILLA"] },
        valorizacion: { type: "number", description: "Solo destajo: cuánto se le paga" },
        retencion: { type: "number", description: "Solo destajo: monto retenido hasta la garantía" },
        tipo_trabajo: { type: "string" },
        piezas: { type: "array", items: { type: "string" } },
      },
      required: ["numero_o_placa", "etapa", "persona", "modalidad"],
    },
    permisos: ["destajos.valorizar", "produccion.revisar"],
  }),
  accion({
    nombre: "registrar_avance",
    descripcion: "Anota un avance, una incidencia o un pedido de material en una etapa de producción. Requiere confirmación.",
    parametros: {
      type: "object",
      properties: {
        numero_o_placa: ordenRef,
        etapa: { type: "string", enum: ETAPAS },
        tipo: { type: "string", enum: ["AVANCE", "INCIDENCIA", "MATERIAL"] },
        texto: { type: "string" },
      },
      required: ["numero_o_placa", "etapa", "texto"],
    },
    permisos: ["produccion.write", "produccion.revisar"],
  }),
  accion({
    nombre: "terminar_etapa",
    descripcion:
      "Marca una etapa de producción como terminada (queda para revisión del jefe de taller; con aprobar=true se aprueba de una vez). Exige las fotos de evidencia subidas en la app. Requiere confirmación.",
    parametros: {
      type: "object",
      properties: {
        numero_o_placa: ordenRef,
        etapa: { type: "string", enum: ETAPAS },
        nota: { type: "string" },
        aprobar: { type: "boolean" },
      },
      required: ["numero_o_placa", "etapa"],
    },
    permisos: ["produccion.write", "produccion.revisar"],
  }),
  accion({
    nombre: "pagar_destajo",
    descripcion:
      "Paga un destajo por autorizar (monto principal; la retención queda guardada) o, con liberar_retencion=true, paga la retención. Registra el egreso en caja. Requiere confirmación.",
    parametros: {
      type: "object",
      properties: {
        numero_o_placa: ordenRef,
        etapa: { type: "string", enum: ETAPAS },
        trabajador: { type: "string" },
        metodo: { type: "string", enum: METODOS },
        liberar_retencion: { type: "boolean" },
      },
      required: ["numero_o_placa", "metodo"],
    },
    permisos: ["destajos.pagar"],
  }),
  accion({
    nombre: "editar_retrabajo",
    descripcion: "Corrige las horas adicionales o el costo estimado de un retrabajo de una orden. Requiere confirmación.",
    parametros: {
      type: "object",
      properties: {
        numero_o_placa: ordenRef,
        etapa: { type: "string", enum: ETAPAS },
        horas_adicionales: { type: "number" },
        costo_estimado: { type: "number" },
      },
      required: ["numero_o_placa"],
    },
    permisos: ["produccion.revisar", "finanzas.margen"],
  }),
  accion({
    nombre: "autorizar_entrega_con_saldo",
    descripcion: "Autoriza entregar un vehículo aunque tenga saldo pendiente (excepción del dueño), con motivo. Requiere confirmación.",
    parametros: {
      type: "object",
      properties: { numero_o_placa: ordenRef, motivo: { type: "string" } },
      required: ["numero_o_placa", "motivo"],
    },
    permisos: ["excepciones.aprobar"],
  }),
  accion({
    nombre: "fijar_cuota_material",
    descripcion:
      "Define la cuota de materiales de un trabajador por día, semana o mes (reemplaza la anterior). Requiere confirmación.",
    parametros: {
      type: "object",
      properties: {
        persona: { type: "string" },
        periodo: { type: "string", enum: ["DIA", "SEMANA", "MES"] },
        items: {
          type: "array",
          items: {
            type: "object",
            properties: { material: { type: "string" }, cantidad: { type: "number" } },
            required: ["material", "cantidad"],
          },
        },
      },
      required: ["persona", "periodo", "items"],
    },
    permisos: ["cuotas.fijar"],
  }),

  // ================= CATÁLOGO =================
  accion({
    nombre: "crear_servicio",
    descripcion: "Crea un servicio del catálogo con precio, área y receta de materiales (lo que consume una unidad). Requiere confirmación.",
    parametros: {
      type: "object",
      properties: {
        nombre: { type: "string" },
        precio: { type: "number" },
        area: { type: "string", enum: ETAPAS },
        descripcion: { type: "string" },
        receta: {
          type: "array",
          items: {
            type: "object",
            properties: { material: { type: "string" }, cantidad: { type: "number" } },
            required: ["material", "cantidad"],
          },
        },
      },
      required: ["nombre", "precio"],
    },
    permisos: ["catalogo.write"],
  }),
  accion({
    nombre: "editar_servicio",
    descripcion:
      "Edita un servicio del catálogo: nombre, precio, área, descripción, receta (reemplaza la receta completa) o activo=false para retirarlo. Requiere confirmación.",
    parametros: {
      type: "object",
      properties: {
        servicio: { type: "string", description: "Nombre actual" },
        nombre: { type: "string" },
        precio: { type: "number" },
        area: { type: "string", enum: ETAPAS },
        descripcion: { type: "string" },
        activo: { type: "boolean" },
        receta: {
          type: "array",
          items: {
            type: "object",
            properties: { material: { type: "string" }, cantidad: { type: "number" } },
            required: ["material", "cantidad"],
          },
        },
      },
      required: ["servicio"],
    },
    permisos: ["catalogo.write"],
  }),
  accion({
    nombre: "eliminar_servicio",
    descripcion: "Borra un servicio del catálogo (solo si ninguna orden lo usa; si no, desactívalo con editar_servicio). Requiere confirmación.",
    parametros: { type: "object", properties: { servicio: { type: "string" } }, required: ["servicio"] },
    permisos: ["catalogo.write"],
  }),

  // ================= COSTOS, PAGOS Y FICHAS =================
  accion({
    nombre: "agregar_costo_orden",
    descripcion:
      "Carga un costo a una orden (mano de obra, repuesto, tercero u otro). Si ya se pagó (pagado=true), además registra el gasto en caja. Requiere confirmación.",
    parametros: {
      type: "object",
      properties: {
        numero_o_placa: ordenRef,
        tipo: { type: "string", enum: ["MANO_OBRA", "REPUESTO", "TERCERO", "OTRO"] },
        concepto: { type: "string" },
        monto: { type: "number" },
        pagado: { type: "boolean" },
        metodo: { type: "string", enum: METODOS },
      },
      required: ["numero_o_placa", "tipo", "concepto", "monto", "pagado"],
    },
    permisos: ["finanzas.margen"],
  }),
  accion({
    nombre: "anular_costo_orden",
    descripcion: "Anula un costo cargado a una orden (por su concepto), con motivo. Requiere confirmación.",
    parametros: {
      type: "object",
      properties: { numero_o_placa: ordenRef, concepto: { type: "string" }, motivo: { type: "string" } },
      required: ["numero_o_placa", "concepto", "motivo"],
    },
    permisos: ["finanzas.margen"],
  }),
  accion({
    nombre: "eliminar_pago",
    descripcion: "Elimina un pago registrado por error en una orden (identifícalo por monto y, si hace falta, fecha AAAA-MM-DD). Requiere confirmación.",
    parametros: {
      type: "object",
      properties: { numero_o_placa: ordenRef, monto: { type: "number" }, fecha: { type: "string" } },
      required: ["numero_o_placa", "monto"],
    },
    permisos: ["pagos.write"],
  }),
  accion({
    nombre: "eliminar_cliente",
    descripcion: "Elimina un cliente (solo si no tiene vehículos ni órdenes). Requiere confirmación.",
    parametros: { type: "object", properties: { cliente: { type: "string" } }, required: ["cliente"] },
    permisos: ["clientes.write"],
  }),
  accion({
    nombre: "eliminar_vehiculo",
    descripcion: "Elimina un vehículo (solo si no tiene órdenes). Requiere confirmación.",
    parametros: { type: "object", properties: { placa: { type: "string" } }, required: ["placa"] },
    permisos: ["vehiculos.write"],
  }),
];
