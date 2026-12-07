// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useApiRequest } from './useApiRequest.js';

describe('useApiRequest', () => {
  it('exposes loading and resolved data for a request', async () => {
    let resolveRequest;
    const client = {
      request: vi.fn(() => new Promise((resolve) => {
        resolveRequest = resolve;
      })),
    };
    const { result } = renderHook(() => useApiRequest(client));

    let request;
    act(() => {
      request = result.current.run('/communities');
    });
    expect(result.current.loading).toBe(true);

    await act(async () => {
      resolveRequest([{ id: 'm' }]);
      await request;
    });
    expect(result.current).toMatchObject({
      data: [{ id: 'm' }],
      error: null,
      loading: false,
    });
  });

  it('exposes request errors and leaves rejection handling to the caller', async () => {
    const error = new Error('Backend unavailable');
    const client = { request: vi.fn().mockRejectedValue(error) };
    const { result } = renderHook(() => useApiRequest(client));

    await act(async () => {
      await expect(result.current.run('/communities')).rejects.toBe(error);
    });
    expect(result.current).toMatchObject({ data: null, error, loading: false });
  });
});
