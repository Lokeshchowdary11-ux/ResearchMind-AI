import React, { lazy, type ComponentType } from 'react';

const CHUNK_RELOAD_KEY = 'researchmind_chunk_reload_at';
const CHUNK_RELOAD_COOLDOWN_MS = 15_000;

export function isDynamicImportError(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String(error ?? '');
  return (
    /failed to fetch dynamically imported module/i.test(msg) ||
    /error loading dynamically imported module/i.test(msg) ||
    /importing a module script failed/i.test(msg) ||
    /loading chunk \S+ failed/i.test(msg)
  );
}

/**
 * Wraps a lazy dynamic import with a single guarded page reload if a stale
 * module cache or server restart causes a chunk fetch failure.
 */
export function lazyWithRetry<T extends ComponentType<any>>(
  loader: () => Promise<{ default: T }>
): React.LazyExoticComponent<T> {
  return lazy(async () => {
    try {
      const mod = await loader();
      try {
        sessionStorage.removeItem(CHUNK_RELOAD_KEY);
      } catch {
        // sessionStorage may be unavailable in restricted iframe contexts
      }
      return mod;
    } catch (err) {
      if (typeof window !== 'undefined' && isDynamicImportError(err)) {
        let shouldReload = true;
        try {
          const last = Number(sessionStorage.getItem(CHUNK_RELOAD_KEY) || '0');
          if (last && Date.now() - last < CHUNK_RELOAD_COOLDOWN_MS) {
            shouldReload = false;
          } else {
            sessionStorage.setItem(CHUNK_RELOAD_KEY, String(Date.now()));
          }
        } catch {
          shouldReload = false;
        }
        if (shouldReload) {
          window.location.reload();
          return new Promise<{ default: T }>(() => {});
        }
      }
      throw err;
    }
  });
}

/**
 * Convenience wrapper for lazy-loading a named export without touching the target module.
 */
export function lazyNamed<
  M extends Record<string, unknown>,
  K extends keyof M,
>(
  loader: () => Promise<M>,
  exportName: K
): React.LazyExoticComponent<M[K] extends ComponentType<any> ? M[K] : ComponentType<any>> {
  return lazyWithRetry(async () => {
    const mod = await loader();
    return { default: mod[exportName] as M[K] extends ComponentType<any> ? M[K] : ComponentType<any> };
  });
}
