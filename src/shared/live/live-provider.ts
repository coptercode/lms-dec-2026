import crypto from 'node:crypto';

export interface LiveClassProvider {
  createRoom(title: string): Promise<{ roomId: string }>;
  startRecording(roomId: string): Promise<{ recordingRef: string }>;
  stopRecording(roomId: string): Promise<void>;
}

/**
 * Mock live-class provider for development and testing ONLY.
 * Strictly forbidden in production.
 */
export class MockLiveClassProvider implements LiveClassProvider {
  constructor(nodeEnv: string) {
    if (nodeEnv === 'production') {
      throw new Error('MockLiveClassProvider cannot be enabled in production');
    }
  }

  createRoom(title: string): Promise<{ roomId: string }> {
    return Promise.resolve({ roomId: `mock-room-${title.slice(0, 8)}-${crypto.randomUUID().slice(0, 8)}` });
  }

  startRecording(roomId: string): Promise<{ recordingRef: string }> {
    return Promise.resolve({ recordingRef: `mock-rec-${roomId}-${crypto.randomUUID().slice(0, 8)}` });
  }

  stopRecording(_roomId: string): Promise<void> {
    return Promise.resolve();
  }
}
