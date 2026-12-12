/**
 * The builder must not sign a kind:5094 request the parser reads back
 * differently: an empty/blank contentType defaults to octet-stream on
 * parse, a param entry with no usable key or a non-string value is
 * dropped, and a param key stated twice with different values reads
 * back as only one of them.
 */

import { describe, it, expect } from 'vitest';

import {
  buildBlobStorageRequest,
  parseBlobStorageRequest,
} from './arweave-storage.js';

const SECRET_KEY = new Uint8Array(32).fill(3);
const BLOB = Buffer.from('hello blob');

function build(overrides: Record<string, unknown>) {
  return buildBlobStorageRequest(
    { blobData: BLOB, bid: '10000', ...overrides } as never,
    SECRET_KEY
  );
}

describe('buildBlobStorageRequest refuses what the parser would not read back', () => {
  it('refuses an empty or blank contentType instead of signing a type that defaults away', () => {
    expect(() => build({ contentType: '' })).toThrow();
    expect(() => build({ contentType: '   ' })).toThrow();
    expect(() => build({ contentType: 42 })).toThrow();
  });

  it('refuses a param key stated twice with different values', () => {
    expect(() =>
      build({
        params: [
          { key: 'chunkIndex', value: '1' },
          { key: 'chunkIndex', value: '2' },
        ],
      })
    ).toThrow();
  });

  it('refuses param entries with no usable key or a non-string value', () => {
    expect(() => build({ params: [{ key: '', value: '1' }] })).toThrow();
    expect(() => build({ params: [{ key: 'chunkIndex', value: 1 }] })).toThrow();
    expect(() => build({ params: [null] })).toThrow();
    expect(() => build({ params: 'chunkIndex=1' })).toThrow();
  });

  it('still builds and round-trips a stated type and consistent params', () => {
    const event = build({
      contentType: 'image/png',
      params: [
        { key: 'chunkIndex', value: '1' },
        { key: 'chunkIndex', value: '1' },
        { key: 'totalChunks', value: '3' },
      ],
    });
    const parsed = parseBlobStorageRequest(event);
    expect(parsed).not.toBeNull();
    expect(parsed!.contentType).toBe('image/png');
    expect(parsed!.chunkIndex).toBe(1);
    expect(parsed!.totalChunks).toBe(3);
  });
});
