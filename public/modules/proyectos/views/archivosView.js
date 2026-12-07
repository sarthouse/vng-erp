import { api, toast } from '../../../lib/api.js';
import { esc, fmtDateTimeAr, renderActionBtn } from '../../../lib/format.js';
import { mountPageView, renderFilterBar, renderDataTable, showConfirmModal } from '../../../lib/engine/index.js';
import { openFileViewerModal, openMergePdfModal } from '../components/fileViewerModal.js';
import { openCreatePdfModal, openConvertToPdfModal } from '../components/pdfCreatorModal.js';

function readAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result || ''));
    r.onerror = () => reject(new Error('No se pudo leer el archivo'));
    r.readAsDataURL(file);
  });
}

export async function renderArchivosView() {
  const root = document.getElementById('app-view');
  const filters = { categoria: '', entidad_tipo: '', q: '' };

  const draw = async () => {
    const qs = new URLSearchParams();
    if (filters.categoria) qs.set('categoria', filters.categoria);
    if (filters.entidad_tipo) qs.set('entidad_tipo', filters.entidad_tipo);
    if (filters.q) qs.set('q', filters.q);
    const archivos = await api(`/api/archivos${qs.toString() ? `?${qs.toString()}` : ''}`).catch(() => []);
    const pdfs = archivos.filter(a => a.categoria === 'pdf');

    mountPageView(root, {
      title: 'Archivos y Herramientas PDF',
      subtitle: 'Repositorio central de archivos con visor integrado, división, fusión, anotación y formularios PDF.',
      actions: [
        { label: '+ Crear PDF / Formulario', primary: true, onClick: () => openCreatePdfModal({ onSaved: draw }) },
        { label: 'Convertir a PDF', onClick: () => openConvertToPdfModal({ onSaved: draw }) },
        { label: 'Fusionar PDFs', onClick: () => openMergePdfModal(pdfs, { onSaved: draw }) },
        { label: 'Expedientes', href: '/proyectos/expedientes' },
      ],
      kpis: [
        { label: 'Total Archivos', value: String(archivos.length) },
        { label: 'PDFs', value: String(pdfs.length), tone: 'info' },
        { label: 'Imágenes', value: String(archivos.filter(a => a.categoria === 'imagen').length), tone: 'success' },
        { label: 'Otros', value: String(archivos.filter(a => a.categoria === 'otro').length) },
      ],
      tabs: [
        {
          id: 'archivos',
          label: 'Todos los Archivos',
          badge: archivos.length,
          html: `
            <div class="card">
              <div class="card-header">
                <h2>Repositorio General</h2>
                <label class="btn btn-sm btn-primary">
                  + Subir Archivo
                  <input type="file" id="arch-global-upload" class="hidden" />
                </label>
              </div>
              <div id="arch-global-filters"></div>
              <div id="arch-global-table"></div>
            </div>
          `,
        },
      ],
      onAfterMount: () => {
        root.querySelector('#arch-global-upload')?.addEventListener('change', async (e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (!f) return;
          try {
            const data_base64 = await readAsDataUrl(f);
            await api('/api/adjuntos/carpeta/1', {
              method: 'POST',
              body: JSON.stringify({ nombre: f.name, mime_type: f.type || 'application/octet-stream', data_base64 }),
            });
            toast('Archivo subido');
            await draw();
          } catch (err) { toast(err.message, true); }
        });

        renderFilterBar(root.querySelector('#arch-global-filters'), {
          fields: [
            {
              key: 'categoria',
              label: 'Tipo',
              type: 'select',
              value: filters.categoria,
              options: [
                { value: '', label: 'Todos' },
                { value: 'pdf', label: 'PDFs' },
                { value: 'imagen', label: 'Imágenes' },
                { value: 'otro', label: 'Otros' },
              ],
            },
            {
              key: 'entidad_tipo',
              label: 'Origen',
              type: 'select',
              value: filters.entidad_tipo,
              options: [
                { value: '', label: 'Todos' },
                { value: 'proyecto', label: 'Proyectos' },
                { value: 'proyecto_documento', label: 'Documentos' },
                { value: 'contrato', label: 'Contratos' },
                { value: 'carpeta', label: 'Carpetas / General' },
              ],
            },
            { key: 'q', label: 'Buscar', type: 'text', value: filters.q, placeholder: 'Nombre de archivo o autor...' },
          ],
          onChange: (vals) => {
            Object.assign(filters, vals);
            draw();
          },
        });

        renderDataTable(root.querySelector('#arch-global-table'), {
          tableKey: 'archivos_globales',
          emptyText: 'No hay archivos cargados.',
          rows: archivos,
          onRowClick: (a) => openFileViewerModal(a, { onSaved: draw }),
          columns: [
            {
              key: 'nombre_original',
              label: 'Archivo',
              render: (a) => `<strong>${esc(a.nombre_original)}</strong><div class="muted">${esc(a.entidad_tipo)} #${a.entidad_id} · ${Math.max(1, Math.round((a.tamano || 0) / 1024))} KB</div>`,
            },
            { key: 'categoria', label: 'Formato', render: (a) => `<span class="badge badge-info">${esc(a.categoria.toUpperCase())}</span>` },
            { key: 'autor_nombre', label: 'Subido por', render: (a) => esc(a.autor_nombre || '-') },
            { key: 'created_at', label: 'Fecha', render: (a) => (a.created_at ? fmtDateTimeAr(a.created_at) : '-') },
            {
              key: 'acciones',
              label: '',
              align: 'right',
              render: (a) => `
                <div class="actions">
                  ${renderActionBtn({ icon: 'view', title: 'Ver / Editar PDF', attrs: { 'data-arch-view': a.id } })}
                  ${renderActionBtn({ icon: 'delete', title: 'Eliminar', variant: 'danger', attrs: { 'data-arch-del': a.id } })}
                </div>
              `,
            },
          ],
        });

        root.querySelectorAll('[data-arch-view]').forEach(b => b.addEventListener('click', (e) => {
          e.stopPropagation();
          const a = archivos.find(x => String(x.id) === b.dataset.archView);
          if (a) openFileViewerModal(a, { onSaved: draw });
        }));
        root.querySelectorAll('[data-arch-del]').forEach(b => b.addEventListener('click', async (e) => {
          e.stopPropagation();
          if (!(await showConfirmModal('¿Eliminar este archivo?'))) return;
          await api(`/api/adjuntos/${b.dataset.archDel}`, { method: 'DELETE' });
          toast('Archivo eliminado');
          await draw();
        }));
      },
    });
  };

  await draw();
}
