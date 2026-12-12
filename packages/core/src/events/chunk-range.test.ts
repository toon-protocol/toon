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

// Chunk indices are zero-based within totalChunks, so an index at or
// past the total cannot name a chunk of this upload.
describe('chunk index range', () => {
  it('keeps an in-range chunk index and total', () => {
    const parsed = parseBlobStorageRequest(
      eventWith([
        ['param', 'chunkIndex', '2'],
        ['param', 'totalChunks', '3'],
      ])
    );
    expect(parsed!.chunkIndex).toBe(2);
    expect(parsed!.totalChunks).toBe(3);
  });

  it.each(['3', '5'])(
    'vouches for neither number when chunkIndex %s meets totalChunks 3',
    (chunkIndex) => {
      const parsed = parseBlobStorageRequest(
        eventWith([
          ['param', 'chunkIndex', chunkIndex],
          ['param', 'totalChunks', '3'],
        ])
      );
      expect(parsed).not.toBeNull();
      expect(parsed!.chunkIndex).toBeUndefined();
      expect(parsed!.totalChunks).toBeUndefined();
    }
  );

  it('keeps a lone chunkIndex or totalChunks, which nothing contradicts', () => {
    expect(
      parseBlobStorageRequest(eventWith([['param', 'chunkIndex', '5']]))!
        .chunkIndex
    ).toBe(5);
    expect(
      parseBlobStorageRequest(eventWith([['param', 'totalChunks', '3']]))!
        .totalChunks
    ).toBe(3);
  });
});
