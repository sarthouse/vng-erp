import { esc } from '../format.js';
import { mountAvatarUploader } from '../avatarUploader.js';
import { mountCombobox, mountMultiSelect } from '../autocomplete.js';
import { mountDetailView } from './detailEngine.js';
import { mountPageView, renderFilterBar } from './layoutEngine.js';
import { renderDataTable } from './tableEngine.js';

/**
 * @typedef {Object} ViewFieldSchema
 * @property {string} name
 * @property {string} label
 * @property {'text'|'number'|'select'|'checkbox'|'textarea'|'date'|'custom'} [type]
 * @property {'many2one'|'tags'|'stock-indicator'} [widget]
 * @property {string} [relation]
 * @property {string} [detailRoute]
 * @property {Function} [getDetailUrl]
 * @property {Function} [getSubtext]
 * @property {Array<{value:string|number, label:string, sublabel?:string, raw?:any}>|Function} [options]
 * @property {string} [placeholder]
 * @property {boolean} [required]
 * @property {boolean} [full]
 * @property {boolean} [readonly]
 * @property {number|string} [step]
 * @property {number|string} [min]
 * @property {number|string} [max]
 * @property {number} [rows]
 * @property {Function} [onCreate]
 * @property {Function} [onChange]
 * @property {Function} [render]
 */

/**
 * @typedef {Object} ViewSchema
 * @property {string} [entity]
 * @property {string} [endpoint]
 * @property {string} title
 * @property {string} [subtitle]
 * @property {{ label: string, href: string }} [breadcrumb]
 * @property {{ text: string, className?: string }} [badge]
 * @property {boolean} [readonly]
 * @property {{ actions?: Array, steps?: Array, currentStep?: string }} [statusbar]
 * @property {Array} [actions]
 * @property {Array} [steps]
 * @property {string} [currentStep]
 * @property {Array} [smartButtons]
 * @property {Array} [kpis]
 * @property {Object} [record]
 * @property {Object} [state]
 * @property {{ groups?: Array<{ title?: string, columns?: number, fields: ViewFieldSchema[] }>, tabs?: Array }} [sheet]
 * @property {{ entidadTipo?: string, entidadId?: string|number, titulo?: string, record?: Object, render?: Function }} [meta]
 * @property {string} [defaultTab]
 * @property {Function} [onAfterMount]
 * @property {{ rows?: Array, columns?: Array, filters?: Array, emptyText?: string }} [list]
 */

function resolveFieldDetailUrl(field, val) {
  if (!val) return null;
  if (typeof field.getDetailUrl === 'function') return field.getDetailUrl({ value: val });
  if (field.detailRoute) return String(field.detailRoute).replace(':id', encodeURIComponent(String(val)));
  if (field.relation) return `/${field.relation}/${encodeURIComponent(String(val))}`;
  return null;
}

function renderReadonlyFieldHtml(field, state) {
  const val = state[field.name];
  const opts = typeof field.options === 'function' ? field.options(state) : (field.options || []);

  if (field.widget === 'many2one') {
    const found = opts.find(o => String(o.value) === String(val ?? ''));
    const label = found ? found.label : (val || '—');
    const url = found ? resolveFieldDetailUrl(field, found.value) : null;
    const subtext = typeof field.getSubtext === 'function' ? field.getSubtext(found?.raw || found, state) : (found?.sublabel || '');
    return `
      <div>
        ${url ? `<a href="${esc(url)}" data-link class="ve-m2o-link">${esc(label)}</a>` : `<span>${esc(label)}</span>`}
        ${subtext ? `<span class="ve-m2o-subtext">${esc(subtext)}</span>` : ''}
      </div>
    `;
  }

  if (field.widget === 'tags' || field.type === 'multiselect') {
    const arr = Array.isArray(val) ? val : [];
    if (!arr.length) return '<span class="muted">—</span>';
    return arr.map(v => {
      const found = opts.find(o => String(o.value) === String(v));
      return `<span class="ve-pill-tag">${esc(found ? found.label : String(v))}</span>`;
    }).join('');
  }

  if (field.type === 'checkbox') {
    return val ? '<span class="badge badge-ok">Sí</span>' : '<span class="muted">No</span>';
  }

  if (field.type === 'select') {
    const found = opts.find(o => String(o.value) === String(val ?? ''));
    return `<span>${esc(found ? found.label : (val ?? '—'))}</span>`;
  }

  const display = (val !== undefined && val !== null && val !== '') ? String(val) : '—';
  return `<span>${esc(display)}</span>`;
}

/**
 * Renderiza una vista declarativa estilo Hoja Documental Vanguard (o Listado si solo se define `schema.list`).
 * @param {HTMLElement} container
 * @param {ViewSchema} schema
 */
export function mountViewSchema(container, schema = {}) {
  if (!container) return null;

  if (schema.list && !schema.sheet) {
    const { list } = schema;
    mountPageView(container, {
      breadcrumb: schema.breadcrumb || null,
      title: schema.title || '',
      subtitle: schema.subtitle || '',
      actions: schema.actions || schema.statusbar?.actions || [],
      kpis: schema.kpis || [],
      contentHtml: `
        <div class="card">
          ${list.filters ? '<div id="ve-schema-filters"></div>' : ''}
          <div id="ve-schema-table"></div>
        </div>
      `,
    });
    if (list.filters) {
      renderFilterBar(container.querySelector('#ve-schema-filters'), list.filters);
    }
    renderDataTable(container.querySelector('#ve-schema-table'), list);
    return { state: schema.state || {} };
  }

  const state = schema.state || { ...(schema.record || {}) };
  const groups = schema.sheet?.groups || [];
  const readonlyGlobal = Boolean(schema.readonly);
  const fieldControllers = [];
  const avatarField = schema.avatarField || '';
  const hasTopHero = Boolean(avatarField || schema.hero);

  const groupsHtml = groups.map((g, gIdx) => `
    <div class="ve-doc-sheet" data-sheet-group="${gIdx}">
      ${gIdx === 0 && hasTopHero ? `
        <div class="ve-doc-sheet-top">
          <div class="ve-doc-sheet-top-main" id="ve-schema-hero-main"></div>
          ${avatarField ? '<div id="ve-schema-avatar"></div>' : ''}
        </div>
      ` : ''}
      ${g.title ? `<h2 class="ve-doc-sheet-title">${esc(g.title)}</h2>` : ''}
      <div class="ve-doc-fields-grid">
        ${(g.fields || []).map((f, fIdx) => {
          const isReadonly = readonlyGlobal || Boolean(f.readonly);
          const fid = `ve-sf-${gIdx}-${fIdx}`;
          const fullCls = f.full ? 've-doc-field-full' : '';
          let ctrlHtml = '';

          if (isReadonly && f.type !== 'custom') {
            ctrlHtml = renderReadonlyFieldHtml(f, state);
          } else if (f.type === 'custom') {
            ctrlHtml = `<div id="${fid}-custom"></div>`;
          } else if (f.widget === 'many2one') {
            ctrlHtml = `<div id="${fid}-combo"></div>`;
          } else if (f.widget === 'tags' || f.type === 'multiselect') {
            ctrlHtml = `<div id="${fid}-ms"></div>`;
          } else if (f.type === 'checkbox') {
            const chk = state[f.name] ? 'checked' : '';
            ctrlHtml = `<label class="checkbox-field"><input type="checkbox" id="${fid}" name="${esc(f.name)}" ${chk} /></label>`;
          } else if (f.type === 'textarea') {
            ctrlHtml = `<textarea id="${fid}" name="${esc(f.name)}" rows="${Number(f.rows || 3)}" placeholder="${esc(f.placeholder || '')}">${esc(state[f.name] ?? '')}</textarea>`;
          } else if (f.type === 'select') {
            const opts = typeof f.options === 'function' ? f.options(state) : (f.options || []);
            const cur = String(state[f.name] ?? '');
            ctrlHtml = `
              <select id="${fid}" name="${esc(f.name)}" ${f.required ? 'required' : ''}>
                ${opts.map(o => `<option value="${esc(o.value)}" ${String(o.value) === cur ? 'selected' : ''}>${esc(o.label)}</option>`).join('')}
              </select>
            `;
          } else {
            const t = f.type || 'text';
            const attrs = [
              `id="${fid}"`,
              `type="${esc(t)}"`,
              `name="${esc(f.name)}"`,
              `value="${esc(state[f.name] ?? '')}"`,
              f.placeholder ? `placeholder="${esc(f.placeholder)}"` : '',
              f.required ? 'required' : '',
              f.step !== undefined ? `step="${esc(f.step)}"` : '',
              f.min !== undefined ? `min="${esc(f.min)}"` : '',
              f.max !== undefined ? `max="${esc(f.max)}"` : '',
            ].filter(Boolean).join(' ');
            ctrlHtml = `<input ${attrs} />`;
          }

          return `
            <div class="ve-doc-field ${fullCls}">
              <label class="ve-doc-field-label" for="${fid}">${esc(f.label)}${f.required && !isReadonly ? ' *' : ''}</label>
              <div class="ve-doc-field-ctrl">${ctrlHtml}</div>
            </div>
          `;
        }).join('')}
      </div>
    </div>
  `).join('');

  const footerHtml = schema.totalsSlot || schema.sheet?.footerHtml || '';
  const baseMainHtml = groups.length > 0
    ? groupsHtml
    : (hasTopHero ? `
      <div class="ve-doc-sheet">
        <div class="ve-doc-sheet-top">
          <div class="ve-doc-sheet-top-main" id="ve-schema-hero-main"></div>
          ${avatarField ? '<div id="ve-schema-avatar"></div>' : ''}
        </div>
      </div>
    ` : '');
  const mainHtml = `${baseMainHtml}${footerHtml ? `<div id="ve-schema-footer-slot">${footerHtml}</div>` : (typeof schema.sheet?.renderFooter === 'function' ? '<div id="ve-schema-footer-slot"></div>' : '')}`;

  const rawActions = schema.statusbar?.actions || schema.actions || [];
  const resolvedActions = rawActions.filter(a => (
    typeof a?.visible === 'function' ? Boolean(a.visible(state, schema.record)) : true
  ));

  const resolvedTabs = (schema.sheet?.tabs || []).map(t => ({
    ...t,
    onMount: t?.onMount || t?.render || (typeof t?.customRender === 'function' ? (el) => t.customRender(el, state) : undefined),
  }));

  let avatarCtrl = null;

  mountDetailView(container, {
    breadcrumb: schema.breadcrumb || null,
    title: schema.title || '',
    subtitle: schema.subtitle || '',
    badge: schema.badge || null,
    actions: resolvedActions,
    steps: schema.statusbar?.steps || schema.steps || [],
    currentStep: schema.statusbar?.currentStep ?? schema.currentStep ?? '',
    smartButtons: schema.smartButtons || [],
    kpis: schema.kpis || [],
    mainHtml,
    tabs: resolvedTabs,
    defaultTab: schema.defaultTab || null,
    meta: schema.meta || null,
    onAfterMount: (rootEl) => {
      if (typeof schema.sheet?.renderFooter === 'function') {
        schema.sheet.renderFooter(rootEl.querySelector('#ve-schema-footer-slot'), state);
      }
      if (avatarField) {
        const avatarHost = rootEl.querySelector('#ve-schema-avatar');
        const fallback = typeof schema.avatarFallback === 'function'
          ? schema.avatarFallback(state)
          : (schema.avatarFallback || state.nombre || schema.title || '');
        avatarCtrl = mountAvatarUploader(avatarHost, {
          currentUrl: state[avatarField] || '',
          fallbackText: fallback,
          readonly: readonlyGlobal,
          onUploaded: (url) => {
            state[avatarField] = url;
            schema.onAvatarChange?.(url, state);
          },
        });
      }

      if (typeof schema.hero?.render === 'function') {
        schema.hero.render(rootEl.querySelector('#ve-schema-hero-main'), state, {
          readonly: readonlyGlobal,
          avatarCtrl,
        });
      }

      groups.forEach((g, gIdx) => {
        (g.fields || []).forEach((f, fIdx) => {
          const isReadonly = readonlyGlobal || Boolean(f.readonly);
          const fid = `ve-sf-${gIdx}-${fIdx}`;

          if (f.type === 'custom' && typeof f.render === 'function') {
            f.render(rootEl.querySelector(`#${fid}-custom`), state, { readonly: isReadonly });
            return;
          }
          if (isReadonly) return;

          if (f.widget === 'many2one') {
            const opts = typeof f.options === 'function' ? f.options(state) : (f.options || []);
            const ctrl = mountCombobox(rootEl.querySelector(`#${fid}-combo`), {
              name: f.name,
              value: state[f.name] !== undefined && state[f.name] !== null ? String(state[f.name]) : '',
              items: opts.map(o => ({ value: String(o.value), label: o.label, sublabel: o.sublabel || '', raw: o.raw })),
              placeholder: f.placeholder || 'Buscar...',
              required: Boolean(f.required),
              allowFreeText: Boolean(f.allowFreeText),
              detailRoute: f.detailRoute || (f.relation ? `/${f.relation}/:id` : undefined),
              getDetailUrl: f.getDetailUrl,
              onCreate: f.onCreate,
              onSelect: (it) => {
                state[f.name] = it ? it.value : '';
                f.onChange?.(state[f.name], it, state);
              },
            });
            fieldControllers.push(ctrl);
            return;
          }

          if (f.widget === 'tags' || f.type === 'multiselect') {
            const opts = typeof f.options === 'function' ? f.options(state) : (f.options || []);
            const ctrl = mountMultiSelect(rootEl.querySelector(`#${fid}-ms`), {
              values: Array.isArray(state[f.name]) ? state[f.name] : [],
              items: opts.map(o => ({ value: String(o.value), label: o.label })),
              placeholder: f.placeholder || 'Seleccionar...',
              onChange: (vals) => {
                state[f.name] = vals;
                f.onChange?.(vals, state);
              },
            });
            fieldControllers.push(ctrl);
            return;
          }

          const el = rootEl.querySelector(`#${fid}`);
          if (!el) return;
          el.addEventListener('change', () => {
            if (f.type === 'checkbox') state[f.name] = el.checked;
            else if (f.type === 'number') state[f.name] = el.value === '' ? '' : Number(el.value);
            else state[f.name] = el.value;
            f.onChange?.(state[f.name], state);
          });
          if (f.type !== 'checkbox' && f.type !== 'select') {
            el.addEventListener('input', () => {
              state[f.name] = f.type === 'number' ? (el.value === '' ? '' : Number(el.value)) : el.value;
            });
          }
        });
      });

      schema.onAfterMount?.(rootEl, state);
    },
  });

  return {
    state,
    getValues: () => ({ ...state }),
  };
}
