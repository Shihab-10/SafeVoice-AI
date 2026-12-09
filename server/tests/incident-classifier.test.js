import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildClassificationPrompt,
  buildFallbackActionPlan,
  classifyIncident,
  getIncidentClassifierConfig,
  normalizeIncidentDescription,
  parseClassificationResponse,
} from '../src/services/incident-classifier.js';

const validPayload = {
  incidentCategory: 'Stalking',
  severity: 'Elevated',
  confidenceBand: 'medium',
  explanation: 'The description reports repeated unwanted following and waiting near a regular location.',
  needsHumanReview: true,
  reviewReason: 'Repeated behaviour and elevated severity should be checked by a reviewer.',
  safetySummary: 'Repeated following is a concern and a reviewer should check the report.',
  recommendedActions: [
    { title: 'Move to a safer place', detail: 'Choose a populated place if you feel unsafe and can move without increasing risk.', priority: 'now' },
    { title: 'Tell someone you trust', detail: 'Share the situation with a trusted person if it feels safe.', priority: 'soon' },
  ],
};

function successfulResponse(payload = validPayload) {
  return {
    ok: true,
    status: 200,
    json: async () => ({ candidates: [{ content: { parts: [{ text: JSON.stringify(payload) }] } }] }),
  };
}

test('normalizes multilingual report text without dropping Bangla characters', () => {
  const normalized = normalizeIncidentDescription('  আমি নিরাপদ বোধ করছি না.\r\n');
  assert.equal(normalized, 'আমি নিরাপদ বোধ করছি না.');
});

test('classification prompt treats the report as untrusted data and supports mixed language', () => {
  const prompt = buildClassificationPrompt({
    description: 'আমাকে কয়েকদিন ধরে follow করছে.',
    categoryHint: 'Stalking',
    language: 'mixed',
  });
  assert.match(prompt, /Bangla, English, or mixed Bangla-English/);
  assert.match(prompt, /untrusted user content/);
  assert.match(prompt, /আমাকে কয়েকদিন ধরে follow করছে/);
});

test('parses an allowed category, severity and model-reported confidence band', () => {
  const result = parseClassificationResponse(JSON.stringify(validPayload));
  assert.equal(result.predictedCategory, 'Stalking');
  assert.equal(result.predictedSeverity, 'Elevated');
  assert.equal(result.confidenceBand, 'medium');
  assert.equal(result.needsReview, true);
});

test('critical and unassessed predictions are always sent for human review', () => {
  const critical = parseClassificationResponse(JSON.stringify({ ...validPayload, severity: 'Critical', needsHumanReview: false }));
  const unassessed = parseClassificationResponse(JSON.stringify({ ...validPayload, severity: 'Unassessed', needsHumanReview: false }));
  assert.equal(critical.needsReview, true);
  assert.equal(unassessed.needsReview, true);
});

test('rejects unsupported taxonomy values instead of silently storing them', () => {
  assert.throws(
    () => parseClassificationResponse(JSON.stringify({ ...validPayload, incidentCategory: 'Definitely a crime' })),
    /unsupported incident category/i,
  );
});

test('rejects invalid model configuration and missing API key', async () => {
  assert.throws(() => getIncidentClassifierConfig({ GEMINI_CLASSIFICATION_MODEL: 'not-a-gemini-model' }), /model name is invalid/i);
  await assert.rejects(
    classifyIncident({ description: 'A sufficiently long incident description.' }, { env: {} }),
    /not configured/i,
  );
});

test('calls Gemini with the configured model and returns a validated advisory result', async () => {
  let requestedUrl = '';
  let requestedHeaders = {};
  const result = await classifyIncident(
    { description: 'A person repeatedly followed me after class.', categoryHint: 'Stalking', language: 'en' },
    {
      env: { GEMINI_API_KEY: 'test-key', GEMINI_CLASSIFICATION_MODEL: 'gemini-test-flash', GEMINI_FALLBACK_MODEL: '' },
      fetchImpl: async (url, options) => {
        requestedUrl = String(url);
        requestedHeaders = options.headers;
        return successfulResponse();
      },
    },
  );
  assert.match(requestedUrl, /gemini-test-flash:generateContent/);
  assert.equal(requestedHeaders['x-goog-api-key'], 'test-key');
  assert.equal(result.status, 'completed');
  assert.equal(result.model, 'gemini-test-flash');
  assert.equal(result.predictedCategory, 'Stalking');
});

test('uses the configured fallback model when the primary model is unavailable', async () => {
  const requestedModels = [];
  const result = await classifyIncident(
    { description: 'A person followed me on my way home for several days.' },
    {
      env: {
        GEMINI_API_KEY: 'test-key',
        GEMINI_CLASSIFICATION_MODEL: 'gemini-primary',
        GEMINI_FALLBACK_MODEL: 'gemini-fallback',
      },
      fetchImpl: async (url) => {
        requestedModels.push(String(url));
        if (String(url).includes('gemini-primary')) {
          return { ok: false, status: 404, json: async () => ({ error: { code: 404 } }) };
        }
        return successfulResponse();
      },
    },
  );
  assert.equal(requestedModels.length, 2);
  assert.match(requestedModels[1], /gemini-fallback/);
  assert.equal(result.fallbackUsed, true);
});


test('uses the low-latency primary model and a distinct fallback by default', () => {
  const config = getIncidentClassifierConfig({});
  assert.equal(config.model, 'gemini-3.5-flash-lite');
  assert.equal(config.fallbackModel, 'gemini-3.5-flash');
});

test('retries the fallback model when the primary request times out', async () => {
  const requestedModels = [];
  const result = await classifyIncident(
    { description: 'A person repeatedly followed me after class on several different days.' },
    {
      env: {
        GEMINI_API_KEY: 'test-key',
        GEMINI_CLASSIFICATION_MODEL: 'gemini-primary',
        GEMINI_FALLBACK_MODEL: 'gemini-fallback',
      },
      fetchImpl: async (url) => {
        requestedModels.push(String(url));
        if (String(url).includes('gemini-primary')) {
          const timeout = new Error('request timed out');
          timeout.name = 'TimeoutError';
          throw timeout;
        }
        return successfulResponse();
      },
    },
  );
  assert.equal(requestedModels.length, 2);
  assert.match(requestedModels[0], /gemini-primary/);
  assert.match(requestedModels[1], /gemini-fallback/);
  assert.equal(result.fallbackUsed, true);
});

test('sends Gemini a strict response schema for classification and next-step actions', async () => {
  let body;
  await classifyIncident(
    { description: 'A driver changed the route and would not stop when I asked.' },
    {
      env: {
        GEMINI_API_KEY: 'test-key',
        GEMINI_CLASSIFICATION_MODEL: 'gemini-test-flash',
        GEMINI_FALLBACK_MODEL: '',
      },
      fetchImpl: async (_url, options) => {
        body = JSON.parse(options.body);
        return successfulResponse();
      },
    },
  );
  assert.equal(body.generationConfig.responseMimeType, 'application/json');
  assert.ok(body.generationConfig.responseSchema.properties.recommendedActions);
  assert.equal(body.generationConfig.temperature, 0.1);
});

test('rejects classification responses without a usable safety plan', () => {
  const missingPlan = { ...validPayload, recommendedActions: [] };
  assert.throws(() => parseClassificationResponse(JSON.stringify(missingPlan)), /invalid number of recommended actions/i);
});



test('provides clearly labelled general safety guidance when Gemini is unavailable', () => {
  const plan = buildFallbackActionPlan('bn');
  assert.equal(plan.recommendedActions.length, 4);
  assert.match(plan.safetySummary, /সাধারণ নিরাপত্তা পরামর্শ/);
  assert.ok(plan.recommendedActions.some((item) => item.priority === 'now'));
});


test('chooses fallback guidance language from the report when language is mixed', () => {
  const english = buildFallbackActionPlan('mixed', 'A person sent unwanted messages.');
  const bangla = buildFallbackActionPlan('mixed', 'আমি নিরাপদ বোধ করছি না।');
  assert.match(english.safetySummary, /Gemini analysis/);
  assert.match(bangla.safetySummary, /সাধারণ নিরাপত্তা পরামর্শ/);
});
