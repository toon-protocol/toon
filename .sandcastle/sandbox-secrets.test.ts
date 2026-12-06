import { describe, expect, it } from 'vitest';
import { sandboxSecrets } from './sandbox-secrets.ts';

describe('sandboxSecrets — the sandbox gets the issues-only token, never the host token', () => {
  it('the sandbox gets the issues-only token as GH_TOKEN, never the host’s own', () => {
    const env = sandboxSecrets({
      GITHUB_ACTIONS: 'true',
      CLAUDE_CODE_OAUTH_TOKEN: 'claude-credential',
      GH_TOKEN: 'ghs_hostTokenCanPush',
      SANDBOX_GH_TOKEN: 'ghs_issuesOnlyToken',
      APP_ID: '1',
      APP_PRIVATE_KEY: 'key',
    });

    expect(env).toEqual({
      CLAUDE_CODE_OAUTH_TOKEN: 'claude-credential',
      GH_TOKEN: 'ghs_issuesOnlyToken',
    });
  });

  it('on Actions, a run with no issues-only token does not start', () => {
    expect(() =>
      sandboxSecrets({
        GITHUB_ACTIONS: 'true',
        CLAUDE_CODE_OAUTH_TOKEN: 'claude-credential',
        GH_TOKEN: 'ghs_hostTokenCanPush',
      }),
    ).toThrow(/SANDBOX_GH_TOKEN is not set/);
  });

  it('off Actions, a blank GH_TOKEN line cannot let the shell’s GH_TOKEN reach the container', () => {
    // What sandcastle resolves from `.sandcastle/.env` (GH_TOKEN=<redacted>
    const host = { CLAUDE_CODE_OAUTH_TOKEN: 'claude-credential', GH_TOKEN: 'ghs_shellTokenCanPush' };
    const envFile = { CLAUDE_CODE_OAUTH_TOKEN: 'claude-credential', GH_TOKEN: '' };
    const resolved: Record<string, string> = {};
    for (const key of Object.keys(envFile)) {
      const value = envFile[key as keyof typeof envFile] || host[key as keyof typeof host];
      if (value) resolved[key] = value;
    }
    expect(resolved.GH_TOKEN).toBe('ghs_shellTokenCanPush');

    // ... merged the way sandcastle's mergeProviderEnv merges it: provider env wins.
    const container = { ...resolved, ...sandboxSecrets(host, envFile) };

    expect(container.GH_TOKEN).toBe('');
    expect(container.CLAUDE_CODE_OAUTH_TOKEN).toBe('claude-credential');
  });

  it('off Actions, an issues-only token written in .sandcastle/.env is used', () => {
    const host = { GH_TOKEN: 'ghs_shellTokenCanPush' };
    expect(sandboxSecrets(host, { SANDBOX_GH_TOKEN: 'ghs_envFileIssuesOnly' }).GH_TOKEN).toBe(
      'ghs_envFileIssuesOnly',
    );
    expect(sandboxSecrets(host, { GH_TOKEN: 'ghs_envFileIssuesOnly' }).GH_TOKEN).toBe(
      'ghs_envFileIssuesOnly',
    );
  });
});
