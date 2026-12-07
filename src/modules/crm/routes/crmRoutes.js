import { json, parseBody } from '../../../routes/http.js';
import { requirePasswordConfirmation } from '../../../middlewares/security.js';
import { defaultCrmPipelineService } from '../services/crmPipelineService.js';
import { defaultCrmComunicacionesService } from '../services/crmComunicacionesService.js';
import { defaultCrmAnalyticsService } from '../services/crmAnalyticsService.js';
import { defaultComisionService } from '../../ventas/services/comisionService.js';

export async function handleCrmRoutes(req, res, pathname, user = null) {
  if (!pathname.startsWith('/api/crm')) return false;
  const qs = new URL(req.url, 'http://localhost').searchParams;

  try {
    if (pathname === '/api/crm/oportunidades' && req.method === 'GET') {
      json(res, 200, defaultCrmPipelineService.listOportunidades({
        etapa: qs.get('etapa') || null,
        contacto_id: qs.get('contacto_id') ? Number(qs.get('contacto_id')) : null,
        motivo_perdida: qs.get('motivo_perdida') || null,
      }));
      return true;
    }

    if (pathname === '/api/crm/oportunidades' && req.method === 'POST') {
      const b = await parseBody(req);
      json(res, 201, defaultCrmPipelineService.createOportunidad(b, user));
      return true;
    }

    const opEtapaMatch = pathname.match(/^\/api\/crm\/oportunidades\/(\d+)\/etapa$/);
    if (opEtapaMatch && req.method === 'POST') {
      const b = await parseBody(req);
      json(res, 200, defaultCrmPipelineService.moverEtapa(Number(opEtapaMatch[1]), b, user));
      return true;
    }

    const opPresMatch = pathname.match(/^\/api\/crm\/oportunidades\/(\d+)\/convertir-presupuesto$/);
    if (opPresMatch && req.method === 'POST') {
      const b = await parseBody(req).catch(() => ({}));
      json(res, 201, defaultCrmPipelineService.convertirAPresupuesto(Number(opPresMatch[1]), b, user));
      return true;
    }

    if (pathname === '/api/crm/interacciones' && req.method === 'GET') {
      json(res, 200, defaultCrmPipelineService.listInteracciones({
        contacto_id: qs.get('contacto_id') ? Number(qs.get('contacto_id')) : null,
        oportunidad_id: qs.get('oportunidad_id') ? Number(qs.get('oportunidad_id')) : null,
      }));
      return true;
    }

    if (pathname === '/api/crm/interacciones' && req.method === 'POST') {
      const b = await parseBody(req);
      json(res, 201, defaultCrmPipelineService.createInteraccion(b, user));
      return true;
    }

    if (pathname === '/api/crm/lista-espera' && req.method === 'GET') {
      json(res, 200, defaultCrmPipelineService.listListaEspera({
        producto_id: qs.get('producto_id') ? Number(qs.get('producto_id')) : null,
        soloPendientes: qs.get('pendientes') === '1',
      }));
      return true;
    }

    const tlMatch = pathname.match(/^\/api\/crm\/contactos\/(\d+)\/timeline$/);
    if (tlMatch && req.method === 'GET') {
      json(res, 200, defaultCrmPipelineService.getContactoTimeline(Number(tlMatch[1])));
      return true;
    }

    if (pathname === '/api/crm/canales' && req.method === 'GET') {
      json(res, 200, defaultCrmComunicacionesService.listCanalesConfig());
      return true;
    }

    if (pathname === '/api/crm/canales' && req.method === 'PUT') {
      const b = await parseBody(req);
      if (requirePasswordConfirmation(req, res, user, b, { actionLabel: 'guardar credenciales de canales CRM' })) return true;
      json(res, 200, defaultCrmComunicacionesService.saveCanalConfig(b, user));
      return true;
    }

    if (pathname === '/api/crm/outbox' && req.method === 'GET') {
      json(res, 200, defaultCrmComunicacionesService.listOutbox({
        estado: qs.get('estado') || null,
        canal: qs.get('canal') || null,
        limit: qs.get('limit') ? Number(qs.get('limit')) : 50,
      }));
      return true;
    }

    if (pathname === '/api/crm/outbox/encolar' && req.method === 'POST') {
      const b = await parseBody(req);
      json(res, 201, defaultCrmComunicacionesService.encolarMensaje(b, user));
      return true;
    }

    if (pathname === '/api/crm/outbox/despachar' && req.method === 'POST') {
      const b = await parseBody(req).catch(() => ({}));
      json(res, 200, await defaultCrmComunicacionesService.despacharPendientes({ limit: b.limit || 20 }, user));
      return true;
    }

    const outRetryMatch = pathname.match(/^\/api\/crm\/outbox\/(\d+)\/reintentar$/);
    if (outRetryMatch && req.method === 'POST') {
      json(res, 200, await defaultCrmComunicacionesService.reintentarOutbox(Number(outRetryMatch[1]), user));
      return true;
    }

    if (pathname === '/api/crm/analytics' && req.method === 'GET') {
      json(res, 200, defaultCrmAnalyticsService.getAnalyticsSummary({
        desde: qs.get('desde') || null,
        hasta: qs.get('hasta') || null,
      }));
      return true;
    }

    if (pathname === '/api/crm/analytics/reactivacion' && req.method === 'POST') {
      const b = await parseBody(req).catch(() => ({}));
      json(res, 200, defaultCrmAnalyticsService.encolarCampanaReactivacion(b, user));
      return true;
    }

    if (pathname === '/api/crm/vincular-contacto' && req.method === 'POST') {
      const b = await parseBody(req);
      json(res, 200, defaultComisionService.vincularOCrearContacto(b, user));
      return true;
    }

    if (pathname === '/api/crm/comisiones/planes' && req.method === 'GET') {
      json(res, 200, defaultComisionService.listPlanes({ soloActivos: qs.get('activos') === '1' }));
      return true;
    }
    if (pathname === '/api/crm/comisiones/planes' && req.method === 'POST') {
      json(res, 201, defaultComisionService.savePlan(await parseBody(req), user));
      return true;
    }
    if (pathname === '/api/crm/comisiones/reglas' && req.method === 'GET') {
      json(res, 200, defaultComisionService.listReglas(qs.get('plan_id') ? Number(qs.get('plan_id')) : null));
      return true;
    }
    if (pathname === '/api/crm/comisiones/reglas' && req.method === 'POST') {
      json(res, 201, defaultComisionService.saveRegla(await parseBody(req), user));
      return true;
    }
    const regDelMatch = pathname.match(/^\/api\/crm\/comisiones\/reglas\/(\d+)$/);
    if (regDelMatch && req.method === 'DELETE') {
      json(res, 200, { ok: defaultComisionService.deleteRegla(Number(regDelMatch[1])) });
      return true;
    }
    if (pathname === '/api/crm/comisiones/movimientos' && req.method === 'GET') {
      json(res, 200, defaultComisionService.listMovimientos({
        estado: qs.get('estado') || null,
        vendedor_usuario_id: qs.get('vendedor_usuario_id') ? Number(qs.get('vendedor_usuario_id')) : null,
        comisionista_contacto_id: qs.get('comisionista_contacto_id') ? Number(qs.get('comisionista_contacto_id')) : null,
      }));
      return true;
    }
    const calcVtaMatch = pathname.match(/^\/api\/crm\/comisiones\/calcular\/(\d+)$/);
    if (calcVtaMatch && req.method === 'POST') {
      const b = await parseBody(req).catch(() => ({}));
      json(res, 200, defaultComisionService.calcularComisionParaVenta(Number(calcVtaMatch[1]), b, user));
      return true;
    }
    const movEstMatch = pathname.match(/^\/api\/crm\/comisiones\/movimientos\/(\d+)\/estado$/);
    if (movEstMatch && req.method === 'POST') {
      const b = await parseBody(req);
      json(res, 200, defaultComisionService.cambiarEstadoMovimiento(Number(movEstMatch[1]), b.estado, user));
      return true;
    }
    if (pathname === '/api/crm/comisiones/liquidar' && req.method === 'POST') {
      const b = await parseBody(req);
      json(res, 200, defaultComisionService.liquidarComisiones(b, user));
      return true;
    }

    json(res, 404, { error: 'Endpoint CRM no encontrado' });
    return true;
  } catch (err) {
    json(res, err.status || 400, { error: err.message });
    return true;
  }
}
