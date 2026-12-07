import { BaseRepository } from '../../../core/BaseRepository.js';
import { createStateMachine, ESTADOS_PROYECTO, ESTADOS_HITO, ESTADOS_TAREA } from '../../../core/stateMachine.js';
import { MODELS } from '../../../db/models.js';
import { applyListOptions } from '../../../routes/http.js';

export const PROYECTO_SM = createStateMachine({
  [ESTADOS_PROYECTO.PLANIFICADO]: [ESTADOS_PROYECTO.EN_CURSO, ESTADOS_PROYECTO.CANCELADO],
  [ESTADOS_PROYECTO.EN_CURSO]: [ESTADOS_PROYECTO.EN_PAUSA, ESTADOS_PROYECTO.COMPLETADO, ESTADOS_PROYECTO.CANCELADO],
  [ESTADOS_PROYECTO.EN_PAUSA]: [ESTADOS_PROYECTO.EN_CURSO, ESTADOS_PROYECTO.CANCELADO],
  [ESTADOS_PROYECTO.COMPLETADO]: [ESTADOS_PROYECTO.EN_CURSO],
  [ESTADOS_PROYECTO.CANCELADO]: [ESTADOS_PROYECTO.PLANIFICADO],
}, { label: 'Proyecto' });

const TIPOS = new Set(['interno', 'cliente', 'lanzamiento', 'mejora']);
const hoyIso = () => new Date().toISOString().slice(0, 10);
const cut10 = (v) => String(v || '').slice(0, 10);
const toId = (v) => (v ? Number(v) : null);
const num = (v) => Math.max(0, Number(v) || 0);
const round2 = (n) => Math.round(n * 100) / 100;

function badRequest(message, status = 400) {
  const err = new Error(message);
  err.status = status;
  return err;
}

/**
 * Proyectos e hitos. Las métricas se calculan en memoria desde tareas y partes de horas.
 * Servicio stateless: solo conserva repositorios inyectados.
 */
export class ProyectoService {
  constructor(deps = {}) {
    this.proyectoRepo = deps.proyectoRepo || new BaseRepository({ model: MODELS.proyectos });
    this.hitoRepo = deps.hitoRepo || new BaseRepository({ model: MODELS.proyecto_hitos });
    this.tareaRepo = deps.tareaRepo || new BaseRepository({ model: MODELS.tareas });
    this.tiempoRepo = deps.tiempoRepo || new BaseRepository({ model: MODELS.tarea_tiempos });
  }

  _tareasDe(proyectoId) {
    return this.tareaRepo.query().where('proyecto_id', Number(proyectoId)).all();
  }

  /** Métricas de un conjunto de tareas (avance, atrasadas, puntualidad y horas). */
  calcularMetricas(tareas, tiempos = [], presupuestoHoras = 0) {
    const hoy = hoyIso();
    const validas = tareas.filter((t) => t.estado !== ESTADOS_TAREA.CANCELADA);
    const completadas = validas.filter((t) => t.estado === ESTADOS_TAREA.COMPLETADA);
    const atrasadas = validas.filter((t) => t.estado !== ESTADOS_TAREA.COMPLETADA && t.fecha_vencimiento && t.fecha_vencimiento < hoy);
    const conFecha = completadas.filter((t) => t.fecha_vencimiento);
    const enTermino = conFecha.filter((t) => (t.completada_en || '') <= t.fecha_vencimiento);
    const minutos = tiempos.reduce((a, t) => a + Number(t.minutos || 0), 0);
    const minutosFact = tiempos.filter((t) => t.facturable).reduce((a, t) => a + Number(t.minutos || 0), 0);
    const horasEst = validas.reduce((a, t) => a + Number(t.horas_estimadas || 0), 0);
    return {
      tareas_total: validas.length,
      tareas_completadas: completadas.length,
      tareas_atrasadas: atrasadas.length,
      avance_pct: validas.length ? Math.round((completadas.length / validas.length) * 100) : 0,
      puntualidad_pct: conFecha.length ? Math.round((enTermino.length / conFecha.length) * 100) : null,
      horas_estimadas: round2(horasEst),
      horas_reales: round2(minutos / 60),
      horas_facturables: round2(minutosFact / 60),
      consumo_presupuesto_pct: presupuestoHoras > 0 ? Math.round((minutos / 60 / presupuestoHoras) * 100) : null,
    };
  }

  listProyectos({ estado, tipo, responsable_id, q, pagination = null, customFields = null } = {}) {
    const qb = this.proyectoRepo.query('p')
      .select('p.*', "COALESCE(u.nombre, 'Sin asignar') as responsable_nombre", "COALESCE(c.nombre, '') as contacto_nombre")
      .leftJoin('usuarios', 'u', 'u.id', 'p.responsable_id')
      .leftJoin('contactos', 'c', 'c.id', 'p.contacto_id')
      .orderBy('p.id', 'DESC');
    if (estado) qb.where('p.estado', estado);
    if (tipo) qb.where('p.tipo', tipo);
    if (responsable_id) qb.where('p.responsable_id', Number(responsable_id));
    let rows = qb.all();
    if (q && String(q).trim()) {
      const term = String(q).trim().toLowerCase();
      rows = rows.filter((r) => `${r.codigo} ${r.nombre} ${r.contacto_nombre}`.toLowerCase().includes(term));
    }
    if (!rows.length) return applyListOptions(rows, { pagination, customFields });
    const ids = rows.map((r) => r.id);
    const tareas = this.tareaRepo.query().whereIn('proyecto_id', ids).all();
    const tiempos = this.tiempoRepo.query().whereIn('proyecto_id', ids).all();
    const mapped = rows.map((r) => ({
      ...r,
      ...this.calcularMetricas(tareas.filter((t) => t.proyecto_id === r.id), tiempos.filter((t) => t.proyecto_id === r.id), r.presupuesto_horas),
    }));
    return applyListOptions(mapped, { pagination, customFields, searchFields: ['codigo', 'nombre', 'contacto_nombre'] });
  }

  getProyecto(id) {
    const base = this.listProyectos().find((p) => p.id === Number(id));
    if (!base) return null;
    return { ...base, hitos: this.listHitos(id) };
  }

  _siguienteCodigo() {
    const year = new Date().getFullYear();
    const prefix = `PRY-${year}-`;
    const usados = this.proyectoRepo.query().all()
      .map((p) => String(p.codigo || ''))
      .filter((c) => c.startsWith(prefix))
      .map((c) => Number(c.slice(prefix.length)) || 0);
    return `${prefix}${String(Math.max(0, ...usados) + 1).padStart(3, '0')}`;
  }

  createProyecto(b, user = null) {
    const nombre = String(b.nombre || '').trim();
    if (!nombre) throw badRequest('El nombre del proyecto es obligatorio.');
    return this.proyectoRepo.transaction(() => {
      const codigo = String(b.codigo || '').trim() || this._siguienteCodigo();
      if (this.proyectoRepo.query().where('codigo', codigo).first()) throw badRequest(`Ya existe un proyecto con el código ${codigo}.`);
      const payload = {
        codigo,
        nombre,
        descripcion: String(b.descripcion || ''),
        tipo: TIPOS.has(b.tipo) ? b.tipo : 'interno',
        estado: ESTADOS_PROYECTO.PLANIFICADO,
        responsable_id: toId(b.responsable_id) || user?.id || null,
        contacto_id: toId(b.contacto_id),
        fecha_inicio: cut10(b.fecha_inicio) || hoyIso(),
        fecha_fin_estimada: cut10(b.fecha_fin_estimada),
        fecha_fin_real: '',
        presupuesto_horas: num(b.presupuesto_horas),
        presupuesto_monto: num(b.presupuesto_monto),
        color: String(b.color || ''),
      };
      this.proyectoRepo.validate(payload);
      return this.proyectoRepo.create(payload, user);
    });
  }

  updateProyecto(id, b, user = null) {
    return this.proyectoRepo.transaction(() => {
      const ex = this.proyectoRepo.findById(Number(id));
      if (!ex) return false;
      const nextEstado = b.estado !== undefined ? b.estado : ex.estado;
      PROYECTO_SM.assertTransition(ex.estado, nextEstado, { allowSame: true });
      const pick = (key, value) => (b[key] !== undefined ? value : ex[key]);
      const nuevoCodigo = b.codigo !== undefined ? (String(b.codigo).trim() || ex.codigo) : ex.codigo;
      if (nuevoCodigo !== ex.codigo && this.proyectoRepo.query().where('codigo', nuevoCodigo).first()) {
        throw badRequest(`Ya existe un proyecto con el código ${nuevoCodigo}.`);
      }
      const payload = {
        codigo: nuevoCodigo,
        nombre: b.nombre !== undefined ? (String(b.nombre).trim() || ex.nombre) : ex.nombre,
        descripcion: pick('descripcion', String(b.descripcion || '')),
        tipo: b.tipo !== undefined && TIPOS.has(b.tipo) ? b.tipo : ex.tipo,
        estado: nextEstado,
        responsable_id: pick('responsable_id', toId(b.responsable_id)),
        contacto_id: pick('contacto_id', toId(b.contacto_id)),
        fecha_inicio: pick('fecha_inicio', cut10(b.fecha_inicio)),
        fecha_fin_estimada: pick('fecha_fin_estimada', cut10(b.fecha_fin_estimada)),
        fecha_fin_real: nextEstado === ESTADOS_PROYECTO.COMPLETADO ? (ex.fecha_fin_real || hoyIso()) : '',
        presupuesto_horas: pick('presupuesto_horas', num(b.presupuesto_horas)),
        presupuesto_monto: pick('presupuesto_monto', num(b.presupuesto_monto)),
        color: pick('color', String(b.color || '')),
      };
      this.proyectoRepo.validate(payload, { partial: true });
      this.proyectoRepo.update(ex.id, payload, user);
      return true;
    });
  }

  /** Un proyecto con tareas u horas no se borra: se cancela (conserva la trazabilidad). */
  deleteProyecto(id) {
    return this.proyectoRepo.transaction(() => {
      const ex = this.proyectoRepo.findById(Number(id));
      if (!ex) return false;
      if (this._tareasDe(ex.id).length || this.tiempoRepo.query().where('proyecto_id', ex.id).first()) {
        throw badRequest('El proyecto tiene tareas u horas registradas. Cancelalo en lugar de eliminarlo.');
      }
      this.hitoRepo.query().where('proyecto_id', ex.id).delete();
      this.proyectoRepo.delete(ex.id);
      return true;
    });
  }

  // ---- Hitos ----
  listHitos(proyectoId) {
    const hitos = this.hitoRepo.query().where('proyecto_id', Number(proyectoId)).orderBy('orden', 'ASC').orderBy('fecha_objetivo', 'ASC').all();
    const tareas = this._tareasDe(proyectoId);
    return hitos.map((h) => {
      const delHito = tareas.filter((t) => t.hito_id === h.id && t.estado !== ESTADOS_TAREA.CANCELADA);
      const hechas = delHito.filter((t) => t.estado === ESTADOS_TAREA.COMPLETADA).length;
      return { ...h, tareas_total: delHito.length, tareas_completadas: hechas, avance_pct: delHito.length ? Math.round((hechas / delHito.length) * 100) : 0 };
    });
  }

  createHito(proyectoId, b, user = null) {
    const nombre = String(b.nombre || '').trim();
    if (!nombre) throw badRequest('El nombre del hito es obligatorio.');
    return this.hitoRepo.transaction(() => {
      if (!this.proyectoRepo.findById(Number(proyectoId))) throw badRequest('El proyecto indicado no existe.', 404);
      const payload = {
        proyecto_id: Number(proyectoId),
        nombre,
        descripcion: String(b.descripcion || ''),
        fecha_objetivo: cut10(b.fecha_objetivo),
        estado: ESTADOS_HITO.PENDIENTE,
        orden: Number(b.orden) || this.hitoRepo.query().where('proyecto_id', Number(proyectoId)).count() + 1,
      };
      this.hitoRepo.validate(payload);
      return this.hitoRepo.create(payload, user);
    });
  }

  updateHito(id, b, user = null) {
    const ex = this.hitoRepo.findById(Number(id));
    if (!ex) return false;
    const estado = b.estado === ESTADOS_HITO.COMPLETADO || b.estado === ESTADOS_HITO.PENDIENTE ? b.estado : ex.estado;
    this.hitoRepo.update(ex.id, {
      nombre: b.nombre !== undefined ? (String(b.nombre).trim() || ex.nombre) : ex.nombre,
      descripcion: b.descripcion !== undefined ? String(b.descripcion || '') : ex.descripcion,
      fecha_objetivo: b.fecha_objetivo !== undefined ? cut10(b.fecha_objetivo) : ex.fecha_objetivo,
      estado,
      orden: b.orden !== undefined ? (Number(b.orden) || 0) : ex.orden,
    }, user);
    return true;
  }

  deleteHito(id) {
    return this.hitoRepo.transaction(() => {
      const ex = this.hitoRepo.findById(Number(id));
      if (!ex) return false;
      this.tareaRepo.query().where('hito_id', ex.id).update({ hito_id: null });
      this.hitoRepo.delete(ex.id);
      return true;
    });
  }
}

export const defaultProyectoService = new ProyectoService();
