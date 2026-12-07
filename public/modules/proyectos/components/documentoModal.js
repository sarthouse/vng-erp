import { api, toast } from '../../../lib/api.js';
import { ESTADOS_DOCUMENTO_PROYECTO, TIPOS_DOCUMENTO_PROYECTO } from '../../../lib/ssotConstants.js';
import { esc, fmtNum } from '../../../lib/format.js';
import { mountRichEditor } from '../../../lib/engine/richEditorEngine.js';
import { openPdfFromEndpoint } from '../../../lib/printClient.js';
import { renderMetaPanel } from '../../../lib/metaPanel.js';
import { createModal, showConfirmModal } from '../../../lib/engine/index.js';
import { openFirmaModal } from './firmaModal.js';

const TIPOS_DOC = [
  { value: TIPOS_DOCUMENTO_PROYECTO.ARTICULO, label: 'Artículo' },
  { value: TIPOS_DOCUMENTO_PROYECTO.INFORME, label: 'Informe de avance' },
  { value: TIPOS_DOCUMENTO_PROYECTO.MINUTA, label: 'Minuta de reunión' },
  { value: TIPOS_DOCUMENTO_PROYECTO.GUIA, label: 'Guía de trabajo' },
];

function buildMetricasHtml(m) {
  return `
    <h3>Resumen de Métricas (${esc(m.proyecto_codigo || '')} ${esc(m.proyecto_nombre || '')})</h3>
    <table class="rich-table">
      <thead><tr><th>Indicador</th><th>Valor</th></tr></thead>
      <tbody>
        <tr><td>Avance de tareas</td><td>${m.avance_pct || 0}% (${m.tareas_completadas || 0}/${m.tareas_total || 0})</td></tr>
        <tr><td>Tareas atrasadas</td><td>${m.tareas_atrasadas || 0}</td></tr>
        <tr><td>Puntualidad</td><td>${m.puntualidad_pct !== null && m.puntualidad_pct !== undefined ? `${m.puntualidad_pct}%` : '-'}</td></tr>
        <tr><td>Horas reales / estimadas</td><td>${fmtNum(m.horas_reales || 0, 1)} / ${fmtNum(m.horas_estimadas || 0, 1)} h</td></tr>
        <tr><td>Horas facturables</td><td>${fmtNum(m.horas_facturables || 0, 1)} h</td></tr>
      </tbody>
    </table>
    <p><br></p>
  `;
}

/**
 * Modal compartido para redactar/editar artículos wiki, minutas, guías e informes PDF.
 */
export function openDocumentoModal({ doc = null, proyectoId = null, proyectos = [], documentos = [], onSaved = null } = {}) {
  const isEdit = Boolean(doc?.id);
  const otrosDocs = documentos.filter(d => !isEdit || d.id !== doc.id);
  let editor = null;

  createModal({
    title: isEdit ? doc.titulo : 'Nuevo Documento / Informe',
    size: 'xl',
    bodyHtml: `
      <form id="form-pry-doc" class="form-grid">
        <label class="full">
          <span>Título *</span>
          <input type="text" name="titulo" required value="${esc(doc?.titulo || '')}" placeholder="Ej: Informe mensual de avance · Mayo" />
        </label>
        <label>
          <span>Tipo</span>
          <select name="tipo">
            ${TIPOS_DOC.map(t => `<option value="${t.value}" ${(doc?.tipo || 'articulo') === t.value ? 'selected' : ''}>${t.label}</option>`).join('')}
          </select>
        </label>
        <label>
          <span>Proyecto</span>
          <select name="proyecto_id" ${proyectoId ? 'disabled' : ''}>
            <option value="">-- General del equipo --</option>
            ${proyectos.map(p => `<option value="${p.id}" ${String(proyectoId || doc?.proyecto_id || '') === String(p.id) ? 'selected' : ''}>${esc(p.codigo)} · ${esc(p.nombre)}</option>`).join('')}
          </select>
        </label>
        <label>
          <span>Documento principal</span>
          <select name="parent_id">
            <option value="">-- Nivel raíz --</option>
            ${otrosDocs.map(d => `<option value="${d.id}" ${String(doc?.parent_id || '') === String(d.id) ? 'selected' : ''}>${esc(d.titulo)}</option>`).join('')}
          </select>
        </label>
        <label>
          <span>Estado</span>
          <select name="estado">
            <option value="${ESTADOS_DOCUMENTO_PROYECTO.BORRADOR}" ${(doc?.estado || ESTADOS_DOCUMENTO_PROYECTO.BORRADOR) === ESTADOS_DOCUMENTO_PROYECTO.BORRADOR ? 'selected' : ''}>Borrador</option>
            <option value="${ESTADOS_DOCUMENTO_PROYECTO.PUBLICADO}" ${doc?.estado === ESTADOS_DOCUMENTO_PROYECTO.PUBLICADO ? 'selected' : ''}>Publicado</option>
          </select>
        </label>
        <label>
          <span>Período Desde</span>
          <input type="date" name="periodo_desde" value="${esc(doc?.periodo_desde || '')}" />
        </label>
        <label>
          <span>Período Hasta</span>
          <input type="date" name="periodo_hasta" value="${esc(doc?.periodo_hasta || '')}" />
        </label>
        <div class="full">
          <div class="actions">
            <span class="field-title">Contenido</span>
            <button type="button" class="btn btn-sm" id="btn-doc-insert-metrics">Insertar resumen de métricas</button>
          </div>
          <div id="pry-doc-editor"></div>
        </div>
      </form>
      ${isEdit ? '<div id="doc-meta-panel"></div>' : ''}
    `,
    footerHtml: `
      <div class="sx-dc0d28">
        <div class="actions">
          ${isEdit ? '<button type="button" id="btn-doc-firmas" class="btn">Firmar / Firmas</button>' : ''}
          ${isEdit ? '<button type="button" id="btn-doc-pdf" class="btn">Exportar PDF</button>' : ''}
          ${isEdit && doc.estado !== ESTADOS_DOCUMENTO_PROYECTO.PUBLICADO ? '<button type="button" id="btn-doc-del" class="btn btn-danger">Eliminar</button>' : ''}
        </div>
        <div class="actions">
          <button type="button" class="btn" data-ve-cancel>Cancelar</button>
          <button type="submit" form="form-pry-doc" class="btn btn-primary">${isEdit ? 'Guardar Cambios' : 'Crear Documento'}</button>
        </div>
      </div>
    `,
    onMount: (el, cleanup) => {
      editor = mountRichEditor(el.querySelector('#pry-doc-editor'), {
        value: doc?.contenido_html || '',
        placeholder: 'Escribí el artículo, minuta o informe ejecutivo...',
      });
      el.querySelector('[data-ve-cancel]')?.addEventListener('click', cleanup);
      el.querySelector('input[name="titulo"]')?.focus();

      el.querySelector('#btn-doc-insert-metrics')?.addEventListener('click', async () => {
        const pid = proyectoId || el.querySelector('select[name="proyecto_id"]')?.value;
        if (!pid) { toast('Seleccioná primero un proyecto para calcular métricas.', true); return; }
        const desde = el.querySelector('input[name="periodo_desde"]')?.value || '';
        const hasta = el.querySelector('input[name="periodo_hasta"]')?.value || '';
        try {
          const m = await api(`/api/proyecto-documentos/metricas?proyecto_id=${pid}&periodo_desde=${desde}&periodo_hasta=${hasta}`);
          editor?.insertHtml(buildMetricasHtml(m));
          toast('Resumen de métricas insertado');
        } catch (err) {
          toast(err.message, true);
        }
      });

      el.querySelector('#btn-doc-pdf')?.addEventListener('click', () => {
        openPdfFromEndpoint(`/api/proyecto-documentos/${doc.id}/pdf`, { filename: `informe-${doc.id}.pdf` });
      });
      el.querySelector('#btn-doc-firmas')?.addEventListener('click', () => {
        openFirmaModal({ entidadTipo: 'proyecto_documento', entidadId: doc.id, titulo: doc.titulo });
      });
      if (isEdit) {
        renderMetaPanel(el.querySelector('#doc-meta-panel'), {
          entidadTipo: 'proyecto_documento',
          entidadId: doc.id,
          titulo: doc.titulo,
          record: doc,
        });
      }

      el.querySelector('#btn-doc-del')?.addEventListener('click', async () => {
        if (!(await showConfirmModal(`¿Eliminar "${doc.titulo}"?`))) return;
        try {
          await api(`/api/proyecto-documentos/${doc.id}`, { method: 'DELETE' });
          toast('Documento eliminado');
          cleanup();
          await onSaved?.();
        } catch (err) {
          toast(err.message, true);
        }
      });

      el.querySelector('#form-pry-doc')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const payload = {
          titulo: fd.get('titulo'),
          tipo: fd.get('tipo'),
          proyecto_id: proyectoId ? Number(proyectoId) : (fd.get('proyecto_id') ? Number(fd.get('proyecto_id')) : null),
          parent_id: fd.get('parent_id') ? Number(fd.get('parent_id')) : null,
          estado: fd.get('estado'),
          periodo_desde: fd.get('periodo_desde') || '',
          periodo_hasta: fd.get('periodo_hasta') || '',
          contenido_html: editor ? editor.getHtml() : '',
          refrescar_metricas: fd.get('tipo') === TIPOS_DOCUMENTO_PROYECTO.INFORME,
        };
        try {
          if (isEdit) {
            await api(`/api/proyecto-documentos/${doc.id}`, { method: 'PUT', body: JSON.stringify(payload) });
            toast('Documento actualizado');
          } else {
            await api('/api/proyecto-documentos', { method: 'POST', body: JSON.stringify(payload) });
            toast('Documento creado');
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
