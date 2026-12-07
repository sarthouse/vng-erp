import { api, toast } from '../../../lib/api.js';
import { esc, fmtDateTimeAr } from '../../../lib/format.js';
import { createModal } from '../../../lib/engine/index.js';

/**
 * Visor embebido de archivos en modal + herramientas nativas de PDF (dividir, anotar, completar formulario).
 */
export async function openFileViewerModal(adj, { onSaved = null } = {}) {
  if (!adj?.id) return;
  const downloadUrl = `/api/adjuntos/${adj.id}/download`;
  const mime = String(adj.mime_type || '').toLowerCase();
  const isPdf = mime === 'application/pdf' || String(adj.nombre_original || '').toLowerCase().endsWith('.pdf');
  const isImg = mime.startsWith('image/');

  let pdfInfo = null;
  if (isPdf) {
    pdfInfo = await api(`/api/archivos/${adj.id}/inspect`).catch(() => null);
  }

  let previewHtml = `<p class="muted">Este formato no tiene vista previa en pantalla. Podés descargarlo con el botón inferior.</p>`;
  if (isImg) {
    previewHtml = `<div class="file-viewer-img-wrap"><img src="${downloadUrl}" alt="${esc(adj.nombre_original)}" class="file-viewer-img" /></div>`;
  } else if (isPdf) {
    previewHtml = `<iframe src="${downloadUrl}" class="file-viewer-frame" title="${esc(adj.nombre_original)}"></iframe>`;
  }

  createModal({
    title: adj.nombre_original,
    size: 'xl',
    bodyHtml: `
      <div class="ve-toolbar-actions">
        <span class="muted">${Math.max(1, Math.round((adj.tamano || 0) / 1024))} KB · ${adj.created_at ? fmtDateTimeAr(adj.created_at) : ''}${pdfInfo ? ` · ${pdfInfo.pageCount} pág.` : ''}</span>
        ${isImg ? '<button type="button" class="btn btn-sm" id="btn-img-to-pdf">Convertir a PDF</button>' : ''}
        ${isPdf ? `
          <button type="button" class="btn btn-sm" id="btn-pdf-split">Dividir páginas</button>
          <button type="button" class="btn btn-sm" id="btn-pdf-annotate">Anotar / Estampar</button>
          <button type="button" class="btn btn-sm" id="btn-pdf-form">Completar formulario${pdfInfo?.fields?.length ? ` (${pdfInfo.fields.length})` : ''}</button>
        ` : ''}
      </div>
      ${previewHtml}
    `,
    footerHtml: `
      <div class="actions">
        <a class="btn" href="${downloadUrl}" target="_blank" rel="noopener noreferrer">Abrir en pestaña / Descargar</a>
        <button type="button" class="btn btn-primary" data-ve-cancel>Cerrar</button>
      </div>
    `,
    onMount: (el, cleanup) => {
      el.querySelector('[data-ve-cancel]')?.addEventListener('click', cleanup);

      el.querySelector('#btn-img-to-pdf')?.addEventListener('click', async () => {
        try {
          const res = await api('/api/archivos/pdf/convert', {
            method: 'POST',
            body: JSON.stringify({ mode: 'adjunto_imagen', adjunto_id: adj.id }),
          });
          toast(`Imagen convertida: ${res.nombre}`);
          cleanup();
          await onSaved?.();
        } catch (err) { toast(err.message, true); }
      });

      el.querySelector('#btn-pdf-split')?.addEventListener('click', () => {
        const maxP = pdfInfo?.pageCount || 1;
        createModal({
          title: `Dividir PDF · ${adj.nombre_original}`,
          size: 'sm',
          bodyHtml: `
            <form id="form-pdf-split" class="form-grid">
              <label class="full">
                <span>Páginas a extraer (1 a ${maxP}, ej: 1-2,4) *</span>
                <input type="text" name="paginas" required value="1" />
              </label>
              <label class="full">
                <span>Nombre del nuevo archivo</span>
                <input type="text" name="nombre" value="${esc(adj.nombre_original.replace(/\.pdf$/i, ''))}-recorte.pdf" />
              </label>
            </form>
          `,
          footerHtml: `
            <div class="actions">
              <button type="button" class="btn" data-ve-cancel>Cancelar</button>
              <button type="submit" form="form-pdf-split" class="btn btn-primary">Extraer PDF</button>
            </div>
          `,
          onMount: (sel, sclean) => {
            sel.querySelector('[data-ve-cancel]')?.addEventListener('click', sclean);
            sel.querySelector('#form-pdf-split')?.addEventListener('submit', async (e) => {
              e.preventDefault();
              const fd = new FormData(e.target);
              try {
                const res = await api('/api/archivos/pdf/split', {
                  method: 'POST',
                  body: JSON.stringify({ adjunto_id: adj.id, paginas: fd.get('paginas'), nombre: fd.get('nombre') }),
                });
                toast(`PDF creado: ${res.nombre}`);
                sclean();
                cleanup();
                await onSaved?.();
              } catch (err) { toast(err.message, true); }
            });
          },
        });
      });

      el.querySelector('#btn-pdf-annotate')?.addEventListener('click', () => {
        const maxP = pdfInfo?.pageCount || 1;
        createModal({
          title: `Anotar PDF · ${adj.nombre_original}`,
          size: 'md',
          bodyHtml: `
            <form id="form-pdf-ann" class="form-grid">
              <label>
                <span>Tipo</span>
                <select name="type">
                  <option value="text">Texto / Nota</option>
                  <option value="stamp">Sello en recuadro</option>
                  <option value="highlight">Texto con resaltado</option>
                </select>
              </label>
              <label>
                <span>Página (1 a ${maxP})</span>
                <input type="number" name="page" min="1" max="${maxP}" value="1" />
              </label>
              <label class="full">
                <span>Texto *</span>
                <input type="text" name="text" required placeholder="Ej: APROBADO / Revisado por Administración" />
              </label>
              <label>
                <span>Posición X (mm desde izquierda)</span>
                <input type="number" name="xMm" min="0" max="200" value="20" />
              </label>
              <label>
                <span>Posición Y (mm desde arriba)</span>
                <input type="number" name="yMm" min="5" max="290" value="25" />
              </label>
              <label class="full">
                <span>Guardar como</span>
                <input type="text" name="nombre" value="${esc(adj.nombre_original.replace(/\.pdf$/i, ''))}-anotado.pdf" />
              </label>
            </form>
          `,
          footerHtml: `
            <div class="actions">
              <button type="button" class="btn" data-ve-cancel>Cancelar</button>
              <button type="submit" form="form-pdf-ann" class="btn btn-primary">Aplicar Anotación</button>
            </div>
          `,
          onMount: (ael, aclean) => {
            ael.querySelector('[data-ve-cancel]')?.addEventListener('click', aclean);
            ael.querySelector('#form-pdf-ann')?.addEventListener('submit', async (e) => {
              e.preventDefault();
              const fd = new FormData(e.target);
              try {
                const res = await api('/api/archivos/pdf/annotate', {
                  method: 'POST',
                  body: JSON.stringify({
                    adjunto_id: adj.id,
                    nombre: fd.get('nombre'),
                    anotaciones: [{
                      type: fd.get('type'),
                      page: Number(fd.get('page')),
                      text: fd.get('text'),
                      xMm: Number(fd.get('xMm')),
                      yMm: Number(fd.get('yMm')),
                    }],
                  }),
                });
                toast(`PDF anotado guardado: ${res.nombre}`);
                aclean();
                cleanup();
                await onSaved?.();
              } catch (err) { toast(err.message, true); }
            });
          },
        });
      });

      el.querySelector('#btn-pdf-form')?.addEventListener('click', () => {
        const fields = pdfInfo?.fields || [];
        if (!fields.length) {
          toast('Este PDF no tiene campos de formulario rellenables.', true);
          return;
        }
        createModal({
          title: `Completar Formulario · ${adj.nombre_original}`,
          size: 'md',
          bodyHtml: `
            <form id="form-pdf-fill" class="form-grid">
              ${fields.map(f => f.type === 'checkbox'
                ? `<label class="full"><input type="checkbox" name="fld_${esc(f.name)}" ${f.value === 'Yes' ? 'checked' : ''} /> <span>${esc(f.name)}</span></label>`
                : `<label class="full"><span>${esc(f.name)}</span><input type="text" name="fld_${esc(f.name)}" value="${esc(f.value)}" /></label>`).join('')}
              <label class="full">
                <span>Guardar resultado como</span>
                <input type="text" name="_out_nombre" value="${esc(adj.nombre_original.replace(/\.pdf$/i, ''))}-completado.pdf" />
              </label>
            </form>
          `,
          footerHtml: `
            <div class="actions">
              <button type="button" class="btn" data-ve-cancel>Cancelar</button>
              <button type="submit" form="form-pdf-fill" class="btn btn-primary">Guardar PDF Completado</button>
            </div>
          `,
          onMount: (fel, fclean) => {
            fel.querySelector('[data-ve-cancel]')?.addEventListener('click', fclean);
            fel.querySelector('#form-pdf-fill')?.addEventListener('submit', async (e) => {
              e.preventDefault();
              const valores = {};
              for (const f of fields) {
                const inp = fel.querySelector(`[name="fld_${CSS.escape(f.name)}"]`);
                if (!inp) continue;
                valores[f.name] = f.type === 'checkbox' ? inp.checked : inp.value;
              }
              const nombre = fel.querySelector('[name="_out_nombre"]')?.value || '';
              try {
                const res = await api('/api/archivos/pdf/fill-form', {
                  method: 'POST',
                  body: JSON.stringify({ adjunto_id: adj.id, valores, nombre }),
                });
                toast(`Formulario guardado: ${res.nombre}`);
                fclean();
                cleanup();
                await onSaved?.();
              } catch (err) { toast(err.message, true); }
            });
          },
        });
      });
    },
  });
}

/** Modal para fusionar 2 o más PDFs del repositorio. */
export function openMergePdfModal(pdfs = [], { onSaved = null } = {}) {
  if (pdfs.length < 2) {
    toast('Necesitás al menos 2 archivos PDF cargados para fusionar.', true);
    return;
  }
  createModal({
    title: 'Fusionar Archivos PDF',
    size: 'md',
    bodyHtml: `
      <form id="form-pdf-merge" class="form-grid">
        <div class="full">
          <span class="field-title">Elegí los PDFs a unir (mínimo 2)</span>
          <div class="ve-checkbox-grid">
            ${pdfs.map(p => `<label><input type="checkbox" name="pdf_id" value="${p.id}" /> <span>${esc(p.nombre_original)}</span></label>`).join('')}
          </div>
        </div>
        <label class="full">
          <span>Nombre del PDF resultante *</span>
          <input type="text" name="nombre" required value="documento-unificado.pdf" />
        </label>
      </form>
    `,
    footerHtml: `
      <div class="actions">
        <button type="button" class="btn" data-ve-cancel>Cancelar</button>
        <button type="submit" form="form-pdf-merge" class="btn btn-primary">Fusionar PDFs</button>
      </div>
    `,
    onMount: (el, cleanup) => {
      el.querySelector('[data-ve-cancel]')?.addEventListener('click', cleanup);

      el.querySelector('#btn-img-to-pdf')?.addEventListener('click', async () => {
        try {
          const res = await api('/api/archivos/pdf/convert', {
            method: 'POST',
            body: JSON.stringify({ mode: 'adjunto_imagen', adjunto_id: adj.id }),
          });
          toast(`Imagen convertida: ${res.nombre}`);
          cleanup();
          await onSaved?.();
        } catch (err) { toast(err.message, true); }
      });
      el.querySelector('#form-pdf-merge')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const ids = Array.from(el.querySelectorAll('input[name="pdf_id"]:checked')).map(c => Number(c.value));
        const nombre = new FormData(e.target).get('nombre');
        try {
          const res = await api('/api/archivos/pdf/merge', {
            method: 'POST',
            body: JSON.stringify({ adjunto_ids: ids, nombre }),
          });
          toast(`PDF fusionado creado: ${res.nombre}`);
          cleanup();
          await onSaved?.();
        } catch (err) { toast(err.message, true); }
      });
    },
  });
}
