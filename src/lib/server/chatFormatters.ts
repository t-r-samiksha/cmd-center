import type { ChatDraft } from '@/lib/server/chatDrafts';

export type TaskCardAction = 'create' | 'update' | 'delete';

export interface TaskCardData {
  title: string;
  assignees?: string[];
  dueDate?: string;
  priority?: string;
  status?: string;
}

export interface TaskListItem {
  title: string;
  dueDate?: string;
  priority?: string;
  status?: string;
}

const ACTION_LABELS: Record<TaskCardAction, { emoji: string; label: string }> = {
  create: { emoji: '✅', label: 'Task Created' },
  update: { emoji: '✏️', label: 'Task Updated' },
  delete: { emoji: '🗑️', label: 'Task Deleted' },
};

const PRIORITY_EMOJI: Record<string, string> = {
  urgent: '🔴',
  high: '🔴',
  medium: '🟡',
  low: '🟢',
};

function priorityEmoji(priority?: string): string {
  return PRIORITY_EMOJI[(priority || '').toLowerCase()] || '⚪';
}

function priorityText(priority?: string): string {
  if (!priority) return `${priorityEmoji()} —`;
  const label = priority.charAt(0).toUpperCase() + priority.slice(1);
  return `${priorityEmoji(priority)} ${label}`;
}

/** Builds a Google Chat cardsV2 payload summarizing a create/update/delete task action. */
export function formatTaskCard(
  action: TaskCardAction,
  taskId: string,
  taskData: TaskCardData
): { cardsV2: unknown[] } {
  const { emoji, label } = ACTION_LABELS[action];
  const commandCenterUrl = process.env.COMMAND_CENTER_URL || '';

  const widgets: Record<string, unknown>[] = [
    {
      decoratedText: {
        icon: { knownIcon: 'PERSON' },
        topLabel: 'Assignees',
        text: taskData.assignees?.length ? taskData.assignees.join(', ') : 'Unassigned',
      },
    },
    {
      decoratedText: {
        icon: { knownIcon: 'CLOCK' },
        topLabel: 'Due Date',
        text: taskData.dueDate || 'No due date',
      },
    },
    {
      decoratedText: {
        icon: { knownIcon: 'STAR' },
        topLabel: 'Priority',
        text: priorityText(taskData.priority),
      },
    },
    {
      decoratedText: {
        icon: { knownIcon: 'BOOKMARK' },
        topLabel: 'Status',
        text: taskData.status || 'todo',
      },
    },
  ];

  if (commandCenterUrl) {
    widgets.push({
      buttonList: {
        buttons: [
          {
            text: 'View in Command Center',
            onClick: {
              openLink: { url: `${commandCenterUrl}/tasks/${taskId}` },
            },
          },
        ],
      },
    });
  }

  return {
    cardsV2: [
      {
        cardId: `task-${action}-${taskId}`,
        card: {
          header: { title: `${emoji} ${label}`, subtitle: taskData.title },
          sections: [{ widgets }],
        },
      },
    ],
  };
}

/** Renders a task list as Chat text, with a truncation note when `totalCount` exceeds what's shown. */
export function formatTaskList(tasks: TaskListItem[], totalCount?: number): { text: string } {
  if (!tasks.length) {
    return { text: 'No tasks found matching that filter. 🎉' };
  }

  const lines = tasks.map((task) => {
    const due = task.dueDate ? ` — due ${task.dueDate}` : '';
    const status = task.status ? ` [${task.status}]` : '';
    return `• ${task.title}${due} ${priorityEmoji(task.priority)}${status}`;
  });

  let text = lines.join('\n');
  if (typeof totalCount === 'number' && totalCount > tasks.length) {
    text += `\n\nShowing ${tasks.length} of ${totalCount} tasks.`;
  }

  return { text };
}

const USAGE_HINTS = [
  '• "@bot create a task to <what> for @<person> by <when>, <priority> priority"',
  '• "@bot show my tasks" or "@bot show overdue marketing tasks"',
  '• "@bot mark <task> as done"',
  '• "@bot delete <task>"',
].join('\n');

export function formatError(message: string): { text: string } {
  return { text: `⚠️ ${message}\n\nTry things like:\n${USAGE_HINTS}` };
}

const FIELD_QUESTIONS: Record<string, string> = {
  priority: 'What priority? (urgent / high / medium / low)',
  dueDate: "When's this due?",
  assignee: 'Who should this be assigned to? Use @mentions for accuracy.',
  assignees: 'Who should this be assigned to? Use @mentions for accuracy.',
  department: 'Which department? (product / sales / marketing)',
  title: "What's the task?",
};

/** Asks the user for one specific missing field, using the draft's title for context when known. */
export function formatMissingFieldQuestion(fieldName: string, draft: ChatDraft): { text: string } {
  const question = FIELD_QUESTIONS[fieldName] || `Could you provide ${fieldName}?`;
  const title = draft.extractedFields.title;
  const context = fieldName !== 'title' && title ? ` (for "${title}")` : '';
  return { text: `${question}${context}` };
}
