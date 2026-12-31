const test = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');

process.env.DATABASE_URL = process.env.DATABASE_URL || 'postgresql://user:pass@localhost:5432/lms?schema=public';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret-for-unit-tests';
process.env.ENCRYPTION_KEY = process.env.ENCRYPTION_KEY || '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

const app = require('../src/app');
const { createStudyMaterialSchema } = require('../src/modules/study-materials/studyMaterials.schema');
const { createLessonPlanSchema } = require('../src/modules/lesson-plans/lessonPlans.schema');
const { createAiVideoSchema } = require('../src/modules/ai-videos/aiVideos.schema');
const { createExternalHttpVideoProvider } = require('../src/modules/ai-videos/providers/externalHttpProvider');
const { parseJsonFromLlm } = require('../src/modules/ai-videos/scriptGenerator');
const { createSessionSchema, sendMessageSchema } = require('../src/modules/ai-tutor/aiTutor.schema');
const { createGeminiProvider } = require('../src/modules/ai-tutor/providers/geminiProvider');
const { createOpenAiProvider } = require('../src/modules/ai-tutor/providers/openaiProvider');
const { chunkText, scoreChunk, tokenize } = require('../src/modules/ai-tutor/rag.service');
const { buildSystemPrompt } = require('../src/modules/ai-tutor/promptBuilder');

test('Phase 2 routes require authentication', async () => {
  const endpoints = [
    ['get', '/api/v1/study-materials'],
    ['post', '/api/v1/study-materials'],
    ['get', '/api/v1/lesson-plans'],
    ['post', '/api/v1/lesson-plans'],
    ['get', '/api/v1/ai-videos'],
    ['post', '/api/v1/ai-videos'],
    ['get', '/api/v1/ai-tutor/status'],
    ['get', '/api/v1/ai-tutor/sessions'],
    ['post', '/api/v1/ai-tutor/sessions'],
    ['get', '/api/v1/ai-tutor/usage'],
  ];

  for (const [method, path] of endpoints) {
    const res = await request(app)[method](path);
    assert.equal(res.status, 401, `${method.toUpperCase()} ${path} should return 401 without token`);
  }
});

test('Phase 2 Zod schemas validate inputs properly', () => {
  assert.equal(
    createStudyMaterialSchema.safeParse({
      topicId: '11111111-1111-4111-8111-111111111111',
      title: 'NCERT Chapter 1 Notes',
      type: 'pdf',
      url: 'https://cdn.example.com/notes.pdf',
    }).success,
    true
  );

  assert.equal(
    createStudyMaterialSchema.safeParse({
      topicId: '11111111-1111-4111-8111-111111111111',
      title: 'Invalid URL',
      type: 'pdf',
      url: 'not-a-url',
    }).success,
    false
  );

  assert.equal(
    createLessonPlanSchema.safeParse({
      sectionId: '11111111-1111-4111-8111-111111111111',
      topicId: '11111111-1111-4111-8111-111111111111',
      title: 'Intro to Real Numbers',
      scheduledDate: '2026-06-15',
    }).success,
    true
  );

  assert.equal(
    createAiVideoSchema.safeParse({
      topicId: '11111111-1111-4111-8111-111111111111',
      title: 'Euclid Lemma Visualized',
      videoUrl: 'https://cdn.example.com/video.mp4',
    }).success,
    true
  );

  assert.equal(createSessionSchema.safeParse({ title: 'Help with Polynomials' }).success, true);
  assert.equal(sendMessageSchema.safeParse({ content: '' }).success, false);
  assert.equal(sendMessageSchema.safeParse({ content: '   ' }).success, false);
  assert.equal(sendMessageSchema.safeParse({ content: 'Explain quadratic formula', mode: 'explain' }).success, true);
  assert.equal(sendMessageSchema.safeParse({ content: 'Explain quadratic formula', mode: 'invalid_mode' }).success, false);
});

test('AI Tutor RAG chunking, scoring, and prompt builder work safely', () => {
  const longText = `${'Quadratic equations have roots found by discriminant. '.repeat(25)}`;
  const chunks = chunkText(longText, 300, 60);
  assert.ok(chunks.length > 2);
  assert.ok(chunks.every((c) => c.length <= 300));

  const qTokens = tokenize('What is the discriminant of a quadratic equation?');
  const relScore = scoreChunk('The discriminant determines quadratic roots', 'Algebra', qTokens);
  const irrelScore = scoreChunk('Photosynthesis occurs in chloroplasts', 'Biology', qTokens);
  assert.ok(relScore > irrelScore);

  const prompt = buildSystemPrompt({
    mode: 'example',
    studentContext: { boardName: 'CBSE', boardCode: 'CBSE', gradeLevelName: 'Class 10', gradeNumber: 10 },
    topicContext: { subjectName: 'Mathematics', subjectCode: 'MATH-10', chapterTitle: 'Quadratics', topicTitle: 'Discriminant' },
    performanceSummary: { recentAveragePercentage: 65, gradedAttemptsCount: 2, lockedChapters: ['Mathematics: Quadratics'], weakSubjects: ['Mathematics'] },
    ragChunks: [{ title: 'Class Notes', type: 'notes', text: 'b^2 - 4ac is the discriminant.' }],
  });
  assert.match(prompt, /TUTORING MODE \(example\)/);
  assert.match(prompt, /CBSE/);
  assert.match(prompt, /Class 10/);
  assert.match(prompt, /<REFERENCE_MATERIALS>/);
  assert.match(prompt, /b\^2 - 4ac is the discriminant\./);
  assert.match(prompt, /Recent graded assessment average: 65%/);
});

test('AI Tutor Gemini and OpenAI adapters send header auth, parse token usage, and map errors safely', async () => {
  // Gemini success
  let capturedUrl = '';
  let capturedHeaders = null;
  const gemini = createGeminiProvider({
    apiKey: 'fake-test-gemini-key',
    model: 'gemini-2.0-flash',
    fetchImpl: async (url, opts) => {
      capturedUrl = url;
      capturedHeaders = opts.headers;
      return {
        ok: true,
        status: 200,
        json: async () => ({
          candidates: [{ content: { parts: [{ text: 'Step 1: factor the polynomial.' }] }, finishReason: 'STOP' }],
          usageMetadata: { promptTokenCount: 40, candidatesTokenCount: 25, totalTokenCount: 65 },
          modelVersion: 'gemini-2.0-flash',
        }),
      };
    },
  });
  const gemOut = await gemini.generateResponse({ systemPrompt: 'sys', messages: [{ role: 'user', content: 'hi' }] });
  assert.equal(capturedUrl.includes('fake-test-gemini-key'), false);
  assert.equal(capturedHeaders['x-goog-api-key'], 'fake-test-gemini-key');
  assert.equal(gemOut.totalTokens, 65);
  assert.equal(gemOut.content, 'Step 1: factor the polynomial.');

  // Gemini 401 -> 502 without leaking key
  const geminiAuthFail = createGeminiProvider({
    apiKey: 'fake-test-gemini-key',
    fetchImpl: async () => ({ ok: false, status: 401, json: async () => ({}) }),
  });
  await assert.rejects(
    () => geminiAuthFail.generateResponse({ systemPrompt: 's', messages: [{ role: 'user', content: 'x' }] }),
    (err) => err.statusCode === 502 && !err.message.includes('fake-test-gemini-key')
  );

  // OpenAI success + 429 mapping
  let oaHeaders = null;
  const openai = createOpenAiProvider({
    apiKey: 'fake-test-openai-key',
    model: 'gpt-4o-mini',
    fetchImpl: async (_url, opts) => {
      oaHeaders = opts.headers;
      return {
        ok: true,
        status: 200,
        json: async () => ({
          model: 'gpt-4o-mini',
          choices: [{ message: { content: 'Use the quadratic formula.' }, finish_reason: 'stop' }],
          usage: { prompt_tokens: 30, completion_tokens: 20, total_tokens: 50 },
        }),
      };
    },
  });
  const oaOut = await openai.generateResponse({ systemPrompt: 'sys', messages: [{ role: 'user', content: 'help' }] });
  assert.equal(oaHeaders.Authorization, 'Bearer fake-test-openai-key');
  assert.equal(oaOut.totalTokens, 50);

  const openaiRateFail = createOpenAiProvider({
    apiKey: 'fake-test-openai-key',
    fetchImpl: async () => ({ ok: false, status: 429, json: async () => ({}) }),
  });
  await assert.rejects(
    () => openaiRateFail.generateResponse({ systemPrompt: 's', messages: [{ role: 'user', content: 'x' }] }),
    (err) => err.statusCode === 429
  );
});

test('AI Video script parser and external HTTP provider validate payloads and map errors safely', async () => {
  const parsed = parseJsonFromLlm('```json\n{"script":"Intro to prime numbers for class 10.","scenes":[{"sceneNumber":1,"narration":"Start with 2.","visualDirection":"Show prime chart","durationSeconds":25}]}\n```');
  assert.equal(parsed.scenes.length, 1);
  assert.equal(parsed.scenes[0].durationSeconds, 25);
  assert.throws(() => parseJsonFromLlm('not json'));

  let authHeader = '';
  const vidProvider = createExternalHttpVideoProvider({
    baseUrl: 'https://video-api.example.test',
    apiKey: 'fake-video-secret-key',
    fetchImpl: async (url, opts) => {
      authHeader = opts.headers.Authorization;
      if (url.endsWith('/jobs') && opts.method === 'POST') {
        return { ok: true, status: 202, json: async () => ({ externalJobId: 'job-123', status: 'queued' }) };
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({
          status: 'completed',
          videoUrl: 'https://cdn.example.test/out.mp4',
          durationSeconds: 90,
          format: 'mp4',
        }),
      };
    },
  });
  const submitted = await vidProvider.submitJob({ title: 'T', script: 'S' });
  assert.equal(authHeader, 'Bearer fake-video-secret-key');
  assert.equal(submitted.externalJobId, 'job-123');
  const polled = await vidProvider.getJobStatus('job-123');
  assert.equal(polled.status, 'completed');
  assert.equal(polled.format, 'mp4');

  const authFail = createExternalHttpVideoProvider({
    baseUrl: 'https://video-api.example.test',
    apiKey: 'fake-video-secret-key',
    fetchImpl: async () => ({ ok: false, status: 403, json: async () => ({}) }),
  });
  await assert.rejects(
    () => authFail.submitJob({ title: 'T', script: 'S' }),
    (err) => err.statusCode === 502 && !err.message.includes('fake-video-secret-key')
  );
});
