import { registerTour } from '../../lib/engine/tourEngine.js';

export function registerWooTours() {
  registerTour({
    id: 'woo-guia',
    category: '8. Integraciones e Importación Masiva',
    order: 81,
    moduleId: 'woocommerce',
    perm: 'comercial.ver',
    title: 'Configurar WooCommerce e Importar Productos, Clientes, Cupones y Pedidos',
    description: 'Conexión multi-tienda, prueba de conexión, importación sin duplicados y sincronización de stock.',
    steps: [
      {
        id: 'woo-cfg',
        route: '/woo',
        target: '[data-tour="page-header"]',
        title: 'Paso 1: Configurar Tienda y Probar Conexión',
        whatIsIt: 'Conecta tu tienda online WooCommerce (o varias tiendas por empresa) con Vanguard.',
        body: 'Ingresá la URL de la tienda, Consumer Key, Consumer Secret y la Fecha de Corte Histórico (para no importar pedidos viejos de años pasados). Tocá "Probar conexión" antes de sincronizar.',
        tip: 'Usá el modo de prueba/simulación o una fecha de corte reciente la primera vez para validar que todo entre ordenado.',
      },
      {
        id: 'woo-imp',
        route: '/woo',
        placement: 'center',
        title: 'Paso 2: Importar Productos, Clientes, Cupones y Pedidos',
        whatIsIt: 'Trae desde WooCommerce hacia Vanguard todo lo que ya tenés en la web.',
        body: 'Importá en este orden: 1) Catálogo/Variaciones (o vinculá productos existentes), 2) Clientes (omite automáticamente suscriptores que nunca compraron), 3) Cupones y 4) Pedidos (crea Venta + Cobro automáticamente).',
        tip: 'La importación es idempotente: si la corrés dos veces, no duplica clientes ni pedidos.',
      },
      {
        id: 'woo-sync',
        route: '/woo',
        placement: 'center',
        title: 'Paso 3: Sincronización de Stock, Backorders y Reintentos',
        whatIsIt: 'Mantiene actualizado el stock y los precios en WooCommerce cuando vendés en el local.',
        body: 'El sistema envía tu Stock Disponible (y respeta backorders si fabricás a pedido). Si algún pedido falló al entrar, aparece en la pestaña de errores para reintentarlo con 1 clic.',
        tip: 'Si un producto falla en WooCommerce por red, tu venta local nunca se pierde ni se revierte.',
      },
    ],
  });
}
