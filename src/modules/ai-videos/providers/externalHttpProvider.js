const env = require('../../../config/env');
const { AppError } = require('../../../utils/errors');

/**
 * Extensible HTTP adapter for an external AI animated concept video rendering service.
 * Expected remote contract:
 *   POST {baseUrl}/jobs        -> { externalJobId, status, videoUrl?, thumbnailUrl?, streamingManifestUrl?, durationSeconds?, format? }
 *   GET  {baseUrl}/jobs/{id}   -> { status, videoUrl?, thumbnailUrl?, streamingManifestUrl?, durationSeconds?, format?, errorMessage? }
 */
function createExternalHttpVideoProvider(options = {}) {
  const baseUrl = (options.baseUrl ?? env.aiVideoApiBaseUrl ?? '').replace(/\/+$/, '');
  const apiKey = (options.apiKey ?? env.aiVideoApiKey ?? '').trim();
  const fetchImpl = options.fetchImpl || global.fetch;

  async function callApi(endpoint, init) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? env.aiVideoTimeoutMs);
    let response;
    try {
      response = await fetchImpl(endpoint, {
        ...init,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
          ...(init?.headers || {}),
        },
        signal: controller.signal,
      });
    } catch (err) {
      if (err && err.name === 'AbortError') {
        throw new AppError(504, 'AI video provider request timed out');
      }
      throw new AppError(502, 'Unable to reach AI video provider');
    } finally {
      clearTimeout(timer);
    }

    if (response.status === 429) {
      throw new AppError(429, 'AI video provider rate limit exceeded');
    }
    if (response.status === 401 || response.status === 403) {
      throw new AppError(502, 'AI video provider authentication failed');
    }
    if (!response.ok) {
      throw new AppError(502, `AI video provider returned an error (HTTP ${response.status})`);
    }

    try {
      return await response.json();
    } catch {
      throw new AppError(502, 'AI video provider returned an invalid response');
    }
  }

  return {
    name: 'external_http',
    isConfigured() {
      return Boolean(baseUrl && apiKey);
    },
    async submitJob(payload) {
      if (!this.isConfigured()) {
        throw new AppError(503, 'AI video generation provider is not configured');
      }
      const data = await callApi(`${baseUrl}/jobs`, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      if (!data?.externalJobId) {
        throw new AppError(502, 'AI video provider did not return a job ID');
      }
      return {
        externalJobId: String(data.externalJobId),
        status: ['queued', 'generating', 'completed', 'failed'].includes(data.status) ? data.status : 'queued',
        videoUrl: data.videoUrl || null,
        thumbnailUrl: data.thumbnailUrl || null,
        streamingManifestUrl: data.streamingManifestUrl || null,
        durationSeconds: Number.isInteger(data.durationSeconds) ? data.durationSeconds : null,
        format: typeof data.format === 'string' ? data.format.slice(0, 32) : null,
        errorMessage: typeof data.errorMessage === 'string' ? data.errorMessage.slice(0, 500) : null,
      };
    },
    async getJobStatus(externalJobId) {
      if (!this.isConfigured()) {
        throw new AppError(503, 'AI video generation provider is not configured');
      }
      const data = await callApi(`${baseUrl}/jobs/${encodeURIComponent(externalJobId)}`, {
        method: 'GET',
      });
      return {
        status: ['queued', 'generating', 'completed', 'failed'].includes(data?.status) ? data.status : 'generating',
        videoUrl: data?.videoUrl || null,
        thumbnailUrl: data?.thumbnailUrl || null,
        streamingManifestUrl: data?.streamingManifestUrl || null,
        durationSeconds: Number.isInteger(data?.durationSeconds) ? data.durationSeconds : null,
        format: typeof data?.format === 'string' ? data.format.slice(0, 32) : null,
        errorMessage: typeof data?.errorMessage === 'string' ? data.errorMessage.slice(0, 500) : null,
      };
    },
  };
}

module.exports = { createExternalHttpVideoProvider };
