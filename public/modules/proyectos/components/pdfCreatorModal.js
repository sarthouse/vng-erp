import { api, toast } from '../../../lib/api.js';
import { esc } from '../../../lib/format.js';
import { mountRichEditor } from '../../../lib/engine/richEditorEngine.js';
import { createModal } from '../../../lib/engine/index.js';

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result || ''));
    r.onerror = () => reject(new Error('No se pudo leer el archivo'));
    r.readAsDataURL(file);
  });
}

/** Modal para crear un PDF desde texto enriquecido o un Formulario Rellenable (AcroForm). */
export function openCreatePdfModal({ onSaved = null } = {}) {
  const fields = [
    { label: 'Nombre completo / Razón Social', name: 'nombre_completo', type: 'text' },
    { label: 'CUIT / DNI', name: 'documento', type: 'text' },
    { label: 'Acepto las condiciones', name: 'acepta', type: 'checkbox' },
  ];
  let mode = 'doc';
  let editor = null;

  createModal({
    title: 'Crear PDF o Formulario Rellenable',
    size: 'xl',
    bodyHtml: `
      <div class="ve-toolbar-actions">
        <button type="button" class="btn btn-sm btn-primary" data-pdf-mode="doc">Documento PDF</button>
        <button type="button" class="btn btn-sm" data-pdf-mode="form">Formulario Rellenable</button>
      </div>
      <form id="form-pdf-create" class="form-grid">
        <label>
          <span>Título *</span>
          <input type="text" name="title" required placeholder="Ej: Ficha de Alta de Cliente" />
        </label>
        <label>
          <span>Nombre de archivo</span>
          <input type="text" name="nombre" placeholder="documento.pdf" />
        </label>
        <div class="full" id="pdf-create-doc-wrap">
          <span class="field-title">Contenido</span>
          <div id="pdf-create-editor"></div>
        </div>
        <div class="full hidden" id="pdf-create-form-wrap">
          <label class="full">
            <span>Subtítulo / Instrucciones</span>
            <input type="text" name="subtitle" placeholder="Completá los datos y guardá el archivo" />
          </label>
          <div class="card-header">
            <strong>Campos del Formulario</strong>
            <button type="button" class="btn btn-sm" id="btn-acro-add">+ Agregar Campo</button>
          </div>
          <div id="acro-fields-host" class="tb-widgets-cfg"></div>
        </div>
      </form>
    `,
    footerHtml: `
      <div class="actions">
        <button type="button" class="btn" data-ve-cancel>Cancelar</button>
        <button type="submit" form="form-pdf-create" class="btn btn-primary">Generar PDF</button>
      </div>
    `,
    onMount: (el, cleanup) => {
      editor = mountRichEditor(el.querySelector('#pdf-create-editor'), { placeholder: 'Escribí el contenido del PDF...' });
      const docWrap = el.querySelector('#pdf-create-doc-wrap');
      const formWrap = el.querySelector('#pdf-create-form-wrap');
      const fieldsHost = el.querySelector('#acro-fields-host');

      const renderFields = () => {
        fieldsHost.innerHTML = fields.map((f, i) => `
          <div class="tb-widget-cfg-row">
            <input type="text" class="input-sm" data-af-lbl="${i}" value="${esc(f.label)}" placeholder="Etiqueta visible" />
            <input type="text" class="input-sm" data-af-name="${i}" value="${esc(f.name)}" placeholder="nombre_campo" />
            <div class="ve-toolbar-actions">
              <select class="input-sm" data-af-type="${i}">
                <option value="text" ${f.type === 'text' ? 'selected' : ''}>Texto</option>
                <option value="checkbox" ${f.type === 'checkbox' ? 'selected' : ''}>Casilla</option>
              </select>
              <button type="button" class="btn btn-sm btn-danger" data-af-del="${i}">Quitar</button>
            </div>
          </div>
        `).join('');

        fieldsHost.querySelectorAll('[data-af-lbl]').forEach(inp => inp.addEventListener('input', () => { fields[Number(inp.dataset.afLbl)].label = inp.value; }));
        fieldsHost.querySelectorAll('[data-af-name]').forEach(inp => inp.addEventListener('input', () => { fields[Number(inp.dataset.afName)].name = inp.value; }));
        fieldsHost.querySelectorAll('[data-af-type]').forEach(sel => sel.addEventListener('change', () => { fields[Number(sel.dataset.afType)].type = sel.value; }));
        fieldsHost.querySelectorAll('[data-af-del]').forEach(btn => btn.addEventListener('click', () => {
          fields.splice(Number(btn.dataset.afDel), 1);
          renderFields();
        }));
      };
      renderFields();

      el.querySelectorAll('[data-pdf-mode]').forEach(btn => {
        btn.addEventListener('click', () => {
          mode = btn.dataset.pdfMode;
          el.querySelectorAll('[data-pdf-mode]').forEach(b => b.classList.toggle('btn-primary', b.dataset.pdfMode === mode));
          docWrap.classList.toggle('hidden', mode !== 'doc');
          formWrap.classList.toggle('hidden', mode !== 'form');
        });
      });

      el.querySelector('#btn-acro-add')?.addEventListener('click', () => {
        fields.push({ label: `Campo ${fields.length + 1}`, name: `campo_${fields.length + 1}`, type: 'text' });
        renderFields();
      });

      el.querySelector('[data-ve-cancel]')?.addEventListener('click', cleanup);
      el.querySelector('input[name="title"]')?.focus();

      el.querySelector('#form-pdf-create')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const title = fd.get('title');
        const nombre = fd.get('nombre') || `${title}.pdf`;
        try {
          if (mode === 'form') {
            const res = await api('/api/archivos/pdf/create-form', {
              method: 'POST',
              body: JSON.stringify({ title, subtitle: fd.get('subtitle') || '', nombre, fields }),
            });
            toast(`Formulario PDF creado: ${res.nombre}`);
          } else {
            const res = await api('/api/archivos/pdf/create', {
              method: 'POST',
              body: JSON.stringify({ title, nombre, bodyHtml: editor.getHtml() }),
            });
            toast(`PDF creado: ${res.nombre}`);
          }
          cleanup();
          await onSaved?.();
        } catch (err) { toast(err.message, true); }
      });
    },
  });
}

/** Modal para convertir imágenes (PNG/JPEG), CSV o texto plano en PDF. */
export function openConvertToPdfModal({ onSaved = null } = {}) {
  createModal({
    title: 'Convertir Archivos a PDF',
    size: 'md',
    bodyHtml: `
      <form id="form-pdf-convert" class="form-grid">
        <label>
          <span>Formato de origen</span>
          <select name="mode" id="conv-mode-sel">
            <option value="images">Imágenes (PNG / JPEG → PDF)</option>
            <option value="csv">Planilla CSV (CSV → Tabla PDF)</option>
            <option value="text">Texto plano (TXT → PDF)</option>
          </select>
        </label>
        <label>
          <span>Nombre del PDF resultante *</span>
          <input type="text" name="nombre" required value="convertido.pdf" />
        </label>
        <label class="full" id="conv-img-wrap">
          <span>Seleccionar imágenes (PNG o JPEG)</span>
          <input type="file" id="conv-img-files" multiple accept="image/png,image/jpeg" />
        </label>
        <label class="full hidden" id="conv-csv-wrap">
          <span>Seleccionar archivo CSV o pegar contenido</span>
          <input type="file" id="conv-csv-file" accept=".csv,text/csv" />
          <textarea name="csvText" rows="5" placeholder="Columna 1,Columna 2&#10;Valor A,Valor B"></textarea>
        </label>
        <label class="full hidden" id="conv-txt-wrap">
          <span>Texto a convertir</span>
          <textarea name="text" rows="6" placeholder="Pegá o escribí el texto acá..."></textarea>
        </label>
      </form>
    `,
    footerHtml: `
      <div class="actions">
        <button type="button" class="btn" data-ve-cancel>Cancelar</button>
        <button type="submit" form="form-pdf-convert" class="btn btn-primary">Convertir a PDF</button>
      </div>
    `,
    onMount: (el, cleanup) => {
      const modeSel = el.querySelector('#conv-mode-sel');
      const imgWrap = el.querySelector('#conv-img-wrap');
      const csvWrap = el.querySelector('#conv-csv-wrap');
      const txtWrap = el.querySelector('#conv-txt-wrap');

      modeSel?.addEventListener('change', () => {
        const m = modeSel.value;
        imgWrap.classList.toggle('hidden', m !== 'images');
        csvWrap.classList.toggle('hidden', m !== 'csv');
        txtWrap.classList.toggle('hidden', m !== 'text');
      });

      el.querySelector('#conv-csv-file')?.addEventListener('change', async (e) => {
        const f = e.target.files?.[0];
        if (f) el.querySelector('textarea[name="csvText"]').value = await f.text();
      });

      el.querySelector('[data-ve-cancel]')?.addEventListener('click', cleanup);
      el.querySelector('#form-pdf-convert')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const mode = fd.get('mode');
        const nombre = fd.get('nombre');
        try {
          const payload = { mode, nombre, title: nombre.replace(/\.pdf$/i, '') };
          if (mode === 'images') {
            const files = Array.from(el.querySelector('#conv-img-files')?.files || []);
            if (!files.length) { toast('Elegí al menos una imagen PNG o JPEG.', true); return; }
            payload.images = await Promise.all(files.map(readFileAsDataUrl));
          } else if (mode === 'csv') {
            payload.csvText = fd.get('csvText') || '';
          } else {
            payload.text = fd.get('text') || '';
          }
          const res = await api('/api/archivos/pdf/convert', { method: 'POST', body: JSON.stringify(payload) });
          toast(`PDF generado: ${res.nombre}`);
          cleanup();
          await onSaved?.();
        } catch (err) { toast(err.message, true); }
      });
    },
  });
}
