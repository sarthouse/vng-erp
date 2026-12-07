import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

import { initDb, runWithDatabase, closeConnection, getDbPath } from '../src/db.js';
import { MODELS } from '../src/db/models.js';
import { BaseRepository } from '../src/core/BaseRepository.js';
import {
  ESTADOS_VENTA,
  ETAPAS_OPORTUNIDAD,
  MOTIVOS_PERDIDA_CRM,
  CANALES_COMUNICACION,
} from '../src/core/stateMachine.js';
import { defaultCrmPipelineService } from '../src/modules/crm/services/crmPipelineService.js';
import { defaultCrmAnalyticsService } from '../src/modules/crm/services/crmAnalyticsService.js';

const contactoRepo = new BaseRepository({ model: MODELS.contactos });
const ventaRepo = new BaseRepository({ model: MODELS.ventas });
const cajaSesionRepo = new BaseRepository({ model: MODELS.caja_sesiones });
const cajaMovRepo = new BaseRepository({ model: MODELS.caja_movimientos });

async function withIsolatedDb(fn) {
  const dbName = `test_crm_an_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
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

test('CRM Fase 4: analíticas de embudo, canales, RFM y campaña de reactivación con opt-out', async () => {
  await withIsolatedDb(() => {
    const ctoVip = contactoRepo.create({
      nombre: 'Cliente VIP',
      es_cliente: 1,
      email: 'vip@example.com',
      acepta_marketing: 1,
    });
    const ctoRiesgo = contactoRepo.create({
      nombre: 'Cliente Riesgo',
      es_cliente: 1,
      email: 'riesgo@example.com',
      acepta_marketing: 1,
    });
    const ctoOptOut = contactoRepo.create({
      nombre: 'Cliente Riesgo Baja',
      es_cliente: 1,
      email: 'optout@example.com',
      acepta_marketing: 0,
    });

    // Oportunidades: 1 ganada, 1 perdida por Precio => 50% conversión
    const op1 = defaultCrmPipelineService.createOportunidad({ contacto_id: ctoVip, titulo: 'Op 1', valor_estimado: 50000 });
    defaultCrmPipelineService.moverEtapa(op1.id, { etapa: ETAPAS_OPORTUNIDAD.GANADO });

    const op2 = defaultCrmPipelineService.createOportunidad({ contacto_id: ctoRiesgo, titulo: 'Op 2', valor_estimado: 30000 });
    defaultCrmPipelineService.moverEtapa(op2.id, { etapa: ETAPAS_OPORTUNIDAD.PERDIDO, motivo_perdida: MOTIVOS_PERDIDA_CRM.PRECIO });

    const cuenta = new BaseRepository({ model: MODELS.cuentas }).query().get()
      || { id: new BaseRepository({ model: MODELS.cuentas }).create({ nombre: 'Caja Test', tipo: 'efectivo', saldo: 0 }) };
    const sesionId = cajaSesionRepo.create({
      cuenta_id: cuenta.id,
      fecha_apertura: '2026-12-01',
      saldo_inicial: 0,
    });
    // Ventas confirmadas para RFM y canales (fechaRef = 2026-12-05)
    for (let i = 1; i <= 3; i++) {
      const vid = ventaRepo.create({
        numero: `FA-0001-0000000${i}`,
        fecha: '2026-12-01',
        contacto_id: ctoVip,
        estado: ESTADOS_VENTA.CONFIRMADA,
        total: 50000,
      });
      cajaMovRepo.create({
        caja_sesion_id: sesionId,
        tipo: 'venta',
        monto: 50000,
        venta_id: vid,
        fecha: '2026-12-01',
      });
    }
    ventaRepo.create({
      numero: 'FA-0001-00000004',
      fecha: '2026-09-10', // ~86 días antes de 2026-12-05 => En Riesgo
      contacto_id: ctoRiesgo,
      estado: ESTADOS_VENTA.CONFIRMADA,
      total: 40000,
    });
    ventaRepo.create({
      numero: 'FA-0001-00000005',
      fecha: '2026-09-10',
      contacto_id: ctoOptOut,
      estado: ESTADOS_VENTA.CONFIRMADA,
      total: 25000,
    });

    const summary = defaultCrmAnalyticsService.getAnalyticsSummary({ fechaReferencia: '2026-12-05' });
    assert.equal(summary.pipeline.ganadas, 1);
    assert.equal(summary.pipeline.perdidas, 1);
    assert.equal(summary.pipeline.tasa_conversion_pct, 50);
    assert.equal(summary.pipeline.motivos_perdida[0].motivo, MOTIVOS_PERDIDA_CRM.PRECIO);

    const canalPos = summary.por_canal.find((c) => c.canal === 'pos');
    assert.equal(canalPos.cantidad, 3);
    assert.equal(canalPos.total, 150000);

    const rfmVip = summary.rfm.find((r) => r.contacto_id === ctoVip);
    const rfmRiesgo = summary.rfm.find((r) => r.contacto_id === ctoRiesgo);
    assert.equal(rfmVip.segmento, 'VIP');
    assert.equal(rfmRiesgo.segmento, 'En Riesgo');

    // Campaña a segmento "En Riesgo": 1 encolado, 1 suprimido por opt-out
    const camp = defaultCrmAnalyticsService.encolarCampanaReactivacion({
      segmento: 'En Riesgo',
      canal: CANALES_COMUNICACION.EMAIL_FLUENTCRM,
      campana_key: '2026-12',
      fechaReferencia: '2026-12-05',
    });
    assert.equal(camp.total_objetivo, 2);
    assert.equal(camp.encolados, 1);
    assert.equal(camp.suprimidos, 1);

    // Re-ejecutar misma campaña deduplica
    const camp2 = defaultCrmAnalyticsService.encolarCampanaReactivacion({
      segmento: 'En Riesgo',
      canal: CANALES_COMUNICACION.EMAIL_FLUENTCRM,
      campana_key: '2026-12',
      fechaReferencia: '2026-12-05',
    });
    assert.equal(camp2.deduplicados, 2);
  });
});
