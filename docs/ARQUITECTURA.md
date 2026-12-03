# Arquitectura Técnica — Vanguard Production (`vng-prod`)

> Las reglas normativas de diseño, POO, ORM, ACID y seguridad viven exclusivamente en [`DEVELOPMENT_RULES.md`](../DEVELOPMENT_RULES.md). Este documento describe la arquitectura estructural y el flujo de ejecución del sistema.

---

## 1. Arquitectura en Capas (Backend)

El servidor HTTP nativo (`server.js`) recibe cada request, aplica cabeceras de seguridad, valida el host (`isAllowedHost`), resuelve la base SQLite desde la cookie firmada `calc_db` y ejecuta el pipeline completo dentro de un contexto `AsyncLocalStorage` (`runWithDatabase`).

```mermaid
flowchart TD
    REQ["Request HTTP /api/*"] --> SEC["server.js + middlewares/security.js<br/>Headers, Host, Log"]
    SEC --> ALS["db/connection.js<br/>resolveRequestDatabase + runWithDatabase (ALS)"]
    ALS --> API["routes/api.js<br/>handleDbRoutes, Sesion (calc_sid), RBAC por prefijo"]
    API --> RT["routes/*Routes.js<br/>Parseo JSON/PDF y respuesta"]
    RT --> SVC["services/<dominio>/*Service.js<br/>Clases POO + Facade + Helpers"]
    SVC --> SM["core/stateMachine.js<br/>Validacion declarativa de transiciones"]
    SVC --> BUS["core/eventBus.js (domainBus)<br/>Listeners sincronos por prioridad"]
    SVC --> REPO["core/BaseRepository.js + QueryBuilder.js<br/>Validacion SSOT + SAVEPOINT re-entrante"]
    BUS --> REPO
    REPO --> DB[("node:sqlite (WAL)<br/>./db/<nombre>.sqlite")]
```

### Responsabilidad por directorio (`src/`)

| Carpeta / Archivo | Rol arquitectónico |
|---|---|
| `server.js` | Servidor `node:http`, estáticos SPA desde `public/`, logging HTTP (`hrtime`), arranque de workers (`startWooPollingWorker`, `startMeliPollingWorker`) y `shutdown` ordenado |
| `src/config/env.js` | Carga `.env` y expone `ENV` |
| `src/middlewares/security.js` | Cabeceras de seguridad HTTP, resolución de IP y rate limiting |
| `src/core/` | `BaseRepository.js` (CRUD tipado, auditoría, `SAVEPOINT`), `QueryBuilder.js` (SQL parametrizado con whitelisting), `schemaBuilder.js` (DDL desde `MODELS`), `stateMachine.js`, `eventBus.js`, `logger.js` |
| `src/db/` | `models.js` (SSOT de tablas/vistas), `schema.js` (migración idempotente al abrir base), `seed.js` (`seedBase` vs `seedDemo`), `connection.js` (pool por archivo + `AsyncLocalStorage`) |
| `src/routes/` | `api.js` (despachador, gate RBAC, `handlePdfPrint`) y 15 módulos `*Routes.js` |
| `src/services/` | Reglas de negocio por dominio + `domainEvents.js` (suscriptores cross-domain) + `print/` (maquetación PDF nativa POO sobre `BasePrintDocument` y `PdfTheme`) |

---

## 2. Ciclo de Vida Transaccional y Eventos (`SAVEPOINT` + `domainBus`)

Todas las operaciones compuestas corren bajo `BEGIN IMMEDIATE` en `BaseRepository.transaction()`. Si un listener de `domainBus` o helper interno invoca otra transacción, `BaseRepository` detecta `this.db.isTransaction === true` y abre un `SAVEPOINT` re-entrante. Cualquier excepción revierte todo atómicamente. Las integraciones externas salientes (WooCommerce, Mercado Libre) se ejecutan post-commit vía `setImmediate` + `runWithDatabase(dbName, ...)`.

```mermaid
sequenceDiagram
    participant R as Ruta HTTP
    participant S as Servicio POO (ej. VentaService)
    participant B as domainBus
    participant L as Listener (domainEvents.js)
    participant DB as BaseRepository / SQLite (WAL)

    R->>S: createVenta(payload, user)
    S->>DB: repo.transaction() -> BEGIN IMMEDIATE
    S->>DB: validar y persistir cabecera + lineas
    S->>B: domainBus.emit("venta.confirmada", ctx)
    B->>L: ejecutar listeners sincronos (priority 20 -> 10)
    L->>DB: repo.transaction() -> SAVEPOINT sp_xxx
    alt Exito en todos los listeners
        DB-->>L: RELEASE SAVEPOINT sp_xxx
        L-->>B: ok
        B-->>S: ok
        S->>DB: COMMIT
        opt Sincronizacion externa no bloqueante
            B--)DB: setImmediate(runWithDatabase -> syncStock)
        end
        S-->>R: 201 Created
    else Falla cualquier paso o listener
        DB-->>L: ROLLBACK TO SAVEPOINT sp_xxx
        L-->>B: lanza Error (fail-fast)
        B-->>S: propaga Error
        S->>DB: ROLLBACK completo
        S-->>R: 400 / 500 (cero cambios persistidos)
    end
```

---

## 3. Arquitectura Frontend SPA (`public/`)

El frontend es una Single Page Application en **Vanilla ESM** sin bundler ni framework externo.

### Shell, Navegación y Ciclo de Vida
- **`public/index.html` + `public/app.js`**: montan el shell lateral (`public/lib/appShell.js`, donde `NAV_GROUPS` define secciones filtradas por `perm` del usuario) y registran las rutas de vistas.
- **`public/router.js`**: resuelve rutas SPA y expone `registerRouteUnmount(fn)` para ejecutar limpieza de listeners/timers al navegar fuera de una vista, además de re-observar selects mejorados (`enhanceAllSelects`, `observeSelects`).
- **Impresión**: toda salida imprimible llama a `/api/print/*-pdf` mediante `openPdfFromEndpoint` (sin ventanas `about:blank`).

### Motores Declarativos (`public/lib/engine/`, exportados desde `index.js`)

| Motor | Archivo | Responsabilidad |
|---|---|---|
| Tablas | `tableEngine.js` | Listados con paginación, ordenamiento, columnas configurables (`localStorage`), selección múltiple, acciones masivas, CSV y agrupamiento jerárquico (`groupBy`) |
| Grilla Editable | `sheetEngine.js` | Tabla tipo hoja de cálculo (`renderSpreadsheetTable`) con edición inline, navegación por teclado y pegado TSV |
| Ficha ERP | `detailEngine.js` | Vista de detalle (`mountDetailView`) con breadcrumb, statusbar + stepper, smart buttons, tabs con memoria por ruta y sidebar |
| Layout de Página | `layoutEngine.js` | `mountPageView`, `renderKpiStrip`, `renderFilterBar`, `renderViewSwitcher` |
| Vistas Alternativas | `viewsEngine.js` | `renderKanbanBoard` (drag & drop), `renderGanttChart`, `renderGroupedList`, `renderHierarchyTree` |
| Modales | `modalEngine.js` | Único sistema de diálogos (`createModal`, `showAlertModal`, `showConfirmModal`, `showPromptModal`, `showFormModal`) |
| Formularios | `formEngine.js` | `mountFormFields` declarativo |
| Matrices y Gráficos | `matrixEngine.js`, `chartEngine.js` | `renderMatrixTable` (flujo de stock) y `renderComboFlowChart` |

### Arquitectura CSS Modular (`public/styles/`)

`public/styles.css` importa hojas modulares ordenadas por especificidad:
1. `tokens.css` — Variables de diseño (colores, tipografía, espaciados, radios, sombras).
2. `layout.css` — Estructura del shell, sidebar y contenedores principales.
3. `components.css` — Botones, badges, tarjetas, inputs y dropdowns.
4. `engines.css` — Estilos dedicados a `tableEngine`, `detailEngine`, `sheetEngine`, `modalEngine` y `viewsEngine`.
5. `views.css` — Ajustes específicos de pantallas.
6. `utilities.css` — Clases utilitarias (`mb-sm`, alineaciones, etc.).
7. `responsive.css` — Breakpoints móviles y tablet.
