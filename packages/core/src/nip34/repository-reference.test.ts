import { describe, it, expect } from 'vitest';
import { parseRepositoryReference } from './types.js';

const pubkey = 'b'.repeat(64);

describe('parseRepositoryReference', () => {
  it('parses a plain repository reference', () => {
    expect(parseRepositoryReference(`30617:${pubkey}:my-repo`)).toEqual({
      kind: 30617,
      pubkey,
      repoId: 'my-repo',
    });
  });

  it('keeps colons in the repo id, which is a d tag value', () => {
    expect(
      parseRepositoryReference(`30617:${pubkey}:org:my-repo`).repoId
    ).toBe('org:my-repo');
    expect(parseRepositoryReference(`30617:${pubkey}:a:b:c`).repoId).toBe(
      'a:b:c'
    );
  });

  it.each([
    '',
    `30617:${pubkey}`,
    `30617:${pubkey}:`,
    '30617::my-repo',
    `1617:${pubkey}:my-repo`,
  ])('refuses %j', (aTag) => {
    expect(() => parseRepositoryReference(aTag)).toThrow(
      'Invalid repository reference format'
    );
  });
});
