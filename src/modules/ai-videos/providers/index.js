const env = require('../../../config/env');
const { AppError } = require('../../../utils/errors');
const { createExternalHttpVideoProvider } = require('./externalHttpProvider');

/**
 * Pluggable AI video-generation provider registry.
 * Additional rendering backends (e.g., Remotion/Manim worker, Runway, Sora, HeyGen)
 * can be registered here implementing:
 *   { name, isConfigured(), submitJob(payload), getJobStatus(externalJobId) }.
 */
const VIDEO_PROVIDER_FACTORIES = {
  external_http: () => createExternalHttpVideoProvider(),
};

let overrideVideoProvider = null;

function setVideoProviderOverride(provider) {
  overrideVideoProvider = provider;
}

function resetVideoProviderOverride() {
  overrideVideoProvider = null;
}

function resolveVideoProvider() {
  if (overrideVideoProvider) {
    return overrideVideoProvider;
  }

  const explicit = (env.aiVideoProvider || '').trim().toLowerCase();
  if (explicit === 'none' || explicit === 'disabled') {
    return null;
  }
  if (explicit) {
    const factory = VIDEO_PROVIDER_FACTORIES[explicit];
    if (!factory) return null;
    const candidate = factory();
    return candidate.isConfigured() ? candidate : null;
  }

  if (env.aiVideoApiBaseUrl && env.aiVideoApiKey) {
    return createExternalHttpVideoProvider();
  }
  return null;
}

function getVideoProvider() {
  const provider = resolveVideoProvider();
  if (!provider || !provider.isConfigured()) {
    throw new AppError(
      503,
      'AI video generation provider is not configured. Set AI_VIDEO_PROVIDER, AI_VIDEO_API_BASE_URL, and AI_VIDEO_API_KEY on the server to enable video rendering.'
    );
  }
  return provider;
}

function getVideoProviderStatus() {
  const explicit = (env.aiVideoProvider || '').trim().toLowerCase();
  const provider = resolveVideoProvider();

  if (provider && provider.isConfigured()) {
    return {
      configured: true,
      provider: provider.name,
      availableProviders: Object.keys(VIDEO_PROVIDER_FACTORIES),
    };
  }

  let reason = 'No AI video rendering provider credentials are configured';
  if (explicit && !['none', 'disabled'].includes(explicit) && !VIDEO_PROVIDER_FACTORIES[explicit]) {
    reason = `Unsupported AI_VIDEO_PROVIDER "${explicit}"`;
  } else if (explicit && VIDEO_PROVIDER_FACTORIES[explicit]) {
    reason = `Provider "${explicit}" is selected but AI_VIDEO_API_BASE_URL or AI_VIDEO_API_KEY is missing`;
  } else if (explicit === 'none' || explicit === 'disabled') {
    reason = 'AI video generation provider is explicitly disabled';
  }

  return {
    configured: false,
    provider: explicit && VIDEO_PROVIDER_FACTORIES[explicit] ? explicit : null,
    reason,
    availableProviders: Object.keys(VIDEO_PROVIDER_FACTORIES),
  };
}

module.exports = {
  VIDEO_PROVIDER_FACTORIES,
  getVideoProvider,
  getVideoProviderStatus,
  setVideoProviderOverride,
  resetVideoProviderOverride,
};
