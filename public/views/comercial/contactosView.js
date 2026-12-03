import { api, toast } from '../../lib/api.js';
import { esc, fmtMoney, formatDocumento, renderActionBtn } from '../../lib/format.js';
import { navigate } from '../../router.js';
import { renderKpiStrip, renderFilterBar, renderDataTable, mountViewSchema, mountFormFields, showConfirmModal } from '../../lib/engine/index.js';
import { printCuentaCorriente, buildCuentaCorrienteMovimientos } from '../../lib/print/index.js';
import { fetchCustomFieldDefs } from '../../lib/customFieldsHelper.js';
import { JURISDICCIONES_AR } from '../../lib/jurisdicciones.js';

function buildContactoFormConfig({ contacto = null, terminosPago = [], metodosPago = [], listasPrecios = [], contactoCfDefs = [] } = {}) {
  const c = contacto || {};
  const isEdit = Boolean(c.id);
  const customInitial = {};
  for (const def of contactoCfDefs || []) {
    const val = c.custom_fields?.[def.clave];
    customInitial[`cf__${def.clave}`] = def.tipo === 'boolean' ? Boolean(val) : (val ?? '');
  }

  const initialState = {
    tipo_persona: c.tipo_persona || ((c.razon_social || c.tipo_documento === 'CUIT') ? 'empresa' : 'persona'),
    imagen_url: c.imagen_url || '',
    es_cliente: isEdit ? Boolean(c.es_cliente) : true,
    es_proveedor: Boolean(c.es_proveedor),
    es_taller: Boolean(c.es_taller),
    nombre: c.nombre || '',
    razon_social: c.razon_social || '',
    tipo_documento: c.tipo_documento || 'CUIT',
    cuit: c.cuit || '',
    condicion_iva: c.condicion_iva || 'Consumidor Final',
    telefono: c.telefono || '',
    email: c.email || '',
    direccion: c.direccion || c.direccion_fiscal || '',
    localidad: c.localidad || '',
    provincia: c.provincia || '',
    codigo_postal: c.codigo_postal || '',
    banco: c.banco || '',
    cbu_cvu: c.cbu_cvu || '',
    alias: c.alias || '',
    termino_pago_id: c.termino_pago_id ? String(c.termino_pago_id) : '',
    termino_pago_compra_id: c.termino_pago_compra_id ? String(c.termino_pago_compra_id) : '',
    metodo_pago_id: c.metodo_pago_id ? String(c.metodo_pago_id) : '',
    lista_precio_id: c.lista_precio_id ? String(c.lista_precio_id) : '',
    iibb_numero: c.iibb_numero || '',
    regimen_iibb: c.regimen_iibb || '',
    limite_credito: Number(c.limite_credito || 0),
    exento_retenciones_vto: c.exento_retenciones_vto || '',
    exento_retenciones: Boolean(c.exento_retenciones),
    observaciones: c.observaciones || '',
    ...customInitial,
  };

  const fields = [
    { name: 'es_cliente', label: 'Es Cliente', type: 'checkbox' },
    { name: 'es_proveedor', label: 'Es Proveedor', type: 'checkbox' },
    { name: 'es_taller', label: 'Es Taller Productivo', type: 'checkbox' },
    { name: 'nombre', label: 'Nombre', type: 'text', required: true },
    { name: 'razon_social', label: 'Razón Social', type: 'text' },
    {
      name: 'tipo_documento',
      label: 'Tipo Documento',
      type: 'select',
      options: ['CUIT', 'CUIL', 'DNI', 'CDI', 'Pasaporte', 'Otro'].map(v => ({ value: v, label: v })),
    },
    { name: 'cuit', label: 'Nº Documento', type: 'text' },
    {
      name: 'condicion_iva',
      label: 'Condición IVA',
      type: 'select',
      options: ['Consumidor Final', 'Responsable Inscripto', 'Monotributo', 'Exento'].map(v => ({ value: v, label: v })),
    },
    { name: 'telefono', label: 'Teléfono', type: 'text' },
    { name: 'email', label: 'Email', type: 'email' },
    { name: 'direccion', label: 'Dirección', type: 'text' },
    { name: 'localidad', label: 'Localidad', type: 'text' },
    {
      name: 'provincia',
      label: 'Provincia',
      type: 'select',
      options: [{ value: '', label: '-- Seleccionar --' }, ...JURISDICCIONES_AR.map(j => ({ value: j.nombre, label: j.nombre }))],
    },
    { name: 'codigo_postal', label: 'Código Postal (CP)', type: 'text' },
    { name: 'banco', label: 'Banco', type: 'text' },
    { name: 'cbu_cvu', label: 'CBU / CVU', type: 'text' },
    { name: 'alias', label: 'Alias', type: 'text' },
    {
      name: 'termino_pago_id',
      label: 'Término de Pago (Ventas)',
      type: 'select',
      options: [{ value: '', label: '-- Sin definir --' }, ...(terminosPago || []).map(t => ({ value: String(t.id), label: `${t.nombre} (${t.dias} días)` }))],
    },
    {
      name: 'termino_pago_compra_id',
      label: 'Término de Pago (Compras)',
      type: 'select',
      options: [{ value: '', label: '-- Igual a Ventas --' }, ...(terminosPago || []).map(t => ({ value: String(t.id), label: `${t.nombre} (${t.dias} días)` }))],
    },
    {
      name: 'metodo_pago_id',
      label: 'Método de Pago Preferido',
      type: 'select',
      options: [{ value: '', label: '-- Sin definir --' }, ...(metodosPago || []).map(m => ({ value: String(m.id), label: m.nombre }))],
    },
    {
      name: 'lista_precio_id',
      label: 'Lista de Precios Asignada',
      type: 'select',
      options: [{ value: '', label: '-- Lista por defecto --' }, ...(listasPrecios || []).map(l => ({ value: String(l.id), label: l.nombre }))],
    },
    { name: 'iibb_numero', label: 'N.º Inscripción IIBB', type: 'text', placeholder: 'Ej: 901-123456-7' },
    {
      name: 'regimen_iibb',
      label: 'Régimen IIBB',
      type: 'select',
      options: [
        { value: '', label: '-- Sin especificar --' },
        { value: 'local', label: 'Contribuyente Local' },
        { value: 'convenio_multilateral', label: 'Convenio Multilateral' },
        { value: 'simplificado', label: 'Régimen Simplificado' },
        { value: 'exento', label: 'Exento' },
      ],
    },
    { name: 'limite_credito', label: 'Límite de Crédito', type: 'number', step: '0.01', min: '0' },
    { name: 'exento_retenciones_vto', label: 'Vto. Certificado No Retención', type: 'date' },
    { name: 'exento_retenciones', label: 'Exento de Retenciones', type: 'checkbox' },
    { name: 'observaciones', label: 'Observaciones', type: 'text', full: true },
    ...(contactoCfDefs || []).map(def => ({
      name: `cf__${def.clave}`,
      label: def.etiqueta || def.clave,
      type: def.tipo === 'boolean' ? 'checkbox' : (def.tipo === 'numero' ? 'number' : (def.tipo === 'fecha' ? 'date' : 'text')),
      required: Boolean(def.requerido),
    })),
  ];

  const toPayload = (data) => {
    const tipoDoc = data.tipo_documento || 'CUIT';
    const custom_fields = {};
    for (const def of contactoCfDefs || []) {
      custom_fields[def.clave] = data[`cf__${def.clave}`];
    }
    return {
      nombre: data.nombre,
      razon_social: data.razon_social,
      tipo_documento: tipoDoc,
      cuit: formatDocumento(data.cuit, tipoDoc),
      condicion_iva: data.condicion_iva,
      telefono: data.telefono,
      email: data.email,
      direccion: data.direccion,
      direccion_fiscal: data.direccion,
      localidad: data.localidad,
      provincia: data.provincia,
      codigo_postal: data.codigo_postal || '',
      banco: data.banco,
      cbu_cvu: data.cbu_cvu,
      alias: data.alias,
      termino_pago_id: data.termino_pago_id ? Number(data.termino_pago_id) : null,
      termino_pago_compra_id: data.termino_pago_compra_id ? Number(data.termino_pago_compra_id) : null,
      metodo_pago_id: data.metodo_pago_id ? Number(data.metodo_pago_id) : null,
      lista_precio_id: data.lista_precio_id ? Number(data.lista_precio_id) : null,
      iibb_numero: data.iibb_numero || '',
      regimen_iibb: data.regimen_iibb || '',
      limite_credito: Math.max(0, Number(data.limite_credito) || 0),
      exento_retenciones: Boolean(data.exento_retenciones),
      exento_retenciones_vto: data.exento_retenciones_vto || '',
      observaciones: data.observaciones,
      imagen_url: data.imagen_url || '',
      es_proveedor: Boolean(data.es_proveedor),
      es_taller: Boolean(data.es_taller),
      es_cliente: Boolean(data.es_cliente),
      custom_fields,
    };
  };

  return { initialState, fields, toPayload };
}

export async function renderContactosView() {
  const root = document.getElementById('app-view');
  const contactos = await api('/api/contactos');
  let filterRole = 'all';
  let filterSaldo = '';
  let search = '';

  const getFiltered = () => {
    const q = search.trim().toLowerCase();
    return contactos.filter(c => {
      if (filterRole === 'prov' && !c.es_proveedor) return false;
      if (filterRole === 'taller' && !c.es_taller) return false;
      if (filterRole === 'cli' && !c.es_cliente) return false;
      if (filterSaldo === 'con_saldo' && Number(c.saldo_proveedor || 0) <= 0 && Number(c.saldo_cliente || 0) <= 0) return false;
      if (q) {
        const hay = `${c.nombre || ''} ${c.razon_social || ''} ${c.cuit || ''} ${c.localidad || ''} ${c.email || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  };

  root.innerHTML = `
    <div class="page-header">
      <div>
        <h1>Contactos</h1>
        <p class="muted">Modelo unificado de clientes, proveedores y talleres.</p>
      </div>
      <div class="actions">
        <a href="/contactos/nuevo" data-link class="btn btn-primary">+ Nuevo Contacto</a>
      </div>
    </div>

    <div id="con-kpis"></div>

    <div class="card">
      <div id="con-filters"></div>
      <div id="con-table-wrap"></div>
    </div>
  `;

  const totalProvSaldo = contactos.reduce((s, c) => s + (c.es_proveedor ? Number(c.saldo_proveedor || 0) : 0), 0);
  const totalCliSaldo = contactos.reduce((s, c) => s + (c.es_cliente ? Number(c.saldo_cliente || 0) : 0), 0);
  renderKpiStrip(root.querySelector('#con-kpis'), [
    { label: 'Total Contactos', value: String(contactos.length) },
    { label: 'Clientes / Proveedores / Talleres', value: `${contactos.filter(c => c.es_cliente).length} / ${contactos.filter(c => c.es_proveedor).length} / ${contactos.filter(c => c.es_taller).length}` },
    { label: 'Saldo Proveedores', value: fmtMoney(totalProvSaldo), tone: totalProvSaldo > 0 ? 'accent' : 'default' },
    { label: 'Saldo Clientes', value: fmtMoney(totalCliSaldo), tone: totalCliSaldo > 0 ? 'success' : 'default' },
  ]);

  const drawTable = () => {
    const filtered = getFiltered();
    renderDataTable(root.querySelector('#con-table-wrap'), {
      rows: filtered,
      emptyText: 'No hay contactos para mostrar.',
      exportFilename: `contactos_${new Date().toISOString().slice(0, 10)}.csv`,
      bulkActions: [
        {
          id: 'eliminar',
          label: 'Eliminar seleccionados',
          variant: 'danger',
          confirm: (sel) => `¿Eliminar ${sel.length} contacto(s) seleccionado(s)?`,
          onClick: async (sel) => {
            let ok = 0; let errs = 0;
            for (const c of sel) {
              try { await api(`/api/contactos/${c.id}`, { method: 'DELETE' }); ok++; }
              catch { errs++; }
            }
            toast(`${ok} contacto(s) eliminado(s)${errs ? `, ${errs} con error` : ''}`, errs > 0 && ok === 0);
            await renderContactosView();
          },
        },
      ],
      columns: [
        {
          label: 'Nombre',
          render: c => `<a href="/contactos/${c.id}" data-link class="link-primary"><strong>${esc(c.nombre)}</strong></a>${c.razon_social ? `<div class="muted text-2xs">${esc(c.razon_social)}</div>` : ''}`,
        },
        {
          label: 'Roles',
          render: c => `
            <div class="actions sx-e5491b">
              ${c.es_proveedor ? '<span class="badge badge-confirmado">Proveedor</span>' : ''}
              ${c.es_taller ? '<span class="badge badge-parcial">Taller</span>' : ''}
              ${c.es_cliente ? '<span class="badge badge-ok">Cliente</span>' : ''}
            </div>
          `,
        },
        { label: 'Documento', render: c => c.cuit ? `<span class="badge badge-muted">${esc(c.tipo_documento || 'CUIT')}</span> ${esc(c.cuit)}` : '-' },
        { label: 'Cond. IVA', render: c => esc(c.condicion_iva || '-') },
        { label: 'Teléfono / Email', render: c => esc(c.telefono || c.email || '-') },
        { label: 'Saldo Prov.', align: 'right', render: c => c.es_proveedor ? fmtMoney(c.saldo_proveedor) : '—' },
        { label: 'Saldo Cli.', align: 'right', render: c => c.es_cliente ? fmtMoney(c.saldo_cliente) : '—' },
        {
          label: 'Acciones',
          render: c => {
            const sinSaldo = Number(c.saldo_cliente || 0) === 0 && Number(c.saldo_proveedor || 0) === 0;
            return `
              <div class="actions">
                ${renderActionBtn({ icon: 'print', title: 'Imprimir Cuenta Corriente', attrs: { 'data-print-cc': c.id } })}
                ${renderActionBtn({ icon: 'edit', title: 'Ver / Editar contacto', href: `/contactos/${c.id}` })}
                ${sinSaldo ? renderActionBtn({ icon: 'delete', title: 'Eliminar contacto', variant: 'danger', attrs: { 'data-del-con': c.id } }) : ''}
              </div>
            `;
          },
        },
      ],
    });
    root.querySelectorAll('[data-print-cc]').forEach(btn => btn.addEventListener('click', async () => {
      try {
        const data = await api(`/api/contactos/${btn.dataset.printCc}`);
        await printCuentaCorriente(data);
      } catch (err) { toast(err.message, true); }
    }));
    root.querySelectorAll('[data-del-con]').forEach(btn => btn.addEventListener('click', async () => {
      if (!(await showConfirmModal('¿Eliminar este contacto?'))) return;
      try {
        await api(`/api/contactos/${btn.dataset.delCon}`, { method: 'DELETE' });
        toast('Contacto eliminado');
        await renderContactosView();
      } catch (err) { toast(err.message, true); }
    }));
  };

  renderFilterBar(root.querySelector('#con-filters'), {
    searchValue: search,
    searchPlaceholder: 'Buscar nombre, razón social, CUIT o localidad...',
    filters: [
      {
        name: 'rol',
        value: filterRole,
        options: [
          { value: 'all', label: `Todos los roles (${contactos.length})` },
          { value: 'cli', label: 'Clientes' },
          { value: 'prov', label: 'Proveedores' },
          { value: 'taller', label: 'Talleres' },
        ],
      },
      {
        name: 'saldo',
        value: filterSaldo,
        options: [
          { value: '', label: 'Todos los saldos' },
          { value: 'con_saldo', label: 'Con saldo pendiente' },
        ],
      },
    ],
    onChange: (st) => {
      search = st.search;
      filterRole = st.rol || 'all';
      filterSaldo = st.saldo || '';
      drawTable();
    },
  });

  drawTable();
}

export async function renderContactoFormView({ id } = {}) {
  const root = document.getElementById('app-view');
  const isEdit = Boolean(id);
  const [existing, terminosPago, metodosPago, listasPrecios, contactoCfDefs] = await Promise.all([
    isEdit ? api(`/api/contactos/${id}`) : Promise.resolve(null),
    api('/api/terminos-pago?solo_activos=1').catch(() => []),
    api('/api/metodos-pago?solo_activos=1').catch(() => []),
    api('/api/listas-precios?solo_activos=1').catch(() => []),
    fetchCustomFieldDefs('contactos'),
  ]);
  const c = existing?.contacto || null;
  if (isEdit && !c) {
    root.innerHTML = '<div class="empty-state">Contacto no encontrado.</div>';
    return;
  }

  const { initialState, fields, toPayload } = buildContactoFormConfig({
    contacto: c,
    terminosPago,
    metodosPago,
    listasPrecios,
    contactoCfDefs,
  });
  const state = { ...initialState };

  const saveContacto = async () => {
    if (!String(state.nombre || '').trim()) {
      toast('El nombre del contacto es obligatorio', true);
      return;
    }
    const payload = toPayload(state);
    try {
      if (isEdit) {
        await api(`/api/contactos/${id}`, { method: 'PUT', body: JSON.stringify(payload) });
        toast('Contacto actualizado');
        await renderContactoFormView({ id });
      } else {
        const res = await api('/api/contactos', { method: 'POST', body: JSON.stringify(payload) });
        toast('Contacto creado');
        navigate(`/contactos/${res.id}`);
      }
    } catch (err) {
      toast(err.message, true);
    }
  };

  const facturacionFieldNames = new Set([
    'banco', 'cbu_cvu', 'alias',
    'termino_pago_id', 'termino_pago_compra_id', 'metodo_pago_id', 'lista_precio_id',
    'iibb_numero', 'regimen_iibb', 'limite_credito',
    'exento_retenciones_vto', 'exento_retenciones', 'observaciones',
  ]);
  const facturacionFields = fields.filter(f => facturacionFieldNames.has(f.name) || f.name.startsWith('cf__'));

  const syncHeaderDomFromState = () => {
    const setVal = (sel, v) => { const el = root.querySelector(sel); if (el) el.value = v ?? ''; };
    setVal('#con-hero-nombre', state.nombre);
    setVal('#con-dom-dir', state.direccion);
    setVal('#con-dom-loc', state.localidad);
    setVal('#con-dom-prov', state.provincia);
    setVal('#con-dom-cp', state.codigo_postal);
    setVal('#con-doc-tipo', state.tipo_documento);
    setVal('#con-doc-nro', state.cuit);
    setVal('select[name="condicion_iva"]', state.condicion_iva);
    setVal('input[name="razon_social"]', state.razon_social);
  };

  const tabs = [
    ...(isEdit ? [
      { id: 'cc', label: 'Cuenta Corriente', html: '<div id="con-cc-section"></div>' },
      { id: 'imputaciones', label: 'Imputaciones', html: '<div id="con-imputaciones-section"></div>' },
    ] : []),
    {
      id: 'facturacion',
      label: 'Facturación y Bancos',
      html: '<div class="card"><div class="card-body"><div id="con-facturacion-fields" class="form-grid"></div></div></div>',
    },
  ];

  mountViewSchema(root, {
    entity: 'contactos',
    breadcrumb: { label: 'Contactos', href: '/contactos' },
    title: isEdit ? c.nombre : 'Nuevo Contacto',
    subtitle: isEdit ? [c.es_cliente ? 'Cliente' : '', c.es_proveedor ? 'Proveedor' : '', c.es_taller ? 'Taller' : ''].filter(Boolean).join(' · ') : 'Alta de cliente, proveedor o taller',
    kpis: [],
    avatarField: 'imagen_url',
    avatarFallback: (st) => st.nombre || 'Contacto',
    hero: {
      render: (host, st, { avatarCtrl }) => {
        host.innerHTML = `
          <div class="ve-hero-tipo-group" role="group" aria-label="Tipo de contacto">
            <button type="button" class="ve-hero-tipo-btn ${st.tipo_persona === 'persona' ? 'active' : ''}" data-tipo="persona">Persona Física</button>
            <button type="button" class="ve-hero-tipo-btn ${st.tipo_persona === 'empresa' ? 'active' : ''}" data-tipo="empresa">Empresa</button>
          </div>
          <input type="text" id="con-hero-nombre" class="ve-hero-title-input" value="${esc(st.nombre)}" placeholder="Nombre o Razón Comercial *" required />
        `;
        const nombreInput = host.querySelector('#con-hero-nombre');
        nombreInput?.addEventListener('input', () => {
          st.nombre = nombreInput.value;
          avatarCtrl?.setFallbackText(st.nombre || 'Contacto');
        });
        host.querySelectorAll('.ve-hero-tipo-btn').forEach(btn => {
          btn.addEventListener('click', () => {
            st.tipo_persona = btn.dataset.tipo;
            host.querySelectorAll('.ve-hero-tipo-btn').forEach(b => b.classList.toggle('active', b === btn));
            if (st.tipo_persona === 'persona' && !String(st.cuit || '').trim()) {
              st.tipo_documento = 'DNI';
              syncHeaderDomFromState();
            } else if (st.tipo_persona === 'empresa' && !String(st.cuit || '').trim()) {
              st.tipo_documento = 'CUIT';
              syncHeaderDomFromState();
            }
          });
        });
      },
    },
    statusbar: {
      actions: [
        ...(isEdit ? [
          {
            label: 'Actualizar Padrón AFIP',
            id: 'btn-con-padron',
            onClick: async () => {
              const digits = String(state.cuit || '').replace(/\D/g, '');
              if (digits.length !== 11) {
                toast('Ingresá un CUIT de 11 dígitos para consultar el Padrón AFIP', true);
                return;
              }
              try {
                const p = await api(`/api/afip/padron/${digits}`);
                state.tipo_documento = 'CUIT';
                if (p.cuit) state.cuit = p.cuit;
                if (p.razon_social) state.razon_social = p.razon_social;
                if (!String(state.nombre || '').trim() && p.nombre) state.nombre = p.nombre;
                if (p.condicion_iva) state.condicion_iva = p.condicion_iva;
                if (p.direccion) state.direccion = p.direccion;
                if (p.localidad) state.localidad = p.localidad;
                if (p.provincia) state.provincia = p.provincia;
                if (p.codigo_postal) state.codigo_postal = p.codigo_postal;
                syncHeaderDomFromState();
                toast(`Datos obtenidos de Padrón AFIP (${p.condicion_iva})`);
              } catch (err) { toast(err.message, true); }
            },
          },
          { label: 'Imprimir Cta. Cte. / PDF', id: 'btn-con-print-cc', onClick: () => printCuentaCorriente(existing) },
        ] : []),
        { label: isEdit ? 'Guardar Cambios' : 'Crear Contacto', primary: true, onClick: saveContacto },
      ],
    },
    state,
    sheet: {
      groups: [
        {
          fields: [
            {
              name: '_domicilio',
              label: 'Domicilio',
              type: 'custom',
              render: (host, st) => {
                host.innerHTML = `
                  <div class="stack-xs">
                    <input type="text" id="con-dom-dir" value="${esc(st.direccion)}" placeholder="Calle y altura" />
                    <div class="form-row-2">
                      <input type="text" id="con-dom-loc" value="${esc(st.localidad)}" placeholder="Localidad" />
                      <input type="text" id="con-dom-cp" value="${esc(st.codigo_postal)}" placeholder="CP" />
                    </div>
                    <select id="con-dom-prov">
                      <option value="">-- Provincia --</option>
                      ${JURISDICCIONES_AR.map(j => `<option value="${esc(j.nombre)}" ${j.nombre === st.provincia ? 'selected' : ''}>${esc(j.nombre)}</option>`).join('')}
                    </select>
                  </div>
                `;
                host.querySelector('#con-dom-dir')?.addEventListener('input', e => { st.direccion = e.target.value; });
                host.querySelector('#con-dom-loc')?.addEventListener('input', e => { st.localidad = e.target.value; });
                host.querySelector('#con-dom-cp')?.addEventListener('input', e => { st.codigo_postal = e.target.value; });
                host.querySelector('#con-dom-prov')?.addEventListener('change', e => { st.provincia = e.target.value; });
              },
            },
            { name: 'telefono', label: 'Teléfono', type: 'text', placeholder: 'Ej: +54 11 4000-0000' },
            {
              name: '_documento',
              label: 'Identificación',
              type: 'custom',
              render: (host, st) => {
                const tipos = ['CUIT', 'CUIL', 'DNI', 'CDI', 'Pasaporte', 'Otro'];
                host.innerHTML = `
                  <div class="form-row-2">
                    <select id="con-doc-tipo">
                      ${tipos.map(t => `<option value="${t}" ${t === st.tipo_documento ? 'selected' : ''}>${t}</option>`).join('')}
                    </select>
                    <input type="text" id="con-doc-nro" value="${esc(st.cuit)}" placeholder="Número" />
                  </div>
                `;
                host.querySelector('#con-doc-tipo')?.addEventListener('change', e => { st.tipo_documento = e.target.value; });
                host.querySelector('#con-doc-nro')?.addEventListener('input', e => { st.cuit = e.target.value; });
              },
            },
            { name: 'email', label: 'Email', type: 'email', placeholder: 'correo@empresa.com' },
            {
              name: 'condicion_iva',
              label: 'Condición IVA',
              type: 'select',
              options: ['Consumidor Final', 'Responsable Inscripto', 'Monotributo', 'Exento'].map(v => ({ value: v, label: v })),
            },
            { name: 'razon_social', label: 'Razón Social', type: 'text', placeholder: 'Razón social fiscal' },
            {
              name: '_roles',
              label: 'Roles',
              type: 'custom',
              full: true,
              render: (host, st) => {
                host.innerHTML = `
                  <div class="sx-473234">
                    <label class="checkbox-inline nowrap-m0">
                      <input type="checkbox" id="con-rol-cli" ${st.es_cliente ? 'checked' : ''} />
                      <span>Es Cliente</span>
                    </label>
                    <label class="checkbox-inline nowrap-m0">
                      <input type="checkbox" id="con-rol-prov" ${st.es_proveedor ? 'checked' : ''} />
                      <span>Es Proveedor</span>
                    </label>
                    <label class="checkbox-inline nowrap-m0">
                      <input type="checkbox" id="con-rol-taller" ${st.es_taller ? 'checked' : ''} />
                      <span>Es Taller Productivo</span>
                    </label>
                  </div>
                `;
                host.querySelector('#con-rol-cli')?.addEventListener('change', e => { st.es_cliente = e.target.checked; });
                host.querySelector('#con-rol-prov')?.addEventListener('change', e => { st.es_proveedor = e.target.checked; });
                host.querySelector('#con-rol-taller')?.addEventListener('change', e => { st.es_taller = e.target.checked; });
              },
            },
          ],
        },
      ],
      tabs,
    },
    meta: isEdit ? {
      entidadTipo: 'contacto',
      entidadId: id,
      titulo: c.nombre || 'Contacto',
      record: c,
    } : null,
  });

  mountFormFields(root.querySelector('#con-facturacion-fields'), facturacionFields, state);

  if (isEdit && existing) {
    root.querySelector('#btn-con-print-cc')?.addEventListener('click', async () => {
      try {
        await printCuentaCorriente(existing);
      } catch (err) { toast(err.message, true); }
    });

    const { movsCliente, movsProveedor } = buildCuentaCorrienteMovimientos(existing);
    const ccDefs = [
      (c.es_cliente || movsCliente.length > 0) ? { id: 'con-cc-cli', titulo: 'Cuenta Corriente Cliente', movs: movsCliente, saldo: existing.saldo_cliente || 0, saldoLabel: 'Saldo a Cobrar' } : null,
      (c.es_proveedor || c.es_taller || movsProveedor.length > 0) ? { id: 'con-cc-prov', titulo: 'Cuenta Corriente Proveedor', movs: movsProveedor, saldo: existing.saldo_proveedor || 0, saldoLabel: 'Saldo a Pagar' } : null,
    ].filter(Boolean);
    const ccHtml = ccDefs.map(def => `
      <div class="card mb-lg">
        <div class="card-header sx-510ea6">
          <h2 class="m-0">${esc(def.titulo)}</h2>
          <span class="badge ${def.saldo > 0 ? 'badge-parcial' : 'badge-ok'}">${esc(def.saldoLabel)}: <strong>${fmtMoney(def.saldo)}</strong></span>
        </div>
        <div id="${def.id}"></div>
      </div>
    `).join('');
    const ccBox = root.querySelector('#con-cc-section');
    if (ccBox) {
      ccBox.innerHTML = ccHtml;
      for (const def of ccDefs) {
        renderDataTable(ccBox.querySelector(`#${def.id}`), {
          rows: def.movs,
          selectable: false,
          paginate: false,
          emptyText: 'Sin movimientos confirmados.',
          columns: [
            { label: 'Fecha', render: m => esc(m.fecha) },
            { label: 'Comprobante', render: m => esc(m.tipo) },
            { label: 'Número', render: m => `<strong>${esc(m.numero)}</strong>` },
            { label: 'Debe', align: 'right', render: m => m.debe > 0 ? fmtMoney(m.debe) : '—' },
            { label: 'Haber', align: 'right', render: m => m.haber > 0 ? fmtMoney(m.haber) : '—' },
            { label: 'Saldo', align: 'right', render: m => `<strong>${fmtMoney(m.saldo)}</strong>` },
          ],
        });
      }
    }

    const impBox = root.querySelector('#con-imputaciones-section');
    const renderImputacionesBox = async () => {
      if (!impBox) return;
      const dominios = [];
      if (c.es_cliente || movsCliente.length > 0) dominios.push({ dom: 'ventas', label: 'Imputación Ventas (Cobros / NC ↔ Facturas)' });
      if (c.es_proveedor || c.es_taller || movsProveedor.length > 0) dominios.push({ dom: 'compras', label: 'Imputación Compras (Pagos / NC ↔ Facturas)' });
      if (!dominios.length) return;

      const blocks = await Promise.all(dominios.map(async ({ dom, label }) => {
        const est = await api(`/api/tesoreria/imputaciones/estado-cuenta?contacto_id=${c.id}&dominio=${dom}`);
        const facsPend = (est.facturas || []).filter(f => f.pendiente > 0.01);
        const compsDisp = (est.comprobantes || []).filter(cm => cm.disponible > 0.01);
        const imps = est.imputaciones || [];

        return {
          dom,
          imps,
          html: `
            <div class="card mb-lg">
              <div class="card-header"><h2>${esc(label)}</h2></div>
              <form class="form-imputar-cc toolbar sx-93cc35" data-dom="${dom}">
                <select name="comprobante" class="mw-220" ${compsDisp.length ? '' : 'disabled'}>
                  <option value="">${compsDisp.length ? '-- Elegir Cobro/Pago/NC con saldo --' : 'Sin comprobantes sin imputar'}</option>
                  ${compsDisp.map(cm => `<option value="${esc(cm.comprobante_tipo)}:${cm.id}" data-disp="${cm.disponible}">${esc(cm.comprobante_tipo.toUpperCase())} ${esc(cm.numero || `#${cm.id}`)} · Disp: ${fmtMoney(cm.disponible)}</option>`).join('')}
                </select>
                <select name="factura_id" class="mw-220" ${facsPend.length ? '' : 'disabled'}>
                  <option value="">${facsPend.length ? '-- Elegir Factura pendiente --' : 'Sin facturas pendientes'}</option>
                  ${facsPend.map(f => `<option value="${f.id}" data-pend="${f.pendiente}">${esc(f.numero || `#${f.id}`)} · Pend: ${fmtMoney(f.pendiente)}</option>`).join('')}
                </select>
                <input type="number" step="0.01" min="0.01" name="monto_imputado" placeholder="Monto a imputar" class="w-140" />
                <button type="submit" class="btn btn-primary" ${compsDisp.length && facsPend.length ? '' : 'disabled'}>Imputar</button>
              </form>
              <div id="con-imp-table-${dom}"></div>
            </div>
          `,
        };
      }));

      impBox.innerHTML = blocks.map(b => b.html).join('');
      for (const b of blocks) {
        renderDataTable(impBox.querySelector(`#con-imp-table-${b.dom}`), {
          rows: b.imps,
          selectable: false,
          paginate: false,
          emptyText: 'Sin imputaciones registradas.',
          columns: [
            { label: 'Fecha', render: im => esc(im.fecha) },
            { label: 'Tipo', render: im => `<code>${esc(im.comprobante_tipo)}</code>` },
            { label: 'Comprobante ID', render: im => `#${im.comprobante_id}` },
            { label: 'Factura', render: im => `<strong>${esc(im.factura_numero || `#${im.factura_id}`)}</strong>` },
            { label: 'Monto Imputado', align: 'right', render: im => `<strong>${fmtMoney(im.monto_imputado)}</strong>` },
            { label: '', render: im => renderActionBtn({ icon: 'close', title: 'Desimputar comprobante', variant: 'danger', attrs: { class: 'btn btn-icon btn-icon-danger btn-del-imp', 'data-id': im.id } }) },
          ],
        });
      }
      impBox.querySelectorAll('.form-imputar-cc').forEach(form => {
        const compSel = form.querySelector('select[name="comprobante"]');
        const facSel = form.querySelector('select[name="factura_id"]');
        const montoIn = form.querySelector('input[name="monto_imputado"]');
        const autoFill = () => {
          const disp = Number(compSel?.selectedOptions[0]?.dataset?.disp || 0);
          const pend = Number(facSel?.selectedOptions[0]?.dataset?.pend || 0);
          if (disp > 0 && pend > 0) montoIn.value = Math.min(disp, pend).toFixed(2);
        };
        compSel?.addEventListener('change', autoFill);
        facSel?.addEventListener('change', autoFill);
        form.addEventListener('submit', async (e) => {
          e.preventDefault();
          const fd = new FormData(form);
          const compVal = String(fd.get('comprobante') || '');
          const [comprobante_tipo, comprobante_id] = compVal.split(':');
          try {
            await api('/api/tesoreria/imputaciones', {
              method: 'POST',
              body: JSON.stringify({
                dominio: form.dataset.dom,
                comprobante_tipo,
                comprobante_id: Number(comprobante_id),
                factura_id: Number(fd.get('factura_id')),
                monto_imputado: Number(fd.get('monto_imputado')),
              }),
            });
            toast('Imputación registrada');
            await renderImputacionesBox();
          } catch (err) { toast(err.message, true); }
        });
      });
      impBox.querySelectorAll('.btn-del-imp').forEach(btn => btn.addEventListener('click', async () => {
        try {
          await api(`/api/tesoreria/imputaciones/${btn.dataset.id}`, { method: 'DELETE' });
          toast('Imputación eliminada');
          await renderImputacionesBox();
        } catch (err) { toast(err.message, true); }
      }));
    };
    renderImputacionesBox();
  }
}
