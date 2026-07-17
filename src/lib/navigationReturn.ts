/** Safe in-app return path (same-origin relative URL only). */
export function sanitizeReturnTo(path: string | null | undefined): string | null {
  if (!path) return null;
  if (!path.startsWith('/') || path.startsWith('//')) return null;
  return path;
}

export function currentPathWithQuery(
  pathname: string,
  searchParams: URLSearchParams
): string {
  const q = searchParams.toString();
  return q ? `${pathname}?${q}` : pathname;
}

/** Append ?returnTo= so event/program/campaign back buttons can restore the caller page. */
export function withReturnTo(href: string, returnTo: string): string {
  const safe = sanitizeReturnTo(returnTo);
  if (!safe) return href;

  const [path, query = ''] = href.split('?');
  const params = new URLSearchParams(query);
  params.set('returnTo', safe);

  // Legacy/simple fallback when returnTo is stripped
  if (safe.startsWith('/tasks')) {
    params.set('from', 'tasks');
  } else if (safe.startsWith('/calendar')) {
    params.set('from', 'calendar');
  } else if (safe.startsWith('/marketing')) {
    params.set('from', 'marketing');
  }

  return `${path}?${params.toString()}`;
}

/** Resolve where the back button should go on event/program/campaign detail pages. */
export function resolveBackRoute(
  searchParams: URLSearchParams,
  options: { externalId?: string | null; listRoute: string }
): string | null {
  const returnTo = sanitizeReturnTo(searchParams.get('returnTo'));
  if (returnTo) return returnTo;

  const from = searchParams.get('from');
  if (from === 'calendar') return '/calendar';
  if (from === 'tasks') return '/tasks';
  if (from === 'marketing') {
    const month = searchParams.get('month');
    return month ? `/marketing?month=${encodeURIComponent(month)}` : '/marketing';
  }

  if (options.externalId) return options.listRoute;
  return null;
}
