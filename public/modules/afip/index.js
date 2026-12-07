import { createModuleGuard } from '../../lib/moduleRegistry.js';
import { renderAfipConfigView } from './views/afipConfigView.js';
import { renderImpuestosView } from './views/impuestosView.js';
import { renderLibrosFiscalesView } from './views/librosFiscalesView.js';
import { renderPosicionIvaView } from '../contabilidad/views/contabilidadAvanzadaView.js';
import { registerAfipTours } from './tour.js';

export function registerAfipFrontend(registry, addRoute) {
  registry.register({ id: 'afip', label: 'Localización Fiscal AFIP / ARCA', kind: 'app' });
  registerAfipTours();
  const guard = createModuleGuard(registry, 'afip', 'Localización Fiscal AFIP / ARCA');

  addRoute('/config/afip', guard(() => renderAfipConfigView()), 'sistema.config');
  addRoute('/contabilidad/impuestos', guard(() => renderImpuestosView()), 'contabilidad.ver');
  addRoute('/contabilidad/libros-fiscales', guard(() => renderLibrosFiscalesView()), 'contabilidad.ver');
  addRoute('/contabilidad/posicion-iva', guard(() => renderPosicionIvaView()), 'contabilidad.ver');
}
