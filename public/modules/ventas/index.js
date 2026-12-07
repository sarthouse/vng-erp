import { renderVentasView, renderVentaFormView } from './views/ventasView.js';
import { renderNotasAjusteView, renderNotaAjusteFormView } from './views/notaAjusteView.js';
import { renderComercialReglasView } from './views/comercialReglasView.js';
import { renderCondicionesComercialesView } from './views/condicionesComercialesView.js';
import { registerVentasTours } from './tour.js';

export function registerVentasFrontend(registry, addRoute) {
  registry.register({ id: 'ventas', label: 'Ventas', kind: 'core' });
  registerVentasTours();

  addRoute('/ventas', () => renderVentasView(), 'comercial.ver');
  addRoute('/ventas/notas-credito', () => renderNotasAjusteView({ dominio: 'ventas', clase: 'nota_credito' }), 'comercial.ver');
  addRoute('/ventas/notas-credito/nueva', () => renderNotaAjusteFormView({ dominio: 'ventas', clase: 'nota_credito' }), 'comercial.editar');
  addRoute('/ventas/notas-credito/:id', (_c, params) => renderNotaAjusteFormView({ ...params, dominio: 'ventas', clase: 'nota_credito' }), 'comercial.ver');
  addRoute('/ventas/notas-debito', () => renderNotasAjusteView({ dominio: 'ventas', clase: 'nota_debito' }), 'comercial.ver');
  addRoute('/ventas/notas-debito/nueva', () => renderNotaAjusteFormView({ dominio: 'ventas', clase: 'nota_debito' }), 'comercial.editar');
  addRoute('/ventas/notas-debito/:id', (_c, params) => renderNotaAjusteFormView({ ...params, dominio: 'ventas', clase: 'nota_debito' }), 'comercial.ver');
  addRoute('/ventas/reglas', () => renderComercialReglasView(), 'comercial.ver');
  addRoute('/condiciones-comerciales', () => renderCondicionesComercialesView(), 'comercial.ver');
  addRoute('/ventas/nueva', () => renderVentaFormView(), 'comercial.editar');
  addRoute('/ventas/:id', (_c, params) => renderVentaFormView(params), 'comercial.ver');
}
