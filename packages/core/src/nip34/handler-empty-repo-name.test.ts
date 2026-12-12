import { describe, it, expect, vi, afterEach } from 'vitest';
import type { Event as NostrEvent } from 'nostr-tools/pure';
import { NIP34Handler } from './NIP34Handler.js';

const pubkey = 'b'.repeat(64);
// A repository identifier ending in '/' names no repository: the segment
// after the last '/' is empty.
const emptyNameRef = `30617:${pubkey}:owner/`;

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

function handlerWithCapturedCalls(calls: string[]): NIP34Handler {
  const fetchMock = vi.fn(async (url: string) => {
    calls.push(url);
    return {
      ok: true,
      json: async () => ({
        id: 1,
        number: 7,
        name: 'my-repo',
        html_url: 'http://forgejo:3000/owner/my-repo',
        clone_url: 'http://forgejo:3000/owner/my-repo.git',
        state: 'open',
      }),
    };
  });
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

describe('NIP34Handler with a repository identifier naming no repository', () => {
  it('refuses an announcement whose d tag ends in a slash, without calling Forgejo', async () => {
    const calls: string[] = [];
    const handler = handlerWithCapturedCalls(calls);

    const result = await handler.handleEvent(event(30617, [['d', 'owner/']]));

    expect(result.success).toBe(false);
    expect(result.message).toContain('names no repository');
    expect(calls).toEqual([]);
  });

  it('refuses patch, pull request and issue events referencing such a repository', async () => {
    const calls: string[] = [];
    const handler = handlerWithCapturedCalls(calls);

    const patch = await handler.handleEvent(event(1617, [['a', emptyNameRef]]));
    const pr = await handler.handleEvent(
      event(1618, [
        ['a', emptyNameRef],
        ['clone', 'https://example.com/repo.git'],
        ['c', 'd'.repeat(40)],
      ])
    );
    const issue = await handler.handleEvent(
      event(1621, [
        ['a', emptyNameRef],
        ['subject', 'Fix the thing'],
      ])
    );

    expect(patch.success).toBe(false);
    expect(pr.success).toBe(false);
    expect(issue.success).toBe(false);
    expect(calls).toEqual([]);
  });

  it('still creates and addresses a repository named after the slash', async () => {
    const calls: string[] = [];
    const handler = handlerWithCapturedCalls(calls);

    const announcement = await handler.handleEvent(
      event(30617, [['d', 'owner/my-repo']])
    );
    const issue = await handler.handleEvent(
      event(1621, [
        ['a', `30617:${pubkey}:owner/my-repo`],
        ['subject', 'Fix the thing'],
      ])
    );

    expect(announcement.success).toBe(true);
    expect(announcement.message).toBe('Repository "my-repo" created');
    expect(issue.success).toBe(true);
    expect(calls[1]).toContain('/repos/owner/my-repo/issues');
  });
});
