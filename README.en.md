<div align="center">
  <img src=".github/assets/logo.svg" alt="Vanguard — Industrial ERP & MES" width="560" />

  <p><strong>Language / Idioma:</strong> <a href="README.md">🇪🇸 Español</a> | 🇺🇸 English</p>

  <h3>Vanguard ERP: Zero-dependency open-source ERP with MRP & MES, Accounting, POS & ARCA E-Invoicing for Argentine SMBs</h3>

  <p>
    <img src="https://img.shields.io/badge/Status-Active%20Development%20(v0.2.0)-orange?style=flat-square" alt="Active Development" />
    <img src="https://img.shields.io/badge/License-GPL--3.0-blue?style=flat-square" alt="GPL-3.0" />
    <img src="https://img.shields.io/badge/Node.js-22.5%2B%20%7C%2024-339933?style=flat-square&logo=node.js&logoColor=white" alt="Node.js" />
    <img src="https://img.shields.io/badge/SQLite-Native%20(node%3Asqlite)-003B57?style=flat-square&logo=sqlite&logoColor=white" alt="Native SQLite" />
    <img src="https://img.shields.io/badge/Dependencies-Zero%20external-2B6CB0?style=flat-square" alt="Zero Dependencies" />
    <img src="https://img.shields.io/badge/Fiscal-ARCA%20(AFIP)-FFC241?style=flat-square&labelColor=0F1F2A" alt="ARCA / AFIP" />
    <img src="https://img.shields.io/badge/Deployment-Local--First%20%2F%20Zero%20Exposure-0F1F2A?style=flat-square" alt="Zero Exposure" />
  </p>

  <blockquote>
    <strong>Note:</strong> This project is currently in <strong>active development (v0.2.0)</strong>. Schemas and features may evolve before <code>1.0</code>.
  </blockquote>

  <p>
    <a href="#-what-is-vanguard">What is Vanguard?</a> •
    <a href="#-core-modules">Modules</a> •
    <a href="#-tech-stack">Tech Stack</a> •
    <a href="#-quick-start">Quick Start</a> •
    <a href="#-documentation-map">Documentation</a>
  </p>
</div>

---

## 💡 What is Vanguard?

**Vanguard ERP (`vng-erp`)** is an open-source **ERP with MRP & MES** for Argentine SMBs that unifies **production planning & shop-floor execution (MRP/MES)**, **double-entry inventory**, **POS & commercial sales**, **CRM & commissions**, **double-entry accounting**, **LCT payroll**, and **ARCA (AFIP) electronic invoicing** in a single self-hosted platform.

Built with **zero npm runtime dependencies** (`package.json` has no `dependencies`), pure **Node.js ESM**, native **`node:sqlite` (`WAL` mode)**, a custom **PDF 1.4 + QR generator**, and a **Vanilla JS SPA** — designed for local-first reliability without per-seat licensing.

| Pillar | What it means in practice |
| :--- | :--- |
| ⚡ **Zero Dependencies** | Runs on pure **Node.js** and native **SQLite** (`node:sqlite`), with no external frameworks, ORMs, or third-party PDF libraries. |
| 🔒 **Local-First / Zero Exposure** | Runs on an office LAN server. Even **WooCommerce** and **Mercado Libre** sync uses outbound polling/workers without exposing ports to the internet. |
| 🇦🇷 **Full Argentina Localization** | Electronic invoicing (`WSAA`/`WSFEv1`/`WSCDC`), fiscal QR codes, withholdings/perceptions, *Libro IVA Digital*, *Libro de Sueldos Digital*, and LCT payslips. |
| 📒 **Automated Double-Entry** | Sales, purchases, payments, deliveries (COGS/CMV), and payroll automatically post balanced accounting entries and immutable stock movements inside ACID `SAVEPOINT` transactions. |

---

## 🧩 Core Modules

### 1. 🏭 Manufacturing & Production (MES)
- **BOM / Recipes & Tech Sheets:** Multi-level structures with raw materials, labor, production stages, scrap tracking, and cost history.
- **Size Curves & Variants:** Matrix management for product templates and variants (size, color, material).
- **Stage-based Production Orders:** Internal/external workshop tracking, partial completions, scrap, and automated Purchase Order suggestions on stock shortages.

### 2. 📦 Double-Entry Inventory & Traceability
- **Immutable Stock (`stock_quants`):** Balances derive strictly from `movimientos_stock`; direct balance edits are blocked.
- **Multi-Warehouse:** Physical warehouses and virtual locations (`TALLER-EXT`, `PROD-TERM`, etc.).
- **Lots, Expiration & Backorders:** Lot traceability, partial receptions with automatic backorders, and projected stock flow.

### 3. 🛒 Commercial, POS, CRM & E-Commerce
- **Point of Sale (`/pos`) & Barcode Scanner:** Cash register sessions, blind/expected cash count, HID/input barcode scanning (`barcodeScanner.js`), keyboard shortcuts (`F2–F12`), mixed payments, and `ESC/POS` or `PDF` tickets.
- **Sales & Purchasing:** Quotes, Purchase Orders, Invoices, Delivery Notes (`Remitos R/X`), and linked Credit/Debit Notes with automatic stock reversal and ledger allocation.
- **Omnichannel CRM, Outbox & Commissions:** Opportunity pipeline (`/crm/pipeline`) with stage detail view and multi-product interest selection, mandatory loss reasons with automatic stock-waitlist alerts, omnichannel contact timeline, idempotent Outbox (`FluentCRM`, `WhatsApp`, `Telegram`, `Mailchimp`), RFM analytics (`/crm/analiticas`), and sales commissions (`/crm/comisiones`) payable via Payroll or Supplier ledger.
- **Projects, Workspace, BlockEditor & Contracts:** Unified project management (`/proyectos`), milestones, subtasks, Gantt view, time logs, **My Day** (`/mi-dia`), global calendar, slash-command **BlockEditor** (`/texto`, `/tabla`, `/checklist`, etc.), wiki knowledge base, case files, contracts with clauses & native e-signature (`/firmar/:token`), formula-safe spreadsheets, and custom dashboards.
- **Automatic COGS (CMV):** Automatic Cost of Goods Sold entries on delivery confirmation or cancellation.
- **WooCommerce & Mercado Libre:** Multi-store outbound two-way sync for catalog, orders, customers, prices, and post-commit stock updates.

### 4. 💰 Accounting, Treasury, Fixed Assets & Payroll
- **Double-Entry Accounting:** Configurable chart of accounts, event-driven journal entries (`domainBus`), N-to-N allocations, multi-currency FX differences, bank reconciliation, and fiscal year closing.
- **Treasury & Check Portfolio:** Cash/bank/wallet accounts, multi-method collections/payments, and full check lifecycle (in-hand, deposited, endorsed, bounced, deferred own checks) with cashflow projections.
- **Fixed Assets:** Asset register, automated monthly depreciation entries, and accounting write-offs.
- **Payroll (Argentina):** Employee files, labor contracts, national holidays, LCT vacation balances, leave approval & monthly team calendar, work entries (overtime 50%/100%, holidays, bonuses), statutory payslips (Art. 140 LCT), and ARCA *Libro de Sueldos Digital* / *F.931* exports.

### 5. 🧾 Electronic Invoicing & Tax Compliance (ARCA / AFIP)
- **E-Invoicing (`WSAA` / `WSFEv1` / `WSCDC`):** Native CMS/PKCS#7 signing, access ticket caching, CAE authorization, Emisor × Receptor tax rules, and fiscal QR rendering.
- **Tax Books & Withholdings:** IIBB / Income / VAT perceptions and withholdings, PDF certificates, and *Libro IVA Digital* / *SICORE* / *SIFERE* exports.

### 6. 📄 Native PDF, Label Printing, Spool & Data Exchange
- **Zero-Dependency PDF 1.4 Engine:** Custom `PdfDocument` (`BasePrintDocument` + `PdfTheme`) supporting `A4`, `A5`, `ticket80`, `ticket58`, multi-page tables, and QR codes.
- **Thermal Labels & Print Spool:** `ZPL`, `TSPL`, and multi-column `PDF` label exporters (with/without price presets, price lists, lots, locations, quants), EAN-13 generation, and printer/spool queue management in `/config`.
- **Import / Export, REST API v1 & Webhooks:** Atomic CSV bulk import, JSON round-trip exchange across databases, contextual tasks on every detail view (`mountDetailView`), public `/api/v1/*` REST API with API Keys, native booleans (`true`/`false`), server-side pagination, `cf_*` filters, OpenAPI spec, and `HMAC-SHA256` Webhooks.

---

## 🛠️ Tech Stack

| Layer | Technology |
|---|---|
| **Runtime** | Node.js ESM (`22.5+` / `24 LTS`), **zero external dependencies** |
| **Static Type-Checking** | Pure JS with JSDoc; `tsconfig.json` is used only for static IDE/checkJs checks during development, with **no build step** and no emitted TypeScript |
| **Database** | Native SQLite (`node:sqlite`, `WAL` mode), multi-company by tax ID (`empresa_id`) plus per-session `.sqlite` database manager |
| **Backend** | Native `node:http` + Vertical Modular Monolith (`ModuleRegistry` 17-module DAG, declarative per-module ACL), `AsyncLocalStorage` multi-company/multi-DB context, OOP + DI services (`61` services), REST API v1 & Webhooks |
| **Frontend** | Vanilla ESM modular SPA in `public/` (declarative micro-router, UI engines & `BlockEditor` in `public/lib/engine/`) |
| **Printing** | Custom PDF 1.4 builder + `ZPL` / `TSPL` / `ESC/POS` spool adapters |
| **Integrations** | ARCA/AFIP (`WSAA`/`WSFEv1`/`WSCDC`), WooCommerce, Mercado Libre, FluentCRM, WhatsApp, Telegram, Mailchimp |

---

## 🚀 Quick Start

[![Open in GitHub Codespaces](https://github.com/codespaces/badge.svg)](https://codespaces.new/sarthouse/vng-erp)

> **Live Demo in Codespaces:** automatically boots the ERP with seeded demo data (`admin` / `admin123`) with zero local setup.

```bash
# 1. Configure environment
cp .env.example .env

# 2. Start server (default http://localhost:3000) or double-click iniciar.bat on Windows
npm start

# 3. Run full test suite (175 tests on node:test)
node --test tests/*.test.js

# 4. Run architecture and security audits
node scripts/auditRules.mjs
node scripts/securityAudit.mjs
```

> **Windows / PowerShell:** use `Copy-Item .env.example .env` and `node --test tests/*.test.js`.

---

## 📊 Current Status & Limits

- **Verified coverage:** business logic, state machines, double-entry accounting, warehouse/quant inventory, payroll, native PDF/SMTP engines, REST API v1, Webhooks, and security controls are covered by **175 automated tests** (`node --test tests/*.test.js`) plus static audits (`auditRules.mjs` and `securityAudit.mjs`).
- **External integrations in tests:** **ARCA/AFIP** (`WSAA`/`WSFEv1`/`Padron`/`WSCDC`), **WooCommerce**, **Mercado Libre**, and **SMTP** are tested locally against network mocks; before enabling live fiscal production for a company, run an end-to-end test invoice against ARCA's homologation environment with a real certificate.
- **Write concurrency:** SQLite in `WAL` mode with `busy_timeout` is designed for small-to-medium office/workshop LAN deployments (1–5 concurrent stations).

---

## ❓ Frequently Asked Questions (FAQ)

**Is there an open-source ERP for Argentina with ARCA (AFIP) electronic invoicing?**
Yes. Vanguard ERP implements `WSAA` authentication, `WSFEv1` CAE requests (including `CondicionIVAReceptorId`, perceptions/tributes, foreign currency `CanMisMonExt`, services, FCE MiPyME, and associated credit/debit notes), Padron A5 lookups, and `WSCDC` verification in pure Node.js, alongside *Libro IVA Digital*, *SICORE*, *SIFERE*, and *Libro de Sueldos Digital* exports.

**How does it sign CMS/PKCS#7 for WSAA using only `node:crypto`?**
`src/services/afip/afipCrypto.js` builds the ASN.1/DER `SignedData` PKCS#7 structure directly and signs the `TRA` XML with an RSA 2048 key via `crypto.createSign('RSA-SHA256')`, avoiding third-party wrappers or native OpenSSL CLI calls.

**Can it run on a LAN without internet or opening router ports?**
Yes. Daily operations (POS, inventory, MRP/MES, accounting, PDFs, and thermal printers) run local-first. External integrations (WooCommerce, Mercado Libre, and SMTP) use outbound polling/queues without exposing inbound ports.

**How does it handle multiple tax IDs (CUITs) or legal entities?**
It supports two independent levels: multiple companies/CUITs inside the same SQLite database (`empresa_id` isolated per request via `AsyncLocalStorage`) and a session-scoped database manager to switch, duplicate, or back up separate `.sqlite` files.

**Why is there a `tsconfig.json` if the project doesn't use TypeScript?**
The code runs directly in Node.js and browsers with zero transpilation or build step. `tsconfig.json` is only used for static type-checking (`checkJs`) over JSDoc annotations during development.

---

## 📚 Documentation Map

| Document | Contents |
|---|---|
| [`DEVELOPMENT_RULES.md`](DEVELOPMENT_RULES.md) | SSOT rules: ORM (`BaseRepository`/`QueryBuilder`), ACID, SOLID/OOP, Seed, Verification, and Frontend rules |
| [`docs/ARQUITECTURA.md`](docs/ARQUITECTURA.md) | Layered architecture, `SAVEPOINT` + `domainBus` lifecycle, SPA, and modular CSS |
| [`docs/FLUJOS_FUNCIONALES.md`](docs/FLUJOS_FUNCIONALES.md) | End-to-end state diagrams, Impact Matrix, and `domainBus` event catalog |
| [`docs/SPECS_TECNICAS.md`](docs/SPECS_TECNICAS.md) | Domain ER diagrams (`MODELS`), `/api/*` endpoint catalog, Fiscal AR, and UI engine contracts |
| [`docs/ROADMAP_Y_SPECS_PENDIENTES.md`](docs/ROADMAP_Y_SPECS_PENDIENTES.md) | Actionable technical specs for upcoming features |
