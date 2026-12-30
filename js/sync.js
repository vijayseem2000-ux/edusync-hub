/**
 * EduSync Hub — Modular Cloud Sync Adapter (Offline Queue + Auto-Retry)
 * Supports:
 *   1. Google Sheets / Apps Script Web App URL (GET questions, POST records)
 *   2. Firebase Realtime Database REST endpoint (PUT/POST JSON)
 * Works gracefully offline by queuing writes in IndexedDB/localStorage.
 */
window.EduSync = window.EduSync || {};

EduSync.SYNC = (function () {
  const DEFAULT_CONFIG = {
    provider: 'none', // 'none' | 'gsheets' | 'firebase'
    endpointUrl: '',
    autoSync: true,
    lastSyncAt: null
  };

  async function getConfig() {
    const saved = await EduSync.DB.getMeta('sync_config', null);
    return { ...DEFAULT_CONFIG, ...(saved || {}) };
  }

  async function saveConfig(cfg) {
    const merged = { ...(await getConfig()), ...cfg };
    await EduSync.DB.setMeta('sync_config', merged);
    return merged;
  }

  async function enqueueRecord(record) {
    await EduSync.DB.enqueueSync({ type: 'record', payload: record });
    const cfg = await getConfig();
    if (cfg.autoSync && cfg.provider !== 'none' && cfg.endpointUrl && navigator.onLine) {
      flushQueue().catch(() => {});
    }
  }

  async function pushItem(cfg, item) {
    if (!cfg.endpointUrl || cfg.provider === 'none') return false;

    if (cfg.provider === 'gsheets') {
      // Apps Script accepts text/plain to avoid CORS preflight failures
      const res = await fetch(cfg.endpointUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ action: 'upsert_' + item.type, data: item.payload })
      });
      return res.ok;
    }

    if (cfg.provider === 'firebase') {
      const base = cfg.endpointUrl.replace(/\/+$/, '');
      const key = encodeURIComponent(item.payload.id || EduSync.CONFIG.uid('fb'));
      const res = await fetch(`${base}/${item.type}s/${key}.json`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(item.payload)
      });
      return res.ok;
    }
    return false;
  }

  async function flushQueue() {
    const cfg = await getConfig();
    const queue = await EduSync.DB.getSyncQueue();
    if (!queue.length) return { sent: 0, remaining: 0, skipped: true };
    if (cfg.provider === 'none' || !cfg.endpointUrl || !navigator.onLine) {
      return { sent: 0, remaining: queue.length, skipped: true };
    }

    let sent = 0;
    for (const item of queue) {
      try {
        const ok = await pushItem(cfg, item);
        if (ok) {
          await EduSync.DB.dequeueSync(item.id);
          sent++;
        }
      } catch (e) {
        console.warn('[Sync] Failed to push item, keeping queued:', e.message);
        break;
      }
    }

    if (sent > 0) {
      await saveConfig({ lastSyncAt: new Date().toISOString() });
    }
    const left = (await EduSync.DB.getSyncQueue()).length;
    return { sent, remaining: left, skipped: false };
  }

  async function pullQuestions() {
    const cfg = await getConfig();
    if (cfg.provider === 'none' || !cfg.endpointUrl) {
      throw new Error('Configure a Google Apps Script or Firebase URL first.');
    }
    if (!navigator.onLine) {
      throw new Error('Device is offline. Using local Question Bank.');
    }

    let url = cfg.endpointUrl;
    if (cfg.provider === 'gsheets') {
      url += (url.includes('?') ? '&' : '?') + 'action=get_questions';
    } else if (cfg.provider === 'firebase') {
      url = `${url.replace(/\/+$/, '')}/questions.json`;
    }

    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();

    let rows = [];
    if (Array.isArray(data)) rows = data;
    else if (data && Array.isArray(data.questions)) rows = data.questions;
    else if (data && typeof data === 'object') rows = Object.values(data);

    const normalized = EduSync.IO.normalizeImportedQuestions(rows);
    if (!normalized.length) throw new Error('No valid questions found at endpoint.');

    await EduSync.DB.saveQuestionsBulk(normalized);
    await saveConfig({ lastSyncAt: new Date().toISOString() });
    return normalized.length;
  }

  async function testConnection() {
    const cfg = await getConfig();
    if (!cfg.endpointUrl) return { ok: false, message: 'No endpoint URL provided.' };
    if (!navigator.onLine) return { ok: false, message: 'Currently offline.' };

    try {
      const target = cfg.provider === 'firebase'
        ? `${cfg.endpointUrl.replace(/\/+$/, '')}/health.json`
        : `${cfg.endpointUrl}${cfg.endpointUrl.includes('?') ? '&' : '?'}action=ping`;
      const res = await fetch(target);
      if (res.ok) return { ok: true, message: `Connected (HTTP ${res.status})` };
      return { ok: false, message: `Server returned HTTP ${res.status}` };
    } catch (e) {
      return { ok: false, message: `Connection failed: ${e.message}` };
    }
  }

  return {
    getConfig,
    saveConfig,
    enqueueRecord,
    flushQueue,
    pullQuestions,
    testConnection
  };
})();
