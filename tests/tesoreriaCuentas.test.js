import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { initDb, runWithDatabase, closeConnection, getDbPath } from '../src/db.js';
import { BaseRepository } from '../src/core/BaseRepository.js';
import { MODELS } from '../src/db/models.js';
import * as tesSvc from '../src/modules/tesoreria/services/tesoreriaService.js';
import * as contactoSvc from '../src/modules/contactos/services/contactoService.js';
import * as ventaSvc from '../src/modules/ventas/services/ventaService.js';

const cuentasRepo = new BaseRepository({ model: MODELS.cuentas });
const asientosRepo = new BaseRepository({ model: MODELS.asientos });
const asientoLineasRepo = new BaseRepository({ model: MODELS.asiento_lineas });

const TEST_DB = 'test_suite_tes_cuentas';

function cleanupDb() {
  closeConnection(TEST_DB);
  for (const ext of ['', '-shm', '-wal']) {
    const f = `${getDbPath(TEST_DB)}${ext}`;
    if (fs.existsSync(f)) fs.unlinkSync(f);
  }
}

test('Tesorería Cuentas: apertura, ajuste de saldo y transferencia generan asientos con plan_cuenta_id', (t) => {
  cleanupDb();
  initDb(TEST_DB);
  t.after(() => cleanupDb());

  runWithDatabase(TEST_DB, () => {
    // 1. Alta con saldo inicial -> asiento apertura_cuenta sin duplicar saldo
    const ctaId = tesSvc.createCuenta({
      nombre: 'Banco Galicia Test',
      tipo: 'banco',
      saldo_inicial: 25000,
      fecha: '2026-11-14',
    });
    const cta = cuentasRepo.findById(ctaId);
    assert.equal(cta.saldo_inicial, 25000);
    assert.equal(tesSvc.recalcCuentaSaldo(ctaId), 25000);

    const asientoAp = asientosRepo.query().where('tipo_origen', 'apertura_cuenta').where('origen_id', ctaId).get();
    assert.ok(asientoAp, 'Debe generar asiento de apertura_cuenta');
    const linesAp = asientoLineasRepo.query().where('asiento_id', asientoAp.id).all();
    assert.equal(linesAp.length, 2);
    assert.ok(linesAp.every(l => l.plan_cuenta_id !== null), 'Las líneas de apertura deben tener plan_cuenta_id');
    assert.equal(linesAp.reduce((s, l) => s + l.debe, 0), 25000);
    assert.equal(linesAp.reduce((s, l) => s + l.haber, 0), 25000);

    // 2. Ajuste / arqueo de saldo -> asiento ajuste_saldo sin pisar saldo_inicial
    const aj = tesSvc.ajustarSaldoCuenta(ctaId, {
      nuevo_saldo: 24500,
      fecha: '2026-11-14',
      motivo: 'Comisión bancaria',
    });
    assert.equal(aj.diferencia, -500);
    assert.equal(aj.saldo_nuevo, 24500);
    const ctaAfterAj = cuentasRepo.findById(ctaId);
    assert.equal(ctaAfterAj.saldo_inicial, 25000);
    assert.equal(ctaAfterAj.saldo_actual, 24500);

    // 3. Transferencia entre cuentas -> asiento con diario_id y plan_cuenta_id
    const cajaId = tesSvc.createCuenta({ nombre: 'Caja Chica Test', tipo: 'efectivo', saldo_inicial: 0 });
    const trAsientoId = tesSvc.createTransferencia({
      fecha: '2026-11-14',
      cuenta_origen_id: ctaId,
      cuenta_destino_id: cajaId,
      monto: 4500,
      concepto: 'Extracción para caja chica',
    });
    const trAsiento = asientosRepo.findById(trAsientoId);
    assert.equal(trAsiento.tipo_origen, 'transferencia');
    assert.ok(trAsiento.diario_id !== null, 'La transferencia debe asociarse a un diario');
    assert.equal(tesSvc.recalcCuentaSaldo(ctaId), 20000);
    assert.equal(tesSvc.recalcCuentaSaldo(cajaId), 4500);
  });
});

test('Dashboard Summary: calcula ventas del día, facturación fiscal, cobros, pagos y filtra por período', (t) => {
  cleanupDb();
  initDb(TEST_DB);
  t.after(() => cleanupDb());

  runWithDatabase(TEST_DB, () => {
    const cliId = contactoSvc.createContacto({ nombre: 'Cliente Dash', es_cliente: 1, es_proveedor: 1, condicion_iva: 'Consumidor Final' });
    const ctaId = tesSvc.createCuenta({ nombre: 'Caja Dash', tipo: 'efectivo', saldo_inicial: 50000 });
    const hoy = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);

    // Venta fiscal hoy ($1000) + venta no fiscal hoy ($300) + venta fiscal mes anterior ($500)
    ventaSvc.createVenta({
      contacto_id: cliId,
      caracter: 'fiscal',
      tipo_comprobante: 'FA-B',
      fecha: hoy,
      neto: 1000,
      total: 1000,
      estado: 'Confirmada',
    });
    ventaSvc.createVenta({
      contacto_id: cliId,
      caracter: 'interno',
      tipo_comprobante: 'NV',
      fecha: hoy,
      neto: 300,
      total: 300,
      estado: 'Confirmada',
    });
    ventaSvc.createVenta({
      contacto_id: cliId,
      caracter: 'fiscal',
      tipo_comprobante: 'FA-B',
      fecha: '2026-01-10',
      neto: 500,
      total: 500,
      estado: 'Confirmada',
    });

    tesSvc.createCobro({
      contacto_id: cliId,
      cuenta_id: ctaId,
      metodo: 'Efectivo',
      fecha: hoy,
      monto: 750,
      estado: 'Confirmado',
    });
    tesSvc.createPago({
      contacto_id: cliId,
      cuenta_id: ctaId,
      metodo: 'Efectivo',
      fecha: hoy,
      monto: 200,
      estado: 'Confirmado',
    });

    const dashHoy = tesSvc.getDashboardSummary({ periodo: 'hoy' });
    assert.equal(dashHoy.kpis_periodo.ventas_hoy, 1300);
    assert.equal(dashHoy.kpis_periodo.ventas_hoy_cantidad, 2);
    assert.equal(dashHoy.kpis_periodo.facturacion_hoy, 1000);
    assert.equal(dashHoy.kpis_periodo.facturacion_periodo, 1000);
    assert.equal(dashHoy.kpis_periodo.cobros_periodo, 750);
    assert.equal(dashHoy.kpis_periodo.pagos_periodo, 200);

    const dashEnero = tesSvc.getDashboardSummary({ periodo: 'custom', desde: '2026-01-01', hasta: '2026-01-31' });
    assert.equal(dashEnero.kpis_periodo.ventas_periodo, 500);
    assert.equal(dashEnero.kpis_periodo.facturacion_periodo, 500);
    assert.equal(dashEnero.kpis_periodo.cobros_periodo, 0);
    assert.equal(dashEnero.kpis_periodo.ventas_hoy, 1300);
  });
});
