import { useEffect, useState } from 'react';
import { LandingPage } from './pages/LandingPage';
import { ReplayPage } from './pages/ReplayPage';
import { MARKETS } from './lib/markets';

type Route =
  | { page: 'home' }
  | { page: 'replay'; symbol?: string };

function parseRoute(): Route {
  const raw = window.location.hash.replace(/^#/, '') || '/';
  const [path, queryString = ''] = raw.split('?');
  if (path === '/replay' || path === '/replay/') {
    const requested = new URLSearchParams(queryString).get('symbol')?.toUpperCase();
    const symbol = requested && MARKETS.some((market) => market.symbol === requested)
      ? requested
      : undefined;
    return { page: 'replay', symbol };
  }
  return { page: 'home' };
}

export default function App() {
  const [route, setRoute] = useState<Route>(parseRoute);

  useEffect(() => {
    const onHashChange = () => {
      const hash = window.location.hash;
      if (hash && !hash.startsWith('#/')) return;
      setRoute(parseRoute());
      window.scrollTo({ top: 0, behavior: 'auto' });
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  if (route.page === 'replay') {
    return (
      <ReplayPage
        key={route.symbol ?? 'default'}
        initialSymbol={route.symbol}
      />
    );
  }

  return <LandingPage />;
}
