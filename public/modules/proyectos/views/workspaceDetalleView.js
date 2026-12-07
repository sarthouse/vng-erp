import { api, toast } from '../../../lib/api.js';
import { esc } from '../../../lib/format.js';
import { openPdfFromEndpoint } from '../../../lib/printClient.js';
import { mountDetailView, mountBlockEditor, renderSpreadsheetTable, renderDataTable } from '../../../lib/engine/index.js';
import { navigate } from '../../../router.js';

const RESOURCE_CFG = {
  documento: {
    backHref: '/proyectos/documentos',
    backLabel: '← Base de Conocimiento',
    apiBase: '/api/documentos',
    titleField: 'titulo',
    htmlField: 'contenido_html',
    defaultTitle: 'Nuevo Documento / Artículo',
    refTipo: 'documento',
  },
  hoja: {
    backHref: '/proyectos/hojas',
    backLabel: '← Tablas y Hojas',
    apiBase: '/api/hojas',
    titleField: 'nombre',
    defaultTitle: 'Nueva Hoja de Cálculo',
    refTipo: 'hoja',
  },
  contrato: {
    backHref: '/proyectos/contratos',
    backLabel: '← Contratos y Plantillas',
    apiBase: '/api/contratos',
    titleField: 'titulo',
    htmlField: 'documento_html',
    defaultTitle: 'Nuevo Contrato',
    refTipo: 'contrato',
  },
  plantilla: {
    backHref: '/proyectos/contratos',
    backLabel: '← Plantillas',
    apiBase: '/api/plantillas-doc',
    titleField: 'nombre',
    htmlField: 'cuerpo_html',
    defaultTitle: 'Nueva Plantilla de Documento',
    refTipo: 'plantilla_doc',
  },
  clausula: {
    backHref: '/proyectos/contratos',
    backLabel: '← Cláusulas',
    apiBase: '/api/clausulas',
    titleField: 'titulo',
    htmlField: 'contenido_html',
    defaultTitle: 'Nueva Cláusula',
    refTipo: 'clausula',
  },
  expediente: {
    backHref: '/proyectos/expedientes',
    backLabel: '← Expedientes y Carpetas',
    apiBase: '/api/carpetas',
    titleField: 'nombre',
    defaultTitle: 'Nuevo Expediente / Carpeta',
    refTipo: 'carpeta',
  },
  tarea: {
    backHref: '/tareas',
    backLabel: '← Todas las Tareas',
    apiBase: '/api/tareas',
    titleField: 'titulo',
    htmlField: 'descripcion',
    defaultTitle: 'Nueva Tarea',
    refTipo: 'tarea',
  },
};

export async function renderWorkspaceDetalleView(container, tipo, idParam) {
  const root = container || document.getElementById('app-view');
  const cfg = RESOURCE_CFG[tipo];
  if (!root || !cfg) return;

  const isNew = String(idParam) === 'nuevo';
  const [item, proyectos, contactos] = await Promise.all([
    isNew ? Promise.resolve({}) : api(`${cfg.apiBase}/${idParam}`),
    api('/api/proyectos').catch(() => []),
    tipo === 'contrato' ? api('/api/contactos?limit=200').catch(() => []) : Promise.resolve([]),
  ]);

  let editor = null;
  let sheetRows = Array.isArray(item?.filas) ? item.filas : [['Concepto', 'Valor', 'Notas'], ['', '0', '']];
  let sheetCols = Array.isArray(item?.columnas) ? item.columnas : [{ name: 'c1', label: 'Columna A' }, { name: 'c2', label: 'Columna B' }, { name: 'c3', label: 'Columna C' }];

  const title = isNew ? cfg.defaultTitle : (item?.[cfg.titleField] || `${tipo} #${idParam}`);

  const buildPropsHtml = () => {
    const pryOpts = `<option value="">-- Sin proyecto --</option>${(proyectos || []).map(p =>
      `<option value="${p.id}" ${Number(item?.proyecto_id) === Number(p.id) ? 'selected' : ''}>${esc(p.nombre)}</option>`,
    ).join('')}`;

    if (tipo === 'documento') {
      return `
        <label class="full"><span>Título *</span><input type="text" name="titulo" required value="${esc(item?.titulo || '')}" placeholder="Título del artículo, guía o informe..." /></label>
        <label><span>Tipo</span><select name="tipo">
          ${['articulo', 'guia', 'minuta', 'informe'].map(t => `<option value="${t}" ${(item?.tipo || 'articulo') === t ? 'selected' : ''}>${t}</option>`).join('')}
        </select></label>
        <label><span>Estado</span><select name="estado">
          ${['Borrador', 'Publicado', 'Archivado'].map(e => `<option value="${e}" ${(item?.estado || 'Borrador') === e ? 'selected' : ''}>${e}</option>`).join('')}
        </select></label>
        <label class="full"><span>Proyecto</span><select name="proyecto_id">${pryOpts}</select></label>
      `;
    }
    if (tipo === 'hoja') {
      return `
        <label><span>Nombre *</span><input type="text" name="nombre" required value="${esc(item?.nombre || '')}" /></label>
        <label><span>Proyecto</span><select name="proyecto_id">${pryOpts}</select></label>
      `;
    }
    if (tipo === 'contrato') {
      const ctoOpts = `<option value="">-- Sin contacto --</option>${(contactos || []).map(c =>
        `<option value="${c.id}" ${Number(item?.contacto_id) === Number(c.id) ? 'selected' : ''}>${esc(c.nombre)}</option>`,
      ).join('')}`;
      return `
        <label><span>Número *</span><input type="text" name="numero" required value="${esc(item?.numero || `CTR-${Date.now().toString().slice(-5)}`)}" /></label>
        <label><span>Título *</span><input type="text" name="titulo" required value="${esc(item?.titulo || '')}" /></label>
        <label><span>Contacto</span><select name="contacto_id">${ctoOpts}</select></label>
        <label><span>Proyecto</span><select name="proyecto_id">${pryOpts}</select></label>
        <label><span>Fecha Inicio</span><input type="date" name="fecha_inicio" value="${esc(item?.fecha_inicio || '')}" /></label>
        <label><span>Fecha Fin</span><input type="date" name="fecha_fin" value="${esc(item?.fecha_fin || '')}" /></label>
      `;
    }
    if (tipo === 'plantilla') {
      return `
        <label><span>Nombre *</span><input type="text" name="nombre" required value="${esc(item?.nombre || '')}" /></label>
        <label><span>Tipo</span><select name="tipo_documento">
          ${['contrato', 'anexo', 'informe', 'acta'].map(t => `<option value="${t}" ${(item?.tipo_documento || 'contrato') === t ? 'selected' : ''}>${t}</option>`).join('')}
        </select></label>
      `;
    }
    if (tipo === 'clausula') {
      return `
        <label><span>Código</span><input type="text" name="codigo" value="${esc(item?.codigo || '')}" /></label>
        <label><span>Título *</span><input type="text" name="titulo" required value="${esc(item?.titulo || '')}" /></label>
        <label><span>Categoría</span><select name="categoria">
          ${['comercial', 'confidencialidad', 'servicios', 'garantia', 'penalidades', 'laboral'].map(c => `<option value="${c}" ${(item?.categoria || 'comercial') === c ? 'selected' : ''}>${c}</option>`).join('')}
        </select></label>
      `;
    }
    if (tipo === 'expediente') {
      return `
        <label><span>Nombre *</span><input type="text" name="nombre" required value="${esc(item?.nombre || '')}" /></label>
        <label><span>Tipo</span><select name="tipo">
          ${['carpeta', 'expediente'].map(t => `<option value="${t}" ${(item?.tipo || 'expediente') === t ? 'selected' : ''}>${t}</option>`).join('')}
        </select></label>
        <label><span>Estado</span><select name="estado">
          ${['Abierto', 'En Trámite', 'Cerrado', 'Archivado'].map(e => `<option value="${e}" ${(item?.estado || 'Abierto') === e ? 'selected' : ''}>${e}</option>`).join('')}
        </select></label>
        <label><span>Proyecto</span><select name="proyecto_id">${pryOpts}</select></label>
        <label class="full"><span>Descripción</span><textarea name="descripcion" rows="2">${esc(item?.descripcion || '')}</textarea></label>
      `;
    }
    return `
      <label class="full"><span>Título *</span><input type="text" name="titulo" required value="${esc(item?.titulo || '')}" /></label>
      <label><span>Estado</span><select name="estado">
        ${['Pendiente', 'En Proceso', 'En Revisión', 'Completada', 'Cancelada'].map(e => `<option value="${e}" ${(item?.estado || 'Pendiente') === e ? 'selected' : ''}>${e}</option>`).join('')}
      </select></label>
      <label><span>Prioridad</span><select name="prioridad">
        ${['Baja', 'Media', 'Alta', 'Urgente'].map(p => `<option value="${p}" ${(item?.prioridad || 'Media') === p ? 'selected' : ''}>${p}</option>`).join('')}
      </select></label>
      <label><span>Vencimiento</span><input type="date" name="fecha_vencimiento" value="${esc(item?.fecha_vencimiento || '')}" /></label>
      <label><span>Proyecto</span><select name="proyecto_id">${pryOpts}</select></label>
    `;
  };

  const actions = [];
  if (!isNew && tipo === 'contrato') {
    actions.push({ label: 'Descargar PDF', variant: 'secondary', onClick: () => openPdfFromEndpoint(`/api/contratos/${idParam}/pdf`, {}, `contrato-${idParam}.pdf`) });
  }
  if (!isNew && tipo === 'documento') {
    actions.push({ label: 'Descargar PDF', variant: 'secondary', onClick: () => openPdfFromEndpoint(`/api/documentos/${idParam}/pdf`, {}, `documento-${idParam}.pdf`) });
  }

  await mountDetailView(root, {
    backHref: cfg.backHref,
    backLabel: cfg.backLabel,
    title,
    subtitle: isNew ? 'Creación integrada en vista de trabajo' : `Registro #${idParam}`,
    actions,
    meta: isNew ? null : { referencia_tipo: cfg.refTipo, referencia_id: Number(idParam), referencia_label: title },
    tabs: [
      {
        id: 'contenido',
        label: 'Contenido y Propiedades',
        html: `
          <form id="ws-det-form" class="card mb-md">
            <div class="form-grid">${buildPropsHtml()}</div>
            ${cfg.htmlField ? `<div class="mt-md"><div id="ws-block-editor-host"></div></div>` : ''}
            ${tipo === 'hoja' ? `<div class="mt-md"><div id="ws-sheet-host"></div></div>` : ''}
            <div class="actions mt-md">
              <button type="submit" class="btn btn-primary">${isNew ? 'Crear' : 'Guardar cambios'}</button>
            </div>
          </form>
          ${(!isNew && tipo === 'expediente') ? '<div class="card"><h3>Contenido del Expediente</h3><div id="ws-exp-contenido"></div></div>' : ''}
        `,
        onMount: async (panel) => {
          const edHost = panel.querySelector('#ws-block-editor-host');
          if (edHost) {
            editor = mountBlockEditor(edHost, { initialHtml: item?.[cfg.htmlField] || '' });
          }

          const shHost = panel.querySelector('#ws-sheet-host');
          if (shHost) {
            renderSpreadsheetTable(shHost, {
              columns: sheetCols,
              rows: sheetRows,
              onChange: ({ columns, rows }) => {
                if (columns) sheetCols = columns;
                if (rows) sheetRows = rows;
              },
            });
          }

          const expHost = panel.querySelector('#ws-exp-contenido');
          if (expHost) {
            const cont = await api(`/api/carpetas/${idParam}/contenido`).catch(() => ({ contratos: [], documentos: [], hojas: [] }));
            const items = [
              ...(cont.contratos || []).map(c => ({ tipo: 'Contrato', nombre: c.titulo, href: `/proyectos/contratos/${c.id}` })),
              ...(cont.documentos || []).map(d => ({ tipo: 'Documento', nombre: d.titulo, href: `/proyectos/documentos/${d.id}` })),
              ...(cont.hojas || []).map(h => ({ tipo: 'Hoja', nombre: h.nombre, href: `/proyectos/hojas/${h.id}` })),
            ];
            renderDataTable(expHost, {
              rows: items,
              selectable: false,
              paginate: false,
              emptyText: 'Expediente vacío.',
              columns: [
                { key: 'tipo', label: 'Tipo' },
                { key: 'nombre', label: 'Elemento', render: r => `<a href="${r.href}" data-link class="link-primary">${esc(r.nombre)}</a>` },
              ],
            });
          }

          panel.querySelector('#ws-det-form')?.addEventListener('submit', async (ev) => {
            ev.preventDefault();
            const fd = new FormData(ev.currentTarget);
            const payload = Object.fromEntries(fd.entries());
            if (payload.proyecto_id === '') payload.proyecto_id = null;
            else if (payload.proyecto_id) payload.proyecto_id = Number(payload.proyecto_id);
            if (payload.contacto_id === '') payload.contacto_id = null;
            else if (payload.contacto_id) payload.contacto_id = Number(payload.contacto_id);
            if (cfg.htmlField && editor) payload[cfg.htmlField] = editor.getHtml();
            if (tipo === 'hoja') {
              payload.columnas = sheetCols;
              payload.filas = sheetRows;
            }
            try {
              if (isNew) {
                const res = await api(cfg.apiBase, { method: 'POST', body: payload });
                toast('Creado correctamente');
                const baseRoute = cfg.backHref === '/tareas' ? '/tareas' : cfg.backHref;
                navigate(`${baseRoute}/${res.id}`);
              } else {
                await api(`${cfg.apiBase}/${idParam}`, { method: 'PUT', body: payload });
                toast('Cambios guardados');
              }
            } catch (err) {
              toast(err.message || 'Error al guardar', true);
            }
          });
        },
      },
    ],
  });
}
