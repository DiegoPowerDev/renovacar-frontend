// Contenido del tutorial: recorrido de bienvenida y manual de cada sección.
// Los "target" son selectores CSS; si el elemento no existe o no se ve (otra
// pantalla, móvil, sin permiso) el paso se muestra centrado igual.

export type PasoTour = {
  titulo: string;
  texto: string;
  /** selector o lista de selectores (se usa el primero visible) */
  target?: string | string[];
};

export type GuiaSeccion = {
  resumen: string;
  /** qué se hace en la sección, en frases cortas */
  tareas: string[];
  pasos: PasoTour[];
  consejo?: string;
};

const H1 = "main h1";
const KPIS = 'main div:has(> [data-tour="kpi"])';
const BUSCAR = "main input[placeholder]";
const TABLA = "main table";

export const GUIAS: Record<string, GuiaSeccion> = {
  Propietarios: {
    resumen: "El tablero de mando de Anderson y Jadhyra: taller, dinero, comercial, calidad y alertas en una sola pantalla.",
    tareas: [
      "Ver cuántos vehículos hay, cuántos están atrasados y cuántos por entregar",
      "Ver venta, cobrado, por cobrar y margen del mes (comparado con el mes anterior)",
      "Ver leads, diagnósticos, cotizaciones y nuevos vehículos del mes",
      "Revisar la calidad al primer control y los retrabajos",
      "Atender las alertas: atrasos, saldos, pagos a destajeros, stock, leads sin contactar",
    ],
    pasos: [
      { titulo: "Panel de propietarios", texto: "Responde en vivo las preguntas clave del negocio. Cambia entre este mes y el anterior arriba a la derecha.", target: H1 },
      { titulo: "Cada número lleva al detalle", texto: "Pulsa cualquier tarjeta para ir a la sección donde está el detalle: tablero, finanzas, registros, comercial o producción.", target: KPIS },
      { titulo: "Alertas", texto: "Lo que necesita atención ahora. Rojo es urgente; ámbar, para revisar. Pulsa una para ir a resolverla.", target: "main section:has(> div > p > svg)" },
    ],
    consejo: "Las flechas verdes o rojas comparan con el mes anterior.",
  },
  Dashboard: {
    resumen: "El resumen del taller en una sola pantalla: vehículos en proceso, avance por etapa, pendientes y lo último que pasó.",
    tareas: [
      "Ver cuántos vehículos hay en el taller y en qué etapa está cada uno",
      "Detectar órdenes atrasadas o con saldo pendiente",
      "Entrar a una orden con un clic para ver su detalle",
    ],
    pasos: [
      { titulo: "Resumen operativo", texto: "Todo lo que ves aquí se actualiza en vivo: si alguien aprueba una etapa o registra un pago, cambia al instante.", target: H1 },
      { titulo: "Indicadores", texto: "Los números clave del día. Algunas tarjetas se pueden pulsar para ir directo al detalle.", target: KPIS },
      { titulo: "Órdenes recientes", texto: "Abajo tienes las órdenes con su avance. Pulsa una fila para abrir la orden.", target: TABLA },
    ],
  },
  Tablero: {
    resumen: "Las órdenes activas ordenadas por la etapa en la que están, como un tablero de tarjetas.",
    tareas: [
      "Ver qué vehículos hay en cada etapa (recepción, cotización, planchado, pintura, calidad, pago…)",
      "Filtrar por área o buscar por placa, OT o cliente",
      "Ver solo lo que te toca aprobar con “Mis pendientes”",
      "Abrir una orden para aprobar su paso",
    ],
    pasos: [
      { titulo: "Tablero del taller", texto: "Cada tarjeta es un vehículo. Avanza de columna cuando se aprueba la etapa en la que está.", target: H1 },
      { titulo: "Resumen por etapa", texto: "Cuántos vehículos hay en cada etapa. Pulsa una etapa y el tablero se desplaza hasta esa columna.", target: '[data-tour="resumen-etapas"]' },
      { titulo: "Mis pendientes", texto: "Muestra solo las órdenes donde tú puedes aprobar el siguiente paso. El número te dice cuántas te esperan.", target: '[data-tour="mis-pendientes"]' },
      { titulo: "Columnas", texto: "Las más antiguas aparecen primero. Pulsa una tarjeta para abrir la orden completa.", target: '[data-tour="kanban"]' },
    ],
    consejo: "Desliza horizontalmente (o usa la barra de abajo) para ver todas las columnas.",
  },
  Visualizador: {
    resumen: "Una vista animada del taller: cada vehículo avanza por las estaciones a medida que se aprueban sus etapas. Ideal para una pantalla en el taller.",
    tareas: ["Ver de un vistazo dónde está cada vehículo", "Ver qué está por entregarse y lo entregado en la semana"],
    pasos: [
      { titulo: "Visualizador", texto: "Cada auto se mueve a la estación de la etapa en la que está. No hace falta tocar nada: se actualiza solo.", target: H1 },
      { titulo: "Contadores", texto: "Vehículos en taller, por entregar y entregados en los últimos 7 días.", target: KPIS },
    ],
  },
  Comercial: {
    resumen: "Los leads (personas interesadas) desde el primer contacto hasta que el vehículo ingresa al taller.",
    tareas: [
      "Registrar cada consulta que llega por Meta, WhatsApp, referidos, etc.",
      "Llamar o escribir por WhatsApp y dejar registro del contacto",
      "Agendar diagnóstico, registrar la cotización enviada y el seguimiento",
      "Marcar ganado o perdido (con motivo)",
      "Registrar el ingreso del vehículo directamente desde el lead",
      "Ver conversión por vendedor y por fuente, y el costo por lead",
    ],
    pasos: [
      { titulo: "Comercial", texto: "Aquí se trabaja cada lead hasta convertirlo en un vehículo en el taller.", target: H1 },
      { titulo: "Nuevo lead", texto: "Registra la consulta apenas llega: nombre, teléfono o placa y de dónde vino. Si ya existe un lead con ese teléfono o placa, te avisa.", target: '[data-tour="nuevo-lead"]' },
      { titulo: "Indicadores rápidos", texto: "Leads del periodo, los que siguen sin contactar (más de 24 h), lo cotizado en seguimiento y la conversión.", target: KPIS },
      { titulo: "Por etapa, lista e indicadores", texto: "Por etapa: tarjetas según en qué va cada cliente. Lista: tabla con filtros. Indicadores: resultados por vendedor y fuente, motivos de pérdida e inversión en publicidad.", target: '[data-tour="pestanas"]' },
    ],
    consejo: "Abre un lead para llamar o escribir por WhatsApp con un toque; al volver, registra qué se habló.",
  },
  Marketing: {
    resumen: "El contenido que se publica y la publicidad, medidos hasta los vehículos que llegaron al taller.",
    tareas: [
      "Registrar cada video, reel, foto o campaña publicada",
      "Actualizar vistas e interacciones cuando la plataforma tenga los datos",
      "Ver inversión, costo por lead, ROAS y vehículos ingresados por plataforma",
      "Revisar la actividad de cada persona: leads, contenidos, fichas y materiales",
    ],
    pasos: [
      { titulo: "Marketing", texto: "La pregunta clave no es cuántas vistas hubo, sino cuántos vehículos llegaron gracias a marketing.", target: H1 },
      { titulo: "Registrar contenido", texto: "Cada publicación con su tipo, plataforma y fecha. Luego vuelve a editarla para cargar vistas e interacciones.", target: '[data-tour="nuevo-contenido"]' },
      { titulo: "Pestañas", texto: "Resultados: KPI y tabla por plataforma. Contenidos: lo publicado. Actividad del equipo: lo que hizo cada persona en el periodo.", target: '[data-tour="pestanas"]' },
    ],
    consejo: "La inversión mensual en publicidad se registra en Comercial › Indicadores y aparece aquí automáticamente.",
  },
  Órdenes: {
    resumen: "Todas las órdenes de trabajo con su flujo completo: recepción, cotización, etapas, calidad, pagos y entrega.",
    tareas: [
      "Buscar una orden por placa, número o cliente",
      "Aprobar u observar cada paso del flujo con sus fotos",
      "Armar la cotización y cambiar su estado",
      "Registrar pagos parciales y ver el saldo",
      "Ver la producción y el margen de la orden",
      "Entregar el vehículo (solo cuando todo está aprobado y pagado)",
    ],
    pasos: [
      { titulo: "Órdenes de trabajo", texto: "Cada vehículo que ingresa genera una orden (OT). Aquí están todas, activas y entregadas.", target: H1 },
      { titulo: "Buscar", texto: "Escribe placa, número de OT o nombre del cliente para encontrarla rápido.", target: BUSCAR },
      { titulo: "Abrir una orden", texto: "Pulsa una orden para ver sus pestañas: Flujo, Resumen, Cotización, Pagos, Producción y Margen (según tus permisos).", target: TABLA },
    ],
    consejo: "Un paso solo se aprueba con sus evidencias; si algo está mal, usa “Observar” y explica por qué.",
  },
  Producción: {
    resumen: "Las etapas de cada vehículo: quién la trabaja, la revisión del jefe, los destajos y los retrabajos.",
    tareas: [
      "Asignar responsable a cada etapa (destajo o planilla)",
      "Revisar y aprobar o rechazar el trabajo terminado",
      "Valorizar y pagar destajos",
      "Registrar retrabajos y su costo",
    ],
    pasos: [
      { titulo: "Producción", texto: "El control del trabajo en el taller etapa por etapa.", target: H1 },
      { titulo: "Indicadores", texto: "Etapas en curso, por revisar, destajos pendientes y retrabajos.", target: KPIS },
    ],
    consejo: "En planilla puedes indicar horas y costo por hora; ese costo entra al margen de la orden.",
  },
  "Mis trabajos": {
    resumen: "Las etapas que tienes asignadas a tu nombre.",
    tareas: ["Ver qué vehículos y etapas te tocan", "Subir fotos de evidencia", "Marcar la etapa como terminada para que la revisen"],
    pasos: [
      { titulo: "Mis trabajos", texto: "Aquí aparece solo lo tuyo. Para terminar una etapa debes subir fotos del trabajo hecho.", target: H1 },
    ],
    consejo: "Si te rechazan una etapa, verás el motivo y volverá a tu lista.",
  },
  "Mis materiales": {
    resumen: "Lo que te entregó el almacén y lo que te queda de tu cuota.",
    tareas: ["Revisar los materiales que recibiste", "Ver cuánto te queda de cada material en tu cuota"],
    pasos: [{ titulo: "Mis materiales", texto: "Cada entrega queda registrada con fecha y quién te la dio.", target: H1 }],
  },
  Finanzas: {
    resumen: "Venta menos costos = margen, por cada vehículo y del periodo.",
    tareas: [
      "Ver la venta, los costos (materiales, destajos, planilla, reprocesos, otros) y el margen",
      "Detectar órdenes con margen menor al 25 % o con costos sin cotizar",
      "Abrir una orden para ver el detalle de su margen",
    ],
    pasos: [
      { titulo: "Finanzas", texto: "El periodo se cuenta por la fecha de ingreso del vehículo.", target: H1 },
      { titulo: "Resultados del periodo", texto: "Venta, costo, margen y lo cobrado. Debajo verás en qué se fue el costo.", target: KPIS },
      { titulo: "Por orden", texto: "Ordena por margen para ver primero las que dejan menos. Pulsa una para ver su detalle.", target: TABLA },
    ],
    consejo: "Rojo = pérdida, ámbar = margen bajo (menos de 25 %), verde = sano.",
  },
  Almacén: {
    resumen: "Stock de materiales, ingresos de mercadería y el consumo por servicio (recetas).",
    tareas: [
      "Ver el stock y las alertas de agotado, crítico o bajo",
      "Registrar el ingreso de mercadería con su costo",
      "Hacer ajustes de inventario",
      "Definir la receta de materiales de cada servicio (se descuenta sola)",
    ],
    pasos: [
      { titulo: "Almacén", texto: "Cada servicio descuenta automáticamente sus materiales según su receta.", target: H1 },
      { titulo: "Estado del stock", texto: "Cuántos materiales están agotados, en nivel crítico o bajo.", target: KPIS },
    ],
  },
  Personal: {
    resumen: "Entrega de materiales a los técnicos, con descuento automático del almacén y registro de quién entregó qué.",
    tareas: ["Entregar material a un técnico", "Ver el historial de entregas", "Definir la cuota de materiales de cada persona"],
    pasos: [{ titulo: "Personal y materiales", texto: "Todo lo que entregas aquí sale del almacén y queda en el historial del técnico.", target: H1 }],
  },
  Registros: {
    resumen: "Los vehículos que entran y salen, los movimientos de dinero y los saldos por cobrar.",
    tareas: ["Ver entradas y salidas por periodo", "Revisar la caja (ingresos y egresos)", "Ver quién debe y desde hace cuántos días"],
    pasos: [
      { titulo: "Registros", texto: "Elige el periodo arriba: hoy, 7 días, 30 días, este mes o todo.", target: H1 },
      { titulo: "Totales", texto: "Lo que entró, salió y lo pendiente de cobro en el periodo elegido.", target: KPIS },
    ],
  },
  Clientes: {
    resumen: "La base de clientes con sus datos de contacto y vehículos.",
    tareas: ["Buscar, crear o editar clientes", "Ver los vehículos de cada cliente"],
    pasos: [
      { titulo: "Clientes", texto: "Los clientes también se crean solos al registrar un vehículo nuevo.", target: H1 },
      { titulo: "Buscar", texto: "Por nombre, DNI/RUC o teléfono.", target: BUSCAR },
    ],
  },
  Vehículos: {
    resumen: "Todos los vehículos registrados, con su placa, datos y dueño.",
    tareas: ["Buscar por placa", "Editar los datos del vehículo o cambiar su cliente"],
    pasos: [
      { titulo: "Vehículos", texto: "Cada placa se registra una sola vez; sus ingresos al taller quedan en su historial.", target: H1 },
      { titulo: "Buscar", texto: "Escribe la placa o la marca.", target: BUSCAR },
    ],
  },
  Catálogo: {
    resumen: "Los servicios que ofrece el taller, con su precio y su receta de materiales.",
    tareas: ["Crear o editar servicios y precios", "Definir qué materiales consume cada servicio", "Desactivar servicios que ya no se ofrecen"],
    pasos: [{ titulo: "Catálogo de servicios", texto: "Estos servicios son los que se agregan en la cotización de cada orden.", target: H1 }],
  },
  Historial: {
    resumen: "El historial completo de un vehículo: todas sus órdenes, trabajos y pagos.",
    tareas: ["Buscar una placa y ver todo lo que se le hizo", "Ver lo facturado, cobrado y el saldo"],
    pasos: [
      { titulo: "Historial por placa", texto: "Útil cuando un cliente vuelve: ves qué se le hizo antes y cuánto pagó.", target: H1 },
      { titulo: "Buscar placa", texto: "Escribe la placa para ver su historial.", target: BUSCAR },
    ],
  },
  Auditoría: {
    resumen: "Quién cambió qué y cuándo, con el valor anterior y el nuevo. Nadie puede editar ni borrar este historial.",
    tareas: ["Revisar cambios de datos, pagos, materiales y cuentas", "Filtrar por persona, tipo o solo acciones sensibles"],
    pasos: [
      { titulo: "Auditoría", texto: "Cada cambio hecho a mano queda registrado aquí automáticamente.", target: H1 },
      { titulo: "Resumen", texto: "Cambios de hoy, acciones sensibles, eliminaciones y cuántas personas hicieron cambios.", target: KPIS },
    ],
    consejo: "Pulsa un registro para ver el antes y el después de cada campo.",
  },
  Perfil: {
    resumen: "Tus datos de cuenta.",
    tareas: ["Cambiar tu nombre", "Cambiar tu contraseña", "Ver tus roles"],
    pasos: [{ titulo: "Tu perfil", texto: "Aquí cambias tu nombre y tu contraseña. Los roles los asigna un administrador.", target: H1 }],
  },
  Superadmin: {
    resumen: "Cuentas, roles y accesos del sistema.",
    tareas: ["Crear cuentas y compartir sus datos de acceso", "Asignar roles y activar o desactivar cuentas", "Ver la matriz de permisos y el historial de cambios"],
    pasos: [
      { titulo: "Superadmin", texto: "Solo los superadministradores ven esta sección.", target: H1 },
      { titulo: "Cuentas", texto: "Totales de cuentas activas, inactivas y por rol.", target: KPIS },
    ],
    consejo: "La contraseña de una cuenta nueva se muestra una sola vez: compártela en ese momento.",
  },
};

/** Cómo avanza un vehículo por el taller (para el centro de ayuda). */
export const FLUJO_TALLER: { titulo: string; texto: string; hex: string }[] = [
  { titulo: "Registro", texto: "Placa, cliente, etapas que necesita y materiales. Se crea la orden.", hex: "#f59e0b" },
  { titulo: "Recepción", texto: "Fotos y estado del vehículo al ingresar.", hex: "#94a3b8" },
  { titulo: "Cotización", texto: "Servicios y precio; el cliente la aprueba.", hex: "#38bdf8" },
  { titulo: "Etapas", texto: "Desarmado, planchado, preparado, pintura, armado y pulido, según lo que necesite.", hex: "#a855f7" },
  { titulo: "Calidad", texto: "Inspección final antes de entregar.", hex: "#8b5cf6" },
  { titulo: "Pago", texto: "Pagos parciales hasta saldar.", hex: "#10b981" },
  { titulo: "Entrega", texto: "Solo cuando todo está aprobado y pagado.", hex: "#22c55e" },
];

export type ContextoBienvenida = {
  nombre: string;
  rol: string;
  secciones: string[];
  puedeRegistrar: boolean;
  /** el asistente con IA solo lo ve el superadmin */
  conAsistente?: boolean;
};

export function pasosBienvenida(c: ContextoBienvenida): PasoTour[] {
  const primerNombre = c.nombre.split(" ")[0] || c.nombre;
  const pasos: PasoTour[] = [
    {
      titulo: `¡Bienvenido, ${primerNombre}!`,
      texto: "Te mostramos en un minuto cómo moverte por Renova Car. Puedes saltarlo y volver a verlo cuando quieras desde el botón “?” de arriba a la derecha.",
    },
    {
      titulo: "Tu menú",
      texto: `Según tu rol (${c.rol}) tienes acceso a: ${c.secciones.join(", ")}. “Operación” es el día a día del taller; “Gestión”, la administración.`,
      target: ['[data-tour="nav"]', '[data-tour="menu-movil"]'],
    },
  ];
  if (c.puedeRegistrar)
    pasos.push({
      titulo: "Registrar vehículo",
      texto: "Cada ingreso empieza aquí: placa, cliente, etapas (planchado, pintura o ambas), piezas y materiales. Al terminar se crea la orden de trabajo.",
      target: ['[data-tour="registrar"]', '[data-tour="menu-movil"]'],
    });
  pasos.push(
    {
      titulo: "Área de trabajo",
      texto: "Aquí se abre la sección elegida. Todo está en vivo: lo que hacen tus compañeros aparece al instante, sin recargar.",
      target: "main h1",
    },
    ...(c.conAsistente
      ? [
          {
            titulo: "Asistente con IA",
            texto: "Pregúntale cosas como “¿qué autos están en pintura?” o pídele que haga cualquier cosa de la plataforma por ti, incluso gestionar cuentas y roles; siempre te pide confirmación antes de cambiar datos. Atajo: Ctrl + J.",
            target: '[data-tour="asistente"]',
          },
        ]
      : []),
    {
      titulo: "Tu cuenta",
      texto: "Pulsa tu nombre para ir a tu perfil (nombre y contraseña). El botón de al lado cierra la sesión.",
      target: ['[data-tour="usuario"]', '[data-tour="menu-movil"]'],
    },
    {
      titulo: "¿Dudas? Aquí",
      texto: "El centro de ayuda tiene el manual de cada sección, el recorrido de la pantalla donde estés y cómo avanza un vehículo por el taller.",
      target: '[data-tour="ayuda"]',
    },
  );
  return pasos;
}
