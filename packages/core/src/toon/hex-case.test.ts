import { describe, it, expect } from 'vitest';
import {
  encodeEventToToon,
  decodeEventFromToon,
  shallowParseToon,
} from './index.js';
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

describe('lowercase hex event fields (NIP-01)', () => {
  it('decodes an event whose id, pubkey and sig are lowercase hex', () => {
    const event = createTestEvent();
    expect(decodeEventFromToon(encodeEventToToon(event)).id).toBe(event.id);
    expect(shallowParseToon(encodeEventToToon(event)).pubkey).toBe(
      event.pubkey
    );
  });

  it.each([
    ['id', { id: 'A'.repeat(64) }],
    ['pubkey', { pubkey: 'B'.repeat(64) }],
    ['sig', { sig: 'C'.repeat(128) }],
  ] as const)('refuses an uppercase %s when decoding', (field, overrides) => {
    const encoded = encodeEventToToon(createTestEvent(overrides));
    expect(() => decodeEventFromToon(encoded)).toThrow(field);
  });

  it.each([
    ['id', { id: 'A'.repeat(64) }],
    ['pubkey', { pubkey: 'B'.repeat(64) }],
    ['sig', { sig: 'C'.repeat(128) }],
  ] as const)(
    'refuses an uppercase %s when shallow parsing',
    (field, overrides) => {
      const encoded = encodeEventToToon(createTestEvent(overrides));
      expect(() => shallowParseToon(encoded)).toThrow(field);
    }
  );
});
