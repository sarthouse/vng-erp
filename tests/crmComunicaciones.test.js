import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

import { initDb, runWithDatabase, closeConnection, getDbPath } from '../src/db.js';
import { MODELS } from '../src/db/models.js';
import { BaseRepository } from '../src/core/BaseRepository.js';
import { CANALES_COMUNICACION, ESTADOS_OUTBOX_CRM } from '../src/core/stateMachine.js';
import { createCrmChannelAdapter } from '../src/modules/crm/services/crmChannelAdapters.js';
import { CrmComunicacionesService } from '../src/modules/crm/services/crmComunicacionesService.js';

const contactoRepo = new BaseRepository({ model: MODELS.contactos });

async function withIsolatedDb(fn) {
  const dbName = `test_crm_com_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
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

test('CRM Fase 2: enmascara credenciales, deduplica outbox y suprime opt-out / sin email', async () => {
  await withIsolatedDb(() => {
    const svc = new CrmComunicacionesService();

    const saved = svc.saveCanalConfig({
      canal: CANALES_COMUNICACION.EMAIL_FLUENTCRM,
      activo: 1,
      endpoint_url: 'https://tienda.example.com/wp-json/fluent/hook',
      api_key_enc: 'secreto-super-123',
    });
    assert.equal(saved.api_key_enc, '********');
    assert.equal(saved.has_api_key, true);

    // Reenviar enmascarado preserva el secreto real
    const resaved = svc.saveCanalConfig({
      canal: CANALES_COMUNICACION.EMAIL_FLUENTCRM,
      activo: 1,
      endpoint_url: 'https://tienda.example.com/wp-json/fluent/hook-v2',
      api_key_enc: '********',
    });
    assert.equal(resaved.has_api_key, true);

    const rawRow = svc.canalRepo.query().where('canal', CANALES_COMUNICACION.EMAIL_FLUENTCRM).get();
    assert.equal(rawRow.api_key_enc, 'secreto-super-123');

    const ctoOptOut = contactoRepo.create({
      nombre: 'Cliente Baja',
      es_cliente: 1,
      email: 'baja@example.com',
      acepta_marketing: 0,
    });
    const sup = svc.encolarMensaje({
      contacto_id: ctoOptOut,
      evento: 'promo_invierno',
      canal: CANALES_COMUNICACION.EMAIL_FLUENTCRM,
      mensaje: '20% OFF',
      transaccional: false,
    });
    assert.equal(sup.outbox.estado, ESTADOS_OUTBOX_CRM.SUPPRESSED);

    // Idempotencia
    const ctoOk = contactoRepo.create({
      nombre: 'Cliente OK',
      es_cliente: 1,
      email: 'ok@example.com',
      telefono: '+5491155551234',
      acepta_marketing: 1,
    });
    const m1 = svc.encolarMensaje({
      contacto_id: ctoOk,
      evento: 'alta_lealtad',
      canal: CANALES_COMUNICACION.EMAIL_FLUENTCRM,
      mensaje: 'Bienvenido',
      idempotency_key: 'alta:100',
    });
    const m2 = svc.encolarMensaje({
      contacto_id: ctoOk,
      evento: 'alta_lealtad',
      canal: CANALES_COMUNICACION.EMAIL_FLUENTCRM,
      mensaje: 'Bienvenido',
      idempotency_key: 'alta:100',
    });
    assert.equal(m1.outbox.id, m2.outbox.id);
    assert.equal(m2.deduplicated, true);
  });
});

test('CRM Fase 2: despacho con adaptadores FluentCRM/WhatsApp, fallo y reintento exitoso', async () => {
  await withIsolatedDb(async () => {
    let shouldFail = true;
    const mockFetch = async () => {
      if (shouldFail) {
        return { ok: false, status: 500, statusText: 'Server Error', text: async () => 'Down' };
      }
      return { ok: true, status: 200, json: async () => ({ id: 'fc-msg-999' }) };
    };

    const svc = new CrmComunicacionesService({
      adapterFactory: (canal) => createCrmChannelAdapter(canal, { fetchFn: mockFetch }),
    });

    svc.saveCanalConfig({
      canal: CANALES_COMUNICACION.EMAIL_FLUENTCRM,
      activo: 1,
      endpoint_url: 'https://tienda.example.com/hook',
      api_key_enc: 'tok-1',
    });
    svc.saveCanalConfig({
      canal: CANALES_COMUNICACION.WHATSAPP,
      activo: 1,
    });

    const ctoId = contactoRepo.create({
      nombre: 'Juan Perez',
      es_cliente: 1,
      email: 'juan@example.com',
      telefono: '+54 9 11 4444-5555',
    });

    const { outbox: q1 } = svc.encolarMensaje({
      contacto_id: ctoId,
      evento: 'stock_repuesto',
      canal: CANALES_COMUNICACION.EMAIL_FLUENTCRM,
      asunto: 'Volvió tu talle',
      mensaje: 'Ya disponible en tienda.',
      transaccional: true,
    });

    const d1 = await svc.despacharPendientes();
    assert.equal(d1.procesados, 1);
    assert.equal(d1.resultados[0].estado, ESTADOS_OUTBOX_CRM.FAILED);

    shouldFail = false;
    const retried = await svc.reintentarOutbox(q1.id);
    assert.equal(retried.estado, ESTADOS_OUTBOX_CRM.ACCEPTED);
    assert.equal(retried.external_message_id, 'fc-msg-999');

    // WhatsApp fallback wa.me cuando no hay Cloud API token
    const { outbox: waMsg } = svc.encolarMensaje({
      contacto_id: ctoId,
      evento: 'pedido_listo',
      canal: CANALES_COMUNICACION.WHATSAPP,
      mensaje: 'Tu pedido está listo',
      transaccional: true,
    });
    const d2 = await svc.despacharPendientes();
    assert.equal(d2.resultados[0].id, waMsg.id);
    assert.equal(d2.resultados[0].estado, ESTADOS_OUTBOX_CRM.ACCEPTED);
    assert.ok(String(d2.resultados[0].wa_link || '').startsWith('https://wa.me/5491144445555'));
  });
});
