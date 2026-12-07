import { hasActiveDatabase } from '../db.js';
import { ENV } from '../config/env.js';
import { runWithEmpresa } from '../core/empresaContext.js';
import { authSvc, handleDbRoutes, handlePublicAuthRoutes } from '../modules/base/index.js';
import { handlePublicFirmaRoutes } from '../modules/proyectos/index.js';
import { json, parseBody } from './http.js';
import { registerCoreManifests } from '../modules/manifests.js';
import { getEnabledModuleIdsForCurrentDb, toggleModuleForCurrentDb } from '../modules/moduleConfigService.js';
import { dispatchModuleRoutes } from '../modules/routeRegistry.js';

const moduleRegistry = registerCoreManifests();

export { json };

const ACL_RULES = [
  { prefixes: ['/api/permisos', '/api/grupos', '/api/usuarios'], read: 'sistema.usuarios', write: 'sistema.usuarios' },
  {
    prefixes: [
      '/api/categorias', '/api/unidades', '/api/variantes', '/api/puntos-venta',
      '/api/config/puntos-venta', '/api/config/empresas', '/api/config/smtp',
      '/api/secuencias', '/api/config/tipos-comprobante', '/api/empresa',
      '/api/etapas', '/api/importar', '/api/json/', '/api/impuestos',
      '/api/afip', '/api/custom-fields',
    ],
    write: 'sistema.config',
  },
  { exact: ['/api/afip/csr/download'], read: 'sistema.config', write: 'sistema.config' },
  {
    prefixes: ['/api/contactos'],
    read: ['comercial.ver', 'compras.ver', 'ventas.ver', 'produccion.ver', 'inventario.ver', 'tesoreria.ver', 'contabilidad.ver'],
    write: ['comercial.editar', 'compras.editar', 'ventas.editar'],
  },
  { prefixes: ['/api/compras'], read: ['comercial.ver', 'compras.ver'], write: ['comercial.editar', 'compras.editar'] },
  { prefixes: ['/api/spool/impresoras'], write: ['sistema.config', 'configuracion.editar'], denyCode: 'configuracion.editar' },
  {
    prefixes: ['/api/spool'],
    read: ['inventario.ver', 'produccion.ver', 'comercial.ver', 'configuracion.ver'],
    write: ['inventario.ver', 'produccion.ver', 'comercial.ver', 'configuracion.ver'],
    denyCode: 'comercial.ver',
  },
  { prefixes: ['/api/etiquetas/plantillas'], write: ['sistema.config', 'configuracion.editar', 'inventario.editar'], denyCode: 'configuracion.editar' },
  {
    prefixes: ['/api/etiquetas'],
    read: ['inventario.ver', 'produccion.ver', 'comercial.ver', 'configuracion.ver'],
    write: ['inventario.ver', 'produccion.ver', 'comercial.ver', 'configuracion.ver'],
    denyCode: 'inventario.ver',
  },
  { prefixes: ['/api/ventas', '/api/pos', '/api/crm'], read: ['comercial.ver', 'ventas.ver'], write: ['comercial.editar', 'ventas.editar'] },
  { prefixes: ['/api/woo/config'], read: 'sistema.config', write: 'sistema.config' },
  { prefixes: ['/api/woo'], read: ['comercial.ver', 'ventas.ver'], write: ['comercial.editar', 'ventas.editar'] },
  { prefixes: ['/api/meli/config', '/api/meli/oauth'], read: 'sistema.config', write: 'sistema.config' },
  { prefixes: ['/api/meli'], read: ['comercial.ver', 'ventas.ver'], write: ['comercial.editar', 'ventas.editar'] },
  {
    prefixes: ['/api/terminos-pago', '/api/metodos-pago', '/api/listas-precios', '/api/producto-proveedores'],
    read: ['comercial.ver', 'ventas.ver', 'compras.ver', 'inventario.ver', 'configuracion.ver'],
    write: ['comercial.editar', 'ventas.editar', 'compras.editar', 'configuracion.editar'],
  },
  { prefixes: ['/api/proyecto-documentos', '/api/firmas', '/api/clausulas', '/api/plantillas-doc', '/api/contratos'], read: 'proyectos.ver', write: ['proyectos.informes', 'proyectos.editar', 'comercial.editar', 'inventario.editar', 'rrhh.editar'] },
  { prefixes: ['/api/proyectos', '/api/proyecto-tiempos', '/api/proyecto-eventos', '/api/proyecto-hojas', '/api/proyecto-tableros', '/api/carpetas', '/api/archivos'], read: 'proyectos.ver', write: 'proyectos.editar' },
  { prefixes: ['/api/nomina'], read: ['rrhh.ver', 'contabilidad.ver'], write: ['rrhh.editar', 'contabilidad.editar'] },
  { prefixes: ['/api/contabilidad/'], read: 'contabilidad.ver', write: 'contabilidad.editar' },
  {
    exact: ['/api/fiscal/jurisdicciones', '/api/fiscal/sugerir-percepciones'],
    read: ['comercial.ver', 'ventas.ver', 'compras.ver', 'contabilidad.ver'],
    denyCode: 'contabilidad.ver',
  },
  { prefixes: ['/api/fiscal'], read: 'contabilidad.ver', write: 'contabilidad.editar' },
  {
    prefixes: [
      '/api/tesoreria/asientos', '/api/tesoreria/balance', '/api/tesoreria/libro-mayor',
      '/api/tesoreria/estado-resultados', '/api/tesoreria/plan-cuentas', '/api/tesoreria/diarios',
    ],
    read: 'contabilidad.ver',
    write: 'contabilidad.editar',
  },
  { prefixes: ['/api/tesoreria'], read: 'tesoreria.ver', write: 'tesoreria.editar' },
  {
    prefixes: [
      '/api/inventario', '/api/movimientos-stock', '/api/ubicaciones',
      '/api/stock-quants', '/api/remitos', '/api/lotes', '/api/operaciones-stock',
    ],
    read: 'inventario.ver',
    write: 'inventario.editar',
  },
  {
    prefixes: ['/api/productos', '/api/plantillas'],
    read: ['inventario.ver', 'produccion.ver', 'comercial.ver', 'compras.ver', 'ventas.ver'],
    write: 'inventario.editar',
  },
  {
    prefixes: [
      '/api/ordenes', '/api/orden-etapas', '/api/cronograma-compras', '/api/recetas',
      '/api/curva', '/api/presupuesto', '/api/pedidos', '/api/entregas',
      '/api/pendientes', '/api/costos',
    ],
    read: 'produccion.ver',
    write: 'produccion.editar',
  },
];

function checkAclPolicy(pathname, isWrite, user) {
  for (const rule of ACL_RULES) {
    const matched = (rule.exact && rule.exact.includes(pathname))
      || (rule.prefixes && rule.prefixes.some(p => pathname.startsWith(p)));
    if (!matched) continue;
    const reqPerm = isWrite ? rule.write : rule.read;
    if (!reqPerm) continue;
    const perms = Array.isArray(reqPerm) ? reqPerm : [reqPerm];
    if (perms.some(p => authSvc.hasPermission(user, p))) return null;
    return rule.denyCode || perms[0];
  }
  return null;
}

async function handleModuleConfigRoutes(req, res, pathname, user) {
  if (pathname === '/api/modules' && req.method === 'GET') {
    json(res, 200, { modules: moduleRegistry.listManifests(getEnabledModuleIdsForCurrentDb(moduleRegistry)) });
    return true;
  }
  const modToggleMatch = pathname.match(/^\/api\/modules\/([a-z0-9-]+)\/toggle$/);
  if (modToggleMatch && req.method === 'PUT') {
    if (!authSvc.hasPermission(user, 'sistema.config')) {
      json(res, 403, { error: 'Permiso denegado (sistema.config)' });
      return true;
    }
    try {
      const b = await parseBody(req);
      json(res, 200, toggleModuleForCurrentDb(modToggleMatch[1], Boolean(b.enabled), { cascade: Boolean(b.cascade) }, user, moduleRegistry));
    } catch (e) {
      json(res, 400, { error: e.message });
    }
    return true;
  }
  return false;
}

export async function handleApi(req, res, pathname) {
  if (await handleDbRoutes(req, res, pathname)) return;

  if (!hasActiveDatabase()) {
    if (pathname === '/api/auth/status' && req.method === 'GET') {
      return json(res, 200, { needs_db: true, needs_setup: false, demo_mode: ENV.DEMO_MODE });
    }
    if (pathname === '/api/auth/me' && req.method === 'GET') {
      return json(res, 401, { error: 'No hay base de datos activa', needs_db: true });
    }
    return json(res, 400, { error: 'No hay base de datos activa. Creá o seleccioná una instancia primero.' });
  }

  if (await handlePublicAuthRoutes(req, res, pathname)) return;
  if (await handlePublicFirmaRoutes(req, res, pathname)) return;

  const user = authSvc.getSessionUser(req);
  if (!user) {
    return json(res, 401, { error: 'Sesión expirada o no autenticado' });
  }

  return runWithEmpresa(user.empresa_id || 1, async () => {
    const deniedPerm = checkAclPolicy(pathname, req.method !== 'GET', user);
    if (deniedPerm) {
      return json(res, 403, { error: `Permiso denegado (${deniedPerm})` });
    }

    if (await handleModuleConfigRoutes(req, res, pathname, user)) return;

    const enabledSet = getEnabledModuleIdsForCurrentDb(moduleRegistry);
    for (const mod of moduleRegistry.manifests.values()) {
      if (mod.kind === 'app' && !enabledSet.has(mod.id) && mod.routePrefixes.some(p => pathname.startsWith(p))) {
        return json(res, 404, { error: `Módulo "${mod.name}" deshabilitado` });
      }
    }

    if (await dispatchModuleRoutes(req, res, pathname, user)) return;

    return json(res, 404, { error: 'Endpoint no encontrado' });
  });
}
