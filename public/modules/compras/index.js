import { renderComprasView, renderCompraFormView } from './views/comprasView.js';
import { renderOrdenesCompraView } from './views/ordenesCompraView.js';
import { renderOrdenCompraDetalleView } from './views/ordenCompraDetalleView.js';
import { renderNotasAjusteView, renderNotaAjusteFormView } from '../ventas/views/notaAjusteView.js';
import { registerComprasTours } from './tour.js';

export function registerComprasFrontend(registry, addRoute) {
  registry.register({ id: 'compras', label: 'Compras', kind: 'core' });
  registerComprasTours();

  addRoute('/compras', () => renderComprasView(), 'comercial.ver');
  addRoute('/compras/notas-credito', () => renderNotasAjusteView({ dominio: 'compras', clase: 'nota_credito' }), 'comercial.ver');
  addRoute('/compras/notas-credito/nueva', () => renderNotaAjusteFormView({ dominio: 'compras', clase: 'nota_credito' }), 'comercial.editar');
  addRoute('/compras/notas-credito/:id', (_c, params) => renderNotaAjusteFormView({ ...params, dominio: 'compras', clase: 'nota_credito' }), 'comercial.ver');
  addRoute('/compras/notas-debito', () => renderNotasAjusteView({ dominio: 'compras', clase: 'nota_debito' }), 'comercial.ver');
  addRoute('/compras/notas-debito/nueva', () => renderNotaAjusteFormView({ dominio: 'compras', clase: 'nota_debito' }), 'comercial.editar');
  addRoute('/compras/notas-debito/:id', (_c, params) => renderNotaAjusteFormView({ ...params, dominio: 'compras', clase: 'nota_debito' }), 'comercial.ver');
  addRoute('/compras/nueva', () => renderCompraFormView(), 'comercial.editar');
  addRoute('/compras/:id', (_c, params) => renderCompraFormView(params), 'comercial.ver');
  addRoute('/ordenes-compra', () => renderOrdenesCompraView(), 'comercial.ver');
  addRoute('/ordenes-compra/nueva', () => renderOrdenCompraDetalleView(), 'comercial.editar');
  addRoute('/ordenes-compra/:id', (_c, params) => renderOrdenCompraDetalleView(params), 'comercial.ver');
}
