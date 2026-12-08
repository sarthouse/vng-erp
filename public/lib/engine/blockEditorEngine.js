import { esc, sanitizeRichHtml } from '../format.js';

const BLOCK_COMMANDS = [
  { type: 'paragraph', label: 'Texto', hint: 'Párrafo normal', cmd: '/texto' },
  { type: 'h1', label: 'Título 1', hint: 'Encabezado principal', cmd: '/titulo1' },
  { type: 'h2', label: 'Título 2', hint: 'Subtítulo de sección', cmd: '/titulo2' },
  { type: 'bullet', label: 'Lista', hint: 'Elemento con viñeta', cmd: '/lista' },
  { type: 'todo', label: 'Checklist', hint: 'Tarea verificable [ ]', cmd: '/checklist' },
  { type: 'quote', label: 'Cita', hint: 'Bloque destacado', cmd: '/cita' },
  { type: 'callout', label: 'Callout', hint: 'Nota o advertencia', cmd: '/callout' },
  { type: 'table', label: 'Tabla', hint: 'Tabla editable 2×3', cmd: '/tabla' },
  { type: 'divider', label: 'Separador', hint: 'Línea divisoria', cmd: '/divisor' },
];

let uidSeq = 1;
const nextId = () => `blk_${uidSeq++}`;

function htmlToBlocks(html = '') {
  const clean = sanitizeRichHtml(html || '');
  if (!clean.trim()) return [{ id: nextId(), type: 'paragraph', text: '' }];
  const tmp = document.createElement('div');
  tmp.innerHTML = clean;
  const blocks = [];
  for (const node of Array.from(tmp.childNodes)) {
    if (node.nodeType === Node.TEXT_NODE) {
      const t = node.textContent.trim();
      if (t) blocks.push({ id: nextId(), type: 'paragraph', text: t });
      continue;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) continue;
    const tag = node.tagName.toLowerCase();
    if (tag === 'h1') blocks.push({ id: nextId(), type: 'h1', text: node.textContent || '' });
    else if (tag === 'h2' || tag === 'h3') blocks.push({ id: nextId(), type: 'h2', text: node.textContent || '' });
    else if (tag === 'blockquote') blocks.push({ id: nextId(), type: 'quote', text: node.textContent || '' });
    else if (tag === 'hr') blocks.push({ id: nextId(), type: 'divider', text: '' });
    else if (tag === 'ul' || tag === 'ol') {
      for (const li of Array.from(node.querySelectorAll('li'))) {
        const chk = li.querySelector('input[type="checkbox"]');
        if (chk) blocks.push({ id: nextId(), type: 'todo', text: li.textContent.trim(), checked: chk.checked });
        else blocks.push({ id: nextId(), type: 'bullet', text: li.textContent.trim() });
      }
    } else if (tag === 'table') {
      const rows = Array.from(node.querySelectorAll('tr')).map(tr =>
        Array.from(tr.querySelectorAll('th,td')).map(c => c.textContent.trim()),
      );
      if (rows.length) blocks.push({ id: nextId(), type: 'table', rows });
    } else if (node.classList?.contains('rich-callout')) {
      blocks.push({ id: nextId(), type: 'callout', text: node.textContent || '' });
    } else {
      const t = node.textContent.trim();
      if (t) blocks.push({ id: nextId(), type: 'paragraph', text: t });
    }
  }
  return blocks.length ? blocks : [{ id: nextId(), type: 'paragraph', text: '' }];
}

function blocksToHtml(blocks = []) {
  const out = [];
  let inList = false;
  const closeList = () => { if (inList) { out.push('</ul>'); inList = false; } };

  for (const b of blocks) {
    if (b.type === 'bullet' || b.type === 'todo') {
      if (!inList) { out.push('<ul>'); inList = true; }
      if (b.type === 'todo') {
        out.push(`<li><input type="checkbox" ${b.checked ? 'checked' : ''} /> ${esc(b.text || '')}</li>`);
      } else {
        out.push(`<li>${esc(b.text || '')}</li>`);
      }
      continue;
    }
    closeList();
    if (b.type === 'h1') out.push(`<h1>${esc(b.text || '')}</h1>`);
    else if (b.type === 'h2') out.push(`<h2>${esc(b.text || '')}</h2>`);
    else if (b.type === 'quote') out.push(`<blockquote>${esc(b.text || '')}</blockquote>`);
    else if (b.type === 'callout') out.push(`<div class="rich-callout">${esc(b.text || '')}</div>`);
    else if (b.type === 'divider') out.push('<hr />');
    else if (b.type === 'table') {
      const rows = Array.isArray(b.rows) && b.rows.length ? b.rows : [['Columna 1', 'Columna 2'], ['', '']];
      out.push('<table class="rich-table"><tbody>');
      rows.forEach((r, idx) => {
        const tag = idx === 0 ? 'th' : 'td';
        out.push(`<tr>${r.map(c => `<${tag}>${esc(c || '')}</${tag}>`).join('')}</tr>`);
      });
      out.push('</tbody></table>');
    } else {
      out.push(`<p>${esc(b.text || '')}</p>`);
    }
  }
  closeList();
  return sanitizeRichHtml(out.join('\n'));
}

export function mountBlockEditor(container, { initialHtml = '', onChange = null } = {}) {
  if (!container) return null;
  let blocks = htmlToBlocks(initialHtml);
  let slashState = null;

  const notify = () => {
    if (typeof onChange === 'function') onChange(blocksToHtml(blocks), blocks);
  };

  const renderBlockInput = (b, idx) => {
    if (b.type === 'divider') {
      return `<div class="blk-divider"><hr /></div>`;
    }
    if (b.type === 'table') {
      const rows = Array.isArray(b.rows) && b.rows.length ? b.rows : [['Col 1', 'Col 2'], ['', '']];
      return `
        <div class="blk-table-wrap">
          <table class="rich-table">
            <tbody>
              ${rows.map((r, ri) => `
                <tr>
                  ${r.map((cell, ci) => `
                    <td><input type="text" class="blk-cell-inp" data-blk-cell="${idx}:${ri}:${ci}" value="${esc(cell)}" placeholder="${ri === 0 ? 'Encabezado' : 'Valor'}" /></td>
                  `).join('')}
                </tr>
              `).join('')}
            </tbody>
          </table>
          <div class="toolbar mt-xs">
            <button type="button" class="btn btn-sm secondary" data-blk-add-row="${idx}">+ Fila</button>
            <button type="button" class="btn btn-sm secondary" data-blk-add-col="${idx}">+ Columna</button>
          </div>
        </div>
      `;
    }
    const cls = `blk-input blk-input--${b.type}`;
    const placeholder = b.type === 'h1' ? 'Título 1' : (b.type === 'h2' ? 'Título 2' : "Escribí '/' para comandos...");
    return `
      ${b.type === 'todo' ? `<input type="checkbox" class="blk-todo-chk" data-blk-chk="${idx}" ${b.checked ? 'checked' : ''} />` : ''}
      ${b.type === 'bullet' ? '<span class="blk-bullet">•</span>' : ''}
      <textarea rows="1" class="${cls}" data-blk-idx="${idx}" placeholder="${esc(placeholder)}">${esc(b.text || '')}</textarea>
    `;
  };

  const autoResizeTextarea = (ta) => {
    if (!ta) return;
    ta.style.height = 'auto';
    ta.style.height = `${ta.scrollHeight}px`;
  };

  const isAtVisualEdge = (ta, dir) => {
    const pos = ta.selectionStart ?? 0;
    if (pos !== (ta.selectionEnd ?? 0)) return false;
    const cs = getComputedStyle(ta);
    const lh = parseFloat(cs.lineHeight) || 22;
    if (!ta.value.includes('\n') && ta.scrollHeight <= lh * 1.6) return true;
    const mirror = document.createElement('div');
    mirror.style.position = 'fixed';
    mirror.style.visibility = 'hidden';
    mirror.style.pointerEvents = 'none';
    mirror.style.width = `${ta.clientWidth}px`;
    mirror.style.font = cs.font;
    mirror.style.lineHeight = cs.lineHeight;
    mirror.style.padding = cs.padding;
    mirror.style.whiteSpace = 'pre-wrap';
    mirror.style.wordBreak = 'break-word';
    document.body.appendChild(mirror);
    mirror.textContent = ta.value.slice(0, pos) + '\u200b';
    const curH = mirror.scrollHeight;
    let atEdge = false;
    if (dir === 'up') {
      atEdge = curH <= lh * 1.6;
    } else {
      mirror.textContent = (ta.value || '') + '\u200b';
      const fullH = mirror.scrollHeight;
      atEdge = (fullH - curH) < lh * 0.5;
    }
    mirror.remove();
    return atEdge;
  };

  const findAdjacentTextIdx = (fromIdx, step) => {
    for (let i = fromIdx + step; i >= 0 && i < blocks.length; i += step) {
      if (blocks[i].type !== 'divider' && blocks[i].type !== 'table') return i;
    }
    return -1;
  };

  const draw = (focusIdx = null, focusPos = null) => {
    const isEmptyDoc = blocks.length === 1 && !blocks[0].text && blocks[0].type === 'paragraph';
    container.innerHTML = `
      <div class="blk-editor">
        <div class="blk-toolbar">
          <span class="muted">Escribí <code>/</code> en cualquier línea para insertar bloques</span>
          <div class="toolbar">
            ${BLOCK_COMMANDS.slice(0, 6).map(c => `<button type="button" class="btn btn-sm secondary" data-blk-append="${c.type}">${esc(c.label)}</button>`).join('')}
          </div>
        </div>
        <div class="blk-sheet ${isEmptyDoc ? 'blk-sheet--empty' : ''}" id="blk-sheet">
          <div class="blk-list">
            ${blocks.map((b, idx) => `
              <div class="blk-row" data-blk-row="${idx}">
                <button type="button" class="blk-handle" data-blk-menu="${idx}" title="Eliminar línea">×</button>
                <div class="blk-content">${renderBlockInput(b, idx)}</div>
              </div>
            `).join('')}
          </div>
        </div>
        <div class="blk-slash-menu" id="blk-slash-menu" hidden></div>
      </div>
    `;

    const slashMenu = container.querySelector('#blk-slash-menu');
    const closeSlashMenu = () => {
      slashState = null;
      slashMenu.hidden = true;
    };

    const applySlashCommand = (targetType) => {
      if (!slashState) return;
      const b = blocks[slashState.idx];
      if (!b) return;
      b.type = targetType;
      b.text = '';
      if (targetType === 'table' && !b.rows) b.rows = [['Columna 1', 'Columna 2'], ['', '']];
      const focusTarget = slashState.idx;
      closeSlashMenu();
      notify();
      draw(focusTarget, 0);
    };

    const renderSlashItems = () => {
      if (!slashState || !slashState.matches.length) {
        closeSlashMenu();
        return;
      }
      const rowEl = container.querySelector(`.blk-row[data-blk-row="${slashState.idx}"]`);
      if (rowEl) {
        slashMenu.style.top = `${rowEl.offsetTop + rowEl.offsetHeight + 4}px`;
        slashMenu.style.left = `${rowEl.offsetLeft + 24}px`;
      }
      slashMenu.hidden = false;
      slashMenu.innerHTML = slashState.matches.map((c, mIdx) => `
        <button type="button" class="blk-slash-item ${mIdx === slashState.selectedIdx ? 'active' : ''}" data-cmd-type="${c.type}">
          <strong>${esc(c.label)}</strong>
          <span class="muted">${esc(c.cmd)} · ${esc(c.hint)}</span>
        </button>
      `).join('');
      slashMenu.querySelectorAll('[data-cmd-type]').forEach(btn => {
        btn.addEventListener('mousedown', (e) => {
          e.preventDefault();
          applySlashCommand(btn.dataset.cmdType);
        });
      });
    };

    const openSlashMenu = (idx, filterText = '') => {
      if (!filterText.startsWith('/') || filterText.includes('\n')) {
        closeSlashMenu();
        return;
      }
      const q = filterText.toLowerCase().trim();
      const matches = BLOCK_COMMANDS.filter(c => c.cmd.includes(q) || c.label.toLowerCase().includes(q));
      if (!matches.length) {
        closeSlashMenu();
        return;
      }
      slashState = { idx, matches, selectedIdx: 0 };
      renderSlashItems();
    };

    container.querySelectorAll('[data-blk-append]').forEach(btn => {
      btn.addEventListener('click', () => {
        const t = btn.dataset.blkAppend;
        const nb = { id: nextId(), type: t, text: '' };
        if (t === 'table') nb.rows = [['Columna 1', 'Columna 2'], ['', '']];
        blocks.push(nb);
        notify();
        draw(blocks.length - 1, 0);
      });
    });

    const sheetEl = container.querySelector('#blk-sheet');
    const listEl = container.querySelector('.blk-list');
    sheetEl?.addEventListener('click', (e) => {
      if (e.target !== sheetEl && e.target !== listEl) return;
      const lastTextIdx = findAdjacentTextIdx(blocks.length, -1);
      if (lastTextIdx >= 0) {
        const ta = container.querySelector(`[data-blk-idx="${lastTextIdx}"]`);
        if (ta) {
          ta.focus();
          ta.setSelectionRange(ta.value.length, ta.value.length);
          return;
        }
      }
      blocks.push({ id: nextId(), type: 'paragraph', text: '' });
      notify();
      draw(blocks.length - 1, 0);
    });

    container.querySelectorAll('[data-blk-idx]').forEach(inp => {
      const idx = Number(inp.dataset.blkIdx);
      autoResizeTextarea(inp);
      inp.addEventListener('input', () => {
        autoResizeTextarea(inp);
        blocks[idx].text = inp.value;
        container.querySelector('#blk-sheet')?.classList.toggle('blk-sheet--empty', blocks.length === 1 && !inp.value && blocks[0].type === 'paragraph');
        if (inp.value.startsWith('/') && !inp.value.includes('\n')) openSlashMenu(idx, inp.value);
        else closeSlashMenu();
        notify();
      });
      inp.addEventListener('keydown', (e) => {
        const isSlashOpen = Boolean(slashState && !slashMenu.hidden && slashState.idx === idx && slashState.matches.length);
        if (isSlashOpen) {
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            slashState.selectedIdx = (slashState.selectedIdx + 1) % slashState.matches.length;
            renderSlashItems();
            return;
          }
          if (e.key === 'ArrowUp') {
            e.preventDefault();
            slashState.selectedIdx = (slashState.selectedIdx - 1 + slashState.matches.length) % slashState.matches.length;
            renderSlashItems();
            return;
          }
          if (e.key === 'Enter' || e.key === 'Tab') {
            e.preventDefault();
            const chosen = slashState.matches[slashState.selectedIdx];
            if (chosen) applySlashCommand(chosen.type);
            return;
          }
          if (e.key === 'Escape') {
            e.preventDefault();
            closeSlashMenu();
            return;
          }
        }
        if (e.key === 'Enter' && !e.shiftKey) {
          e.preventDefault();
          closeSlashMenu();
          const cur = blocks[idx];
          if ((cur.type === 'bullet' || cur.type === 'todo') && inp.value.trim() === '') {
            cur.type = 'paragraph';
            cur.text = '';
            notify();
            draw(idx, 0);
            return;
          }
          const start = inp.selectionStart ?? inp.value.length;
          const end = inp.selectionEnd ?? start;
          cur.text = inp.value.slice(0, start);
          const after = inp.value.slice(end);
          const nextType = (cur.type === 'bullet' || cur.type === 'todo') ? cur.type : 'paragraph';
          blocks.splice(idx + 1, 0, { id: nextId(), type: nextType, text: after });
          notify();
          draw(idx + 1, 0);
        } else if (e.key === 'Backspace' && inp.selectionStart === 0 && inp.selectionEnd === 0) {
          const cur = blocks[idx];
          if (cur.type !== 'paragraph') {
            e.preventDefault();
            cur.type = 'paragraph';
            notify();
            draw(idx, 0);
            return;
          }
          const prevIdx = findAdjacentTextIdx(idx, -1);
          if (prevIdx >= 0) {
            e.preventDefault();
            const prevText = blocks[prevIdx].text || '';
            const joinPos = prevText.length;
            blocks[prevIdx].text = prevText + inp.value;
            blocks.splice(idx, 1);
            notify();
            draw(prevIdx, joinPos);
          } else if (inp.value === '' && blocks.length > 1) {
            e.preventDefault();
            blocks.splice(idx, 1);
            notify();
            draw(Math.max(0, idx - 1));
          }
        } else if (e.key === 'ArrowUp' && isAtVisualEdge(inp, 'up')) {
          const prevIdx = findAdjacentTextIdx(idx, -1);
          if (prevIdx >= 0) {
            e.preventDefault();
            const target = container.querySelector(`[data-blk-idx="${prevIdx}"]`);
            if (target) {
              target.focus();
              target.setSelectionRange(target.value.length, target.value.length);
            }
          }
        } else if (e.key === 'ArrowDown' && isAtVisualEdge(inp, 'down')) {
          const nextIdx = findAdjacentTextIdx(idx, 1);
          if (nextIdx >= 0) {
            e.preventDefault();
            const target = container.querySelector(`[data-blk-idx="${nextIdx}"]`);
            if (target) {
              target.focus();
              target.setSelectionRange(0, 0);
            }
          }
        }
      });
    });

    container.querySelectorAll('[data-blk-chk]').forEach(chk => {
      chk.addEventListener('change', () => {
        blocks[Number(chk.dataset.blkChk)].checked = chk.checked;
        notify();
      });
    });

    container.querySelectorAll('[data-blk-cell]').forEach(cell => {
      cell.addEventListener('input', () => {
        const [bi, ri, ci] = cell.dataset.blkCell.split(':').map(Number);
        blocks[bi].rows[ri][ci] = cell.value;
        notify();
      });
    });

    container.querySelectorAll('[data-blk-add-row]').forEach(b => {
      b.addEventListener('click', () => {
        const bi = Number(b.dataset.blkAddRow);
        const cols = blocks[bi].rows[0]?.length || 2;
        blocks[bi].rows.push(Array(cols).fill(''));
        notify();
        draw();
      });
    });

    container.querySelectorAll('[data-blk-add-col]').forEach(b => {
      b.addEventListener('click', () => {
        const bi = Number(b.dataset.blkAddCol);
        blocks[bi].rows.forEach((r, ri) => r.push(ri === 0 ? `Col ${r.length + 1}` : ''));
        notify();
        draw();
      });
    });

    container.querySelectorAll('[data-blk-menu]').forEach(b => {
      b.addEventListener('click', () => {
        const idx = Number(b.dataset.blkMenu);
        if (blocks.length > 1) {
          blocks.splice(idx, 1);
          notify();
          draw(Math.max(0, idx - 1));
        }
      });
    });

    if (focusIdx !== null) {
      const target = container.querySelector(`[data-blk-idx="${focusIdx}"]`);
      if (target) {
        target.focus();
        const pos = focusPos !== null ? Math.min(focusPos, target.value.length) : target.value.length;
        target.setSelectionRange(pos, pos);
      }
    }
  };

  draw();
  return {
    getHtml: () => blocksToHtml(blocks),
    setHtml: (html) => { blocks = htmlToBlocks(html); draw(); },
    getBlocks: () => blocks,
  };
}
