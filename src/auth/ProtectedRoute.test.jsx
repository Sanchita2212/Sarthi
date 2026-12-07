// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { AuthProvider } from './AuthProvider.jsx';
import ProtectedRoute from './ProtectedRoute.jsx';

describe('protected routes', () => {
  it('redirects an unauthenticated visitor to login', async () => {
    const client = {
      auth: {
        getSession: vi.fn().mockResolvedValue({ data: { session: null } }),
        onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
      },
    };
    render(
      <AuthProvider authClient={client} configured>
        <MemoryRouter initialEntries={['/account']}>
          <Routes>
            <Route path="/account" element={<ProtectedRoute><div>private</div></ProtectedRoute>} />
            <Route path="/login" element={<div>login-page</div>} />
          </Routes>
        </MemoryRouter>
      </AuthProvider>,
    );
    expect(await screen.findByText('login-page')).toBeTruthy();
  });
});
