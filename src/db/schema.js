import {
  buildTablesSql,
  buildAllIndexesSql,
  buildViewsSql,
  buildSchemaSql,
  syncModelColumns,
} from '../core/schemaBuilder.js';
import { MODELS, VIEWS } from './models.js';

export function applySchema(db) {
  const models = Object.values(MODELS);
  db.exec('BEGIN');
  try {
    db.exec(buildTablesSql(models));
    syncModelColumns(db, models);
    db.exec(buildAllIndexesSql(models));
    db.exec(buildViewsSql(VIEWS));
    db.exec("UPDATE diarios SET es_fiscal = 1 WHERE caracter = 'fiscal' AND es_fiscal = 0");

    const vProdCols = db.prepare('PRAGMA table_info(v_productos)').all();
    if (!vProdCols.some(c => c.name === 'costo') || !vProdCols.some(c => c.name === 'custom_fields_json') || !vProdCols.some(c => c.name === 'stock_fisico')) {
      db.exec('DROP VIEW IF EXISTS v_productos');
      db.exec(buildSchemaSql([], VIEWS.filter(v => v.name === 'v_productos')));
    }
    const vPltCols = db.prepare('PRAGMA table_info(v_plantillas)').all();
    if (!vPltCols.some(c => c.name === 'imagen_url')) {
      db.exec('DROP VIEW IF EXISTS v_plantillas');
      db.exec(buildSchemaSql([], VIEWS.filter(v => v.name === 'v_plantillas')));
    }

    // Normalizar permisos legacy de grupos (compras.*/ventas.* -> comercial.*)
    const grupos = db.prepare('SELECT id, permisos_json FROM grupos').all();
    const updGrupo = db.prepare('UPDATE grupos SET permisos_json = ? WHERE id = ?');
    for (const g of grupos) {
      let perms;
      try { perms = JSON.parse(g.permisos_json || '[]'); } catch { continue; }
      if (!Array.isArray(perms)) continue;
      let changed = false;
      const next = [];
      const seen = new Set();
      for (const p of perms) {
        let mapped = p;
        if (p === 'compras.ver' || p === 'ventas.ver') { mapped = 'comercial.ver'; changed = true; }
        else if (p === 'compras.editar' || p === 'ventas.editar') { mapped = 'comercial.editar'; changed = true; }
        if (!seen.has(mapped)) { seen.add(mapped); next.push(mapped); }
      }
      if (changed) updGrupo.run(JSON.stringify(next), g.id);
    }

    db.exec(`
      DELETE FROM stock_quants
      WHERE id NOT IN (
        SELECT MIN(id)
        FROM stock_quants
        GROUP BY producto_id, ubicacion_id, COALESCE(lote_id, 0), COALESCE(TRIM(lote), '')
      );
      CREATE UNIQUE INDEX IF NOT EXISTS idx_quants_prod_ubic_lote_uniq
      ON stock_quants(producto_id, ubicacion_id, COALESCE(lote_id, 0), lote);
    `);

    db.exec(`
      UPDATE stock_quants
      SET cantidad_reservada = COALESCE((
        SELECT SUM(osl.cantidad)
        FROM operacion_stock_lineas osl
        JOIN operaciones_stock os ON os.id = osl.operacion_id
        JOIN ubicaciones u ON u.id = os.ubicacion_origen_id
        WHERE os.estado = 'Borrador'
          AND os.tipo IN ('entrega', 'remito_taller', 'traslado')
          AND u.tipo IN ('interna', 'dedicada')
          AND osl.producto_id = stock_quants.producto_id
          AND os.ubicacion_origen_id = stock_quants.ubicacion_id
          AND COALESCE(TRIM(osl.lote), '') = COALESCE(TRIM(stock_quants.lote), '')
      ), 0)
    `);

    db.exec('COMMIT');
  } catch (err) {
    try { db.exec('ROLLBACK'); } catch { /* ignore rollback error */ }
    throw err;
  }
}
