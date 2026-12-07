import { defaultModuleRegistry, MODULE_KINDS } from '../core/moduleRegistry.js';

export function registerCoreManifests(registry = defaultModuleRegistry) {
  if (registry.manifests.size > 0) return registry;

  // Capa 1: Base (Kernel obligatorio)
  registry.register({
    id: 'base-auth',
    name: 'Autenticación, RBAC y Bases',
    kind: MODULE_KINDS.BASE,
    requires: [],
    routePrefixes: ['/api/auth', '/api/usuarios', '/api/grupos', '/api/permisos', '/api/databases'],
  });
  registry.register({
    id: 'base-config',
    name: 'Configuración y Parametría',
    kind: MODULE_KINDS.BASE,
    requires: ['base-auth'],
    routePrefixes: ['/api/config', '/api/custom-fields', '/api/uploads', '/api/notas', '/api/adjuntos'],
  });
  registry.register({
    id: 'base-tareas',
    name: 'Tareas Contextuales',
    kind: MODULE_KINDS.BASE,
    requires: ['base-auth'],
    routePrefixes: ['/api/tareas'],
  });
  registry.register({
    id: 'contactos',
    name: 'Contactos y Jurisdicciones',
    kind: MODULE_KINDS.BASE,
    requires: ['base-config'],
    routePrefixes: ['/api/contactos', '/api/jurisdicciones'],
  });

  // Capa 2: Módulos Operativos separados
  registry.register({
    id: 'inventario',
    name: 'Inventario, Catálogo y Stock',
    kind: MODULE_KINDS.CORE,
    requires: ['base-config'],
    routePrefixes: ['/api/productos', '/api/plantillas', '/api/ubicaciones', '/api/inventario', '/api/operaciones-stock', '/api/stock-quants'],
  });
  registry.register({
    id: 'tesoreria',
    name: 'Tesorería (Cajas, Bancos, Cobros y Pagos)',
    kind: MODULE_KINDS.CORE,
    requires: ['contactos'],
    routePrefixes: ['/api/tesoreria', '/api/cobros', '/api/pagos', '/api/cheques', '/api/imputaciones'],
  });
  registry.register({
    id: 'compras',
    name: 'Compras y Órdenes de Compra',
    kind: MODULE_KINDS.CORE,
    requires: ['contactos', 'inventario', 'tesoreria'],
    routePrefixes: ['/api/compras', '/api/ordenes-compra'],
  });
  registry.register({
    id: 'ventas',
    name: 'Ventas, Listas de Precios y Comisiones',
    kind: MODULE_KINDS.CORE,
    requires: ['contactos', 'inventario', 'tesoreria'],
    routePrefixes: ['/api/ventas', '/api/listas-precios', '/api/comisiones'],
  });
  registry.register({
    id: 'mrp',
    name: 'Producción (MRP / MES)',
    kind: MODULE_KINDS.APP,
    requires: ['inventario', 'compras'],
    routePrefixes: ['/api/recetas', '/api/pedidos', '/api/presupuestos', '/api/ordenes', '/api/etapas'],
  });

  // Capa 3: Apps Independientes y Canales
  registry.register({
    id: 'contabilidad',
    name: 'Contabilidad (Plan de Cuentas, Asientos y Activos)',
    kind: MODULE_KINDS.APP,
    requires: ['tesoreria'],
    routePrefixes: ['/api/asientos', '/api/contabilidad', '/api/activos-fijos'],
  });
  registry.register({
    id: 'afip',
    name: 'Localización Fiscal AFIP / ARCA',
    kind: MODULE_KINDS.APP,
    requires: ['ventas', 'compras', 'contabilidad'],
    routePrefixes: ['/api/fiscal', '/api/afip'],
  });
  registry.register({
    id: 'rrhh',
    name: 'RRHH y Nómina (LCT)',
    kind: MODULE_KINDS.APP,
    requires: ['contactos'],
    routePrefixes: ['/api/nomina', '/api/empleados'],
  });
  registry.register({
    id: 'pos',
    name: 'Punto de Venta (POS)',
    kind: MODULE_KINDS.APP,
    requires: ['ventas', 'inventario', 'tesoreria'],
    routePrefixes: ['/api/pos'],
  });
  registry.register({
    id: 'crm',
    name: 'CRM Pipeline y Outbox',
    kind: MODULE_KINDS.APP,
    requires: ['contactos', 'ventas', 'inventario'],
    routePrefixes: ['/api/crm'],
  });
  registry.register({
    id: 'etiquetas-spool',
    name: 'Etiquetas e Impresión Térmica',
    kind: MODULE_KINDS.APP,
    requires: ['inventario', 'ventas'],
    routePrefixes: ['/api/etiquetas', '/api/spool'],
  });
  registry.register({
    id: 'woocommerce',
    name: 'WooCommerce',
    kind: MODULE_KINDS.APP,
    requires: ['ventas', 'inventario', 'tesoreria'],
    routePrefixes: ['/api/woo'],
  });
  registry.register({
    id: 'mercadolibre',
    name: 'Mercado Libre (MLA)',
    kind: MODULE_KINDS.APP,
    requires: ['ventas', 'inventario', 'tesoreria'],
    routePrefixes: ['/api/meli'],
  });

  registry.validateGraph();
  return registry;
}
