import { api, toast } from '../../../lib/api.js';
import { esc } from '../../../lib/format.js';
import { mountCombobox } from '../../../lib/autocomplete.js';
import { toProductoOption } from './quickCreateProducto.js';
import { createModal } from '../../../lib/engine/index.js';

/**
 * Abre el Asistente de Ajustes de Stock y Carga Inicial (canalizado vía OperacionStockService tipo 'ajuste').
 * @param {Object} [opts]
 * @param {number|string} [opts.productoId]
 * @param {number|string} [opts.plantillaId]
 * @param {number|string} [opts.ubicacionId]
 * @param {Function} [opts.onSaved]
 */
export async function openAjusteStockModal({ productoId = null, plantillaId = null, ubicacionId = null, onSaved = null } = {}) {
  const [productosAll, ubicacionesAll] = await Promise.all([
    api('/api/productos'),
    api('/api/ubicaciones').catch(() => []),
  ]);

  const productosFiltrados = (productosAll || []).filter(p => (
    p.tipo !== 'servicio'
    && Number(p.activo) !== 0
    && (!plantillaId || Number(p.plantilla_id) === Number(plantillaId))
  ));
  const ubicaciones = (ubicacionesAll || []).filter(u => (u.tipo === 'interna' || u.tipo === 'dedicada') && Number(u.activa) !== 0);

  let selectedProd = productosFiltrados.find(p => Number(p.id) === Number(productoId)) || (productosFiltrados.length === 1 ? productosFiltrados[0] : null);
  let lotesCache = [];

  const modal = createModal({
    title: 'Asistente de Ajuste de Stock / Carga Inicial',
    size: 'md',
    bodyHtml: `
      <form id="form-ajuste-stock" class="form-grid">
        <div class="full">
          <span class="field-title">Producto / Variante *</span>
          <div id="aju-prod-combo"></div>
        </div>
        <label>
          <span>Ubicación / Depósito *</span>
          <select name="ubicacion_id" id="aju-ubic" required>
            ${ubicaciones.map(u => `<option value="${u.id}" ${Number(ubicacionId || 0) === Number(u.id) || (!ubicacionId && u.es_default) ? 'selected' : ''}>${esc(u.codigo)} · ${esc(u.nombre)}</option>`).join('')}
          </select>
        </label>
        <label>
          <span>Tipo de Ajuste *</span>
          <select name="direccion" id="aju-dir">
            <option value="+">+ Ingreso / Carga Inicial</option>
            <option value="-">- Egreso / Merma / Corrección</option>
          </select>
        </label>
        <label>
          <span>Cantidad *</span>
          <input type="number" name="cantidad" id="aju-qty" step="0.01" min="0.0001" required placeholder="Ej: 10" />
        </label>
        <label>
          <span>Estado al Guardar</span>
          <select name="estado" id="aju-estado">
            <option value="Confirmado">Confirmado (aplicar ahora)</option>
            <option value="Borrador">Borrador (revisar luego)</option>
          </select>
        </label>
        <div id="aju-lote-wrap" class="full form-row-2 hidden">
          <label>
            <span>Lote <span id="aju-lote-req">*</span></span>
            <input type="text" name="lote" id="aju-lote" list="aju-lote-list" placeholder="Código de lote..." />
            <datalist id="aju-lote-list"></datalist>
          </label>
          <label>
            <span>Vencimiento Lote (opcional)</span>
            <input type="date" name="fecha_vencimiento" id="aju-vto" />
          </label>
        </div>
        <label class="full">
          <span>Motivo del Ajuste *</span>
          <input type="text" name="motivo" id="aju-motivo" required placeholder="Ej: Carga inicial de inventario, Conteo físico, Merma..." />
        </label>
      </form>
    `,
    footerHtml: `
      <button type="button" class="btn" data-ve-cancel>Cancelar</button>
      <button type="button" class="btn btn-primary" id="btn-aju-submit">Registrar Ajuste</button>
    `,
  });

  const modalEl = modal.el;
  const loteWrap = modalEl.querySelector('#aju-lote-wrap');
  const loteInp = modalEl.querySelector('#aju-lote');
  const loteList = modalEl.querySelector('#aju-lote-list');

  const syncLoteVisibility = async () => {
    const req = Number(selectedProd?.requiere_lote) === 1;
    loteWrap.classList.toggle('hidden', !req);
    loteInp.required = req;
    if (req && selectedProd?.id) {
      lotesCache = await api(`/api/lotes?producto_id=${selectedProd.id}`).catch(() => []);
      loteList.innerHTML = (lotesCache || []).map(l => `<option value="${esc(l.codigo)}"></option>`).join('');
    } else {
      lotesCache = [];
      loteList.innerHTML = '';
    }
  };

  mountCombobox(modalEl.querySelector('#aju-prod-combo'), {
    value: selectedProd ? String(selectedProd.id) : '',
    placeholder: 'Buscar producto por nombre o SKU...',
    required: true,
    items: productosFiltrados.map(toProductoOption),
    onSelect: async (it) => {
      selectedProd = it?.raw || null;
      await syncLoteVisibility();
    },
  });

  await syncLoteVisibility();

  const submitBtn = modalEl.querySelector('#btn-aju-submit');
  submitBtn?.addEventListener('click', async () => {
    const form = modalEl.querySelector('#form-ajuste-stock');
    if (!selectedProd?.id) {
      toast('Seleccioná un producto válido', true);
      return;
    }
    if (!form.reportValidity()) return;

    const fd = new FormData(form);
    const qty = Number(fd.get('cantidad') || 0);
    const motivo = String(fd.get('motivo') || '').trim();
    const lote = String(fd.get('lote') || '').trim();
    const fechaVto = String(fd.get('fecha_vencimiento') || '').trim();

    if (qty <= 0) {
      toast('La cantidad debe ser mayor a 0', true);
      return;
    }
    if (!motivo) {
      toast('El motivo es obligatorio', true);
      return;
    }
    if (Number(selectedProd.requiere_lote) === 1 && !lote) {
      toast('Este producto requiere especificar un lote', true);
      return;
    }

    submitBtn.disabled = true;
    try {
      await api('/api/operaciones-stock', {
        method: 'POST',
        body: JSON.stringify({
          tipo: 'ajuste',
          ubicacion_id: Number(fd.get('ubicacion_id')),
          direccion: String(fd.get('direccion') || '+'),
          motivo,
          estado: String(fd.get('estado') || 'Confirmado'),
          lineas: [{
            producto_id: Number(selectedProd.id),
            cantidad: qty,
            udm: selectedProd.udm || 'unidades',
            lote,
            fecha_vencimiento: fechaVto,
          }],
        }),
      });
      toast('Ajuste de stock registrado');
      modal.close(true);
      if (typeof onSaved === 'function') await onSaved();
    } catch (err) {
      toast(err.message, true);
      submitBtn.disabled = false;
    }
  });
}
