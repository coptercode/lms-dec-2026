import { afterEach, describe, expect, it, vi } from 'vitest';
import { GeminiProvider } from '../src/shared/ai/gemini-provider.js';
import type { Env } from '../src/shared/config/env.js';
import type { TutorPromptInput } from '../src/shared/ai/ai-providers.js';

const config = {
  GEMINI_API_KEY: 'synthetic-test-key',
  GEMINI_MODEL: 'test-model',
  GEMINI_TIMEOUT_MS: 1000,
} as Env;

const input: TutorPromptInput = {
  sanitizedQuestion: 'Explain prime factorization.',
  topicKey: 'test-topic',
  groundedSnippets: [
    {
      sourceType: 'LESSON',
      sourceId: 'lesson-1',
      title: 'Prime Factorization',
      excerpt: 'Every integer greater than one has a unique prime factorization up to order.',
    },
  ],
};

const validReply = {
  reply: 'Prime factorization expresses an integer as a product of primes.',
  uncertain: false,
  usedSourceIds: ['lesson-1'],
};

function mockResponse(value: unknown, finishReason = 'STOP') {
  const mock = vi.fn<typeof fetch>().mockResolvedValue(
    new Response(
      JSON.stringify({
        candidates: [
          {
            finishReason,
            content: {
              parts: [{ text: JSON.stringify(value) }],
            },
          },
        ],
        usageMetadata: {
          promptTokenCount: 100,
          candidatesTokenCount: 50,
        },
      }),
      { status: 200 },
    ),
  );

  vi.stubGlobal('fetch', mock);
  return mock;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('GeminiProvider', () => {
  it('returns a grounded tutor response and token usage', async () => {
    const mock = mockResponse(validReply);
    const provider = new GeminiProvider(config);
    const result = await provider.generateTutorReply(input);

    expect(result.reply).toBe(validReply.reply);
    expect(result.uncertain).toBe(false);
    expect(result.usedSourceIds).toEqual(['lesson-1']);
    expect(result.usage).toMatchObject({
      provider: 'gemini',
      model: 'test-model',
      inputTokens: 100,
      outputTokens: 50,
    });
    expect(mock).toHaveBeenCalledOnce();
  });

  it('does not call Gemini without approved material', async () => {
    const mock = vi.fn<typeof fetch>();
    vi.stubGlobal('fetch', mock);

    const result = await new GeminiProvider(config).generateTutorReply({
      ...input,
      groundedSnippets: [],
    });

    expect(result.uncertain).toBe(true);
    expect(result.usedSourceIds).toEqual([]);
    expect(mock).not.toHaveBeenCalled();
  });

  it('rejects fabricated-only citations with a safe fallback', async () => {
    mockResponse({
      ...validReply,
      usedSourceIds: ['unknown-source'],
    });

    const result = await new GeminiProvider(config).generateTutorReply(input);

    expect(result.uncertain).toBe(true);
    expect(result.usedSourceIds).toEqual([]);
    expect(result.reply).not.toBe(validReply.reply);
  });

  it('filters invalid and duplicate citation IDs', async () => {
    mockResponse({
      ...validReply,
      usedSourceIds: ['lesson-1', 'fake-source', 'lesson-1'],
    });

    const result = await new GeminiProvider(config).generateTutorReply(input);

    expect(result.usedSourceIds).toEqual(['lesson-1']);
  });

  it('rejects an invalid structured response', async () => {
    mockResponse({ unexpected: 'invalid' });

    await expect(new GeminiProvider(config).generateTutorReply(input)).rejects.toThrow(
      'invalid structured response',
    );
  });

  it('rejects malformed JSON', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>().mockResolvedValue(
        new Response(
          JSON.stringify({
            candidates: [
              {
                finishReason: 'STOP',
                content: { parts: [{ text: '{invalid-json' }] },
              },
            ],
          }),
          { status: 200 },
        ),
      ),
    );

    await expect(new GeminiProvider(config).generateTutorReply(input)).rejects.toThrow(
      'invalid structured response',
    );
  });

  it('rejects blocked or incomplete responses', async () => {
    mockResponse(validReply, 'SAFETY');

    await expect(new GeminiProvider(config).generateTutorReply(input)).rejects.toThrow(
      'incomplete or blocked response',
    );
  });

  it('handles HTTP API failures', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 429 })),
    );

    await expect(new GeminiProvider(config).generateTutorReply(input)).rejects.toThrow('HTTP 429');
  });

  it('handles request timeout', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>().mockImplementation((_url, options) => {
        return new Promise<Response>((_resolve, reject) => {
          options?.signal?.addEventListener(
            'abort',
            () => {
              reject(new Error('Aborted'));
            },
            {
              once: true,
            },
          );
        });
      }),
    );

    const provider = new GeminiProvider({
      ...config,
      GEMINI_TIMEOUT_MS: 20,
    });

    await expect(provider.generateTutorReply(input)).rejects.toThrow('Gemini request timed out');
  });

  it('generates a valid storyboard', async () => {
    mockResponse({
      scenes: ['Introduce prime numbers', 'Factorize 12 using a tree'],
    });

    const result = await new GeminiProvider(config).generateStoryboard(
      input.topicKey,
      input.groundedSnippets,
    );

    expect(result.scenes).toHaveLength(2);
  });

  it('generates a valid MCQ draft', async () => {
    mockResponse({
      prompt: 'What is the prime factorization of 12?',
      options: ['2 x 2 x 3', '2 x 6', '3 x 4', '1 x 12'],
      answerKey: '2 x 2 x 3',
      explanation: '12 is the product of 2, 2 and 3.',
      difficulty: 'EASY',
    });

    const result = await new GeminiProvider(config).generateQuestionDraft(
      input.topicKey,
      'LO1',
      input.groundedSnippets,
    );

    expect(result.question.answerKey).toBe('2 x 2 x 3');
    expect(result.question.learningOutcomeCode).toBe('LO1');
  });

  it('rejects an invalid MCQ answer', async () => {
    mockResponse({
      prompt: 'Which number is prime?',
      options: ['2', '4', '6', '8'],
      answerKey: '9',
      explanation: 'Invalid test answer.',
      difficulty: 'EASY',
    });

    await expect(
      new GeminiProvider(config).generateQuestionDraft(
        input.topicKey,
        'LO1',
        input.groundedSnippets,
      ),
    ).rejects.toThrow('invalid question draft');
  });

  it('sends the expected curriculum payload and keeps the key out of the body and URL', async () => {
    const mock = mockResponse(validReply);

    await new GeminiProvider(config).generateTutorReply(input);

    const call = mock.mock.calls[0];
    if (!call) throw new Error('Expected a Gemini request');

    const [url, options] = call;

    expect(url).toBe(
      'https://generativelanguage.googleapis.com/v1beta/models/test-model:generateContent',
    );
    expect(options?.method).toBe('POST');
    expect(new Headers(options?.headers).get('x-goog-api-key')).toBe(config.GEMINI_API_KEY);

    if (typeof options?.body !== 'string') {
      throw new Error('Expected JSON request body');
    }

    expect(options.body).not.toContain('synthetic-test-key');
    expect(options.body).toContain(JSON.stringify(JSON.stringify(input)));
  });
});
