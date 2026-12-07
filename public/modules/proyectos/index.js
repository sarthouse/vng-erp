import { createModuleGuard } from '../../lib/moduleRegistry.js';
import { renderProyectosView } from './views/proyectosView.js';
import { renderProyectoDetalleView } from './views/proyectoDetalleView.js';
import { renderMiDiaView } from './views/miDiaView.js';
import { renderCalendarioView } from './views/calendarioView.js';
import { renderDocumentosView } from './views/documentosView.js';
import { renderHojasView } from './views/hojasView.js';
import { renderTableroPersonalizadoView } from './views/tableroPersonalizadoView.js';
import { renderTareasView } from './views/tareasView.js';
import { registerProyectosTours } from './tour.js';

export function registerProyectosFrontend(registry, addRoute) {
  registry.register({ id: 'proyectos', label: 'Proyectos y Productividad', kind: 'app' });
  registerProyectosTours();
  const guard = createModuleGuard(registry, 'proyectos', 'Proyectos y Productividad');

  addRoute('/proyectos', guard(() => renderProyectosView()), 'proyectos.ver');
  addRoute('/proyectos/calendario', guard(() => renderCalendarioView()), 'proyectos.ver');
  addRoute('/proyectos/documentos', guard(() => renderDocumentosView()), 'proyectos.ver');
  addRoute('/proyectos/hojas', guard(() => renderHojasView()), 'proyectos.ver');
  addRoute('/proyectos/tableros', guard(() => renderTableroPersonalizadoView()), 'proyectos.ver');
  addRoute(/^\/proyectos\/(\d+)$/, guard(([, id]) => renderProyectoDetalleView(id)), 'proyectos.ver');
  addRoute('/mi-dia', guard(() => renderMiDiaView()), 'proyectos.ver');
  // Retrocompatibilidad: /tareas sigue disponible sin exigir permiso proyectos.ver
  addRoute('/tareas', renderTareasView);
}
