import { describe, expect, it } from 'vitest';
import { blockersInBody, stripCode } from './ready-issues.ts';

// Mirrors the spec check in reasonToSkip, which runs on the stripped body.
const SPEC_RE = /^##\s+User Stories\s*$/im;

describe('ready-issues code stripping (toon-plugins #81)', () => {
  it('a Blocked by heading quoted in a fence is not a blocker', () => {
    expect(
      blockersInBody('Quoting the template:\n```md\n## Blocked by\n- #123\n```\n'),
    ).toEqual([]);
  });

  it('a User Stories heading quoted in a fence is not a spec', () => {
    expect(
      SPEC_RE.test(stripCode('Example spec shape:\n```\n## User Stories\n- As a user...\n```\n')),
    ).toBe(false);
  });

  it('an inline-code issue number under Blocked by is not a blocker', () => {
    expect(
      blockersInBody('## Blocked by\n\nMentioned `#123` in passing, not a blocker.\n'),
    ).toEqual([]);
  });

  it('a real Blocked by heading outside a fence still blocks', () => {
    expect(blockersInBody('## Blocked by\n\n- #123\n')).toEqual([123]);
  });

  it('a real User Stories heading outside a fence is still a spec', () => {
    expect(SPEC_RE.test(stripCode('## User Stories\n\n- As a user...\n'))).toBe(true);
  });

  it('tilde fences are blanked too', () => {
    expect(blockersInBody('~~~\n## Blocked by\n- #123\n~~~\n')).toEqual([]);
  });

  it('a real heading after a closed fence still counts', () => {
    expect(
      blockersInBody('```\n## Blocked by\n- #999\n```\n\n## Blocked by\n\n- #123\n'),
    ).toEqual([123]);
  });
});
