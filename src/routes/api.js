import { hasActiveDatabase } from '../db.js';
import { ENV } from '../config/env.js';
import { runWithEmpresa } from '../core/empresaContext.js';
import * as authSvc from '../services/auth/authService.js';
import { json, parseBody } from './http.js';
import { registerCoreManifests } from '../modules/manifests.js';
import { getEnabledModuleIdsForCurrentDb, toggleModuleForCurrentDb } from '../modules/moduleConfigService.js';

const moduleRegistry = registerCoreManifests();
import { getConfig, resolveRemitoCaiPayload, resolveVentaCaiPayload } from '../services/config/configService.js';
import { generateRemitoPdf } from '../services/print/remitoPdfService.js';
import { generateVentaPdf } from '../services/print/ventaPdfService.js';
import { generatePresupuestoPdf } from '../services/print/presupuestoPdfService.js';
import { generateOrdenPdf } from '../services/print/ordenPdfService.js';
import { generateCuentaCorrientePdf } from '../services/print/cuentaCorrientePdfService.js';
import { generateExistenciasPdf } from '../services/print/existenciasPdfService.js';
import { generateTesoreriaPdf } from '../services/print/tesoreriaPdfService.js';
import { handlePublicAuthRoutes, handleAdminAuthRoutes } from './authRoutes.js';
import { handleDbRoutes } from './dbRoutes.js';
import { handleMetaRoutes } from './metaRoutes.js';
import { handleConfigRoutes } from './configRoutes.js';
import { handleInventarioRoutes } from './inventarioRoutes.js';
import { handleProduccionRoutes } from './produccionRoutes.js';
import { handleComprasRoutes } from './comprasRoutes.js';
import { handleVentasRoutes } from './ventasRoutes.js';
import { handleTesoreriaRoutes } from './tesoreriaRoutes.js';
import { handleContactosRoutes } from './contactosRoutes.js';
import { handleFiscalRoutes } from './fiscalRoutes.js';
import { handleNominaRoutes } from './nominaRoutes.js';
import { handleTareaRoutes } from './tareaRoutes.js';
import { handleWooRoutes } from './wooRoutes.js';
import { handleMeliRoutes } from './meliRoutes.js';
import { handlePosRoutes } from './posRoutes.js';
import { handleLabelRoutes } from './labelRoutes.js';
import { handleSpoolRoutes } from './spoolRoutes.js';
import { handleCrmRoutes } from './crmRoutes.js';

export { json };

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

  // --- GATE DE SESIÓN Y PERMISOS ---
  const user = authSvc.getSessionUser(req);
  if (!user) {
    return json(res, 401, { error: 'Sesión expirada o no autenticado' });
  }
  return runWithEmpresa(user.empresa_id || 1, async () => {
  const deny = (perm) => {
    if (!authSvc.hasPermission(user, perm)) {
      json(res, 403, { error: `Permiso denegado (${perm})` });
      return true;
    }
    return false;
  };
  const hasAny = (perms) => perms.some(p => authSvc.hasPermission(user, p));
  const isWrite = req.method !== 'GET';
  if ((pathname.startsWith('/api/permisos') || pathname.startsWith('/api/grupos') || pathname.startsWith('/api/usuarios')) && deny('sistema.usuarios')) return;
  if (isWrite && (pathname.startsWith('/api/categorias') || pathname.startsWith('/api/unidades') || pathname.startsWith('/api/variantes') || pathname.startsWith('/api/puntos-venta') || pathname.startsWith('/api/config/puntos-venta') || pathname.startsWith('/api/config/empresas') || pathname.startsWith('/api/config/smtp') || pathname.startsWith('/api/secuencias') || pathname.startsWith('/api/config/tipos-comprobante') || pathname.startsWith('/api/empresa') || pathname.startsWith('/api/etapas') || pathname.startsWith('/api/importar') || pathname.startsWith('/api/json/') || pathname.startsWith('/api/impuestos') || pathname.startsWith('/api/afip') || pathname.startsWith('/api/custom-fields')) && deny('sistema.config')) return;
  if (pathname === '/api/afip/csr/download' && deny('sistema.config')) return;
  if (pathname.startsWith('/api/contactos')) {
    if (isWrite) {
      if (!hasAny(['comercial.editar', 'compras.editar', 'ventas.editar'])) {
        if (deny('comercial.editar')) return;
      }
    } else if (!hasAny(['comercial.ver', 'compras.ver', 'ventas.ver', 'produccion.ver', 'inventario.ver', 'tesoreria.ver', 'contabilidad.ver'])) {
      if (deny('comercial.ver')) return;
    }
  }
  if (pathname.startsWith('/api/compras')) {
    if (!hasAny(isWrite ? ['comercial.editar', 'compras.editar'] : ['comercial.ver', 'compras.ver'])) {
      if (deny(isWrite ? 'comercial.editar' : 'comercial.ver')) return;
    }
  }
  if (pathname.startsWith('/api/spool/impresoras') && isWrite) {
    if (!hasAny(['sistema.config', 'configuracion.editar'])) {
      if (deny('configuracion.editar')) return;
    }
  } else if (pathname.startsWith('/api/spool')) {
    if (!hasAny(['inventario.ver', 'produccion.ver', 'comercial.ver', 'configuracion.ver'])) {
      if (deny('comercial.ver')) return;
    }
  }
  if (pathname.startsWith('/api/etiquetas/plantillas') && isWrite) {
    if (!hasAny(['sistema.config', 'configuracion.editar', 'inventario.editar'])) {
      if (deny('configuracion.editar')) return;
    }
  } else if (pathname.startsWith('/api/etiquetas')) {
    if (!hasAny(['inventario.ver', 'produccion.ver', 'comercial.ver', 'configuracion.ver'])) {
      if (deny('inventario.ver')) return;
    }
  }
  if (pathname.startsWith('/api/ventas') || pathname.startsWith('/api/pos') || pathname.startsWith('/api/crm')) {
    if (!hasAny(isWrite ? ['comercial.editar', 'ventas.editar'] : ['comercial.ver', 'ventas.ver'])) {
      if (deny(isWrite ? 'comercial.editar' : 'comercial.ver')) return;
    }
  }
  if (pathname.startsWith('/api/woo/config')) {
    if (deny('sistema.config')) return;
  } else if (pathname.startsWith('/api/woo')) {
    if (!hasAny(isWrite ? ['comercial.editar', 'ventas.editar'] : ['comercial.ver', 'ventas.ver'])) {
      if (deny(isWrite ? 'comercial.editar' : 'comercial.ver')) return;
    }
  }
  if (pathname.startsWith('/api/meli/config') || pathname.startsWith('/api/meli/oauth')) {
    if (deny('sistema.config')) return;
  } else if (pathname.startsWith('/api/meli')) {
    if (!hasAny(isWrite ? ['comercial.editar', 'ventas.editar'] : ['comercial.ver', 'ventas.ver'])) {
      if (deny(isWrite ? 'comercial.editar' : 'comercial.ver')) return;
    }
  }
  if (
    pathname.startsWith('/api/terminos-pago') ||
    pathname.startsWith('/api/metodos-pago') ||
    pathname.startsWith('/api/listas-precios') ||
    pathname.startsWith('/api/producto-proveedores')
  ) {
    if (!hasAny(isWrite
      ? ['comercial.editar', 'ventas.editar', 'compras.editar', 'configuracion.editar']
      : ['comercial.ver', 'ventas.ver', 'compras.ver', 'inventario.ver', 'configuracion.ver'])) {
      if (deny(isWrite ? 'comercial.editar' : 'comercial.ver')) return;
    }
  }
  if (pathname.startsWith('/api/nomina')) {
    if (!hasAny(isWrite ? ['rrhh.editar', 'contabilidad.editar'] : ['rrhh.ver', 'contabilidad.ver'])) {
      if (deny(isWrite ? 'rrhh.editar' : 'rrhh.ver')) return;
    }
  }
  if (pathname.startsWith('/api/contabilidad/')) {
    if (deny(isWrite ? 'contabilidad.editar' : 'contabilidad.ver')) return;
  }
  if (pathname.startsWith('/api/fiscal')) {
    if (pathname === '/api/fiscal/jurisdicciones' || pathname === '/api/fiscal/sugerir-percepciones') {
      if (!hasAny(['comercial.ver', 'ventas.ver', 'compras.ver', 'contabilidad.ver'])) {
        if (deny('contabilidad.ver')) return;
      }
    } else if (deny(isWrite ? 'contabilidad.editar' : 'contabilidad.ver')) {
      return;
    }
  }
  if (
    pathname.startsWith('/api/tesoreria/asientos') ||
    pathname.startsWith('/api/tesoreria/balance') ||
    pathname.startsWith('/api/tesoreria/libro-mayor') ||
    pathname.startsWith('/api/tesoreria/estado-resultados') ||
    pathname.startsWith('/api/tesoreria/plan-cuentas') ||
    pathname.startsWith('/api/tesoreria/diarios')
  ) {
    if (deny(isWrite ? 'contabilidad.editar' : 'contabilidad.ver')) return;
  } else if (pathname.startsWith('/api/tesoreria')) {
    if (deny(isWrite ? 'tesoreria.editar' : 'tesoreria.ver')) return;
  }
  if (pathname.startsWith('/api/inventario') || pathname.startsWith('/api/movimientos-stock') || pathname.startsWith('/api/ubicaciones') || pathname.startsWith('/api/stock-quants') || pathname.startsWith('/api/remitos') || pathname.startsWith('/api/lotes') || pathname.startsWith('/api/operaciones-stock')) {
    if (deny(isWrite ? 'inventario.editar' : 'inventario.ver')) return;
  }
  if (pathname.startsWith('/api/productos') || pathname.startsWith('/api/plantillas')) {
    if (isWrite) {
      if (deny('inventario.editar')) return;
    } else if (!hasAny(['inventario.ver', 'produccion.ver', 'comercial.ver', 'compras.ver', 'ventas.ver'])) {
      if (deny('inventario.ver')) return;
    }
  }
  if (
    pathname.startsWith('/api/ordenes') ||
    pathname.startsWith('/api/orden-etapas') ||
    pathname.startsWith('/api/cronograma-compras') ||
    pathname.startsWith('/api/recetas') ||
    pathname.startsWith('/api/curva') ||
    pathname.startsWith('/api/presupuesto') ||
    pathname.startsWith('/api/pedidos') ||
    pathname.startsWith('/api/entregas') ||
    pathname.startsWith('/api/pendientes') ||
    pathname.startsWith('/api/costos')
  ) {
    if (deny(isWrite ? 'produccion.editar' : 'produccion.ver')) return;
  }

  if (pathname === '/api/modules' && req.method === 'GET') {
    return json(res, 200, { modules: moduleRegistry.listManifests(getEnabledModuleIdsForCurrentDb(moduleRegistry)) });
  }
  const modToggleMatch = pathname.match(/^\/api\/modules\/([a-z0-9-]+)\/toggle$/);
  if (modToggleMatch && req.method === 'PUT') {
    if (deny('sistema.config')) return;
    try {
      const b = await parseBody(req);
      const resToggle = toggleModuleForCurrentDb(modToggleMatch[1], Boolean(b.enabled), { cascade: Boolean(b.cascade) }, user, moduleRegistry);
      return json(res, 200, resToggle);
    } catch (e) {
      return json(res, 400, { error: e.message });
    }
  }

  const enabledSet = getEnabledModuleIdsForCurrentDb(moduleRegistry);
  for (const mod of moduleRegistry.manifests.values()) {
    if (mod.kind === 'app' && !enabledSet.has(mod.id) && mod.routePrefixes.some(p => pathname.startsWith(p))) {
      return json(res, 404, { error: `Módulo "${mod.name}" deshabilitado` });
    }
  }

  const handlePdfPrint = async (generatorFn, getFilename) => {
    try {
      const body = await parseBody(req);
      const emp = body.empresa || getConfig()?.empresa || {};
      const pdfBuf = generatorFn(body, emp);
      const safeName = String(getFilename(body) || 'documento').replace(/[^a-zA-Z0-9_.-]+/g, '_');
      res.writeHead(200, {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `inline; filename="${safeName}"`,
        'Content-Length': pdfBuf.length,
        'Cache-Control': 'no-store',
      });
      res.end(pdfBuf);
    } catch (e) {
      json(res, 400, { error: e.message });
    }
  };

  if (pathname === '/api/print/remito-pdf' && req.method === 'POST') {
    await handlePdfPrint((b, emp) => generateRemitoPdf(resolveRemitoCaiPayload(b), emp), b => `Remito_${b.numero || 'remito'}.pdf`);
    return;
  }
  if (pathname === '/api/print/venta-pdf' && req.method === 'POST') {
    await handlePdfPrint((b, emp) => generateVentaPdf(resolveVentaCaiPayload(b), emp), b => `Comprobante_${b.venta?.numero || b.venta?.id || 'comprobante'}.pdf`);
    return;
  }
  if (pathname === '/api/print/presupuesto-pdf' && req.method === 'POST') {
    await handlePdfPrint((b, emp) => generatePresupuestoPdf(b.presupuesto || b, emp), b => `Presupuesto_${b.presupuesto?.id || b.id || 'presupuesto'}.pdf`);
    return;
  }
  if (pathname === '/api/print/orden-pdf' && req.method === 'POST') {
    await handlePdfPrint(generateOrdenPdf, b => `Orden_${b.orden?.codigo || b.codigo || b.id || 'orden'}.pdf`);
    return;
  }
  if (pathname === '/api/print/cuenta-corriente-pdf' && req.method === 'POST') {
    await handlePdfPrint(generateCuentaCorrientePdf, b => `CuentaCorriente_${b.contacto?.nombre || b.contacto?.id || 'contacto'}.pdf`);
    return;
  }
  if (pathname === '/api/print/existencias-pdf' && req.method === 'POST') {
    await handlePdfPrint(generateExistenciasPdf, () => `Existencias_${new Date().toISOString().slice(0, 10)}.pdf`);
    return;
  }
  if (pathname === '/api/print/tesoreria-pdf' && req.method === 'POST') {
    await handlePdfPrint(generateTesoreriaPdf, b => `${b.letra || 'TES'}_${b.doc?.numero || b.doc?.id || 'comprobante'}.pdf`);
    return;
  }

  if (await handleAdminAuthRoutes(req, res, pathname)) return;
  if (await handleMetaRoutes(req, res, pathname, user)) return;
  if (await handleConfigRoutes(req, res, pathname, user)) return;
  if (await handleInventarioRoutes(req, res, pathname, user)) return;
  if (await handleProduccionRoutes(req, res, pathname, user)) return;
  if (await handleComprasRoutes(req, res, pathname, user)) return;
  if (await handleVentasRoutes(req, res, pathname, user)) return;
  if (await handleTesoreriaRoutes(req, res, pathname, user)) return;
  if (await handleContactosRoutes(req, res, pathname)) return;
  if (await handleFiscalRoutes(req, res, pathname, user)) return;
  if (await handleNominaRoutes(req, res, pathname, user)) return;
  if (await handleTareaRoutes(req, res, pathname, user)) return;
  if (await handleWooRoutes(req, res, pathname, user)) return;
  if (await handleMeliRoutes(req, res, pathname, user)) return;
  if (await handlePosRoutes(req, res, pathname, user)) return;
  if (await handleLabelRoutes(req, res, pathname, user)) return;
  if (await handleSpoolRoutes(req, res, pathname, user)) return;
  if (await handleCrmRoutes(req, res, pathname, user)) return;

  return json(res, 404, { error: 'Endpoint no encontrado' });
  });
}
