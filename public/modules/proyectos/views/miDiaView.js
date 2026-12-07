import { api, toast } from '../../../lib/api.js';
import { ESTADOS_TAREA } from '../../../lib/ssotConstants.js';
import { esc, fmtDate, fmtNum, renderActionBtn } from '../../../lib/format.js';
import {
  mountPageView,
  renderDataTable,
  createModal,
} from '../../../lib/engine/index.js';

const ESTADOS = [
  ESTADOS_TAREA.PENDIENTE,
  ESTADOS_TAREA.EN_PROCESO,
  ESTADOS_TAREA.EN_REVISION,
  ESTADOS_TAREA.COMPLETADA,
];

const PRIORIDAD_BADGE = {
  Baja: 'badge-muted',
  Media: 'badge-info',
  Alta: 'badge-warn',
  Urgente: 'badge-danger',
};

export async function renderMiDiaView() {
  const root = document.getElementById('app-view');
  let soloMiDia = true;

  const openTiempoModal = (tarea) => {
    const hoy = new Date().toISOString().slice(0, 10);
    createModal({
      title: `Registrar horas · ${tarea.titulo}`,
      size: 'md',
      bodyHtml: `
        <form id="form-mi-dia-tiempo" class="form-grid">
          <label>
            <span>Fecha</span>
            <input type="date" name="fecha" required value="${hoy}" />
          </label>
          <label>
            <span>Minutos *</span>
            <input type="number" name="minutos" min="1" max="1440" required value="60" />
          </label>
          <label class="full">
            <span>Descripción del trabajo</span>
            <input type="text" name="descripcion" placeholder="Qué se avanzó en esta tarea..." />
          </label>
          <label class="full">
            <input type="checkbox" name="facturable" value="1" />
            <span>Horas facturables al cliente</span>
          </label>
        </form>
      `,
      footerHtml: `
        <div class="actions">
          <button type="button" class="btn" data-ve-cancel>Cancelar</button>
          <button type="submit" form="form-mi-dia-tiempo" class="btn btn-primary">Guardar Horas</button>
        </div>
      `,
      onMount: (el, cleanup) => {
        el.querySelector('[data-ve-cancel]')?.addEventListener('click', cleanup);
        el.querySelector('input[name="minutos"]')?.focus();
        el.querySelector('#form-mi-dia-tiempo')?.addEventListener('submit', async (e) => {
          e.preventDefault();
          const fd = new FormData(e.target);
          try {
            await api('/api/proyecto-tiempos', {
              method: 'POST',
              body: JSON.stringify({
                tarea_id: tarea.id,
                fecha: fd.get('fecha'),
                minutos: Number(fd.get('minutos')),
                descripcion: fd.get('descripcion') || '',
                facturable: fd.get('facturable') === '1',
              }),
            });
            toast('Horas registradas');
            cleanup();
            await draw();
          } catch (err) {
            toast(err.message, true);
          }
        });
      },
    });
  };

  const draw = async () => {
    const uid = window.__currentUser?.id || '';
    const hoy = new Date().toISOString().slice(0, 10);
    const qs = new URLSearchParams();
    if (soloMiDia) qs.set('mi_dia', '1');
    else if (uid) qs.set('responsable_id', String(uid));

    const [tareas, resumenHoy] = await Promise.all([
      api(`/api/tareas?${qs.toString()}`).catch(() => []),
      api(`/api/proyecto-tiempos/resumen?desde=${hoy}&hasta=${hoy}`).catch(() => ({ horas_total: 0, partes: 0 })),
    ]);

    const activas = tareas.filter(t => t.estado !== ESTADOS_TAREA.COMPLETADA && t.estado !== ESTADOS_TAREA.CANCELADA);
    const vencidas = activas.filter(t => t.fecha_vencimiento && t.fecha_vencimiento < hoy).length;

    mountPageView(root, {
      title: 'Mi Día',
      subtitle: 'Tus tareas en curso o por vencer hoy, con carga rápida de partes de horas.',
      actions: [
        {
          label: soloMiDia ? 'Ver todas mis tareas' : 'Ver solo Mi Día',
          onClick: () => { soloMiDia = !soloMiDia; draw(); },
        },
        { label: 'Ir a Proyectos', href: '/proyectos' },
      ],
      kpis: [
        { label: soloMiDia ? 'Foco de Hoy' : 'Mis Tareas', value: String(activas.length), tone: 'info' },
        { label: 'Vencidas', value: String(vencidas), tone: vencidas ? 'danger' : '' },
        { label: 'Horas Cargadas Hoy', value: `${fmtNum(resumenHoy.horas_total || 0, 2)} h`, tone: 'success' },
        { label: 'Partes Hoy', value: String(resumenHoy.partes || 0) },
      ],
      tabs: [
        {
          id: 'tareas',
          label: soloMiDia ? 'Tareas para Hoy' : 'Todas Mis Tareas',
          badge: activas.length,
          html: '<div class="card"><div id="mi-dia-table"></div></div>',
        },
      ],
      onAfterMount: () => {
        renderDataTable(root.querySelector('#mi-dia-table'), {
          tableKey: 'mi_dia_tareas',
          emptyText: soloMiDia
            ? 'No tenés tareas en proceso ni vencimientos pendientes para hoy.'
            : 'No tenés tareas asignadas.',
          rows: activas,
          columns: [
            {
              key: 'titulo',
              label: 'Tarea',
              render: (r) => `
                <div>
                  <strong>${esc(r.titulo)}</strong>
                  ${r.proyecto_nombre ? `<div class="muted">${esc(r.proyecto_nombre)}${r.hito_nombre ? ` · ${esc(r.hito_nombre)}` : ''}</div>` : ''}
                </div>
              `,
            },
            {
              key: 'estado',
              label: 'Estado',
              render: (r) => `
                <select class="input-sm" data-md-estado="${r.id}">
                  ${ESTADOS.map(e => `<option value="${e}" ${r.estado === e ? 'selected' : ''}>${e}</option>`).join('')}
                </select>
              `,
            },
            { key: 'prioridad', label: 'Prioridad', render: (r) => `<span class="badge ${PRIORIDAD_BADGE[r.prioridad] || 'badge-muted'}">${esc(r.prioridad)}</span>` },
            { key: 'fecha_vencimiento', label: 'Vence', render: (r) => (r.fecha_vencimiento ? fmtDate(r.fecha_vencimiento) : '-') },
            { key: 'horas_reales', label: 'Horas', align: 'right', render: (r) => `${fmtNum(r.horas_reales || 0, 1)}${r.horas_estimadas ? ` / ${fmtNum(r.horas_estimadas, 1)}h` : 'h'}` },
            {
              key: 'acciones',
              label: '',
              align: 'right',
              render: (r) => `
                <div class="actions">
                  ${renderActionBtn({ icon: 'plus', title: 'Registrar horas', variant: 'primary', attrs: { 'data-md-tiempo': r.id } })}
                  ${r.proyecto_id ? renderActionBtn({ icon: 'view', title: 'Ir al proyecto', href: `/proyectos/${r.proyecto_id}` }) : ''}
                </div>
              `,
            },
          ],
        });

        root.querySelectorAll('[data-md-estado]').forEach((sel) => {
          sel.addEventListener('change', async () => {
            try {
              await api(`/api/tareas/${sel.dataset.mdEstado}`, {
                method: 'PUT',
                body: JSON.stringify({ estado: sel.value }),
              });
              toast('Estado actualizado');
              await draw();
            } catch (err) {
              toast(err.message, true);
              await draw();
            }
          });
        });

        root.querySelectorAll('[data-md-tiempo]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const t = activas.find(x => String(x.id) === btn.dataset.mdTiempo);
            if (t) openTiempoModal(t);
          });
        });
      },
    });
  };

  await draw();
}
