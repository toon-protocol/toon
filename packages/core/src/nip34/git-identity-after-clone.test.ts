import { describe, it, expect, vi, beforeEach } from 'vitest';

// Record every simple-git call in order. `addConfig` mirrors real git:
// run in a directory that is not a repository yet (before clone) it
// fails with "fatal: not in a git directory".
const calls = vi.hoisted(() => [] as string[]);

vi.mock('simple-git', () => ({
  simpleGit: () => {
    let cloned = false;
    return {
      clone: async () => {
        calls.push('clone');
        cloned = true;
      },
      addConfig: async (key: string, value: string) => {
        calls.push(`addConfig ${key}=${value}`);
        if (!cloned) {
          throw new Error('fatal: not in a git directory');
        }
      },
      checkout: async () => {
        calls.push('checkout');
      },
      checkoutBranch: async () => {
        calls.push('checkoutBranch');
      },
      raw: async () => {
        calls.push('raw');
        return '';
      },
      log: async () => ({ latest: { hash: 'abc123' } }),
      push: async () => {
        calls.push('push');
      },
    };
  },
}));

import { GitOperations } from './GitOperations.js';

describe('GitOperations commit identity', () => {
  beforeEach(() => {
    calls.length = 0;
  });

  it('configures user.name/user.email after cloning, not before', async () => {
    const ops = new GitOperations({
      userName: 'Patch Bot',
      userEmail: 'bot@example.com',
    });
    const { workDir } = await ops.clone('https://example.com/repo.git');
    await ops.cleanup(workDir);

    expect(calls).toEqual([
      'clone',
      'addConfig user.name=Patch Bot',
      'addConfig user.email=bot@example.com',
    ]);
  });

  it('configures the identity before git am applies a patch', async () => {
    const ops = new GitOperations();
    const result = await ops.applyPatch({
      cloneUrl: 'https://example.com/repo.git',
      patchContent: 'Subject: [PATCH] change\n',
      patchBranch: 'patch-1',
    });
    await ops.cleanup(result.workDir);

    expect(calls.indexOf('clone')).toBeLessThan(
      calls.indexOf('addConfig user.name=TOON Node')
    );
    expect(calls.indexOf('addConfig user.email=toon@nostr.local')).toBeLessThan(
      calls.indexOf('raw')
    );
  });
});
