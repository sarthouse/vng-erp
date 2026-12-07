# Roadmap y Especificaciones Técnicas Pendientes — Vanguard Production

> Especificaciones accionables para las próximas implementaciones, contrastadas contra el estado real del código (`src/`, `public/`, `tests/`).
> **Nota de auditoría:** Funcionalidades que figuraban como pendientes en documentación anterior —como el **asiento automático de CMV** (`entrega_venta.confirmada:cmv`) y la **sincronización bidireccional WooCommerce / Mercado Libre**— ya se encuentran implementadas y cubiertas en `src/services/domainEvents.js` y `tests/`.

### Completados Recientes
- **Reservas reales de stock (`cantidad_reservada`), Disponible / Próximo y eliminación de fallback `productos.stock`:** implementado en `stockQuantHelper.js`, `operacionStockService.js` (`reconciliarReservasStock`) y `v_productos`.
- **Lotes con `fecha_vencimiento` e índice único en `stock_quants`:** `MODELS.lotes.fecha_vencimiento`, deduplicación + índice `idx_quants_prod_ubic_lote_uniq` en `src/db/schema.js`, y validación por lote/ubicación en salidas (`confirmarOperacionStock`).
- **Endurecimiento de importadores (`importService.js` / `jsonExchangeService.js`):** modo `dryRun: true` con rollback y errores `{ fila, campo, motivo }`, precarga `Map` sin N+1, protección contra CSV Formula Injection, normalización AR y batching de stock inicial vía `operaciones_stock`.
- **Unificación de rutas legacy y redimensionamiento de columnas:** redirección de `/entregas`, `/remitos` y `/traslados` hacia `/operaciones-stock?tipo=...` en `public/app.js`, y soporte `resizable` + `lock` + botón **"Restaurar columnas y anchos"** en `public/lib/engine/tableEngine.js`.
- **POS, Barcode, Etiquetas Fase 6 y Spool:** caja mostrador `/pos` con atajos ampliados (`F2–F12`), lector de barras (`barcodeScanner.js`) + generación EAN-13, presets con/sin precio, `lista_precio_id`, entidades `ubicacion`, `stock_quant`, `venta`, `activo_fijo`, y UI `/config` para impresoras, plantillas y monitor de spool (`impresionConfigTabs.js`).
- **RRHH Avanzado:** contratos laborales (`CONTRATO_SM`), feriados nacionales, saldos LCT de vacaciones, flujo de licencias sin solapamiento (`LICENCIA_SM`), calendario mensual y liquidación automática de entradas de trabajo (`nomina_entradas_trabajo`).
- **CRM Fases 1, 2, 4 y 5 + Tareas Contextuales:** Pipeline (`/crm/pipeline`), motivos de pérdida + lista de espera automática por reposición de stock, Outbox + adaptadores (`FluentCRM`, `WhatsApp`, `Telegram`, `Mailchimp`), Analíticas RFM (`/crm/analiticas`), Comisiones (`/crm/comisiones` + vínculo `Contacto ↔ Usuario ↔ Empleado`) y pestaña **Tareas** automática en `mountDetailView`.

---

## 1. Reservas Reales de Stock y Cálculo de Disponible / Próximo — [COMPLETADO]

### Estado actual vs. objetivo
- **Hoy:** `stock_quants.cantidad_reservada` existe en `src/db/models.js`, pero el reservado se calcula al vuelo solo para órdenes de producción (`computeStockReservadoPorOrdenes`). `v_productos` aún usa `COALESCE(vps.stock_fisico, p.stock, 0)`.
- **Objetivo:** Una única fuente de verdad para **Físico**, **Reservado**, **Disponible** y **Próximo**.

### Fórmulas exactas
- $\text{Físico} = \sum \text{stock\_quants.cantidad}$ (ubicaciones `interna` y `dedicada`).
- $\text{Reservado} = \sum \text{salidas en Borrador (entrega de venta + remito\_taller)} + \sum \text{consumos pendientes de OP } (\text{stock\_consumido} = 0)$.
- $\text{Disponible} = \text{Físico} - \text{Reservado}$.
- $\text{Próximo} = \text{Físico} + \text{Entradas previstas} - \text{Salidas previstas}$ *(sin restar dos veces el reservado)*.

### Modelo y reglas de transición
- Actualizar `stock_quants.cantidad_reservada` dentro de `BaseRepository.transaction()` al crear/modificar/anular operaciones de salida en `Borrador` y al confirmarlas (liberando la reserva al descontar físico).
- Eliminar el fallback a `productos.stock` en `v_productos`.

### Criterios de aceptación y tests requeridos
- Confirmar una `entrega` en `Borrador` descuenta simultáneamente `cantidad` y `cantidad_reservada` sin dejar saldo negativo en `cantidad_reservada`.
- Anular la venta o borrar el `Borrador` libera `cantidad_reservada`.
- Test en `tests/inventarioAvanzado.test.js` cubriendo reserva por Venta + OP, liberación por confirmación y liberación por anulación.

---

## 2. Asistente de Ajustes de Stock y Carga Inicial

### Alcance técnico
- Canalizar toda carga de stock inicial y ajuste manual mediante `OperacionStockService.createOperacionStock({ tipo: 'ajuste', ... })` + confirmación inmediata opcional.
- Exigir `lote_id` cuando `producto_plantillas.requiere_lote = 1` (o permitir resolución/creación de lote desde el asistente).
- Exigir `motivo` obligatorio para trazabilidad en `operaciones_stock.motivo` y `movimientos_stock`.

### Criterios de aceptación
- Cero escrituras directas sobre `stock_quants` o `productos.stock`.
- Acceso directo desde Existencias (`/inventario`) y Productos (`/productos`).

---

## 3. Paginación Server-Side para Tablas de Alto Volumen

### Tablas objetivo
`movimientos_stock`, `asientos`, `ventas`, `compras`, `operaciones_stock`.

### Especificación API y UI
- **Backend (`QueryBuilder` + rutas):** soportar query params `?page=1&pageSize=50&search=...&sortBy=...&sortDir=DESC`, devolviendo `{ items, total, page, pageSize }`.
- **Frontend (`tableEngine.js`):** agregar modo opcional `serverSide: true` con callback `onPageChange({ page, pageSize, sortBy, sortDir })` manteniendo compatibilidad con `paginate: true` client-side.

---

## 4. Homologación ARCA / AFIP en Producción

### Alcance técnico
- Validar flujo completo con certificados reales de Homologación/Producción en `empresa_config` y `afipService.js`:
  - Renovación automática de Ticket de Acceso (`WSAA`) ante vencimiento.
  - Persistencia obligatoria de `cae`, `cae_vto` y `afip_resultado` en `ventas` al aprobar `WSFEv1`.
  - Manejo explícito de rechazos (`Resultado = R` / observaciones AFIP) sin marcar comprobante como emitido fiscalmente, permitiendo reintento limpio.
- Tests con mocks de XML SOAP en `tests/afip.test.js` para todos los códigos de comprobante (`FA-A/B/C`, `NC-A/B/C`, `ND-A/B/C`).

---

## 5. Tareas Contextuales (`referencia_tipo` / `referencia_id`) — [COMPLETADO]

### Alcance técnico
- Filtro `GET /api/tareas?referencia_tipo=...&referencia_id=...` en `tareaRoutes.js` / `tareaService.js`.
- Tab automático **Tareas** en `mountDetailView` (`public/lib/engine/detailEngine.js` + `contextTasksTab.js`) para todas las fichas con `meta` (Órdenes, Pedidos, Ventas, Compras, Contactos, Empleados).

---

## 6. Deuda Técnica Arquitectónica (POO + Frontend SSOT)

- **Backend POO (`src/modules/*/services/`):** `47` servicios con clase POO+DI (`0` pendientes procedurales detectados por `scripts/auditRules.mjs`).
- **Frontend SSOT (`public/modules/*/views/`):** 0 usos restantes de `toLocaleString()` (limpieza completada), más motor de tutoriales `tourEngine.js` con cobertura en los 16 módulos.

---

## 7. Módulo Opcional de Reclutamiento (RRHH)

### Alcance técnico
- **Puestos / Búsquedas abiertas (`puestos_trabajo`):** cargo, sector/taller, cantidad de vacantes, descripción, requisitos y estado (`Abierta`, `Pausada`, `Cerrada`).
- **Pipeline Kanban de Postulantes (`postulantes`):** etapas configurables (*Postulación Inicial*, *Preselección*, *Entrevista*, *Propuesta*, *Contratado*, *Descartado*), fuente (LinkedIn, referido, portal), puntuación, notas de entrevista, CV adjunto y motivo de rechazo.
- **Conversión 1-clic a Empleado:** acción **"Contratar"** desde postulante en etapa final que crea automáticamente su registro en `empleados` y su contrato inicial en `empleado_contratos`.
