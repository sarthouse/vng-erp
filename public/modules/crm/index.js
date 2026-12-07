import { createModuleGuard } from '../../lib/moduleRegistry.js';
import { renderCrmPipelineView } from './views/crmPipelineView.js';
import { renderCrmAnalyticsView } from './views/crmAnalyticsView.js';
import { renderCrmComisionesView } from './views/crmComisionesView.js';
import { registerCrmTours } from './tour.js';

export function registerCrmFrontend(registry, addRoute) {
  registry.register({ id: 'crm', label: 'CRM Pipeline y Outbox', kind: 'app' });
  registerCrmTours();
  const guard = createModuleGuard(registry, 'crm', 'CRM Pipeline y Outbox');

  addRoute('/crm/pipeline', guard(() => renderCrmPipelineView()), 'comercial.ver');
  addRoute('/crm/analiticas', guard(() => renderCrmAnalyticsView()), 'comercial.ver');
  addRoute('/crm/comisiones', guard(() => renderCrmComisionesView()), 'comercial.ver');
}
