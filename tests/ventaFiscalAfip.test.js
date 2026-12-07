import test from 'node:test';
import assert from 'node:assert/strict';
import { VentaService } from '../src/modules/ventas/services/ventaService.js';

function makeSvc() {
  const diarios = {
    1: { id: 1, es_fiscal: 1, caracter: 'fiscal' },
    2: { id: 2, es_fiscal: 0, caracter: 'interno' },
  };
  return new VentaService({
    diarioRepo: { findById: (id) => diarios[id] || null },
    asientoService: { resolveDiario: () => diarios[1] },
  });
}

const cfgOk = () => {};
const cfgFail = () => { throw new Error('El entorno AFIP no estÃ¡ configurado'); };

test('Venta fiscal: no se confirma sin CAE (permanece en Borrador)', () => {
  const svc = makeSvc();
  assert.throws(
    () => svc.assertFiscalVentaConfirmable({ diario_id: 1, caracter: 'fiscal', estado: 'Confirmada' }, { assertAfipConfig: cfgOk }),
    /validarse por AFIP/,
  );
  assert.doesNotThrow(() => svc.assertFiscalVentaConfirmable({ diario_id: 1, caracter: 'fiscal', estado: 'Borrador' }, { assertAfipConfig: cfgOk }));
});

test('Venta fiscal: con CAE confirma; sin entorno AFIP configurado se exige configurarlo primero', () => {
  const svc = makeSvc();
  assert.doesNotThrow(() => svc.assertFiscalVentaConfirmable({ diario_id: 1, caracter: 'fiscal', estado: 'Confirmada', cae: '123' }, { assertAfipConfig: cfgOk }));
  assert.throws(
    () => svc.assertFiscalVentaConfirmable({ diario_id: 1, caracter: 'fiscal', estado: 'Confirmada', cae: '123' }, { assertAfipConfig: cfgFail }),
    /no estÃ¡ configurado/,
  );
});

test('Venta en diario interno: no exige AFIP ni CAE', () => {
  const svc = makeSvc();
  assert.doesNotThrow(() => svc.assertFiscalVentaConfirmable({ diario_id: 2, caracter: 'interno', estado: 'Confirmada' }, { assertAfipConfig: cfgFail }));
});

import { TicketFacturacionService } from '../src/modules/ventas/services/ticketFacturacionService.js';

function makeTicketSvc({ emitir, configured = true } = {}) {
  const ventas = {
    10: { id: 10, caracter: 'interno', estado: 'Confirmada', contacto_id: 1, numero: 'FX 0001-00000010', pendiente_factura: 1, facturado_por_id: null },
  };
  let nextId = 100;
  const created = [];
  const deleted = [];
  const ventaSvc = {
    contactoRepo: { findById: () => ({ condicion_iva: 'Consumidor Final' }) },
    ventaRepo: {
      update: (id, f) => { ventas[id] = { ...(ventas[id] || {}), ...f }; return true; },
      query: () => ({ where: () => ({ all: () => Object.values(ventas) }) }),
    },
    getVentaById: (id) => (ventas[id] ? { venta: ventas[id], lineas: [{ producto_id: 1, descripcion: 'X', cantidad: 1, precio_unitario: 100 }] } : null),
    createVenta: (b) => { const id = nextId++; ventas[id] = { id, ...b }; created.push(b); return id; },
    deleteVenta: (id) => { deleted.push(id); delete ventas[id]; },
  };
  const afipSvc = {
    assertAfipEntornoConfigurado: () => { if (!configured) throw new Error('El entorno AFIP no está configurado'); },
    emitirFacturaAfip: emitir || (async () => ({ cae: '999' })),
  };
  const svc = new TicketFacturacionService({
    ventaSvc, afipSvc,
    resolveLetra: () => 'B',
    empresaConfig: () => ({ condicion_iva: 'Responsable Inscripto' }),
  });
  return { svc, ventas, created, deleted };
}

test('Ticket X: factura fiscal documental vinculada y ticket marcado como facturado', async () => {
  const { svc, ventas, created } = makeTicketSvc();
  const r = await svc.facturarTicket(10);
  assert.equal(r.cae, '999');
  assert.equal(created[0].solo_documental, 1);
  assert.equal(created[0].estado, 'Borrador');
  assert.equal(created[0].ticket_origen_id, 10);
  assert.equal(ventas[r.venta_fiscal_id].estado, 'Confirmada');
  assert.equal(ventas[10].facturado_por_id, r.venta_fiscal_id);
  assert.equal(ventas[10].pendiente_factura, 0);
});

test('Ticket X: si AFIP falla, el borrador fiscal se descarta y el ticket sigue pendiente', async () => {
  const { svc, ventas, deleted } = makeTicketSvc({ emitir: async () => { throw new Error('AFIP caído'); } });
  await assert.rejects(() => svc.facturarTicket(10), /AFIP caído/);
  assert.equal(deleted.length, 1);
  assert.equal(ventas[10].pendiente_factura, 1);
  assert.equal(ventas[10].facturado_por_id, null);
});

test('Ticket X: sin entorno AFIP configurado no genera nada', async () => {
  const { svc, created } = makeTicketSvc({ configured: false });
  await assert.rejects(() => svc.facturarTicket(10), /no está configurado/);
  assert.equal(created.length, 0);
});
