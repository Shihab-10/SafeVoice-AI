export function calculateClassificationMetrics(actual, predicted, labels) {
  if (!Array.isArray(actual) || !Array.isArray(predicted) || actual.length !== predicted.length) {
    throw new Error('Actual and predicted label arrays must have the same length.');
  }
  if (!actual.length) throw new Error('At least one labelled example is required.');
  const classes = [...new Set(labels)];
  if (!classes.length || actual.some((label) => !classes.includes(label)) || predicted.some((label) => !classes.includes(label))) {
    throw new Error('Every actual and predicted label must be included in the supplied label list.');
  }

  const confusionMatrix = classes.map((actualLabel) =>
    classes.map((predictedLabel) => actual.reduce((count, value, index) =>
      count + (value === actualLabel && predicted[index] === predictedLabel ? 1 : 0), 0)),
  );
  const perClass = classes.map((label, index) => {
    const truePositive = confusionMatrix[index][index];
    const actualCount = confusionMatrix[index].reduce((sum, value) => sum + value, 0);
    const predictedCount = confusionMatrix.reduce((sum, row) => sum + row[index], 0);
    const precision = predictedCount ? truePositive / predictedCount : 0;
    const recall = actualCount ? truePositive / actualCount : 0;
    const f1 = precision + recall ? (2 * precision * recall) / (precision + recall) : 0;
    return { label, support: actualCount, precision, recall, f1 };
  });
  const macro = (key) => perClass.reduce((sum, item) => sum + item[key], 0) / classes.length;
  const correct = perClass.reduce((sum, item) => sum + confusionMatrix[classes.indexOf(item.label)][classes.indexOf(item.label)], 0);

  return {
    sampleCount: actual.length,
    accuracy: correct / actual.length,
    macroPrecision: macro('precision'),
    macroRecall: macro('recall'),
    macroF1: macro('f1'),
    labels: classes,
    confusionMatrix,
    perClass,
  };
}
