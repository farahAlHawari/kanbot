/**
 * Mock auth handlers
 */

import { getDb, saveDb } from '../db';
import { ApiError } from '../../shared/api/errors';
import { createToken, requireAuth, registerRoute, type MockRequest } from '../router';
import type { User, AuthResponse, MeResponse, RegisterRequest, LoginRequest } from '../../shared/types/api';

/** Validate email format */
function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

/** POST /auth/register */
async function handleRegister(req: MockRequest) {
  const input = req.body as RegisterRequest;

  // Validation
  const errors: Array<{ path: string; message: string }> = [];

  if (!input.name || input.name.trim().length === 0) {
    errors.push({ path: 'name', message: 'Name is required.' });
  } else if (input.name.length > 80) {
    errors.push({ path: 'name', message: 'Name must be at most 80 characters.' });
  }

  if (!input.email || input.email.trim().length === 0) {
    errors.push({ path: 'email', message: 'Email is required.' });
  } else if (!isValidEmail(input.email)) {
    errors.push({ path: 'email', message: 'Please enter a valid email address.' });
  }

  if (!input.password || input.password.length < 8) {
    errors.push({ path: 'password', message: 'Password must be at least 8 characters.' });
  } else if (input.password.length > 200) {
    errors.push({ path: 'password', message: 'Password must be at most 200 characters.' });
  }

  if (errors.length > 0) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'Validation failed.', errors);
  }

  const db = getDb();

  // Check if email already exists
  const existingUser = db.users.find((u) => u.email.toLowerCase() === input.email.toLowerCase());
  if (existingUser) {
    throw new ApiError(409, 'CONFLICT', 'An account with this email already exists.', [
      { path: 'email', message: 'An account with this email already exists.' },
    ]);
  }

  // Create user
  const user: User = {
    id: crypto.randomUUID(),
    name: input.name.trim(),
    email: input.email.toLowerCase(),
    createdAt: new Date().toISOString(),
  };

  db.users.push(user);
  if (!db.passwords) db.passwords = {};
  db.passwords[user.id] = input.password;
  saveDb();

  const token = createToken(user.id);

  const response: AuthResponse = {
    token,
    user,
  };

  return {
    status: 201,
    body: response,
  };
}

/** POST /auth/login */
async function handleLogin(req: MockRequest) {
  const input = req.body as LoginRequest;

  // Validation
  const errors: Array<{ path: string; message: string }> = [];

  if (!input.email || input.email.trim().length === 0) {
    errors.push({ path: 'email', message: 'Email is required.' });
  }

  if (!input.password || input.password.trim().length === 0) {
    errors.push({ path: 'password', message: 'Password is required.' });
  }

  if (errors.length > 0) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'Validation failed.', errors);
  }

  const db = getDb();

  // Find user
  const user = db.users.find((u) => u.email.toLowerCase() === input.email.toLowerCase());
  if (!user) {
    throw new ApiError(401, 'UNAUTHORIZED', 'Incorrect email or password.');
  }

  // Check password
  const storedPassword = db.passwords?.[user.id];
  if (storedPassword !== input.password) {
    throw new ApiError(401, 'UNAUTHORIZED', 'Incorrect email or password.');
  }

  const token = createToken(user.id);

  const response: AuthResponse = {
    token,
    user,
  };

  return {
    status: 200,
    body: response,
  };
}

/** GET /auth/me */
async function handleMe(req: MockRequest) {
  const userId = requireAuth(req.token);
  const db = getDb();

  const user = db.users.find((u) => u.id === userId);
  if (!user) {
    throw new ApiError(401, 'UNAUTHORIZED', 'Invalid or expired token.');
  }

  const response: MeResponse = {
    user,
  };

  return {
    status: 200,
    body: response,
  };
}

/** Initialize auth routes */
export function initAuthRoutes(): void {
  registerRoute('POST', /^\/auth\/register$/, handleRegister);
  registerRoute('POST', /^\/auth\/login$/, handleLogin);
  registerRoute('GET', /^\/auth\/me$/, handleMe);
}

/** Set password for a user (used by seed) */
export function setUserPassword(userId: string, password: string): void {
  const db = getDb();
  if (!db.passwords) db.passwords = {};
  db.passwords[userId] = password;
  saveDb();
}
