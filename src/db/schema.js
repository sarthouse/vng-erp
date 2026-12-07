import {
  buildTablesSql,
  buildAllIndexesSql,
  buildViewsSql,
  syncModelColumns,
} from '../core/schemaBuilder.js';
import { MODELS, VIEWS } from './models.js';
import { runSchemaDataMigrations, runPostSchemaMigrations } from './migrations.js';

export function applySchema(db) {
  const models = Object.values(MODELS);
  db.exec('BEGIN');
  try {
    db.exec(buildTablesSql(models));
    syncModelColumns(db, models);
    db.exec(buildAllIndexesSql(models));
    db.exec(buildViewsSql(VIEWS));
    runSchemaDataMigrations(db);
    db.exec('COMMIT');
  } catch (err) {
    try { db.exec('ROLLBACK'); } catch { /* ignore rollback error */ }
    throw err;
  }
  runPostSchemaMigrations(db);
}
