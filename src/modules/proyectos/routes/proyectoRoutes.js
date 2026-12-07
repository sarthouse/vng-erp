import { json, parseBody } from '../../../routes/http.js';
import { defaultTareaService } from '../services/tareaService.js';
import { defaultProyectoService } from '../services/proyectoService.js';
import { defaultTiempoService } from '../services/tiempoService.js';
import { defaultProyectoEventoService } from '../services/eventoService.js';

const asNumber = (v) => (v ? Number(v) : null);

/** Tareas (contextuales y de proyecto). Se mantiene `/api/tareas` abierto a cualquier usuario autenticado. */
export async function handleTareaRoutes(req, res, pathname, user = null) {
  if (!pathname.startsWith('/api/tareas')) return false;
  const qs = new URL(req.url, 'http://localhost').searchParams;
  const svc = defaultTareaService;

  try {
    if (pathname === '/api/tareas/responsables' && req.method === 'GET') {
      json(res, 200, svc.listResponsables());
      return true;
    }
    if (pathname === '/api/tareas' && req.method === 'GET') {
      json(res, 200, svc.listTareas({
        estado: qs.get('estado') || '',
        responsable_id: qs.get('responsable_id') || '',
        vencimiento: qs.get('vencimiento') || '',
        q: qs.get('q') || '',
        referencia_tipo: qs.get('referencia_tipo') || '',
        referencia_id: qs.get('referencia_id') || '',
        proyecto_id: qs.get('proyecto_id') || '',
        hito_id: qs.get('hito_id') || '',
        parent_tarea_id: qs.get('parent_tarea_id') || '',
        mi_dia: qs.get('mi_dia') === '1',
        usuario_id: user?.id || null,
      }));
      return true;
    }
    if (pathname === '/api/tareas' && req.method === 'POST') {
      json(res, 201, { id: svc.createTarea(await parseBody(req), user) });
      return true;
    }

    const m = pathname.match(/^\/api\/tareas\/(\d+)$/);
    if (m && req.method === 'GET') {
      const row = svc.getTareaById(Number(m[1]));
      if (!row) { json(res, 404, { error: 'Tarea no encontrada' }); return true; }
      json(res, 200, { ...row, subtareas: svc.listSubtareas(row.id) });
      return true;
    }
    if (m && (req.method === 'PUT' || req.method === 'PATCH')) {
      const ok = svc.updateTarea(Number(m[1]), await parseBody(req), user);
      if (!ok) { json(res, 404, { error: 'Tarea no encontrada' }); return true; }
      json(res, 200, { ok: true });
      return true;
    }
    if (m && req.method === 'DELETE') {
      svc.deleteTarea(Number(m[1]));
      json(res, 200, { ok: true });
      return true;
    }
  } catch (e) {
    json(res, e.status || 400, { error: e.message });
    return true;
  }
  return false;
}

export async function handleProyectoRoutes(req, res, pathname, user = null) {
  if (!pathname.startsWith('/api/proyectos') && !pathname.startsWith('/api/proyecto-tiempos') && !pathname.startsWith('/api/proyecto-eventos')) return false;
  const qs = new URL(req.url, 'http://localhost').searchParams;
  const proyectos = defaultProyectoService;
  const tiempos = defaultTiempoService;
  const eventos = defaultProyectoEventoService;

  try {
    // ---- Calendario y Eventos ----
    if (pathname === '/api/proyectos/calendario' && req.method === 'GET') {
      json(res, 200, eventos.getCalendarioUnificado({
        proyecto_id: asNumber(qs.get('proyecto_id')),
        responsable_id: asNumber(qs.get('responsable_id')),
        desde: qs.get('desde') || '',
        hasta: qs.get('hasta') || '',
      }));
      return true;
    }
    if (pathname === '/api/proyecto-eventos' && req.method === 'GET') {
      json(res, 200, eventos.listEventos({
        proyecto_id: asNumber(qs.get('proyecto_id')),
        responsable_id: asNumber(qs.get('responsable_id')),
        tipo: qs.get('tipo') || '',
        desde: qs.get('desde') || '',
        hasta: qs.get('hasta') || '',
      }));
      return true;
    }
    if (pathname === '/api/proyecto-eventos' && req.method === 'POST') {
      json(res, 201, { id: eventos.createEvento(await parseBody(req), user) });
      return true;
    }
    const evm = pathname.match(/^\/api\/proyecto-eventos\/(\d+)$/);
    if (evm && (req.method === 'PUT' || req.method === 'PATCH')) {
      if (!eventos.updateEvento(Number(evm[1]), await parseBody(req), user)) { json(res, 404, { error: 'Evento no encontrado' }); return true; }
      json(res, 200, { ok: true });
      return true;
    }
    if (evm && req.method === 'DELETE') {
      if (!eventos.deleteEvento(Number(evm[1]))) { json(res, 404, { error: 'Evento no encontrado' }); return true; }
      json(res, 200, { ok: true });
      return true;
    }

    // ---- Partes de horas ----
    if (pathname === '/api/proyecto-tiempos' && req.method === 'GET') {
      json(res, 200, tiempos.listTiempos({
        tarea_id: qs.get('tarea_id'), proyecto_id: qs.get('proyecto_id'),
        usuario_id: qs.get('mias') === '1' ? user?.id : qs.get('usuario_id'),
        desde: qs.get('desde'), hasta: qs.get('hasta'),
      }));
      return true;
    }
    if (pathname === '/api/proyecto-tiempos/resumen' && req.method === 'GET') {
      json(res, 200, tiempos.resumenPorUsuario({
        usuario_id: qs.get('usuario_id') ? Number(qs.get('usuario_id')) : user?.id,
        desde: qs.get('desde'), hasta: qs.get('hasta'),
      }));
      return true;
    }
    if (pathname === '/api/proyecto-tiempos' && req.method === 'POST') {
      json(res, 201, { id: tiempos.registrarTiempo(await parseBody(req), user) });
      return true;
    }
    const tm = pathname.match(/^\/api\/proyecto-tiempos\/(\d+)$/);
    if (tm && req.method === 'DELETE') {
      if (!tiempos.deleteTiempo(Number(tm[1]))) { json(res, 404, { error: 'Parte de horas no encontrado' }); return true; }
      json(res, 200, { ok: true });
      return true;
    }

    // ---- Proyectos ----
    if (pathname === '/api/proyectos' && req.method === 'GET') {
      json(res, 200, proyectos.listProyectos({
        estado: qs.get('estado') || '', tipo: qs.get('tipo') || '',
        responsable_id: asNumber(qs.get('responsable_id')), q: qs.get('q') || '',
      }));
      return true;
    }
    if (pathname === '/api/proyectos' && req.method === 'POST') {
      json(res, 201, { id: proyectos.createProyecto(await parseBody(req), user) });
      return true;
    }

    const hm = pathname.match(/^\/api\/proyectos\/hitos\/(\d+)$/);
    if (hm && (req.method === 'PUT' || req.method === 'PATCH')) {
      if (!proyectos.updateHito(Number(hm[1]), await parseBody(req), user)) { json(res, 404, { error: 'Hito no encontrado' }); return true; }
      json(res, 200, { ok: true });
      return true;
    }
    if (hm && req.method === 'DELETE') {
      if (!proyectos.deleteHito(Number(hm[1]))) { json(res, 404, { error: 'Hito no encontrado' }); return true; }
      json(res, 200, { ok: true });
      return true;
    }

    const hitosM = pathname.match(/^\/api\/proyectos\/(\d+)\/hitos$/);
    if (hitosM && req.method === 'GET') {
      json(res, 200, proyectos.listHitos(Number(hitosM[1])));
      return true;
    }
    if (hitosM && req.method === 'POST') {
      json(res, 201, { id: proyectos.createHito(Number(hitosM[1]), await parseBody(req), user) });
      return true;
    }

    const pm = pathname.match(/^\/api\/proyectos\/(\d+)$/);
    if (pm && req.method === 'GET') {
      const row = proyectos.getProyecto(Number(pm[1]));
      if (!row) { json(res, 404, { error: 'Proyecto no encontrado' }); return true; }
      json(res, 200, row);
      return true;
    }
    if (pm && (req.method === 'PUT' || req.method === 'PATCH')) {
      if (!proyectos.updateProyecto(Number(pm[1]), await parseBody(req), user)) { json(res, 404, { error: 'Proyecto no encontrado' }); return true; }
      json(res, 200, { ok: true });
      return true;
    }
    if (pm && req.method === 'DELETE') {
      if (!proyectos.deleteProyecto(Number(pm[1]))) { json(res, 404, { error: 'Proyecto no encontrado' }); return true; }
      json(res, 200, { ok: true });
      return true;
    }
  } catch (e) {
    json(res, e.status || 400, { error: e.message });
    return true;
  }
  return false;
}
