import { describe, it, expect } from 'vitest';
import type { NostrEvent } from 'nostr-tools/pure';

import { parseBlobStorageRequest } from './arweave-storage.js';
import { BLOB_STORAGE_REQUEST_KIND } from '../constants.js';

function eventWith(tags: string[][]): NostrEvent {
  return {
    id: 'a'.repeat(64),
    pubkey: 'b'.repeat(64),
    created_at: 1700000000,
    kind: BLOB_STORAGE_REQUEST_KIND,
    tags,
    content: '',
    sig: 'c'.repeat(128),
  } as NostrEvent;
}

const blob = Buffer.from('hello').toString('base64');
const required = [
  ['i', blob, 'blob'],
  ['bid', '10000', 'usdc'],
];

describe('parseBlobStorageRequest contentType param', () => {
  it('honours the documented param when no output tag is stated', () => {
    const parsed = parseBlobStorageRequest(
      eventWith([...required, ['param', 'contentType', 'image/png']])
    );
    expect(parsed?.contentType).toBe('image/png');
  });

  it('honours the param when the output tag states no type', () => {
    const parsed = parseBlobStorageRequest(
      eventWith([...required, ['output', ''], ['param', 'contentType', 'text/plain']])
    );
    expect(parsed?.contentType).toBe('text/plain');
  });

  it('keeps the output tag winning over the param, and the default otherwise', () => {
    expect(
      parseBlobStorageRequest(
        eventWith([
          ...required,
          ['output', 'image/webp'],
          ['param', 'contentType', 'image/png'],
        ])
      )?.contentType
    ).toBe('image/webp');
    expect(parseBlobStorageRequest(eventWith(required))?.contentType).toBe(
      'application/octet-stream'
    );
    expect(
      parseBlobStorageRequest(
        eventWith([...required, ['param', 'contentType', '']])
      )?.contentType
    ).toBe('application/octet-stream');
  });
});
