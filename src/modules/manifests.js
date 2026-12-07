import { defaultModuleRegistry, MODULE_KINDS } from '../core/moduleRegistry.js';
import { BASE_MODELS } from './base/models.js';
import { CONTACTOS_MODELS } from './contactos/models.js';
import { INVENTARIO_MODELS } from './inventario/models.js';
import { TESORERIA_MODELS } from './tesoreria/models.js';
import { COMPRAS_MODELS } from './compras/models.js';
import { VENTAS_MODELS } from './ventas/models.js';
import { MRP_MODELS } from './mrp/models.js';
import { CONTABILIDAD_MODELS } from './contabilidad/models.js';
import { AFIP_MODELS } from './afip/models.js';
import { RRHH_MODELS } from './rrhh/models.js';
import { POS_MODELS } from './pos/models.js';
import { CRM_MODELS } from './crm/models.js';
import { ETIQUETAS_MODELS } from './etiquetas/models.js';
import { WOO_MODELS } from './woocommerce/models.js';
import { MELI_MODELS } from './mercadolibre/models.js';
import { PROYECTOS_MODELS } from './proyectos/models.js';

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
    id: 'contactos',
    name: 'Contactos y Jurisdicciones',
    category: 'Base',
    description: 'Padrón único de clientes, proveedores, talleres productivos y jurisdicciones territoriales AR.',
    kind: MODULE_KINDS.BASE,
    requires: ['base-config'],
    models: CONTACTOS_MODELS,
    permissions: ['comercial.ver', 'comercial.editar'],
    routePrefixes: ['/api/contactos', '/api/jurisdicciones'],
  });

  // Capa 2: Módulos Operativos separados
  registry.register({
    id: 'proyectos',
    name: 'Proyectos y Productividad',
    category: 'Operación',
    description: 'Proyectos, hitos, tareas con subtareas y dependencias, partes de horas y Mi Día.',
    kind: MODULE_KINDS.APP,
    requires: ['base-auth', 'base-config', 'contactos'],
    models: PROYECTOS_MODELS,
    permissions: ['proyectos.ver', 'proyectos.editar', 'proyectos.informes'],
    routePrefixes: ['/api/proyectos', '/api/tareas', '/api/proyecto-tiempos', '/api/proyecto-eventos', '/api/proyecto-documentos', '/api/proyecto-hojas', '/api/proyecto-tableros', '/api/firmas', '/api/carpetas', '/api/clausulas', '/api/plantillas-doc', '/api/contratos', '/api/archivos'],
  });
  registry.register({
    id: 'inventario',
    name: 'Inventario, Catálogo y Stock',
    category: 'Operación',
    description: 'Plantillas, variantes, depósitos, lotes, movimientos de stock, remitos y proyección de existencias.',
    kind: MODULE_KINDS.CORE,
    requires: ['base-config'],
    models: INVENTARIO_MODELS,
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
    models: TESORERIA_MODELS,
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
    models: COMPRAS_MODELS,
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
    models: VENTAS_MODELS,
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
    models: MRP_MODELS,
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
    models: POS_MODELS,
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
    models: CRM_MODELS,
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
    models: ETIQUETAS_MODELS,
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
    models: WOO_MODELS,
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
    models: MELI_MODELS,
    permissions: ['comercial.ver', 'comercial.editar', 'sistema.config'],
    routePrefixes: ['/api/meli'],
  });

  registry.validateGraph();
  return registry;
}
