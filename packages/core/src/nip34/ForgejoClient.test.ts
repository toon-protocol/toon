import {
  describe,
  it,
  expect,
  vi,
  beforeEach,
  afterEach,
  type Mock,
} from 'vitest';
import { ForgejoClient } from './ForgejoClient.js';

const BASE = 'http://forgejo:3000';

function makeClient(): ForgejoClient {
  return new ForgejoClient({
    baseUrl: BASE,
    token: 'test-token',
    defaultOwner: 'admin',
  });
}

describe('ForgejoClient file-path encoding', () => {
  let fetchMock: Mock<[url: string], Promise<Response>>;
  let seenUrls: string[];

  beforeEach(() => {
    seenUrls = [];
    fetchMock = vi.fn(async (url: string) => {
      seenUrls.push(url);
      return {
        ok: true,
        json: async () => ({
          content: { name: 'file', path: 'file', sha: 'abc123' },
          commit: { sha: 'def456' },
        }),
      } as unknown as Response;
    });
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('encodes # in a filename instead of truncating the path at the fragment', async () => {
    const client = makeClient();
    await client.createOrUpdateFile({
      owner: 'admin',
      repo: 'repo',
      filepath: 'notes/#draft.md',
      content: 'aGVsbG8=',
      message: 'test',
    });
    expect(seenUrls).toHaveLength(1);
    expect(seenUrls[0]).toBe(
      `${BASE}/api/v1/repos/admin/repo/contents/notes/%23draft.md`
    );
    // The raw # must not appear: a fragment is never sent to the server,
    // so the unencoded request would have hit .../contents/notes/ instead.
    expect(new URL(seenUrls[0]!).pathname).toBe(
      '/api/v1/repos/admin/repo/contents/notes/%23draft.md'
    );
  });

  it('encodes ? in a filename instead of turning the tail into a query string', async () => {
    const client = makeClient();
    await client.createOrUpdateFile({
      owner: 'admin',
      repo: 'repo',
      filepath: 'docs/what?.md',
      content: 'aGVsbG8=',
      message: 'test',
    });
    expect(seenUrls[0]).toBe(
      `${BASE}/api/v1/repos/admin/repo/contents/docs/what%3F.md`
    );
    expect(new URL(seenUrls[0]!).search).toBe('');
  });

  it('encodes spaces in a filename', async () => {
    const client = makeClient();
    await client.createOrUpdateFile({
      owner: 'admin',
      repo: 'repo',
      filepath: 'docs/my file.ts',
      content: 'aGVsbG8=',
      message: 'test',
    });
    expect(seenUrls[0]).toBe(
      `${BASE}/api/v1/repos/admin/repo/contents/docs/my%20file.ts`
    );
  });

  it('leaves a plain filepath unchanged', async () => {
    const client = makeClient();
    await client.createOrUpdateFile({
      owner: 'admin',
      repo: 'repo',
      filepath: 'src/normal.ts',
      content: 'aGVsbG8=',
      message: 'test',
      branch: 'patch-abc12345',
    });
    expect(seenUrls[0]).toBe(
      `${BASE}/api/v1/repos/admin/repo/contents/src/normal.ts`
    );
  });

  it('getFileContent encodes the filepath and the branch ref', async () => {
    const client = makeClient();
    await client.getFileContent('admin', 'repo', 'notes/#draft.md', 'fix/a b');
    expect(seenUrls[0]).toBe(
      `${BASE}/api/v1/repos/admin/repo/contents/notes/%23draft.md?ref=fix%2Fa%20b`
    );
  });

  it('getFileContent leaves a plain path and branch unchanged', async () => {
    const client = makeClient();
    await client.getFileContent(
      'admin',
      'repo',
      'src/normal.ts',
      'patch-abc12345'
    );
    expect(seenUrls[0]).toBe(
      `${BASE}/api/v1/repos/admin/repo/contents/src/normal.ts?ref=patch-abc12345`
    );
  });

  it('rejects dot segments instead of letting URL normalization escape contents/', async () => {
    const client = makeClient();
    await expect(
      client.createOrUpdateFile({
        owner: 'admin',
        repo: 'repo',
        filepath: 'a/../../issues',
        content: 'aGVsbG8=',
        message: 'test',
      })
    ).rejects.toThrow(/Refusing filepath/);
    await expect(
      client.getFileContent('admin', 'repo', './secret')
    ).rejects.toThrow(/Refusing filepath/);
    expect(seenUrls).toHaveLength(0);
  });
});
