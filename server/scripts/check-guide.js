import 'dotenv/config';
import { generateGuide, getGuideConfig } from '../src/services/guide-service.js';
try {
  const { model } = getGuideConfig();
  console.log('Gemini key: configured (hidden)');
  console.log('Model:', model);
  await generateGuide({ message: 'Say hello in one short sentence.', diagnostic: true });
  console.log('PASS: Gemini returned a real text response to a synthetic test.');
} catch (error) {
  console.error('FAIL:', error.code || 'DIAGNOSTIC_ERROR', error.message);
  process.exitCode = 1;
}
