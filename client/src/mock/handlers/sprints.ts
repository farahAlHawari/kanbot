/**
 * Mock sprints handlers
 */

import { getDb, saveDb } from '../db';
import { ApiError } from '../../shared/api/errors';
import { requireAuth, registerRoute, type MockRequest } from '../router';
import type {
  Sprint,
  SprintStats,
  CreateSprintRequest,
  UpdateSprintRequest,
  StartSprintRequest,
  CompleteSprintRequest,
  SprintBoardResponse,
  TodoStatus,
} from '../../shared/types/api';

/** Compute sprint stats from todos */
function computeSprintStats(sprintId: string): SprintStats {
  const db = getDb();
  const todos = db.todos.filter((t) => t.sprintId === sprintId);

  const totalTodos = todos.length;
  const doneTodos = todos.filter((t) => t.status === 'done').length;
  const totalPoints = todos.reduce((sum, t) => sum + (t.storyPoints || 0), 0);
  const donePoints = todos.filter((t) => t.status === 'done').reduce((sum, t) => sum + (t.storyPoints || 0), 0);

  const byStatus: Record<TodoStatus, number> = {
    todo: todos.filter((t) => t.status === 'todo').length,
    in_progress: todos.filter((t) => t.status === 'in_progress').length,
    in_review: todos.filter((t) => t.status === 'in_review').length,
    done: doneTodos,
  };

  return {
    totalTodos,
    doneTodos,
    totalPoints,
    donePoints,
    byStatus,
  };
}

/** Add computed stats to sprint */
function withStats(sprint: Sprint): Sprint {
  return {
    ...sprint,
    stats: computeSprintStats(sprint.id),
  };
}

/** GET /projects/:projectId/sprints */
async function handleListSprints(req: MockRequest) {
  const userId = requireAuth(req.token);
  const { projectId } = req.params as { projectId: string };

  const db = getDb();
  const project = db.projects.find((p) => p.id === projectId && p.userId === userId);
  if (!project) {
    throw new ApiError(404, 'NOT_FOUND', 'Project not found.');
  }

  const sprints = db.sprints.filter((s) => s.projectId === projectId);

  // Sort: active first, then planned (oldest), then completed (newest)
  const active = sprints.filter((s) => s.status === 'active');
  const planned = sprints
    .filter((s) => s.status === 'planned')
    .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
  const completed = sprints
    .filter((s) => s.status === 'completed')
    .sort((a, b) => new Date(b.completedAt!).getTime() - new Date(a.completedAt!).getTime());

  const sorted = [...active, ...planned, ...completed].map(withStats);

  return {
    status: 200,
    body: { sprints: sorted },
  };
}

/** POST /projects/:projectId/sprints */
async function handleCreateSprint(req: MockRequest) {
  const userId = requireAuth(req.token);
  const { projectId } = req.params as { projectId: string };
  const input = req.body as CreateSprintRequest;

  const db = getDb();
  const project = db.projects.find((p) => p.id === projectId && p.userId === userId);
  if (!project) {
    throw new ApiError(404, 'NOT_FOUND', 'Project not found.');
  }

  // Validation
  const errors: Array<{ path: string; message: string }> = [];

  if (input.goal && input.goal.length > 300) {
    errors.push({ path: 'goal', message: 'Goal must be at most 300 characters.' });
  }

  if (input.startDate && input.endDate && input.startDate > input.endDate) {
    errors.push({ path: 'endDate', message: 'End date must be after start date.' });
  }

  // Validate todoIds are backlog todos
  if (input.todoIds && input.todoIds.length > 0) {
    for (const todoId of input.todoIds) {
      const todo = db.todos.find((t) => t.id === todoId);
      if (!todo) {
        errors.push({ path: 'todoIds', message: `Todo ${todoId} not found.` });
        break;
      }
      if (todo.projectId !== projectId) {
        errors.push({ path: 'todoIds', message: 'All todos must belong to this project.' });
        break;
      }
      if (todo.sprintId !== null) {
        errors.push({ path: 'todoIds', message: 'Only backlog todos can be added to a new sprint.' });
        break;
      }
    }
  }

  if (errors.length > 0) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'Validation failed.', errors);
  }

  // Generate name if not provided
  const sprintCount = db.sprints.filter((s) => s.projectId === projectId).length + 1;
  const name = input.name?.trim() || `Sprint ${sprintCount}`;

  // Create sprint
  const now = new Date().toISOString();
  const sprint: Sprint = {
    id: crypto.randomUUID(),
    projectId,
    name,
    goal: input.goal?.trim() || '',
    startDate: input.startDate || null,
    endDate: input.endDate || null,
    status: 'planned',
    startedAt: null,
    completedAt: null,
    completedStats: null,
    summary: null,
    stats: { totalTodos: 0, doneTodos: 0, totalPoints: 0, donePoints: 0, byStatus: { todo: 0, in_progress: 0, in_review: 0, done: 0 } },
    createdAt: now,
    updatedAt: now,
  };

  db.sprints.push(sprint);

  // Move todos to sprint
  if (input.todoIds && input.todoIds.length > 0) {
    input.todoIds.forEach((todoId, index) => {
      const todo = db.todos.find((t) => t.id === todoId);
      if (todo) {
        todo.sprintId = sprint.id;
        todo.status = 'todo';
        todo.order = index;
        todo.updatedAt = now;
      }
    });
  }

  saveDb();

  return {
    status: 201,
    body: { sprint: withStats(sprint) },
  };
}

/** GET /sprints/:sprintId */
async function handleGetSprint(req: MockRequest) {
  const userId = requireAuth(req.token);
  const { sprintId } = req.params as { sprintId: string };

  const db = getDb();
  const sprint = db.sprints.find((s) => s.id === sprintId);

  if (!sprint) {
    throw new ApiError(404, 'NOT_FOUND', 'Sprint not found.');
  }
  const project = db.projects.find((p) => p.id === sprint.projectId && p.userId === userId);
  if (!project) throw new ApiError(404, 'NOT_FOUND', 'Sprint not found.');

  return {
    status: 200,
    body: { sprint: withStats(sprint) },
  };
}

/** GET /sprints/:sprintId/todos */
async function handleGetSprintBoard(req: MockRequest) {
  requireAuth(req.token);
  const { sprintId } = req.params as { sprintId: string };

  const db = getDb();
  const sprint = db.sprints.find((s) => s.id === sprintId);

  if (!sprint) {
    throw new ApiError(404, 'NOT_FOUND', 'Sprint not found.');
  }

  const todos = db.todos.filter((t) => t.sprintId === sprintId).sort((a, b) => a.order - b.order);

  const columns: SprintBoardResponse['columns'] = {
    todo: todos.filter((t) => t.status === 'todo'),
    in_progress: todos.filter((t) => t.status === 'in_progress'),
    in_review: todos.filter((t) => t.status === 'in_review'),
    done: todos.filter((t) => t.status === 'done'),
  };

  return {
    status: 200,
    body: { sprint: withStats(sprint), columns },
  };
}

/** PATCH /sprints/:sprintId */
async function handleUpdateSprint(req: MockRequest) {
  requireAuth(req.token);
  const { sprintId } = req.params as { sprintId: string };
  const input = req.body as UpdateSprintRequest;

  const db = getDb();
  const sprint = db.sprints.find((s) => s.id === sprintId);

  if (!sprint) {
    throw new ApiError(404, 'NOT_FOUND', 'Sprint not found.');
  }

  // Validation
  const errors: Array<{ path: string; message: string }> = [];

  if (input.goal !== undefined && input.goal.length > 300) {
    errors.push({ path: 'goal', message: 'Goal must be at most 300 characters.' });
  }

  const startDate = input.startDate !== undefined ? input.startDate : sprint.startDate;
  const endDate = input.endDate !== undefined ? input.endDate : sprint.endDate;

  if (startDate && endDate && startDate > endDate) {
    errors.push({ path: 'endDate', message: 'End date must be after start date.' });
  }

  if (errors.length > 0) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'Validation failed.', errors);
  }

  // Update fields
  if (input.name !== undefined) sprint.name = input.name.trim();
  if (input.goal !== undefined) sprint.goal = input.goal.trim();
  if (input.startDate !== undefined) sprint.startDate = input.startDate;
  if (input.endDate !== undefined) sprint.endDate = input.endDate;

  sprint.updatedAt = new Date().toISOString();
  saveDb();

  return {
    status: 200,
    body: { sprint: withStats(sprint) },
  };
}

/** DELETE /sprints/:sprintId */
async function handleDeleteSprint(req: MockRequest) {
  requireAuth(req.token);
  const { sprintId } = req.params as { sprintId: string };

  const db = getDb();
  const sprintIndex = db.sprints.findIndex((s) => s.id === sprintId);

  if (sprintIndex === -1) {
    throw new ApiError(404, 'NOT_FOUND', 'Sprint not found.');
  }

  const sprint = db.sprints[sprintIndex];

  // Can only delete planned sprints
  if (sprint.status !== 'planned') {
    throw new ApiError(409, 'CONFLICT', 'Only planned sprints can be deleted.');
  }

  // Move todos back to backlog
  const todos = db.todos.filter((t) => t.sprintId === sprintId);
  const backlogTodos = db.todos.filter((t) => t.projectId === sprint.projectId && t.sprintId === null);
  const nextOrder = backlogTodos.length;

  todos.forEach((todo, index) => {
    todo.sprintId = null;
    todo.order = nextOrder + index;
    todo.updatedAt = new Date().toISOString();
  });

  db.sprints.splice(sprintIndex, 1);
  saveDb();

  return {
    status: 204,
  };
}

/** POST /sprints/:sprintId/start */
async function handleStartSprint(req: MockRequest) {
  requireAuth(req.token);
  const { sprintId } = req.params as { sprintId: string };
  const input = req.body as StartSprintRequest;

  const db = getDb();
  const sprint = db.sprints.find((s) => s.id === sprintId);

  if (!sprint) {
    throw new ApiError(404, 'NOT_FOUND', 'Sprint not found.');
  }

  if (sprint.status !== 'planned') {
    throw new ApiError(409, 'CONFLICT', 'Only planned sprints can be started.');
  }

  // Check if another sprint is active
  const activeSprint = db.sprints.find((s) => s.projectId === sprint.projectId && s.status === 'active');
  if (activeSprint) {
    throw new ApiError(409, 'CONFLICT', 'Another sprint is already active. Complete it before starting a new one.');
  }

  // Set dates
  const today = new Date().toISOString().split('T')[0];
  const startDate = input.startDate || today;
  
  let endDate = input.endDate;
  if (!endDate) {
    const start = new Date(startDate);
    start.setDate(start.getDate() + 14);
    endDate = start.toISOString().split('T')[0];
  }

  sprint.startDate = startDate;
  sprint.endDate = endDate;
  sprint.status = 'active';
  sprint.startedAt = new Date().toISOString();
  sprint.updatedAt = sprint.startedAt;

  saveDb();

  return {
    status: 200,
    body: { sprint: withStats(sprint) },
  };
}

/** POST /sprints/:sprintId/complete */
async function handleCompleteSprint(req: MockRequest) {
  requireAuth(req.token);
  const { sprintId } = req.params as { sprintId: string };
  const input = req.body as CompleteSprintRequest;

  const db = getDb();
  const sprint = db.sprints.find((s) => s.id === sprintId);

  if (!sprint) {
    throw new ApiError(404, 'NOT_FOUND', 'Sprint not found.');
  }

  if (sprint.status !== 'active') {
    throw new ApiError(409, 'CONFLICT', 'Only active sprints can be completed.');
  }

  // Validation
  if (input.moveUnfinishedTo !== 'backlog') {
    // Check if target sprint exists and is planned
    const targetSprint = db.sprints.find((s) => s.id === input.moveUnfinishedTo);
    if (!targetSprint) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'Target sprint not found.', [
        { path: 'moveUnfinishedTo', message: 'Target sprint not found.' },
      ]);
    }
    if (targetSprint.status !== 'planned') {
      throw new ApiError(400, 'VALIDATION_ERROR', 'Target sprint must be planned.', [
        { path: 'moveUnfinishedTo', message: 'Target sprint must be planned.' },
      ]);
    }
    if (targetSprint.projectId !== sprint.projectId) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'Target sprint must belong to this project.', [
        { path: 'moveUnfinishedTo', message: 'Target sprint must belong to this project.' },
      ]);
    }
  }

  // Calculate final stats
  const stats = computeSprintStats(sprintId);
  const todos = db.todos.filter((t) => t.sprintId === sprintId);
  const unfinishedTodos = todos.filter((t) => t.status !== 'done');

  const completedStats = {
    ...stats,
    carriedOver: unfinishedTodos.length,
  };

  // Move unfinished todos
  if (input.moveUnfinishedTo === 'backlog') {
    const backlogTodos = db.todos.filter((t) => t.projectId === sprint.projectId && t.sprintId === null);
    const nextOrder = backlogTodos.length;

    unfinishedTodos.forEach((todo, index) => {
      todo.sprintId = null;
      todo.order = nextOrder + index;
      todo.updatedAt = new Date().toISOString();
    });
  } else {
    // Move to target sprint
    const targetTodos = db.todos.filter((t) => t.sprintId === input.moveUnfinishedTo);
    const nextOrder = targetTodos.length;

    unfinishedTodos.forEach((todo, index) => {
      todo.sprintId = input.moveUnfinishedTo as string;
      todo.order = nextOrder + index;
      todo.updatedAt = new Date().toISOString();
    });
  }

  // Complete sprint
  const now = new Date().toISOString();
  sprint.status = 'completed';
  sprint.completedAt = now;
  sprint.completedStats = completedStats;
  sprint.updatedAt = now;

  saveDb();

  return {
    status: 200,
    body: { sprint: withStats(sprint) },
  };
}

/** Initialize sprint routes */
export function initSprintRoutes(): void {
  registerRoute('GET', /^\/projects\/([^/]+)\/sprints$/, handleListSprints, ['projectId']);
  registerRoute('POST', /^\/projects\/([^/]+)\/sprints$/, handleCreateSprint, ['projectId']);
  registerRoute('GET', /^\/sprints\/([^/]+)$/, handleGetSprint, ['sprintId']);
  registerRoute('GET', /^\/sprints\/([^/]+)\/todos$/, handleGetSprintBoard, ['sprintId']);
  registerRoute('PATCH', /^\/sprints\/([^/]+)$/, handleUpdateSprint, ['sprintId']);
  registerRoute('DELETE', /^\/sprints\/([^/]+)$/, handleDeleteSprint, ['sprintId']);
  registerRoute('POST', /^\/sprints\/([^/]+)\/start$/, handleStartSprint, ['sprintId']);
  registerRoute('POST', /^\/sprints\/([^/]+)\/complete$/, handleCompleteSprint, ['sprintId']);
}
