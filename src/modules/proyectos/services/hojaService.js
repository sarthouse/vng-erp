import { BaseRepository } from '../../../core/BaseRepository.js';
import { MODELS } from '../../../db/models.js';

const TIPOS_COL = new Set(['text', 'number', 'currency', 'date', 'select', 'checkbox']);
const toId = (v) => (v ? Number(v) : null);

function badRequest(message, status = 400) {
  const err = new Error(message);
  err.status = status;
  return err;
}

function safeParseArray(raw) {
  try {
    const val = typeof raw === 'string' ? JSON.parse(raw || '[]') : raw;
    return Array.isArray(val) ? val : [];
  } catch {
    return [];
  }
}

function normalizeColumnas(cols) {
  return safeParseArray(cols).map((c, idx) => ({
    key: String(c?.key || `c${idx + 1}`).trim() || `c${idx + 1}`,
    nombre: String(c?.nombre || `Columna ${idx + 1}`).trim(),
    tipo: TIPOS_COL.has(c?.tipo) ? c.tipo : 'text',
    opciones: Array.isArray(c?.opciones) ? c.opciones.map(String) : [],
  }));
}

function defaultColumnas() {
  return [
    { key: 'c1', nombre: 'Concepto', tipo: 'text', opciones: [] },
    { key: 'c2', nombre: 'Cantidad', tipo: 'number', opciones: [] },
    { key: 'c3', nombre: 'Importe', tipo: 'currency', opciones: [] },
  ];
}

function escapeCsvCell(v) {
  const s = String(v ?? '');
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/**
 * Tablas tipadas y hojas de cálculo (`proyecto_hojas`).
 * Servicio stateless: solo conserva repositorios inyectados.
 */
function safeParseObject(raw) {
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) return raw;
  try {
    const parsed = JSON.parse(raw || '{}');
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

export class ProyectoHojaService {
  constructor(deps = {}) {
    this.hojaRepo = deps.hojaRepo || new BaseRepository({ model: MODELS.proyecto_hojas });
    this.proyectoRepo = deps.proyectoRepo || new BaseRepository({ model: MODELS.proyectos });
  }

  _hydrate(row) {
    if (!row) return null;
    return {
      ...row,
      columnas: normalizeColumnas(row.columnas_json),
      filas: safeParseArray(row.filas_json),
      estilos: safeParseObject(row.estilos_json),
    };
  }

  listHojas({ proyecto_id } = {}) {
    const qb = this.hojaRepo.query('h')
      .select('h.*', "COALESCE(p.nombre, '') as proyecto_nombre", "COALESCE(p.codigo, '') as proyecto_codigo")
      .leftJoin('proyectos', 'p', 'p.id', 'h.proyecto_id')
      .orderBy('h.orden', 'ASC')
      .orderBy('h.id', 'DESC');
    if (proyecto_id === 'general') qb.whereNull('h.proyecto_id');
    else if (proyecto_id) qb.where('h.proyecto_id', Number(proyecto_id));
    return qb.all().map((r) => this._hydrate(r));
  }

  getHoja(id) {
    const row = this.hojaRepo.query('h')
      .select('h.*', "COALESCE(p.nombre, '') as proyecto_nombre", "COALESCE(p.codigo, '') as proyecto_codigo")
      .leftJoin('proyectos', 'p', 'p.id', 'h.proyecto_id')
      .where('h.id', Number(id))
      .get();
    return this._hydrate(row);
  }

  createHoja(b, user = null) {
    const nombre = String(b.nombre || '').trim();
    if (!nombre) throw badRequest('El nombre de la hoja es obligatorio.');
    const proyectoId = toId(b.proyecto_id);
    if (proyectoId && !this.proyectoRepo.findById(proyectoId)) throw badRequest('El proyecto indicado no existe.', 404);

    const cols = b.columnas !== undefined
      ? normalizeColumnas(b.columnas)
      : (b.columnas_json !== undefined ? normalizeColumnas(b.columnas_json) : defaultColumnas());
    const filas = b.filas !== undefined ? safeParseArray(b.filas) : safeParseArray(b.filas_json);
    const estilos = b.estilos !== undefined ? safeParseObject(b.estilos) : safeParseObject(b.estilos_json);

    const payload = {
      proyecto_id: proyectoId,
      nombre,
      descripcion: String(b.descripcion || ''),
      columnas_json: JSON.stringify(cols),
      filas_json: JSON.stringify(filas),
      estilos_json: JSON.stringify(estilos),
      orden: Number(b.orden) || 0,
    };
    this.hojaRepo.validate(payload);
    return this.hojaRepo.create(payload, user);
  }

  updateHoja(id, b, user = null) {
    const ex = this.hojaRepo.findById(Number(id));
    if (!ex) return false;
    const proyectoId = b.proyecto_id !== undefined ? toId(b.proyecto_id) : ex.proyecto_id;
    if (proyectoId && !this.proyectoRepo.findById(proyectoId)) throw badRequest('El proyecto indicado no existe.', 404);

    const cols = b.columnas !== undefined
      ? JSON.stringify(normalizeColumnas(b.columnas))
      : (b.columnas_json !== undefined ? JSON.stringify(normalizeColumnas(b.columnas_json)) : ex.columnas_json);
    const filas = b.filas !== undefined
      ? JSON.stringify(safeParseArray(b.filas))
      : (b.filas_json !== undefined ? JSON.stringify(safeParseArray(b.filas_json)) : ex.filas_json);
    const estilos = b.estilos !== undefined
      ? JSON.stringify(safeParseObject(b.estilos))
      : (b.estilos_json !== undefined ? JSON.stringify(safeParseObject(b.estilos_json)) : (ex.estilos_json || '{}'));

    const payload = {
      proyecto_id: proyectoId,
      nombre: b.nombre !== undefined ? (String(b.nombre).trim() || ex.nombre) : ex.nombre,
      descripcion: b.descripcion !== undefined ? String(b.descripcion || '') : ex.descripcion,
      columnas_json: cols,
      filas_json: filas,
      estilos_json: estilos,
      orden: b.orden !== undefined ? (Number(b.orden) || 0) : ex.orden,
    };
    this.hojaRepo.validate(payload, { partial: true });
    this.hojaRepo.update(ex.id, payload, user);
    return true;
  }

  deleteHoja(id) {
    return this.hojaRepo.delete(Number(id));
  }

  exportCsv(id) {
    const hoja = this.getHoja(id);
    if (!hoja) return null;
    const header = hoja.columnas.map((c) => escapeCsvCell(c.nombre)).join(',');
    const lines = hoja.filas.map((row) => hoja.columnas.map((_, idx) => escapeCsvCell(Array.isArray(row) ? row[idx] : '')).join(','));
    return [header, ...lines].join('\r\n');
  }
}

export const defaultProyectoHojaService = new ProyectoHojaService();
