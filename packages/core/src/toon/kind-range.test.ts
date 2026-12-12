import { describe, it, expect } from 'vitest';
import {
  encodeEventToToon,
  decodeEventFromToon,
  shallowParseToon,
  ToonDecodeError,
} from './index.js';
import type { NostrEvent } from 'nostr-tools/pure';

const eventWithKind = (kind: number): NostrEvent => ({
  id: 'a'.repeat(64),
  pubkey: 'b'.repeat(64),
  kind,
  content: 'Hello, world!',
  tags: [],
  created_at: 1234567890,
  sig: 'c'.repeat(128),
});

// NIP-01 kinds are integers in 0..65535. The encoder does not validate, so
// it can produce the bytes a foreign sender could put on the wire; both
// decode paths must reject kinds outside the range instead of accepting
// any integer.
describe('kind range validation', () => {
  it.each([-1, 65536])('decodeEventFromToon rejects kind %i', (kind) => {
    const bytes = encodeEventToToon(eventWithKind(kind));
    expect(() => decodeEventFromToon(bytes)).toThrow(ToonDecodeError);
    expect(() => decodeEventFromToon(bytes)).toThrow(/0\.\.65535/);
  });

  it.each([-1, 65536])('shallowParseToon rejects kind %i', (kind) => {
    const bytes = encodeEventToToon(eventWithKind(kind));
    expect(() => shallowParseToon(bytes)).toThrow(ToonDecodeError);
    expect(() => shallowParseToon(bytes)).toThrow(/0\.\.65535/);
  });

  it.each([0, 1, 30617, 65535])('accepts boundary kind %i', (kind) => {
    const bytes = encodeEventToToon(eventWithKind(kind));
    expect(decodeEventFromToon(bytes).kind).toBe(kind);
    expect(shallowParseToon(bytes).kind).toBe(kind);
  });
});
