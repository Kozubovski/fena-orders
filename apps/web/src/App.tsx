import type { HealthResponse } from '@fena/shared';
import { useEffect, useState } from 'react';

type ApiStatus = 'checking' | 'up' | 'down';

export function App() {
  const [apiStatus, setApiStatus] = useState<ApiStatus>('checking');

  useEffect(() => {
    fetch('/api/health')
      .then((response) => response.json() as Promise<HealthResponse>)
      .then((body) => setApiStatus(body.status === 'ok' ? 'up' : 'down'))
      .catch(() => setApiStatus('down'));
  }, []);

  return (
    <main className="container">
      <h1>Fena Orders</h1>
      <p>API status: {apiStatus}</p>
    </main>
  );
}
