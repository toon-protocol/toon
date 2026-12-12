import { describe, it, expect, vi, afterEach } from 'vitest';
import type { Event as NostrEvent } from 'nostr-tools/pure';
import { NIP34Handler } from './NIP34Handler.js';

const pubkey = 'b'.repeat(64);
const aTag = `30617:${pubkey}:my-repo`;

function event(kind: number, tags: string[][]): NostrEvent {
  return {
    id: 'a'.repeat(64),
    pubkey,
    created_at: 1700000000,
    kind,
    tags,
    content: 'body',
    sig: 'c'.repeat(128),
  };
}

function handlerWithCapturedTitles(titles: string[]): NIP34Handler {
  const fetchMock = vi.fn(
    async (_url: string, init?: { body?: string }) => {
      titles.push(JSON.parse(init?.body ?? '{}').title as string);
      return {
        ok: true,
        json: async () => ({
          id: 1,
          number: 7,
          title: titles[titles.length - 1],
          html_url: 'http://forgejo:3000/owner/my-repo/issues/7',
          state: 'open',
        }),
      };
    }
  );
  vi.stubGlobal('fetch', fetchMock);
  return new NIP34Handler({
    forgejoUrl: 'http://forgejo:3000',
    forgejoToken: 'test-token',
    defaultOwner: 'owner',
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('NIP34Handler with a blank subject tag', () => {
  it('treats a whitespace-only issue subject as missing, without calling Forgejo', async () => {
    const titles: string[] = [];
    const handler = handlerWithCapturedTitles(titles);

    const result = await handler.handleEvent(
      event(1621, [
        ['a', aTag],
        ['subject', '   '],
      ])
    );

    expect(result.success).toBe(false);
    expect(result.message).toBe('Missing required tags: a, subject');
    expect(titles).toEqual([]);
  });

  it('falls back to the default PR title when the subject is only whitespace', async () => {
    const titles: string[] = [];
    const handler = handlerWithCapturedTitles(titles);

    const result = await handler.handleEvent(
      event(1618, [
        ['a', aTag],
        ['clone', 'https://example.com/repo.git'],
        ['c', 'd'.repeat(40)],
        ['subject', ' \t '],
      ])
    );

    expect(result.success).toBe(true);
    expect(titles).toEqual([`Pull Request from ${pubkey.substring(0, 8)}`]);
  });

  it('still uses a real subject, trimmed', async () => {
    const titles: string[] = [];
    const handler = handlerWithCapturedTitles(titles);

    const issue = await handler.handleEvent(
      event(1621, [
        ['a', aTag],
        ['subject', '  Fix the thing  '],
      ])
    );
    const pr = await handler.handleEvent(
      event(1618, [
        ['a', aTag],
        ['clone', 'https://example.com/repo.git'],
        ['c', 'd'.repeat(40)],
        ['subject', '  Add the thing  '],
      ])
    );

    expect(issue.success).toBe(true);
    expect(pr.success).toBe(true);
    expect(titles).toEqual(['Fix the thing', 'Add the thing']);
  });
});
