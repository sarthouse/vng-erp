/**
 * ModuleRegistry — Equivalente ligero a INSTALLED_APPS para Monolito Modular.
 * Registra manifiestos de módulos/apps, valida dependencias acíclicas (DAG),
 * resuelve orden topológico y expone proveedores/listeners/workers/rutas.
 */

export const MODULE_KINDS = Object.freeze({
  CORE: 'core',
  BASE: 'base',
  APP: 'app',
});

export class ModuleRegistry {
  constructor() {
    this.manifests = new Map();
    this.providers = new Map();
  }

  register(manifest) {
    if (!manifest || !manifest.id) {
      throw new Error('Todo módulo debe declarar un id único.');
    }
    const id = String(manifest.id).trim();
    const kind = manifest.kind || MODULE_KINDS.APP;
    if (!Object.values(MODULE_KINDS).includes(kind)) {
      throw new Error(`Tipo de módulo inválido para "${id}": ${kind}`);
    }
    const normalized = {
      id,
      name: manifest.name || id,
      kind,
      requires: Array.isArray(manifest.requires) ? [...manifest.requires] : [],
      models: manifest.models || {},
      permissions: Array.isArray(manifest.permissions) ? [...manifest.permissions] : [],
      routes: typeof manifest.routes === 'function' ? manifest.routes : null,
      routePrefixes: Array.isArray(manifest.routePrefixes) ? [...manifest.routePrefixes] : [],
      registerListeners: typeof manifest.registerListeners === 'function' ? manifest.registerListeners : null,
      registerProviders: typeof manifest.registerProviders === 'function' ? manifest.registerProviders : null,
      startWorkers: typeof manifest.startWorkers === 'function' ? manifest.startWorkers : null,
    };
    this.manifests.set(id, normalized);
    return normalized;
  }

  registerProvider(key, impl) {
    this.providers.set(String(key), impl);
  }

  getProvider(key, fallback = null) {
    return this.providers.has(String(key)) ? this.providers.get(String(key)) : fallback;
  }

  validateGraph() {
    const state = new Map(); // 0/undefined = unvisited, 1 = visiting, 2 = visited
    const stack = [];

    const visit = (id) => {
      const st = state.get(id);
      if (st === 2) return;
      if (st === 1) {
        const cycle = [...stack.slice(stack.indexOf(id)), id].join(' -> ');
        throw new Error(`Dependencia circular detectada entre módulos: ${cycle}`);
      }
      const mod = this.manifests.get(id);
      if (!mod) throw new Error(`Módulo requerido no registrado: ${id}`);

      state.set(id, 1);
      stack.push(id);
      for (const dep of mod.requires) {
        if (!this.manifests.has(dep)) {
          throw new Error(`El módulo "${id}" requiere "${dep}", pero no está registrado.`);
        }
        visit(dep);
      }
      stack.pop();
      state.set(id, 2);
    };

    for (const id of this.manifests.keys()) {
      visit(id);
    }
    return true;
  }

  topoSort() {
    this.validateGraph();
    const visited = new Set();
    const sorted = [];

    const dfs = (id) => {
      if (visited.has(id)) return;
      visited.add(id);
      const mod = this.manifests.get(id);
      for (const dep of mod.requires) dfs(dep);
      sorted.push(mod);
    };

    for (const id of this.manifests.keys()) dfs(id);
    return sorted;
  }

  getEnabledIds(installedAppsCsv = process.env.INSTALLED_APPS) {
    const sorted = this.topoSort();
    if (!installedAppsCsv || String(installedAppsCsv).trim() === '' || String(installedAppsCsv).trim() === '*') {
      return new Set(sorted.map(m => m.id));
    }
    const requested = new Set(
      String(installedAppsCsv)
        .split(',')
        .map(s => s.trim())
        .filter(Boolean)
    );
    const enabled = new Set();
    const addWithDeps = (id) => {
      if (enabled.has(id)) return;
      const mod = this.manifests.get(id);
      if (!mod) return;
      for (const dep of mod.requires) addWithDeps(dep);
      enabled.add(id);
    };
    for (const mod of sorted) {
      if (mod.kind !== MODULE_KINDS.APP || requested.has(mod.id)) {
        addWithDeps(mod.id);
      }
    }
    return enabled;
  }

  isEnabled(id, enabledSet = null) {
    const set = enabledSet || this.getEnabledIds();
    return set.has(String(id));
  }

  bootProviders(enabledSet = null) {
    const enabled = enabledSet || this.getEnabledIds();
    for (const mod of this.topoSort()) {
      if (enabled.has(mod.id) && mod.registerProviders) {
        mod.registerProviders(this);
      }
    }
  }

  bootListeners(bus, enabledSet = null) {
    const enabled = enabledSet || this.getEnabledIds();
    for (const mod of this.topoSort()) {
      if (enabled.has(mod.id) && mod.registerListeners) {
        mod.registerListeners(bus, this);
      }
    }
  }

  startAllWorkers(enabledSet = null) {
    const enabled = enabledSet || this.getEnabledIds();
    for (const mod of this.topoSort()) {
      if (enabled.has(mod.id) && mod.startWorkers) {
        mod.startWorkers(this);
      }
    }
  }

  listManifests(enabledSet = null) {
    const enabled = enabledSet || this.getEnabledIds();
    return this.topoSort().map(m => ({
      id: m.id,
      name: m.name,
      kind: m.kind,
      requires: m.requires,
      enabled: enabled.has(m.id),
      routePrefixes: m.routePrefixes,
      permissions: m.permissions,
    }));
  }
}

export const defaultModuleRegistry = new ModuleRegistry();
