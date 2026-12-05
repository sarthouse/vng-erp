import { esc } from './format.js';
import { createModal } from './engine/modalEngine.js';

const viewBindings = [];
const globalBindings = [];
let initialized = false;
let helpModalClose = null;

function normalizeCombo(combo) {
  return String(combo || '')
    .toLowerCase()
    .split('+')
    .map(p => p.trim())
    .filter(Boolean)
    .sort((a, b) => {
      const order = { ctrl: 1, alt: 2, shift: 3 };
      return (order[a] || 9) - (order[b] || 9) || a.localeCompare(b);
    })
    .join('+');
}

function eventToCombo(e) {
  const parts = [];
  if (e.ctrlKey || e.metaKey) parts.push('ctrl');
  if (e.altKey) parts.push('alt');
  if (e.shiftKey && e.key !== '?' && e.key !== '/') parts.push('shift');
  const k = String(e.key || '').toLowerCase();
  if (!k || k === 'control' || k === 'meta' || k === 'alt' || k === 'shift') return '';
  parts.push(k);
  return normalizeCombo(parts.join('+'));
}

function isEditableTarget(el) {
  if (!el) return false;
  const tag = el.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (el.isContentEditable) return true;
  return Boolean(el.closest?.('[contenteditable="true"]'));
}

function isVisible(el) {
  if (!el || el.disabled) return false;
  if (el.closest?.('[hidden], .hidden')) return false;
  const rect = el.getBoundingClientRect();
  return rect.width > 0 || rect.height > 0;
}

function getActiveOverlayRoot() {
  const palette = document.getElementById('cmd-palette-backdrop');
  if (palette && !palette.hidden) return { type: 'palette', el: palette };
  const modals = document.querySelectorAll('.ve-modal-backdrop');
  if (modals.length > 0) return { type: 'modal', el: modals[modals.length - 1] };
  return null;
}

function triggerDomElement(el) {
  if (!el || !isVisible(el)) return false;
  const tag = el.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
    el.focus();
    if (typeof el.select === 'function') el.select();
    return true;
  }
  el.click();
  return true;
}

function findDeclarativeTarget(combo, root) {
  const scopeRoot = root || document.getElementById('app-view') || document.body;
  const candidates = scopeRoot.querySelectorAll('[data-shortcut]');
  for (const el of candidates) {
    if (normalizeCombo(el.dataset.shortcut) === combo && isVisible(el)) {
      return el;
    }
  }
  return null;
}

function submitActiveForm(scopeRoot) {
  const focusedForm = document.activeElement?.closest?.('form');
  const form = (focusedForm && scopeRoot.contains(focusedForm))
    ? focusedForm
    : Array.from(scopeRoot.querySelectorAll('form')).find(isVisible);

  if (form) {
    const submitBtn = Array.from(form.querySelectorAll('button[type="submit"], input[type="submit"]')).find(isVisible);
    if (typeof form.requestSubmit === 'function') {
      form.requestSubmit(submitBtn || undefined);
      return true;
    }
    if (submitBtn) {
      submitBtn.click();
      return true;
    }
  }

  const okBtn = scopeRoot.querySelector('[data-ve-ok], .ve-modal-footer .btn-primary');
  if (okBtn && isVisible(okBtn)) {
    okBtn.click();
    return true;
  }
  return false;
}

function runFallbackAction(combo, overlay) {
  if (overlay?.type === 'palette') return false;
  const scopeRoot = overlay?.type === 'modal'
    ? overlay.el
    : (document.getElementById('app-view') || document.body);

  const declared = findDeclarativeTarget(combo, scopeRoot);
  if (declared) return triggerDomElement(declared);

  if (combo === 'ctrl+enter' || combo === 'ctrl+s') {
    return submitActiveForm(scopeRoot);
  }

  if (overlay?.type === 'modal') return false;

  if (combo === '/') {
    const searchInput = Array.from(
      scopeRoot.querySelectorAll('input[type="search"], input[placeholder*="Buscar" i], input[id*="search" i], input[id*="buscar" i]'),
    ).find(isVisible);
    if (searchInput) return triggerDomElement(searchInput);
  }

  if (combo === 'alt+n') {
    const newBtn = Array.from(
      scopeRoot.querySelectorAll('.page-header .btn-primary, [id^="btn-nuev"], a[href*="/nuevo"], a[href*="/nueva"]'),
    ).find(isVisible);
    if (newBtn) return triggerDomElement(newBtn);
  }

  return false;
}

export function registerShortcut({ combo, label = '', scope = 'vista', allowInInput = false, handler } = {}) {
  const norm = normalizeCombo(combo);
  if (!norm || typeof handler !== 'function') return () => {};
  const entry = { combo: norm, label: String(label || norm), scope, allowInInput, handler };
  const targetList = scope === 'global' ? globalBindings : viewBindings;
  targetList.push(entry);
  return () => {
    const idx = targetList.indexOf(entry);
    if (idx >= 0) targetList.splice(idx, 1);
  };
}

export function registerViewShortcuts(list = []) {
  clearViewShortcuts();
  for (const item of list) {
    registerShortcut({ ...item, scope: 'vista' });
  }
}

export function clearViewShortcuts() {
  viewBindings.length = 0;
}

export function getAvailableShortcuts() {
  const items = [
    { combo: 'Ctrl + K', label: 'Paleta de comandos / ir a módulo', scope: 'Global' },
    { combo: '/', label: 'Enfocar buscador de la vista', scope: 'Global' },
    { combo: 'Ctrl + Enter / Ctrl + S', label: 'Guardar / enviar formulario activo', scope: 'Formularios' },
    { combo: 'Alt + N', label: 'Nuevo registro en el módulo actual', scope: 'Listados' },
    { combo: '?', label: 'Mostrar esta ayuda de atajos', scope: 'Global' },
    { combo: 'Esc', label: 'Cerrar modal o paleta activa', scope: 'Global' },
  ];

  for (const b of globalBindings) {
    items.push({ combo: formatComboLabel(b.combo), label: b.label, scope: 'Global' });
  }
  for (const b of viewBindings) {
    items.push({ combo: formatComboLabel(b.combo), label: b.label, scope: 'Vista actual' });
  }

  const appView = document.getElementById('app-view');
  if (appView) {
    for (const el of appView.querySelectorAll('[data-shortcut]')) {
      if (!isVisible(el)) continue;
      const combo = formatComboLabel(el.dataset.shortcut);
      const label = el.dataset.shortcutLabel || el.getAttribute('title') || el.textContent?.trim() || 'Acción';
      if (!items.some(i => i.combo === combo && i.label === label)) {
        items.push({ combo, label, scope: 'Vista actual' });
      }
    }
  }
  return items;
}

function formatComboLabel(combo) {
  return normalizeCombo(combo)
    .split('+')
    .map(p => (p.length === 1 ? p.toUpperCase() : p.charAt(0).toUpperCase() + p.slice(1)))
    .join(' + ');
}

export function openShortcutsHelpModal() {
  if (helpModalClose) {
    helpModalClose();
    helpModalClose = null;
    return;
  }
  const items = getAvailableShortcuts();
  const rowsHtml = items.map(it => `
    <div class="ve-shortcut-row">
      <div class="ve-shortcut-info">
        <span class="ve-shortcut-label">${esc(it.label)}</span>
        <span class="ve-shortcut-scope">${esc(it.scope)}</span>
      </div>
      <kbd class="ve-shortcut-kbd">${esc(it.combo)}</kbd>
    </div>
  `).join('');

  helpModalClose = createModal({
    title: 'Atajos de teclado',
    size: 'md',
    bodyHtml: `<div class="ve-shortcuts-list">${rowsHtml}</div>`,
    footerHtml: '<button type="button" class="btn btn-primary" data-ve-help-close>Entendido (Esc)</button>',
    onMount: (backdrop, close) => {
      backdrop.querySelector('[data-ve-help-close]')?.addEventListener('click', () => {
        helpModalClose = null;
        close();
      });
    },
    onCancel: () => {
      helpModalClose = null;
    },
  });
}

export function initShortcuts() {
  if (initialized) return;
  initialized = true;

  document.addEventListener('keydown', (e) => {
    if (e.defaultPrevented) return;
    if (document.querySelector('body > .combo-menu:not(.hidden)')) return;

    const combo = eventToCombo(e);
    if (!combo) return;

    const inInput = isEditableTarget(e.target);
    const hasModifier = e.ctrlKey || e.metaKey || e.altKey;
    const overlay = getActiveOverlayRoot();

    if (combo === '?' && !inInput && !overlay) {
      e.preventDefault();
      openShortcutsHelpModal();
      return;
    }

    const candidates = overlay
      ? globalBindings
      : [...viewBindings, ...globalBindings];

    for (const b of candidates) {
      if (b.combo !== combo) continue;
      if (inInput && !hasModifier && !b.allowInInput) continue;
      e.preventDefault();
      b.handler(e);
      return;
    }

    if (inInput && !hasModifier) return;

    if (runFallbackAction(combo, overlay)) {
      e.preventDefault();
    }
  });
}
