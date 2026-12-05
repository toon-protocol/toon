import { describe, it, expect } from 'vitest';
import { NIP34Handler } from './NIP34Handler.js';
import type { NIP34Event } from './types.js';

interface WrittenFile {
  filepath: string;
  content: string;
  sha?: string;
}

interface DeletedFile {
  filepath: string;
  sha: string;
}

/**
 * Build a handler whose Forgejo client is replaced by an in-memory stub.
 * `existingFiles` maps repo paths to their current text content.
 */
function makeHandler(existingFiles: Record<string, string>) {
  const written: WrittenFile[] = [];
  const deleted: DeletedFile[] = [];

  const handler = new NIP34Handler({
    forgejoUrl: 'http://forgejo:3000',
    forgejoToken: 'test-token',
    defaultOwner: 'admin',
  });

  const stub = {
    repositoryExists: async () => true,
    createBranch: async () => undefined,
    getFileContent: async (
      _owner: string,
      _repo: string,
      filepath: string
    ) => {
      const content = existingFiles[filepath];
      return content === undefined
        ? null
        : {
            content: Buffer.from(content).toString('base64'),
            sha: `sha-of-${filepath}`,
          };
    },
    createOrUpdateFile: async (opts: {
      filepath: string;
      content: string;
      sha?: string;
    }) => {
      written.push({
        filepath: opts.filepath,
        content: Buffer.from(opts.content, 'base64').toString('utf-8'),
        sha: opts.sha,
      });
      return {
        content: { name: opts.filepath, path: opts.filepath, sha: 'new-sha' },
        commit: { sha: 'commit-sha' },
      };
    },
    deleteFile: async (opts: { filepath: string; sha: string }) => {
      deleted.push({ filepath: opts.filepath, sha: opts.sha });
    },
    createPullRequest: async () => ({
      id: 1,
      number: 1,
      title: 'patch',
      html_url: 'http://forgejo:3000/admin/repo/pulls/1',
      state: 'open' as const,
    }),
  };

  (handler as unknown as { forgejo: unknown }).forgejo = stub;

  return { handler, written, deleted };
}

function patchEvent(content: string): NIP34Event {
  return {
    id: 'a'.repeat(64),
    pubkey: 'b'.repeat(64),
    created_at: 0,
    kind: 1617,
    tags: [['a', `30617:${'b'.repeat(64)}:repo`]],
    content,
    sig: 'c'.repeat(128),
  } as unknown as NIP34Event;
}

const EXISTING = 'line one\nline two\nline three\n';

const MODIFY_PATCH = `From abc1234 Mon Sep 17 00:00:00 2001
From: A U Thor <a@example.com>
Date: Mon, 1 Dec 2026 00:00:00 +0000
Subject: [PATCH] fix thing

---
 file.txt | 2 +-
 1 file changed, 1 insertion(+), 1 deletion(-)

diff --git a/file.txt b/file.txt
index 1111111..2222222 100644
--- a/file.txt
+++ b/file.txt
@@ -1,3 +1,3 @@
 line one
-line two
+line TWO
 line three
--
2.40.0
`;

const DELETE_ONLY_PATCH = `From abc1234 Mon Sep 17 00:00:00 2001
From: A U Thor <a@example.com>
Subject: [PATCH] drop a line

---
 file.txt | 1 -
 1 file changed, 1 deletion(-)

diff --git a/file.txt b/file.txt
index 1111111..2222222 100644
--- a/file.txt
+++ b/file.txt
@@ -1,3 +1,2 @@
 line one
-line two
 line three
--
2.40.0
`;

const NEW_FILE_PATCH = `diff --git a/new.txt b/new.txt
new file mode 100644
index 0000000..2222222
--- /dev/null
+++ b/new.txt
@@ -0,0 +1,2 @@
+hello
+world
`;

const DELETE_FILE_PATCH = `diff --git a/file.txt b/file.txt
deleted file mode 100644
index 1111111..0000000
--- a/file.txt
+++ /dev/null
@@ -1,3 +0,0 @@
-line one
-line two
-line three
`;

describe('NIP34Handler patch application', () => {
  it('applies a modify patch without dropping untouched lines', async () => {
    const { handler, written } = makeHandler({ 'file.txt': EXISTING });

    const result = await handler.handleEvent(patchEvent(MODIFY_PATCH));

    expect(result.success).toBe(true);
    expect(written).toEqual([
      {
        filepath: 'file.txt',
        content: 'line one\nline TWO\nline three\n',
        sha: 'sha-of-file.txt',
      },
    ]);
  });

  it('applies a deletion-only patch instead of failing to parse it', async () => {
    const { handler, written } = makeHandler({ 'file.txt': EXISTING });

    const result = await handler.handleEvent(patchEvent(DELETE_ONLY_PATCH));

    expect(result.success).toBe(true);
    expect(written).toEqual([
      {
        filepath: 'file.txt',
        content: 'line one\nline three\n',
        sha: 'sha-of-file.txt',
      },
    ]);
  });

  it('writes the added lines for a new-file patch', async () => {
    const { handler, written } = makeHandler({});

    const result = await handler.handleEvent(patchEvent(NEW_FILE_PATCH));

    expect(result.success).toBe(true);
    expect(written).toEqual([
      { filepath: 'new.txt', content: 'hello\nworld\n', sha: undefined },
    ]);
  });

  it('deletes the file for a deleted-file patch', async () => {
    const { handler, written, deleted } = makeHandler({
      'file.txt': EXISTING,
    });

    const result = await handler.handleEvent(patchEvent(DELETE_FILE_PATCH));

    expect(result.success).toBe(true);
    expect(written).toEqual([]);
    expect(deleted).toEqual([
      { filepath: 'file.txt', sha: 'sha-of-file.txt' },
    ]);
  });

  it('fails without writing when the patch context does not match', async () => {
    const { handler, written } = makeHandler({
      'file.txt': 'something\nelse\nentirely\n',
    });

    const result = await handler.handleEvent(patchEvent(MODIFY_PATCH));

    expect(result.success).toBe(false);
    expect(result.message).toContain('Patch does not apply');
    expect(written).toEqual([]);
  });
});
