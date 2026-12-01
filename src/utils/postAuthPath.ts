export function postAuthPath(state: unknown): string {
  const fallback = '/dashboard';
  if (!state || typeof state !== 'object' || !('returnTo' in state)) return fallback;
  const path = state.returnTo;
  if (typeof path !== 'string' || !path.startsWith('/') || path.startsWith('//')) return fallback;

  try {
    const origin = 'https://concurseiro.invalid';
    const destination = new URL(path, origin);
    const route = destination.pathname.replace(/\/+$/, '').toLowerCase();
    if (destination.origin !== origin || route === '/login' || route === '/signup') return fallback;
    return `${destination.pathname}${destination.search}${destination.hash}`;
  } catch {
    return fallback;
  }
}
