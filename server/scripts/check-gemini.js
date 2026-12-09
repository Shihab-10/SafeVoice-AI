import 'dotenv/config';
import { classifyIncident, getIncidentClassifierConfig } from '../src/services/incident-classifier.js';

const config = getIncidentClassifierConfig();
console.log('SafeVoice Gemini diagnostic');
console.log('Primary model:', config.model);
console.log('Fallback model:', config.fallbackModel || 'disabled');
console.log('API key configured:', Boolean(config.key));

if (!config.key) {
  console.error('GEMINI_API_KEY is missing from this backend environment.');
  console.error('For local testing, add GEMINI_API_KEY=your_key to the project-root .env file.');
  console.error('A key configured only in Render is not available to a separate localhost backend.');
  process.exitCode = 1;
} else {
  try {
    const result = await classifyIncident({
      description: 'A person has repeatedly sent unwanted insulting messages after being asked to stop.',
      language: 'en',
    });
    console.log('Gemini request: SUCCESS');
    console.log('Model used:', result.model);
    console.log('Fallback used:', result.fallbackUsed);
    console.log('Test category:', result.predictedCategory);
    console.log('Test severity:', result.predictedSeverity);
    console.log('Recommended actions returned:', result.recommendedActions.length);
  } catch (error) {
    console.error('Gemini request: FAILED');
    console.error('Error code:', error.code || 'UNKNOWN');
    console.error('HTTP status:', error.status || 'unknown');
    console.error('Provider status:', error.providerStatus || 'unknown');
    console.error('Message:', error.message || 'No error message');
    process.exitCode = 1;
  }
}
