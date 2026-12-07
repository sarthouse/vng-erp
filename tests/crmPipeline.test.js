import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

import { initDb, runWithDatabase, closeConnection, getDbPath } from '../src/db.js';
import { MODELS } from '../src/db/models.js';
import { BaseRepository } from '../src/core/BaseRepository.js';
import {
  ETAPAS_OPORTUNIDAD,
  MOTIVOS_PERDIDA_CRM,
  TIPOS_PRODUCTO,
  TIPOS_OPERACION_STOCK,
  ESTADOS_OP_STOCK,
  CANALES_COMUNICACION,
} from '../src/core/stateMachine.js';
import * as prodSvc from '../src/modules/inventario/services/productoService.js';
import * as opStockSvc from '../src/modules/inventario/services/operacionStockService.js';
import { registerDomainSubscribers } from '../src/modules/domainEvents.js';
import { defaultCrmPipelineService } from '../src/modules/crm/services/crmPipelineService.js';

const contactoRepo = new BaseRepository({ model: MODELS.contactos });
const productoRepo = new BaseRepository({ model: MODELS.productos });
const ubicacionRepo = new BaseRepository({ model: MODELS.ubicaciones });

async function withIsolatedDb(fn) {
  const dbName = `test_crm_p1_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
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

test('CRM Fase 1: pipeline, motivo obligatorio al perder, lista de espera y aviso automático por ingreso de stock', async () => {
  await withIsolatedDb(() => {
    registerDomainSubscribers();
    const ctoId = contactoRepo.create({
      nombre: 'Tienda Norte',
      es_cliente: 1,
      email: 'compras@tiendanorte.com',
    });

    const pltId = prodSvc.createPlantilla({
      nombre: 'Bota Touring',
      codigo: 'BOT-T1',
      tipo: TIPOS_PRODUCTO.ALMACENABLE,
      udm: 'pares',
    });
    const prod = productoRepo.query().where('plantilla_id', pltId).get();

    const op = defaultCrmPipelineService.createOportunidad({
      contacto_id: ctoId,
      titulo: 'Pedido 10 pares Talle 42',
      valor_estimado: 450000,
      origen_canal: 'whatsapp',
      producto_esperado_id: prod.id,
    });
    assert.equal(op.etapa, ETAPAS_OPORTUNIDAD.LEAD);

    // Exige motivo al marcar Perdido
    assert.throws(
      () => defaultCrmPipelineService.moverEtapa(op.id, { etapa: ETAPAS_OPORTUNIDAD.PERDIDO }),
      /motivo de pérdida/i,
    );

    // Perdida por Stock / Talle => registra en crm_lista_espera_stock
    const perdida = defaultCrmPipelineService.moverEtapa(op.id, {
      etapa: ETAPAS_OPORTUNIDAD.PERDIDO,
      motivo_perdida: MOTIVOS_PERDIDA_CRM.STOCK_TALLE,
      producto_esperado_id: prod.id,
    });
    assert.equal(perdida.etapa, ETAPAS_OPORTUNIDAD.PERDIDO);

    const pendientes = defaultCrmPipelineService.listListaEspera({ producto_id: prod.id, soloPendientes: true });
    assert.equal(pendientes.length, 1);
    assert.equal(pendientes[0].contacto_id, ctoId);

    // Ingreso de stock dispara notificación automática vía domainEvents
    const ubiId = ubicacionRepo.create({ codigo: 'DEP-CRM', nombre: 'Depósito CRM', tipo: 'interna' });
    opStockSvc.createOperacionStock({
      tipo: TIPOS_OPERACION_STOCK.RECEPCION,
      ubicacion_destino_id: ubiId,
      estado: ESTADOS_OP_STOCK.CONFIRMADO,
      lineas: [{ producto_id: prod.id, cantidad: 5 }],
    });

    const postPendientes = defaultCrmPipelineService.listListaEspera({ producto_id: prod.id, soloPendientes: true });
    assert.equal(postPendientes.length, 0);

    const timeline = defaultCrmPipelineService.getContactoTimeline(ctoId);
    assert.ok(timeline.some((t) => t.tipo === 'interaccion' && String(t.titulo).includes('Stock disponible')));
  });
});

test('CRM Fase 1: conversión 1-clic a Presupuesto y bloqueo de transición desde Ganado', async () => {
  await withIsolatedDb(() => {
    const ctoId = contactoRepo.create({ nombre: 'Moto Centro', es_cliente: 1 });
    const op = defaultCrmPipelineService.createOportunidad({
      contacto_id: ctoId,
      titulo: 'Equipamiento Flota',
      valor_estimado: 1200000,
    });

    const conv = defaultCrmPipelineService.convertirAPresupuesto(op.id, { total_pares: 20 });
    assert.ok(conv.presupuesto_id > 0);
    assert.equal(conv.oportunidad.etapa, ETAPAS_OPORTUNIDAD.PRESUPUESTO);

    defaultCrmPipelineService.createInteraccion({
      contacto_id: ctoId,
      oportunidad_id: op.id,
      canal: CANALES_COMUNICACION.WHATSAPP,
      mensaje: 'Enviado presupuesto por WhatsApp',
    });

    const ganada = defaultCrmPipelineService.moverEtapa(op.id, { etapa: ETAPAS_OPORTUNIDAD.GANADO });
    assert.equal(ganada.probabilidad, 100);

    assert.throws(
      () => defaultCrmPipelineService.moverEtapa(op.id, { etapa: ETAPAS_OPORTUNIDAD.LEAD }),
      /Transición inválida/i,
    );

    const tl = defaultCrmPipelineService.getContactoTimeline(ctoId);
    assert.ok(tl.some((t) => t.tipo === 'presupuesto' && t.id === conv.presupuesto_id));
    assert.ok(tl.some((t) => t.tipo === 'interaccion' && t.canal === CANALES_COMUNICACION.WHATSAPP));
  });
});
