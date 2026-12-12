import assert from 'node:assert/strict';
import { it } from 'vitest';

// Set before importing so the module does not shell out to `gh repo view`.
process.env.GITHUB_REPOSITORY = 'toon-protocol/toon';
const { blockersInBody } = await import('./ready-issues.ts');

const body = (lines: string) => `## Blocked by\n${lines}\n`;

it('a bare #N blocker is parsed', () => {
  assert.deepEqual(blockersInBody(body('- #12')), [12]);
});

it('a plain issue URL blocker is parsed', () => {
  assert.deepEqual(
    blockersInBody(body('- https://github.com/toon-protocol/toon/issues/12')),
    [12],
  );
});

it('an owner/repo#N blocker is parsed', () => {
  assert.deepEqual(blockersInBody(body('- toon-protocol/toon#12')), [12]);
});

it('a markdown link to the issue URL is parsed', () => {
  assert.deepEqual(
    blockersInBody(body('- [blocker](https://github.com/toon-protocol/toon/issues/12)')),
    [12],
  );
});

it('owner/repo matching is case-insensitive', () => {
  assert.deepEqual(
    blockersInBody(
      body('- TOON-Protocol/Toon#7\n- https://github.com/TOON-PROTOCOL/TOON/issues/8'),
    ),
    [7, 8],
  );
});

test("another repository's URL or qualified reference does not block", () => {
  assert.deepEqual(blockersInBody(body('- https://github.com/other/repo/issues/12')), []);
  assert.deepEqual(blockersInBody(body('- other/repo#12')), []);
  assert.deepEqual(blockersInBody(body('- xtoon-protocol/toon#12')), []);
});

it('references outside the Blocked by section are ignored', () => {
  assert.deepEqual(
    blockersInBody('## Blocked by\nNone\n\n## Notes\n#12 https://github.com/toon-protocol/toon/issues/13\n'),
    [],
  );
});

it('mixed forms keep text order and duplicates collapse', () => {
  assert.deepEqual(
    blockersInBody(
      body('- https://github.com/toon-protocol/toon/issues/9\n- #3\n- toon-protocol/toon#9'),
    ),
    [9, 3],
  );
});

it('no Blocked by heading means no listed blockers', () => {
  assert.deepEqual(blockersInBody('Just #12 in prose.\n'), []);
});

