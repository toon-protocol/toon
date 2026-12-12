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

// A NIP-01 event has exactly seven fields. The encoder does not validate,
// so it can produce the bytes a foreign sender could put on the wire; the
// decoder must not hand an eighth, unsigned field back typed as NostrEvent.
describe('unknown event fields', () => {
  it('decodes an event with exactly the seven NIP-01 fields', () => {
    const decoded = decodeEventFromToon(
      encodeEventToToon(createTestEvent())
    );
    expect(Object.keys(decoded).sort()).toEqual([
      'content',
      'created_at',
      'id',
      'kind',
      'pubkey',
      'sig',
      'tags',
    ]);
  });

  it.each([
    { relay: 'wss://relay.example' },
    { ID: 'd'.repeat(64) },
    { extra: 1 },
  ])('refuses an event carrying %o', (extra) => {
    const encoded = encodeEventToToon({
      ...createTestEvent(),
      ...extra,
    } as unknown as NostrEvent);
    expect(() => decodeEventFromToon(encoded)).toThrow('unknown field');
  });
});
