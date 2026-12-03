import { api, toast } from './api.js';
import { esc } from './format.js';

const ALLOWED_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);
const MAX_BYTES = 2 * 1024 * 1024;

function computeInitials(text) {
  const clean = String(text || '').trim();
  if (!clean) return '?';
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return clean.slice(0, 2).toUpperCase();
}

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('No se pudo leer el archivo seleccionado'));
    reader.readAsDataURL(file);
  });
}

/**
 * Monta un selector/visor de avatar o logo de 88x88px con subida a `/api/uploads/imagen`.
 * @param {HTMLElement} container
 * @param {Object} opts
 * @param {string} [opts.currentUrl]
 * @param {string} [opts.fallbackText]
 * @param {boolean} [opts.readonly]
 * @param {(url: string) => void} [opts.onUploaded]
 */
export function mountAvatarUploader(container, opts = {}) {
  if (!container) return null;

  let currentUrl = String(opts.currentUrl || '').trim();
  let fallbackText = String(opts.fallbackText || '').trim();
  const readonly = Boolean(opts.readonly);
  let busy = false;

  const render = () => {
    const initials = computeInitials(fallbackText);
    const hasImg = Boolean(currentUrl);
    container.innerHTML = `
      <div class="ve-avatar-box ${readonly ? 'is-readonly' : ''} ${busy ? 'is-busy' : ''}">
        ${hasImg
          ? `<img src="${esc(currentUrl)}" alt="${esc(fallbackText || 'Avatar')}" class="ve-avatar-img" />`
          : `<span class="ve-avatar-initials">${esc(initials)}</span>`}
        ${!readonly ? `
          <button type="button" class="ve-avatar-overlay" title="Subir imagen (PNG, JPG o WebP, máx. 2 MB)">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/>
              <circle cx="12" cy="13" r="4"/>
            </svg>
            <span>${busy ? 'Subiendo...' : (hasImg ? 'Cambiar' : 'Subir')}</span>
          </button>
          ${hasImg ? `<button type="button" class="ve-avatar-clear" title="Quitar imagen" aria-label="Quitar imagen">×</button>` : ''}
          <input type="file" class="ve-avatar-file hidden" accept="image/png,image/jpeg,image/webp" />
        ` : ''}
      </div>
    `;

    if (readonly) return;

    const fileInput = container.querySelector('.ve-avatar-file');
    const overlayBtn = container.querySelector('.ve-avatar-overlay');
    const clearBtn = container.querySelector('.ve-avatar-clear');

    overlayBtn?.addEventListener('click', () => {
      if (!busy) fileInput?.click();
    });

    clearBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      if (busy) return;
      currentUrl = '';
      render();
      opts.onUploaded?.('');
    });

    fileInput?.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      if (!ALLOWED_TYPES.has(file.type)) {
        toast('Formato inválido. Solo se permiten imágenes PNG, JPEG o WebP.', true);
        fileInput.value = '';
        return;
      }
      if (file.size > MAX_BYTES) {
        toast('La imagen supera el máximo permitido de 2 MB.', true);
        fileInput.value = '';
        return;
      }

      busy = true;
      render();
      try {
        const dataUrl = await readFileAsDataUrl(file);
        const res = await api('/api/uploads/imagen', {
          method: 'POST',
          body: JSON.stringify({ dataUrl }),
        });
        currentUrl = String(res?.url || '');
        opts.onUploaded?.(currentUrl);
        toast('Imagen actualizada');
      } catch (err) {
        toast(err.message || 'Error al subir la imagen', true);
      } finally {
        busy = false;
        render();
      }
    });
  };

  render();

  return {
    getUrl: () => currentUrl,
    setUrl: (url) => {
      currentUrl = String(url || '').trim();
      render();
    },
    setFallbackText: (text) => {
      fallbackText = String(text || '').trim();
      if (!currentUrl) render();
    },
  };
}
