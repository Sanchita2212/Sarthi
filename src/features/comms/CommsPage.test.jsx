// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from '../../App.jsx';
import { I18nProvider } from '../../i18n/I18nProvider.jsx';
import { StoreProvider } from '../../store/StoreProvider.jsx';
import { ToastProvider } from '../../hooks/ToastProvider.jsx';

beforeEach(() => {
  localStorage.clear();
  window.scrollTo = () => {};
});
afterEach(() => cleanup());

describe('AI Comms workspace', () => {
  it('renders the demo draft overview and create form', async () => {
    window.location.hash = '#/messages';
    render(
      <I18nProvider>
        <StoreProvider>
          <ToastProvider><App /></ToastProvider>
        </StoreProvider>
      </I18nProvider>,
    );
    expect(screen.getByRole('heading', { name: 'AI Comms', exact: true })).toBeTruthy();
    await screen.findByText('DEMO / SYNTHETIC');
  });

  it('creates a template draft and shows it in the list', async () => {
    const user = userEvent.setup();
    window.location.hash = '#/messages';
    render(
      <I18nProvider>
        <StoreProvider>
          <ToastProvider><App /></ToastProvider>
        </StoreProvider>
      </I18nProvider>,
    );
    await user.click(screen.getByRole('button', { name: 'Create communication draft' }));
    await user.selectOptions(screen.getByLabelText('Context type'), 'beneficiary');
    await user.selectOptions(screen.getByLabelText('Source record'), '1');
    await user.click(screen.getByRole('button', { name: 'Generate draft' }));
    await screen.findByRole('region', { name: 'Message preview' });
    await user.click(screen.getByRole('button', { name: 'Save draft' }));
    expect(screen.getAllByText('CM-', { exact: false }).length).toBeGreaterThan(0);
  });
});
