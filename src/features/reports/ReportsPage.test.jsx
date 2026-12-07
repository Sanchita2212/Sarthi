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

describe('Reports workspace', () => {
  it('renders read-only report metrics and filters', async () => {
    window.location.hash = '#/reports';
    render(
      <I18nProvider>
        <StoreProvider>
          <ToastProvider><App /></ToastProvider>
        </StoreProvider>
      </I18nProvider>,
    );
    expect(screen.getByRole('heading', { name: 'Reports', exact: true })).toBeTruthy();
    expect(screen.getByText('DEMO / SYNTHETIC')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Export CSV' })).toBeTruthy();
  });

  it('switches report categories and clears filters', async () => {
    const user = userEvent.setup();
    window.location.hash = '#/reports';
    render(
      <I18nProvider>
        <StoreProvider>
          <ToastProvider><App /></ToastProvider>
        </StoreProvider>
      </I18nProvider>,
    );
    await user.selectOptions(screen.getByLabelText('Report category'), 'sessions');
    expect(screen.getByText('Expected attendance')).toBeTruthy();
    await user.selectOptions(screen.getByLabelText('Community'), 'm');
    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(screen.getByLabelText('Community').value).toBe('');
  });
});
