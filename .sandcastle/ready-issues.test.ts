import { describe, expect, it } from 'vitest';
import { blockersInBody } from './ready-issues.ts';

describe('blockersInBody', () => {
  it('parses the ## Blocked by heading form', () => {
    expect(blockersInBody('## Blocked by\n\n#12\n')).toEqual([12]);
    expect(blockersInBody('## Blocked by\n\n#12, #34\n\n## Other\n\n#56\n')).toEqual([12, 34]);
  });

  it('parses the documented Blocked by: #n fallback line', () => {
    expect(blockersInBody('Blocked by: #12\n\nSome body text.\n')).toEqual([12]);
    expect(blockersInBody('Blocked by: #12, #34\n\nSome body text.\n')).toEqual([12, 34]);
  });

  it('merges both forms and dedupes', () => {
    expect(blockersInBody('Blocked by: #12\n\n## Blocked by\n\n#12, #34\n')).toEqual([12, 34]);
  });

  it('ignores cross-repo references', () => {
    expect(blockersInBody('Blocked by: other/repo#99\n')).toEqual([]);
    expect(blockersInBody('Blocked by: #12 and other/repo#99\n')).toEqual([12]);
  });
});
