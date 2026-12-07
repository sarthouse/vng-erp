import { defaultModuleRegistry, MODULE_KINDS } from '../core/moduleRegistry.js';

export function registerCoreManifests(registry = defaultModuleRegistry) {
  if (registry.manifests.size > 0) return registry;

  // Capa 1: Apps Base (Kernel obligatorio)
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
    id: 'base-contactos',
    name: 'Contactos y Jurisdicciones',
    kind: MODULE_KINDS.BASE,
    requires: ['base-config'],
    routePrefixes: ['/api/contactos', '/api/jurisdicciones'],
  });
  registry.register({
    id: 'base-tareas',
    name: 'Tareas Contextuales',
    kind: MODULE_KINDS.BASE,
    requires: ['base-auth'],
    routePrefixes: ['/api/tareas'],
  });

  // Capa 2A: Núcleo Operativo (Activado por defecto, controlado por RBAC)
  registry.register({
    id: 'inventario',
    name: 'Inventario, Catálogo y Stock',
    kind: MODULE_KINDS.CORE,
    requires: ['base-config'],
    routePrefixes: ['/api/productos', '/api/plantillas', '/api/ubicaciones', '/api/inventario', '/api/operaciones-stock', '/api/stock-quants'],
  });
  registry.register({
    id: 'tesoreria',
    name: 'Tesorería Operativa',
    kind: MODULE_KINDS.CORE,
    requires: ['base-contactos'],
    routePrefixes: ['/api/tesoreria', '/api/cobros', '/api/pagos', '/api/cheques', '/api/imputaciones'],
  });
  registry.register({
    id: 'comercial',
    name: 'Compras, Ventas y Comisiones',
    kind: MODULE_KINDS.CORE,
    requires: ['inventario', 'tesoreria', 'base-contactos'],
    routePrefixes: ['/api/ventas', '/api/compras', '/api/ordenes-compra', '/api/listas-precios', '/api/comisiones'],
  });
  registry.register({
    id: 'produccion',
    name: 'Producción (MRP / MES)',
    kind: MODULE_KINDS.CORE,
    requires: ['inventario', 'comercial'],
    routePrefixes: ['/api/recetas', '/api/pedidos', '/api/presupuestos', '/api/ordenes', '/api/etapas'],
  });

  // Capa 2B: Apps Independientes (Activables por instancia / empresa)
  registry.register({
    id: 'rrhh',
    name: 'RRHH y Nómina (LCT)',
    kind: MODULE_KINDS.APP,
    requires: ['base-contactos'],
    routePrefixes: ['/api/nomina', '/api/empleados'],
  });
  registry.register({
    id: 'contable',
    name: 'Contabilidad y Fiscal AFIP',
    kind: MODULE_KINDS.APP,
    requires: ['comercial', 'tesoreria'],
    routePrefixes: ['/api/asientos', '/api/contabilidad', '/api/activos-fijos', '/api/fiscal', '/api/afip'],
  });
  registry.register({
    id: 'mercadolibre',
    name: 'Mercado Libre (MLA)',
    kind: MODULE_KINDS.APP,
    requires: ['comercial', 'inventario', 'tesoreria'],
    routePrefixes: ['/api/meli'],
  });
  registry.register({
    id: 'woocommerce',
    name: 'WooCommerce',
    kind: MODULE_KINDS.APP,
    requires: ['comercial', 'inventario', 'tesoreria'],
    routePrefixes: ['/api/woo'],
  });
  registry.register({
    id: 'pos',
    name: 'Punto de Venta (POS)',
    kind: MODULE_KINDS.APP,
    requires: ['comercial', 'inventario', 'tesoreria'],
    routePrefixes: ['/api/pos'],
  });
  registry.register({
    id: 'crm',
    name: 'CRM Pipeline y Outbox',
    kind: MODULE_KINDS.APP,
    requires: ['base-contactos', 'comercial', 'inventario'],
    routePrefixes: ['/api/crm'],
  });
  registry.register({
    id: 'etiquetas-spool',
    name: 'Etiquetas e Impresión Térmica',
    kind: MODULE_KINDS.APP,
    requires: ['inventario', 'comercial'],
    routePrefixes: ['/api/etiquetas', '/api/spool'],
  });

  registry.validateGraph();
  return registry;
}
