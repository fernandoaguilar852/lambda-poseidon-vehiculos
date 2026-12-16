interface Matchable {
  method: string;
  path: string;
}

/** Compara por segmentos; `{nombre}` captura un segmento. */
export function matchRoute<T extends Matchable>(
  routes: T[],
  method: string,
  path: string,
): { route: T; params: Record<string, string> } | null {
  const parts = path.split('/');
  for (const route of routes) {
    if (route.method !== method) continue;
    const pattern = route.path.split('/');
    if (pattern.length !== parts.length) continue;
    const params: Record<string, string> = {};
    const ok = pattern.every((seg, i) => {
      const value = parts[i]!;
      if (seg.startsWith('{')) {
        params[seg.slice(1, -1)] = value;
        return value.length > 0;
      }
      return seg === value;
    });
    if (ok) return { route, params };
  }
  return null;
}
