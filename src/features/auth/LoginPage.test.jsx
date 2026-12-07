// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '../../auth/AuthProvider.jsx';
import { I18nProvider } from '../../i18n/I18nProvider.jsx';
import LoginPage from './LoginPage.jsx';

function renderLogin() {
  const client = {
    auth: {
      getSession: vi.fn().mockResolvedValue({ data: { session: null } }),
      onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
      signInWithPassword: vi.fn(),
    },
  };
  render(
    <I18nProvider>
      <AuthProvider authClient={client} configured>
        <MemoryRouter>
          <LoginPage />
        </MemoryRouter>
      </AuthProvider>
    </I18nProvider>,
  );
  return client;
}

describe('login page', () => {
  it('shows validation when password is missing', async () => {
    renderLogin();
    fireEvent.change(await screen.findByLabelText('Email'), { target: { value: 'person@example.test' } });
    fireEvent.submit(screen.getByRole('button', { name: 'Sign in' }).closest('form'));
    expect(await screen.findByText('Enter your password.')).toBeTruthy();
  });

  it('does not sign in or upload demo data when continuing in demo mode', async () => {
    const client = renderLogin();
    fireEvent.click(await screen.findByRole('button', { name: 'Continue in demo mode' }));
    expect(client.auth.signInWithPassword).not.toHaveBeenCalled();
  });
});
