import { BaseRepository } from '../../core/BaseRepository.js';
import { MODELS } from '../../db/models.js';
import { getCurrentDbName, runWithDatabase } from '../../db.js';
import { listDatabases } from '../auth/dbManagerService.js';
import { createContacto, updateContacto } from './contactoService.js';
import { createVenta } from './ventaService.js';
import { createCobro } from '../finanzas/tesoreriaService.js';
import { calcularStockDisponibleProducto } from './wooService.js';
import { createLogger } from '../../core/logger.js';

const log = createLogger('meli');

export const meliConfigRepo = new BaseRepository({ model: MODELS.meli_config });
export const meliPubRepo = new BaseRepository({ model: MODELS.meli_publicaciones });
export const meliOrdenRepo = new BaseRepository({ model: MODELS.meli_ordenes });
export const meliLogRepo = new BaseRepository({ model: MODELS.meli_sync_logs });

const contactoRepo = new BaseRepository({ model: MODELS.contactos });
const plantillaRepo = new BaseRepository({ model: MODELS.producto_plantillas });
const productoRepo = new BaseRepository({ model: MODELS.productos });
const listaPrecioItemRepo = new BaseRepository({ model: MODELS.lista_precio_items });
const jurisdiccionRepo = new BaseRepository({ model: MODELS.jurisdicciones });
const cuentaTesoreriaRepo = new BaseRepository({ model: MODELS.cuentas });
const metodoPagoRepo = new BaseRepository({ model: MODELS.metodos_pago });

const MELI_API_BASE = 'https://api.mercadolibre.com';
const MASK_PREFIX = '****';

const pollingLocks = new Map();
const lastPolledAt = new Map();
const refreshLocks = new Map();

function nowIso() {
  return new Date().toISOString().slice(0, 19).replace('T', ' ');
}

export function maskSecret(val) {
  const s = String(val || '');
  if (!s) return '';
  if (s.length <= 6) return `${MASK_PREFIX}${s.slice(-2)}`;
  return `${MASK_PREFIX}${s.slice(-4)}`;
}

function isMaskedValue(val) {
  return String(val || '').startsWith(MASK_PREFIX);
}

export function logMeliSync({ direccion = 'inbound', entidad = '', referencia = '', estado = 'ok', mensaje = '', payload = null } = {}) {
  try {
    meliLogRepo.create({
      direccion,
      entidad: String(entidad || ''),
      referencia: String(referencia || ''),
      estado,
      mensaje: String(mensaje || '').slice(0, 500),
      payload_json: payload ? JSON.stringify(payload) : '{}',
    });
  } catch (err) {
    log.warn('No se pudo guardar meli_sync_logs', { error: err.message });
  }
}

export function getMeliConfig({ unmask = false } = {}) {
  let row = meliConfigRepo.query().orderBy('id', 'ASC').get();
  if (!row) {
    const id = meliConfigRepo.create({
      site_id: 'MLA',
      polling_intervalo_min: 5,
      auto_confirmar_ventas: 1,
      auto_crear_cobros: 1,
      sync_stock_auto: 1,
      polling_activo: 0,
      activo: 0,
    });
    row = meliConfigRepo.findById(id);
  }
  if (unmask) return row;
  return {
    ...row,
    client_secret_masked: maskSecret(row.client_secret),
    client_secret: row.client_secret ? maskSecret(row.client_secret) : '',
    access_token: row.access_token ? maskSecret(row.access_token) : '',
    refresh_token: row.refresh_token ? maskSecret(row.refresh_token) : '',
    has_client_secret: Boolean(row.client_secret),
    has_oauth_tokens: Boolean(row.access_token && row.refresh_token),
  };
}

export function saveMeliConfig(b = {}, user = null) {
  const cur = getMeliConfig({ unmask: true });
  const patch = {
    app_id: b.app_id !== undefined ? String(b.app_id || '').trim() : (cur.app_id || ''),
    redirect_uri: b.redirect_uri !== undefined ? String(b.redirect_uri || '').trim() : (cur.redirect_uri || ''),
    seller_id: b.seller_id !== undefined ? (b.seller_id ? Number(b.seller_id) : null) : (cur.seller_id || null),
    site_id: b.site_id !== undefined ? String(b.site_id || 'MLA').trim().toUpperCase() : (cur.site_id || 'MLA'),
    ubicacion_stock_id: b.ubicacion_stock_id !== undefined ? (b.ubicacion_stock_id ? Number(b.ubicacion_stock_id) : null) : cur.ubicacion_stock_id,
    lista_precio_id: b.lista_precio_id !== undefined ? (b.lista_precio_id ? Number(b.lista_precio_id) : null) : cur.lista_precio_id,
    diario_venta_id: b.diario_venta_id !== undefined ? (b.diario_venta_id ? Number(b.diario_venta_id) : null) : cur.diario_venta_id,
    diario_cobro_id: b.diario_cobro_id !== undefined ? (b.diario_cobro_id ? Number(b.diario_cobro_id) : null) : cur.diario_cobro_id,
    cuenta_cobro_id: b.cuenta_cobro_id !== undefined ? (b.cuenta_cobro_id ? Number(b.cuenta_cobro_id) : null) : cur.cuenta_cobro_id,
    metodo_pago_id: b.metodo_pago_id !== undefined ? (b.metodo_pago_id ? Number(b.metodo_pago_id) : null) : cur.metodo_pago_id,
    auto_confirmar_ventas: b.auto_confirmar_ventas !== undefined ? (b.auto_confirmar_ventas ? 1 : 0) : cur.auto_confirmar_ventas,
    auto_crear_cobros: b.auto_crear_cobros !== undefined ? (b.auto_crear_cobros ? 1 : 0) : cur.auto_crear_cobros,
    sync_stock_auto: b.sync_stock_auto !== undefined ? (b.sync_stock_auto ? 1 : 0) : cur.sync_stock_auto,
    polling_activo: b.polling_activo !== undefined ? (b.polling_activo ? 1 : 0) : cur.polling_activo,
    polling_intervalo_min: b.polling_intervalo_min !== undefined ? Math.max(1, Number(b.polling_intervalo_min || 5)) : cur.polling_intervalo_min,
    activo: b.activo !== undefined ? (b.activo ? 1 : 0) : cur.activo,
  };
  if (b.client_secret !== undefined && !isMaskedValue(b.client_secret)) {
    patch.client_secret = String(b.client_secret || '').trim();
  }
  if (b.access_token !== undefined && !isMaskedValue(b.access_token)) {
    patch.access_token = String(b.access_token || '').trim();
  }
  if (b.refresh_token !== undefined && !isMaskedValue(b.refresh_token)) {
    patch.refresh_token = String(b.refresh_token || '').trim();
  }
  meliConfigRepo.validate(patch, { partial: true });
  meliConfigRepo.update(cur.id, patch, user);
  return getMeliConfig();
}

export function getMeliOAuthUrl() {
  const cfg = getMeliConfig({ unmask: true });
  if (!cfg.app_id) throw new Error('Configurá el App ID antes de conectar con Mercado Libre.');
  const redirect = cfg.redirect_uri || 'http://localhost:3000/api/meli/oauth/callback';
  const params = new URLSearchParams({
    response_type: 'code',
    client_id: String(cfg.app_id),
    redirect_uri: redirect,
  });
  return `https://auth.mercadolibre.com.ar/authorization?${params.toString()}`;
}

export async function exchangeMeliOAuthCode(code, user = null) {
  const cfg = getMeliConfig({ unmask: true });
  if (!cfg.app_id || !cfg.client_secret) {
    throw new Error('Configurá App ID y Client Secret antes de intercambiar el código OAuth.');
  }
  const cleanCode = String(code || '').trim();
  if (!cleanCode) throw new Error('El código de autorización OAuth es obligatorio.');

  const body = new URLSearchParams({
    grant_type: 'authorization_code',
    client_id: String(cfg.app_id),
    client_secret: String(cfg.client_secret),
    code: cleanCode,
    redirect_uri: cfg.redirect_uri || 'http://localhost:3000/api/meli/oauth/callback',
  });

  const res = await fetch(`${MELI_API_BASE}/oauth/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body: body.toString(),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) {
    throw new Error(data.message || data.error_description || `Error OAuth Mercado Libre (${res.status})`);
  }

  const expiresAt = new Date(Date.now() + (Number(data.expires_in || 21600) * 1000)).toISOString();
  meliConfigRepo.update(cfg.id, {
    access_token: data.access_token,
    refresh_token: data.refresh_token || cfg.refresh_token || '',
    token_expires_at: expiresAt,
    seller_id: data.user_id ? Number(data.user_id) : cfg.seller_id,
    activo: 1,
  }, user);

  logMeliSync({
    direccion: 'inbound',
    entidad: 'oauth',
    referencia: String(data.user_id || ''),
    estado: 'ok',
    mensaje: 'Cuenta de Mercado Libre autorizada correctamente',
  });

  return getMeliConfig();
}

async function refreshMeliTokenLocked(dbName) {
  const cfg = getMeliConfig({ unmask: true });
  if (!cfg.app_id || !cfg.client_secret || !cfg.refresh_token) {
    throw new Error('Faltan credenciales OAuth (App ID, Client Secret o Refresh Token) de Mercado Libre.');
  }
  const body = new URLSearchParams({
    grant_type: 'refresh_token',
    client_id: String(cfg.app_id),
    client_secret: String(cfg.client_secret),
    refresh_token: String(cfg.refresh_token),
  });
  const res = await fetch(`${MELI_API_BASE}/oauth/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body: body.toString(),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) {
    logMeliSync({
      direccion: 'outbound',
      entidad: 'oauth',
      estado: 'error',
      mensaje: data.message || data.error || `Error renovando token (${res.status})`,
    });
    throw new Error(data.message || data.error_description || `Error renovando token MeLi (${res.status})`);
  }
  const expiresAt = new Date(Date.now() + (Number(data.expires_in || 21600) * 1000)).toISOString();
  meliConfigRepo.update(cfg.id, {
    access_token: data.access_token,
    refresh_token: data.refresh_token || cfg.refresh_token,
    token_expires_at: expiresAt,
    seller_id: data.user_id ? Number(data.user_id) : cfg.seller_id,
  });
  return data.access_token;
}

export async function getValidAccessToken({ forceRefresh = false } = {}) {
  const cfg = getMeliConfig({ unmask: true });
  const expMs = cfg.token_expires_at ? new Date(cfg.token_expires_at).getTime() : 0;
  const needsRefresh = forceRefresh || !cfg.access_token || !expMs || (expMs - Date.now() < 15 * 60 * 1000);
  if (!needsRefresh) return cfg.access_token;

  const dbName = getCurrentDbName() || 'default';
  if (!refreshLocks.has(dbName)) {
    const p = refreshMeliTokenLocked(dbName).finally(() => refreshLocks.delete(dbName));
    refreshLocks.set(dbName, p);
  }
  return refreshLocks.get(dbName);
}

export async function meliFetch(endpoint, { method = 'GET', body = null, query = null, headers = {}, cfg = null, _retried = false } = {}) {
  const conf = cfg || getMeliConfig({ unmask: true });
  if (!conf?.activo && method !== 'GET') {
    throw new Error('La integración con Mercado Libre está desactivada.');
  }
  const token = await getValidAccessToken();
  const cleanPath = String(endpoint || '').startsWith('/') ? endpoint : `/${endpoint}`;
  const url = new URL(`${MELI_API_BASE}${cleanPath}`);
  if (query && typeof query === 'object') {
    for (const [k, v] of Object.entries(query)) {
      if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, String(v));
    }
  }

  const res = await fetch(url.toString(), {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/json',
      ...(body !== null ? { 'Content-Type': 'application/json' } : {}),
      ...headers,
    },
    ...(body !== null ? { body: JSON.stringify(body) } : {}),
  });

  if (res.status === 401 && !_retried) {
    await getValidAccessToken({ forceRefresh: true });
    return meliFetch(endpoint, { method, body, query, headers, cfg: conf, _retried: true });
  }

  if (res.status === 429 && !_retried) {
    const retryAfterSec = Math.min(5, Math.max(1, Number(res.headers.get('retry-after')) || 1));
    await new Promise(r => setTimeout(r, retryAfterSec * 1000));
    return meliFetch(endpoint, { method, body, query, headers, cfg: conf, _retried: true });
  }

  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = { raw: text }; }
  if (!res.ok) {
    const msg = data?.message || data?.error || text || `HTTP ${res.status}`;
    throw new Error(`Mercado Libre API (${res.status}): ${msg}`);
  }
  return data;
}

export async function testMeliConnection() {
  const cfg = getMeliConfig({ unmask: true });
  const me = await meliFetch('/users/me', { cfg });
  if (me?.id && !cfg.seller_id) {
    meliConfigRepo.update(cfg.id, { seller_id: Number(me.id) });
  }
  return {
    ok: true,
    seller_id: me?.id || cfg.seller_id || null,
    nickname: me?.nickname || '',
    site_id: me?.site_id || cfg.site_id || 'MLA',
  };
}

function extractItemSku(item, variation = null) {
  const attrs = variation?.attributes || item?.attributes || [];
  const skuAttr = Array.isArray(attrs) ? attrs.find(a => a.id === 'SELLER_SKU') : null;
  return String(
    skuAttr?.value_name
    || variation?.seller_custom_field
    || item?.seller_custom_field
    || ''
  ).trim();
}

function resolveLocalProductoMeli({ meliItemId, meliVariationId = 0, sku = '' }) {
  if (meliVariationId > 0) {
    const byVar = productoRepo.query().where('meli_variation_id', Number(meliVariationId)).get();
    if (byVar) return byVar;
  }
  if (sku) {
    const bySku = productoRepo.query().where('sku', String(sku).trim()).get();
    if (bySku) return bySku;
  }
  if (meliItemId) {
    const plt = plantillaRepo.query().where('meli_item_id', String(meliItemId)).get();
    if (plt) {
      return productoRepo.query().where('plantilla_id', plt.id).orderBy('id', 'ASC').get();
    }
  }
  return null;
}

function upsertMeliPubMirror({ itemId, variationId = 0, tipo = 'simple', sku = '', titulo = '', precio = 0, qty = 0, status = 'active', permalink = '', plantillaId = null, productoId = null, data = {} }, user = null) {
  const existing = meliPubRepo.query()
    .where('meli_item_id', String(itemId))
    .where('meli_variation_id', Number(variationId || 0))
    .get();
  const payload = {
    meli_item_id: String(itemId),
    meli_variation_id: Number(variationId || 0),
    tipo,
    sku: String(sku || ''),
    titulo: String(titulo || ''),
    precio: Number(precio || 0),
    available_quantity: Number(qty || 0),
    status: String(status || 'active'),
    permalink: String(permalink || ''),
    plantilla_id: plantillaId || null,
    producto_id: productoId || null,
    raw_json: JSON.stringify(data || {}),
    last_sync_at: nowIso(),
  };
  if (existing) {
    meliPubRepo.update(existing.id, payload, user);
    return existing.id;
  }
  return meliPubRepo.create(payload, user);
}

export async function importarPublicacionesMeli({ offset = 0, limit = 50 } = {}, user = null) {
  const cfg = getMeliConfig({ unmask: true });
  const sellerId = cfg.seller_id;
  if (!sellerId) throw new Error('Falta seller_id en la configuración de Mercado Libre.');

  const searchRes = await meliFetch(`/users/${sellerId}/items/search`, {
    cfg,
    query: { offset, limit },
  });
  const ids = Array.isArray(searchRes?.results) ? searchRes.results : [];
  if (!ids.length) return { count: 0 };

  const items = [];
  for (let i = 0; i < ids.length; i += 20) {
    const batch = ids.slice(i, i + 20).join(',');
    const multi = await meliFetch('/items', { cfg, query: { ids: batch } });
    for (const entry of (Array.isArray(multi) ? multi : [])) {
      if (entry?.code === 200 && entry?.body) items.push(entry.body);
    }
  }

  let totalUpserted = 0;
  meliPubRepo.transaction(() => {
    for (const item of items) {
      const vars = Array.isArray(item.variations) ? item.variations : [];
      if (vars.length > 0) {
        let localPlt = plantillaRepo.query().where('meli_item_id', String(item.id)).get();
        for (const v of vars) {
          const sku = extractItemSku(item, v);
          const prod = resolveLocalProductoMeli({ meliItemId: item.id, meliVariationId: v.id, sku });
          if (prod && !prod.meli_variation_id) {
            productoRepo.update(prod.id, { meli_variation_id: Number(v.id) }, user);
          }
          if (!localPlt && prod?.plantilla_id) {
            localPlt = plantillaRepo.findById(prod.plantilla_id);
          }
          if (localPlt && !localPlt.meli_item_id) {
            plantillaRepo.update(localPlt.id, { meli_item_id: String(item.id) }, user);
          }
          const attrNames = (v.attribute_combinations || []).map(a => a.value_name).filter(Boolean).join(' / ');
          upsertMeliPubMirror({
            itemId: item.id,
            variationId: v.id,
            tipo: 'variation',
            sku,
            titulo: attrNames ? `${item.title} - ${attrNames}` : item.title,
            precio: Number(v.price ?? item.price ?? 0),
            qty: Number(v.available_quantity ?? 0),
            status: item.status,
            permalink: item.permalink || '',
            plantillaId: prod?.plantilla_id || localPlt?.id || null,
            productoId: prod?.id || null,
            data: v,
          }, user);
          totalUpserted++;
        }
      } else {
        const sku = extractItemSku(item);
        const prod = resolveLocalProductoMeli({ meliItemId: item.id, sku });
        const plt = prod?.plantilla_id ? plantillaRepo.findById(prod.plantilla_id) : plantillaRepo.query().where('meli_item_id', String(item.id)).get();
        if (plt && !plt.meli_item_id) {
          plantillaRepo.update(plt.id, { meli_item_id: String(item.id) }, user);
        }
        upsertMeliPubMirror({
          itemId: item.id,
          variationId: 0,
          tipo: 'simple',
          sku,
          titulo: item.title,
          precio: Number(item.price || 0),
          qty: Number(item.available_quantity || 0),
          status: item.status,
          permalink: item.permalink || '',
          plantillaId: plt?.id || null,
          productoId: prod?.id || null,
          data: item,
        }, user);
        totalUpserted++;
      }
    }
  });

  logMeliSync({
    direccion: 'inbound',
    entidad: 'publicaciones',
    estado: 'ok',
    mensaje: `Importadas ${totalUpserted} publicaciones/variaciones de Mercado Libre`,
  });
  return { count: totalUpserted };
}

function mapBillingInfoToContacto(order, billingInfo) {
  const bi = billingInfo?.billing_info || billingInfo || {};
  const addInfo = Array.isArray(bi.additional_info) ? bi.additional_info : [];
  const getAdd = (type) => addInfo.find(x => x.type === type)?.value || '';
  const docNumber = String(bi.identification?.number || getAdd('DOC_NUMBER') || '').replace(/\D+/g, '');
  const docTypeRaw = String(bi.identification?.type || getAdd('DOC_TYPE') || '').toUpperCase();
  const tipoDoc = docTypeRaw === 'CUIT' || docNumber.length === 11 ? 'CUIT' : 'DNI';
  const condRaw = String(getAdd('TAXPAYER_TYPE_ID') || bi.taxpayer_type?.id || '').toUpperCase();
  let condicionIva = 'Consumidor Final';
  if (condRaw.includes('IVA_RESPONSABLE_INSCRIPTO') || condRaw === 'RI') condicionIva = 'Responsable Inscripto';
  else if (condRaw.includes('MONOTRIBUT') || condRaw === 'MT') condicionIva = 'Monotributo';
  else if (condRaw.includes('EXENTO')) condicionIva = 'Exento';

  const buyer = order?.buyer || {};
  const fullName = getAdd('BUSINESS_NAME')
    || [getAdd('FIRST_NAME'), getAdd('LAST_NAME')].filter(Boolean).join(' ')
    || [buyer.first_name, buyer.last_name].filter(Boolean).join(' ')
    || buyer.nickname
    || `Comprador MeLi ${buyer.id || ''}`.trim();

  const stateName = String(getAdd('STATE_NAME') || order?.shipping?.receiver_address?.state?.name || '').trim();
  let jurCodigo = '';
  if (stateName) {
    const jur = jurisdiccionRepo.query().where('nombre', 'LIKE', `%${stateName}%`).get();
    if (jur) jurCodigo = jur.codigo;
  }

  return {
    nombre: fullName,
    razon_social: getAdd('BUSINESS_NAME') || fullName,
    tipo_documento: tipoDoc,
    cuit: docNumber,
    condicion_iva: condicionIva,
    jurisdiccion_codigo: jurCodigo,
    direccion: getAdd('STREET_NAME') ? `${getAdd('STREET_NAME')} ${getAdd('STREET_NUMBER')}`.trim() : '',
    localidad: getAdd('CITY_NAME') || '',
    provincia: stateName,
    codigo_postal: getAdd('ZIP_CODE') || '',
    email: buyer.email || '',
  };
}

export function procesarOrdenMeli(order, { billingInfo = null, shipment = null, cfg = null } = {}, user = null) {
  const conf = cfg || getMeliConfig({ unmask: true });
  if (!order || !order.id) throw new Error('Orden de Mercado Libre inválida');

  return meliOrdenRepo.transaction(() => {
    const existing = meliOrdenRepo.query().where('meli_order_id', Number(order.id)).get();
    const shipCost = Number(shipment?.shipping_option?.cost ?? order.shipping?.cost ?? 0) || 0;
    const ordenBase = {
      meli_order_id: Number(order.id),
      pack_id: order.pack_id ? Number(order.pack_id) : null,
      status: String(order.status || ''),
      date_created: String(order.date_created || ''),
      date_last_updated: String(order.date_last_updated || order.last_updated || ''),
      buyer_id: order.buyer?.id ? Number(order.buyer.id) : null,
      shipping_id: order.shipping?.id ? Number(order.shipping.id) : null,
      shipping_status: String(shipment?.status || order.shipping?.status || ''),
      shipping_cost: shipCost,
      total_amount: Number(order.total_amount || 0),
      currency_id: String(order.currency_id || 'ARS'),
      billing_info_json: JSON.stringify(billingInfo || {}),
      shipping_json: JSON.stringify(shipment || order.shipping || {}),
      raw_json: JSON.stringify(order),
      last_sync_at: nowIso(),
    };

    let ordenMirrorId = existing?.id;
    if (existing) {
      meliOrdenRepo.update(existing.id, ordenBase, user);
    } else {
      ordenMirrorId = meliOrdenRepo.create({
        ...ordenBase,
        sync_estado: 'pendiente',
        sync_error: '',
      }, user);
    }

    if (existing?.venta_id) {
      return { created: false, orden_id: ordenMirrorId, venta_id: existing.venta_id, cobro_id: existing.cobro_id || null };
    }

    if (String(order.status || '').toLowerCase() === 'cancelled') {
      meliOrdenRepo.update(ordenMirrorId, { sync_estado: 'pendiente', sync_error: '' }, user);
      return { created: false, orden_id: ordenMirrorId, venta_id: null, cobro_id: null };
    }

    const mappedCli = mapBillingInfoToContacto(order, billingInfo);
    let contacto = order.buyer?.id
      ? contactoRepo.query().where('meli_buyer_id', Number(order.buyer.id)).get()
      : null;
    if (!contacto && mappedCli.cuit) {
      contacto = contactoRepo.query().where('cuit', mappedCli.cuit).get();
    }
    if (contacto) {
      updateContacto(contacto.id, {
        ...mappedCli,
        meli_buyer_id: order.buyer?.id ? Number(order.buyer.id) : contacto.meli_buyer_id,
      });
      contacto = contactoRepo.findById(contacto.id);
    } else {
      const cliId = createContacto({
        ...mappedCli,
        es_cliente: 1,
        meli_buyer_id: order.buyer?.id ? Number(order.buyer.id) : null,
      });
      contacto = contactoRepo.findById(cliId);
    }

    const lineas = [];
    for (const oi of (order.order_items || [])) {
      const qty = Number(oi.quantity || 1);
      const prod = resolveLocalProductoMeli({
        meliItemId: oi.item?.id,
        meliVariationId: Number(oi.item?.variation_id || 0),
        sku: oi.item?.seller_sku || oi.item?.seller_custom_field || '',
      });
      lineas.push({
        producto_id: prod?.id || null,
        tipo_linea: 'producto',
        descripcion: String(oi.item?.title || prod?.nombre || 'Ítem Mercado Libre'),
        cantidad: qty,
        udm: 'unidades',
        precio_unitario: Number(oi.unit_price || 0),
        alicuota_iva: 21,
      });
    }

    if (shipCost > 0) {
      lineas.push({
        producto_id: null,
        tipo_linea: 'envio',
        descripcion: 'Envío Mercado Envíos',
        cantidad: 1,
        udm: 'unidades',
        precio_unitario: shipCost,
        alicuota_iva: 0,
      });
    }

    const fecha = String(order.date_created || '').slice(0, 10) || new Date().toISOString().slice(0, 10);
    const isPaid = String(order.status || '').toLowerCase() === 'paid';
    const ventaId = createVenta({
      contacto_id: contacto.id,
      fecha,
      caracter: conf.diario_venta_id ? 'fiscal' : 'interno',
      diario_id: conf.diario_venta_id || undefined,
      jurisdiccion_codigo: contacto.jurisdiccion_codigo || '',
      ubicacion_id: conf.ubicacion_stock_id || undefined,
      estado: (isPaid && Number(conf.auto_confirmar_ventas)) ? 'Confirmada' : 'Presupuesto',
      moneda: String(order.currency_id || 'ARS').toUpperCase(),
      external_source: 'mercadolibre',
      external_id: String(order.id),
      meli_order_id: Number(order.id),
      observaciones: `Orden Mercado Libre #${order.id}`,
      validar_fiscal: false,
      lineas,
    }, user);

    let cobroId = null;
    if (isPaid && Number(conf.auto_crear_cobros) && Number(order.total_amount || 0) > 0) {
      let cuentaId = conf.cuenta_cobro_id || null;
      if (!cuentaId) {
        cuentaId = cuentaTesoreriaRepo.query().where('tipo', 'banco').get()?.id
          || cuentaTesoreriaRepo.query().get()?.id
          || null;
      }
      if (cuentaId) {
        const cuentaRow = cuentaTesoreriaRepo.findById(cuentaId);
        const mpRow = conf.metodo_pago_id ? metodoPagoRepo.findById(conf.metodo_pago_id) : null;
        let metodoNombre = mpRow?.nombre || '';
        if (!metodoNombre) {
          const tipoCta = String(cuentaRow?.tipo || '').toLowerCase();
          if (tipoCta === 'efectivo') metodoNombre = 'Efectivo';
          else if (tipoCta === 'cheques') metodoNombre = 'Cheque';
          else metodoNombre = 'Transferencia';
        }
        cobroId = createCobro({
          fecha,
          contacto_id: contacto.id,
          venta_id: ventaId,
          cuenta_id: cuentaId,
          metodo_pago_id: conf.metodo_pago_id || undefined,
          metodo: metodoNombre,
          monto: Number(order.total_amount),
          moneda: String(order.currency_id || 'ARS').toUpperCase(),
          concepto: `Cobro Orden Mercado Libre #${order.id}`,
          estado: 'Confirmado',
        }, user);
      }
    }

    meliOrdenRepo.update(ordenMirrorId, {
      venta_id: ventaId,
      cobro_id: cobroId,
      sync_estado: 'sincronizado',
      sync_error: '',
    }, user);

    return { created: true, orden_id: ordenMirrorId, venta_id: ventaId, cobro_id: cobroId };
  });
}

export async function importarOrdenesMeli({ date_from = '', offset = 0, limit = 50 } = {}, user = null) {
  const cfg = getMeliConfig({ unmask: true });
  const sellerId = cfg.seller_id;
  if (!sellerId) throw new Error('Falta seller_id en la configuración de Mercado Libre.');

  const query = { seller: sellerId, sort: 'date_desc', offset, limit };
  if (date_from) query['order.date_created.from'] = date_from;

  const searchRes = await meliFetch('/orders/search', { cfg, query });
  const results = Array.isArray(searchRes?.results) ? searchRes.results : [];
  let created = 0;
  let errors = 0;
  let maxUpdated = '';

  for (const ord of results) {
    const mod = String(ord.date_last_updated || ord.date_created || '');
    if (mod > maxUpdated) maxUpdated = mod;

    let billingInfo = null;
    try {
      billingInfo = await meliFetch(`/orders/${ord.id}/billing_info`, { cfg, headers: { 'x-version': '2' } });
    } catch { /* billing_info opcional si no aplica */ }

    let shipment = null;
    if (ord.shipping?.id) {
      try {
        shipment = await meliFetch(`/shipments/${ord.shipping.id}`, { cfg });
      } catch { /* shipment opcional */ }
    }

    try {
      const res = procesarOrdenMeli(ord, { billingInfo, shipment, cfg }, user);
      if (res.created) created++;
    } catch (err) {
      errors++;
      logMeliSync({
        direccion: 'inbound',
        entidad: 'ordenes',
        referencia: String(ord.id),
        estado: 'error',
        mensaje: err.message,
      });
    }
  }

  return { count: results.length, created, errors, maxUpdated };
}

function resolvePrecioMeli(productoId, cfg) {
  const prod = productoRepo.findById(Number(productoId));
  if (!prod) return 0;
  if (cfg?.lista_precio_id) {
    const lpi = listaPrecioItemRepo.query()
      .where('lista_precio_id', Number(cfg.lista_precio_id))
      .where('producto_id', prod.id)
      .get();
    if (lpi && Number(lpi.precio_fijo) > 0) return Number(lpi.precio_fijo);
  }
  return Number(prod.precio || 0);
}

export async function syncStockPreciosMeli(productoIds = null, { syncStock = true, syncPrice = true } = {}, user = null) {
  const cfg = getMeliConfig({ unmask: true });
  if (!cfg?.activo) return { synced: 0, errors: 0 };

  const qb = meliPubRepo.query();
  if (Array.isArray(productoIds) && productoIds.length > 0) {
    qb.whereIn('producto_id', productoIds.map(Number));
  }
  const pubs = qb.all().filter(m => m.producto_id);
  if (!pubs.length) return { synced: 0, errors: 0 };

  const byItem = new Map();
  for (const p of pubs) {
    if (!byItem.has(p.meli_item_id)) byItem.set(p.meli_item_id, []);
    byItem.get(p.meli_item_id).push(p);
  }

  let synced = 0;
  let errors = 0;
  for (const [itemId, list] of byItem.entries()) {
    try {
      const hasVar = list.some(m => Number(m.meli_variation_id) > 0);
      let body;
      if (hasVar) {
        body = {
          variations: list.map(m => {
            const v = { id: Number(m.meli_variation_id) };
            if (syncStock) v.available_quantity = Math.max(0, Math.floor(calcularStockDisponibleProducto(m.producto_id, cfg.ubicacion_stock_id)));
            if (syncPrice) v.price = resolvePrecioMeli(m.producto_id, cfg);
            return v;
          }),
        };
      } else {
        const m = list[0];
        body = {};
        if (syncStock) body.available_quantity = Math.max(0, Math.floor(calcularStockDisponibleProducto(m.producto_id, cfg.ubicacion_stock_id)));
        if (syncPrice) body.price = resolvePrecioMeli(m.producto_id, cfg);
      }

      await meliFetch(`/items/${itemId}`, { cfg, method: 'PUT', body });
      for (const m of list) {
        meliPubRepo.update(m.id, {
          ...(syncStock ? { available_quantity: Math.max(0, Math.floor(calcularStockDisponibleProducto(m.producto_id, cfg.ubicacion_stock_id))) } : {}),
          ...(syncPrice ? { precio: resolvePrecioMeli(m.producto_id, cfg) } : {}),
          last_sync_at: nowIso(),
        }, user);
        synced++;
      }
    } catch (err) {
      errors++;
      logMeliSync({
        direccion: 'outbound',
        entidad: syncStock ? 'stock' : 'precios',
        referencia: itemId,
        estado: 'error',
        mensaje: err.message,
      });
    }
  }
  return { synced, errors };
}

export async function syncStockMeliPostCommit(productoIds = []) {
  const cfg = getMeliConfig({ unmask: true });
  if (!cfg || !Number(cfg.activo) || !Number(cfg.sync_stock_auto)) return;
  try {
    await syncStockPreciosMeli(productoIds, { syncStock: true, syncPrice: false });
  } catch (err) {
    log.warn('Error en syncStockMeliPostCommit', { error: err.message });
  }
}

export async function runMeliPollingCycleForCurrentDb({ force = false } = {}) {
  const dbName = getCurrentDbName() || 'default';
  if (pollingLocks.get(dbName)) return { skipped: true, reason: 'locked' };
  pollingLocks.set(dbName, true);
  try {
    const cfg = getMeliConfig({ unmask: true });
    if (!cfg || !Number(cfg.activo) || !Number(cfg.polling_activo) || !cfg.seller_id) {
      return { skipped: true, reason: 'inactive' };
    }
    const intervalMs = Math.max(1, Number(cfg.polling_intervalo_min) || 5) * 60 * 1000;
    const prevRun = lastPolledAt.get(dbName) || 0;
    if (!force && prevRun > 0 && (Date.now() - prevRun) < intervalMs) {
      return { skipped: true, reason: 'interval' };
    }

    let dateFrom = '';
    if (cfg.ultimo_sync_ordenes_at) {
      const dt = new Date(cfg.ultimo_sync_ordenes_at);
      if (!Number.isNaN(dt.getTime())) {
        dateFrom = new Date(dt.getTime() - 5 * 60 * 1000).toISOString();
      }
    }

    let offset = 0;
    let totalCount = 0;
    let totalCreated = 0;
    let totalErrors = 0;
    let maxUpd = cfg.ultimo_sync_ordenes_at || '';

    while (true) {
      const res = await importarOrdenesMeli({ date_from: dateFrom, offset, limit: 50 });
      totalCount += res.count;
      totalCreated += res.created;
      totalErrors += res.errors;
      if (res.maxUpdated && res.maxUpdated > maxUpd) maxUpd = res.maxUpdated;
      if (res.count < 50) break;
      offset += 50;
    }

    const checkpoint = maxUpd || new Date().toISOString();
    meliConfigRepo.update(cfg.id, { ultimo_sync_ordenes_at: checkpoint });
    lastPolledAt.set(dbName, Date.now());

    logMeliSync({
      direccion: 'polling',
      entidad: 'ordenes',
      estado: totalErrors > 0 ? 'warning' : 'ok',
      mensaje: `Polling MeLi completado: ${totalCount} órdenes leídas, ${totalCreated} ventas nuevas`,
    });
    return { count: totalCount, created: totalCreated, errors: totalErrors, checkpoint };
  } catch (err) {
    log.error('Error en polling Mercado Libre', err, { db: dbName });
    logMeliSync({ direccion: 'polling', entidad: 'ordenes', estado: 'error', mensaje: err.message });
    return { error: err.message };
  } finally {
    pollingLocks.set(dbName, false);
  }
}

export async function runMeliPollingAcrossDatabases({ force = false } = {}) {
  const dbs = listDatabases();
  for (const dbInfo of dbs) {
    try {
      await runWithDatabase(dbInfo.name, () => runMeliPollingCycleForCurrentDb({ force }));
    } catch (err) {
      log.warn('Error ejecutando polling MeLi en base', { db: dbInfo.name, error: err.message });
    }
  }
}

let meliPollingTimer = null;
export function startMeliPollingWorker() {
  if (meliPollingTimer) return;
  setTimeout(() => {
    runMeliPollingAcrossDatabases({ force: true }).catch(() => {});
  }, 7000).unref();
  meliPollingTimer = setInterval(() => {
    runMeliPollingAcrossDatabases({ force: false }).catch(() => {});
  }, 60 * 1000);
  if (meliPollingTimer.unref) meliPollingTimer.unref();
  log.info('Worker de polling Mercado Libre iniciado (Cero Exposición)');
}

export function listMeliOrdenes() {
  return meliOrdenRepo.query('mo')
    .select('mo.*', 'v.numero as venta_numero', 'c.numero as cobro_numero')
    .leftJoin('ventas', 'v', 'v.id', 'mo.venta_id')
    .leftJoin('cobros', 'c', 'c.id', 'mo.cobro_id')
    .orderBy('mo.id', 'DESC')
    .limit(200)
    .all();
}

export function listMeliPublicaciones() {
  return meliPubRepo.query('mp')
    .select('mp.*', 'pt.nombre as plantilla_nombre', 'p.sku as local_sku', 'p.precio as local_precio')
    .leftJoin('producto_plantillas', 'pt', 'pt.id', 'mp.plantilla_id')
    .leftJoin('productos', 'p', 'p.id', 'mp.producto_id')
    .orderBy('mp.id', 'DESC')
    .all();
}

export function listMeliSyncLogs() {
  return defaultMeliService.listMeliSyncLogs();
}

export class MeliService {
  constructor(deps = {}) {
    this.meliConfigRepo = deps.meliConfigRepo || meliConfigRepo;
    this.meliPubRepo = deps.meliPubRepo || meliPubRepo;
    this.meliOrdenRepo = deps.meliOrdenRepo || meliOrdenRepo;
    this.meliLogRepo = deps.meliLogRepo || meliLogRepo;
  }

  getMeliConfig(opts) {
    return getMeliConfig(opts);
  }

  listMeliPublicaciones() {
    return this.meliPubRepo.query('mp')
      .select('mp.*', 'pt.nombre as plantilla_nombre', 'p.sku as local_sku', 'p.precio as local_precio')
      .leftJoin('producto_plantillas', 'pt', 'pt.id', 'mp.plantilla_id')
      .leftJoin('productos', 'p', 'p.id', 'mp.producto_id')
      .orderBy('mp.id', 'DESC')
      .all();
  }

  listMeliSyncLogs() {
    return this.meliLogRepo.query().orderBy('id', 'DESC').limit(200).all();
  }
}

export const defaultMeliService = new MeliService();
