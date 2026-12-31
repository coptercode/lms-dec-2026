const env = require('../../../config/env');
const { AppError } = require('../../../utils/errors');

/**
 * Real OpenAI-compatible Chat Completions REST API adapter.
 * Works with OpenAI as well as OpenAI-compatible gateways/self-hosted servers via OPENAI_BASE_URL.
 */
function createOpenAiProvider(options = {}) {
  const apiKey = (options.apiKey ?? env.openaiApiKey ?? '').trim();
  const model = (options.model ?? env.openaiModel ?? 'gpt-4o-mini').trim();
  const baseUrl = (options.baseUrl ?? env.openaiBaseUrl ?? 'https://api.openai.com/v1').replace(/\/+$/, '');
  const fetchImpl = options.fetchImpl || global.fetch;

  return {
    name: 'openai',
    model,
    isConfigured() {
      return Boolean(apiKey);
    },
    async generateResponse({ systemPrompt, messages, maxOutputTokens, temperature, timeoutMs }) {
      if (!apiKey) {
        throw new AppError(503, 'AI tutor provider (openai) is not configured');
      }

      const endpoint = `${baseUrl}/chat/completions`;
      const payload = {
        model,
        temperature: temperature ?? 0.4,
        max_tokens: maxOutputTokens ?? env.aiTutorMaxOutputTokens,
        messages: [
          { role: 'system', content: String(systemPrompt || '') },
          ...messages.map((m) => ({
            role: m.role === 'assistant' ? 'assistant' : 'user',
            content: String(m.content || ''),
          })),
        ],
      };

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs ?? env.aiTutorTimeoutMs);

      let response;
      try {
        response = await fetchImpl(endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${apiKey}`,
          },
          body: JSON.stringify(payload),
          signal: controller.signal,
        });
      } catch (err) {
        if (err && err.name === 'AbortError') {
          throw new AppError(504, 'AI tutor provider request timed out');
        }
        throw new AppError(502, 'Unable to reach AI tutor provider');
      } finally {
        clearTimeout(timer);
      }

      if (response.status === 429) {
        throw new AppError(429, 'AI tutor provider rate limit exceeded. Please try again later.');
      }
      if (response.status === 401 || response.status === 403) {
        throw new AppError(502, 'AI tutor provider authentication failed');
      }
      if (!response.ok) {
        throw new AppError(502, `AI tutor provider returned an error (HTTP ${response.status})`);
      }

      let body;
      try {
        body = await response.json();
      } catch {
        throw new AppError(502, 'AI tutor provider returned an invalid response');
      }

      const choice = body?.choices?.[0];
      const text = typeof choice?.message?.content === 'string' ? choice.message.content.trim() : '';

      if (!text) {
        throw new AppError(502, 'AI tutor provider returned an empty response');
      }

      const promptTokens = Number(body?.usage?.prompt_tokens) || 0;
      const completionTokens = Number(body?.usage?.completion_tokens) || 0;
      const totalTokens = Number(body?.usage?.total_tokens) || promptTokens + completionTokens;

      return {
        content: text,
        provider: 'openai',
        model: body?.model || model,
        promptTokens,
        completionTokens,
        totalTokens,
        finishReason: choice?.finish_reason || 'stop',
      };
    },
  };
}

module.exports = { createOpenAiProvider };
