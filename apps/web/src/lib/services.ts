const API_URL: string = import.meta.env.VITE_API_URL ?? 'http://localhost:3000';
const MAILPIT_URL: string = import.meta.env.VITE_MAILPIT_URL ?? 'http://localhost:8025';

export type ServiceLink = { name: string; url: string; description: string };

export const SERVICE_LINKS: ServiceLink[] = [
  {
    name: 'Mailpit',
    url: MAILPIT_URL,
    description: 'Inbox with confirmation and refund emails',
  },
  { name: 'API docs', url: `${API_URL}/docs`, description: 'Swagger UI, try any endpoint' },
  { name: 'API health', url: `${API_URL}/health`, description: 'Liveness check' },
];

export const SCALE_LINKS: ServiceLink[] = [
  {
    name: 'API via nginx',
    url: 'http://localhost:8080/health',
    description: '2 replicas, see the x-instance-id header',
  },
  {
    name: 'Mailpit (scale)',
    url: 'http://localhost:8026',
    description: 'Inbox of the scale stack',
  },
];

export function mailpitSearchUrl(email: string): string {
  return `${MAILPIT_URL}/search?q=${encodeURIComponent(`to:${email}`)}`;
}
