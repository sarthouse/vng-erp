import { api, toast } from '../../../lib/api.js';
import { esc } from '../../../lib/format.js';
import { createModal, showConfirmModal } from '../../../lib/engine/index.js';

const TIPOS = [
  { value: 'reunion', label: 'Reunión' },
  { value: 'entrega', label: 'Entrega' },
  { value: 'recordatorio', label: 'Recordatorio' },
];

/**
 * Modal compartido para crear o editar un evento de calendario (`proyecto_eventos`).
 */
export function openEventoModal({ evento = null, defaultDate = '', proyectoId = null, proyectos = [], responsables = [], onSaved = null } = {}) {
  const isEdit = Boolean(evento?.id);
  const hoy = new Date().toISOString().slice(0, 10);
  const fIni = String(evento?.fecha_inicio || defaultDate || hoy).slice(0, 10);
  const fFin = String(evento?.fecha_fin || fIni).slice(0, 10);

  createModal({
    title: isEdit ? 'Editar Evento' : 'Nuevo Evento',
    size: 'md',
    bodyHtml: `
      <form id="form-evento-modal" class="form-grid">
        <label class="full">
          <span>Título *</span>
          <input type="text" name="titulo" required value="${esc(evento?.titulo || '')}" placeholder="Ej: Revisión de avance con cliente" />
        </label>
        <label>
          <span>Tipo</span>
          <select name="tipo">
            ${TIPOS.map(t => `<option value="${t.value}" ${(evento?.tipo || 'reunion') === t.value ? 'selected' : ''}>${t.label}</option>`).join('')}
          </select>
        </label>
        <label>
          <span>Proyecto</span>
          <select name="proyecto_id" ${proyectoId ? 'disabled' : ''}>
            <option value="">-- General (sin proyecto) --</option>
            ${proyectos.map(p => `<option value="${p.id}" ${String(proyectoId || evento?.proyecto_id || '') === String(p.id) ? 'selected' : ''}>${esc(p.codigo)} · ${esc(p.nombre)}</option>`).join('')}
          </select>
        </label>
        <label>
          <span>Fecha Inicio *</span>
          <input type="date" name="fecha_inicio" required value="${esc(fIni)}" />
        </label>
        <label>
          <span>Fecha Fin</span>
          <input type="date" name="fecha_fin" value="${esc(fFin)}" />
        </label>
        <label class="full">
          <span>Responsable</span>
          <select name="responsable_id">
            <option value="">-- Sin asignar --</option>
            ${responsables.map(u => `<option value="${u.id}" ${String(evento?.responsable_id || '') === String(u.id) ? 'selected' : ''}>${esc(u.nombre)}</option>`).join('')}
          </select>
        </label>
        <label class="full">
          <span>Descripción</span>
          <textarea name="descripcion" rows="2">${esc(evento?.descripcion || '')}</textarea>
        </label>
      </form>
    `,
    footerHtml: `
      <div class="sx-dc0d28">
        <div>${isEdit ? '<button type="button" id="btn-ev-del" class="btn btn-danger">Eliminar</button>' : ''}</div>
        <div class="actions">
          <button type="button" class="btn" data-ve-cancel>Cancelar</button>
          <button type="submit" form="form-evento-modal" class="btn btn-primary">${isEdit ? 'Guardar' : 'Crear Evento'}</button>
        </div>
      </div>
    `,
    onMount: (el, cleanup) => {
      el.querySelector('[data-ve-cancel]')?.addEventListener('click', cleanup);
      el.querySelector('input[name="titulo"]')?.focus();

      el.querySelector('#btn-ev-del')?.addEventListener('click', async () => {
        if (!(await showConfirmModal(`¿Eliminar el evento "${evento.titulo}"?`))) return;
        await api(`/api/proyecto-eventos/${evento.id}`, { method: 'DELETE' });
        toast('Evento eliminado');
        cleanup();
        await onSaved?.();
      });

      el.querySelector('#form-evento-modal')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const payload = {
          titulo: fd.get('titulo'),
          tipo: fd.get('tipo'),
          proyecto_id: proyectoId ? Number(proyectoId) : (fd.get('proyecto_id') ? Number(fd.get('proyecto_id')) : null),
          fecha_inicio: fd.get('fecha_inicio'),
          fecha_fin: fd.get('fecha_fin') || fd.get('fecha_inicio'),
          responsable_id: fd.get('responsable_id') ? Number(fd.get('responsable_id')) : null,
          descripcion: fd.get('descripcion') || '',
        };
        try {
          if (isEdit) {
            await api(`/api/proyecto-eventos/${evento.id}`, { method: 'PUT', body: JSON.stringify(payload) });
            toast('Evento actualizado');
          } else {
            await api('/api/proyecto-eventos', { method: 'POST', body: JSON.stringify(payload) });
            toast('Evento creado');
          }
          cleanup();
          await onSaved?.();
        } catch (err) {
          toast(err.message, true);
        }
      });
    },
  });
}
