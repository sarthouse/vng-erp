import { registerBaseFrontend } from './base/index.js';
import { registerDashboardFrontend } from './dashboard/index.js';
import { registerContactosFrontend } from './contactos/index.js';
import { registerInventarioFrontend } from './inventario/index.js';
import { registerMrpFrontend } from './mrp/index.js';
import { registerComprasFrontend } from './compras/index.js';
import { registerVentasFrontend } from './ventas/index.js';
import { registerTesoreriaFrontend } from './tesoreria/index.js';
import { registerContabilidadFrontend } from './contabilidad/index.js';
import { registerAfipFrontend } from './afip/index.js';
import { registerRrhhFrontend } from './rrhh/index.js';
import { registerPosFrontend } from './pos/index.js';
import { registerCrmFrontend } from './crm/index.js';
import { registerProyectosFrontend } from './proyectos/index.js';
import { registerWoocommerceFrontend } from './woocommerce/index.js';
import { registerMercadolibreFrontend } from './mercadolibre/index.js';

export function registerFrontendModules(registry, addRoute, helpers = {}) {
  registerBaseFrontend(registry, addRoute, helpers);
  registerDashboardFrontend(registry, addRoute, helpers);
  registerContactosFrontend(registry, addRoute, helpers);
  registerInventarioFrontend(registry, addRoute, helpers);
  registerMrpFrontend(registry, addRoute, helpers);
  registerComprasFrontend(registry, addRoute, helpers);
  registerVentasFrontend(registry, addRoute, helpers);
  registerTesoreriaFrontend(registry, addRoute, helpers);
  registerContabilidadFrontend(registry, addRoute, helpers);
  registerAfipFrontend(registry, addRoute, helpers);
  registerRrhhFrontend(registry, addRoute, helpers);
  registerPosFrontend(registry, addRoute, helpers);
  registerCrmFrontend(registry, addRoute, helpers);
  registerProyectosFrontend(registry, addRoute, helpers);
  registerWoocommerceFrontend(registry, addRoute, helpers);
  registerMercadolibreFrontend(registry, addRoute, helpers);
  registry.register({ id: 'etiquetas-spool', label: 'Etiquetas e Impresión Térmica', kind: 'app' });
}
