import type { AuthMessage, AuthMessageSender } from './auth-message-sender.js';

export class MailpitAuthMessageSender implements AuthMessageSender {
  constructor(nodeEnv: string) {
    if (nodeEnv !== 'development') {
      throw new Error('Mailpit sender is restricted to development.');
    }
  }

  async send(message: AuthMessage): Promise<void> {
    const subject =
      message.purpose === 'INVITE'
        ? 'Your LMS invitation'
        : message.purpose === 'OTP_VERIFY'
          ? 'Your LMS verification code'
          : 'Your LMS password reset';

    const text = [
      'LearnSphere LMS - Local development email',
      '',
      `Purpose: ${message.purpose}`,
      `Token: ${message.token}`,
      `Expires: ${message.expiresAt.toISOString()}`,
      '',
      'Open the LMS at http://localhost:5173',
      'Select the appropriate action under Account access.',
      'This message is for local testing only.',
    ].join('\n');

    const response = await fetch('http://127.0.0.1:8025/api/v1/send', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        From: {
          Email: 'noreply@learnsphere.example',
          Name: 'LearnSphere LMS',
        },
        To: [{ Email: message.to }],
        Subject: subject,
        Text: text,
      }),
      signal: AbortSignal.timeout(5000),
    });

    if (!response.ok) {
      throw new Error(`Local email delivery failed (${String(response.status)}).`);
    }
  }
}
