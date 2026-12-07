import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DevCustomer } from '../src/api/types';
import { mailpitSearchUrl } from '../src/lib/services';
import { DevToolsPage } from '../src/pages/DevToolsPage';

const customers: DevCustomer[] = [
  {
    id: 'cust_001',
    name: 'Oliver Bennett',
    email: 'oliver.bennett@example.co.uk',
    deliveryCountry: 'GB',
    orderCurrency: 'GBP',
    coupons: [
      {
        id: 'c1',
        code: 'SOFA15',
        discountPercentage: 15,
        category: 'furniture',
        expired: false,
        redeemedAt: '2026-12-06T12:00:00Z',
      },
      {
        id: 'c2',
        code: 'WELCOME10',
        discountPercentage: 10,
        category: null,
        expired: false,
        redeemedAt: null,
      },
    ],
  },
];

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

function renderPage(fetchMock: (url: string, init?: RequestInit) => Response) {
  const fetchSpy = vi.fn(async (url: string, init?: RequestInit) => fetchMock(url, init));
  vi.stubGlobal('fetch', fetchSpy);
  render(
    <QueryClientProvider client={new QueryClient()}>
      <DevToolsPage />
    </QueryClientProvider>,
  );
  return fetchSpy;
}

describe('DevToolsPage', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('shows coupon states and toggles them', async () => {
    const fetchSpy = renderPage(() => json(customers));
    const table = await screen.findByRole('table');

    const sofa = within(table).getByText('SOFA15').closest('tr')!;
    expect(within(sofa).getByText('Used')).toBeInTheDocument();
    const welcome = within(table).getByText('WELCOME10').closest('tr')!;
    expect(within(welcome).getByText('Available')).toBeInTheDocument();

    await userEvent.click(within(sofa).getByRole('button', { name: 'Release' }));
    expect(fetchSpy).toHaveBeenCalledWith('/api/dev/coupons/c1', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ redeemed: false }),
    });
  });

  it('adds a coupon for the chosen customer', async () => {
    const fetchSpy = renderPage((_url, init) =>
      init?.method === 'POST'
        ? json({ ...customers[0]!.coupons[1]!, id: 'c3', code: 'TEST50' }, 201)
        : json(customers),
    );
    await screen.findByRole('table');

    await userEvent.type(screen.getByLabelText('Code'), 'test50');
    await userEvent.clear(screen.getByLabelText('Discount %'));
    await userEvent.type(screen.getByLabelText('Discount %'), '50');
    await userEvent.selectOptions(screen.getByLabelText('Applies to'), 'electronics');
    await userEvent.click(screen.getByRole('button', { name: 'Add coupon' }));

    expect(await screen.findByText('Coupon TEST50 added.')).toBeInTheDocument();
    const [, init] = fetchSpy.mock.calls.find(([, i]) => i?.method === 'POST')!;
    expect(JSON.parse(init!.body as string)).toEqual({
      email: 'oliver.bennett@example.co.uk',
      code: 'TEST50',
      discountPercentage: 50,
      category: 'electronics',
      expired: false,
    });
  });

  it('links to the local services', async () => {
    renderPage(() => json(customers));
    const services = screen.getByRole('region', { name: 'Services' });
    expect(within(services).getByRole('link', { name: 'Mailpit ↗' })).toHaveAttribute(
      'href',
      'http://localhost:8025',
    );
    expect(within(services).getByRole('link', { name: 'API docs ↗' })).toHaveAttribute(
      'href',
      'http://localhost:3000/docs',
    );
  });

  it('explains how to enable the tools when the API has them off', async () => {
    renderPage(() => json({ error: { code: 'route_not_found', message: 'Not found' } }, 404));
    expect(await screen.findByText('Test tools are disabled')).toBeInTheDocument();
  });
});

describe('mailpitSearchUrl', () => {
  it('searches the inbox by recipient', () => {
    expect(mailpitSearchUrl('a+b@example.com')).toBe(
      'http://localhost:8025/search?q=to%3Aa%2Bb%40example.com',
    );
  });
});
