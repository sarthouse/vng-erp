import { AsyncLocalStorage } from 'node:async_hooks';

const empresaStorage = new AsyncLocalStorage();

export function runWithEmpresa(empresaId, fn) {
  const id = empresaId !== null && empresaId !== undefined ? Number(empresaId) : null;
  return empresaStorage.run({ empresaId: Number.isFinite(id) && id > 0 ? id : null }, fn);
}

export function getActiveEmpresaId() {
  return empresaStorage.getStore()?.empresaId ?? null;
}
