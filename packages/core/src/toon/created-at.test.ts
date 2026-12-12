import { describe, it, expect } from 'vitest';
import { encodeEventToToon, decodeEventFromToon } from './index.js';
import type { NostrEvent } from 'nostr-tools/pure';

const createTestEvent = (overrides: Partial<NostrEvent> = {}): NostrEvent => ({
  id: 'a'.repeat(64),
  pubkey: 'b'.repeat(64),
  kind: 1,
  content: 'Hello, world!',
  tags: [],
  created_at: 1234567890,
  sig: 'c'.repeat(128),
  ...overrides,
});

describe('created_at is a non-negative integer timestamp (NIP-01)', () => {
  it.each([0, 1234567890])('decodes created_at %s', (created_at) => {
    const event = createTestEvent({ created_at });
    expect(decodeEventFromToon(encodeEventToToon(event)).created_at).toBe(
      created_at
    );
  });

  it.each([-1, -1234567890, 2 ** 53])(
    'refuses created_at %s when decoding',
    (created_at) => {
      const encoded = encodeEventToToon(createTestEvent({ created_at }));
      expect(() => decodeEventFromToon(encoded)).toThrow('created_at');
    }
  );
});
