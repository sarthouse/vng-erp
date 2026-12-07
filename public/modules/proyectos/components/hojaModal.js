import { api, toast } from '../../../lib/api.js';
import { esc, fmtMoney, fmtNum, exportRowsToCSV } from '../../../lib/format.js';
import { createModal, showConfirmModal, renderSpreadsheetTable } from '../../../lib/engine/index.js';
import { evaluateGrid, indexToColLetters } from '../lib/formulaEngine.js';

const TIPOS_COL = [
  { value: 'text', label: 'Texto' },
  { value: 'number', label: 'Número' },
  { value: 'currency', label: 'Moneda ($)' },
  { value: 'date', label: 'Fecha' },
  { value: 'checkbox', label: 'Casilla' },
];

function formatEvaluated(val, tipo) {
  if (val === null || val === undefined || val === '') return '';
  if (typeof val === 'string' && val.startsWith('#')) return val;
  if (tipo === 'currency' && Number.isFinite(Number(val))) return fmtMoney(Number(val));
  if (tipo === 'number' && Number.isFinite(Number(val))) return fmtNum(Number(val), 2);
  if (tipo === 'checkbox') return val ? 'Sí' : 'No';
  return String(val);
}

/**
 * Modal compartido para crear o editar una tabla/hoja de cálculo con fórmulas en vivo.
 */
export function openHojaModal({ hoja = null, proyectoId = null, proyectos = [], onSaved = null } = {}) {
  const isEdit = Boolean(hoja?.id);
  const cols = (hoja?.columnas?.length ? hoja.columnas : [
    { key: 'c1', nombre: 'Concepto', tipo: 'text', opciones: [] },
    { key: 'c2', nombre: 'Cantidad', tipo: 'number', opciones: [] },
    { key: 'c3', nombre: 'Importe', tipo: 'currency', opciones: [] },
  ]).map(c => ({ ...c }));
  const filas = (hoja?.filas?.length ? hoja.filas : [['', 0, 0]]).map(r => (Array.isArray(r) ? [...r] : []));

  createModal({
    title: isEdit ? hoja.nombre : 'Nueva Hoja de Cálculo',
    size: 'xl',
    bodyHtml: `
      <form id="form-hoja-meta" class="form-grid">
        <label>
          <span>Nombre *</span>
          <input type="text" name="nombre" required value="${esc(hoja?.nombre || '')}" placeholder="Ej: Presupuesto de Materiales" />
        </label>
        <label>
          <span>Proyecto</span>
          <select name="proyecto_id" ${proyectoId ? 'disabled' : ''}>
            <option value="">-- General --</option>
            ${proyectos.map(p => `<option value="${p.id}" ${String(proyectoId || hoja?.proyecto_id || '') === String(p.id) ? 'selected' : ''}>${esc(p.codigo)} · ${esc(p.nombre)}</option>`).join('')}
          </select>
        </label>
        <label class="full">
          <span>Descripción (podés usar fórmulas como =SUMA(C1:C5), =A1*B1, =SI(B1>0;100;0))</span>
          <input type="text" name="descripcion" value="${esc(hoja?.descripcion || '')}" />
        </label>
      </form>
      <div class="ve-toolbar-actions">
        <button type="button" class="btn btn-sm" id="btn-hoja-add-col">+ Agregar Columna</button>
        <button type="button" class="btn btn-sm" id="btn-hoja-csv-exp">Exportar CSV</button>
        <label class="btn btn-sm">
          Importar CSV
          <input type="file" id="inp-hoja-csv-imp" accept=".csv,text/csv" class="hidden" />
        </label>
      </div>
      <div id="hoja-sheet-host"></div>
    `,
    footerHtml: `
      <div class="sx-dc0d28">
        <div>${isEdit ? '<button type="button" id="btn-hoja-del" class="btn btn-danger">Eliminar</button>' : ''}</div>
        <div class="actions">
          <button type="button" class="btn" data-ve-cancel>Cancelar</button>
          <button type="button" id="btn-hoja-save" class="btn btn-primary">${isEdit ? 'Guardar Hoja' : 'Crear Hoja'}</button>
        </div>
      </div>
    `,
    onMount: (el, cleanup) => {
      const sheetHost = el.querySelector('#hoja-sheet-host');

      const renderSheet = () => {
        const evalMatrix = evaluateGrid(filas);
        const sheetCols = [
          {
            key: '_row',
            label: '#',
            width: '40px',
            align: 'center',
            render: (_, idx) => `<span class="muted">${idx + 1}</span>`,
          },
          ...cols.map((c, cIdx) => {
            const letter = indexToColLetters(cIdx);
            return {
              key: `col_${cIdx}`,
              label: `${letter} · ${c.nombre} (${c.tipo})`,
              type: 'custom',
              render: (row, rIdx) => {
                const rawVal = row[cIdx] ?? '';
                const isFormula = typeof rawVal === 'string' && rawVal.trim().startsWith('=');
                const evalVal = evalMatrix[rIdx]?.[cIdx] ?? '';
                if (c.tipo === 'checkbox' && !isFormula) {
                  return `<input type="checkbox" data-h-cell="${rIdx}:${cIdx}" ${rawVal ? 'checked' : ''} />`;
                }
                const inputType = c.tipo === 'date' && !isFormula ? 'date' : 'text';
                const displayText = isFormula ? formatEvaluated(evalVal, c.tipo) : '';
                return `
                  <div class="hoja-cell-wrap">
                    <input type="${inputType}" class="input-sm" data-h-cell="${rIdx}:${cIdx}" value="${esc(rawVal)}" title="${isFormula ? `Resultado: ${esc(displayText)}` : ''}" />
                    ${isFormula ? `<span class="muted hoja-cell-eval">${esc(displayText)}</span>` : ''}
                  </div>
                `;
              },
            };
          }),
        ];

        renderSpreadsheetTable(sheetHost, {
          columns: sheetCols,
          rows: filas,
          addRowLabel: '+ Agregar Fila',
          onAddRow: () => {
            filas.push(cols.map(c => (c.tipo === 'checkbox' ? false : '')));
            renderSheet();
          },
          onDeleteRow: (_, idx) => {
            filas.splice(idx, 1);
            renderSheet();
          },
        });

        sheetHost.querySelectorAll('[data-h-cell]').forEach((inp) => {
          const eventName = inp.type === 'checkbox' ? 'change' : 'change';
          inp.addEventListener(eventName, () => {
            const [r, c] = inp.dataset.hCell.split(':').map(Number);
            if (!filas[r]) filas[r] = [];
            filas[r][c] = inp.type === 'checkbox' ? inp.checked : inp.value;
            renderSheet();
          });
        });
      };

      renderSheet();

      el.querySelector('[data-ve-cancel]')?.addEventListener('click', cleanup);
      el.querySelector('input[name="nombre"]')?.focus();

      el.querySelector('#btn-hoja-add-col')?.addEventListener('click', () => {
        createModal({
          title: 'Nueva Columna',
          size: 'sm',
          bodyHtml: `
            <form id="form-new-col" class="form-grid">
              <label class="full">
                <span>Nombre *</span>
                <input type="text" name="nombre" required placeholder="Ej: Total" />
              </label>
              <label class="full">
                <span>Tipo</span>
                <select name="tipo">
                  ${TIPOS_COL.map(t => `<option value="${t.value}">${t.label}</option>`).join('')}
                </select>
              </label>
            </form>
          `,
          footerHtml: `
            <div class="actions">
              <button type="button" class="btn" data-ve-cancel>Cancelar</button>
              <button type="submit" form="form-new-col" class="btn btn-primary">Agregar</button>
            </div>
          `,
          onMount: (cel, cclean) => {
            cel.querySelector('[data-ve-cancel]')?.addEventListener('click', cclean);
            cel.querySelector('input[name="nombre"]')?.focus();
            cel.querySelector('#form-new-col')?.addEventListener('submit', (ev) => {
              ev.preventDefault();
              const fd = new FormData(ev.target);
              cols.push({ key: `c${cols.length + 1}`, nombre: fd.get('nombre'), tipo: fd.get('tipo'), opciones: [] });
              filas.forEach(r => r.push(''));
              cclean();
              renderSheet();
            });
          },
        });
      });

      el.querySelector('#btn-hoja-csv-exp')?.addEventListener('click', () => {
        const evalMatrix = evaluateGrid(filas);
        exportRowsToCSV(
          cols.map(c => c.nombre),
          evalMatrix,
          `${(el.querySelector('input[name="nombre"]')?.value || 'hoja').replace(/\s+/g, '_')}.csv`,
        );
      });

      el.querySelector('#inp-hoja-csv-imp')?.addEventListener('change', async (e) => {
        const f = e.target.files?.[0];
        e.target.value = '';
        if (!f) return;
        const text = await f.text();
        const lines = text.split(/\r?\n/).filter(l => l.trim());
        if (!lines.length) return;
        const parsed = lines.map(l => l.split(',').map(cell => cell.replace(/^"|"$/g, '').replace(/""/g, '"')));
        const headers = parsed[0];
        cols.length = 0;
        headers.forEach((h, i) => cols.push({ key: `c${i + 1}`, nombre: h || `Col ${i + 1}`, tipo: 'text', opciones: [] }));
        filas.length = 0;
        parsed.slice(1).forEach(r => filas.push(r));
        if (!filas.length) filas.push(cols.map(() => ''));
        toast(`Importadas ${filas.length} fila(s) desde CSV`);
        renderSheet();
      });

      el.querySelector('#btn-hoja-del')?.addEventListener('click', async () => {
        if (!(await showConfirmModal(`¿Eliminar la hoja "${hoja.nombre}"?`))) return;
        await api(`/api/proyecto-hojas/${hoja.id}`, { method: 'DELETE' });
        toast('Hoja eliminada');
        cleanup();
        await onSaved?.();
      });

      el.querySelector('#btn-hoja-save')?.addEventListener('click', async () => {
        const form = el.querySelector('#form-hoja-meta');
        if (!form.reportValidity()) return;
        const fd = new FormData(form);
        const payload = {
          nombre: fd.get('nombre'),
          proyecto_id: proyectoId ? Number(proyectoId) : (fd.get('proyecto_id') ? Number(fd.get('proyecto_id')) : null),
          descripcion: fd.get('descripcion') || '',
          columnas: cols,
          filas,
        };
        try {
          if (isEdit) {
            await api(`/api/proyecto-hojas/${hoja.id}`, { method: 'PUT', body: JSON.stringify(payload) });
            toast('Hoja guardada');
          } else {
            await api('/api/proyecto-hojas', { method: 'POST', body: JSON.stringify(payload) });
            toast('Hoja creada');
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
