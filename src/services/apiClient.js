import { getAccessToken } from './supabase.js';

export class ApiError extends Error {
  constructor(message, { status = 0, code = 'API_ERROR' } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

export function createApiClient(baseUrl, fetchImpl = globalThis.fetch, getAccessToken = null) {
  const root = typeof baseUrl === 'string' ? baseUrl.trim().replace(/\/+$/, '') : '';

  async function request(path, { method = 'GET', body, headers = {}, signal } = {}) {
    if (!root) {
      throw new ApiError('Backend API is not configured', { code: 'API_NOT_CONFIGURED' });
    }
    if (typeof fetchImpl !== 'function') {
      throw new ApiError('This browser does not support network requests', { code: 'FETCH_UNAVAILABLE' });
    }
    const urlPath = path.startsWith('/') ? path : `/${path}`;
    const requestHeaders = { Accept: 'application/json', ...headers };
    const options = { method, headers: requestHeaders, signal };
    if (body !== undefined) {
      requestHeaders['Content-Type'] = 'application/json';
      options.body = JSON.stringify(body);
    }

    let accessToken = null;
    if (typeof getAccessToken === 'function') {
      try {
        accessToken = await getAccessToken();
      } catch {
        accessToken = null;
      }
    }
    if (accessToken) requestHeaders.Authorization = `Bearer ${accessToken}`;

    let response;
    try {
      response = await fetchImpl(`${root}/api/v1${urlPath}`, options);
    } catch {
      throw new ApiError('Backend API is unavailable. The local demo remains available.', {
        code: 'API_NETWORK_ERROR',
      });
    }

    let payload;
    try {
      payload = await response.json();
    } catch {
      throw new ApiError('Backend API returned an invalid response', {
        status: response.status,
        code: 'API_INVALID_RESPONSE',
      });
    }
    if (!response.ok) {
      const message = typeof payload?.detail === 'string' ? payload.detail : 'Backend API request failed';
      const code = response.status === 401
        ? 'API_UNAUTHORIZED'
        : response.status === 403
          ? 'API_FORBIDDEN'
          : 'API_REQUEST_FAILED';
      throw new ApiError(message, { status: response.status, code });
    }
    return payload && Object.prototype.hasOwnProperty.call(payload, 'data') ? payload.data : payload;
  }

  return Object.freeze({
    request,
    get: (path, options) => request(path, { ...options, method: 'GET' }),
    post: (path, body, options) => request(path, { ...options, method: 'POST', body }),
    patch: (path, body, options) => request(path, { ...options, method: 'PATCH', body }),
    put: (path, body, options) => request(path, { ...options, method: 'PUT', body }),
    delete: (path, options) => request(path, { ...options, method: 'DELETE' }),
  });
}

export const apiClient = createApiClient(import.meta.env.VITE_API_BASE_URL, globalThis.fetch, getAccessToken);
