/**
 * In-memory database for mock mode.
 * Persists to localStorage after every write.
 */

import type { User, ProjectInternal, Todo, Sprint } from '../shared/types/api';

const STORAGE_KEY = 'kanbot-mock-db-v1';

export interface Database {
  users: User[];
  passwords: Record<string, string>;
  projects: ProjectInternal[];
  todos: Todo[];
  sprints: Sprint[];
  /** Counter per project for generating todo keys (PROJECT_KEY-N) */
  todoCounters: Record<string, number>;
}

let db: Database = {
  users: [],
  passwords: {},
  projects: [],
  todos: [],
  sprints: [],
  todoCounters: {},
};

/** Load from localStorage on startup */
export function loadDb(): void {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (stored) {
      const parsed = JSON.parse(stored) as Partial<Database>;
      db = {
        users: Array.isArray(parsed.users) ? parsed.users : [],
        passwords: parsed.passwords && typeof parsed.passwords === 'object' ? parsed.passwords : {},
        projects: Array.isArray(parsed.projects) ? parsed.projects : [],
        todos: Array.isArray(parsed.todos) ? parsed.todos : [],
        sprints: Array.isArray(parsed.sprints) ? parsed.sprints : [],
        todoCounters: parsed.todoCounters && typeof parsed.todoCounters === 'object' ? parsed.todoCounters : {},
      };
    }
  } catch (error) {
    console.warn('[Mock DB] Failed to load from localStorage:', error);
  }
}

/** Save to localStorage after every mutation */
export function saveDb(): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
  } catch (error) {
    console.warn('[Mock DB] Failed to save to localStorage:', error);
  }
}

/** Get the current database (read-only access) */
export function getDb(): Database {
  return db;
}

/** Replace the entire database (used for seeding/reset) */
export function setDb(newDb: Database): void {
  db = newDb;
  saveDb();
}

/** Clear the database */
export function clearDb(): void {
  db = {
    users: [],
    passwords: {},
    projects: [],
    todos: [],
    sprints: [],
    todoCounters: {},
  };
  saveDb();
}

/** Get next todo number for a project */
export function getNextTodoNumber(projectId: string): number {
  if (!db.todoCounters[projectId]) {
    db.todoCounters[projectId] = 1;
  }
  return db.todoCounters[projectId]++;
}

// Initialize on module load
loadDb();
