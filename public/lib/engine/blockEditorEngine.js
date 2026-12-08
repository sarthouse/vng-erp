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
      <input type="text" class="${cls}" data-blk-idx="${idx}" value="${esc(b.text || '')}" placeholder="${esc(placeholder)}" />
    `;
  };

  const draw = (focusIdx = null) => {
    container.innerHTML = `
      <div class="blk-editor">
        <div class="blk-toolbar">
          <span class="muted">Escribí <code>/</code> en cualquier línea para insertar bloques</span>
          <div class="toolbar">
            ${BLOCK_COMMANDS.slice(0, 6).map(c => `<button type="button" class="btn btn-sm secondary" data-blk-append="${c.type}">${esc(c.label)}</button>`).join('')}
          </div>
        </div>
        <div class="blk-list">
          ${blocks.map((b, idx) => `
            <div class="blk-row" data-blk-row="${idx}">
              <button type="button" class="blk-handle" data-blk-menu="${idx}" title="Eliminar línea">×</button>
              <div class="blk-content">${renderBlockInput(b, idx)}</div>
            </div>
          `).join('')}
        </div>
        <div class="blk-slash-menu" id="blk-slash-menu" hidden></div>
      </div>
    `;

    const slashMenu = container.querySelector('#blk-slash-menu');
    const applySlashCommand = (targetType) => {
      if (!slashState) return;
      const b = blocks[slashState.idx];
      if (!b) return;
      b.type = targetType;
      b.text = '';
      if (targetType === 'table' && !b.rows) b.rows = [['Columna 1', 'Columna 2'], ['', '']];
      const focusTarget = slashState.idx;
      slashState = null;
      slashMenu.hidden = true;
      notify();
      draw(focusTarget);
    };

    const renderSlashItems = () => {
      if (!slashState || !slashState.matches.length) {
        slashMenu.hidden = true;
        return;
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
      const q = filterText.toLowerCase().trim();
      const matches = BLOCK_COMMANDS.filter(c => c.cmd.includes(q) || c.label.toLowerCase().includes(q));
      if (!matches.length) {
        slashState = null;
        slashMenu.hidden = true;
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
        draw(blocks.length - 1);
      });
    });

    container.querySelectorAll('[data-blk-idx]').forEach(inp => {
      const idx = Number(inp.dataset.blkIdx);
      inp.addEventListener('input', () => {
        blocks[idx].text = inp.value;
        if (inp.value.startsWith('/')) openSlashMenu(idx, inp.value);
        else {
          slashState = null;
          slashMenu.hidden = true;
        }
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
            slashState = null;
            slashMenu.hidden = true;
            return;
          }
        }
        if (e.key === 'Enter') {
          e.preventDefault();
          slashState = null;
          slashMenu.hidden = true;
          blocks.splice(idx + 1, 0, { id: nextId(), type: blocks[idx].type === 'bullet' || blocks[idx].type === 'todo' ? blocks[idx].type : 'paragraph', text: '' });
          notify();
          draw(idx + 1);
        } else if (e.key === 'Backspace' && inp.value === '' && blocks.length > 1) {
          e.preventDefault();
          blocks.splice(idx, 1);
          notify();
          draw(Math.max(0, idx - 1));
        } else if (e.key === 'ArrowUp' && idx > 0) {
          container.querySelector(`[data-blk-idx="${idx - 1}"]`)?.focus();
        } else if (e.key === 'ArrowDown' && idx < blocks.length - 1) {
          container.querySelector(`[data-blk-idx="${idx + 1}"]`)?.focus();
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
        const len = target.value.length;
        target.setSelectionRange(len, len);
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
