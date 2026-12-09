import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateClassificationMetrics } from '../src/services/classification-metrics.js';

test('calculates precision, recall, confusion matrix and macro-F1', () => {
  const result = calculateClassificationMetrics(
    ['Harassment', 'Stalking', 'Harassment', 'Stalking'],
    ['Harassment', 'Stalking', 'Stalking', 'Stalking'],
    ['Harassment', 'Stalking'],
  );
  assert.equal(result.sampleCount, 4);
  assert.equal(result.accuracy, 0.75);
  assert.deepEqual(result.confusionMatrix, [[1, 1], [0, 2]]);
  assert.equal(result.perClass[0].precision, 1);
  assert.equal(result.perClass[0].recall, 0.5);
  assert.ok(result.macroF1 > 0 && result.macroF1 < 1);
});

test('rejects mismatched and empty evaluation arrays', () => {
  assert.throws(() => calculateClassificationMetrics([], [], ['Low']), /at least one/i);
  assert.throws(() => calculateClassificationMetrics(['Low'], [], ['Low']), /same length/i);
});
