import { esc } from '../format.js';
import { ICONS } from '../icons.js';
import { mountMultiSelect, mountCombobox } from '../autocomplete.js';
import { mountColumnResizers } from './tableEngine.js';

const pendingSheetFocus = new Map();

/**
 * Motor de tabla tipo hoja de cálculo (Spreadsheet Grid) para edición rápida inline,
 * navegación por teclado (Tab, Enter, Flechas, Esc) y pegado TSV desde Excel/Sheets.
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
