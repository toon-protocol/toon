/**
 * blobData is typed Buffer, but a JS caller can pass anything with a
 * length. The builder used to accept it and call toString('base64'),
 * which ignores its argument on non-Buffers: a string was signed raw
 * into the i tag (and parses back to different bytes), a Uint8Array
 * was signed as "1,2,3", which is not base64 at all.
 */

import { describe, it, expect } from 'vitest';

import {
  buildBlobStorageRequest,
  parseBlobStorageRequest,
} from './arweave-storage.js';

const SECRET_KEY = new Uint8Array(32).fill(3);

function build(blobData: unknown) {
  return buildBlobStorageRequest(
    { blobData, bid: '10000' } as never,
    SECRET_KEY
  );
}

describe('buildBlobStorageRequest requires a real Buffer blobData', () => {
  it('refuses a string instead of signing it raw as the base64 blob', () => {
    expect(() => build('hello')).toThrow(/blobData/);
  });

  it('refuses a Uint8Array instead of signing "1,2,3" as the blob', () => {
    expect(() => build(new Uint8Array([1, 2, 3]))).toThrow(/blobData/);
  });

  it('refuses arrays, plain objects and numbers', () => {
    expect(() => build([1, 2])).toThrow(/blobData/);
    expect(() => build({ length: 3 })).toThrow(/blobData/);
    expect(() => build(255)).toThrow(/blobData/);
  });

  it('still refuses an empty Buffer and round-trips a real one', () => {
    expect(() => build(Buffer.alloc(0))).toThrow(/blobData/);
    const blob = Buffer.from('hello blob');
    const parsed = parseBlobStorageRequest(build(blob));
    expect(parsed).not.toBeNull();
    expect(parsed!.blobData).toEqual(blob);
  });
});
