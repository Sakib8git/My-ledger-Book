import { useEffect, useState } from 'react';

export type Route = 'dashboard' | 'expenses' | 'savings' | 'budgets' | 'recurring' | 'reports' | 'settings';

export const ROUTES: Route[] = ['dashboard', 'expenses', 'savings', 'budgets', 'recurring', 'reports', 'settings'];

function readRoute(): Route {
  const hash = window.location.hash.replace(/^#\/?/, '');
  return (ROUTES as string[]).includes(hash) ? (hash as Route) : 'dashboard';
}

/** Minimal hash router: works from a file:// build and needs no server config. */
export function useHashRoute(): Route {
  const [route, setRoute] = useState<Route>(readRoute);
  useEffect(() => {
    const onChange = () => {
      setRoute(readRoute());
      window.scrollTo({ top: 0 });
    };
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  return route;
}

export function navigate(route: Route): void {
  window.location.hash = `/${route}`;
}

export const routeHref = (route: Route) => `#/${route}`;
