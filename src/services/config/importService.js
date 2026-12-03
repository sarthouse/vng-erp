import { BaseRepository } from '../../core/BaseRepository.js';
import { MODELS } from '../../db/models.js';
import { sanitizeRichHtml } from '../../core/sanitize.js';
import { getJurisdiccionByProvincia } from '../../../public/lib/jurisdicciones.js';
import { createContacto, updateContacto } from '../comercial/contactoService.js';
import { createPlantilla, updatePlantilla, updateProducto } from '../inventario/productoService.js';
import { getPlantillasConMovimientos } from '../inventario/inventarioService.js';
import { createOperacionStock } from '../inventario/operacionStockService.js';

const contactoRepo = new BaseRepository({ model: MODELS.contactos });
const plantillaRepo = new BaseRepository({ model: MODELS.producto_plantillas });
const productoRepo = new BaseRepository({ model: MODELS.productos });
const ubicacionRepo = new BaseRepository({ model: MODELS.ubicaciones });

const MAX_IMPORT_ROWS = 5000;

class DryRunRollback extends Error {
  constructor(result) {
    super('DRY_RUN_ROLLBACK');
    this.result = result;
  }
}

function importAbort(rowIdx, campo, motivo) {
  const err = new Error(`Importación abortada (rollback completo) — Fila ${rowIdx + 1}, campo "${campo}": ${motivo}`);
  err.statusCode = 400;
  throw err;
}

function sanitizeCsvText(val, campo = 'texto') {
  if (val === undefined || val === null) return '';
  const s = String(val).replace(/^\uFEFF/, '').trim();
  if (/^[=+@]/.test(s) || /^-[A-Za-z=(]/.test(s)) {
    throw new Error(`Posible CSV Formula Injection en "${campo}" (prefijo peligroso no permitido)`);
  }
  return s;
}

function parseArNumber(val, fallback = 0) {
  if (val === undefined || val === null || val === '') return fallback;
  if (typeof val === 'number') return Number.isFinite(val) ? val : fallback;
  let s = String(val).replace(/^\uFEFF/, '').trim().replace(/\s+/g, '');
  if (!s) return fallback;
  // Formato argentino: 1.250,50 -> 1250.50 (o 1250,50 -> 1250.50)
  if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) {
    s = s.replace(/\./g, '').replace(',', '.');
  } else if (/^-?\d+,\d+$/.test(s)) {
    s = s.replace(',', '.');
  }
  const n = Number(s);
  return Number.isFinite(n) ? n : fallback;
}

function parseBool(v) {
  if (typeof v === 'boolean') return v;
  const s = String(v ?? '').trim().toLowerCase();
  return s === '1' || s === 'si' || s === 'sí' || s === 'true' || s === 'x';
}

function extractCsvCustomFields(rawRow = {}) {
  const out = {};
  for (const [k, v] of Object.entries(rawRow || {})) {
    const clean = String(k || '').trim();
    const m = clean.match(/^cf[:_]([a-z][a-z0-9_]*)$/i);
    if (m && v !== undefined && String(v).trim() !== '') {
      out[m[1].toLowerCase()] = sanitizeCsvText(v, clean);
    }
  }
  return out;
}

function normalizeHeaderKey(k) {
  return String(k || '')
    .replace(/^\uFEFF/, '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

const CONTACTO_ALIASES = {
  tipo_doc: 'tipo_documento',
  documento: 'cuit',
  condicion_iva: 'condicion_iva',
  cliente: 'es_cliente',
  proveedor: 'es_proveedor',
  taller: 'es_taller',
};

const PRODUCTO_ALIASES = {
  fabrica: 'se_fabrica',
  compra: 'se_compra',
  vende: 'se_vende',
  precio_venta: 'precio',
  iva_venta: 'alicuota_iva',
  iva_compra: 'alicuota_iva_compra',
};

function normalizeRow(raw, aliases = {}) {
  const out = {};
  for (const [k, v] of Object.entries(raw || {})) {
    const norm = normalizeHeaderKey(k);
    if (!norm) continue;
    const mapped = aliases[norm] || norm;
    if (out[mapped] === undefined || out[mapped] === '') {
      out[mapped] = v;
    }
  }
  return out;
}

export function importContactos(rows, defaults = {}, { dryRun = false } = {}) {
  if (!Array.isArray(rows)) throw new Error('Se esperaba un array de filas.');
  if (rows.length > MAX_IMPORT_ROWS) throw new Error(`Límite máximo de ${MAX_IMPORT_ROWS} filas por lote excedido.`);

  try {
    return contactoRepo.transaction(() => {
      let created = 0;
      let updated = 0;
      const errors = [];

      const allContactos = contactoRepo.findAll();
      const byCuit = new Map();
      const byEmail = new Map();
      const byNombre = new Map();
      for (const c of allContactos) {
        const cd = String(c.cuit || '').replace(/\D+/g, '');
        if (cd) byCuit.set(cd, c);
        const em = String(c.email || '').trim().toLowerCase();
        if (em) byEmail.set(em, c);
        const nm = String(c.nombre || '').trim().toLowerCase();
        if (nm) byNombre.set(nm, c);
      }

      for (let i = 0; i < rows.length; i++) {
        try {
          const r = normalizeRow(rows[i], CONTACTO_ALIASES);
          const nombre = sanitizeCsvText(r.nombre || '', 'nombre');
          if (!nombre) {
            if (dryRun) {
              errors.push({ fila: i + 1, campo: 'nombre', motivo: 'falta nombre obligatorio' });
              continue;
            }
            importAbort(i, 'nombre', 'falta nombre obligatorio');
          }

          const hasProv = r.es_proveedor !== undefined && String(r.es_proveedor).trim() !== '';
          const hasCli = r.es_cliente !== undefined && String(r.es_cliente).trim() !== '';
          const hasTaller = r.es_taller !== undefined && String(r.es_taller).trim() !== '';
          const tipoDoc = sanitizeCsvText(r.tipo_documento || 'CUIT', 'tipo_documento') || 'CUIT';
          const cuitRaw = sanitizeCsvText(r.cuit || '', 'cuit');
          const cuitDigits = cuitRaw.replace(/\D+/g, '');
          if ((tipoDoc === 'CUIT' || tipoDoc === 'CUIL') && cuitDigits && cuitDigits.length !== 11) {
            throw new Error(`CUIT/CUIL inválido (${cuitRaw}): debe tener 11 dígitos`);
          }
          const emailNorm = sanitizeCsvText(r.email || '', 'email').toLowerCase();
          const rawProvincia = sanitizeCsvText(r.provincia || '', 'provincia');
          const jurMatch = rawProvincia ? getJurisdiccionByProvincia(rawProvincia) : null;
          const provincia = jurMatch ? jurMatch.nombre : rawProvincia;
          const jurisRaw = sanitizeCsvText(r.jurisdiccion_codigo || '', 'jurisdiccion_codigo');
          const jurisdiccion_codigo = jurisRaw || jurMatch?.codigo || '';

          const payload = {
            nombre,
            razon_social: sanitizeCsvText(r.razon_social || '', 'razon_social'),
            tipo_documento: tipoDoc,
            cuit: cuitRaw,
            condicion_iva: sanitizeCsvText(r.condicion_iva || 'Consumidor Final', 'condicion_iva') || 'Consumidor Final',
            jurisdiccion_codigo,
            direccion: sanitizeCsvText(r.direccion || '', 'direccion'),
            direccion_fiscal: sanitizeCsvText(r.direccion_fiscal || r.direccion || '', 'direccion_fiscal'),
            localidad: sanitizeCsvText(r.localidad || '', 'localidad'),
            provincia,
            codigo_postal: sanitizeCsvText(r.codigo_postal || '', 'codigo_postal'),
            pais: sanitizeCsvText(r.pais || 'Argentina', 'pais') || 'Argentina',
            contacto_nombre: sanitizeCsvText(r.contacto_nombre || '', 'contacto_nombre'),
            telefono: sanitizeCsvText(r.telefono || '', 'telefono'),
            email: sanitizeCsvText(r.email || '', 'email'),
            banco: sanitizeCsvText(r.banco || '', 'banco'),
            cbu_cvu: sanitizeCsvText(r.cbu_cvu || '', 'cbu_cvu'),
            alias: sanitizeCsvText(r.alias || '', 'alias'),
            es_proveedor: hasProv ? parseBool(r.es_proveedor) : Boolean(defaults.es_proveedor),
            es_cliente: hasCli ? parseBool(r.es_cliente) : Boolean(defaults.es_cliente),
            es_taller: hasTaller ? parseBool(r.es_taller) : Boolean(defaults.es_taller),
            observaciones: sanitizeCsvText(r.observaciones || '', 'observaciones'),
          };
          const cf = extractCsvCustomFields(rows[i]);
          if (Object.keys(cf).length > 0) payload.custom_fields = cf;

          const existing = (cuitDigits && byCuit.get(cuitDigits))
            || (emailNorm && byEmail.get(emailNorm))
            || byNombre.get(nombre.toLowerCase());

          contactoRepo.validate({
            ...payload,
            es_proveedor: payload.es_proveedor ? 1 : 0,
            es_cliente: payload.es_cliente ? 1 : 0,
            es_taller: payload.es_taller ? 1 : 0,
          }, { partial: Boolean(existing) });

          if (existing) {
            updateContacto(existing.id, payload);
            Object.assign(existing, payload);
            if (cuitDigits) byCuit.set(cuitDigits, existing);
            if (emailNorm) byEmail.set(emailNorm, existing);
            byNombre.set(nombre.toLowerCase(), existing);
            updated++;
          } else {
            const newId = createContacto(payload);
            const rec = { id: newId, ...payload };
            if (cuitDigits) byCuit.set(cuitDigits, rec);
            if (emailNorm) byEmail.set(emailNorm, rec);
            byNombre.set(nombre.toLowerCase(), rec);
            created++;
          }
        } catch (e) {
          if (dryRun) {
            errors.push({ fila: i + 1, campo: 'registro', motivo: e.message });
          } else {
            if (e.statusCode === 400 && String(e.message).includes('Importación abortada')) throw e;
            importAbort(i, 'registro', e.message);
          }
        }
      }

      if (dryRun) {
        throw new DryRunRollback({ ok: errors.length === 0, dryRun: true, created, updated, errors });
      }
      return { created, updated, errors: [] };
    });
  } catch (err) {
    if (err instanceof DryRunRollback) return err.result;
    throw err;
  }
}

export function importProductos(rows, { dryRun = false } = {}) {
  if (!Array.isArray(rows)) throw new Error('Se esperaba un array de filas.');
  if (rows.length > MAX_IMPORT_ROWS) throw new Error(`Límite máximo de ${MAX_IMPORT_ROWS} filas por lote excedido.`);

  try {
    return plantillaRepo.transaction(() => {
      let created = 0;
      let updated = 0;
      const errors = [];

      const allContactos = contactoRepo.findAll();
      const provByName = new Map(
        allContactos
          .filter(c => Number(c.es_proveedor) === 1 || Number(c.es_taller) === 1)
          .map(p => [String(p.nombre || '').trim().toLowerCase(), p.id]),
      );

      const allPlantillas = plantillaRepo.findAll();
      const byCodigo = new Map();
      const byNombre = new Map();
      for (const pt of allPlantillas) {
        const cod = String(pt.codigo || '').trim().toLowerCase();
        if (cod) byCodigo.set(cod, pt);
        const nm = String(pt.nombre || '').trim().toLowerCase();
        if (nm) byNombre.set(nm, pt);
      }

      const allProductos = productoRepo.findAll();
      const varsByPlantillaId = new Map();
      for (const v of allProductos) {
        if (!varsByPlantillaId.has(v.plantilla_id)) varsByPlantillaId.set(v.plantilla_id, []);
        varsByPlantillaId.get(v.plantilla_id).push(v);
      }

      const plantillasConMov = getPlantillasConMovimientos();

      const allUbicaciones = ubicacionRepo.findAll();
      const ubicByCodigo = new Map(allUbicaciones.map(u => [String(u.codigo || '').trim(), u.id]));
      const virtAjusteId = ubicByCodigo.get('VIRT-AJUSTE') || null;
      const depCentralId = ubicByCodigo.get('DEP-CENTRAL') || null;
      const prodTermId = ubicByCodigo.get('PROD-TERM') || depCentralId;

      const stockInicialPendiente = [];

      for (let i = 0; i < rows.length; i++) {
        try {
          const r = normalizeRow(rows[i], PRODUCTO_ALIASES);
          const nombre = sanitizeCsvText(r.nombre || '', 'nombre');
          if (!nombre) {
            if (dryRun) {
              errors.push({ fila: i + 1, campo: 'nombre', motivo: 'falta nombre obligatorio' });
              continue;
            }
            importAbort(i, 'nombre', 'falta nombre obligatorio');
          }

          const codigo = sanitizeCsvText(r.codigo || r.sku || '', 'codigo');
          const provKey = sanitizeCsvText(r.proveedor || '', 'proveedor').toLowerCase();
          const proveedor_id = provKey ? (provByName.get(provKey) || null) : null;
          const hasFab = r.se_fabrica !== undefined && String(r.se_fabrica).trim() !== '';
          const hasComp = r.se_compra !== undefined && String(r.se_compra).trim() !== '';
          const hasVend = r.se_vende !== undefined && String(r.se_vende).trim() !== '';
          const hasLote = r.requiere_lote !== undefined && String(r.requiere_lote).trim() !== '';

          const se_fabrica = hasFab ? parseBool(r.se_fabrica) : false;
          const se_compra = hasComp ? parseBool(r.se_compra) : !se_fabrica;
          const se_vende = hasVend ? parseBool(r.se_vende) : true;
          const requiere_lote = hasLote ? parseBool(r.requiere_lote) : false;
          const precio = parseArNumber(r.precio, 0);
          const costo = r.costo !== undefined && r.costo !== ''
            ? parseArNumber(r.costo, 0)
            : (se_compra && !se_fabrica ? precio : 0);
          const initialStock = parseArNumber(r.stock, 0);

          const payload = {
            codigo,
            nombre,
            descripcion: sanitizeRichHtml(sanitizeCsvText(r.descripcion || '', 'descripcion')),
            tipo: sanitizeCsvText(r.tipo || 'almacenable', 'tipo') || 'almacenable',
            categoria: sanitizeCsvText(r.categoria || (se_fabrica ? 'Calzado' : 'Otros insumos'), 'categoria'),
            proveedor_id,
            se_fabrica,
            se_compra,
            se_vende,
            requiere_lote,
            costo,
            precio,
            alicuota_iva: r.alicuota_iva !== undefined && r.alicuota_iva !== '' ? parseArNumber(r.alicuota_iva, 21) : 21,
            alicuota_iva_compra: r.alicuota_iva_compra !== undefined && r.alicuota_iva_compra !== ''
              ? parseArNumber(r.alicuota_iva_compra, 21)
              : (r.alicuota_iva !== undefined && r.alicuota_iva !== '' ? parseArNumber(r.alicuota_iva, 21) : 21),
            udm: sanitizeCsvText(r.udm || (se_fabrica ? 'pares' : 'unidades'), 'udm'),
            minimo_compra: parseArNumber(r.minimo_compra, 0),
            stock_minimo: parseArNumber(r.stock_minimo, 0),
          };
          const cf = extractCsvCustomFields(rows[i]);
          if (Object.keys(cf).length > 0) payload.custom_fields = cf;

          const existing = (codigo && byCodigo.get(codigo.toLowerCase()))
            || byNombre.get(nombre.toLowerCase());

          if (existing && plantillasConMov.has(Number(existing.id)) && existing.tipo && payload.tipo !== existing.tipo) {
            throw new Error(`No se puede cambiar el tipo estructural ("${existing.tipo}" -> "${payload.tipo}") de una plantilla con movimientos de stock`);
          }

          plantillaRepo.validate({
            ...payload,
            se_fabrica: payload.se_fabrica ? 1 : 0,
            se_compra: payload.se_compra ? 1 : 0,
            se_vende: payload.se_vende ? 1 : 0,
            requiere_lote: payload.requiere_lote ? 1 : 0,
          }, { partial: Boolean(existing) });

          if (existing) {
            updatePlantilla(existing.id, payload);
            const vars = varsByPlantillaId.get(existing.id) || [];
            for (const v of vars) {
              updateProducto(v.id, {
                costo,
                precio,
                minimo_compra: payload.minimo_compra,
                stock_minimo: payload.stock_minimo,
              }, { origen: 'importacion', observacion: 'Importación CSV' });
            }
            updated++;
          } else {
            const createdRes = createPlantilla(payload);
            const pltId = createdRes?.plantilla_id || createdRes?.id || createdRes;
            const rec = { id: pltId, codigo, nombre, tipo: payload.tipo };
            if (codigo) byCodigo.set(codigo.toLowerCase(), rec);
            byNombre.set(nombre.toLowerCase(), rec);

            if (initialStock > 0 && virtAjusteId) {
              const destId = se_fabrica ? prodTermId : depCentralId;
              if (destId) stockInicialPendiente.push({ pltId, destId, cantidad: initialStock });
            }
            created++;
          }
        } catch (e) {
          if (dryRun) {
            errors.push({ fila: i + 1, campo: 'registro', motivo: e.message });
          } else {
            if (e.statusCode === 400 && String(e.message).includes('Importación abortada')) throw e;
            importAbort(i, 'registro', e.message);
          }
        }
      }

      // Batching: resolver variantes nuevas en 1 sola consulta y crear 1 operación de stock por ubicación destino
      if (stockInicialPendiente.length > 0 && virtAjusteId) {
        const newPltIds = [...new Set(stockInicialPendiente.map(s => Number(s.pltId)))];
        const newVars = productoRepo.whereIn('plantilla_id', newPltIds).all();
        const firstVarByPlt = new Map();
        for (const v of newVars) {
          if (!firstVarByPlt.has(Number(v.plantilla_id))) firstVarByPlt.set(Number(v.plantilla_id), v);
        }
        const stockInicialPorDestino = new Map();
        for (const item of stockInicialPendiente) {
          const targetVar = firstVarByPlt.get(Number(item.pltId));
          if (!targetVar) continue;
          if (!stockInicialPorDestino.has(item.destId)) stockInicialPorDestino.set(item.destId, []);
          stockInicialPorDestino.get(item.destId).push({ producto_id: targetVar.id, cantidad: item.cantidad });
        }
        for (const [destId, lineas] of stockInicialPorDestino.entries()) {
          if (lineas.length > 0) {
            createOperacionStock({
              tipo: 'ajuste',
              estado: 'Confirmado',
              ubicacion_origen_id: virtAjusteId,
              ubicacion_destino_id: destId,
              motivo: 'Stock inicial por importación CSV (lote)',
              referencia_tipo: 'importacion',
              referencia_id: null,
              lineas,
            });
          }
        }
      }

      if (dryRun) {
        throw new DryRunRollback({ ok: errors.length === 0, dryRun: true, created, updated, errors });
      }
      return { created, updated, errors: [] };
    });
  } catch (err) {
    if (err instanceof DryRunRollback) return err.result;
    throw err;
  }
}

export class ImportService {
  constructor(deps = {}) {
    this.importContactosFn = deps.importContactos || importContactos;
    this.importProductosFn = deps.importProductos || importProductos;
  }

  importContactos(rows, opts = {}, user = null) {
    return this.importContactosFn(rows, opts, user);
  }

  importProductos(rows, opts = {}, user = null) {
    return this.importProductosFn(rows, opts, user);
  }
}

export const defaultImportService = new ImportService();
