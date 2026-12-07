import { defaultModuleRegistry, MODULE_KINDS } from '../core/moduleRegistry.js';
import { RRHH_MODELS } from './rrhh/models.js';
import { CONTABILIDAD_MODELS } from './contabilidad/models.js';
import { AFIP_MODELS } from './afip/models.js';

export function registerCoreManifests(registry = defaultModuleRegistry) {
  if (registry.manifests.size > 0) return registry;

  // Capa 1: Base (Kernel obligatorio)
  registry.register({
    id: 'base-auth',
    name: 'Autenticación, RBAC y Bases',
    category: 'Base',
    description: 'Usuarios, grupos de permisos, sesiones HMAC, multiempresa y gestión/sandbox de bases SQLite.',
    kind: MODULE_KINDS.BASE,
    requires: [],
    tables: ['usuarios', 'grupos', 'sesiones', 'password_resets', 'empresas', 'usuario_empresas'],
    permissions: ['sistema.config'],
    routePrefixes: ['/api/auth', '/api/usuarios', '/api/grupos', '/api/permisos', '/api/databases'],
  });
  registry.register({
    id: 'base-config',
    name: 'Configuración y Parametría',
    category: 'Base',
    description: 'Ajustes generales de empresa, uploads, SMTP, secuencias documentales, notas y campos personalizados.',
    kind: MODULE_KINDS.BASE,
    requires: ['base-auth'],
    tables: ['empresa_config', 'secuencias', 'custom_field_defs', 'notas_internas', 'adjuntos'],
    permissions: ['sistema.config'],
    routePrefixes: ['/api/config', '/api/custom-fields', '/api/uploads', '/api/notas', '/api/adjuntos'],
  });
  registry.register({
    id: 'base-tareas',
    name: 'Tareas Contextuales',
    category: 'Base',
    description: 'Seguimiento de tareas vinculadas a pedidos, órdenes, contactos o comprobantes.',
    kind: MODULE_KINDS.BASE,
    requires: ['base-auth'],
    tables: ['tareas'],
    routePrefixes: ['/api/tareas'],
  });
  registry.register({
    id: 'contactos',
    name: 'Contactos y Jurisdicciones',
    category: 'Base',
    description: 'Padrón único de clientes, proveedores, talleres productivos y jurisdicciones territoriales AR.',
    kind: MODULE_KINDS.BASE,
    requires: ['base-config'],
    tables: ['contactos', 'jurisdicciones'],
    permissions: ['comercial.ver', 'comercial.editar'],
    routePrefixes: ['/api/contactos', '/api/jurisdicciones'],
  });

  // Capa 2: Módulos Operativos separados
  registry.register({
    id: 'inventario',
    name: 'Inventario, Catálogo y Stock',
    category: 'Operación',
    description: 'Plantillas, variantes, depósitos, lotes, movimientos de stock, remitos y proyección de existencias.',
    kind: MODULE_KINDS.CORE,
    requires: ['base-config'],
    tables: ['categorias', 'unidades_medida', 'variantes', 'producto_plantillas', 'productos', 'producto_variantes', 'ubicaciones', 'lotes', 'stock_quants', 'movimientos_stock', 'operaciones_stock', 'operacion_stock_lineas'],
    permissions: ['inventario.ver', 'inventario.editar'],
    routePrefixes: ['/api/productos', '/api/plantillas', '/api/ubicaciones', '/api/inventario', '/api/operaciones-stock', '/api/stock-quants'],
  });
  registry.register({
    id: 'tesoreria',
    name: 'Tesorería (Cajas, Bancos, Cobros y Pagos)',
    category: 'Finanzas y Fiscal',
    description: 'Cajas, bancos, cobros, pagos, cartera de cheques, flujo de caja e imputaciones de cuenta corriente.',
    kind: MODULE_KINDS.CORE,
    requires: ['contactos'],
    tables: ['cuentas', 'diarios', 'pagos', 'pago_lineas', 'cobros', 'cobro_lineas', 'cheques', 'imputaciones', 'flujo_proyecciones', 'cotizaciones_moneda'],
    permissions: ['tesoreria.ver', 'tesoreria.editar'],
    routePrefixes: ['/api/tesoreria', '/api/cobros', '/api/pagos', '/api/cheques', '/api/imputaciones'],
  });
  registry.register({
    id: 'compras',
    name: 'Compras y Órdenes de Compra',
    category: 'Operación',
    description: 'Órdenes de compra, facturas/NC/ND de proveedores, abastecimiento y recepción de mercadería.',
    kind: MODULE_KINDS.CORE,
    requires: ['contactos', 'inventario', 'tesoreria'],
    tables: ['compras', 'compra_lineas', 'compra_impuestos', 'ordenes_compra', 'ordenes_compra_lineas', 'producto_proveedores'],
    permissions: ['comercial.ver', 'comercial.editar'],
    routePrefixes: ['/api/compras', '/api/ordenes-compra'],
  });
  registry.register({
    id: 'ventas',
    name: 'Ventas, Listas de Precios y Comisiones',
    category: 'Operación',
    description: 'Facturación, presupuestos, NC/ND, listas de precios, condiciones comerciales y comisiones.',
    kind: MODULE_KINDS.CORE,
    requires: ['contactos', 'inventario', 'tesoreria'],
    tables: ['ventas', 'venta_lineas', 'venta_impuestos', 'listas_precios', 'lista_precio_items', 'terminos_pago', 'metodos_pago', 'metodos_envio', 'cupones', 'recargos_pago', 'impuestos_config', 'plantilla_impuestos', 'tipos_comprobante', 'puntos_venta', 'punto_venta_cais'],
    permissions: ['comercial.ver', 'comercial.editar'],
    routePrefixes: ['/api/ventas', '/api/listas-precios', '/api/comisiones'],
  });
  registry.register({
    id: 'mrp',
    name: 'Producción (MRP / MES)',
    category: 'Operación',
    description: 'Recetas/BOM, etapas, talleres externos, pedidos a medida y órdenes de producción.',
    kind: MODULE_KINDS.APP,
    requires: ['inventario', 'compras'],
    tables: ['etapas_config', 'recetas', 'receta_etapas', 'receta_lineas', 'pedidos', 'pedido_lineas', 'presupuestos', 'ordenes_produccion', 'orden_lineas', 'orden_etapas'],
    permissions: ['produccion.ver', 'produccion.editar'],
    routePrefixes: ['/api/recetas', '/api/pedidos', '/api/presupuestos', '/api/ordenes', '/api/etapas'],
  });

  // Capa 3: Apps Independientes y Canales
  registry.register({
    id: 'contabilidad',
    name: 'Contabilidad (Plan de Cuentas, Asientos y Activos)',
    category: 'Finanzas y Fiscal',
    description: 'Plan de cuentas, Libro Diario/Mayor, balance, conciliación bancaria, cierre de ejercicio y activos fijos.',
    kind: MODULE_KINDS.APP,
    requires: ['tesoreria'],
    models: CONTABILIDAD_MODELS,
    permissions: ['contabilidad.ver', 'contabilidad.editar'],
    routePrefixes: ['/api/asientos', '/api/contabilidad', '/api/activos-fijos'],
  });
  registry.register({
    id: 'afip',
    name: 'Localización Fiscal AFIP / ARCA',
    category: 'Finanzas y Fiscal',
    description: 'Facturación electrónica WSAA/WSFEv1/WSCDC, Libro IVA Digital, padrón IIBB y retenciones SICORE/SIFERE.',
    kind: MODULE_KINDS.APP,
    requires: ['ventas', 'compras', 'contabilidad'],
    models: AFIP_MODELS,
    permissions: ['contabilidad.ver', 'contabilidad.editar', 'sistema.config'],
    routePrefixes: ['/api/fiscal', '/api/afip'],
  });
  registry.register({
    id: 'rrhh',
    name: 'RRHH y Nómina (LCT)',
    category: 'RRHH',
    description: 'Legajos de empleados, contratos, vacaciones/licencias, liquidación de sueldos, F.931, LSD y recibos.',
    kind: MODULE_KINDS.APP,
    requires: ['contactos'],
    models: RRHH_MODELS,
    permissions: ['rrhh.ver', 'rrhh.editar'],
    routePrefixes: ['/api/nomina', '/api/empleados'],
  });
  registry.register({
    id: 'pos',
    name: 'Punto de Venta (POS)',
    category: 'Canales y Extensiones',
    description: 'Cajas de mostrador, apertura/cierre con arqueo, venta rápida y emisión de tickets.',
    kind: MODULE_KINDS.APP,
    requires: ['ventas', 'inventario', 'tesoreria'],
    tables: ['caja_sesiones', 'caja_movimientos'],
    permissions: ['comercial.ver', 'comercial.editar'],
    routePrefixes: ['/api/pos'],
  });
  registry.register({
    id: 'crm',
    name: 'CRM Pipeline y Outbox',
    category: 'Canales y Extensiones',
    description: 'Embudo de oportunidades, lista de espera por reposición de stock, analíticas RFM y outbox de mensajería.',
    kind: MODULE_KINDS.APP,
    requires: ['contactos', 'ventas', 'inventario'],
    tables: ['crm_oportunidades', 'crm_interacciones', 'crm_lista_espera_stock', 'crm_canales_config', 'crm_outbox'],
    permissions: ['comercial.ver', 'comercial.editar'],
    routePrefixes: ['/api/crm'],
  });
  registry.register({
    id: 'etiquetas-spool',
    name: 'Etiquetas e Impresión Térmica',
    category: 'Canales y Extensiones',
    description: 'Diseñador de etiquetas (ZPL, TSPL, PDF) y cola de impresión para impresoras térmicas.',
    kind: MODULE_KINDS.APP,
    requires: ['inventario', 'ventas'],
    tables: ['impresoras_config', 'etiqueta_plantillas', 'print_jobs'],
    permissions: ['inventario.ver', 'sistema.config'],
    routePrefixes: ['/api/etiquetas', '/api/spool'],
  });
  registry.register({
    id: 'woocommerce',
    name: 'WooCommerce',
    category: 'Canales y Extensiones',
    description: 'Sincronización bidireccional de catálogo, stock, precios, clientes y pedidos con WooCommerce.',
    kind: MODULE_KINDS.APP,
    requires: ['ventas', 'inventario', 'tesoreria'],
    tables: ['woo_config', 'woo_clientes', 'woo_productos', 'woo_pedidos', 'woo_cupones', 'woo_metodos_envio', 'woo_sync_logs'],
    permissions: ['comercial.ver', 'comercial.editar', 'sistema.config'],
    routePrefixes: ['/api/woo'],
  });
  registry.register({
    id: 'mercadolibre',
    name: 'Mercado Libre (MLA)',
    category: 'Canales y Extensiones',
    description: 'Conexión OAuth, publicaciones, simulador de cargos, órdenes con billing_info y stock/precios.',
    kind: MODULE_KINDS.APP,
    requires: ['ventas', 'inventario', 'tesoreria'],
    tables: ['meli_config', 'meli_publicaciones', 'meli_ordenes', 'meli_sync_logs'],
    permissions: ['comercial.ver', 'comercial.editar', 'sistema.config'],
    routePrefixes: ['/api/meli'],
  });

  registry.validateGraph();
  return registry;
}
