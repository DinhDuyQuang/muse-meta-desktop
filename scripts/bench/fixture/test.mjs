import assert from 'node:assert/strict';
import { add, clamp } from './src/math.mjs';

assert.equal(add(2, 3), 5);
assert.equal(clamp(12, 0, 10), 10);
assert.equal(clamp(-2, 0, 10), 0);
assert.equal(clamp(5, 0, 10), 5);
console.log('fixture tests passed');
