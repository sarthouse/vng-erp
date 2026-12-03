import { api, toast } from '../../lib/api.js';
import { esc } from '../../lib/format.js';
import { renderHierarchyTree, renderViewSwitcher, renderSpreadsheetTable } from '../../lib/engine/index.js';
import { showConfirmModal, showPromptModal } from '../../lib/engine/index.js';

let catViewMode = 'lista';

export async function renderCategoriasView() {
  const root = document.getElementById('app-view');
  const config = await api('/api/config');
  const categorias = config.categorias || [];

  root.innerHTML = `
    <div class="page-header">
      <div>
        <h1>Categorías</h1>
        <p class="muted">Organizá tus productos en categorías y subcategorías jerárquicas.</p>
      </div>
      <div class="actions">
        <div id="cat-view-switch"></div>
      </div>
    </div>

    <div class="card">
      <div class="card-header">
        <h2>Categorías</h2>
      </div>
      <div id="cat-list-container"></div>
    </div>
  `;

  const renderCatBody = () => {
    renderViewSwitcher(root.querySelector('#cat-view-switch'), {
      active: catViewMode,
      modes: [
        { id: 'lista', label: 'Lista Editable' },
        { id: 'arbol', label: 'Árbol Jerárquico' },
      ],
      onChange: (mode) => {
        catViewMode = mode;
        renderCatBody();
      },
    });

    const container = root.querySelector('#cat-list-container');
    if (catViewMode === 'arbol') {
      renderHierarchyTree(container, {
        rows: categorias,
        idKey: 'id',
        parentKey: 'padre_id',
        searchable: true,
        searchPlaceholder: 'Buscar categoría...',
        addChildLabel: '+ Subcategoría',
        onAddChild: async (parentCat) => {
          const nombre = await showPromptModal(`Nueva subcategoría dentro de "${parentCat.nombre}":`, {
            title: 'Nueva subcategoría',
            placeholder: 'Nombre',
          });
          if (!nombre || !nombre.trim()) return;
          try {
            await api('/api/categorias', {
              method: 'POST',
              body: JSON.stringify({ nombre: nombre.trim(), padre_id: parentCat.id }),
            });
            toast('Subcategoría creada');
            renderCategoriasView();
          } catch (err) {
            toast(err.message, 'error');
          }
        },
        emptyText: 'No hay categorías cargadas.',
        renderNode: (c) => `
          <div>
            <strong>${esc(c.nombre)}</strong>
            ${c.descripcion ? `<span class="muted sx-04a5ff">— ${esc(c.descripcion)}</span>` : ''}
          </div>
        `,
      });
      return;
    }

    renderSpreadsheetTable(container, {
      rows: categorias,
      emptyText: 'No hay categorías cargadas.',
      compact: true,
      defaultNewRow: () => ({ nombre: '', padre_id: null, padre_nombre: '', descripcion: '' }),
      onCreateRow: async ({ row }) => {
        if (!String(row.nombre || '').trim()) return false;
        try {
          const res = await api('/api/categorias', {
            method: 'POST',
            body: JSON.stringify({
              nombre: String(row.nombre).trim(),
              padre_id: row.padre_id ? Number(row.padre_id) : null,
              descripcion: row.descripcion || '',
            }),
          });
          if (res?.id) row.id = res.id;
          if (row.padre_id) {
            const padre = categorias.find(p => Number(p.id) === Number(row.padre_id));
            row.padre_nombre = padre ? (padre.display_name || (padre.padre_nombre ? `${padre.padre_nombre} / ${padre.nombre}` : padre.nombre)) : '';
          }
          toast('Categoría agregada');
          return true;
        } catch (err) {
          toast(err.message, true);
          throw err;
        }
      },
      columns: [
        { key: 'nombre', label: 'Nombre', type: 'text', parse: (v) => String(v || '').trim(), render: (c) => c.nombre ? esc(c.nombre) : '<span class="muted">Nueva categoría...</span>' },
        {
          key: 'padre_id',
          label: 'Categoría Padre',
          type: 'select',
          options: (c) => [
            { value: '', label: '-- Ninguna --' },
            ...categorias.filter(p => p.id !== c.id).map(p => ({
              value: String(p.id),
              label: p.display_name || (p.padre_nombre ? `${p.padre_nombre} / ${p.nombre}` : p.nombre),
            })),
          ],
          getValue: (c) => (c.padre_id ? String(c.padre_id) : ''),
          parse: (v) => (v ? Number(v) : null),
          render: (c) => esc(c.padre_nombre || '-- Ninguna --'),
        },
        {
          key: 'descripcion',
          label: 'Descripción',
          type: 'text',
          render: (c) => c.descripcion ? esc(c.descripcion) : '<span class="muted">Sin descripción</span>',
        },
      ],
      onDeleteRow: async (c) => {
        if (!(await showConfirmModal('¿Eliminar esta categoría?'))) return;
        try {
          await api(`/api/categorias/${c.id}`, { method: 'DELETE' });
          toast('Categoría eliminada');
          await renderCategoriasView();
        } catch (err) {
          toast(err.message, true);
        }
      },
      onCellChange: async ({ row, key, value }) => {
        try {
          await api(`/api/categorias/${row.id}`, {
            method: 'PUT',
            body: JSON.stringify({
              nombre: key === 'nombre' ? value : row.nombre,
              padre_id: key === 'padre_id' ? value : (row.padre_id || null),
              descripcion: key === 'descripcion' ? value : (row.descripcion || ''),
            }),
          });
          toast('Categoría actualizada');
        } catch (err) {
          toast(err.message, true);
          throw err;
        }
      },
    });
  };

  renderCatBody();
}

export async function renderVariantesView() {
  const root = document.getElementById('app-view');
  const config = await api('/api/config');
  const variantes = config.variantes || [];

  root.innerHTML = `
    <div class="page-header">
      <div>
        <h1>Variantes</h1>
        <p class="muted">Atributos y valores para clasificar productos y componentes.</p>
      </div>
      <div class="actions">
        <button type="button" id="btn-seed-talles" class="btn btn-sm">Generar Talles 35–45</button>
      </div>
    </div>

    <div class="card">
      <div class="card-header">
        <h2>Variantes</h2>
      </div>
      <div class="card-body">
        <div id="cat-variantes-sheet"></div>
      </div>
    </div>
  `;

  renderSpreadsheetTable(root.querySelector('#cat-variantes-sheet'), {
    rows: variantes,
    compact: true,
    emptyText: 'No hay variantes configuradas. Agregá una fila al pie o generá los talles 35–45.',
    defaultNewRow: () => ({ atributo: '', valor: '' }),
    onCreateRow: async ({ row }) => {
      const atributo = String(row.atributo || '').trim();
      const valor = String(row.valor || '').trim();
      if (!atributo || !valor) return false;
      try {
        const res = await api('/api/variantes', {
          method: 'POST',
          body: JSON.stringify({ atributo, valor }),
        });
        if (res?.id) row.id = res.id;
        toast('Variante agregada');
        return true;
      } catch (err) {
        toast(err.message, true);
        throw err;
      }
    },
    columns: [
      {
        key: 'atributo',
        label: 'Atributo',
        type: 'text',
        editable: (v) => Boolean(v.__isNew),
        parse: (v) => String(v || '').trim(),
        render: (v) => v.atributo ? `<strong>${esc(v.atributo)}</strong>` : '<span class="muted">Nuevo atributo...</span>',
      },
      {
        key: 'valor',
        label: 'Valor',
        type: 'text',
        editable: (v) => Boolean(v.__isNew),
        parse: (v) => String(v || '').trim(),
        render: (v) => v.valor ? `<span class="badge-pill">${esc(v.valor)}</span>` : '<span class="muted">Valor...</span>',
      },
    ],
    onDeleteRow: async (v) => {
      if (!(await showConfirmModal(`¿Eliminar la variante "${v.atributo}: ${v.valor}"?`))) return;
      try {
        await api(`/api/variantes/${v.id}`, { method: 'DELETE' });
        toast('Variante eliminada');
        await renderVariantesView();
      } catch (err) {
        toast(err.message, true);
      }
    },
  });

  root.querySelector('#btn-seed-talles').addEventListener('click', async () => {
    try {
      await api('/api/variantes/seed-talles', { method: 'POST' });
      toast('Talles 35–45 generados');
      await renderVariantesView();
    } catch (err) {
      toast(err.message, true);
    }
  });
}

export async function renderUnidadesView() {
  const root = document.getElementById('app-view');
  const config = await api('/api/config');
  const unidades = config.unidades || [];

  root.innerHTML = `
    <div class="page-header">
      <div>
        <h1>Unidades</h1>
        <p class="muted">Unidad base con factor 1; las demás muestran su factor de conversión.</p>
      </div>
    </div>

    <div class="card">
      <div class="card-header">
        <h2>Unidades</h2>
      </div>
      <div class="card-body">
        <div id="cat-unidades-sheet"></div>
      </div>
    </div>
  `;

  renderSpreadsheetTable(root.querySelector('#cat-unidades-sheet'), {
    rows: unidades,
    compact: true,
    emptyText: 'Sin unidades configuradas.',
    defaultNewRow: () => ({ grupo: 'General', nombre: '', factor: 1 }),
    onCreateRow: async ({ row }) => {
      const nombre = String(row.nombre || '').trim();
      const grupo = String(row.grupo || 'General').trim() || 'General';
      const factor = Number(row.factor) || 1;
      if (!nombre) return false;
      try {
        const res = await api('/api/unidades', {
          method: 'POST',
          body: JSON.stringify({ nombre, grupo, factor }),
        });
        if (res?.id) row.id = res.id;
        row.grupo = grupo;
        row.factor = factor;
        toast('Unidad agregada');
        return true;
      } catch (err) {
        toast(err.message, true);
        throw err;
      }
    },
    columns: [
      {
        key: 'grupo',
        label: 'Categoría',
        type: 'text',
        editable: (u) => Boolean(u.__isNew),
        parse: (v) => String(v || 'General').trim() || 'General',
        render: (u) => `<strong>${esc(u.grupo || 'General')}</strong>`,
      },
      {
        key: 'nombre',
        label: 'Unidad',
        type: 'text',
        editable: (u) => Boolean(u.__isNew),
        parse: (v) => String(v || '').trim(),
        render: (u) => u.nombre
          ? `<span class="badge-pill uom ${Number(u.factor) === 1 ? 'base' : ''}">${esc(u.nombre)}</span>`
          : '<span class="muted">Nueva unidad...</span>',
      },
      {
        key: 'factor',
        label: 'Factor',
        type: 'number',
        align: 'right',
        editable: (u) => Boolean(u.__isNew),
        parse: (v) => Math.max(0.000001, Number(v) || 1),
        render: (u) => Number(u.factor) === 1 ? '<span class="badge badge-confirmado">Base (×1)</span>' : `×${u.factor}`,
      },
    ],
    onDeleteRow: async (u) => {
      if (!(await showConfirmModal(`¿Eliminar la unidad "${u.nombre}"?`))) return;
      try {
        await api(`/api/unidades/${u.id}`, { method: 'DELETE' });
        toast('Unidad eliminada');
        await renderUnidadesView();
      } catch (err) {
        toast(err.message, true);
      }
    },
  });
}

export async function renderUbicacionesView() {
  const root = document.getElementById('app-view');
  const ubicaciones = await api('/api/ubicaciones').catch(() => []);
  const internasUbic = ubicaciones.filter(u => u.tipo === 'interna' && u.activa);

  root.innerHTML = `
    <div class="page-header">
      <div>
        <h1>Ubicaciones</h1>
        <p class="muted">Ubicaciones internas, dedicadas y virtuales.</p>
      </div>
    </div>

    <div class="card">
      <div class="card-header">
        <h2>Ubicaciones</h2>
      </div>
      <div class="card-body">
        <div id="ubic-sheet-host"></div>
      </div>
    </div>

    <div class="card">
      <div class="card-header">
        <h2>Árbol de Ubicaciones</h2>
        <span class="muted">Jerarquía por ubicación padre</span>
      </div>
      <div class="card-body">
        <div id="ubic-tree-host"></div>
      </div>
    </div>
  `;

  renderSpreadsheetTable(root.querySelector('#ubic-sheet-host'), {
    rows: ubicaciones,
    emptyText: 'Sin ubicaciones cargadas.',
    compact: true,
    defaultNewRow: () => ({ codigo: '', nombre: '', tipo: 'interna', parent_id: null, parent_nombre: '', activa: 1 }),
    onCreateRow: async ({ row }) => {
      if (!String(row.nombre || '').trim()) return false;
      try {
        const nombre = String(row.nombre).trim();
        const codigo = String(row.codigo || '').trim();
        const tipo = row.tipo || 'interna';
        const parent_id = row.parent_id ? Number(row.parent_id) : null;
        const res = await api('/api/ubicaciones', {
          method: 'POST',
          body: JSON.stringify({ nombre, codigo, tipo, parent_id }),
        });
        if (res?.id) row.id = res.id;
        row.codigo = codigo || nombre.toUpperCase().replace(/[^A-Z0-9]+/g, '-').slice(0, 20);
        if (parent_id) {
          const padre = ubicaciones.find(u => Number(u.id) === parent_id);
          row.parent_nombre = padre ? padre.nombre : '';
        }
        toast('Ubicación creada');
        return true;
      } catch (err) {
        toast(err.message, true);
        throw err;
      }
    },
    columns: [
      {
        key: 'codigo',
        label: 'Código',
        type: 'text',
        nowrap: true,
        editable: (u) => Boolean(u.__isNew),
        parse: (v) => String(v || '').trim().toUpperCase(),
        render: (u) => u.codigo ? `<code>${esc(u.codigo)}</code>` : '<span class="muted">Auto</span>',
      },
      {
        key: 'nombre',
        label: 'Nombre',
        type: 'text',
        editable: (u) => !(u.es_sistema || u.es_default),
        parse: (v) => String(v || '').trim(),
        render: (u) => u.nombre ? `<strong>${esc(u.nombre)}</strong>` : '<span class="muted">Nueva ubicación...</span>',
      },
      {
        key: 'tipo',
        label: 'Tipo',
        type: 'select',
        editable: (u) => !(u.es_sistema || u.es_default),
        options: [
          { value: 'interna', label: 'Interna' },
          { value: 'dedicada', label: 'Dedicada' },
          { value: 'virtual', label: 'Virtual' },
        ],
        render: (u) => u.tipo === 'virtual'
          ? '<span class="badge badge-muted">Virtual</span>'
          : (u.tipo === 'dedicada' ? '<span class="badge badge-parcial">Dedicada</span>' : '<span class="badge badge-confirmado">Interna</span>'),
      },
      {
        key: 'parent_id',
        label: 'Ubicación Padre',
        type: 'select',
        editable: (u) => Boolean(u.__isNew) || !(u.es_sistema || u.es_default),
        options: (u) => [
          { value: '', label: '-- Sin padre --' },
          ...internasUbic.filter(p => p.id !== u.id).map(p => ({ value: String(p.id), label: `${p.nombre} (${p.codigo})` })),
        ],
        getValue: (u) => (u.parent_id ? String(u.parent_id) : ''),
        parse: (v) => (v ? Number(v) : null),
        render: (u) => `<span class="muted">${esc(u.parent_nombre || '—')}</span>`,
      },
      {
        key: 'activa',
        label: 'Activa',
        type: 'checkbox',
        align: 'center',
        editable: (u) => !u.__isNew && !(u.es_sistema || u.es_default),
      },
    ],
    canDeleteRow: (u) => !(u.es_sistema || u.es_default),
    extraActions: (u) => (u.es_sistema || u.es_default)
      ? '<span class="badge badge-muted">Protegida</span>'
      : '',
    onDeleteRow: async (u) => {
      if (u.es_sistema || u.es_default) return;
      if (!(await showConfirmModal('¿Eliminar esta ubicación?'))) return;
      try {
        await api(`/api/ubicaciones/${u.id}`, { method: 'DELETE' });
        toast('Ubicación eliminada');
        await renderUbicacionesView();
      } catch (err) {
        toast(err.message, true);
      }
    },
    onCellChange: async ({ row, key, value }) => {
      try {
        await api(`/api/ubicaciones/${row.id}`, {
          method: 'PUT',
          body: JSON.stringify({
            nombre: key === 'nombre' ? value : row.nombre,
            tipo: key === 'tipo' ? value : row.tipo,
            parent_id: key === 'parent_id' ? value : (row.parent_id || null),
            activa: key === 'activa' ? Boolean(Number(value)) : Boolean(row.activa),
          }),
        });
        if (key === 'parent_id') {
          const padre = ubicaciones.find(u => Number(u.id) === Number(value));
          row.parent_nombre = padre ? padre.nombre : '';
        }
        toast('Ubicación actualizada');
      } catch (err) {
        toast(err.message, true);
        throw err;
      }
    },
  });

  renderHierarchyTree(root.querySelector('#ubic-tree-host'), {
    items: ubicaciones,
    idKey: 'id',
    parentKey: 'parent_id',
    emptyText: 'Sin ubicaciones cargadas.',
    searchable: true,
    searchPlaceholder: 'Buscar ubicación o código...',
    getSearchText: (u) => `${u.nombre || ''} ${u.codigo || ''} ${u.tipo || ''}`,
    addChildLabel: '+ Sub-ubicación',
    onAddChild: async (parent) => {
      const nombre = await showPromptModal(`Nueva sub-ubicación dentro de "${parent.nombre}"`, {
        placeholder: 'Nombre de la sub-ubicación',
      });
      if (!nombre || !nombre.trim()) return;
      try {
        await api('/api/ubicaciones', {
          method: 'POST',
          body: JSON.stringify({
            nombre: nombre.trim(),
            tipo: parent.tipo || 'interna',
            parent_id: parent.id,
          }),
        });
        toast('Sub-ubicación creada');
        await renderUbicacionesView();
      } catch (err) {
        toast(err.message, true);
      }
    },
    renderNode: (u) => `
      <span><strong>${esc(u.nombre)}</strong></span>
      ${u.codigo ? `<code>${esc(u.codigo)}</code>` : ''}
      <span class="badge ${u.tipo === 'virtual' ? 'badge-muted' : (u.tipo === 'dedicada' ? 'badge-parcial' : 'badge-confirmado')}">${esc(u.tipo || 'interna')}</span>
      ${Number(u.activa) === 0 ? '<span class="badge badge-anulado">Inactiva</span>' : ''}
    `,
  });
}
