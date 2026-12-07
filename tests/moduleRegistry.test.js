import test from 'node:test';
import assert from 'node:assert/strict';
import { ModuleRegistry, MODULE_KINDS } from '../src/core/moduleRegistry.js';
import { registerCoreManifests } from '../src/modules/manifests.js';
import { FrontendModuleRegistry } from '../public/lib/moduleRegistry.js';

test('ModuleRegistry valida grafo acíclico completo de Vanguard sin ciclos', () => {
  const reg = registerCoreManifests(new ModuleRegistry());
  assert.equal(reg.validateGraph(), true);
  const sorted = reg.topoSort();
  assert.ok(sorted.length >= 17);
  const ids = sorted.map(m => m.id);
  assert.ok(ids.indexOf('base-auth') < ids.indexOf('rrhh'));
  assert.ok(ids.indexOf('ventas') < ids.indexOf('mercadolibre'));
  assert.ok(ids.indexOf('contabilidad') < ids.indexOf('afip'));
});

test('ModuleRegistry detecta y rechaza dependencias circulares', () => {
  const reg = new ModuleRegistry();
  reg.register({ id: 'a', kind: MODULE_KINDS.APP, requires: ['b'] });
  reg.register({ id: 'b', kind: MODULE_KINDS.APP, requires: ['a'] });
  assert.throws(() => reg.validateGraph(), /Dependencia circular/i);
});

test('ModuleRegistry filtra apps opcionales según INSTALLED_APPS manteniendo base, core y dependencias transitivas', () => {
  const reg = registerCoreManifests(new ModuleRegistry());
  const enabled = reg.getEnabledIds('afip');
  assert.equal(enabled.has('base-auth'), true);
  assert.equal(enabled.has('inventario'), true);
  assert.equal(enabled.has('ventas'), true);
  assert.equal(enabled.has('compras'), true);
  assert.equal(enabled.has('contabilidad'), true);
  assert.equal(enabled.has('afip'), true);
  assert.equal(enabled.has('rrhh'), false);
  assert.equal(enabled.has('mrp'), false);
  assert.equal(enabled.has('woocommerce'), false);
});

test('FrontendModuleRegistry habilita y deshabilita rutas de apps dinámicamente', () => {
  const ui = new FrontendModuleRegistry();
  ui.register({ id: 'base-auth', kind: 'base', routes: [{ path: '/login' }] });
  ui.register({ id: 'rrhh', kind: 'app', routes: [{ path: '/rrhh' }] });
  ui.register({ id: 'woo', kind: 'app', routes: [{ path: '/woo' }] });
  ui.setEnabledApps(['rrhh']);
  const paths = ui.getEnabledRoutes().map(r => r.path);
  assert.deepEqual(paths, ['/login', '/rrhh']);
});
