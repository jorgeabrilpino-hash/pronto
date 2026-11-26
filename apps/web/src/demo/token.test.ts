// @vitest-environment node
import { HttpResponse, http } from 'msw';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { withToken } from '@/api/client';
import { api } from '@/api/endpoints';
import { type Session, sessionStore } from '@/api/session';
import { SUPPLIER_ADDRESS } from '@/mocks/addresses';
import { resetMockApi, server } from '@/mocks/server';

const session: Session = {
  address: SUPPLIER_ADDRESS,
  token: 'my-token',
  expiresAt: '2099-01-01T00:00:00Z',
  company: null,
};
let sent: Array<string | null> = [];

beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
beforeEach(() => {
  resetMockApi();
  sent = [];
  sessionStore.set(session);
  server.use(
    http.get('*/v1/me', ({ request }) => {
      sent.push(request.headers.get('authorization'));
      return HttpResponse.json(
        { error: { code: 'UNAUTHENTICATED', message: 'x' } },
        { status: 401 },
      );
    }),
  );
});
afterEach(() => {
  sessionStore.set(null);
  server.resetHandlers();
});
afterAll(() => server.close());

describe('token override', () => {
  it('sends the borrowed token and keeps my session when it is refused', async () => {
    await expect(withToken('partner-token', () => api.me())).rejects.toMatchObject({
      code: 'UNAUTHENTICATED',
    });
    expect(sent).toEqual(['Bearer partner-token']);
    expect(sessionStore.get()).toEqual(session);
  });

  it('lasts only for the call it wraps, also while that call is in flight', async () => {
    const borrowed = withToken('partner-token', () => api.me()).catch(() => undefined);
    const mine = api.me().catch(() => undefined);
    await Promise.all([borrowed, mine]);
    expect([...sent].sort()).toEqual(['Bearer my-token', 'Bearer partner-token']);
    // My own request was refused: my session ends, as before.
    expect(sessionStore.get()).toBeNull();
  });

  it('never adds a token to a public call', async () => {
    let header: string | null = 'unset';
    server.use(
      http.post('*/v1/auth/challenge', ({ request }) => {
        header = request.headers.get('authorization');
        return HttpResponse.json({
          challengeXdr: 'mock-challenge:ab',
          nonce: 'ab',
          expiresAt: '2099-01-01T00:00:00Z',
        });
      }),
    );
    await withToken('partner-token', () => api.challenge(SUPPLIER_ADDRESS));
    expect(header).toBeNull();
  });
});
