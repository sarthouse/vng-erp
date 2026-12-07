/**
 * FrontendModuleRegistry — Registro de módulos/apps para rutas y navegación.
 * Permite habilitar/deshabilitar apps sin tocar el router central.
 */

export class FrontendModuleRegistry {
  constructor() {
    this.modules = new Map();
    this.enabledApps = null; // null = todas habilitadas por defecto
  }

  register(mod) {
    if (!mod || !mod.id) {
      throw new Error('El módulo frontend requiere un id.');
    }
    this.modules.set(mod.id, {
      id: mod.id,
      label: mod.label || mod.id,
      kind: mod.kind || 'app',
      navGroup: mod.navGroup || null,
      navItems: Array.isArray(mod.navItems) ? mod.navItems : [],
      routes: Array.isArray(mod.routes) ? mod.routes : [],
    });
    return this.modules.get(mod.id);
  }

  setEnabledApps(appIds) {
    if (!Array.isArray(appIds)) {
      this.enabledApps = null;
      return;
    }
    this.enabledApps = new Set(appIds.map(String));
  }

  isEnabled(id) {
    const mod = this.modules.get(id);
    if (!mod) return false;
    if (mod.kind !== 'app' || this.enabledApps === null) return true;
    return this.enabledApps.has(id);
  }

  getEnabledRoutes() {
    const out = [];
    for (const mod of this.modules.values()) {
      if (!this.isEnabled(mod.id)) continue;
      out.push(...mod.routes);
    }
    return out;
  }

  getEnabledNavItems() {
    const out = [];
    for (const mod of this.modules.values()) {
      if (!this.isEnabled(mod.id)) continue;
      out.push(...mod.navItems);
    }
    return out;
  }

  listModules() {
    return [...this.modules.values()].map(m => ({
      id: m.id,
      label: m.label,
      kind: m.kind,
      enabled: this.isEnabled(m.id),
    }));
  }
}

export const defaultFrontendRegistry = new FrontendModuleRegistry();
