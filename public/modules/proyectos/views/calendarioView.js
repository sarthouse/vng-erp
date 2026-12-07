import { api } from '../../../lib/api.js';
import { navigate } from '../../../router.js';
import { mountPageView, renderFilterBar, renderCalendarView } from '../../../lib/engine/index.js';
import { openEventoModal } from '../components/eventoModal.js';

export async function renderCalendarioView() {
  const root = document.getElementById('app-view');
  const [proyectos, responsables] = await Promise.all([
    api('/api/proyectos').catch(() => []),
    api('/api/tareas/responsables').catch(() => []),
  ]);
  const filters = { proyecto_id: '', responsable_id: '' };

  const draw = async () => {
    const qs = new URLSearchParams();
    if (filters.proyecto_id) qs.set('proyecto_id', filters.proyecto_id);
    if (filters.responsable_id) qs.set('responsable_id', filters.responsable_id);
    const items = await api(`/api/proyectos/calendario${qs.toString() ? `?${qs.toString()}` : ''}`).catch(() => []);

    mountPageView(root, {
      title: 'Calendario de Proyectos',
      subtitle: 'Vista unificada de reuniones, entregas, hitos y vencimientos de tareas.',
      actions: [
        { label: 'Proyectos', href: '/proyectos' },
        {
          label: '+ Nuevo Evento',
          primary: true,
          onClick: () => openEventoModal({ proyectos, responsables, onSaved: draw }),
        },
      ],
      kpis: [
        { label: 'Total en Calendario', value: String(items.length) },
        { label: 'Eventos', value: String(items.filter(x => x.origen === 'evento').length), tone: 'info' },
        { label: 'Hitos', value: String(items.filter(x => x.origen === 'hito').length) },
        { label: 'Tareas con Fecha', value: String(items.filter(x => x.origen === 'tarea').length) },
      ],
      tabs: [
        {
          id: 'cal',
          label: 'Calendario',
          html: `
            <div class="card">
              <div id="cal-global-filters"></div>
              <div id="cal-global-host"></div>
            </div>
          `,
        },
      ],
      onAfterMount: () => {
        renderFilterBar(root.querySelector('#cal-global-filters'), {
          fields: [
            {
              key: 'proyecto_id',
              label: 'Proyecto',
              type: 'select',
              value: filters.proyecto_id,
              options: [{ value: '', label: 'Todos los proyectos' }, ...proyectos.map(p => ({ value: String(p.id), label: `${p.codigo} · ${p.nombre}` }))],
            },
            {
              key: 'responsable_id',
              label: 'Responsable',
              type: 'select',
              value: filters.responsable_id,
              options: [{ value: '', label: 'Todos' }, ...responsables.map(u => ({ value: String(u.id), label: u.nombre }))],
            },
          ],
          onChange: (vals) => {
            Object.assign(filters, vals);
            draw();
          },
        });

        renderCalendarView(root.querySelector('#cal-global-host'), {
          events: items,
          onDateClick: (iso) => openEventoModal({ defaultDate: iso, proyectos, responsables, onSaved: draw }),
          onEventClick: (ev) => {
            if (ev.origen === 'evento') {
              openEventoModal({ evento: ev, proyectos, responsables, onSaved: draw });
            } else if (ev.proyecto_id) {
              navigate(`/proyectos/${ev.proyecto_id}`);
            } else {
              navigate('/tareas');
            }
          },
        });
      },
    });
  };

  await draw();
}
