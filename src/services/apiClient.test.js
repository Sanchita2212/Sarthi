import { describe, expect, it, vi } from 'vitest';
import { createApiClient } from './apiClient.js';

describe('central API client', () => {
  it('attaches a bearer access token and reports unauthorized responses', async () => {
    const fetchImpl = vi.fn().mockResolvedValue({
      ok: false,
      status: 401,
      json: async () => ({ detail: 'Missing bearer token' }),
    });
    const client = createApiClient(
      'https://api.example.test',
      fetchImpl,
      async () => 'test-access-token',
    );
    await expect(client.get('/communities')).rejects.toMatchObject({
      status: 401,
      code: 'API_UNAUTHORIZED',
    });
    expect(fetchImpl.mock.calls[0][1].headers.Authorization).toBe('Bearer test-access-token');
  });
  it('uses the configured base URL, version prefix, and JSON envelope', async () => {
    const fetchImpl = vi.fn().mockResolvedValue({
      ok: true,
      status: 201,
      json: async () => ({ data: { id: 'b-1' } }),
    });
    const client = createApiClient('https://api.example.test/', fetchImpl);
    await expect(client.post('/beneficiaries', { name: 'Test' })).resolves.toEqual({ id: 'b-1' });
    expect(fetchImpl).toHaveBeenCalledWith(
      'https://api.example.test/api/v1/beneficiaries',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ name: 'Test' }),
      }),
    );
  });

  it('reports an unconfigured endpoint without interfering with callers using demo state', async () => {
    const client = createApiClient('');
    await expect(client.get('/communities')).rejects.toMatchObject({
      name: 'ApiError',
      code: 'API_NOT_CONFIGURED',
    });
  });

  it('normalizes HTTP and network errors without exposing transport internals', async () => {
    const failedResponse = createApiClient('https://api.example.test', async () => ({
      ok: false,
      status: 409,
      json: async () => ({ detail: 'Conflict' }),
    }));
    await expect(failedResponse.get('/recommendations')).rejects.toMatchObject({
      name: 'ApiError',
      status: 409,
      message: 'Conflict',
    });

    const offline = createApiClient('https://api.example.test', async () => {
      throw new Error('private transport detail');
    });
    await expect(offline.get('/communities')).rejects.toEqual(
      expect.objectContaining({
        name: 'ApiError',
        code: 'API_NETWORK_ERROR',
        message: 'Backend API is unavailable. The local demo remains available.',
      }),
    );
  });
});
