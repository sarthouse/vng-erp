import { api } from '../../lib/api.js';
import { esc, fmtMoney, fmtNum, badgeForEstado } from '../../lib/format.js';
import { renderKpiStrip, renderDataTable } from '../../lib/engine/index.js';

const PERIODO_LABELS = {
  hoy: 'Hoy',
  '7d': 'Últimos 7 días',
  mes: 'Este mes',
  anio: 'Este año',
  todo: 'Histórico',
  custom: 'Período',
};

export async function renderDashboardView() {
  const root = document.getElementById('app-view');
  const filterState = { periodo: 'mes', desde: '', hasta: '' };

  const loadAndDraw = async () => {
    const qs = new URLSearchParams();
    qs.set('periodo', filterState.periodo);
    if (filterState.periodo === 'custom') {
      if (filterState.desde) qs.set('desde', filterState.desde);
      if (filterState.hasta) qs.set('hasta', filterState.hasta);
    }
    const d = await api(`/api/dashboard?${qs.toString()}`);
    const b = d.borradores || {};
    const kp = d.kpis_periodo || {};
    const pKey = d.periodo?.key || filterState.periodo;
    const pLabel = PERIODO_LABELS[pKey] || 'Período';
    const desdeVal = d.periodo?.desde || filterState.desde || '';
    const hastaVal = d.periodo?.hasta || filterState.hasta || '';

    root.innerHTML = `
      <div class="page-header">
        <div>
          <h1>Dashboard</h1>
          <p class="muted">Resumen financiero, ventas, facturación, cobros, pagos y alertas operativas.</p>
        </div>
        <div class="actions">
          <a href="/ventas" data-link class="btn">+ Nueva Venta</a>
          <a href="/compras" data-link class="btn">+ Nueva Compra</a>
          <a href="/ordenes/nueva" data-link class="btn btn-primary">+ Nueva Orden</a>
        </div>
      </div>

      <div class="card mb-sm">
        <div class="toolbar-row">
          <div class="btn-group" id="dash-period-presets">
            ${['hoy', '7d', 'mes', 'anio', 'todo'].map(k => `
              <button type="button" class="btn btn-sm ${pKey === k ? 'btn-primary' : ''}" data-periodo="${k}">${PERIODO_LABELS[k]}</button>
            `).join('')}
          </div>
          <div class="toolbar-row">
            <label class="muted" for="dash-desde">Desde</label>
            <input type="date" id="dash-desde" class="input-sm" value="${esc(desdeVal)}" />
            <label class="muted" for="dash-hasta">Hasta</label>
            <input type="date" id="dash-hasta" class="input-sm" value="${esc(hastaVal)}" />
            <button type="button" id="dash-apply-range" class="btn btn-sm">Aplicar</button>
          </div>
        </div>
      </div>

      <div id="dash-kpis-periodo" class="mb-sm"></div>
      <div id="dash-kpis"></div>

      <div class="dashboard-grid sx-dff70c">
        <div class="card mb-0">
          <div class="card-header">
            <h2>Borradores Pendientes</h2>
          </div>
          <div id="dash-borradores"></div>
        </div>

        <div class="card mb-0">
          <div class="card-header">
            <h2>Alertas de Stock Bajo Mínimo (${(d.stock_bajo_minimo || []).length})</h2>
            <a href="/inventario" data-link class="btn btn-sm">Ver inventario</a>
          </div>
          <div id="dash-stock-bajo"></div>
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <h2>Órdenes de Producción Activas</h2>
          <a href="/ordenes" data-link class="btn btn-sm">Ver todas</a>
        </div>
        <div id="dash-ordenes"></div>
      </div>
    `;

    root.querySelectorAll('#dash-period-presets [data-periodo]').forEach((btn) => {
      btn.addEventListener('click', () => {
        filterState.periodo = btn.dataset.periodo || 'mes';
        filterState.desde = '';
        filterState.hasta = '';
        loadAndDraw();
      });
    });
    root.querySelector('#dash-apply-range')?.addEventListener('click', () => {
      filterState.periodo = 'custom';
      filterState.desde = root.querySelector('#dash-desde')?.value || '';
      filterState.hasta = root.querySelector('#dash-hasta')?.value || '';
      loadAndDraw();
    });

    renderKpiStrip(root.querySelector('#dash-kpis-periodo'), [
      { label: `Ventas del Día (${kp.ventas_hoy_cantidad || 0})`, value: fmtMoney(kp.ventas_hoy || 0), tone: 'success', href: '/ventas' },
      { label: `Ventas · ${pLabel} (${kp.ventas_periodo_cantidad || 0})`, value: fmtMoney(kp.ventas_periodo || 0), href: '/ventas' },
      { label: `Facturación Fiscal · ${pLabel} (${kp.facturacion_periodo_cantidad || 0})`, value: fmtMoney(kp.facturacion_periodo || 0), href: '/ventas' },
      { label: `Cobros · ${pLabel} (${kp.cobros_periodo_cantidad || 0})`, value: fmtMoney(kp.cobros_periodo || 0), tone: 'success', href: '/tesoreria' },
      { label: `Pagos · ${pLabel} (${kp.pagos_periodo_cantidad || 0})`, value: fmtMoney(kp.pagos_periodo || 0), tone: (kp.pagos_periodo || 0) > 0 ? 'accent' : 'default', href: '/tesoreria' },
    ]);

    renderKpiStrip(root.querySelector('#dash-kpis'), [
      { label: 'Caja Disponible', value: fmtMoney(d.caja_disponible), tone: 'success', href: '/tesoreria' },
      { label: 'Cuentas por Cobrar', value: fmtMoney(d.cuentas_por_cobrar), href: '/ventas' },
      { label: 'Cuentas por Pagar', value: fmtMoney(d.cuentas_por_pagar), tone: d.cuentas_por_pagar > 0 ? 'accent' : 'default', href: '/compras' },
      { label: 'Valor de Stock', value: fmtMoney(d.valor_inventario), href: '/inventario' },
      { label: `Compras · ${pLabel} (${kp.compras_periodo_cantidad || 0})`, value: fmtMoney(kp.compras_periodo || 0), href: '/compras' },
    ]);

    const borradorRows = [
      { tipo: 'Compras en Borrador', cantidad: b.compras || 0, href: '/compras' },
      { tipo: 'Recepciones en Borrador', cantidad: b.recepciones || 0, href: '/operaciones-stock' },
      { tipo: 'Entregas en Borrador', cantidad: b.entregas || 0, href: '/operaciones-stock' },
      { tipo: 'Traslados en Borrador', cantidad: b.remitos_taller || 0, href: '/operaciones-stock' },
      { tipo: 'Presupuestos de Venta', cantidad: b.presupuestos_venta || 0, href: '/ventas' },
    ].filter(r => r.cantidad > 0);

    renderDataTable(root.querySelector('#dash-borradores'), {
      emptyText: 'No hay borradores pendientes de confirmación.',
      columns: [
        { label: 'Documento / Operación', render: r => `<a href="${esc(r.href)}" data-link class="link-primary">${esc(r.tipo)}</a>` },
        { label: 'Pendientes', align: 'right', render: r => `<span class="badge badge-parcial">${r.cantidad}</span>` },
      ],
      rows: borradorRows,
    });

    renderDataTable(root.querySelector('#dash-stock-bajo'), {
      emptyText: 'Todos los productos están por encima del stock mínimo.',
      columns: [
        { label: 'Producto', render: r => `<a href="/plantillas/${r.plantilla_id}" data-link class="link-primary">${esc(r.nombre)}</a>` },
        { label: 'Actual', align: 'right', render: r => `<strong class="text-accent">${fmtNum(r.stock)} ${esc(r.udm)}</strong>` },
        { label: 'Mínimo', align: 'right', render: r => `${fmtNum(r.stock_minimo)}` },
      ],
      rows: d.stock_bajo_minimo || [],
    });

    renderDataTable(root.querySelector('#dash-ordenes'), {
      emptyText: 'Sin órdenes de producción activas.',
      columns: [
        { label: 'Orden', render: r => `<a href="/ordenes/${r.id}" data-link class="link-primary"><strong>${esc(r.codigo)}</strong></a>` },
        { label: 'Modelo', render: r => esc(r.modelo_nombre || '-') },
        { label: 'Estado', render: r => badgeForEstado(r.estado) },
        { label: 'Cantidad', align: 'right', render: r => `<strong>${r.cantidad || 0}</strong>` },
        { label: 'Objetivo', render: r => esc(r.fecha_objetivo || '-') },
      ],
      rows: d.ordenes_activas_list || [],
    });
  };

  await loadAndDraw();
}
