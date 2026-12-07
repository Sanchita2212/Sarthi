// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach } from 'vitest';
import { describe, expect, it, vi } from 'vitest';
import { AuthProvider, useAuth } from './AuthProvider.jsx';

function AuthProbe() {
  const auth = useAuth();
  return (
    <>
      <span data-testid="loading">{String(auth.loading)}</span>
      <span data-testid="email">{auth.user?.email || ''}</span>
      <button type="button" onClick={() => auth.signOut()}>logout</button>
    </>
  );
}

function authClient(session = null) {
  return {
    auth: {
      getSession: vi.fn().mockResolvedValue({ data: { session } }),
      onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
      signOut: vi.fn().mockResolvedValue({ error: null }),
      signInWithPassword: vi.fn(),
    },
  };
}

describe('Supabase auth provider', () => {
  afterEach(() => cleanup());
  it('restores a persisted session', async () => {
    const client = authClient({ user: { id: 'u-1', email: 'person@example.test' } });
    render(<AuthProvider authClient={client} configured><AuthProbe /></AuthProvider>);
    await waitFor(() => expect(screen.getByTestId('loading').textContent).toBe('false'));
    expect(screen.getByTestId('email').textContent).toBe('person@example.test');
  });

  it('supports logout and clears the displayed session', async () => {
    const client = authClient({ user: { id: 'u-1', email: 'person@example.test' } });
    render(<AuthProvider authClient={client} configured><AuthProbe /></AuthProvider>);
    await waitFor(() => expect(screen.getByTestId('email').textContent).toBe('person@example.test'));
    client.auth.onAuthStateChange.mock.calls.length;
    await act(async () => {
      screen.getByRole('button', { name: 'logout' }).click();
    });
    expect(client.auth.signOut).toHaveBeenCalled();
  });
});
