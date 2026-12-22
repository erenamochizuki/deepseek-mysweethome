import test from 'node:test';
import assert from 'node:assert/strict';
import { menu, pantry } from '../../integration/life-library.mjs';

const stockWith = values => Object.fromEntries(pantry.map(food => [food.id, values[food.id] || 0]));

test('the water dumpling recipe shows its ingredients and becomes cookable when stocked', () => {
  const unavailable = menu({ stock: stockWith({ meat: 1, greens: 1 }), mapping: {} }, [])
    .find(dish => dish.id === 'house-dumpling');
  assert.ok(unavailable);
  assert.equal(unavailable.name, '水饺');
  assert.deepEqual(unavailable.needs, [
    { id: 'flour', qty: 1 }, { id: 'meat', qty: 1 }, { id: 'greens', qty: 1 },
  ]);
  assert.equal(unavailable.canCook, false);
  assert.deepEqual(unavailable.missing, ['面粉']);

  const ready = menu({ stock: stockWith({ flour: 1, meat: 1, greens: 1 }), mapping: {} }, [])
    .find(dish => dish.id === 'house-dumpling');
  assert.equal(ready.canCook, true);
  assert.deepEqual(ready.missing, []);
});
