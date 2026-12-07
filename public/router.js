import { enhanceAllSelects, observeSelects, cleanupOrphanComboMenus } from './lib/autocomplete.js';
import { clearViewShortcuts } from './lib/shortcuts.js';
import { esc } from './lib/format.js';

const routes = [];
let activeUnmount = null;

export function registerRouteUnmount(fn) {
  activeUnmount = typeof fn === 'function' ? fn : null;
}

function runActiveUnmount() {
  if (typeof activeUnmount === 'function') {
    try { activeUnmount(); } catch { /* ignore cleanup errors */ }
  }
  activeUnmount = null;
  clearViewShortcuts();
  cleanupOrphanComboMenus();
}

function renderStatusPage(container, { code, title, message, pathname, retryable = false }) {
  if (!container) return;
  container.innerHTML = `
    <div class="page-header">
      <div>
        <h1>${esc(code)} — ${esc(title)}</h1>
        <p class="muted">${esc(message)}</p>
      </div>
      <div class="actions">
        ${retryable ? '<button type="button" id="btn-status-retry" class="btn">Reintentar</button>' : ''}
        <a href="/" data-link class="btn btn-primary">Volver al inicio</a>
      </div>
    </div>
    <div class="card">
      <div class="empty-state">
        <p class="mb-sm">Ruta solicitada: <code>${esc(pathname)}</code></p>
        <div class="actions">
          ${retryable ? '<button type="button" id="btn-status-retry-card" class="btn btn-sm btn-primary">Reintentar</button>' : ''}
          <a href="/" data-link class="btn btn-sm">Ir al Dashboard</a>
        </div>
      </div>
    </div>
  `;
  if (retryable) {
    container.querySelector('#btn-status-retry')?.addEventListener('click', () => resolveRoute());
    container.querySelector('#btn-status-retry-card')?.addEventListener('click', () => resolveRoute());
  }
}

export function addRoute(pattern, handler, permission = null) {
  const keys = [];
  let regex;
  if (pattern instanceof RegExp) {
    regex = pattern;
  } else {
    const regexStr = String(pattern).replace(/:([^/]+)/g, (_, key) => {
      keys.push(key);
      return '([^/]+)';
    });
    regex = new RegExp(`^${regexStr}/?$`);
  }
  routes.push({
    pattern,
    regex,
    keys,
    handler,
    permission,
  });
}

export function navigate(path) {
  if (window.location.pathname + window.location.search === path) {
    return resolveRoute();
  }
  window.history.pushState({}, '', path);
  return resolveRoute();
}

export async function resolveRoute() {
  const pathname = window.location.pathname || '/';
  const searchParams = new URLSearchParams(window.location.search);

  // Highlight active nav tab (prefer the most specific / longest matching href)
  const navTabs = Array.from(document.querySelectorAll('#main-nav .tab'));
  const bestMatch = navTabs
    .filter(a => {
      const href = a.getAttribute('href');
      return href === '/'
        ? pathname === '/'
        : (pathname === href || pathname.startsWith(href + '/'));
    })
    .sort((a, b) => b.getAttribute('href').length - a.getAttribute('href').length)[0] || null;
  navTabs.forEach(a => {
    a.classList.toggle('active', a === bestMatch);
  });
  document.querySelectorAll('#sidebar .nav-group').forEach(group => {
    const hasAct = Boolean(group.querySelector('a.tab.active'));
    group.classList.toggle('has-active', hasAct);
  });
  document.querySelectorAll('#sidebar .nav-subgroup').forEach(sub => {
    const hasAct = Boolean(sub.querySelector('a.tab.active'));
    sub.classList.toggle('has-active', hasAct);
    if (hasAct) sub.open = true;
  });

  const container = document.getElementById('app-view');
  if (container) container.scrollTop = 0;
  runActiveUnmount();
  for (const r of routes) {
    const match = pathname.match(r.regex);
    if (match) {
      if (r.permission && typeof window.__hasPerm === 'function' && !window.__hasPerm(r.permission)) {
        renderStatusPage(container, {
          code: '403',
          title: 'Acceso denegado',
          message: `No tenés permiso (${r.permission}) para acceder a esta sección.`,
          pathname,
        });
        return;
      }
      const params = {};
      r.keys.forEach((k, idx) => { params[k] = decodeURIComponent(match[idx + 1]); });
      try {
        const result = await r.handler(container, params, searchParams);
        if (typeof result === 'function') {
          activeUnmount = result;
        } else if (result && typeof result.unmount === 'function') {
          activeUnmount = () => result.unmount();
        } else if (result && typeof result.destroy === 'function') {
          activeUnmount = () => result.destroy();
        }
        enhanceAllSelects(container);
      } catch (err) {
        if (err?.isNetworkError || err?.status === 0 || /failed to fetch|networkerror/i.test(err?.message || '')) {
          renderStatusPage(container, {
            code: 'Sin conexión',
            title: 'No se pudo conectar con el servidor',
            message: err?.message || 'Sin conexión con el servidor.',
            pathname,
            retryable: true,
          });
        } else if (err?.status === 404 || /no encontrad[oa]/i.test(err?.message || '')) {
          renderStatusPage(container, {
            code: '404',
            title: 'Recurso no encontrado',
            message: err?.message || 'El recurso solicitado no existe o fue eliminado.',
            pathname,
          });
        } else if (err?.status === 403) {
          renderStatusPage(container, {
            code: '403',
            title: 'Acceso denegado',
            message: err?.message || 'No tenés permisos para acceder a este recurso.',
            pathname,
          });
        } else {
          renderStatusPage(container, {
            code: String(err?.status || 'Error'),
            title: 'No se pudo cargar la vista',
            message: err?.message || 'Ocurrió un error inesperado al cargar el recurso.',
            pathname,
            retryable: !err?.status || Number(err.status) >= 500,
          });
        }
      }
      return;
    }
  }

  renderStatusPage(container, {
    code: '404',
    title: 'Página no encontrada',
    message: 'La ruta solicitada no existe en la aplicación.',
    pathname,
  });
}

export function initRouter() {
  observeSelects(document.body);
  document.addEventListener('click', (e) => {
    const link = e.target.closest('a[data-link]');
    if (!link) return;
    e.preventDefault();
    navigate(link.getAttribute('href'));
  });
  window.addEventListener('popstate', resolveRoute);
  resolveRoute();
}
