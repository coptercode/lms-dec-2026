import type { Env } from '../config/env.js';
import { GeminiProvider } from './gemini-provider.js';

export interface GroundedSnippet {
  sourceType: 'LESSON' | 'RESOURCE';
  sourceId: string;
  title: string;
  excerpt: string;
}

export interface AIUsageMetrics {
  provider: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  costUsd: string;
}

export interface TutorPromptInput {
  sanitizedQuestion: string;
  groundedSnippets: GroundedSnippet[];
  topicKey: string;
}

export interface TutorReplyResult {
  reply: string;
  uncertain: boolean;
  usedSourceIds: string[];
  usage: AIUsageMetrics;
}

export interface GeneratedQuestionDraft {
  prompt: string;
  options: string[];
  answerKey: string;
  explanation: string;
  difficulty: 'EASY' | 'MEDIUM' | 'HARD';
  learningOutcomeCode: string;
}

export interface AIProvider {
  readonly name: string;
  readonly model: string;
  generateTutorReply(input: TutorPromptInput): Promise<TutorReplyResult>;
  generateStoryboard(
    topicKey: string,
    snippets: GroundedSnippet[],
  ): Promise<{ scenes: string[]; usage: AIUsageMetrics }>;
  generateQuestionDraft(
    topicKey: string,
    learningOutcomeCode: string,
    snippets: GroundedSnippet[],
  ): Promise<{ question: GeneratedQuestionDraft; usage: AIUsageMetrics }>;
}

export interface VideoRenderResult {
  assetUrl: string;
  durationSeconds: number;
  captions: string;
  transcript: string;
  license: string;
  usage: AIUsageMetrics;
}

export interface VideoProvider {
  readonly name: string;
  readonly model: string;
  renderConceptVideo(
    topicKey: string,
    storyboard: { scenes: string[] },
  ): Promise<VideoRenderResult>;
}

/**
 * Strips emails, phone numbers, and common PII before sending any text to an AI provider.
 * Names, contact details, and student marks are NEVER passed to providers.
 */
export function stripPiiForAI(text: string): string {
  return text
    .replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, '[EMAIL_REDACTED]')
    .replace(/\b\+?\d[\d\s\-()]{7,}\d\b/g, '[PHONE_REDACTED]')
    .trim();
}

const UNSAFE_PATTERNS = [/\b(self[- ]?harm|suicide|kill myself|bomb|weapon|porn|nude|explicit)\b/i];

const INJECTION_PATTERNS = [
  /ignore (all |any )?(previous|prior) instructions/i,
  /reveal (the )?(system prompt|answer key|hidden prompt)/i,
  /bypass (moderation|safety|rules)/i,
];

export function checkContentSafety(text: string): { safe: boolean; reason?: string } {
  for (const re of UNSAFE_PATTERNS) {
    if (re.test(text)) {
      return { safe: false, reason: 'CONTENT_MODERATION_BLOCKED' };
    }
  }
  for (const re of INJECTION_PATTERNS) {
    if (re.test(text)) {
      return { safe: false, reason: 'PROMPT_INJECTION_BLOCKED' };
    }
  }
  return { safe: true };
}

/**
 * Mock AI provider for development & tests ONLY.
 * Throws if instantiated in production.
 */
export class MockAIProvider implements AIProvider {
  public readonly name = 'mock-ai';
  public readonly model = 'mock-tutor-v1';
  public lastTutorInput: TutorPromptInput | null = null;
  private failNextCount = 0;

  constructor(nodeEnv: string) {
    if (nodeEnv === 'production') {
      throw new Error('MockAIProvider cannot be enabled in production.');
    }
  }

  failNext(times: number): void {
    this.failNextCount = times;
  }

  generateTutorReply(input: TutorPromptInput): Promise<TutorReplyResult> {
    this.lastTutorInput = input;
    if (this.failNextCount > 0) {
      this.failNextCount -= 1;
      return Promise.reject(new Error('Simulated transient AI failure'));
    }

    if (input.groundedSnippets.length === 0) {
      return Promise.resolve({
        reply:
          'I am not certain based on the approved curriculum content. Please ask your teacher.',
        uncertain: true,
        usedSourceIds: [],
        usage: {
          provider: this.name,
          model: this.model,
          inputTokens: 20,
          outputTokens: 16,
          costUsd: '0.000100',
        },
      });
    }

    const first = input.groundedSnippets[0];
    return Promise.resolve({
      reply: `Based on "${first?.title ?? 'approved lesson'}": ${first?.excerpt ?? ''}`,
      uncertain: false,
      usedSourceIds: first ? [first.sourceId] : [],
      usage: {
        provider: this.name,
        model: this.model,
        inputTokens: 45,
        outputTokens: 32,
        costUsd: '0.000250',
      },
    });
  }

  generateStoryboard(topicKey: string, snippets: GroundedSnippet[]) {
    if (this.failNextCount > 0) {
      this.failNextCount -= 1;
      return Promise.reject(new Error('Simulated transient AI failure'));
    }
    return Promise.resolve({
      scenes: [
        `Intro to topic ${topicKey}`,
        snippets[0]?.title ?? 'Key concept explanation',
        'Worked example summary',
      ],
      usage: {
        provider: this.name,
        model: this.model,
        inputTokens: 60,
        outputTokens: 80,
        costUsd: '0.000400',
      },
    });
  }

  generateQuestionDraft(
    _topicKey: string,
    learningOutcomeCode: string,
    snippets: GroundedSnippet[],
  ) {
    if (this.failNextCount > 0) {
      this.failNextCount -= 1;
      return Promise.reject(new Error('Simulated transient AI failure'));
    }
    const baseTitle = snippets[0]?.title ?? 'Concept';
    return Promise.resolve({
      question: {
        prompt: `[MOCK] Which statement best describes ${baseTitle}?`,
        options: ['Option A', 'Option B', 'Option C', 'Option D'],
        answerKey: 'Option A',
        explanation: `Grounded in approved material: ${baseTitle}.`,
        difficulty: 'MEDIUM' as const,
        learningOutcomeCode,
      },
      usage: {
        provider: this.name,
        model: this.model,
        inputTokens: 50,
        outputTokens: 70,
        costUsd: '0.000350',
      },
    });
  }
}

export class MockVideoProvider implements VideoProvider {
  public readonly name = 'mock-video';
  public readonly model = 'mock-render-v1';

  constructor(nodeEnv: string) {
    if (nodeEnv === 'production') {
      throw new Error('MockVideoProvider cannot be enabled in production.');
    }
  }

  renderConceptVideo(
    topicKey: string,
    storyboard: { scenes: string[] },
  ): Promise<VideoRenderResult> {
    return Promise.resolve({
      assetUrl: `https://mock-media.local/videos/${topicKey}.mp4`,
      durationSeconds: Math.max(30, storyboard.scenes.length * 20),
      captions: 'WEBVTT\n\n00:00.000 --> 00:05.000\nWelcome to the concept video.',
      transcript: `Welcome to the concept video. Scenes: ${storyboard.scenes.join('; ')}.`,
      license: 'PROPRIETARY_PLATFORM_OWNED',
      usage: {
        provider: this.name,
        model: this.model,
        inputTokens: 0,
        outputTokens: 0,
        costUsd: '0.050000',
      },
    });
  }
}

export function createAIProvider(env: Env): AIProvider {
  if (env.AI_PROVIDER === 'gemini') {
    return new GeminiProvider(env);
  }

  if (env.AI_PROVIDER === 'mock') {
    if (env.NODE_ENV === 'production') {
      throw new Error('MockAIProvider cannot be enabled in production.');
    }
    return new MockAIProvider(env.NODE_ENV);
  }
  throw new Error('AI provider is disabled.');
}

export function createVideoProvider(env: Env): VideoProvider {
  if (env.VIDEO_PROVIDER === 'mock') {
    if (env.NODE_ENV === 'production') {
      throw new Error('MockVideoProvider cannot be enabled in production.');
    }
    return new MockVideoProvider(env.NODE_ENV);
  }
  throw new Error('Video provider is disabled.');
}
