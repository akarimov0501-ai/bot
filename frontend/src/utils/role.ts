export type AppRole = 'buyer' | 'seller';

const ROLE_STORAGE_KEY = 'app_role';

/**
 * Resolves and persists the current user role (`buyer` or `seller`).
 * URL `?role=buyer|seller` takes precedence and updates sessionStorage.
 */
export function resolveAppRole(search: string, defaultRole?: AppRole): AppRole | null {
  const params = new URLSearchParams(search);
  const queryRole = params.get('role');
  if (queryRole === 'buyer' || queryRole === 'seller') {
    try {
      sessionStorage.setItem(ROLE_STORAGE_KEY, queryRole);
    } catch {
      // Ignore storage errors in restricted contexts
    }
    return queryRole;
  }

  try {
    const stored = sessionStorage.getItem(ROLE_STORAGE_KEY);
    if (stored === 'buyer' || stored === 'seller') {
      return stored;
    }
    if (defaultRole) {
      sessionStorage.setItem(ROLE_STORAGE_KEY, defaultRole);
      return defaultRole;
    }
  } catch {
    // Ignore storage errors
  }

  return defaultRole ?? null;
}
