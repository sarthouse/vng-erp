import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { initDb, runWithDatabase, closeConnection, getDbPath, db } from '../src/db.js';
import { MODELS } from '../src/db/models.js';
import { BaseRepository } from '../src/core/BaseRepository.js';
import { runWithEmpresa } from '../src/core/empresaContext.js';
import * as configSvc from '../src/services/config/configService.js';
import * as authSvc from '../src/services/auth/authService.js';

function withIsolatedDb(fn) {
  const dbName = `test_multiemp_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  initDb(dbName);
  try {
    return runWithDatabase(dbName, () => fn());
  } finally {
    closeConnection(dbName);
    for (const ext of ['', '-shm', '-wal']) {
      fs.rmSync(`${getDbPath(dbName)}${ext}`, { force: true });
    }
  }
}

test('Multi-Empresa: PV 0001 y PV 0002 independientes por Empresa/CUIT sin colisiones', () => {
  withIsolatedDb(() => {
    configSvc.updateEmpresaConfig({ razon_social: 'Empresa Alpha SA', cuit: '30-71111111-1' }, 1);
    const empBId = configSvc.createEmpresa({
      razon_social: 'Empresa Beta SRL',
      nombre_fantasia: 'Beta',
      cuit: '30-72222222-2',
      condicion_iva: 'Responsable Inscripto',
    });

    // Crear PV 0002 en Empresa A (1) y PV 0002 en Empresa B (empBId)
    const pvA2 = runWithEmpresa(1, () => configSvc.createPuntoVenta({ numero: 2, nombre: 'Sucursal Alpha 2', es_electronica: 1 }));
    const pvB2 = runWithEmpresa(empBId, () => configSvc.createPuntoVenta({ numero: 2, nombre: 'Sucursal Beta 2', es_electronica: 1 }));
    assert.ok(pvA2 > 0);
    assert.ok(pvB2 > 0);

    // Secuencias independientes por (empresa_id, tipo_comprobante_code, punto_venta)
    const nA1 = configSvc.reservarNumero({ empresaId: 1, tipoComprobanteCode: 'FA-A', puntoVentaNumero: 1 });
    const nA1_2 = configSvc.reservarNumero({ empresaId: 1, tipoComprobanteCode: 'FA-A', puntoVentaNumero: 1 });
    const nA2 = configSvc.reservarNumero({ empresaId: 1, tipoComprobanteCode: 'FA-A', puntoVentaNumero: 2 });
    const nB1 = configSvc.reservarNumero({ empresaId: empBId, tipoComprobanteCode: 'FA-A', puntoVentaNumero: 1 });
    const nB2 = configSvc.reservarNumero({ empresaId: empBId, tipoComprobanteCode: 'FA-A', puntoVentaNumero: 2 });

    assert.equal(nA1.numero, 'FA 0001-00000001');
    assert.equal(nA1_2.numero, 'FA 0001-00000002');
    assert.equal(nA2.numero, 'FA 0002-00000001');
    assert.equal(nB1.numero, 'FA 0001-00000001');
    assert.equal(nB2.numero, 'FA 0002-00000001');
  });
});

test('Multi-Empresa: aislamiento automático de ventas, asientos, stock y catálogos compartibles', () => {
  withIsolatedDb(() => {
    const empBId = configSvc.createEmpresa({
      razon_social: 'Empresa Beta SRL',
      cuit: '30-72222222-2',
    });

    const ventaRepo = new BaseRepository({ model: MODELS.ventas });
    const asientoRepo = new BaseRepository({ model: MODELS.asientos });
    const stockRepo = new BaseRepository({ model: MODELS.stock_quants });
    const contactoRepo = new BaseRepository({ model: MODELS.contactos });
    const prodRepo = new BaseRepository({ model: MODELS.productos });
    const plantRepo = new BaseRepository({ model: MODELS.producto_plantillas });
    const ubicRepo = new BaseRepository({ model: MODELS.ubicaciones });

    const pltId = plantRepo.create({ nombre: 'Plantilla Compartida', tipo: 'producto_terminado' });
    const prodId = prodRepo.create({ plantilla_id: pltId, sku: 'SKU-SHARED', nombre: 'Zapato Shared', precio: 1000 });
    const ubicId = ubicRepo.query().first()?.id || ubicRepo.create({ codigo: 'DEP-1', nombre: 'Depósito 1', tipo: 'interna' });

    // Contacto compartido (empresa_id = null) y contacto exclusivo de Empresa B
    const sharedCliId = contactoRepo.create({ nombre: 'Cliente Grupo', es_cliente: 1, empresa_id: null });
    const betaCliId = contactoRepo.create({ nombre: 'Cliente Solo Beta', es_cliente: 1, empresa_id: empBId });

    // Datos en Empresa A (1)
    runWithEmpresa(1, () => {
      ventaRepo.create({ numero: 'FA 0001-00000001', fecha: '2026-12-03', contacto_id: sharedCliId, total: 15000, estado: 'Confirmada' });
      asientoRepo.create({ numero: 'ASI-000001', fecha: '2026-12-03', tipo_origen: 'manual', concepto: 'Asiento Alpha', estado: 'Confirmado' });
      stockRepo.create({ producto_id: prodId, ubicacion_id: ubicId, lote: 'L-A', cantidad: 25 });
    });

    // Datos en Empresa B (empBId)
    runWithEmpresa(empBId, () => {
      ventaRepo.create({ numero: 'FA 0001-00000001', fecha: '2026-12-03', contacto_id: betaCliId, total: 42000, estado: 'Confirmada' });
      asientoRepo.create({ numero: 'ASI-000001', fecha: '2026-12-03', tipo_origen: 'manual', concepto: 'Asiento Beta', estado: 'Confirmado' });
      stockRepo.create({ producto_id: prodId, ubicacion_id: ubicId, lote: 'L-B', cantidad: 80 });
    });

    // Verificar aislamiento en Empresa A
    runWithEmpresa(1, () => {
      const ventasA = ventaRepo.findAll();
      const asientosA = asientoRepo.findAll();
      const stockA = stockRepo.findAll();
      const contactosA = contactoRepo.findAll();

      assert.equal(ventasA.length, 1);
      assert.equal(ventasA[0].total, 15000);
      assert.equal(asientosA.length, 1);
      assert.equal(asientosA[0].concepto, 'Asiento Alpha');
      assert.equal(stockA.length, 1);
      assert.equal(stockA[0].cantidad, 25);
      assert.ok(contactosA.some(c => c.id === sharedCliId));
      assert.ok(!contactosA.some(c => c.id === betaCliId));
    });

    // Verificar aislamiento en Empresa B
    runWithEmpresa(empBId, () => {
      const ventasB = ventaRepo.findAll();
      const asientosB = asientoRepo.findAll();
      const stockB = stockRepo.findAll();
      const contactosB = contactoRepo.findAll();

      assert.equal(ventasB.length, 1);
      assert.equal(ventasB[0].total, 42000);
      assert.equal(asientosB.length, 1);
      assert.equal(asientosB[0].concepto, 'Asiento Beta');
      assert.equal(stockB.length, 1);
      assert.equal(stockB[0].cantidad, 80);
      assert.ok(contactosB.some(c => c.id === sharedCliId));
      assert.ok(contactosB.some(c => c.id === betaCliId));
    });
  });
});

test('Multi-Empresa: switchEmpresa actualiza empresa_id en sesión activa y valida permisos', () => {
  withIsolatedDb(() => {
    const { token } = authSvc.setupInitialAdmin({
      username: 'admin_multi',
      nombre: 'Admin Multi',
      password: 'secret',
    });
    const empBId = configSvc.createEmpresa({
      razon_social: 'Segunda Razon Social SA',
      nombre_fantasia: 'Segunda SA',
      cuit: '30-79999999-9',
    });

    const mockReq = { headers: { authorization: `Bearer ${token}` } };
    const before = authSvc.getSessionUser(mockReq);
    assert.equal(before.empresa_id, 1);
    assert.ok(before.empresas.length >= 2);

    const switched = authSvc.switchEmpresa(mockReq, empBId);
    assert.equal(switched.ok, true);
    assert.equal(switched.user.empresa_id, empBId);
    assert.equal(switched.user.empresa_cuit, '30-79999999-9');
  });
});
