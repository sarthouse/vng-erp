import { renderNominaView } from '../../views/rrhh/nominaView.js';
import { renderEmpleadoDetalleView } from '../../views/rrhh/empleadoDetalleView.js';
import { renderLiquidacionDetalleView } from '../../views/rrhh/liquidacionDetalleView.js';

export function registerRrhhFrontend(registry, addRoute) {
  registry.register({
    id: 'rrhh',
    label: 'RRHH / Nómina',
    kind: 'app',
    navGroup: 'rrhh',
    routes: [
      { path: '/contabilidad/nomina' },
      { path: '/rrhh/liquidaciones' },
      { path: '/rrhh/liquidaciones/nueva' },
      { path: '/rrhh/liquidaciones/:id' },
      { path: '/rrhh/empleados' },
      { path: '/rrhh/empleados/:id' },
      { path: '/rrhh/licencias' },
      { path: '/rrhh/conceptos' },
    ],
  });

  const guard = (fn) => (...args) => {
    if (!registry.isEnabled('rrhh')) {
      const appView = document.getElementById('app-view');
      if (appView) {
        appView.innerHTML = '<div class="card"><h2>Módulo deshabilitado</h2><p class="muted">La app <strong>RRHH / Nómina</strong> no está habilitada para esta instancia.</p></div>';
      }
      return;
    }
    return fn(...args);
  };

  addRoute('/contabilidad/nomina', guard(() => renderNominaView({ section: 'liquidaciones' })), 'rrhh.ver');
  addRoute('/rrhh/liquidaciones', guard(() => renderNominaView({ section: 'liquidaciones' })), 'rrhh.ver');
  addRoute('/rrhh/liquidaciones/nueva', guard(() => renderLiquidacionDetalleView({ isNew: true })), 'rrhh.editar');
  addRoute('/rrhh/liquidaciones/:id', guard((_c, params) => renderLiquidacionDetalleView(params)), 'rrhh.ver');
  addRoute('/rrhh/empleados', guard(() => renderNominaView({ section: 'empleados' })), 'rrhh.ver');
  addRoute('/rrhh/empleados/:id', guard((_c, params) => renderEmpleadoDetalleView(params)), 'rrhh.ver');
  addRoute('/rrhh/licencias', guard(() => renderNominaView({ section: 'licencias' })), 'rrhh.ver');
  addRoute('/rrhh/conceptos', guard(() => renderNominaView({ section: 'conceptos' })), 'rrhh.ver');
}
