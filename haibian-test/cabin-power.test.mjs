import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { PassThrough } from 'node:stream';
import test from 'node:test';
import { setTimeout as wait } from 'node:timers/promises';
import { createCabinPower } from '../integration/cabin-power.mjs';

function fixture(t) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cabin-power-'));
  const workers = [];
  function watch() {
    const worker = new EventEmitter();
    worker.stdout = new PassThrough();
    worker.kill = () => { worker.killed = true; worker.stdout.end(); worker.emit('close'); };
    workers.push(worker);
    return worker;
  }
  t.after(() => fs.rmSync(dataDir, { force: true, recursive: true }));
  return { options: { dataDir, supported: true, watch }, workers };
}

async function serve(t, options) {
  const guard = createCabinPower(options);
  guard.load();
  const server = http.createServer((req, res) => guard.handle(req, res,
    (response, code, data) => response.writeHead(code).end(JSON.stringify(data))));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => { guard.stop(); server.close(); });
  const url = 'http://127.0.0.1:' + server.address().port;
  const post = (body, headers = {}) => fetch(url, {
    method: 'POST', body: JSON.stringify(body),
    headers: { 'Content-Type': 'application/json', 'X-Cabin-Power': '1', ...headers },
  });
  return { guard, post, get: () => fetch(url).then(r => r.json()) };
}

test('local power preference is opt-in, idempotent and independent of saves', async t => {
  const { options, workers } = fixture(t);
  const { guard, post, get } = await serve(t, options);
  assert.equal((await get()).state, 'off');
  assert.equal(workers.length, 0);
  assert.equal((await post({ enabled: true })).status, 200);
  await post({ enabled: true });
  assert.equal(workers.length, 1);
  const worker = workers[0];
  worker.stdout.write('ready\r\n');
  assert.equal((await get()).state, 'listening');
  worker.stdout.write('holding\n');
  assert.equal((await get()).state, 'holding');
  worker.stdout.write('released\n');
  assert.equal((await get()).state, 'listening');
  assert.ok((await get()).lastTrigger > 0);
  guard.stop();
  assert.equal(worker.killed, true);
  const restarted = await serve(t, options);
  assert.equal(workers.length, 2);
  workers[1].emit('close');
  assert.equal((await restarted.get()).state, 'retrying');
  await restarted.post({ enabled: false });
  assert.equal((await restarted.get()).state, 'off');
  assert.equal((await (await serve(t, options)).get()).enabled, false);
});

test('only an explicit local boolean may enable the listener', async t => {
  const { options, workers } = fixture(t);
  const { post } = await serve(t, options);
  assert.equal((await post({ enabled: true }, { 'X-Cabin-Power': '' })).status, 403);
  assert.equal((await post({ enabled: true }, { Origin: 'https://example.org' })).status, 403);
  assert.equal((await post({ enabled: 'true' })).status, 400);
  assert.equal((await post({ enabled: true, duration: 300 })).status, 400);
  const other = await serve(t, { ...options, supported: false });
  assert.equal((await other.post({ enabled: true })).status, 409);
  assert.equal(workers.length, 0);
});

test('Windows can subscribe, idle without replay and stop', { skip: process.platform !== 'win32' }, async t => {
  const { options } = fixture(t);
  const { guard, post } = await serve(t, { dataDir: options.dataDir });
  assert.equal((await post({ enabled: true })).status, 200);
  for (let i = 0; i < 100 && guard.status().state === 'starting'; i++) await wait(150);
  assert.equal(guard.status().state, 'listening');
  assert.equal(guard.status().lastTrigger, null);
  await post({ enabled: false });
  assert.equal(guard.status().state, 'off');
});
