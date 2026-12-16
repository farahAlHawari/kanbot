/**
 * Mock AI handlers - rule-based, deterministic responses
 */

import { getDb, saveDb } from '../db';
import { ApiError } from '../../shared/api/errors';
import { requireAuth, registerRoute, type MockRequest } from '../router';
import type {
  AiStatusResponse,
  GenerateTodosRequest,
  GenerateTodosResponse,
  PlanSprintRequest,
  PlanSprintResponse,
  SprintSummaryResponse,
  ChatRequest,
  ChatResponse,
  DraftTodo,
  TodoPriority,
  TodoType,
  StoryPoints,
} from '../../shared/types/api';

/** GET /ai/status */
async function handleGetAiStatus() {
  const response: AiStatusResponse = {
    mode: 'mock',
  };

  return {
    status: 200,
    body: response,
  };
}

/** POST /projects/:projectId/ai/generate-todos */
async function handleGenerateTodos(req: MockRequest) {
  const userId = requireAuth(req.token);
  const { projectId } = req.params as { projectId: string };
  const input = req.body as GenerateTodosRequest;

  const db = getDb();
  const project = db.projects.find((p) => p.id === projectId && p.userId === userId);
  if (!project) {
    throw new ApiError(404, 'NOT_FOUND', 'Project not found.');
  }

  // Validation
  const errors: Array<{ path: string; message: string }> = [];

  if (!input.prompt || input.prompt.trim().length < 3) {
    errors.push({ path: 'prompt', message: 'Prompt must be at least 3 characters.' });
  } else if (input.prompt.length > 2000) {
    errors.push({ path: 'prompt', message: 'Prompt must be at most 2000 characters.' });
  }

  if (input.count !== undefined && (input.count < 1 || input.count > 10)) {
    errors.push({ path: 'count', message: 'Count must be between 1 and 10.' });
  }

  if (errors.length > 0) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'Validation failed.', errors);
  }

  const count = input.count || 5;
  const prompt = input.prompt.trim();

  // Check if prompt has line-based items (bullets or one per line)
  const lines = prompt.split('\n').map((l) => l.trim()).filter(Boolean);
  const hasBullets = lines.some((l) => /^[-*•]\s+/.test(l));
  
  let todos: DraftTodo[];

  if (hasBullets || (lines.length > 1 && lines.length <= 10)) {
    // Parse line items
    todos = lines
      .map((line) => line.replace(/^[-*•]\s+/, ''))
      .filter((title) => title.length > 0)
      .slice(0, count)
      .map((title) => ({
        title,
        description: `Auto-generated task based on your request.`,
        type: 'task' as TodoType,
        priority: 'medium' as TodoPriority,
        storyPoints: 3 as StoryPoints,
      }));
  } else {
    // Generate from keywords
    const keywords = prompt.toLowerCase();
    todos = generateFromKeywords(keywords, count);
  }

  const response: GenerateTodosResponse = {
    todos,
    source: 'mock',
  };

  return {
    status: 200,
    body: response,
  };
}

/** Generate todos from keywords */
function generateFromKeywords(keywords: string, count: number): DraftTodo[] {
  const todos: DraftTodo[] = [];
  
  // Detect common patterns
  const isDesign = /design|ui|ux|mockup|wireframe|prototype/.test(keywords);
  const isBackend = /api|backend|server|database|endpoint/.test(keywords);
  const isFrontend = /frontend|component|page|screen|view/.test(keywords);
  const isTesting = /test|qa|bug|fix/.test(keywords);
  const isDocs = /document|doc|readme|guide/.test(keywords);

  // Extract main subject
  const subject = keywords.split(' ').slice(0, 3).join(' ');

  if (isDesign) {
    todos.push(
      {
        title: `Design ${subject} mockups`,
        description: 'Create visual designs and user flows for the feature.',
        type: 'story',
        priority: 'high',
        storyPoints: 5,
      },
      {
        title: `Create design system components`,
        description: 'Build reusable UI components following the design system.',
        type: 'task',
        priority: 'medium',
        storyPoints: 3,
      },
      {
        title: `Design review and feedback`,
        description: 'Present designs to stakeholders and incorporate feedback.',
        type: 'task',
        priority: 'medium',
        storyPoints: 2,
      }
    );
  }

  if (isBackend) {
    todos.push(
      {
        title: `Design ${subject} API endpoints`,
        description: 'Define REST API endpoints with request/response schemas.',
        type: 'task',
        priority: 'high',
        storyPoints: 3,
      },
      {
        title: `Implement backend logic`,
        description: 'Build server-side business logic and data processing.',
        type: 'task',
        priority: 'high',
        storyPoints: 8,
      },
      {
        title: `Add database migrations`,
        description: 'Create and test database schema changes.',
        type: 'task',
        priority: 'medium',
        storyPoints: 2,
      }
    );
  }

  if (isFrontend) {
    todos.push(
      {
        title: `Build ${subject} UI`,
        description: 'Implement user interface with responsive design.',
        type: 'task',
        priority: 'high',
        storyPoints: 5,
      },
      {
        title: `Add form validation`,
        description: 'Implement client-side validation with error messages.',
        type: 'task',
        priority: 'medium',
        storyPoints: 3,
      },
      {
        title: `Connect to API`,
        description: 'Integrate frontend with backend endpoints.',
        type: 'task',
        priority: 'high',
        storyPoints: 3,
      }
    );
  }

  if (isTesting) {
    todos.push(
      {
        title: `Write unit tests`,
        description: 'Add comprehensive unit test coverage.',
        type: 'task',
        priority: 'medium',
        storyPoints: 3,
      },
      {
        title: `Add integration tests`,
        description: 'Test feature end-to-end with real data flows.',
        type: 'task',
        priority: 'medium',
        storyPoints: 5,
      }
    );
  }

  if (isDocs) {
    todos.push(
      {
        title: `Write documentation`,
        description: 'Create comprehensive user and developer documentation.',
        type: 'task',
        priority: 'low',
        storyPoints: 2,
      }
    );
  }

  // Add generic tasks if we don't have enough
  if (todos.length < count) {
    const generic = [
      {
        title: `Research ${subject} best practices`,
        description: 'Investigate industry standards and patterns.',
        type: 'task' as TodoType,
        priority: 'medium' as TodoPriority,
        storyPoints: 2 as StoryPoints,
      },
      {
        title: `Implement ${subject} feature`,
        description: 'Build the core functionality for this feature.',
        type: 'story' as TodoType,
        priority: 'high' as TodoPriority,
        storyPoints: 8 as StoryPoints,
      },
      {
        title: `Add ${subject} error handling`,
        description: 'Implement proper error handling and user feedback.',
        type: 'task' as TodoType,
        priority: 'medium' as TodoPriority,
        storyPoints: 3 as StoryPoints,
      },
      {
        title: `Optimize ${subject} performance`,
        description: 'Profile and improve performance bottlenecks.',
        type: 'task' as TodoType,
        priority: 'low' as TodoPriority,
        storyPoints: 5 as StoryPoints,
      },
      {
        title: `Review ${subject} code`,
        description: 'Code review and refactoring for maintainability.',
        type: 'task' as TodoType,
        priority: 'low' as TodoPriority,
        storyPoints: 2 as StoryPoints,
      },
    ];

    todos.push(...generic.slice(0, count - todos.length));
  }

  return todos.slice(0, count);
}

/** POST /projects/:projectId/ai/plan-sprint */
async function handlePlanSprint(req: MockRequest) {
  const userId = requireAuth(req.token);
  const { projectId } = req.params as { projectId: string };
  const input = req.body as PlanSprintRequest;

  const db = getDb();
  const project = db.projects.find((p) => p.id === projectId && p.userId === userId);
  if (!project) {
    throw new ApiError(404, 'NOT_FOUND', 'Project not found.');
  }

  // Validation
  const errors: Array<{ path: string; message: string }> = [];

  if (!input.capacity || input.capacity < 1 || input.capacity > 200) {
    errors.push({ path: 'capacity', message: 'Capacity must be between 1 and 200.' });
  }

  if (input.focus && input.focus.length > 300) {
    errors.push({ path: 'focus', message: 'Focus must be at most 300 characters.' });
  }

  if (errors.length > 0) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'Validation failed.', errors);
  }

  // Get backlog todos
  const backlogTodos = db.todos
    .filter((t) => t.projectId === projectId && t.sprintId === null)
    .sort((a, b) => a.order - b.order);

  if (backlogTodos.length === 0) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'No backlog todos available to plan.', [
      { path: 'projectId', message: 'No backlog todos available to plan.' },
    ]);
  }

  // Score todos based on priority and type
  const priorityScore: Record<TodoPriority, number> = {
    urgent: 100,
    high: 50,
    medium: 20,
    low: 10,
  };

  const typeScore: Record<TodoType, number> = {
    bug: 30,
    story: 10,
    task: 5,
  };

  const focusKeywords = input.focus?.toLowerCase().split(/\s+/) || [];

  const scored = backlogTodos.map((todo) => {
    let score = priorityScore[todo.priority] + typeScore[todo.type];

    // Boost if matches focus
    if (focusKeywords.length > 0) {
      const todoText = `${todo.title} ${todo.description} ${todo.labels.join(' ')}`.toLowerCase();
      const matches = focusKeywords.filter((keyword) => todoText.includes(keyword)).length;
      score += matches * 20;
    }

    return { todo, score };
  });

  // Sort by score descending
  scored.sort((a, b) => b.score - a.score);

  // Pick todos up to capacity
  const selected: string[] = [];
  let totalPoints = 0;

  for (const { todo } of scored) {
    const points = todo.storyPoints || 0;
    if (totalPoints + points <= input.capacity) {
      selected.push(todo.id);
      totalPoints += points;
    }
    if (totalPoints >= input.capacity * 0.9) break; // Stop at 90% capacity
  }

  // Generate goal
  const selectedTodos = backlogTodos.filter((t) => selected.includes(t.id));
  const goal = input.focus
    ? `Focus on ${input.focus}`
    : selectedTodos.length > 0
    ? `Complete ${selectedTodos.filter((t) => t.type === 'story').length || selectedTodos.length} key items`
    : 'Sprint planning';

  // Generate reasoning
  const bugCount = selectedTodos.filter((t) => t.type === 'bug').length;
  const storyCount = selectedTodos.filter((t) => t.type === 'story').length;
  const urgentCount = selectedTodos.filter((t) => t.priority === 'urgent').length;

  const reasoning = [
    `Selected ${selected.length} items totaling ${totalPoints} points (capacity: ${input.capacity}).`,
    urgentCount > 0 ? `Prioritized ${urgentCount} urgent item(s).` : null,
    bugCount > 0 ? `Included ${bugCount} bug fix(es).` : null,
    storyCount > 0 ? `Scheduled ${storyCount} user stor${storyCount === 1 ? 'y' : 'ies'}.` : null,
    input.focus ? `Items align with focus: "${input.focus}".` : null,
  ]
    .filter(Boolean)
    .join(' ');

  const response: PlanSprintResponse = {
    goal,
    todoIds: selected,
    totalPoints,
    reasoning,
    source: 'mock',
  };

  return {
    status: 200,
    body: response,
  };
}

/** POST /sprints/:sprintId/ai/summary */
async function handleSprintSummary(req: MockRequest) {
  const userId = requireAuth(req.token);
  const { sprintId } = req.params as { sprintId: string };

  const db = getDb();
  const sprint = db.sprints.find((s) => s.id === sprintId);

  if (!sprint) {
    throw new ApiError(404, 'NOT_FOUND', 'Sprint not found.');
  }
  const project = db.projects.find((p) => p.id === sprint.projectId && p.userId === userId);
  if (!project) throw new ApiError(404, 'NOT_FOUND', 'Sprint not found.');

  if (sprint.status === 'planned') {
    throw new ApiError(409, 'CONFLICT', 'Cannot generate summary for a planned sprint.');
  }

  const stats = sprint.status === 'completed' && sprint.completedStats ? sprint.completedStats : sprint.stats;
  const todos = db.todos.filter((t) => t.sprintId === sprintId);
  const doneTodos = todos.filter((t) => t.status === 'done');
  const unfinishedTodos = todos.filter((t) => t.status !== 'done');

  // Build summary
  const completionRate = stats.totalTodos > 0 ? Math.round((stats.doneTodos / stats.totalTodos) * 100) : 0;
  const pointsRate = stats.totalPoints > 0 ? Math.round((stats.donePoints / stats.totalPoints) * 100) : 0;

  let content = `# ${sprint.name} Summary\n\n`;

  content += `## Overview\n`;
  content += `Completed ${stats.doneTodos} out of ${stats.totalTodos} tasks (${completionRate}% completion rate)`;
  if (stats.totalPoints > 0) {
    content += ` with ${stats.donePoints} out of ${stats.totalPoints} story points delivered (${pointsRate}%)`;
  }
  content += `.\n\n`;

  if (doneTodos.length > 0) {
    content += `## Key Achievements\n`;
    doneTodos.slice(0, 5).forEach((todo) => {
      content += `- ✅ **${todo.title}**`;
      if (todo.description) {
        const shortDesc = todo.description.split('.')[0];
        content += ` — ${shortDesc}`;
      }
      content += `\n`;
    });
    content += `\n`;
  }

  if (unfinishedTodos.length > 0) {
    content += `## ${sprint.status === 'completed' ? 'Carried Over' : 'In Progress'}\n`;
    if (sprint.status === 'completed') {
      content += `${unfinishedTodos.length} task(s) moved to the next sprint:\n`;
    }
    unfinishedTodos.slice(0, 5).forEach((todo) => {
      content += `- ${todo.status === 'in_progress' ? '🔄' : '📋'} **${todo.title}** (${todo.status.replace('_', ' ')})\n`;
    });
    content += `\n`;
  }

  content += `## Metrics\n`;
  if (stats.donePoints > 0) {
    content += `- **Velocity**: ${stats.donePoints} points\n`;
  }
  content += `- **Completion rate**: ${completionRate}%\n`;
  content += `- **Tasks by status**:\n`;
  content += `  - To Do: ${stats.byStatus.todo}\n`;
  content += `  - In Progress: ${stats.byStatus.in_progress}\n`;
  content += `  - In Review: ${stats.byStatus.in_review}\n`;
  content += `  - Done: ${stats.byStatus.done}\n`;

  if (sprint.status === 'active') {
    content += `\n## Next Steps\n`;
    if (stats.byStatus.in_review > 0) {
      content += `- Review and merge ${stats.byStatus.in_review} task(s) pending review\n`;
    }
    if (stats.byStatus.in_progress > 0) {
      content += `- Complete ${stats.byStatus.in_progress} task(s) currently in progress\n`;
    }
    if (stats.byStatus.todo > 0) {
      content += `- Start work on ${Math.min(3, stats.byStatus.todo)} remaining task(s)\n`;
    }
  } else if (sprint.status === 'completed') {
    content += `\n## Recommendations\n`;
    if (completionRate >= 80) {
      content += `Great sprint! The team maintained strong velocity and delivered most planned work.\n`;
    } else if (completionRate >= 50) {
      content += `Decent progress, but consider reducing capacity or addressing blockers in the next sprint.\n`;
    } else {
      content += `Low completion rate suggests over-commitment or unexpected blockers. Review capacity and planning process.\n`;
    }
  }

  const summary = {
    content,
    source: 'mock' as const,
    generatedAt: new Date().toISOString(),
  };

  // Save summary to sprint
  sprint.summary = summary;
  sprint.updatedAt = new Date().toISOString();
  saveDb();

  const response: SprintSummaryResponse = {
    sprint: { ...sprint, stats: sprint.stats },
    summary,
  };

  return {
    status: 200,
    body: response,
  };
}

/** POST /projects/:projectId/ai/chat */
async function handleChat(req: MockRequest) {
  const userId = requireAuth(req.token);
  const { projectId } = req.params as { projectId: string };
  const input = req.body as ChatRequest;

  const db = getDb();
  const project = db.projects.find((p) => p.id === projectId && p.userId === userId);
  if (!project) {
    throw new ApiError(404, 'NOT_FOUND', 'Project not found.');
  }

  // Validation
  const errors: Array<{ path: string; message: string }> = [];

  if (!input.messages || input.messages.length === 0) {
    errors.push({ path: 'messages', message: 'At least one message is required.' });
  } else if (input.messages.length > 30) {
    errors.push({ path: 'messages', message: 'Maximum 30 messages allowed.' });
  } else if (input.messages[input.messages.length - 1].role !== 'user') {
    errors.push({ path: 'messages', message: 'Last message must be from user.' });
  }

  for (const msg of input.messages || []) {
    if (msg.content.length > 4000) {
      errors.push({ path: 'messages', message: 'Each message must be at most 4000 characters.' });
      break;
    }
  }

  if (errors.length > 0) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'Validation failed.', errors);
  }

  // Get last user message
  const lastMessage = input.messages[input.messages.length - 1].content.toLowerCase();

  // Simple intent matching
  let responseText = '';

  if (/progress|status|how.*going|sprint/.test(lastMessage)) {
    // Sprint progress
    const activeSprint = db.sprints.find((s) => s.projectId === projectId && s.status === 'active');
    if (activeSprint) {
      const stats = activeSprint.stats;
      const completion = stats.totalTodos > 0 ? Math.round((stats.doneTodos / stats.totalTodos) * 100) : 0;
      responseText = `**${activeSprint.name} Progress**\n\n`;
      responseText += `You've completed **${stats.doneTodos} out of ${stats.totalTodos} tasks** (${completion}%).\n\n`;
      responseText += `**Breakdown:**\n`;
      responseText += `- ✅ Done: ${stats.byStatus.done}\n`;
      responseText += `- 🔍 In Review: ${stats.byStatus.in_review}\n`;
      responseText += `- 🔄 In Progress: ${stats.byStatus.in_progress}\n`;
      responseText += `- 📋 To Do: ${stats.byStatus.todo}\n\n`;
      if (stats.totalPoints > 0) {
        responseText += `Story points: **${stats.donePoints} / ${stats.totalPoints}** completed.`;
      }
    } else {
      responseText = `You don't have an active sprint right now. Would you like to start one?`;
    }
  } else if (/what.*next|should.*do|recommend/.test(lastMessage)) {
    // Next steps recommendation
    const backlogTodos = db.todos
      .filter((t) => t.projectId === projectId && t.sprintId === null)
      .sort((a, b) => a.order - b.order);
    
    const urgent = backlogTodos.filter((t) => t.priority === 'urgent');
    const bugs = backlogTodos.filter((t) => t.type === 'bug');
    
    if (urgent.length > 0) {
      responseText = `**Urgent Items**\n\nYou have ${urgent.length} urgent item(s) in your backlog:\n\n`;
      urgent.slice(0, 3).forEach((todo) => {
        responseText += `- **${todo.key}**: ${todo.title}\n`;
      });
      responseText += `\nI recommend addressing these first.`;
    } else if (bugs.length > 0) {
      responseText = `**Bug Fixes**\n\nYou have ${bugs.length} bug(s) to fix:\n\n`;
      bugs.slice(0, 3).forEach((todo) => {
        responseText += `- **${todo.key}**: ${todo.title}\n`;
      });
    } else if (backlogTodos.length > 0) {
      responseText = `**Next Up**\n\nTop priority items from your backlog:\n\n`;
      backlogTodos.slice(0, 3).forEach((todo) => {
        responseText += `- **${todo.key}**: ${todo.title} (${todo.priority})\n`;
      });
    } else {
      responseText = `Your backlog is empty! Try using **Generate Todos** to add new tasks.`;
    }
  } else if (/backlog|how many/.test(lastMessage)) {
    // Backlog size
    const backlogCount = db.todos.filter((t) => t.projectId === projectId && t.sprintId === null).length;
    const totalCount = db.todos.filter((t) => t.projectId === projectId).length;
    responseText = `You have **${backlogCount} items** in your backlog and **${totalCount} total tasks** in ${project.name}.`;
  } else if (/bug|issue|problem/.test(lastMessage)) {
    // Bugs
    const bugs = db.todos.filter((t) => t.projectId === projectId && t.type === 'bug' && t.status !== 'done');
    if (bugs.length > 0) {
      responseText = `**Open Bugs**\n\nYou have ${bugs.length} open bug(s):\n\n`;
      bugs.slice(0, 5).forEach((bug) => {
        responseText += `- **${bug.key}**: ${bug.title} (${bug.priority}, ${bug.status.replace('_', ' ')})\n`;
      });
    } else {
      responseText = `Great news! You don't have any open bugs right now. 🎉`;
    }
  } else if (/block|stuck|review/.test(lastMessage)) {
    // Blockers
    const inReview = db.todos.filter((t) => t.projectId === projectId && t.status === 'in_review');
    if (inReview.length > 0) {
      responseText = `**Items in Review**\n\n${inReview.length} task(s) are waiting for review:\n\n`;
      inReview.slice(0, 5).forEach((todo) => {
        responseText += `- **${todo.key}**: ${todo.title}\n`;
      });
      responseText += `\nConsider reviewing these to unblock progress.`;
    } else {
      responseText = `You don't have any tasks in review right now.`;
    }
  } else if (/help|can you|what.*do/.test(lastMessage)) {
    // Help / capabilities
    responseText = `**I can help you with:**\n\n`;
    responseText += `- 📊 **Sprint progress** — Ask "How is the sprint going?"\n`;
    responseText += `- 📋 **Task recommendations** — Ask "What should I work on next?"\n`;
    responseText += `- 🐛 **Bug tracking** — Ask "Show me open bugs"\n`;
    responseText += `- 🔍 **Backlog insights** — Ask "How many items in the backlog?"\n`;
    responseText += `- ✨ **Generate todos** — Use the Generate button to create tasks from ideas\n`;
    responseText += `- 🎯 **Plan sprints** — Let me suggest which tasks to include\n\n`;
    responseText += `Just ask me anything about your project!`;
  } else {
    // Fallback
    responseText = `I'm here to help with your project! I can answer questions about:\n\n`;
    responseText += `- Sprint progress and metrics\n`;
    responseText += `- Backlog priorities and recommendations\n`;
    responseText += `- Bug tracking and blockers\n\n`;
    responseText += `Try asking: *"How is the sprint going?"* or *"What should I do next?"*`;
  }

  const response: ChatResponse = {
    message: {
      role: 'assistant',
      content: responseText,
    },
    source: 'mock',
  };

  return {
    status: 200,
    body: response,
  };
}

/** Initialize AI routes */
export function initAiRoutes(): void {
  registerRoute('GET', /^\/ai\/status$/, handleGetAiStatus);
  registerRoute('POST', /^\/projects\/([^/]+)\/ai\/generate-todos$/, handleGenerateTodos, ['projectId']);
  registerRoute('POST', /^\/projects\/([^/]+)\/ai\/plan-sprint$/, handlePlanSprint, ['projectId']);
  registerRoute('POST', /^\/projects\/([^/]+)\/ai\/chat$/, handleChat, ['projectId']);
  registerRoute('POST', /^\/sprints\/([^/]+)\/ai\/summary$/, handleSprintSummary, ['sprintId']);
}
