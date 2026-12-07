import { BaseRepository } from '../core/BaseRepository.js';
import { MODELS } from '../db/models.js';
import { defaultModuleRegistry } from '../core/moduleRegistry.js';

const empresaCfgRepo = new BaseRepository({ model: MODELS.empresa_config });

export function getEnabledModuleIdsForCurrentDb(registry = defaultModuleRegistry) {
  let dbApps = null;
  try {
    const cfg = empresaCfgRepo.query().orderBy('id', 'ASC').get();
    const raw = String(cfg?.apps_activas_json || '').trim();
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) dbApps = parsed.join(',');
    }
  } catch { /* sin DB activa o tabla aún no migrada */ }

  const envCsv = process.env.INSTALLED_APPS;
  if (envCsv && String(envCsv).trim() !== '' && String(envCsv).trim() !== '*') {
    return registry.getEnabledIds(envCsv);
  }
  return registry.getEnabledIds(dbApps);
}

export function isModuleEnabledForCurrentDb(moduleId, registry = defaultModuleRegistry) {
  return getEnabledModuleIdsForCurrentDb(registry).has(String(moduleId));
}

export function toggleModuleForCurrentDb(moduleId, enable, { cascade = false } = {}, user = null, registry = defaultModuleRegistry) {
  const currentSet = getEnabledModuleIdsForCurrentDb(registry);
  const { enabledSet, changed } = registry.computeToggledApps(currentSet, moduleId, Boolean(enable), { cascade });

  const activeIds = registry.topoSort()
    .filter(m => enabledSet.has(m.id) && m.kind === 'app')
    .map(m => m.id);

  const cfg = empresaCfgRepo.query().orderBy('id', 'ASC').get();
  if (!cfg) throw new Error('Configuración de empresa no encontrada.');
  empresaCfgRepo.update(cfg.id, { apps_activas_json: JSON.stringify(activeIds) }, user);

  return {
    changed,
    modules: registry.listManifests(enabledSet),
  };
}
