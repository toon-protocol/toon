import { describe, it, expect, vi, afterEach } from 'vitest';
import { ForgejoClient, ForgejoApiError } from './ForgejoClient.js';

function clientWithFetch(fetchImpl: unknown): ForgejoClient {
  vi.stubGlobal('fetch', fetchImpl);
  return new ForgejoClient({
    baseUrl: 'http://forgejo:3000',
    token: 'test-token',
    defaultOwner: 'admin',
  });
}

function response(status: number, body: unknown = {}): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
    text: async () => JSON.stringify(body),
  } as unknown as Response;
}

describe('ForgejoClient.repositoryExists', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('returns true when the repository is found', async () => {
    const client = clientWithFetch(async () => response(200, { id: 1 }));
    await expect(client.repositoryExists('admin', 'repo')).resolves.toBe(true);
  });

  it('returns false only on a 404', async () => {
    const client = clientWithFetch(async () => response(404));
    await expect(client.repositoryExists('admin', 'repo')).resolves.toBe(false);
  });

  it.each([401, 403, 500])(
    'rethrows a %i instead of reporting the repository absent',
    async (status) => {
      const client = clientWithFetch(async () => response(status));
      await expect(client.repositoryExists('admin', 'repo')).rejects.toMatchObject({
        name: 'ForgejoApiError',
        status,
      });
      await expect(
        client.repositoryExists('admin', 'repo')
      ).rejects.toBeInstanceOf(ForgejoApiError);
    }
  );

  it('rethrows a network failure instead of reporting the repository absent', async () => {
    const client = clientWithFetch(async () => {
      throw new TypeError('fetch failed');
    });
    await expect(client.repositoryExists('admin', 'repo')).rejects.toThrow(
      'fetch failed'
    );
  });
});
