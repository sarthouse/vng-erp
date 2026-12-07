import { api, toast } from '../../../lib/api.js';
import { showFormModal } from '../../../lib/engine/modalEngine.js';

export function toProductoOption(p) {
  if (!p) return null;
  const sku = p.sku || p.codigo || '';
  const ean = p.codigo_barras || '';
  const subParts = [];
  if (sku) subParts.push(`SKU: ${sku}`);
  if (ean) subParts.push(`Cód. Barras: ${ean}`);
  if (p.categoria) subParts.push(p.categoria);
  return {
    value: String(p.id),
    label: p.nombre || '',
    sublabel: subParts.join(' · '),
    searchText: [p.nombre, sku, ean, p.plantilla_codigo, p.plantilla_nombre, p.proveedor_nombre].filter(Boolean).join(' '),
    raw: p,
  };
}

export async function quickCreateCategoria(nombre) {
  try {
    const res = await api('/api/categorias', {
      method: 'POST',
      body: JSON.stringify({ nombre }),
    });
    const item = { id: res.id, nombre };
    toast(`Categoría "${nombre}" creada`);
    return { value: nombre, label: nombre, raw: item };
  } catch (err) {
    toast(err.message, true);
    return null;
  }
}

export async function quickCreateProducto(nombre, { se_fabrica = false, se_compra = true, se_vende = true, udm = 'unidades' } = {}) {
  let categorias = [];
  let unidades = [];
  try {
    const cfg = await api('/api/config');
    categorias = cfg?.categorias || [];
    unidades = cfg?.unidades || [];
  } catch { /* fallback to defaults */ }

  const catOptions = categorias.length
    ? categorias.map(c => ({ value: c.nombre, label: c.nombre }))
    : [{ value: 'Otros insumos', label: 'Otros insumos' }];
  const udmList = unidades.length ? unidades.map(u => u.nombre) : [udm || 'unidades'];
  if (udm && !udmList.includes(udm)) udmList.unshift(udm);

  return showFormModal({
    title: 'Nuevo Producto',
    submitText: 'Crear Producto',
    initialState: {
      nombre: nombre || '',
      codigo: '',
      tipo: 'almacenable',
      categoria: catOptions[0].value,
      udm: udm || udmList[0],
      costo: '0',
      precio: '0',
      se_compra: Boolean(se_compra),
      se_vende: Boolean(se_vende),
      se_fabrica: Boolean(se_fabrica),
    },
    fields: [
      { name: 'nombre', label: 'Nombre', type: 'text', required: true },
      { name: 'codigo', label: 'Código / SKU', type: 'text', placeholder: 'Opcional' },
      {
        name: 'tipo',
        label: 'Tipo',
        type: 'select',
        searchable: false,
        options: [
          { value: 'almacenable', label: 'Almacenable' },
          { value: 'consumible', label: 'Consumible' },
          { value: 'servicio', label: 'Servicio' },
        ],
      },
      { name: 'categoria', label: 'Categoría', type: 'select', searchable: false, options: catOptions },
      {
        name: 'udm',
        label: 'Unidad de Medida',
        type: 'select',
        required: true,
        searchable: false,
        options: udmList.map(u => ({ value: u, label: u })),
      },
      { name: 'costo', label: 'Costo (Compra)', type: 'number', step: '0.01', min: '0' },
      { name: 'precio', label: 'Precio (Venta)', type: 'number', step: '0.01', min: '0' },
      { name: 'se_compra', label: 'Se compra', type: 'checkbox' },
      { name: 'se_vende', label: 'Se vende', type: 'checkbox' },
      { name: 'se_fabrica', label: 'Se fabrica', type: 'checkbox' },
    ],
    onSubmit: async (data) => {
      const nom = String(data.nombre || '').trim();
      if (!nom) return false;
      const udmSel = String(data.udm || udm || 'unidades');
      try {
        const res = await api('/api/plantillas', {
          method: 'POST',
          body: JSON.stringify({
            nombre: nom,
            codigo: String(data.codigo || '').trim(),
            tipo: String(data.tipo || 'almacenable'),
            categoria: String(data.categoria || ''),
            udm: udmSel,
            costo: Number(data.costo) || 0,
            precio: Number(data.precio) || 0,
            se_fabrica: data.se_fabrica ? 1 : 0,
            se_compra: data.se_compra ? 1 : 0,
            se_vende: data.se_vende ? 1 : 0,
          }),
        });
        const prods = await api(`/api/productos?plantilla_id=${res.id}`);
        const prod = prods[0];
        if (!prod) return null;
        toast(`Producto "${nom}" creado`);
        return { value: String(prod.id), label: prod.nombre, sublabel: prod.codigo || prod.udm, raw: prod };
      } catch (err) {
        toast(err.message, true);
        throw err;
      }
    },
  });
}
