/**
 * Mock todos handlers
 */

import { getDb, saveDb, getNextTodoNumber } from '../db';
import { ApiError } from '../../shared/api/errors';
import { requireAuth, registerRoute, type MockRequest } from '../router';
import type {
  Todo,
  CreateTodoRequest,
  UpdateTodoRequest,
  MoveTodoRequest,
  BulkCreateTodosRequest,
  STORY_POINTS,
} from '../../shared/types/api';

/** Renumber order for a list of todos (0-indexed) */
function renumberOrders(todos: Todo[]): void {
  todos.forEach((todo, index) => {
    todo.order = index;
  });
}

/** Get all todos in a list (backlog or sprint+status column) */
function getTodosInList(
  projectId: string,
  sprintId: string | null | undefined,
  status: string | undefined
): Todo[] {
  const db = getDb();
  
  if (sprintId === null || sprintId === 'backlog') {
    // Backlog
    return db.todos
      .filter((t) => t.projectId === projectId && t.sprintId === null)
      .sort((a, b) => a.order - b.order);
  } else if (sprintId) {
    // Sprint column
    return db.todos
      .filter(
        (t) =>
          t.projectId === projectId &&
          t.sprintId === sprintId &&
          (!status || t.status === status)
      )
      .sort((a, b) => a.order - b.order);
  } else {
    // All project todos
    return db.todos
      .filter((t) => t.projectId === projectId && (!status || t.status === status))
      .sort((a, b) => a.order - b.order);
  }
}

/** Validate story points */
function isValidStoryPoints(points: unknown): points is (typeof STORY_POINTS)[number] | null {
  if (points === null) return true;
  return [1, 2, 3, 5, 8, 13].includes(points as number);
}

/** GET /projects/:projectId/todos */
async function handleListTodos(req: MockRequest) {
  const userId = requireAuth(req.token);
  const { projectId } = req.params as { projectId: string };

  const db = getDb();
  const project = db.projects.find((p) => p.id === projectId && p.userId === userId);
  if (!project) {
    throw new ApiError(404, 'NOT_FOUND', 'Project not found.');
  }

  // Parse query filters
  const sprintId = req.query.get('sprintId') || undefined;
  const status = req.query.get('status') || undefined;
  const priority = req.query.get('priority') || undefined;
  const type = req.query.get('type') || undefined;
  const search = req.query.get('search') || undefined;

  let todos = db.todos.filter((t) => t.projectId === projectId);

  // Apply filters
  if (sprintId === 'backlog') {
    todos = todos.filter((t) => t.sprintId === null);
  } else if (sprintId) {
    todos = todos.filter((t) => t.sprintId === sprintId);
  }

  if (status) {
    todos = todos.filter((t) => t.status === status);
  }

  if (priority) {
    todos = todos.filter((t) => t.priority === priority);
  }

  if (type) {
    todos = todos.filter((t) => t.type === type);
  }

  if (search) {
    const searchLower = search.toLowerCase();
    todos = todos.filter(
      (t) =>
        t.key.toLowerCase().includes(searchLower) ||
        t.title.toLowerCase().includes(searchLower) ||
        t.description.toLowerCase().includes(searchLower) ||
        t.labels.some((label) => label.toLowerCase().includes(searchLower))
    );
  }

  // Sort by order
  todos.sort((a, b) => a.order - b.order);

  return {
    status: 200,
    body: { todos },
  };
}

/** POST /projects/:projectId/todos */
async function handleCreateTodo(req: MockRequest) {
  const userId = requireAuth(req.token);
  const { projectId } = req.params as { projectId: string };
  const input = req.body as CreateTodoRequest;

  const db = getDb();
  const project = db.projects.find((p) => p.id === projectId && p.userId === userId);
  if (!project) {
    throw new ApiError(404, 'NOT_FOUND', 'Project not found.');
  }

  // Validation
  const errors: Array<{ path: string; message: string }> = [];

  if (!input.title || input.title.trim().length === 0) {
    errors.push({ path: 'title', message: 'Title is required.' });
  } else if (input.title.length > 200) {
    errors.push({ path: 'title', message: 'Title must be at most 200 characters.' });
  }

  if (input.description && input.description.length > 5000) {
    errors.push({ path: 'description', message: 'Description must be at most 5000 characters.' });
  }

  if (input.storyPoints !== undefined && input.storyPoints !== null && !isValidStoryPoints(input.storyPoints)) {
    errors.push({ path: 'storyPoints', message: 'Story points must be one of: 1, 2, 3, 5, 8, 13, or null.' });
  }

  if (input.labels && input.labels.length > 10) {
    errors.push({ path: 'labels', message: 'Maximum 10 labels allowed.' });
  }

  if (input.labels) {
    for (const label of input.labels) {
      if (label.length > 30) {
        errors.push({ path: 'labels', message: 'Each label must be at most 30 characters.' });
        break;
      }
    }
  }

  if (errors.length > 0) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'Validation failed.', errors);
  }

  // Generate key
  const todoNumber = getNextTodoNumber(projectId);
  const key = `${project.key}-${todoNumber}`;

  // Find the target list and append at the end
  const targetSprintId = input.sprintId !== undefined ? input.sprintId : null;
  const targetStatus = input.status || 'todo';
  const listTodos = getTodosInList(projectId, targetSprintId, targetSprintId ? targetStatus : undefined);
  const order = listTodos.length;

  // Create todo
  const now = new Date().toISOString();
  const todo: Todo = {
    id: crypto.randomUUID(),
    projectId,
    sprintId: targetSprintId,
    key,
    title: input.title.trim(),
    description: input.description?.trim() || '',
    type: input.type || 'task',
    status: targetStatus,
    priority: input.priority || 'medium',
    storyPoints: input.storyPoints !== undefined ? input.storyPoints : null,
    labels: input.labels || [],
    dueDate: input.dueDate || null,
    order,
    createdAt: now,
    updatedAt: now,
    completedAt: targetStatus === 'done' ? now : null,
  };

  db.todos.push(todo);
  saveDb();

  return {
    status: 201,
    body: { todo },
  };
}

/** POST /projects/:projectId/todos/bulk */
async function handleBulkCreateTodos(req: MockRequest) {
  const userId = requireAuth(req.token);
  const { projectId } = req.params as { projectId: string };
  const input = req.body as BulkCreateTodosRequest;

  const db = getDb();
  const project = db.projects.find((p) => p.id === projectId && p.userId === userId);
  if (!project) {
    throw new ApiError(404, 'NOT_FOUND', 'Project not found.');
  }

  // Validation
  if (!input.todos || input.todos.length === 0) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'At least one todo is required.', [
      { path: 'todos', message: 'At least one todo is required.' },
    ]);
  }

  if (input.todos.length > 50) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'Maximum 50 todos per request.', [
      { path: 'todos', message: 'Maximum 50 todos per request.' },
    ]);
  }

  const createdTodos: Todo[] = [];
  const now = new Date().toISOString();

  for (const todoInput of input.todos) {
    // Basic validation (skip detailed validation for bulk)
    if (!todoInput.title || todoInput.title.trim().length === 0) {
      continue; // Skip invalid
    }

    const todoNumber = getNextTodoNumber(projectId);
    const key = `${project.key}-${todoNumber}`;

    // All bulk-created todos go to backlog
    const listTodos = getTodosInList(projectId, null, undefined);
    const order = listTodos.length + createdTodos.length;

    const todo: Todo = {
      id: crypto.randomUUID(),
      projectId,
      sprintId: null,
      key,
      title: todoInput.title.trim(),
      description: todoInput.description?.trim() || '',
      type: todoInput.type || 'task',
      status: 'todo',
      priority: todoInput.priority || 'medium',
      storyPoints: todoInput.storyPoints !== undefined ? todoInput.storyPoints : null,
      labels: todoInput.labels || [],
      dueDate: todoInput.dueDate || null,
      order,
      createdAt: now,
      updatedAt: now,
      completedAt: null,
    };

    db.todos.push(todo);
    createdTodos.push(todo);
  }

  saveDb();

  return {
    status: 201,
    body: { todos: createdTodos },
  };
}

/** GET /todos/:todoId */
async function handleGetTodo(req: MockRequest) {
  const userId = requireAuth(req.token);
  const { todoId } = req.params as { todoId: string };

  const db = getDb();
  const todo = db.todos.find((t) => t.id === todoId);

  if (!todo) {
    throw new ApiError(404, 'NOT_FOUND', 'Todo not found.');
  }
  const project = db.projects.find((p) => p.id === todo.projectId && p.userId === userId);
  if (!project) throw new ApiError(404, 'NOT_FOUND', 'Todo not found.');

  return {
    status: 200,
    body: { todo },
  };
}

/** PATCH /todos/:todoId */
async function handleUpdateTodo(req: MockRequest) {
  const userId = requireAuth(req.token);
  const { todoId } = req.params as { todoId: string };
  const input = req.body as UpdateTodoRequest;

  const db = getDb();
  const todo = db.todos.find((t) => t.id === todoId);

  if (!todo) {
    throw new ApiError(404, 'NOT_FOUND', 'Todo not found.');
  }
  const project = db.projects.find((p) => p.id === todo.projectId && p.userId === userId);
  if (!project) throw new ApiError(404, 'NOT_FOUND', 'Todo not found.');

  // Validation
  const errors: Array<{ path: string; message: string }> = [];

  if (input.title !== undefined) {
    if (!input.title || input.title.trim().length === 0) {
      errors.push({ path: 'title', message: 'Title is required.' });
    } else if (input.title.length > 200) {
      errors.push({ path: 'title', message: 'Title must be at most 200 characters.' });
    }
  }

  if (input.description !== undefined && input.description.length > 5000) {
    errors.push({ path: 'description', message: 'Description must be at most 5000 characters.' });
  }

  if (input.storyPoints !== undefined && input.storyPoints !== null && !isValidStoryPoints(input.storyPoints)) {
    errors.push({ path: 'storyPoints', message: 'Story points must be one of: 1, 2, 3, 5, 8, 13, or null.' });
  }

  if (input.labels !== undefined && input.labels.length > 10) {
    errors.push({ path: 'labels', message: 'Maximum 10 labels allowed.' });
  }

  if (errors.length > 0) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'Validation failed.', errors);
  }

  // Check if moving to a completed sprint
  if (input.sprintId !== undefined && input.sprintId !== null) {
    const sprint = db.sprints.find((s) => s.id === input.sprintId);
    if (sprint && sprint.status === 'completed') {
      throw new ApiError(409, 'CONFLICT', 'Cannot move todo to a completed sprint.');
    }
  }

  const oldSprintId = todo.sprintId;
  const oldStatus = todo.status;
  const willMoveList =
    (input.status !== undefined && input.status !== oldStatus) ||
    (input.sprintId !== undefined && input.sprintId !== oldSprintId);

  // Update fields
  if (input.title !== undefined) todo.title = input.title.trim();
  if (input.description !== undefined) todo.description = input.description.trim();
  if (input.type !== undefined) todo.type = input.type;
  if (input.status !== undefined) todo.status = input.status;
  if (input.priority !== undefined) todo.priority = input.priority;
  if (input.storyPoints !== undefined) todo.storyPoints = input.storyPoints;
  if (input.labels !== undefined) todo.labels = input.labels;
  if (input.dueDate !== undefined) todo.dueDate = input.dueDate;

  // Handle sprintId change
  if (input.sprintId !== undefined && input.sprintId !== oldSprintId) {
    todo.sprintId = input.sprintId;
  }

  // Handle status/sprint changes -> move to end of new list
  if (
    willMoveList
  ) {
    const oldList = getTodosInList(todo.projectId, oldSprintId, oldSprintId ? oldStatus : undefined)
      .filter((item) => item.id !== todoId);
    renumberOrders(oldList);

    const newList = getTodosInList(todo.projectId, todo.sprintId, todo.sprintId ? todo.status : undefined)
      .filter((item) => item.id !== todoId);
    todo.order = newList.length;
  }

  // Handle completedAt
  if (input.status !== undefined) {
    if (input.status === 'done' && oldStatus !== 'done') {
      todo.completedAt = new Date().toISOString();
    } else if (input.status !== 'done' && oldStatus === 'done') {
      todo.completedAt = null;
    }
  }

  todo.updatedAt = new Date().toISOString();
  saveDb();

  return {
    status: 200,
    body: { todo },
  };
}

/** POST /todos/:todoId/move */
async function handleMoveTodo(req: MockRequest) {
  const userId = requireAuth(req.token);
  const { todoId } = req.params as { todoId: string };
  const input = req.body as MoveTodoRequest;

  const db = getDb();
  const todo = db.todos.find((t) => t.id === todoId);

  if (!todo) {
    throw new ApiError(404, 'NOT_FOUND', 'Todo not found.');
  }
  const project = db.projects.find((p) => p.id === todo.projectId && p.userId === userId);
  if (!project) throw new ApiError(404, 'NOT_FOUND', 'Todo not found.');

  // Check if the todo's sprint is completed
  if (todo.sprintId) {
    const sprint = db.sprints.find((s) => s.id === todo.sprintId);
    if (sprint && sprint.status === 'completed') {
      throw new ApiError(409, 'CONFLICT', 'Cannot move todos in a completed sprint.');
    }
  }

  // Check if moving to a completed sprint
  if (input.sprintId !== undefined && input.sprintId !== null) {
    const sprint = db.sprints.find((s) => s.id === input.sprintId);
    if (sprint && sprint.status === 'completed') {
      throw new ApiError(409, 'CONFLICT', 'Cannot move todo to a completed sprint.');
    }
  }

  const oldSprintId = todo.sprintId;
  const oldStatus = todo.status;
  const newSprintId = input.sprintId !== undefined ? input.sprintId : oldSprintId;
  const newStatus = input.status !== undefined ? input.status : oldStatus;

  // Remove from old list
  const oldList = getTodosInList(todo.projectId, oldSprintId, oldSprintId ? oldStatus : undefined);
  const oldListFiltered = oldList.filter((t) => t.id !== todoId);
  renumberOrders(oldListFiltered);

  // Update todo
  todo.sprintId = newSprintId;
  todo.status = newStatus;

  // Handle completedAt
  if (newStatus === 'done' && oldStatus !== 'done') {
    todo.completedAt = new Date().toISOString();
  } else if (newStatus !== 'done' && oldStatus === 'done') {
    todo.completedAt = null;
  }

  // Insert into new list at position
  const newList = getTodosInList(todo.projectId, newSprintId, newSprintId ? newStatus : undefined)
    .filter((item) => item.id !== todoId);
  const position = Math.max(0, Math.min(input.position, newList.length));
  newList.splice(position, 0, todo);
  renumberOrders(newList);

  todo.updatedAt = new Date().toISOString();
  saveDb();

  return {
    status: 200,
    body: { todo },
  };
}

/** DELETE /todos/:todoId */
async function handleDeleteTodo(req: MockRequest) {
  const userId = requireAuth(req.token);
  const { todoId } = req.params as { todoId: string };

  const db = getDb();
  const todoIndex = db.todos.findIndex((t) => t.id === todoId);

  if (todoIndex === -1) {
    throw new ApiError(404, 'NOT_FOUND', 'Todo not found.');
  }

  const todo = db.todos[todoIndex];
  const project = db.projects.find((p) => p.id === todo.projectId && p.userId === userId);
  if (!project) throw new ApiError(404, 'NOT_FOUND', 'Todo not found.');

  // Remove and renumber list
  const list = getTodosInList(todo.projectId, todo.sprintId, todo.sprintId ? todo.status : undefined);
  const listFiltered = list.filter((t) => t.id !== todoId);
  renumberOrders(listFiltered);

  db.todos.splice(todoIndex, 1);
  saveDb();

  return {
    status: 204,
  };
}

/** Initialize todo routes */
export function initTodoRoutes(): void {
  registerRoute('GET', /^\/projects\/([^/]+)\/todos$/, handleListTodos, ['projectId']);
  registerRoute('POST', /^\/projects\/([^/]+)\/todos$/, handleCreateTodo, ['projectId']);
  registerRoute('POST', /^\/projects\/([^/]+)\/todos\/bulk$/, handleBulkCreateTodos, ['projectId']);
  registerRoute('GET', /^\/todos\/([^/]+)$/, handleGetTodo, ['todoId']);
  registerRoute('PATCH', /^\/todos\/([^/]+)$/, handleUpdateTodo, ['todoId']);
  registerRoute('POST', /^\/todos\/([^/]+)\/move$/, handleMoveTodo, ['todoId']);
  registerRoute('DELETE', /^\/todos\/([^/]+)$/, handleDeleteTodo, ['todoId']);
}
