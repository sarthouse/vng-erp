import { mountViewSchema } from '../../../lib/engine/index.js';
import { renderSeguridadSection } from './seguridadSection.js';

export async function renderUsuariosPermisosView() {
  const root = document.getElementById('app-view');

  mountViewSchema(root, {
    entity: 'seguridad',
    title: 'Usuarios y Permisos',
    subtitle: 'Administración de cuentas de acceso, grupos de permisos RBAC y roles operativos.',
    statusbar: { actions: [] },
    kpis: [],
    sheet: {
      footerHtml: `<div id="seguridad-section-host"></div>`,
      tabs: [],
    },
    onAfterMount: async () => {
      await renderSeguridadSection(root.querySelector('#seguridad-section-host'));
    },
  });
}
