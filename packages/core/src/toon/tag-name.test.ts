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

describe('a tag has a non-empty name (NIP-01)', () => {
  it.each([[], [['d']], [['e', '1'.repeat(64)]], [['e', '']]])(
    'decodes tags %j',
    (tags) => {
      const event = createTestEvent({ tags });
      expect(decodeEventFromToon(encodeEventToToon(event)).tags).toEqual(tags);
    }
  );

  it.each([[['']], [['', 'value']]])(
    'refuses tags %j when decoding',
    (tags) => {
      const encoded = encodeEventToToon(createTestEvent({ tags }));
      expect(() => decodeEventFromToon(encoded)).toThrow('non-empty tag name');
    }
  );
});
