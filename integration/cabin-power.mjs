import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { ensurePrivate, guardLocalOrigin, readJson } from './cabin-inventory.mjs';

function watchWindows() {
  const executable = path.join(process.env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  return spawn(executable, ['-NoProfile', '-NonInteractive', '-Command',
    "$ErrorActionPreference='Stop'; Add-Type -Path .\\CabinPower.cs -ReferencedAssemblies System.Windows.Forms.dll; " +
    `[CabinPower]::Run(${process.pid})`], {
    cwd: import.meta.dirname, windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'],
  });
}

// Machine preference, separate from the portable save and from the browser lifetime.
export function createCabinPower({ dataDir, webRoot, supported = process.platform === 'win32', watch = watchWindows }) {
  const file = path.join(dataDir, 'power-guard.json');
  const log = path.join(dataDir, 'power-guard.log');
  let enabled = false, state = 'off', lastTrigger = null;
  let child, retry, startup;
  function record(event) {
    try {
      if (fs.statSync(log, { throwIfNoEntry: false })?.size > 262144) fs.renameSync(log, log + '.1');
      fs.appendFileSync(log, new Date().toISOString() + ' ' + event + '\n');
    } catch { console.warn('[power] 无法记录防睡眠状态'); }
  }
  function start() {
    if (!enabled || child) return;
    state = 'starting';
    function failed() {
      clearTimeout(startup);
      child = null;
      state = 'retrying';
      record(state);
      retry = setTimeout(start, 30000);
      retry.unref();
    }
    let worker;
    try { worker = watch(); } catch { failed(); return; }
    child = worker;
    startup = setTimeout(() => worker.kill(), 15000);
    startup.unref();
    worker.on('error', () => { if (child === worker) failed(); });
    worker.on('close', () => { if (child === worker) failed(); });
    createInterface({ input: worker.stdout }).on('line', line => {
      if (child !== worker || !['ready', 'holding', 'released'].includes(line)) return;
      clearTimeout(startup);
      if (line === 'holding') lastTrigger = Date.now();
      state = line === 'holding' ? 'holding' : 'listening';
      record(line);
    });
  }
  function stop() {
    clearTimeout(retry);
    clearTimeout(startup);
    const worker = child;
    child = null;
    if (worker) {
      worker.kill(); // Windows releases thread-owned power requests on exit.
      record('stopped');
    }
    state = 'off';
  }
  function load() {
    if (!supported) return;
    try {
      ensurePrivate(dataDir, webRoot);
      enabled = JSON.parse(fs.readFileSync(file, 'utf8')).enabled === true;
    } catch (e) {
      if (e.code !== 'ENOENT') console.warn('[power] 无法读取防睡眠设置');
    }
    start();
  }
  function status() { return { ok: true, supported, enabled, state, lastTrigger }; }
  async function handle(req, res, sendJson) {
    try {
      guardLocalOrigin(req);
      if (req.method === 'GET') return sendJson(res, 200, status());
      if (req.method !== 'POST') return sendJson(res, 405, { ok: false, error: 'method_not_allowed' });
      if (!supported) return sendJson(res, 409, { ok: false, error: 'windows_only' });
      if (req.headers['x-cabin-power'] !== '1') return sendJson(res, 403, { ok: false, error: 'csrf_header_required' });
      const body = await readJson(req, 128);
      if (typeof body?.enabled !== 'boolean' || Object.keys(body).length !== 1)
        return sendJson(res, 400, { ok: false, error: 'invalid_preference' });
      ensurePrivate(dataDir, webRoot);
      fs.mkdirSync(dataDir, { recursive: true });
      fs.writeFileSync(file + '.tmp', JSON.stringify({ enabled: body.enabled }) + '\n');
      fs.renameSync(file + '.tmp', file);
      if (enabled !== body.enabled) {
        enabled = body.enabled;
        if (enabled) start();
        else stop();
      }
      return sendJson(res, 200, status());
    } catch (e) {
      if (!res.destroyed) sendJson(res, e.status || 503, { ok: false, error: e.status ? e.code : 'power_unavailable' });
    }
  }
  return { load, stop, status, handle };
}
