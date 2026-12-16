/**
 * Mock projects handlers
 */

import { getDb, saveDb } from '../db';
import { ApiError } from '../../shared/api/errors';
import { requireAuth, registerRoute, type MockRequest } from '../router';
import type {
  Project,
  ProjectInternal,
  ProjectWithStats,
  CreateProjectRequest,
  UpdateProjectRequest,
} from '../../shared/types/api';

/** Generate a project key from name */
function generateKey(name: string): string {
  // Take first letters of words, uppercase, 2-6 chars
  const words = name
    .toUpperCase()
    .replace(/[^A-Z0-9\s]/g, '')
    .split(/\s+/)
    .filter(Boolean);

  if (words.length === 0) return 'PRJ';

  let key = '';
  for (const word of words) {
    if (word.length > 0) {
      key += word[0];
      if (key.length >= 6) break;
    }
  }

  // If too short, pad with more letters from first word
  if (key.length < 2 && words[0].length > 1) {
    key = words[0].slice(0, 2);
  }

  return key.slice(0, 6);
}

/** Check if key is unique for this user */
function isKeyUnique(userId: string, key: string, excludeProjectId?: string): boolean {
  const db = getDb();
  return !db.projects.some(
    (p) =>
      p.userId === userId &&
      p.key.toLowerCase() === key.toLowerCase() &&
      p.id !== excludeProjectId
  );
}

/** Remove userId from internal project */
function toPublicProject(project: ProjectInternal): Project {
  return {
    id: project.id,
    name: project.name,
    key: project.key,
    description: project.description,
    createdAt: project.createdAt,
    updatedAt: project.updatedAt,
  };
}

/** Compute project stats */
function computeProjectStats(projectId: string): ProjectWithStats['stats'] {
  const db = getDb();
  const todos = db.todos.filter((t) => t.projectId === projectId);
  const backlogCount = todos.filter((t) => t.sprintId === null).length;
  
  const activeSprint = db.sprints.find((s) => s.projectId === projectId && s.status === 'active');
  
  return {
    backlogCount,
    totalTodos: todos.length,
    activeSprint: activeSprint ? { id: activeSprint.id, name: activeSprint.name } : null,
  };
}

/** Add stats to project */
function withStats(project: ProjectInternal): ProjectWithStats {
  return {
    ...toPublicProject(project),
    stats: computeProjectStats(project.id),
  };
}

/** GET /projects */
async function handleListProjects(req: MockRequest) {
  const userId = requireAuth(req.token);
  const db = getDb();

  // Only return user's projects
  const userProjects = db.projects
    .filter((p) => p.userId === userId)
    .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
    .map(withStats);

  return {
    status: 200,
    body: { projects: userProjects },
  };
}

/** POST /projects */
async function handleCreateProject(req: MockRequest) {
  const userId = requireAuth(req.token);
  const input = req.body as CreateProjectRequest;

  // Validation
  const errors: Array<{ path: string; message: string }> = [];

  if (!input.name || input.name.trim().length === 0) {
    errors.push({ path: 'name', message: 'Name is required.' });
  } else if (input.name.length > 80) {
    errors.push({ path: 'name', message: 'Name must be at most 80 characters.' });
  }

  const key = input.key?.trim().toUpperCase() || generateKey(input.name);
  
  if (key.length < 2 || key.length > 6) {
    errors.push({ path: 'key', message: 'Key must be 2-6 characters.' });
  } else if (!/^[A-Z0-9]+$/.test(key)) {
    errors.push({ path: 'key', message: 'Key must contain only letters and numbers.' });
  }

  if (input.description && input.description.length > 500) {
    errors.push({ path: 'description', message: 'Description must be at most 500 characters.' });
  }

  if (errors.length > 0) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'Validation failed.', errors);
  }

  if (!isKeyUnique(userId, key)) {
    throw new ApiError(409, 'CONFLICT', 'A project with this key already exists.', [
      { path: 'key', message: 'A project with this key already exists.' },
    ]);
  }

  // Create project
  const now = new Date().toISOString();
  const project: ProjectInternal = {
    id: crypto.randomUUID(),
    userId,
    name: input.name.trim(),
    key,
    description: input.description?.trim() || '',
    createdAt: now,
    updatedAt: now,
  };

  const db = getDb();
  db.projects.push(project);
  
  // Initialize todo counter
  db.todoCounters[project.id] = 1;
  
  saveDb();

  return {
    status: 201,
    body: { project: withStats(project) },
  };
}

/** GET /projects/:projectId */
async function handleGetProject(req: MockRequest) {
  const userId = requireAuth(req.token);
  const { projectId } = req.params as { projectId: string };
  
  const db = getDb();
  const project = db.projects.find((p) => p.id === projectId && p.userId === userId);

  if (!project) {
    throw new ApiError(404, 'NOT_FOUND', 'Project not found.');
  }

  return {
    status: 200,
    body: { project: withStats(project) },
  };
}

/** PATCH /projects/:projectId */
async function handleUpdateProject(req: MockRequest) {
  const userId = requireAuth(req.token);
  const { projectId } = req.params as { projectId: string };
  const input = req.body as UpdateProjectRequest;

  const db = getDb();
  const project = db.projects.find((p) => p.id === projectId && p.userId === userId);

  if (!project) {
    throw new ApiError(404, 'NOT_FOUND', 'Project not found.');
  }

  // Validation
  const errors: Array<{ path: string; message: string }> = [];

  if (input.name !== undefined) {
    if (!input.name || input.name.trim().length === 0) {
      errors.push({ path: 'name', message: 'Name is required.' });
    } else if (input.name.length > 80) {
      errors.push({ path: 'name', message: 'Name must be at most 80 characters.' });
    }
  }

  if (input.key !== undefined) {
    const key = input.key.trim().toUpperCase();
    if (key.length < 2 || key.length > 6) {
      errors.push({ path: 'key', message: 'Key must be 2-6 characters.' });
    } else if (!/^[A-Z0-9]+$/.test(key)) {
      errors.push({ path: 'key', message: 'Key must contain only letters and numbers.' });
    }
  }

  if (input.description !== undefined && input.description.length > 500) {
    errors.push({ path: 'description', message: 'Description must be at most 500 characters.' });
  }

  if (errors.length > 0) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'Validation failed.', errors);
  }

  if (input.key !== undefined && !isKeyUnique(userId, input.key.trim().toUpperCase(), projectId)) {
    throw new ApiError(409, 'CONFLICT', 'A project with this key already exists.', [
      { path: 'key', message: 'A project with this key already exists.' },
    ]);
  }

  // Update project
  if (input.name !== undefined) {
    project.name = input.name.trim();
  }
  if (input.key !== undefined) {
    project.key = input.key.trim().toUpperCase();
  }
  if (input.description !== undefined) {
    project.description = input.description.trim();
  }
  project.updatedAt = new Date().toISOString();

  saveDb();

  return {
    status: 200,
    body: { project: withStats(project) },
  };
}

/** DELETE /projects/:projectId */
async function handleDeleteProject(req: MockRequest) {
  const userId = requireAuth(req.token);
  const { projectId } = req.params as { projectId: string };

  const db = getDb();
  const projectIndex = db.projects.findIndex((p) => p.id === projectId && p.userId === userId);

  if (projectIndex === -1) {
    throw new ApiError(404, 'NOT_FOUND', 'Project not found.');
  }

  // Delete project and all its data
  db.projects.splice(projectIndex, 1);
  db.todos = db.todos.filter((t) => t.projectId !== projectId);
  db.sprints = db.sprints.filter((s) => s.projectId !== projectId);
  delete db.todoCounters[projectId];

  saveDb();

  return {
    status: 204,
  };
}

/** Initialize project routes */
export function initProjectRoutes(): void {
  registerRoute('GET', /^\/projects$/, handleListProjects);
  registerRoute('POST', /^\/projects$/, handleCreateProject);
  registerRoute('GET', /^\/projects\/([^/]+)$/, handleGetProject, ['projectId']);
  registerRoute('PATCH', /^\/projects\/([^/]+)$/, handleUpdateProject, ['projectId']);
  registerRoute('DELETE', /^\/projects\/([^/]+)$/, handleDeleteProject, ['projectId']);
}
