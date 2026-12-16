/**
 * Mock backend entry point.
 * Call initMockBackend() once to set up all routes and seed data.
 */

import { getDb, setDb, loadDb, clearDb } from './db';
import { createSeed, resetDb, getDemoUserEmail, getDemoUserPassword } from './seed';
import { handleRequest, registerRoute, type MockRequest, type MockResponse } from './router';
import { initAuthRoutes, setUserPassword } from './handlers/auth';
import { initProjectRoutes } from './handlers/projects';
import { initTodoRoutes } from './handlers/todos';
import { initSprintRoutes } from './handlers/sprints';
import { initAiRoutes } from './handlers/ai';

let initialized = false;

/** Initialize mock backend with all routes */
export function initMockBackend(): void {
  if (initialized) return;

  // Load existing data or seed
  loadDb();
  const db = getDb();

  // If database is empty, seed it
  if (db.users.length === 0) {
    console.log('[Mock] Seeding database with demo data...');
    const seed = createSeed();
    setDb(seed);
    
    // Set demo user password
    const demoUser = seed.users.find((u) => u.email === getDemoUserEmail());
    if (demoUser) {
      setUserPassword(demoUser.id, getDemoUserPassword());
    }
  } else {
    console.log('[Mock] Loaded existing database from localStorage.');
    
    // Ensure demo user password is set
    const demoUser = db.users.find((u) => u.email === getDemoUserEmail());
    if (demoUser) {
      setUserPassword(demoUser.id, getDemoUserPassword());
    }
  }

  // Register all routes
  initAuthRoutes();
  initProjectRoutes();
  initTodoRoutes();
  initSprintRoutes();
  initAiRoutes();

  // Health check
  registerRoute('GET', /^\/health$/, async () => ({
    status: 200,
    body: {
      status: 'ok',
      version: 'mock-1.0.0',
      time: new Date().toISOString(),
    },
  }));

  initialized = true;
  console.log('[Mock] Backend initialized.');
}

/** Make a mock request */
export async function mockRequest(
  method: string,
  path: string,
  body?: unknown,
  token?: string | null
): Promise<MockResponse> {
  if (!initialized) {
    throw new Error('Mock backend not initialized. Call initMockBackend() first.');
  }

  // Parse query string
  const [pathname, search] = path.split('?');
  const query = new URLSearchParams(search || '');

  const request: MockRequest = {
    method: method.toUpperCase(),
    path: pathname,
    query,
    body,
    token: token || null,
    params: {},
  };

  return handleRequest(request);
}

/** Reset mock database to initial seed */
export function resetMockDatabase(): void {
  console.log('[Mock] Resetting database...');
  const seed = resetDb();
  setDb(seed);
  
  // Set demo user password
  const demoUser = seed.users.find((u) => u.email === getDemoUserEmail());
  if (demoUser) {
    setUserPassword(demoUser.id, getDemoUserPassword());
  }
  
  console.log('[Mock] Database reset complete.');
}

/** Clear mock database */
export function clearMockDatabase(): void {
  clearDb();
  console.log('[Mock] Database cleared.');
}

export { getDemoUserEmail, getDemoUserPassword };
