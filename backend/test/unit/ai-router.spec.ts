import { ConfigService } from '@nestjs/config';
import { AiRouterService } from '../../src/ai/ai-router.service';
import { GroqProvider } from '../../src/ai/providers/groq.provider';
import { GeminiProvider } from '../../src/ai/providers/gemini.provider';

describe('AI provider fallback', () => {
  it('falls back from Groq to Gemini after provider failure', async () => {
    const groq = {
      name: 'groq',
      isConfigured: jest.fn(() => true),
      complete: jest.fn().mockRejectedValue(new Error('unavailable')),
    };
    const gemini = {
      name: 'gemini',
      isConfigured: jest.fn(() => true),
      complete: jest.fn().mockResolvedValue({
        text: '{"answer":"grounded"}',
        provider: 'gemini',
      }),
    };
    const config = {
      get: (name: string) =>
        ({
          AI_CONCURRENCY: 1,
          AI_TIMEOUT_MS: 100,
          AI_TOTAL_DEADLINE_MS: 2000,
          AI_MAX_RETRIES: 0,
        })[name],
    };
    const router = new AiRouterService(
      groq as unknown as GroqProvider,
      gemini as unknown as GeminiProvider,
      config as ConfigService,
    );

    await expect(
      router.complete({
        system: 'rules',
        user: 'facts',
        json: true,
        maxTokens: 50,
        validate: (text) => text.includes('grounded'),
      }),
    ).resolves.toEqual({
      text: '{"answer":"grounded"}',
      provider: 'gemini',
    });
    expect(groq.complete).toHaveBeenCalledTimes(1);
    expect(gemini.complete).toHaveBeenCalledTimes(1);
  });

  it('rejects invalid provider output and tries the next provider', async () => {
    const groq = {
      name: 'groq',
      isConfigured: jest.fn(() => true),
      complete: jest.fn().mockResolvedValue({
        text: '{"number":999}',
        provider: 'groq',
      }),
    };
    const gemini = {
      name: 'gemini',
      isConfigured: jest.fn(() => true),
      complete: jest.fn().mockResolvedValue({
        text: '{"number":3}',
        provider: 'gemini',
      }),
    };
    const config = {
      get: (name: string) =>
        ({
          AI_CONCURRENCY: 1,
          AI_TIMEOUT_MS: 100,
          AI_TOTAL_DEADLINE_MS: 2000,
          AI_MAX_RETRIES: 0,
        })[name],
    };
    const router = new AiRouterService(
      groq as unknown as GroqProvider,
      gemini as unknown as GeminiProvider,
      config as ConfigService,
    );

    await expect(
      router.complete({
        system: 'rules',
        user: 'facts',
        json: true,
        maxTokens: 50,
        validate: (text) => text.includes('"number":3'),
      }),
    ).resolves.toMatchObject({ provider: 'gemini' });
  });
});
