import { describe, it, expect } from 'vitest';
import { extractCommitMessage } from './types.js';

describe('extractCommitMessage with an empty subject', () => {
  it('falls back when the Subject is only the [PATCH] marker', () => {
    expect(extractCommitMessage('Subject: [PATCH]\n\ndiff --git a/f b/f\n')).toBe(
      'Applied patch from Nostr'
    );
  });

  it('falls back when the Subject is only the marker and whitespace', () => {
    expect(extractCommitMessage('Subject: [PATCH]   \n\nbody\n')).toBe(
      'Applied patch from Nostr'
    );
  });

  it('falls back when the Subject header is empty', () => {
    expect(extractCommitMessage('Subject:\n\nbody\n')).toBe(
      'Applied patch from Nostr'
    );
  });

  it('falls back when the Subject is only whitespace', () => {
    expect(extractCommitMessage('Subject:    \n\nbody\n')).toBe(
      'Applied patch from Nostr'
    );
  });

  it('still returns a real subject, without a trailing CR', () => {
    expect(extractCommitMessage('Subject: [PATCH] Add foo\r\n\r\nbody\r\n')).toBe(
      'Add foo'
    );
  });

  it('still leaves a [PATCH] mention inside the title alone', () => {
    expect(extractCommitMessage('Subject: Fix [PATCH] handling\n')).toBe(
      'Fix [PATCH] handling'
    );
  });
});
