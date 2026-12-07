import { api, toast } from '../../../lib/api.js';
import { esc, fmtDateTimeAr, renderActionBtn } from '../../../lib/format.js';
import { renderDataTable, showConfirmModal } from '../../../lib/engine/index.js';
import { openFileViewerModal } from './fileViewerModal.js';

function categoriaArchivo(mime) {
  const m = String(mime || '').toLowerCase();
  if (m.startsWith('image/')) return 'Imágenes';
  if (m === 'application/pdf') return 'PDFs';
  return 'Otros archivos';
}

function readAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result || ''));
    r.onerror = () => reject(new Error('No se pudo leer el archivo'));
    r.readAsDataURL(file);
  });
}

/**
 * Monta el explorador de archivos adjuntos de un proyecto (sobre `adjuntos` + `uploadService`).
 */
export async function mountArchivosTab(panel, proyectoId, onReload) {
  const meta = await api(`/api/meta/proyecto/${proyectoId}`).catch(() => ({ adjuntos: [] }));
  const adjuntos = meta?.adjuntos || [];
  let filtroCat = '';

  const drawList = () => {
    const filtrados = filtroCat ? adjuntos.filter(a => categoriaArchivo(a.mime_type) === filtroCat) : adjuntos;
    renderDataTable(panel.querySelector('#pry-archivos-table'), {
      tableKey: `pry_archivos_${proyectoId}`,
      emptyText: 'No hay archivos adjuntos en este proyecto.',
      rows: filtrados,
      onRowClick: (a) => openFileViewerModal(a, { onSaved: onReload }),
      columns: [
        {
          key: 'nombre_original',
          label: 'Archivo',
          render: (a) => `
            <div>
              <strong>${esc(a.nombre_original)}</strong>
              <div class="muted">${esc(categoriaArchivo(a.mime_type))} · ${Math.max(1, Math.round((a.tamano || 0) / 1024))} KB</div>
            </div>
          `,
        },
        { key: 'autor_nombre', label: 'Subido por', render: (a) => esc(a.autor_nombre || '-') },
        { key: 'created_at', label: 'Fecha', render: (a) => (a.created_at ? fmtDateTimeAr(a.created_at) : '-') },
        {
          key: 'acciones',
          label: '',
          align: 'right',
          render: (a) => `
            <div class="actions">
              ${renderActionBtn({ icon: 'view', title: 'Abrir visor y herramientas', attrs: { 'data-adj-view': a.id } })}
              ${renderActionBtn({ icon: 'delete', title: 'Eliminar archivo', variant: 'danger', attrs: { 'data-adj-del': a.id } })}
            </div>
          `,
        },
      ],
    });

    panel.querySelectorAll('[data-adj-view]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const a = adjuntos.find(x => String(x.id) === btn.dataset.adjView);
        if (a) openFileViewerModal(a, { onSaved: onReload });
      });
    });

    panel.querySelectorAll('[data-adj-del]').forEach((btn) => {
      btn.addEventListener('click', async (e) => {
        e.stopPropagation();
        if (!(await showConfirmModal('¿Eliminar este archivo adjunto?'))) return;
        await api(`/api/adjuntos/${btn.dataset.adjDel}`, { method: 'DELETE' });
        toast('Archivo eliminado');
        await onReload?.();
      });
    });
  };

  panel.querySelector('#pry-archivo-cat')?.addEventListener('change', (e) => {
    filtroCat = e.target.value;
    drawList();
  });

  panel.querySelector('#pry-archivo-input')?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const data_base64 = await readAsDataUrl(file);
      await api(`/api/adjuntos/proyecto/${proyectoId}`, {
        method: 'POST',
        body: JSON.stringify({
          nombre: file.name,
          mime_type: file.type || 'application/octet-stream',
          data_base64,
        }),
      });
      toast('Archivo subido al proyecto');
      await onReload?.();
    } catch (err) {
      toast(err.message, true);
    }
  });

  drawList();
}
