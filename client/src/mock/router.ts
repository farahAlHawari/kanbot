/**
 * Mock API router - dispatches requests to handlers.
 */

import type { ApiErrorBody } from '../shared/types/api';
import { ApiError } from '../shared/api/errors';
import { getDb } from './db';

export interface MockRequest {
  method: string;
  path: string;
  query: URLSearchParams;
  body: unknown;
  token: string | null;
  params: Record<string, string>;
}

export interface MockResponse<T = unknown> {
  status: number;
  body?: T;
}

type Handler = (req: MockRequest) => Promise<MockResponse>;

const routes: Array<{
  pattern: RegExp;
  method: string;
  handler: Handler;
  paramNames: string[];
}> = [];

/** Register a route handler */
export function registerRoute(
  method: string,
  pattern: RegExp,
  handler: Handler,
  paramNames: string[] = []
): void {
  routes.push({ pattern, method, handler, paramNames });
}

/** Match path against pattern and extract params */
function matchPath(
  pattern: RegExp,
  path: string,
  paramNames: string[]
): Record<string, string> | null {
  const match = path.match(pattern);
  if (!match) return null;

  const params: Record<string, string> = {};
  paramNames.forEach((paramName, index) => {
    const value = match[index + 1];
    if (value !== undefined) {
      params[paramName] = value;
    }
  });

  return params;
}

/** Main router - finds and executes handler */
export async function handleRequest(req: MockRequest): Promise<MockResponse> {
  for (const route of routes) {
    if (route.method !== req.method) continue;

    const params = matchPath(route.pattern, req.path, route.paramNames);
    if (!params) continue;

    // Add params to request
    const requestWithParams = { ...req, params };
    
    try {
      return await route.handler(requestWithParams);
    } catch (error) {
      if (error instanceof ApiError) {
        const errorBody: ApiErrorBody = {
          error: {
            code: error.code === 'NETWORK_ERROR' ? 'INTERNAL_ERROR' : error.code,
            message: error.message,
            details: error.details,
          },
        };
        return {
          status: error.status,
          body: errorBody,
        };
      }
      // Unknown error
      const errorBody: ApiErrorBody = {
        error: {
          code: 'INTERNAL_ERROR',
          message: 'Something went wrong on our side.',
        },
      };
      return {
        status: 500,
        body: errorBody,
      };
    }
  }

  // No route found
  const errorBody: ApiErrorBody = {
    error: {
      code: 'NOT_FOUND',
      message: 'Endpoint not found.',
    },
  };
  return {
    status: 404,
    body: errorBody,
  };
}

/** Verify token and return user ID */
export function requireAuth(token: string | null): string {
  if (!token || !token.startsWith('mock-token-')) {
    throw new ApiError(401, 'UNAUTHORIZED', 'You must be logged in to access this resource.');
  }
  // Extract user ID from token
  const userId = token.replace('mock-token-', '');
  if (!userId) {
    throw new ApiError(401, 'UNAUTHORIZED', 'Invalid or expired token.');
  }
  if (!getDb().users.some((user) => user.id === userId)) {
    throw new ApiError(401, 'UNAUTHORIZED', 'Invalid or expired token.');
  }
  return userId;
}

/** Create mock token */
export function createToken(userId: string): string {
  return `mock-token-${userId}`;
}
