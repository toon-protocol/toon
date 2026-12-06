import { describe, it, expect } from 'vitest';
import { extractCommitMessage } from './types.js';

function patchWithSubject(subject: string): string {
  return [
    'From abc Mon Sep 17 00:00:00 2001',
    'From: A <a@b.c>',
    'Date: Mon, 1 Dec 2026',
    `Subject: ${subject}`,
    '',
    '---',
    ' file | 1 +',
    '',
  ].join('\n');
}

describe('extractCommitMessage', () => {
  it('strips the bare [PATCH] marker', () => {
    expect(extractCommitMessage(patchWithSubject('[PATCH] Add foo'))).toBe(
      'Add foo'
    );
  });

  it('strips a versioned [PATCH v2] marker', () => {
    expect(extractCommitMessage(patchWithSubject('[PATCH v2] Add foo'))).toBe(
      'Add foo'
    );
  });

  it('strips a numbered [PATCH 3/5] marker', () => {
    expect(extractCommitMessage(patchWithSubject('[PATCH 3/5] Add foo'))).toBe(
      'Add foo'
    );
  });

  it('strips a versioned and numbered [PATCH v2 3/5] marker', () => {
    expect(
      extractCommitMessage(patchWithSubject('[PATCH v2 3/5] Add foo'))
    ).toBe('Add foo');
  });

  it('strips a single-part [PATCH 1/1] marker', () => {
    expect(extractCommitMessage(patchWithSubject('[PATCH 1/1] Add foo'))).toBe(
      'Add foo'
    );
  });

  it('leaves a [PATCH] mention inside the title alone', () => {
    expect(
      extractCommitMessage(patchWithSubject('Fix [PATCH] handling'))
    ).toBe('Fix [PATCH] handling');
  });

  it('falls back when there is no Subject header', () => {
    expect(extractCommitMessage('From abc\n\nno subject here\n')).toBe(
      'Applied patch from Nostr'
    );
  });
});
