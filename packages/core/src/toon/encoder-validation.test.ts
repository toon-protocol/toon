import { describe, it, expect } from 'vitest';
import {
  encodeEventToToon,
  encodeEventToToonString,
  decodeEventFromToon,
  ToonEncodeError,
} from './index.js';
import type { NostrEvent } from 'nostr-tools/pure';

const validEvent = (): NostrEvent => ({
  id: 'a'.repeat(64),
  pubkey: 'b'.repeat(64),
  kind: 1,
  content: 'Hello, world!',
  tags: [['e', '1'.repeat(64)]],
  created_at: 1234567890,
  sig: 'c'.repeat(128),
});

// The encoder used to accept every one of these and emit bytes the decoder
// then refused, so the failure surfaced at the peer instead of the sender.
const malformed: [string, unknown][] = [
  ['a non-object', null],
  ['a short id', { ...validEvent(), id: 'abc' }],
  ['a non-hex pubkey', { ...validEvent(), pubkey: 'z'.repeat(64) }],
  ['a fractional kind', { ...validEvent(), kind: 1.5 }],
  ['non-string content', { ...validEvent(), content: 42 }],
  ['tags that are not an array', { ...validEvent(), tags: 'e' }],
  ['a tag that is not an array', { ...validEvent(), tags: ['e'] }],
  ['a non-string tag value', { ...validEvent(), tags: [['e', 1]] }],
  ['a fractional created_at', { ...validEvent(), created_at: 1.5 }],
  ['a short sig', { ...validEvent(), sig: 'abc' }],
];

describe('encoder validation', () => {
  it.each(malformed)('refuses %s in both encoders', (_name, event) => {
    expect(() => encodeEventToToon(event as NostrEvent)).toThrow(ToonEncodeError);
    expect(() => encodeEventToToonString(event as NostrEvent)).toThrow(ToonEncodeError);
  });

  it('still encodes a valid event, and the decoder accepts it back', () => {
    const event = validEvent();
    expect(decodeEventFromToon(encodeEventToToon(event))).toEqual(event);
    expect(encodeEventToToonString(event).length).toBeGreaterThan(0);
  });
});
