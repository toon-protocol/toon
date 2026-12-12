import { describe, it, expect } from 'vitest';
import type { NostrEvent } from 'nostr-tools/pure';
import { parseBlobStorageRequest } from './arweave-storage.js';

const eventWith = (params: string[][]): NostrEvent => ({
  id: '0'.repeat(64),
  pubkey: 'b'.repeat(64),
  kind: 5094,
  content: '',
  tags: [
    ['i', Buffer.from('hello').toString('base64'), 'blob'],
    ['bid', '1000', 'usdc'],
    ...params,
  ],
  created_at: 1234567890,
  sig: 'c'.repeat(128),
});

// A param stated twice with different values contradicts itself; the
// parser must not silently keep whichever tag came last.
describe('conflicting duplicate params', () => {
  it('omits a chunkIndex stated as both 1 and 2, keeping other params', () => {
    const parsed = parseBlobStorageRequest(
      eventWith([
        ['param', 'chunkIndex', '1'],
        ['param', 'chunkIndex', '2'],
        ['param', 'totalChunks', '3'],
      ])
    );
    expect(parsed).not.toBeNull();
    expect(parsed!.chunkIndex).toBeUndefined();
    expect(parsed!.totalChunks).toBe(3);
  });

  it('omits an uploadId stated with two different UUIDs', () => {
    const parsed = parseBlobStorageRequest(
      eventWith([
        ['param', 'uploadId', '550e8400-e29b-41d4-a716-446655440000'],
        ['param', 'uploadId', '550e8400-e29b-41d4-a716-446655440001'],
      ])
    );
    expect(parsed).not.toBeNull();
    expect(parsed!.uploadId).toBeUndefined();
  });

  it('keeps a param repeated with the same value', () => {
    const parsed = parseBlobStorageRequest(
      eventWith([
        ['param', 'chunkIndex', '1'],
        ['param', 'chunkIndex', '1'],
      ])
    );
    expect(parsed!.chunkIndex).toBe(1);
  });
});
