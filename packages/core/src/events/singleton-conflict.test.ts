import { describe, it, expect } from 'vitest';
import type { NostrEvent } from 'nostr-tools/pure';
import { parseBlobStorageRequest } from './arweave-storage.js';

const eventWith = (tags: string[][]): NostrEvent => ({
  id: '0'.repeat(64),
  pubkey: 'b'.repeat(64),
  kind: 5094,
  content: '',
  tags,
  created_at: 1234567890,
  sig: 'c'.repeat(128),
});

const blob = (s: string): string[] => [
  'i',
  Buffer.from(s).toString('base64'),
  'blob',
];

// Required singletons stated two different ways contradict themselves;
// the parser must not silently keep the first and drop the other.
describe('conflicting duplicate singleton tags', () => {
  it('rejects two different blob inputs instead of storing only the first', () => {
    expect(
      parseBlobStorageRequest(
        eventWith([blob('hello'), blob('world'), ['bid', '1000', 'usdc']])
      )
    ).toBeNull();
  });

  it('rejects two different bids and two different output types', () => {
    expect(
      parseBlobStorageRequest(
        eventWith([blob('hello'), ['bid', '1000', 'usdc'], ['bid', '2000', 'usdc']])
      )
    ).toBeNull();
    expect(
      parseBlobStorageRequest(
        eventWith([
          blob('hello'),
          ['bid', '1000', 'usdc'],
          ['output', 'text/plain'],
          ['output', 'image/png'],
        ])
      )
    ).toBeNull();
  });

  it('keeps identical repeats and a non-blob input alongside the blob', () => {
    const parsed = parseBlobStorageRequest(
      eventWith([
        blob('hello'),
        blob('hello'),
        ['i', 'a note', 'text'],
        ['bid', '1000', 'usdc'],
        ['bid', '1000', 'usdc'],
        ['output', 'text/plain'],
        ['output', 'text/plain'],
      ])
    );
    expect(parsed).not.toBeNull();
    expect(parsed!.blobData.toString()).toBe('hello');
    expect(parsed!.contentType).toBe('text/plain');
  });
});
