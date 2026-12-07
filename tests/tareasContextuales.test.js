import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

import { initDb, runWithDatabase, closeConnection, getDbPath } from '../src/db.js';
import * as tareaSvc from '../src/modules/proyectos/services/tareaService.js';

async function withIsolatedDb(fn) {
  const dbName = `test_ctx_tasks_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  initDb(dbName);
  try {
    return await runWithDatabase(dbName, () => fn());
  } finally {
    closeConnection(dbName);
    const dbPath = getDbPath(dbName);
    for (const suf of ['', '-wal', '-shm']) {
      if (fs.existsSync(dbPath + suf)) fs.unlinkSync(dbPath + suf);
    }
  }
}

test('Tareas Contextuales: filtra por referencia_tipo y referencia_id sin mezclar entidades', async () => {
  await withIsolatedDb(() => {
    tareaSvc.createTarea({ titulo: 'Seguimiento Venta #10', referencia_tipo: 'venta', referencia_id: 10 });
    tareaSvc.createTarea({ titulo: 'Llamar Contacto #10', referencia_tipo: 'contacto', referencia_id: 10 });
    tareaSvc.createTarea({ titulo: 'Revisar Venta #20', referencia_tipo: 'venta', referencia_id: 20 });

    const v10 = tareaSvc.listTareas({ referencia_tipo: 'venta', referencia_id: 10 });
    assert.equal(v10.length, 1);
    assert.equal(v10[0].titulo, 'Seguimiento Venta #10');

    const c10 = tareaSvc.listTareas({ referencia_tipo: 'contacto', referencia_id: 10 });
    assert.equal(c10.length, 1);
    assert.equal(c10[0].titulo, 'Llamar Contacto #10');
  });
});
