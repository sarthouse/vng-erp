import { esc } from '../format.js';
import { ICONS } from '../icons.js';
import { mountMultiSelect, mountCombobox } from '../autocomplete.js';
import { mountColumnResizers } from './tableEngine.js';
import { exportSheetRangeToPng, exportSheetRangeToPdf } from './sheetExport.js';

const pendingSheetFocus = new Map();

/**
 * Motor de tabla tipo hoja de cálculo (Spreadsheet Grid) para edición rápida inline,
 * navegación por teclado (Tab, Enter, Flechas, Esc) y pegado TSV desde planillas de cálculo.
 */
export function renderSpreadsheetTable(container, opts = {}) {
  const {
    columns = [],
    rows = [],
    emptyText = 'Sin registros.',
    getRowId = (r, i) => r?.id ?? i,
    onCellChange = null,
    onDeleteRow = null,
    canDeleteRow = null,
    onAddRow = null,
    addRowLabel = '+ Agregar línea',
    defaultNewRow = null,
    onCreateRow = null,
    extraActions = null,
    footerHtml = '',
    tfootHtml = '',
    tfootId = '',
    compact = true,
    pasteEnabled = true,
    showDirty = true,
    className = '',
    groupBy = null,
    renderGroupRow = null,
    defaultCollapsed = false,
    resizable = true,
    tableKey = '',
  } = opts;
  if (!container) return;

  const prefKey = `ve_sheet_prefs:${tableKey || `${window.location.pathname}:${container.id || 'default'}`}`;
  const loadSheetPrefs = () => {
    try {
      const raw = localStorage.getItem(prefKey);
      return raw ? JSON.parse(raw) : {};
    } catch { return {}; }
  };
  const saveSheetPrefs = (next) => {
    try { localStorage.setItem(prefKey, JSON.stringify(next)); } catch { /* ignore */ }
  };
  const colWidths = (loadSheetPrefs().colWidths && typeof loadSheetPrefs().colWidths === 'object')
    ? { ...loadSheetPrefs().colWidths }
    : {};

  const collapsedGroups = container.__veSheetCollapsed || new Set();
  container.__veSheetCollapsed = collapsedGroups;

  let groupedEntries = null;
  let visibleRows = rows;
  if (groupBy) {
    const getGroupKey = typeof groupBy === 'function' ? groupBy : (r) => String(r?.[groupBy] ?? '');
    const map = new Map();
    for (const r of rows) {
      const k = getGroupKey(r);
      if (!map.has(k)) map.set(k, []);
      map.get(k).push(r);
    }
    groupedEntries = Array.from(map.entries());
    if (defaultCollapsed && !container.__veSheetCollapsedInit) {
      for (const [k] of groupedEntries) collapsedGroups.add(k);
      container.__veSheetCollapsedInit = true;
    }
    visibleRows = [];
    for (const [k, gRows] of groupedEntries) {
      if (!collapsedGroups.has(k)) visibleRows.push(...gRows);
    }
  }

  const hasBlankAppend = typeof defaultNewRow === 'function';
  const displayRows = hasBlankAppend
    ? [...visibleRows, { ...defaultNewRow(), __isNew: true }]
    : visibleRows;

  if (!rows.length && !hasBlankAppend && !footerHtml && !onAddRow) {
    container.innerHTML = `<div class="empty-state">${esc(emptyText)}</div>`;
    return;
  }

  let focused = null; // { r, c }
  let editing = null; // { r, c, prevVal }
  const dirtyCells = new Set();

  const isColEditable = (col, row) => {
    if (!col || col.type === 'readonly' || !col.type) return false;
    if (typeof col.editable === 'function') return Boolean(col.editable(row));
    if (col.editable === false) return false;
    return true;
  };

  const getCellRawValue = (row, col) => {
    if (!row || !col) return '';
    if (typeof col.getValue === 'function') return col.getValue(row);
    return row[col.key] ?? '';
  };

  const renderCellDisplay = (row, col, rIdx) => {
    if (typeof col.render === 'function') return col.render(row, rIdx);
    const val = getCellRawValue(row, col);
    if (col.widget === 'tags' || col.type === 'chips' || col.type === 'multiselect') {
      const opts = typeof col.options === 'function' ? col.options(row) : (col.options || []);
      const arr = Array.isArray(val) ? val : [];
      if (!arr.length) return '<span class="muted">—</span>';
      return arr.map(v => {
        const found = opts.find(o => String(o.value) === String(v));
        return `<span class="ve-pill-tag">${esc(found ? found.label : String(v))}</span>`;
      }).join('');
    }
    if (col.widget === 'stock-indicator') {
      const info = typeof col.getStockInfo === 'function'
        ? col.getStockInfo(row)
        : {
            fisico: Number(row.stock_fisico ?? row.stock ?? 0),
            reservado: Number(row.stock_reservado ?? 0),
            disponible: Number(row.stock_disponible ?? row.disponible ?? 0),
          };
      const req = Number(val || 0);
      const isOk = Number(info.disponible) >= req;
      const tip = `Físico: ${info.fisico} | Reservado: ${info.reservado} | Disponible: ${info.disponible}`;
      return `<span class="ve-stock-indicator" title="${esc(tip)}"><span class="ve-stock-dot ${isOk ? 'is-ok' : 'is-low'}"></span><span>${esc(val ?? '')}</span></span>`;
    }
    if (col.type === 'checkbox') {
      return Number(val) === 1 || val === true
        ? '<span class="badge badge-ok">Sí</span>'
        : '<span class="muted">-</span>';
    }
    if (col.type === 'select') {
      const opts = typeof col.options === 'function' ? col.options(row) : (col.options || []);
      const found = opts.find(o => String(o.value) === String(val));
      return esc(found ? found.label : (val ?? ''));
    }
    return esc(val ?? '');
  };

  const hasActionsCol = Boolean(onDeleteRow || extraActions);

  const renderDataRow = (r, rIdx) => {
    const rid = r.__isNew ? '__new__' : String(getRowId(r, rIdx));
    return `
      <tr data-sheet-row="${rIdx}" data-row-id="${esc(rid)}" ${r.__isNew ? 'class="ve-sheet-new-row"' : ''}>
        ${columns.map((c, cIdx) => {
          const editable = isColEditable(c, r);
          const cls = [
            've-sheet-cell',
            editable ? 'is-editable' : 'is-readonly',
            c.align === 'right' ? 'num' : c.align === 'center' ? 'text-center' : '',
            c.nowrap ? 'nowrap' : '',
          ].filter(Boolean).join(' ');
          return `<td class="${cls}" ${editable ? 'tabindex="0"' : ''} data-r="${rIdx}" data-c="${cIdx}">${renderCellDisplay(r, c, rIdx)}</td>`;
        }).join('')}
        ${hasActionsCol ? `
          <td class="actions nowrap">
            <div class="actions">
              ${!r.__isNew && typeof extraActions === 'function' ? extraActions(r, rIdx) : ''}
              ${!r.__isNew && onDeleteRow && (typeof canDeleteRow !== 'function' || canDeleteRow(r, rIdx)) ? `<button type="button" class="btn btn-icon btn-icon-danger" data-sheet-del="${rIdx}" title="Eliminar fila" aria-label="Eliminar fila">${ICONS.delete}</button>` : ''}
            </div>
          </td>
        ` : ''}
      </tr>
    `;
  };

  let tbodyHtml = '';
  if (groupedEntries) {
    let cursor = 0;
    for (const [gKey, gRows] of groupedEntries) {
      const isCollapsed = collapsedGroups.has(gKey);
      const caretHtml = `<span class="ve-matrix-caret">${isCollapsed ? '▸' : '▾'}</span>`;
      if (typeof renderGroupRow === 'function') {
        tbodyHtml += `<tr class="ve-sheet-group-row" data-sheet-group="${esc(gKey)}">${renderGroupRow(gKey, gRows, isCollapsed, caretHtml)}</tr>`;
      } else {
        tbodyHtml += `<tr class="ve-sheet-group-row" data-sheet-group="${esc(gKey)}"><td colspan="${columns.length + (hasActionsCol ? 1 : 0)}">${caretHtml} <strong>${esc(gKey)}</strong> <span class="badge badge-muted">${gRows.length}</span></td></tr>`;
      }
      if (!isCollapsed) {
        for (const r of gRows) {
          tbodyHtml += renderDataRow(r, cursor++);
        }
      }
    }
    if (hasBlankAppend) {
      tbodyHtml += renderDataRow(displayRows[cursor], cursor);
    }
  } else {
    tbodyHtml = displayRows.map((r, rIdx) => renderDataRow(r, rIdx)).join('');
  }

  const hasSavedWidths = Object.keys(colWidths).length > 0;

  container.innerHTML = `
    <div class="table-wrap">
      <table class="data-table ve-sheet-table ${compact ? 've-table-compact' : ''} ${esc(className)} no-bulk">
        <thead>
          <tr>
            ${columns.map((c, idx) => {
              const colId = String(c.key || idx);
              const canResize = resizable && c.resizable !== false;
              const cls = [
                c.align === 'right' ? 'num' : c.align === 'center' ? 'text-center' : '',
                canResize ? 've-resizable-th' : '',
              ].filter(Boolean).join(' ');
              const initAttr = !colWidths[colId] && c.width ? ` data-init-width="${esc(c.width)}"` : '';
              return `<th class="${cls}" data-col-id="${esc(colId)}"${initAttr}>${esc(c.label)}${canResize ? `<span class="ve-col-resizer" data-ve-resize="${esc(colId)}" title="Arrastrar para ajustar ancho"></span>` : ''}</th>`;
            }).join('')}
            ${hasActionsCol ? '<th>Acciones</th>' : ''}
          </tr>
        </thead>
        <tbody>
          ${tbodyHtml}
          ${footerHtml || ''}
        </tbody>
        ${tfootHtml ? `<tfoot${tfootId ? ` id="${esc(tfootId)}"` : ''}>${tfootHtml}</tfoot>` : ''}
      </table>
    </div>
    ${(onAddRow || hasSavedWidths) ? `
      <div class="actions mt-sm">
        ${onAddRow ? `<button type="button" class="btn btn-sm" data-sheet-add>${esc(addRowLabel)}</button>` : ''}
        ${hasSavedWidths ? `<button type="button" class="btn btn-sm" data-ve-sheet-reset>Restaurar anchos</button>` : ''}
      </div>
    ` : ''}
  `;

  const table = container.querySelector('.ve-sheet-table');
  if (!table) return;
  table.querySelectorAll('th[data-init-width]').forEach((th) => {
    th.style.width = th.dataset.initWidth;
  });

  if (resizable) {
    mountColumnResizers(container, {
      colWidths,
      onSave: () => {
        saveSheetPrefs({ ...loadSheetPrefs(), colWidths });
      },
    });
    container.querySelector('[data-ve-sheet-reset]')?.addEventListener('click', () => {
      Object.keys(colWidths).forEach(k => delete colWidths[k]);
      saveSheetPrefs({ ...loadSheetPrefs(), colWidths: {} });
      renderSpreadsheetTable(container, opts);
    });
  }

  if (groupedEntries) {
    table.querySelectorAll('[data-sheet-group]').forEach(tr => {
      tr.addEventListener('click', (e) => {
        if (e.target.closest('a, button, input, select')) return;
        const gKey = tr.dataset.sheetGroup;
        if (collapsedGroups.has(gKey)) collapsedGroups.delete(gKey);
        else collapsedGroups.add(gKey);
        renderSpreadsheetTable(container, opts);
      });
    });
  }

  const getCellEl = (r, c) => table.querySelector(`td[data-r="${r}"][data-c="${c}"]`);

  const setFocus = (r, c) => {
    table.querySelectorAll('.ve-sheet-cell.is-focused').forEach(el => el.classList.remove('is-focused'));
    const el = getCellEl(r, c);
    if (el) {
      focused = { r, c };
      el.classList.add('is-focused');
      el.focus({ preventScroll: false });
    }
  };

  const focusKey = container.id || container;

  const findMoveTarget = (r, c, dr, dc) => {
    let nr = r + dr;
    let nc = c + dc;
    const totalR = displayRows.length;
    const totalC = columns.length;
    if (dc !== 0) {
      let steps = 0;
      while (steps < totalR * totalC) {
        if (nc >= totalC) { nc = 0; nr++; }
        if (nc < 0) { nc = totalC - 1; nr--; }
        if (nr < 0 || nr >= totalR) return null;
        if (isColEditable(columns[nc], displayRows[nr])) return { r: nr, c: nc };
        nc += dc > 0 ? 1 : -1;
        steps++;
      }
      return null;
    }
    while (nr >= 0 && nr < totalR) {
      if (isColEditable(columns[nc], displayRows[nr])) return { r: nr, c: nc };
      nr += dr > 0 ? 1 : -1;
    }
    return null;
  };

  const moveFocus = (r, c, dr, dc) => {
    const target = findMoveTarget(r, c, dr, dc);
    if (target) setFocus(target.r, target.c);
  };

  const scheduleNextFocus = (r, c, dr, dc) => {
    const target = findMoveTarget(r, c, dr, dc);
    if (target) {
      pendingSheetFocus.set(focusKey, { r: target.r, c: target.c, ts: Date.now() });
    } else if (dr > 0) {
      pendingSheetFocus.set(focusKey, { r: r + dr, c, ts: Date.now() });
    }
  };

  const refreshSiblingCells = (r, skipC) => {
    if (!table.isConnected) return;
    columns.forEach((colDef, ci) => {
      if (ci === skipC) return;
      if (editing && editing.r === r && editing.c === ci) return;
      const cEl = getCellEl(r, ci);
      if (cEl) cEl.innerHTML = renderCellDisplay(displayRows[r], colDef, r);
    });
  };

  const commitValue = async (r, c, newVal, el, { prevValOverride, force = false } = {}) => {
    const row = displayRows[r];
    const col = columns[c];
    const prevVal = prevValOverride !== undefined ? prevValOverride : getCellRawValue(row, col);
    const parsed = typeof col.parse === 'function' ? col.parse(newVal) : newVal;

    editing = null;
    el.classList.remove('is-editing');

    if (!force && String(parsed ?? '') === String(prevVal ?? '')) {
      el.innerHTML = renderCellDisplay(row, col, r);
      return;
    }

    row[col.key] = parsed;
    dirtyCells.add(`${r}:${c}`);
    el.classList.add('is-saving');
    el.innerHTML = renderCellDisplay(row, col, r);

    if (row.__isNew && typeof onCreateRow === 'function') {
      try {
        const res = await onCreateRow({ row, key: col.key, value: parsed, prevValue: prevVal });
        el.classList.remove('is-saving', 'is-error');
        if (res !== false) {
          // Si onCreateRow devolvió true/objeto, promovemos la fila en memoria y re-renderizamos para generar una nueva fila vacía debajo
          if (!rows.includes(row)) {
            delete row.__isNew;
            rows.push(row);
          }
          renderSpreadsheetTable(container, opts);
        } else {
          refreshSiblingCells(r, c);
        }
      } catch (err) {
        row[col.key] = prevVal;
        el.classList.remove('is-saving');
        el.classList.add('is-error');
        el.innerHTML = renderCellDisplay(row, col, r);
      }
      return;
    }

    if (typeof onCellChange === 'function') {
      try {
        await onCellChange({ row, rowIndex: r, key: col.key, value: parsed, prevValue: prevVal, cellEl: el });
        el.classList.remove('is-saving', 'is-error');
        if (showDirty) el.classList.add('is-dirty');
        refreshSiblingCells(r, c);
      } catch (err) {
        row[col.key] = prevVal;
        el.classList.remove('is-saving');
        el.classList.add('is-error');
        el.innerHTML = renderCellDisplay(row, col, r);
      }
    } else {
      el.classList.remove('is-saving');
      if (showDirty) el.classList.add('is-dirty');
      refreshSiblingCells(r, c);
    }
  };

  const startEdit = (r, c, initialChar = null) => {
    const row = displayRows[r];
    const col = columns[c];
    const el = getCellEl(r, c);
    if (!el || !isColEditable(col, row)) return;
    if (editing && (editing.r !== r || editing.c !== c)) {
      const prevEl = getCellEl(editing.r, editing.c);
      const inp = prevEl?.querySelector('input, select');
      if (inp && !inp.classList.contains('combo-input') && !prevEl.querySelector('.ve-sheet-chips-host')) {
        commitValue(editing.r, editing.c, inp.value, prevEl);
      }
    }

    const curVal = getCellRawValue(row, col);
    if (col.type === 'checkbox') {
      const nextBool = !(Number(curVal) === 1 || curVal === true);
      scheduleNextFocus(r, c, 0, 0);
      commitValue(r, c, nextBool ? 1 : 0, el);
      return;
    }

    if (col.widget === 'tags' || col.type === 'chips' || col.type === 'multiselect') {
      editing = { r, c, prevVal: curVal };
      el.classList.add('is-editing');
      const opts = typeof col.options === 'function' ? col.options(row) : (col.options || []);
      let currentVals = Array.isArray(curVal) ? [...curVal] : [];
      el.innerHTML = '<div class="ve-sheet-chips-host"></div>';
      const host = el.querySelector('.ve-sheet-chips-host');
      const multi = mountMultiSelect(host, {
        values: currentVals,
        placeholder: col.placeholder || 'Seleccionar...',
        items: opts,
        onChange: (vals) => { currentVals = vals; },
      });
      let chipsClosed = false;
      const finishChips = async (save, moveDir = null) => {
        if (chipsClosed) return;
        chipsClosed = true;
        document.removeEventListener('mousedown', closeAndCommit, true);
        if (moveDir) scheduleNextFocus(r, c, moveDir.dr, moveDir.dc);
        if (save) {
          await commitValue(r, c, multi ? multi.getValues() : currentVals, el);
        } else {
          editing = null;
          el.classList.remove('is-editing');
          el.innerHTML = renderCellDisplay(row, col, r);
        }
        if (table.isConnected) {
          if (moveDir) moveFocus(r, c, moveDir.dr, moveDir.dc);
          else setFocus(r, c);
        }
      };
      const closeAndCommit = (e) => {
        if (el.contains(e.target) || e.target.closest?.('.combo-menu')) return;
        finishChips(true, null);
      };
      setTimeout(() => document.addEventListener('mousedown', closeAndCommit, true), 0);
      const chipsInp = host.querySelector('input');
      if (chipsInp) {
        chipsInp.addEventListener('keydown', (e) => {
          if (e.key === 'Tab') {
            e.preventDefault();
            e.stopPropagation();
            finishChips(true, { dr: 0, dc: e.shiftKey ? -1 : 1 });
          } else if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            finishChips(false, null);
          } else if (e.key === 'Enter' && !document.querySelector('body > .combo-menu:not(.hidden)')) {
            e.preventDefault();
            e.stopPropagation();
            finishChips(true, { dr: 1, dc: 0 });
          }
        }, true);
        chipsInp.focus();
      }
      return;
    }

    if (col.type === 'select' || col.type === 'combobox') {
      editing = { r, c, prevVal: curVal };
      el.classList.add('is-editing');
      const opts = typeof col.options === 'function' ? col.options(row) : (col.options || []);
      el.innerHTML = '<div class="ve-sheet-combo-host"></div>';
      const host = el.querySelector('.ve-sheet-combo-host');
      let committed = false;
      const cleanupAndCommit = async (val, rawItem = null, moveDir = null) => {
        if (committed) return;
        committed = true;
        document.removeEventListener('mousedown', onOutside, true);
        if (moveDir) scheduleNextFocus(r, c, moveDir.dr, moveDir.dc);
        const prevValBeforePick = getCellRawValue(row, col);
        if (rawItem && typeof col.onPickItem === 'function') await col.onPickItem(row, rawItem);
        await commitValue(r, c, val, el, { prevValOverride: prevValBeforePick, force: Boolean(rawItem) });
        if (table.isConnected && moveDir) moveFocus(r, c, moveDir.dr, moveDir.dc);
      };
      const cancelComboEdit = () => {
        if (committed) return;
        committed = true;
        document.removeEventListener('mousedown', onOutside, true);
        editing = null;
        el.classList.remove('is-editing');
        el.innerHTML = renderCellDisplay(row, col, r);
      };
      const onOutside = (e) => {
        if (el.contains(e.target) || e.target.closest?.('.combo-menu')) return;
        cancelComboEdit();
      };
      mountCombobox(host, {
        value: curVal !== undefined && curVal !== null ? String(curVal) : '',
        items: opts.map(o => ({ value: String(o.value), label: o.label, raw: o.raw })),
        placeholder: col.placeholder || 'Elegir...',
        detailRoute: col.detailRoute,
        getDetailUrl: col.getDetailUrl,
        onSelect: (it) => {
          if (it) cleanupAndCommit(it.value, it.raw || it, { dr: 0, dc: 1 });
        },
      });
      setTimeout(() => document.addEventListener('mousedown', onOutside, true), 0);
      const inp = host.querySelector('input');
      if (inp) {
        inp.addEventListener('keydown', (e) => {
          if (e.key === 'Tab') {
            e.preventDefault();
            e.stopPropagation();
            const dc = e.shiftKey ? -1 : 1;
            cancelComboEdit();
            moveFocus(r, c, 0, dc);
          } else if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            cancelComboEdit();
            setFocus(r, c);
          } else if (e.key === 'Enter' && !document.querySelector('body > .combo-menu:not(.hidden)')) {
            e.preventDefault();
            e.stopPropagation();
            cancelComboEdit();
            moveFocus(r, c, 1, 0);
          }
        }, true);
        inp.focus();
        inp.click();
      }
      return;
    }

    editing = { r, c, prevVal: curVal };
    el.classList.add('is-editing');

    const editor = document.createElement('input');
    editor.className = 've-sheet-input';
    editor.type = col.type === 'number' ? 'number' : (col.type === 'date' ? 'date' : 'text');
    if (col.type === 'number') {
      if (col.step !== undefined) editor.step = String(col.step);
      if (col.min !== undefined) editor.min = String(col.min);
      if (col.max !== undefined) editor.max = String(col.max);
      editor.classList.add('num');
    }
    editor.value = initialChar !== null ? initialChar : String(curVal ?? '');

    el.innerHTML = '';
    el.appendChild(editor);
    editor.focus();
    if (initialChar === null) editor.select();

    let finished = false;
    const finish = (save, moveDir = null) => {
      if (finished) return;
      finished = true;
      if (save) {
        commitValue(r, c, editor.value, el);
      } else {
        editing = null;
        el.classList.remove('is-editing');
        el.innerHTML = renderCellDisplay(row, col, r);
      }
      if (moveDir) moveFocus(r, c, moveDir.dr, moveDir.dc);
      else setFocus(r, c);
    };

    editor.addEventListener('click', (e) => e.stopPropagation());
    editor.addEventListener('mousedown', (e) => e.stopPropagation());
    editor.addEventListener('blur', () => {
      if (!finished) finish(true);
    });
    editor.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        e.stopPropagation();
        scheduleNextFocus(r, c, 1, 0);
        finish(true, { dr: 1, dc: 0 });
      } else if (e.key === 'Tab') {
        e.preventDefault();
        e.stopPropagation();
        const dc = e.shiftKey ? -1 : 1;
        scheduleNextFocus(r, c, 0, dc);
        finish(true, { dr: 0, dc });
      } else if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        finish(false);
      } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        if (editor.type !== 'date') {
          e.preventDefault();
          e.stopPropagation();
          const dr = e.key === 'ArrowDown' ? 1 : -1;
          scheduleNextFocus(r, c, dr, 0);
          finish(true, { dr, dc: 0 });
        }
      } else if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && editor.type === 'text') {
        const atStart = editor.selectionStart === 0 && editor.selectionEnd === 0;
        const atEnd = editor.selectionStart === editor.value.length && editor.selectionEnd === editor.value.length;
        if (e.key === 'ArrowLeft' && atStart) {
          e.preventDefault();
          e.stopPropagation();
          scheduleNextFocus(r, c, 0, -1);
          finish(true, { dr: 0, dc: -1 });
        } else if (e.key === 'ArrowRight' && atEnd) {
          e.preventDefault();
          e.stopPropagation();
          scheduleNextFocus(r, c, 0, 1);
          finish(true, { dr: 0, dc: 1 });
        }
      }
    });
  };

  table.querySelectorAll('td.ve-sheet-cell.is-editable').forEach(el => {
    const r = Number(el.dataset.r);
    const c = Number(el.dataset.c);

    el.addEventListener('click', () => {
      if (editing && editing.r === r && editing.c === c) return;
      setFocus(r, c);
      startEdit(r, c);
    });

    el.addEventListener('keydown', (e) => {
      if (editing && editing.r === r && editing.c === c) return;
      if (e.key === 'Enter' || e.key === 'F2' || e.key === ' ') {
        e.preventDefault();
        e.stopPropagation();
        startEdit(r, c);
      } else if (e.key === 'ArrowRight' || (e.key === 'Tab' && !e.shiftKey)) {
        e.preventDefault();
        e.stopPropagation();
        moveFocus(r, c, 0, 1);
      } else if (e.key === 'ArrowLeft' || (e.key === 'Tab' && e.shiftKey)) {
        e.preventDefault();
        e.stopPropagation();
        moveFocus(r, c, 0, -1);
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        e.stopPropagation();
        moveFocus(r, c, 1, 0);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        e.stopPropagation();
        moveFocus(r, c, -1, 0);
      } else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
        if (columns[c].type === 'text' || columns[c].type === 'number') {
          e.preventDefault();
          startEdit(r, c, e.key);
        }
      }
    });
  });

  if (pasteEnabled) {
    table.addEventListener('paste', async (e) => {
      if (!focused || editing) return;
      const text = e.clipboardData?.getData('text/plain');
      if (!text || (!text.includes('\t') && !text.includes('\n'))) return;
      e.preventDefault();
      const matrix = text.replace(/\r\n/g, '\n').replace(/\n$/, '').split('\n').map(line => line.split('\t'));
      for (let dr = 0; dr < matrix.length; dr++) {
        const rr = focused.r + dr;
        if (rr >= displayRows.length) break;
        for (let dc = 0; dc < matrix[dr].length; dc++) {
          const cc = focused.c + dc;
          if (cc >= columns.length) break;
          if (!isColEditable(columns[cc], displayRows[rr])) continue;
          const cellEl = getCellEl(rr, cc);
          if (cellEl) await commitValue(rr, cc, matrix[dr][dc].trim(), cellEl);
        }
      }
    });
  }

  if (onDeleteRow) {
    table.querySelectorAll('[data-sheet-del]').forEach(btn => {
      btn.addEventListener('click', () => {
        const rIdx = Number(btn.dataset.sheetDel);
        onDeleteRow(displayRows[rIdx], rIdx);
      });
    });
  }

  if (onAddRow) {
    container.querySelector('[data-sheet-add]')?.addEventListener('click', () => {
      onAddRow();
    });
  }

  const pending = pendingSheetFocus.get(focusKey);
  if (pending && Date.now() - pending.ts < 2000 && displayRows.length > 0) {
    pendingSheetFocus.delete(focusKey);
    const tr = Math.max(0, Math.min(pending.r, displayRows.length - 1));
    const tc = Math.max(0, Math.min(pending.c, columns.length - 1));
    if (isColEditable(columns[tc], displayRows[tr])) setFocus(tr, tc);
    else moveFocus(tr, tc, 0, 1);
  }
}

function defaultColLetters(index) {
  let n = index + 1;
  let out = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

const GS_BG_COLORS = [
  { id: '', label: 'Sin fondo' },
  { id: 'yellow', label: 'Amarillo' },
  { id: 'green', label: 'Verde' },
  { id: 'blue', label: 'Azul' },
  { id: 'red', label: 'Rojo' },
  { id: 'purple', label: 'Violeta' },
  { id: 'gray', label: 'Gris' },
];

const GS_FG_COLORS = [
  { id: '', label: 'Texto' },
  { id: 'blue', label: 'Azul' },
  { id: 'green', label: 'Verde' },
  { id: 'red', label: 'Rojo' },
  { id: 'amber', label: 'Ámbar' },
];

function applyCustomSheetFormat(val, pattern) {
  const pat = String(pattern || '').trim();
  if (!pat) return String(val);
  const num = Number(val);
  if (pat.includes('{v}')) {
    const formattedNum = Number.isFinite(num) && String(val).trim() !== ''
      ? new Intl.NumberFormat('es-AR', { maximumFractionDigits: 2 }).format(num)
      : String(val);
    return pat.replace(/\{v\}/g, formattedNum);
  }
  if (!Number.isFinite(num) || String(val).trim() === '') return String(val);
  if (/^0+$/.test(pat)) {
    return String(Math.trunc(num)).padStart(pat.length, '0');
  }
  const decMatch = pat.match(/\.([0#]+)/);
  const decimals = decMatch ? decMatch[1].length : 0;
  const formatted = new Intl.NumberFormat('es-AR', {
    minimumFractionDigits: pat.includes('.0') ? decimals : 0,
    maximumFractionDigits: decimals,
  }).format(num);
  return pat.replace(/[#0.,]+/, formatted);
}

function formatSheetCellValue(val, fmt, customFmt = '') {
  if (val === null || val === undefined || val === '') return '';
  if (typeof val === 'boolean') return val ? 'VERDADERO' : 'FALSO';
  const s = String(val);
  if (s.startsWith('#')) return s;
  const num = Number(s);
  if (fmt === 'date') {
    const iso = s.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (iso) return `${iso[3]}/${iso[2]}/${iso[1]}`;
    const d = new Date(s);
    if (!Number.isNaN(d.getTime())) {
      const dd = String(d.getDate()).padStart(2, '0');
      const mm = String(d.getMonth() + 1).padStart(2, '0');
      return `${dd}/${mm}/${d.getFullYear()}`;
    }
    return s;
  }
  if (fmt === 'accounting' && Number.isFinite(num) && s.trim() !== '') {
    if (num === 0) return '$ -';
    const absStr = new Intl.NumberFormat('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Math.abs(num));
    return num < 0 ? `($ ${absStr})` : `$ ${absStr}`;
  }
  if (fmt === 'currency' && Number.isFinite(num) && s.trim() !== '') {
    return new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', maximumFractionDigits: 2 }).format(num);
  }
  if (fmt === 'percent' && Number.isFinite(num) && s.trim() !== '') {
    return `${new Intl.NumberFormat('es-AR', { minimumFractionDigits: 1, maximumFractionDigits: 2 }).format(num * 100)}%`;
  }
  if (fmt === 'units' && Number.isFinite(num) && s.trim() !== '') {
    return `${new Intl.NumberFormat('es-AR', { maximumFractionDigits: 2 }).format(num)} u.`;
  }
  if (fmt === 'number' && Number.isFinite(num) && s.trim() !== '') {
    return new Intl.NumberFormat('es-AR', { maximumFractionDigits: 4 }).format(num);
  }
  if (fmt === 'custom' && customFmt) {
    return applyCustomSheetFormat(val, customFmt);
  }
  return s;
}

/**
 * Motor de hoja de cálculo interactiva:
 * - Columnas A, B, C, D... y Filas numeradas 1, 2, 3...
 * - Barra de fórmulas (fx), colores de fondo/texto, negrita, cursiva, alineación, formatos numéricos
 * - Edición inline con teclado (Tab, Enter, Flechas, Esc, Supr) y pegado TSV desde planillas de cálculo
 */
function autoCompleteFormula(raw) {
  const s = String(raw ?? '');
  if (!s.trim().startsWith('=')) return s;
  let out = s.trimEnd().replace(/[,;]+$/, '');
  let inQuote = null;
  let balance = 0;
  for (let i = 0; i < out.length; i++) {
    const ch = out[i];
    if (inQuote) {
      if (ch === inQuote) inQuote = null;
    } else if (ch === '"' || ch === "'") {
      inQuote = ch;
    } else if (ch === '(') {
      balance++;
    } else if (ch === ')' && balance > 0) {
      balance--;
    }
  }
  if (balance > 0) out += ')'.repeat(balance);
  return out;
}

export function mountGoogleSheet(container, opts = {}) {
  if (!container) return null;
  const {
    columns: initCols = [],
    rows: initRows = [],
    styles: initStyles = {},
    evaluateGrid = null,
    indexToColLetters = defaultColLetters,
    supportedFunctions = [],
    onChange = null,
  } = opts;

  let colCount = Math.max(6, initCols.length || 0, ...initRows.map(r => (Array.isArray(r) ? r.length : 0)));
  let rowCount = Math.max(10, initRows.length || 0);
  const grid = Array.from({ length: rowCount }, (_, r) =>
    Array.from({ length: colCount }, (_, c) => (Array.isArray(initRows[r]) ? (initRows[r][c] ?? '') : '')),
  );
  const styles = { ...(initStyles && typeof initStyles === 'object' ? initStyles : {}) };

  let active = { r: 0, c: 0 };
  let selStart = { r: 0, c: 0 };
  let selEnd = { r: 0, c: 0 };
  let tabRowOriginCol = null;
  let editing = null; // { r, c }
  let activeFormulaInp = null;
  let isDraggingSel = false;
  let isPickingFormula = false;
  let pickAnchor = null;
  let pickSpan = null; // { start, end } inside formula input

  const coordOf = (r, c) => `${indexToColLetters(c)}${r + 1}`;
  const getSelRect = () => ({
    r1: Math.max(0, Math.min(selStart.r, selEnd.r, rowCount - 1)),
    c1: Math.max(0, Math.min(selStart.c, selEnd.c, colCount - 1)),
    r2: Math.max(0, Math.min(Math.max(selStart.r, selEnd.r), rowCount - 1)),
    c2: Math.max(0, Math.min(Math.max(selStart.c, selEnd.c), colCount - 1)),
  });
  const isInRange = (r, c, rect) => r >= rect.r1 && r <= rect.r2 && c >= rect.c1 && c <= rect.c2;

  const buildColsPayload = () => Array.from({ length: colCount }, (_, c) => ({
    key: indexToColLetters(c),
    nombre: indexToColLetters(c),
    tipo: 'text',
  }));
  const notify = () => {
    if (onChange) {
      onChange({
        columns: buildColsPayload(),
        rows: grid.map(r => [...r]),
        styles: { ...styles },
      });
    }
  };

  const evalAll = () => {
    if (typeof evaluateGrid === 'function') return evaluateGrid(grid);
    return grid.map(r => [...r]);
  };

  const computeStatsText = (evaluated, rect) => {
    if (rect.r1 === rect.r2 && rect.c1 === rect.c2) return '';
    let sum = 0;
    let count = 0;
    for (let r = rect.r1; r <= rect.r2; r++) {
      for (let c = rect.c1; c <= rect.c2; c++) {
        const v = evaluated[r]?.[c];
        const n = Number(v);
        if (v !== '' && v !== null && v !== undefined && Number.isFinite(n)) {
          sum += n;
          count++;
        }
      }
    }
    if (!count) return '';
    const avg = sum / count;
    const fmt = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 2 });
    return `Suma: ${fmt.format(sum)} · Prom: ${fmt.format(avg)} · N: ${count}`;
  };

  const render = () => {
    const evaluated = evalAll();
    const rect = getSelRect();
    const activeCoord = coordOf(active.r, active.c);
    const selLabel = (rect.r1 === rect.r2 && rect.c1 === rect.c2)
      ? activeCoord
      : `${coordOf(rect.r1, rect.c1)}:${coordOf(rect.r2, rect.c2)}`;
    const activeRaw = String(grid[active.r]?.[active.c] ?? '');
    const activeStyle = styles[activeCoord] || {};
    const statsText = computeStatsText(evaluated, rect);
    const fnHint = supportedFunctions.length ? supportedFunctions.slice(0, 12).map(f => `=${f}()`).join(' · ') : '=SUMA(A1:A5) · =PROMEDIO(...) · =SI(...)';

    container.innerHTML = `
      <div class="gs-sheet-wrap">
        <div class="gs-toolbar">
          <div class="gs-toolbar-group">
            <button type="button" class="btn btn-sm ${activeStyle.bold ? 'btn-primary' : 'secondary'}" data-gs-fmt="bold" title="Negrita"><strong>B</strong></button>
            <button type="button" class="btn btn-sm ${activeStyle.italic ? 'btn-primary' : 'secondary'}" data-gs-fmt="italic" title="Cursiva"><em>I</em></button>
          </div>
          <div class="gs-toolbar-group">
            <button type="button" class="btn btn-sm ${(!activeStyle.align || activeStyle.align === 'left') ? 'btn-primary' : 'secondary'}" data-gs-align="left" title="Alinear izquierda">Izq</button>
            <button type="button" class="btn btn-sm ${activeStyle.align === 'center' ? 'btn-primary' : 'secondary'}" data-gs-align="center" title="Centrar">Cen</button>
            <button type="button" class="btn btn-sm ${activeStyle.align === 'right' ? 'btn-primary' : 'secondary'}" data-gs-align="right" title="Alinear derecha">Der</button>
          </div>
          <div class="gs-toolbar-group">
            <span class="muted text-sm">Fondo:</span>
            ${GS_BG_COLORS.map(bg => `
              <button type="button" class="gs-swatch ${bg.id ? `gs-bg-${bg.id}` : 'gs-bg-none'} ${(activeStyle.bg || '') === bg.id ? 'active' : ''}" data-gs-bg="${bg.id}" title="${esc(bg.label)}" aria-label="${esc(bg.label)}"></button>
            `).join('')}
          </div>
          <div class="gs-toolbar-group">
            <select class="gs-select" data-gs-fg title="Color de texto">
              ${GS_FG_COLORS.map(fg => `<option value="${fg.id}" ${(activeStyle.fg || '') === fg.id ? 'selected' : ''}>${esc(fg.label)}</option>`).join('')}
            </select>
            <select class="gs-select" data-gs-numfmt title="Formato de celda">
              <option value="" ${!activeStyle.fmt ? 'selected' : ''}>Auto</option>
              <option value="number" ${activeStyle.fmt === 'number' ? 'selected' : ''}>Número</option>
              <option value="currency" ${activeStyle.fmt === 'currency' ? 'selected' : ''}>Moneda $</option>
              <option value="accounting" ${activeStyle.fmt === 'accounting' ? 'selected' : ''}>Contabilidad</option>
              <option value="percent" ${activeStyle.fmt === 'percent' ? 'selected' : ''}>Porcentaje %</option>
              <option value="units" ${activeStyle.fmt === 'units' ? 'selected' : ''}>Unidades (u.)</option>
              <option value="date" ${activeStyle.fmt === 'date' ? 'selected' : ''}>Fecha</option>
              <option value="custom" ${activeStyle.fmt === 'custom' ? 'selected' : ''}>Personalizado</option>
            </select>
            ${activeStyle.fmt === 'custom' ? `
              <input type="text" class="gs-select" data-gs-customfmt value="${esc(activeStyle.customFmt || '')}" placeholder="Ej: {v} kg · #,##0.00 · 0000" title="Patrón personalizado ({v} representa el valor)" />
            ` : ''}
          </div>
          <div class="gs-toolbar-group gs-toolbar-right">
            <button type="button" class="btn btn-sm secondary" data-gs-act="add-row">+ Fila</button>
            <button type="button" class="btn btn-sm secondary" data-gs-act="add-col">+ Columna</button>
            <button type="button" class="btn btn-sm secondary" data-gs-act="del-row" title="Eliminar fila(s) seleccionada(s)">- Fila</button>
            <button type="button" class="btn btn-sm secondary" data-gs-act="del-col" title="Eliminar columna(s) seleccionada(s)">- Col</button>
            <button type="button" class="btn btn-sm secondary" data-gs-act="clear-fmt" title="Limpiar formato de selección">Limpiar fmt</button>
            <button type="button" class="btn btn-sm secondary" data-gs-act="export-png" title="Exportar selección como imagen PNG">PNG</button>
            <button type="button" class="btn btn-sm secondary" data-gs-act="export-pdf" title="Exportar selección a PDF">PDF</button>
          </div>
        </div>

        <div class="gs-formula-bar">
          <span class="gs-coord-badge" id="gs-coord-badge">${esc(selLabel)}</span>
          <span class="gs-fx-label">fx</span>
          <input type="text" class="gs-fx-input" id="gs-fx-input" value="${esc(activeRaw)}" placeholder="Valor o fórmula (${esc(fnHint)})" />
          ${statsText ? `<span class="gs-stats" id="gs-stats">${esc(statsText)}</span>` : '<span class="gs-stats hidden" id="gs-stats"></span>'}
        </div>
        <div class="gs-fn-suggest hidden" id="gs-fn-suggest"></div>

        <div class="gs-grid-scroll">
          <table class="gs-grid" role="grid">
            <thead>
              <tr>
                <th class="gs-th-corner" title="Seleccionar todo">#</th>
                ${Array.from({ length: colCount }, (_, c) => `
                  <th class="gs-th-col ${c >= rect.c1 && c <= rect.c2 ? 'active' : ''}" data-gs-col="${c}">${esc(indexToColLetters(c))}</th>
                `).join('')}
              </tr>
            </thead>
            <tbody>
              ${grid.map((row, r) => `
                <tr>
                  <th class="gs-th-row ${r >= rect.r1 && r <= rect.r2 ? 'active' : ''}" data-gs-row="${r}">${r + 1}</th>
                  ${row.map((_, c) => {
                    const coord = coordOf(r, c);
                    const st = styles[coord] || {};
                    const isAct = active.r === r && active.c === c;
                    const inRng = isInRange(r, c, rect) && !isAct;
                    const isEd = editing && editing.r === r && editing.c === c;
                    const evalVal = evaluated[r]?.[c] ?? '';
                    const formatted = formatSheetCellValue(evalVal, st.fmt, st.customFmt);
                    const isErr = typeof evalVal === 'string' && evalVal.startsWith('#');
                    const cls = [
                      'gs-cell',
                      isAct ? 'active' : '',
                      inRng ? 'in-range' : '',
                      isEd ? 'editing' : '',
                      st.bg ? `gs-bg-${st.bg}` : '',
                      st.fg ? `gs-fg-${st.fg}` : '',
                      st.bold ? 'gs-bold' : '',
                      st.italic ? 'gs-italic' : '',
                      st.align ? `gs-align-${st.align}` : (typeof evalVal === 'number' || (String(evalVal).trim() !== '' && Number.isFinite(Number(evalVal))) ? 'gs-align-right' : ''),
                      isErr ? 'gs-err' : '',
                    ].filter(Boolean).join(' ');
                    return `<td class="${cls}" data-r="${r}" data-c="${c}" tabindex="${isAct ? '0' : '-1'}">${
                      isEd
                        ? `<input type="text" class="gs-cell-input" value="${esc(grid[r][c] ?? '')}" />`
                        : `<span class="gs-cell-val">${esc(formatted)}</span>`
                    }</td>`;
                  }).join('')}
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;

    bindEvents(evaluated);
  };

  const setCellStyle = (patch) => {
    const rect = getSelRect();
    for (let r = rect.r1; r <= rect.r2; r++) {
      for (let c = rect.c1; c <= rect.c2; c++) {
        const coord = coordOf(r, c);
        const next = { ...(styles[coord] || {}), ...patch };
        Object.keys(next).forEach((k) => { if (!next[k]) delete next[k]; });
        if (Object.keys(next).length) styles[coord] = next;
        else delete styles[coord];
      }
    }
    notify();
    render();
  };

  const commitEdit = (r, c, val, moveR = 0, moveC = 0) => {
    if (grid[r]) grid[r][c] = autoCompleteFormula(val);
    editing = null;
    activeFormulaInp = null;
    let targetCol = c + moveC;
    if (moveR > 0 && moveC === 0 && tabRowOriginCol !== null) {
      targetCol = tabRowOriginCol;
      tabRowOriginCol = null;
    } else if (moveR !== 0 && moveC === 0) {
      tabRowOriginCol = null;
    }
    const nr = Math.max(0, Math.min(rowCount - 1, r + moveR));
    const nc = Math.max(0, Math.min(colCount - 1, targetCol));
    active = { r: nr, c: nc };
    selStart = { r: nr, c: nc };
    selEnd = { r: nr, c: nc };
    notify();
    render();
    container.querySelector(`td.gs-cell[data-r="${active.r}"][data-c="${active.c}"]`)?.focus();
  };

  const startEdit = (r, c, seedChar = null) => {
    if (tabRowOriginCol === null) tabRowOriginCol = c;
    active = { r, c };
    selStart = { r, c };
    selEnd = { r, c };
    editing = { r, c };
    render();
    const inp = container.querySelector('td.gs-cell.editing .gs-cell-input');
    if (!inp) return;
    activeFormulaInp = inp;
    inp.focus();
    if (seedChar !== null) {
      inp.value = seedChar;
      inp.setSelectionRange(inp.value.length, inp.value.length);
    } else {
      inp.select();
    }
  };

  const updateSuggestBox = (inp) => {
    const box = container.querySelector('#gs-fn-suggest');
    if (!box || !inp) return;
    const val = inp.value;
    if (!val.trim().startsWith('=')) {
      box.classList.add('hidden');
      box.innerHTML = '';
      return;
    }
    const pos = inp.selectionStart ?? val.length;
    const before = val.slice(0, pos);
    const m = before.match(/([A-Za-z_.]+)$/);
    const prefix = m ? m[1].toUpperCase() : '';
    const matches = prefix
      ? supportedFunctions.filter(f => f.startsWith(prefix)).slice(0, 8)
      : supportedFunctions.slice(0, 6);
    if (!matches.length) {
      box.classList.add('hidden');
      box.innerHTML = '';
      return;
    }
    box.classList.remove('hidden');
    box.innerHTML = matches.map(fn => `<button type="button" class="gs-fn-chip" data-gs-fn="${esc(fn)}">=${esc(fn)}(...)</button>`).join('');
    box.querySelectorAll('[data-gs-fn]').forEach(btn => {
      btn.addEventListener('mousedown', (e) => {
        e.preventDefault();
        const fn = btn.dataset.gsFn;
        const curPos = inp.selectionStart ?? inp.value.length;
        const head = inp.value.slice(0, curPos);
        const tail = inp.value.slice(curPos);
        const replacedHead = head.replace(/([A-Za-z_.]+)$/, `${fn}(`);
        const nextHead = replacedHead === head ? `${head}${fn}(` : replacedHead;
        inp.value = `${nextHead}${tail}`;
        inp.focus();
        inp.setSelectionRange(nextHead.length, nextHead.length);
        updateSuggestBox(inp);
      });
    });
  };

  const refreshSelectionHighlight = (evaluated) => {
    const rect = getSelRect();
    const badge = container.querySelector('#gs-coord-badge');
    if (badge) {
      badge.textContent = (rect.r1 === rect.r2 && rect.c1 === rect.c2)
        ? coordOf(rect.r1, rect.c1)
        : `${coordOf(rect.r1, rect.c1)}:${coordOf(rect.r2, rect.c2)}`;
    }
    const statsEl = container.querySelector('#gs-stats');
    if (statsEl) {
      const txt = computeStatsText(evaluated, rect);
      statsEl.textContent = txt;
      statsEl.classList.toggle('hidden', !txt);
    }
    container.querySelectorAll('td.gs-cell').forEach(td => {
      const rr = Number(td.dataset.r);
      const cc = Number(td.dataset.c);
      const isAct = active.r === rr && active.c === cc;
      td.classList.toggle('in-range', isInRange(rr, cc, rect) && !isAct);
    });
  };

  const bindEvents = (evaluated) => {
    container.querySelectorAll('[data-gs-fmt]').forEach(btn => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.gsFmt;
        const cur = Boolean(styles[coordOf(active.r, active.c)]?.[key]);
        setCellStyle({ [key]: !cur });
      });
    });

    container.querySelectorAll('[data-gs-align]').forEach(btn => {
      btn.addEventListener('click', () => setCellStyle({ align: btn.dataset.gsAlign }));
    });

    container.querySelectorAll('[data-gs-bg]').forEach(btn => {
      btn.addEventListener('click', () => setCellStyle({ bg: btn.dataset.gsBg || '' }));
    });

    container.querySelector('[data-gs-fg]')?.addEventListener('change', (e) => {
      setCellStyle({ fg: e.target.value || '' });
    });

    container.querySelector('[data-gs-numfmt]')?.addEventListener('change', (e) => {
      const nextFmt = e.target.value || '';
      if (nextFmt === 'custom') {
        const curCustom = styles[coordOf(active.r, active.c)]?.customFmt || '{v} kg';
        setCellStyle({ fmt: 'custom', customFmt: curCustom });
      } else {
        setCellStyle({ fmt: nextFmt, customFmt: '' });
      }
    });

    container.querySelector('[data-gs-customfmt]')?.addEventListener('change', (e) => {
      setCellStyle({ fmt: 'custom', customFmt: e.target.value || '' });
    });

    container.querySelectorAll('[data-gs-act]').forEach(btn => {
      btn.addEventListener('click', () => {
        const act = btn.dataset.gsAct;
        const rect = getSelRect();
        if (act === 'add-row') {
          grid.push(Array.from({ length: colCount }, () => ''));
          rowCount = grid.length;
        } else if (act === 'add-col') {
          colCount += 1;
          grid.forEach(r => r.push(''));
        } else if (act === 'del-row' && rowCount > 1) {
          const delCount = Math.min(rowCount - 1, rect.r2 - rect.r1 + 1);
          grid.splice(rect.r1, delCount);
          rowCount = grid.length;
          active.r = Math.min(active.r, rowCount - 1);
          selStart = { ...active };
          selEnd = { ...active };
        } else if (act === 'del-col' && colCount > 1) {
          const delCount = Math.min(colCount - 1, rect.c2 - rect.c1 + 1);
          grid.forEach(r => r.splice(rect.c1, delCount));
          colCount -= delCount;
          active.c = Math.min(active.c, colCount - 1);
          selStart = { ...active };
          selEnd = { ...active };
        } else if (act === 'clear-fmt') {
          for (let r = rect.r1; r <= rect.r2; r++) {
            for (let c = rect.c1; c <= rect.c2; c++) delete styles[coordOf(r, c)];
          }
        } else if (act === 'export-png') {
          exportSheetRangeToPng({
            ...rect,
            evaluated,
            styles,
            coordOf,
            colLetters: indexToColLetters,
            formatVal: formatSheetCellValue,
          });
          return;
        } else if (act === 'export-pdf') {
          exportSheetRangeToPdf({
            ...rect,
            evaluated,
            styles,
            coordOf,
            colLetters: indexToColLetters,
            formatVal: formatSheetCellValue,
          });
          return;
        }
        notify();
        render();
      });
    });

    container.querySelector('.gs-th-corner')?.addEventListener('click', () => {
      active = { r: 0, c: 0 };
      selStart = { r: 0, c: 0 };
      selEnd = { r: rowCount - 1, c: colCount - 1 };
      render();
    });
    container.querySelectorAll('.gs-th-col').forEach(th => {
      th.addEventListener('click', () => {
        const c = Number(th.dataset.gsCol);
        active = { r: 0, c };
        selStart = { r: 0, c };
        selEnd = { r: rowCount - 1, c };
        render();
      });
    });
    container.querySelectorAll('.gs-th-row').forEach(th => {
      th.addEventListener('click', () => {
        const r = Number(th.dataset.gsRow);
        active = { r, c: 0 };
        selStart = { r, c: 0 };
        selEnd = { r, c: colCount - 1 };
        render();
      });
    });

    const fxInp = container.querySelector('#gs-fx-input');
    if (fxInp) {
      fxInp.addEventListener('focus', () => {
        activeFormulaInp = fxInp;
        updateSuggestBox(fxInp);
      });
      fxInp.addEventListener('input', () => updateSuggestBox(fxInp));
      fxInp.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          commitEdit(active.r, active.c, fxInp.value, 1, 0);
        }
      });
      fxInp.addEventListener('change', () => {
        grid[active.r][active.c] = autoCompleteFormula(fxInp.value);
        notify();
        render();
      });
    }

    const editInp = container.querySelector('td.gs-cell.editing .gs-cell-input');
    if (editInp) {
      activeFormulaInp = editInp;
      updateSuggestBox(editInp);
      editInp.addEventListener('input', () => {
        if (fxInp) fxInp.value = editInp.value;
        updateSuggestBox(editInp);
      });
      editInp.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          commitEdit(editing.r, editing.c, editInp.value, 1, 0);
        } else if (e.key === 'Tab') {
          e.preventDefault();
          commitEdit(editing.r, editing.c, editInp.value, 0, e.shiftKey ? -1 : 1);
        } else if (e.key === 'Escape') {
          e.preventDefault();
          editing = null;
          activeFormulaInp = null;
          render();
          container.querySelector(`td.gs-cell[data-r="${active.r}"][data-c="${active.c}"]`)?.focus();
        }
      });
      editInp.addEventListener('blur', () => {
        if (!editing || isPickingFormula) return;
        grid[editing.r][editing.c] = autoCompleteFormula(editInp.value);
        editing = null;
        activeFormulaInp = null;
        notify();
        render();
      });
    }

    const isFormulaMode = () => {
      const inp = activeFormulaInp;
      return Boolean(inp && document.activeElement === inp && inp.value.trim().startsWith('='));
    };

    const applyFormulaPick = (r, c, isRange) => {
      const inp = activeFormulaInp;
      if (!inp) return;
      const refStr = isRange && pickAnchor && (pickAnchor.r !== r || pickAnchor.c !== c)
        ? `${coordOf(pickAnchor.r, pickAnchor.c)}:${coordOf(r, c)}`
        : coordOf(r, c);
      if (!pickSpan) {
        const start = inp.selectionStart ?? inp.value.length;
        const end = inp.selectionEnd ?? start;
        inp.value = inp.value.slice(0, start) + refStr + inp.value.slice(end);
        pickSpan = { start, end: start + refStr.length };
      } else {
        inp.value = inp.value.slice(0, pickSpan.start) + refStr + inp.value.slice(pickSpan.end);
        pickSpan.end = pickSpan.start + refStr.length;
      }
      inp.focus();
      inp.setSelectionRange(pickSpan.end, pickSpan.end);
      if (fxInp && inp !== fxInp) fxInp.value = inp.value;
    };

    container.querySelectorAll('td.gs-cell').forEach(td => {
      const r = Number(td.dataset.r);
      const c = Number(td.dataset.c);

      td.addEventListener('mousedown', (e) => {
        if (e.button !== 0) return;
        if (isFormulaMode() && !(editing && editing.r === r && editing.c === c)) {
          e.preventDefault();
          isPickingFormula = true;
          pickAnchor = { r, c };
          pickSpan = null;
          applyFormulaPick(r, c, false);
          return;
        }
        if (editing && editing.r === r && editing.c === c) return;
        if (editing) {
          const prevInp = container.querySelector('td.gs-cell.editing .gs-cell-input');
          if (prevInp) grid[editing.r][editing.c] = autoCompleteFormula(prevInp.value);
          editing = null;
          notify();
        }
        isDraggingSel = true;
        if (!e.shiftKey) tabRowOriginCol = null;
        if (e.shiftKey) {
          selEnd = { r, c };
          active = { r, c };
        } else {
          active = { r, c };
          selStart = { r, c };
          selEnd = { r, c };
        }
        refreshSelectionHighlight(evaluated);
      });

      td.addEventListener('mouseenter', () => {
        if (isPickingFormula) {
          applyFormulaPick(r, c, true);
          return;
        }
        if (isDraggingSel) {
          selEnd = { r, c };
          refreshSelectionHighlight(evaluated);
        }
      });

      td.addEventListener('dblclick', () => startEdit(r, c));

      td.addEventListener('keydown', (e) => {
        if (editing) return;
        if (e.key === 'Enter' || e.key === 'F2') {
          e.preventDefault();
          startEdit(r, c);
        } else if (e.key === 'Tab') {
          e.preventDefault();
          if (tabRowOriginCol === null) tabRowOriginCol = c;
          const nc = Math.max(0, Math.min(colCount - 1, c + (e.shiftKey ? -1 : 1)));
          active = { r, c: nc };
          selStart = { r, c: nc };
          selEnd = { r, c: nc };
          render();
          container.querySelector(`td.gs-cell[data-r="${active.r}"][data-c="${active.c}"]`)?.focus();
        } else if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
          e.preventDefault();
          const dr = e.key === 'ArrowUp' ? -1 : (e.key === 'ArrowDown' ? 1 : 0);
          const dc = e.key === 'ArrowLeft' ? -1 : (e.key === 'ArrowRight' ? 1 : 0);
          if (dr !== 0) tabRowOriginCol = null;
          else if (dc !== 0 && tabRowOriginCol === null) tabRowOriginCol = c;
          const nr = Math.max(0, Math.min(rowCount - 1, r + dr));
          const nc = Math.max(0, Math.min(colCount - 1, c + dc));
          active = { r: nr, c: nc };
          if (e.shiftKey) selEnd = { r: nr, c: nc };
          else { selStart = { r: nr, c: nc }; selEnd = { r: nr, c: nc }; }
          render();
          container.querySelector(`td.gs-cell[data-r="${active.r}"][data-c="${active.c}"]`)?.focus();
        } else if (e.key === 'Delete' || e.key === 'Backspace') {
          e.preventDefault();
          const curRect = getSelRect();
          for (let rr = curRect.r1; rr <= curRect.r2; rr++) {
            for (let cc = curRect.c1; cc <= curRect.c2; cc++) grid[rr][cc] = '';
          }
          notify();
          render();
          container.querySelector(`td.gs-cell[data-r="${r}"][data-c="${c}"]`)?.focus();
        } else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
          e.preventDefault();
          startEdit(r, c, e.key);
        }
      });

      td.addEventListener('paste', (e) => {
        if (editing) return;
        const text = e.clipboardData?.getData('text/plain');
        if (!text) return;
        e.preventDefault();
        const lines = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
        if (lines.length && lines[lines.length - 1] === '') lines.pop();
        const maxPasteCols = Math.max(...lines.map(l => l.split('\t').length));
        while (rowCount < r + lines.length) {
          grid.push(Array.from({ length: colCount }, () => ''));
          rowCount = grid.length;
        }
        while (colCount < c + maxPasteCols) {
          colCount += 1;
          grid.forEach(rowArr => rowArr.push(''));
        }
        lines.forEach((line, dr) => {
          line.split('\t').forEach((val, dc) => {
            grid[r + dr][c + dc] = val;
          });
        });
        notify();
        render();
      });
    });

    const onDocMouseUp = () => {
      if (isPickingFormula) {
        isPickingFormula = false;
        pickAnchor = null;
        pickSpan = null;
        activeFormulaInp?.focus();
      }
      if (isDraggingSel) {
        isDraggingSel = false;
        render();
        container.querySelector(`td.gs-cell[data-r="${active.r}"][data-c="${active.c}"]`)?.focus();
      }
    };
    document.addEventListener('mouseup', onDocMouseUp, { once: true });
  };

  render();
  return {
    getData: () => ({ columns: buildColsPayload(), rows: grid.map(r => [...r]), styles: { ...styles } }),
    rerender: render,
  };
}
