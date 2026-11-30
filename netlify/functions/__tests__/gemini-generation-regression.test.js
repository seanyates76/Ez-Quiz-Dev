/** @jest-environment node */

'use strict';

const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');

const post = (body) => ({ httpMethod: 'POST', headers: {}, body: JSON.stringify(body) });
const geminiResponse = (text) => new Response(JSON.stringify({
  candidates: [{ content: { role: 'model', parts: [{ text }] }, finishReason: 'STOP' }],
}));

describe('Gemini selection and generation recovery at the endpoints', () => {
  const originalEnv = process.env;
  const originalFetch = global.fetch;
  let dir;

  beforeEach(async () => {
    jest.resetModules();
    dir = await fs.mkdtemp(path.join(os.tmpdir(), 'ezq-gemini-regression-'));
    process.env = {
      NODE_ENV: 'test',
      GEMINI_API_KEY: 'fake-test-key',
      OPENAI_API_KEY: 'fake-test-key',
      ASYNC_GENERATION_STORE: 'file',
      ASYNC_GENERATION_JOB_DIR: dir,
    };
    global.fetch = jest.fn(async (url) => {
      if (String(url).startsWith('https://api.openai.com/')) {
        return new Response('Unavailable', { status: 503 });
      }
      return geminiResponse('TF|A switch can forward Ethernet frames.|T');
    });
  });

  afterEach(async () => {
    process.env = originalEnv;
    global.fetch = originalFetch;
    await fs.rm(dir, { recursive: true, force: true });
  });

  async function runBackground(body) {
    const { handler: start } = require('../generate-quiz-start.js');
    const { handler: worker } = require('../generate-quiz-worker-background.js');
    const started = await start(post(body));
    expect(started.statusCode).toBe(202);
    const { jobId, workerToken } = JSON.parse(started.body);
    const finished = await worker(post({ jobId, workerToken }));
    expect(finished.statusCode).toBe(202);
    return JSON.parse(finished.body);
  }

  function geminiRequests() {
    return global.fetch.mock.calls
      .filter(([url]) => String(url).includes('generativelanguage.googleapis.com'))
      .map(([url, init]) => ({
        model: String(url).split('/models/')[1].split(':')[0],
        config: JSON.parse(init.body).generationConfig,
      }));
  }

  test.each([
    ['default', undefined, {}, 'gemini-3.5-flash-lite'],
    ['environment override', 'gemini-2.5-flash-lite', {}, 'gemini-2.5-flash-lite'],
    ['request override', 'gemini-2.5-flash-lite', { model: 'gemini-3.1-flash-lite' }, 'gemini-3.1-flash-lite'],
    ['OpenAI failure', undefined, { provider: 'openai', model: 'gpt-custom' }, 'gemini-3.5-flash-lite'],
    ['OpenAI failure with Gemini override', 'gemini-2.5-flash-lite', { provider: 'openai', model: 'gpt-custom' }, 'gemini-2.5-flash-lite'],
  ])('%s resolves the same Gemini model in standard and background generation', async (_label, envModel, overrides, expected) => {
    if (envModel) process.env.GEMINI_MODEL = envModel;
    const body = { topic: 'Networking', count: 1, types: ['TF'], ...overrides };
    const { handler } = require('../generate-quiz.js');
    const sync = await handler(post(body));
    expect(sync.statusCode).toBe(200);
    expect(JSON.parse(sync.body)).toMatchObject({
      provider: 'gemini', model: expected, fallbackUsed: overrides.provider === 'openai',
    });
    const background = await runBackground(body);
    expect(background).toMatchObject({ status: 'complete', completedCount: 1 });

    const requests = geminiRequests();
    expect(requests.map(({ model }) => model)).toEqual([expected, expected]);
    for (const { config } of requests) {
      expect(config.maxOutputTokens).toBeGreaterThan(0);
      if (expected === 'gemini-3.5-flash-lite') {
        expect(Object.keys(config)).toEqual(['maxOutputTokens']);
      } else {
        expect(config).toMatchObject({ temperature: 0.6, topK: 32, topP: 0.9 });
      }
    }
  });

  test('structured OpenAI failure uses the compatible Gemini fallback', async () => {
    process.env.QUIZ_RESPONSE = 'v2';
    const { handler } = require('../generate-quiz.js');
    const response = await handler(post({ topic: 'Networking', count: 1, types: ['TF'],
      provider: 'openai', model: 'gpt-custom', format: 'quiz-json' }));
    expect(response.statusCode).toBe(200);
    expect(JSON.parse(response.body)).toMatchObject({
      fallbackUsed: true, fallbackFrom: 'openai', model: 'gemini-3.5-flash-lite',
      quiz: { questions: [expect.any(Object)] },
    });
    expect(geminiRequests()).toEqual([{
      model: 'gemini-3.5-flash-lite', config: { maxOutputTokens: expect.any(Number) },
    }]);
  });

});
