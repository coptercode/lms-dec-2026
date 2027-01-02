import { afterEach, describe, expect, it, vi } from 'vitest';
import { MailpitAuthMessageSender } from '../src/shared/notifications/mailpit-auth-message-sender.js';

const message = {
  to: 'teacher@example.com',
  purpose: 'INVITE' as const,
  token: 'synthetic-test-token',
  expiresAt: new Date('2030-01-01T00:00:00Z'),
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('MailpitAuthMessageSender', () => {
  it('delivers an invitation to the local Mailpit API', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    const sender = new MailpitAuthMessageSender('development');
    await sender.send(message);

    expect(fetchMock).toHaveBeenCalledOnce();

    const call = fetchMock.mock.calls[0];
    if (!call) {
      throw new Error('Expected an email request');
    }

    const [url, options] = call;
    expect(url).toBe('http://127.0.0.1:8025/api/v1/send');
    expect(options?.method).toBe('POST');

    if (typeof options?.body !== 'string') {
      throw new Error('Expected a JSON request body');
    }

    const body: unknown = JSON.parse(options.body);

    expect(body).toMatchObject({
      To: [{ Email: message.to }],
      Subject: 'Your LMS invitation',
    });

    expect(options.body).toContain(message.token);
  });

  it('reports unsuccessful email delivery', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 500 })),
    );

    const sender = new MailpitAuthMessageSender('development');
    await expect(sender.send(message)).rejects.toThrow('Local email delivery failed (500).');
  });

  it('rejects production and test environments', () => {
    expect(() => new MailpitAuthMessageSender('production')).toThrow();
    expect(() => new MailpitAuthMessageSender('test')).toThrow();
  });
});
