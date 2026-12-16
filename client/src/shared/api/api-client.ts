import { ApiError, toApiError } from './errors';
import type { ErrorCode } from '../types/api';

type ApiAuthHandlers = {
  getToken: () => string | null;
  onUnauthorized: () => void;
};

let authHandlers: ApiAuthHandlers | null = null;

export function configureApiAuth(handlers: ApiAuthHandlers | null): void {
  authHandlers = handlers;
}

export interface RequestOptions extends Omit<RequestInit, 'body' | 'headers'> {
  body?: unknown;
  headers?: HeadersInit;
  authenticated?: boolean;
}

const baseUrl = import.meta.env.VITE_API_URL ?? '/api';
const useMock = import.meta.env.VITE_USE_MOCK === 'true';

// Lazy-load mock backend
let mockBackendPromise: Promise<typeof import('../../mock')> | null = null;
function getMockBackend() {
  if (!mockBackendPromise) {
    mockBackendPromise = import('../../mock').then((mod) => {
      mod.initMockBackend();
      return mod;
    });
  }
  return mockBackendPromise;
}

/** Artificial latency for mock mode (ms) */
function getMockLatency(path: string): number {
  // AI endpoints take longer
  if (path.includes('/ai/')) {
    return 800 + Math.random() * 700; // 800-1500ms
  }
  // Regular endpoints
  return 150 + Math.random() * 250; // 150-400ms
}

/** Sleep for specified milliseconds */
function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Make a mock request */
async function makeMockRequest<T>(
  method: string,
  path: string,
  body: unknown,
  token: string | null
): Promise<T> {
  const mock = await getMockBackend();
  
  // Add artificial latency
  const latency = getMockLatency(path);
  await sleep(latency);

  const response = await mock.mockRequest(method, path, body, token);

  // Handle errors
  if (response.status >= 400) {
    const error = toApiError(response.status, response.body);
    if (response.status === 401 && token && authHandlers?.getToken() === token) {
      authHandlers?.onUnauthorized();
    }
    throw error;
  }

  // Handle 204 No Content
  if (response.status === 204) {
    return undefined as T;
  }

  return response.body as T;
}

export async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { body, headers, authenticated = true, method = 'GET', ...init } = options;
  const requestToken = authenticated ? authHandlers?.getToken() ?? null : null;

  // Mock mode
  if (useMock) {
    return makeMockRequest<T>(method, path, body, requestToken);
  }

  // Real API mode
  const requestHeaders = new Headers(headers);
  if (body !== undefined) requestHeaders.set('Content-Type', 'application/json');
  if (requestToken) requestHeaders.set('Authorization', `Bearer ${requestToken}`);

  let response: Response;
  try {
    response = await fetch(`${baseUrl}${path}`, {
      ...init,
      method,
      headers: requestHeaders,
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  } catch {
    throw new ApiError(0, 'NETWORK_ERROR', "Can't reach the server. Check your connection and try again.");
  }

  if (response.status === 204) return undefined as T;

  const contentType = response.headers.get('content-type') ?? '';
  let responseBody: unknown;
  try {
    responseBody = contentType.includes('application/json') ? await response.json() : await response.text();
  } catch {
    responseBody = null;
  }

  if (!response.ok) {
    const error = toApiError(response.status, responseBody);
    if (response.status === 401 && requestToken && authHandlers?.getToken() === requestToken) {
      authHandlers.onUnauthorized();
    }
    throw error;
  }

  return responseBody as T;
}

export function isApiErrorCode(error: unknown, code: ErrorCode): error is ApiError {
  return error instanceof ApiError && error.code === code;
}
