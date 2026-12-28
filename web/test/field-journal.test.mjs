import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source = fs.readFileSync(new URL('../src/68-field-journal.js', import.meta.url), 'utf8');

function journal({ ready = true, inventory, kinds, fish, flowers } = {}) {
  const V3 = {
    cabinInventory: { ready, data: inventory ? { inventory } : undefined },
    game: { kinds: () => kinds || [] },
    inventoryRules: {
      FISH: fish || {}, REEF_FISH: {},
      crown: (_kind, size) => size >= 1000 ? 'big' : null,
      pattern: id => ({ name: id === 'iris' ? '虹彩' : '原色' }),
      fishCaptures: (shore, id) => shore.captures?.[id] || [],
      fishTraits: (_id, uid) => ({ size: uid === 'large' ? 1200 : 800, crown: uid === 'large' ? 'big' : null }),
      fishFormName: () => '浅海型', fishLengthLabel: (_id, size) => `${(size / 10).toFixed(1)} 厘米`,
    },
  };
  vm.runInNewContext(source, { window: { V3 }, Intl, Date, Set, Number, Object, Array, Math });
  return V3.fieldJournal;
}

test('not-ready inventory returns a safe empty overview', () => {
  const data = journal({ ready: false }).snapshot();
  assert.equal(data.ready, false);
  assert.deepEqual({ ...data.shells }, { known: 0, total: 0 });
  assert.deepEqual([...data.recent], []);
});

test('overview combines retained shells, caught fish and first blooms in time order', () => {
  const kinds = [
    { id: 'scallop', name: '扇贝', category: 'collectible' },
    { id: 'moon', name: '月光贝', category: 'collectible' },
    { id: 'beach_bean', name: '海漂豆', category: 'seed' },
  ];
  const inventory = {
    found: {
      scallop: { n: 1, items: [{ uid: 'shell-1', at: 100, size: 93.4, pat: 'iris' }] },
      moon: { n: 0, items: [] },
    },
    shore: {
      observed: ['fish-a'], fish: [{ uid: 'large', kind: 'fish-a' }],
      captures: { 'fish-a': [{ uid: 'large', form: 'base', caughtAt: 300 }, { uid: 'small', form: 'base', caughtAt: 200 }] },
    },
    garden: { bloomed: { beach_bean: 250 } },
  };
  const data = journal({ inventory, kinds, fish: { 'fish-a': '银鳍鱼' } }).snapshot();
  assert.equal(data.shells.known, 2, 'a sold-out species remains known');
  assert.equal(data.shells.total, 2);
  assert.equal(data.fish.known, 1);
  assert.equal(data.fish.total, 1);
  assert.equal(data.flowers.known, 1);
  assert.equal(data.flowers.total, 1);
  assert.equal(data.crowns, 1);
  assert.deepEqual([...data.recent].map(row => row.type), ['fish', 'flower', 'fish', 'shell']);
  assert.equal(data.recent[0].title, '银鳍鱼');
  assert.match(data.recent.at(-1).detail, /虹彩/);
  assert.match(data.recent.at(-1).detail, /93\.4 毫米/);
});

test('overview is bounded to the newest 24 stored events', () => {
  const kinds = [{ id: 'scallop', name: '扇贝', category: 'collectible' }];
  const items = Array.from({ length: 31 }, (_, i) => ({ uid: `shell-${i}`, at: i + 1, size: 900, pat: 'plain' }));
  const data = journal({ inventory: { found: { scallop: { n: items.length, items } }, shore: { observed: [], fish: [], captures: {} }, garden: { bloomed: {} } }, kinds }).snapshot();
  assert.equal(data.totalRecent, 31);
  assert.equal(data.recent.length, 24);
  assert.equal(data.recent[0].at, 31);
  assert.equal(data.recent.at(-1).at, 8);
});
