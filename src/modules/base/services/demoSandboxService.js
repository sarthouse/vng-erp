import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { ENV } from '../../../config/env.js';
import { DB_DIR, getDbPath, getConnection, closeConnection, initDb } from '../../../db.js';

const DEMO_PREFIX = 'demo_s_';

export class DemoSandboxService {
  constructor({ dbDir = DB_DIR, env = ENV } = {}) {
    this.dbDir = dbDir;
    this.env = env;
  }

  isDemoDbName(name) {
    return typeof name === 'string' && /^demo_s_[a-f0-9]{10,24}$/.test(name);
  }

  listSessionDemos() {
    fs.mkdirSync(this.dbDir, { recursive: true });
    return fs.readdirSync(this.dbDir)
      .filter(f => f.startsWith(DEMO_PREFIX) && f.endsWith('.sqlite'))
      .map((file) => {
        const full = path.join(this.dbDir, file);
        try {
          const stat = fs.statSync(full);
          return {
            name: file.slice(0, -'.sqlite'.length),
            fullPath: full,
            mtimeMs: stat.mtimeMs,
          };
        } catch {
          return null;
        }
      })
      .filter(Boolean)
      .sort((a, b) => a.mtimeMs - b.mtimeMs);
  }

  cleanupExpiredDemos({ maxAgeMs = this.env.DEMO_TTL_HOURS * 3600 * 1000 } = {}) {
    const now = Date.now();
    let removed = 0;
    for (const item of this.listSessionDemos()) {
      if (now - item.mtimeMs > maxAgeMs) {
        this._removeDbFiles(item.name);
        removed += 1;
      }
    }
    return removed;
  }

  _removeDbFiles(dbName) {
    try { closeConnection(dbName); } catch { /* ignore */ }
    for (const ext of ['', '-wal', '-shm']) {
      const target = `${getDbPath(dbName)}${ext}`;
      try {
        if (fs.existsSync(target)) fs.rmSync(target, { force: true, maxRetries: 3, retryDelay: 30 });
      } catch { /* ignore transient lock */ }
    }
  }

  startDemoSession({ existingDb = '', reset = false } = {}) {
    if (!this.env.DEMO_MODE) {
      const err = new Error('El modo demo aislado por sesión no está habilitado.');
      err.status = 403;
      throw err;
    }

    this.cleanupExpiredDemos();

    if (!reset && this.isDemoDbName(existingDb) && fs.existsSync(getDbPath(existingDb))) {
      const now = new Date();
      try { fs.utimesSync(getDbPath(existingDb), now, now); } catch { /* ignore */ }
      return {
        dbName: existingDb,
        reused: true,
        ttlHours: this.env.DEMO_TTL_HOURS,
      };
    }

    const activeDemos = this.listSessionDemos();
    if (activeDemos.length >= this.env.DEMO_MAX_INSTANCES) {
      // Reciclar la instancia demo más antigua para no saturar disco
      const oldest = activeDemos[0];
      if (oldest) this._removeDbFiles(oldest.name);
    }

    const templatePath = getDbPath('demo');
    if (!fs.existsSync(templatePath)) {
      initDb('demo');
      closeConnection('demo');
    } else {
      try {
        const conn = getConnection('demo');
        conn.exec('PRAGMA wal_checkpoint(TRUNCATE);');
      } catch { /* ignore if not open */ }
    }

    const sessionId = crypto.randomBytes(6).toString('hex');
    const dbName = `${DEMO_PREFIX}${sessionId}`;
    const targetPath = getDbPath(dbName);
    fs.copyFileSync(templatePath, targetPath);
    const now = new Date();
    try { fs.utimesSync(targetPath, now, now); } catch { /* ignore */ }

    return {
      dbName,
      reused: false,
      ttlHours: this.env.DEMO_TTL_HOURS,
    };
  }
}

export const defaultDemoSandboxService = new DemoSandboxService();

export function startDemoCleanupWorker(intervalMs = 15 * 60 * 1000) {
  if (!ENV.DEMO_MODE) return null;
  const timer = setInterval(() => {
    try {
      defaultDemoSandboxService.cleanupExpiredDemos();
    } catch { /* ignore */ }
  }, intervalMs);
  timer.unref?.();
  return timer;
}
