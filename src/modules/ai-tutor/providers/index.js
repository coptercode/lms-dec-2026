const env = require('../../../config/env');
const { AppError } = require('../../../utils/errors');
const { createGeminiProvider } = require('./geminiProvider');
const { createOpenAiProvider } = require('./openaiProvider');

/**
 * Provider registry for pluggable LLM backends.
 * New providers (e.g., Anthropic, AWS Bedrock, local Ollama) can be registered here
 * implementing { name, model, isConfigured(), generateResponse(params) }.
 */
const PROVIDER_FACTORIES = {
  gemini: () => createGeminiProvider(),
  openai: () => createOpenAiProvider(),
};

let overrideProvider = null;

function setProviderOverride(provider) {
  overrideProvider = provider;
}

function resetProviderOverride() {
  overrideProvider = null;
}

function resolveConfiguredProvider() {
  if (overrideProvider) {
    return overrideProvider;
  }

  const explicit = (env.aiTutorProvider || '').trim().toLowerCase();
  if (explicit === 'none' || explicit === 'disabled') {
    return null;
  }
  if (explicit) {
    const factory = PROVIDER_FACTORIES[explicit];
    if (!factory) {
      return null;
    }
    const candidate = factory();
    return candidate.isConfigured() ? candidate : null;
  }

  // Auto-detect only when credentials are actually present in env
  if (env.geminiApiKey) {
    return createGeminiProvider();
  }
  if (env.openaiApiKey) {
    return createOpenAiProvider();
  }
  return null;
}

function getAiTutorProvider() {
  const provider = resolveConfiguredProvider();
  if (!provider || !provider.isConfigured()) {
    throw new AppError(
      503,
      'AI tutor service is not configured. Set AI_TUTOR_PROVIDER and the corresponding provider API key on the server to enable AI responses.'
    );
  }
  return provider;
}

function getProviderStatus() {
  const explicit = (env.aiTutorProvider || '').trim().toLowerCase();
  const provider = resolveConfiguredProvider();

  if (provider && provider.isConfigured()) {
    return {
      configured: true,
      provider: provider.name,
      model: provider.model,
      availableProviders: Object.keys(PROVIDER_FACTORIES),
    };
  }

  let reason = 'No LLM provider credentials are configured';
  if (explicit && !['none', 'disabled'].includes(explicit) && !PROVIDER_FACTORIES[explicit]) {
    reason = `Unsupported AI_TUTOR_PROVIDER "${explicit}"`;
  } else if (explicit && PROVIDER_FACTORIES[explicit]) {
    reason = `Provider "${explicit}" is selected but its API key is missing`;
  } else if (explicit === 'none' || explicit === 'disabled') {
    reason = 'AI tutor provider is explicitly disabled';
  }

  return {
    configured: false,
    provider: explicit && PROVIDER_FACTORIES[explicit] ? explicit : null,
    model: null,
    reason,
    availableProviders: Object.keys(PROVIDER_FACTORIES),
  };
}

module.exports = {
  PROVIDER_FACTORIES,
  getAiTutorProvider,
  getProviderStatus,
  setProviderOverride,
  resetProviderOverride,
};
