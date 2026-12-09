import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { classifyIncident, INCIDENT_CATEGORIES, INCIDENT_SEVERITIES } from '../src/services/incident-classifier.js';
import { calculateClassificationMetrics } from '../src/services/classification-metrics.js';

const filePath = process.argv[2];
if (!filePath) {
  console.error('Usage: npm run evaluate:classifier -- path/to/deidentified-labelled-reports.jsonl');
  process.exit(1);
}

const fullPath = resolve(process.cwd(), filePath);
const rows = readFileSync(fullPath, 'utf8').split(/\r?\n/).filter((line) => line.trim());
if (!rows.length) throw new Error('The evaluation file is empty.');

const records = rows.map((line, index) => {
  let row;
  try { row = JSON.parse(line); } catch { throw new Error(`Invalid JSON on line ${index + 1}.`); }
  if (typeof row.text !== 'string' || row.text.trim().length < 10) throw new Error(`Line ${index + 1} needs a report text value.`);
  if (!INCIDENT_CATEGORIES.includes(row.expectedCategory)) throw new Error(`Line ${index + 1} has an unsupported expectedCategory.`);
  if (!INCIDENT_SEVERITIES.includes(row.expectedSeverity)) throw new Error(`Line ${index + 1} has an unsupported expectedSeverity.`);
  if (!String(row.annotationSource || '').trim() || !String(row.datasetVersion || '').trim()) {
    throw new Error(`Line ${index + 1} must include annotationSource and datasetVersion for dataset traceability.`);
  }
  return row;
});

const categoryActual = [];
const categoryPredicted = [];
const severityActual = [];
const severityPredicted = [];
const perRecord = [];

for (let index = 0; index < records.length; index += 1) {
  const row = records[index];
  const result = await classifyIncident({ description: row.text, language: row.language || 'mixed' });
  categoryActual.push(row.expectedCategory);
  categoryPredicted.push(result.predictedCategory);
  severityActual.push(row.expectedSeverity);
  severityPredicted.push(result.predictedSeverity);
  perRecord.push({
    row: index + 1,
    annotationSource: row.annotationSource,
    datasetVersion: row.datasetVersion,
    isSynthetic: Boolean(row.isSynthetic),
    expectedCategory: row.expectedCategory,
    predictedCategory: result.predictedCategory,
    expectedSeverity: row.expectedSeverity,
    predictedSeverity: result.predictedSeverity,
  });
}

const categoryMetrics = calculateClassificationMetrics(categoryActual, categoryPredicted, INCIDENT_CATEGORIES);
const severityMetrics = calculateClassificationMetrics(severityActual, severityPredicted, INCIDENT_SEVERITIES);
console.log(JSON.stringify({
  notice: 'Evaluation only. Results depend on the labelled dataset and do not prove production accuracy.',
  dataset: {
    examples: records.length,
    versions: [...new Set(records.map((row) => row.datasetVersion))],
    annotationSources: [...new Set(records.map((row) => row.annotationSource))],
    syntheticExamples: records.filter((row) => Boolean(row.isSynthetic)).length,
  },
  incidentCategory: categoryMetrics,
  severity: severityMetrics,
  predictions: perRecord,
}, null, 2));
