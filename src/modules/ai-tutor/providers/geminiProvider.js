const env = require('../../../config/env');
const { AppError } = require('../../../utils/errors');

/**
 * Real Google Gemini REST API adapter.
 * Uses native fetch and sends the API key strictly via the x-goog-api-key header.
 */
function createGeminiProvider(options = {}) {
  const apiKey = (options.apiKey ?? env.geminiApiKey ?? '').trim();
  const model = (options.model ?? env.geminiModel ?? 'gemini-2.0-flash').trim();
  const baseUrl = (options.baseUrl ?? 'https://generativelanguage.googleapis.com/v1beta').replace(/\/+$/, '');
  const fetchImpl = options.fetchImpl || global.fetch;

  return {
    name: 'gemini',
    model,
    isConfigured() {
      return Boolean(apiKey);
    },
    async generateResponse({ systemPrompt, messages, maxOutputTokens, temperature, timeoutMs }) {
      if (!apiKey) {
        throw new AppError(503, 'AI tutor provider (gemini) is not configured');
      }

      const endpoint = `${baseUrl}/models/${encodeURIComponent(model)}:generateContent`;
      const contents = messages.map((m) => ({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: String(m.content || '') }],
      }));

      const payload = {
        systemInstruction: { parts: [{ text: String(systemPrompt || '') }] },
        contents,
        generationConfig: {
          temperature: temperature ?? 0.4,
          maxOutputTokens: maxOutputTokens ?? env.aiTutorMaxOutputTokens,
        },
      };

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs ?? env.aiTutorTimeoutMs);

      let response;
      try {
        response = await fetchImpl(endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey,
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

      const candidate = body?.candidates?.[0];
      const text = (candidate?.content?.parts || [])
        .map((p) => (typeof p?.text === 'string' ? p.text : ''))
        .join('')
        .trim();

      if (!text) {
        throw new AppError(502, 'AI tutor provider returned an empty response');
      }

      const promptTokens = Number(body?.usageMetadata?.promptTokenCount) || 0;
      const completionTokens = Number(body?.usageMetadata?.candidatesTokenCount) || 0;
      const totalTokens = Number(body?.usageMetadata?.totalTokenCount) || promptTokens + completionTokens;

      return {
        content: text,
        provider: 'gemini',
        model: body?.modelVersion || model,
        promptTokens,
        completionTokens,
        totalTokens,
        finishReason: candidate?.finishReason || 'STOP',
      };
    },
  };
}

module.exports = { createGeminiProvider };
