// Confirming decisions, saving settings and loading demo data need a Jira administrator. The
// backend enforces that; this hook only lets a screen say so up front instead of after a click.
import { useEffect, useState } from 'react';
import { getSettings } from './api';

/** true, false, or null while unknown. If the question fails, stay at null and let the backend answer. */
export function useIsAdmin() {
  const [isAdmin, setIsAdmin] = useState(null);
  useEffect(() => {
    getSettings()
      .then((s) => setIsAdmin(s.isAdmin))
      .catch(() => {});
  }, []);
  return isAdmin;
}
