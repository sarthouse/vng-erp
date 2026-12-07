import { formatDocumento, PROVINCIAS_AR, getJurisdiccionByProvincia } from '../../../lib/format.js';
import { api, toast } from '../../../lib/api.js';
import { showFormModal } from '../../../lib/engine/modalEngine.js';

export function quickCreateContacto(nombre, {
  labelTipo = 'Contacto',
  es_cliente = false,
  es_proveedor = false,
  es_taller = false,
  defaultCondIva = 'Responsable Inscripto',
} = {}) {
  return showFormModal({
    title: `Nuevo ${labelTipo}`,
    submitText: `Crear ${labelTipo}`,
    initialState: {
      nombre: nombre || '',
      razon_social: '',
      tipo_documento: 'CUIT',
      cuit: '',
      condicion_iva: defaultCondIva,
      telefono: '',
      email: '',
      direccion: '',
      localidad: '',
      provincia: '',
      codigo_postal: '',
      pais: 'Argentina',
    },
    fields: [
      { name: 'nombre', label: 'Nombre / Fantasía', type: 'text', required: true },
      { name: 'razon_social', label: 'Razón Social', type: 'text', placeholder: 'Opcional' },
      {
        name: 'tipo_documento',
        label: 'Tipo Documento',
        type: 'select',
        searchable: false,
        options: [
          { value: 'CUIT', label: 'CUIT' },
          { value: 'CUIL', label: 'CUIL' },
          { value: 'DNI', label: 'DNI' },
          { value: 'CDI', label: 'CDI' },
          { value: 'Pasaporte', label: 'Pasaporte' },
          { value: 'Otro', label: 'Otro' },
        ],
      },
      { name: 'cuit', label: 'Nº Documento', type: 'text', placeholder: '20-12345678-9' },
      {
        name: 'condicion_iva',
        label: 'Condición IVA',
        type: 'select',
        searchable: false,
        options: [
          { value: 'Responsable Inscripto', label: 'Responsable Inscripto' },
          { value: 'Monotributo', label: 'Monotributo' },
          { value: 'Exento', label: 'Exento' },
          { value: 'Consumidor Final', label: 'Consumidor Final' },
        ],
      },
      { name: 'telefono', label: 'Teléfono', type: 'text', placeholder: 'Opcional' },
      { name: 'email', label: 'Email', type: 'email', placeholder: 'Opcional' },
      { name: 'direccion', label: 'Dirección', type: 'text', placeholder: 'Opcional', full: true },
      { name: 'localidad', label: 'Localidad', type: 'text', placeholder: 'Opcional' },
      {
        name: 'provincia',
        label: 'Provincia',
        type: 'select',
        options: [
          { value: '', label: '-- Seleccionar --' },
          ...PROVINCIAS_AR.map(p => ({ value: p, label: p })),
        ],
      },
      { name: 'codigo_postal', label: 'Código Postal', type: 'text', placeholder: 'Opcional' },
      { name: 'pais', label: 'País', type: 'text', placeholder: 'Argentina' },
    ],
    onSubmit: async (data) => {
      const nom = String(data.nombre || '').trim();
      if (!nom) return false;
      try {
        const tipoDoc = String(data.tipo_documento || 'CUIT');
        const payload = {
          nombre: nom,
          razon_social: String(data.razon_social || '').trim(),
          tipo_documento: tipoDoc,
          cuit: formatDocumento(data.cuit, tipoDoc),
          condicion_iva: String(data.condicion_iva || defaultCondIva),
          telefono: String(data.telefono || '').trim(),
          email: String(data.email || '').trim(),
          direccion: String(data.direccion || '').trim(),
          localidad: String(data.localidad || '').trim(),
          provincia: String(data.provincia || '').trim(),
          jurisdiccion_codigo: getJurisdiccionByProvincia(data.provincia)?.codigo || '',
          codigo_postal: String(data.codigo_postal || '').trim(),
          pais: String(data.pais || '').trim() || 'Argentina',
          es_cliente: Boolean(es_cliente),
          es_proveedor: Boolean(es_proveedor),
          es_taller: Boolean(es_taller),
        };
        const res = await api('/api/contactos', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        toast(`${labelTipo} "${nom}" creado`);
        return {
          value: String(res.id),
          label: nom,
          raw: {
            id: res.id,
            ...payload,
            es_cliente: es_cliente ? 1 : 0,
            es_proveedor: es_proveedor ? 1 : 0,
            es_taller: es_taller ? 1 : 0,
          },
        };
      } catch (err) {
        toast(err.message, true);
        throw err;
      }
    },
  });
}

export function quickCreateProveedor(nombre, { es_taller = false } = {}) {
  return quickCreateContacto(nombre, {
    labelTipo: es_taller ? 'Destinatario / Taller' : 'Proveedor',
    es_proveedor: true,
    es_taller,
    defaultCondIva: 'Responsable Inscripto',
  });
}

export function quickCreateCliente(nombre) {
  return quickCreateContacto(nombre, {
    labelTipo: 'Cliente',
    es_cliente: true,
    defaultCondIva: 'Consumidor Final',
  });
}
