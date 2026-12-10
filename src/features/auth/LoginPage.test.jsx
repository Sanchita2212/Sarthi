// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '../../auth/AuthProvider.jsx';
import { I18nProvider } from '../../i18n/I18nProvider.jsx';
import LoginPage from './LoginPage.jsx';

function renderLogin(opts = {}) {
  return render(
    <I18nProvider>
      <AuthProvider authClient={opts.authClient ?? null} configured={opts.configured ?? false}>
        <MemoryRouter>
          <LoginPage />
        </MemoryRouter>
      </AuthProvider>
    </I18nProvider>,
  );
}

describe('login page', () => {
  beforeEach(() => {
    localStorage.clear();
  });
  afterEach(() => {
    cleanup();
  });

  it('shows validation when password is missing', async () => {
    const client = {
      auth: {
        getSession: vi.fn().mockResolvedValue({ data: { session: null } }),
        onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
        signInWithPassword: vi.fn(),
      },
    };
    renderLogin({ authClient: client, configured: true });
    fireEvent.change(await screen.findByLabelText('Email'), { target: { value: 'person@example.test' } });
    fireEvent.submit(screen.getByRole('button', { name: 'Sign in', hidden: false }).closest('form'));
    expect(await screen.findByText('Enter your password.')).toBeTruthy();
  });

  it('requires registration before sign in and enforces role separation', async () => {
    renderLogin();

    // Switch to Register tab and register a Mobilizer
    fireEvent.click(screen.getByRole('tab', { name: 'Register' }));
    fireEvent.change(screen.getByLabelText('Full name'), { target: { value: 'Priya Verma' } });
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'priya@example.test' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'secret123' } });
    fireEvent.submit(screen.getByRole('button', { name: 'Register' }).closest('form'));

    expect(await screen.findByText('Registered successfully! Now sign in with your email ID and password.')).toBeTruthy();

    // Try signing in under Supervisor tab -> should block with role mismatch
    fireEvent.click(screen.getByRole('tab', { name: 'Supervisor' }));
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'secret123' } });
    fireEvent.submit(screen.getByRole('button', { name: 'Sign in' }).closest('form'));
    expect(await screen.findByText(/registered as mobilizer/i)).toBeTruthy();
  });
});
