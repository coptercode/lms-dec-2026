const crypto = require('crypto');
const env = require('../../config/env');
const { AppError } = require('../../utils/errors');

const DOMAIN_REGEX = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/i;

function getLiveClassProviderStatus() {
  const provider = (env.liveClassProvider || '').trim().toLowerCase();
  const domain = (env.jitsiDomain || '').trim();

  if (!provider) {
    return {
      configured: false,
      provider: null,
      domain: null,
      reason: 'Live-class conferencing provider is not configured. Set LIVE_CLASS_PROVIDER=jitsi and JITSI_DOMAIN on the server.',
    };
  }

  if (provider !== 'jitsi') {
    return {
      configured: false,
      provider: null,
      domain: null,
      reason: `Unsupported LIVE_CLASS_PROVIDER "${provider}". Supported provider: jitsi.`,
    };
  }

  if (!domain || !DOMAIN_REGEX.test(domain)) {
    return {
      configured: false,
      provider: 'jitsi',
      domain: null,
      reason: 'JITSI_DOMAIN is missing or invalid. Configure a valid domain (e.g., meet.jit.si or your self-hosted Jitsi domain).',
    };
  }

  return {
    configured: true,
    provider: 'jitsi',
    domain,
    reason: null,
  };
}

function createJitsiMeeting({ title = 'class', schoolId = '', sectionId = '' } = {}) {
  const status = getLiveClassProviderStatus();
  if (!status.configured) {
    throw new AppError(503, status.reason || 'Live-class conferencing is unavailable');
  }

  const slugTitle = String(title || 'class')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 24) || 'class';
  const schoolShort = String(schoolId || '').replace(/[^a-z0-9]/gi, '').slice(0, 6);
  const sectionShort = String(sectionId || '').replace(/[^a-z0-9]/gi, '').slice(0, 6);
  const entropy = crypto.randomBytes(8).toString('hex');
  const roomName = ['lms', schoolShort, sectionShort, slugTitle, entropy]
    .filter(Boolean)
    .join('-');

  return {
    provider: 'jitsi',
    externalMeetingId: roomName,
    meetingUrl: `https://${status.domain}/${roomName}`,
  };
}

module.exports = {
  getLiveClassProviderStatus,
  createJitsiMeeting,
};
