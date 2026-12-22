import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import test from 'node:test';
import { webcrypto } from 'node:crypto';

const code = fs.readFileSync(new URL('../web/src/89-cabin-routine.js', import.meta.url), 'utf8');
const plain = value => JSON.parse(JSON.stringify(value));
function make({ start = '2026-11-12T00:00:00+08:00', disk = new Map(), live = false } = {}) {
  const listeners = new Map(), calls = [];
  let now = Date.parse(start), hidden = false;
  const DateClass = class extends Date { static now() { return now; } };
  const localStorage = { get length() { return disk.size; }, key: i => [...disk.keys()][i], getItem: k => disk.get(k) ?? null, setItem: (k, v) => disk.set(k, v), removeItem: k => disk.delete(k) };
  const actor = { state: 'idle', pos: [0, 0, 0], startBehavior(kind) { calls.push(kind); this.behavior = { kind }; return true; }, collect(id) { calls.push(id); return true; } };
  const V3 = { PAGE: 'home', actor, game: { live, auto: true, free: () => [{ id: 'far', kind: 'shell', x: 5, z: 3 }, { id: 'close', kind: 'shell', x: 2, z: 1 }, { id: 'trash', kind: 'trash', x: 0, z: 0 }], kind: k => ({ category: k }) }, on: (name, fn) => listeners.set(name, fn) };
  const document = { get hidden() { return hidden; }, addEventListener() {}, body: { classList: { contains: () => false } } };
  vm.runInNewContext(code, { window: { V3, __READY: true }, Date: DateClass, crypto: webcrypto, document, localStorage, navigator: {}, setInterval() {}, fetch() { throw new Error('a local behavior must not fetch directly'); } });
  return { ...V3.cabinRoutine, calls, V3, disk, actor, emit: (event, data) => listeners.get(event)?.(data), now: () => now, advance: ms => { now += ms; }, hide: on => { hidden = on; } };
}
const success = data => ({ ok: true, data: { ok: true, reply: { text: '好。' }, ...data } });

test('actual behaviors only: missing local ACK retries the same IDs, chat alone never clears them', async () => {
  const m = make(), sent = [];
  let ack = false;
  m.emit('actor:behavior', { kind: 'draw', phase: 'started' });
  m.emit('actor:behavior', { kind: 'draw', phase: 'cancelled' });
  m.emit('game:collect', { by: 'player', kind: { category: 'shell' } });
  m.emit('game:collect', { by: 'girl', kind: { category: 'trash' } });
  m.emit('game:collect', { by: 'girl', kind: { category: 'shell' } });
  const shellAt = m.now();
  m.advance(1);
  m.emit('actor:behavior', { kind: 'read', phase: 'action' });
  m.setUploader(rows => {
    sent.push(plain(rows));
    return ack ? { ok: true, data: { ok: true, ackIds: rows.map(r => r.id) } } : { ok: false };
  });
  await m.chat(rows => { assert.equal(rows, undefined); return success({ cabinBehaviorLogAck: true }); });
  assert.equal(m.disk.size, 2);
  ack = true;
  await m.chat(rows => { assert.equal(rows, undefined); return { ok: false }; });
  assert.deepEqual(sent[0], sent[1]);
  assert.deepEqual(sent[0].map(({ at, action }) => ({ at, action })), [{ at: shellAt, action: 'shell' }, { at: m.now(), action: 'read' }]);
  assert.ok(sent[0].every(r => /^[0-9a-f-]{36}$/i.test(r.id)));
  assert.equal(m.disk.size, 0, 'local ACK is independent of model availability');
});

test('new records during upload survive the older ACK; reload retries and keeps queue bounded', async () => {
  const m = make();
  m.emit('game:collect', { by: 'girl', kind: {} });
  let resolveFirst, first, sendCount = 0;
  m.setUploader(rows => {
    if (++sendCount > 1) return { ok: false };
    first = plain(rows);
    return new Promise(resolve => { resolveFirst = resolve; });
  });
  await Promise.resolve();
  m.advance(10); m.emit('actor:behavior', { kind: 'draw', phase: 'action' });
  assert.equal(m.disk.size, 2);
  resolveFirst({ ok: true, data: { ok: true, ackIds: [first[0].id] } });
  await m.chat(() => success({}));
  assert.equal(m.disk.size, 1);
  const n = make({ disk: m.disk });
  let restored;
  n.setUploader(rows => { restored = plain(rows); return { ok: false }; });
  await n.chat(() => success({}));
  assert.deepEqual(restored.map(({ at, action }) => ({ at, action })), [{ at: m.now(), action: 'draw' }]);
  for (let i = 0; i < 26; i++) { n.advance(100); n.emit('game:collect', { by: 'girl', kind: {} }); }
  await n.chat(() => success({}));
  assert.equal(restored.length, 24);
  assert.ok(restored.every(r => r.action === 'shell'));
});

test('shell detail survives reload and only the legacy schema rejection retries with the original IDs', async () => {
  const strictSchema = { ok: false, status: 400, data: { ok: false, error: 'events 必须是 1~24 条严格的 {id,at,action} 记录' } };
  const offline = { ok: false, status: 503 };
  const ack = rows => ({ ok: true, data: { ok: true, ackIds: rows.map(row => row.id) } });
  const cases = [
    { replies: [ack], clears: true },
    { replies: [strictSchema, ack], clears: true },
    { replies: [strictSchema, strictSchema], clears: false },
    { replies: [offline], clears: false },
    { replies: [{ ...strictSchema, data: { ok: false, error: 'invalid action' } }], clears: false },
    { replies: [strictSchema], clears: false, withDetail: false },
  ];
  for (const { replies, clears, withDetail = true } of cases) {
    const first = make();
    first.emit('game:collect', { by: 'girl', kind: { category: 'collectible', id: withDetail ? 'scallop' : undefined }, instance: { pat: 'iris' } });
    first.advance(1);
    first.emit('actor:behavior', { kind: 'read', phase: 'action' });
    const restored = make({ disk: first.disk }), sent = [];
    restored.setUploader(rows => {
      const reply = replies[sent.length];
      sent.push(plain(rows));
      return typeof reply === 'function' ? reply(rows) : reply;
    });
    await restored.chat(() => success({}));
    assert.equal(sent.length, replies.length);
    assert.equal(sent[0][0].kind, withDetail ? 'scallop' : undefined);
    assert.equal(sent[0][0].pat, withDetail ? 'iris' : undefined);
    if (sent.length === 2) assert.deepEqual(sent[1], sent[0].map(({ id, at, action }) => ({ id, at, action })));
    assert.equal(restored.disk.size, clears ? 0 : 2);
    if (!clears && withDetail) assert.equal(JSON.parse([...restored.disk.values()][0]).pat, 'iris');
  }
});

test('Shanghai lunch starts only in window and is skipped on same day after completion, not cancellation', () => {
  const m = make({ start: '2026-11-12T11:29:59+08:00', live: true });
  m.tick(); assert.deepEqual(m.calls, []);
  m.advance(1000); m.tick(); assert.deepEqual(m.calls, ['eat']);
  m.emit('actor:behavior', { kind: 'eat', phase: 'cancelled' });
  m.actor.behavior = null; m.advance(5001); m.tick(); assert.deepEqual(m.calls, ['eat', 'eat']);
  m.emit('actor:behavior', { kind: 'eat', phase: 'completed' });
  const n = make({ start: '2026-11-12T12:00:00+08:00', disk: m.disk, live: true });
  n.tick(); assert.deepEqual(n.calls, []);
  n.V3.cabinRoutine.leisure = [['read', 1]];  // 固定闲暇活动，让断言只检查午餐是否重复。
  n.advance(4 * 60000); n.tick(); assert.deepEqual(n.calls, ['read']);
  const tomorrow = make({ start: '2026-11-13T12:00:00+08:00', disk: m.disk, live: true });
  tomorrow.tick(); assert.deepEqual(tomorrow.calls, ['eat']);
});

test('reply waits for every other queued action and never interrupts walking, collecting or leisure', () => {
  const m = make();
  m.actor.state = 'collect';
  m.acceptEvents([{ id: 'r1', at: m.now(), action: 'reply_private' }]);
  m.actor.state = 'wander'; m.tick();
  assert.deepEqual(m.calls, []);
  m.actor.state = 'idle';
  m.acceptEvents([{ id: 'd1', at: m.now(), action: 'diary' }]);
  assert.deepEqual(m.calls, ['write_diary']);
  m.actor.behavior = { kind: 'read', leisure: true };
  m.tick(); assert.deepEqual(m.calls, ['write_diary']);
  m.actor.behavior = null; m.tick();
  assert.deepEqual(m.calls, ['write_diary','reply_private']);
});

test('lunch and scheduled leisure are considered ahead of replies', () => {
  for (const [hour, expected] of [['12:00:00', 'eat'], ['14:00:00', 'read']]) {
    const m = make({ start: '2026-11-12T' + hour + '+08:00', live: true });
    m.V3.cabinRoutine.leisure = [['read', 1]];
    m.advance(91000);
    m.acceptEvents([{ id: 'reply', action: 'reply_private', at: m.now() }]);
    assert.deepEqual(m.calls, [expected]);
  }
});

test('typing yields to automatic lunch and queued diary without replaying a burst of replies', () => {
  const m = make({ start: '2026-11-12T11:29:59+08:00', live: true });
  const send = (id, action = 'reply_private') => m.acceptEvents([{ id, action, at: m.now() }]);
  send('r1'); send('r2');
  m.actor.state = 'furniture';
  m.advance(1000); m.tick();
  assert.deepEqual(m.calls, ['reply_private', 'eat']);
  m.actor.behavior = null; m.actor.state = 'idle'; m.tick();
  assert.equal(m.calls.length, 2);
  send('r3'); send('d', 'diary');
  assert.deepEqual(m.calls, ['reply_private', 'eat', 'reply_private', 'write_diary']);
});

test('only the newest deferred reply remains, and it expires after two minutes', () => {
  const m = make();
  m.actor.state = 'collect';
  const send = id => m.acceptEvents([{ id, action: 'reply_private', at: m.now() }]);
  send('old'); m.advance(90000); send('new');
  m.acceptEvents([{ id: 'late-delivery', action: 'reply_private', at: m.now() - 90000 }]);
  m.advance(31000); m.actor.state = 'idle'; m.tick();
  m.actor.behavior = null; m.tick();
  assert.deepEqual(m.calls, ['reply_private']);
  m.actor.state = 'wander'; send('expired'); m.advance(120000);
  m.actor.state = 'idle'; m.tick();
  assert.deepEqual(m.calls, ['reply_private']);
});

test('accepts only fresh allowed external events and successful typed AI actions, defers during occupation', async () => {
  const m = make(); m.advance(1000);
  const now = m.now();
  const fresh = { action: 'reply_private', at: now, id: 'x' };
  m.actor.state = 'furniture';
  m.acceptEvents([fresh, { action: 'draw', id: 'old', at: now - 2000 }, { action: 'send_qq', id: 'bad', at: now }, { action: 'meal', id: 'no', at: now }]);
  assert.deepEqual(m.calls, []);
  m.actor.state = 'idle'; m.tick(); assert.deepEqual(m.calls, ['reply_private']);
  m.actor.behavior = null; m.acceptEvents([fresh]); assert.deepEqual(m.calls, ['reply_private']);
  await m.chat(() => success({ cabinAction: 'shell' })); m.tick();
  assert.deepEqual(m.calls, ['reply_private', 'close']);
  await m.chat(() => success({ cabinAction: 'constructor' })); m.tick();
  assert.equal(m.calls.length, 2);
});
