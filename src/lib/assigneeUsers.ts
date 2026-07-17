/** Users marked former in admin should not appear in assignee pickers. */
export function isFormerEmployee(user: { status?: string | null }): boolean {
  return user?.status === 'former';
}

export function filterAssigneeDropdownUsers<T>(users: T[]): T[] {
  return users.filter((u) => !isFormerEmployee(u as { status?: string | null }));
}
