import type { CommandTask, Department } from '@/types/task';

export function getTaskDepartments(
  task: Pick<CommandTask, 'department' | 'departments'>
): Department[] {
  if (task.departments?.length) return task.departments;
  return task.department ? [task.department] : [];
}

/** True when a department filter should include this task (multi-dept aware). */
export function taskMatchesDepartmentFilter(
  task: Pick<CommandTask, 'department' | 'departments'>,
  filterDepartment: string
): boolean {
  if (filterDepartment === 'all') return true;
  return getTaskDepartments(task).includes(filterDepartment as Department);
}

export function formatTaskDepartments(
  task: Pick<CommandTask, 'department' | 'departments'>,
  labelFn: (id: Department) => string
): string {
  const ids = getTaskDepartments(task);
  return ids.map(labelFn).join(', ') || '—';
}
