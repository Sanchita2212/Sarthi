// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from '../../App.jsx';
import { I18nProvider } from '../../i18n/I18nProvider.jsx';
import { StoreProvider } from '../../store/StoreProvider.jsx';
import { ToastProvider } from '../../hooks/ToastProvider.jsx';

const mountKnowledge = () => {
  window.location.hash = '#/kb';
  return render(
    <I18nProvider>
      <StoreProvider>
        <ToastProvider><App /></ToastProvider>
      </StoreProvider>
    </I18nProvider>,
  );
};

beforeEach(() => {
  localStorage.clear();
  window.scrollTo = () => {};
});
afterEach(() => cleanup());

describe('Knowledge Base screen', () => {
  it('renders the overview and synthetic documents', () => {
    mountKnowledge();
    expect(screen.getByRole('heading', { name: 'Knowledge Base' })).toBeTruthy();
    expect(screen.getByText('DEMO / SYNTHETIC')).toBeTruthy();
    expect(screen.getAllByTestId('knowledge-document-list').length).toBe(1);
  });

  it('searches and filters documents, including empty results', async () => {
    const user = userEvent.setup();
    mountKnowledge();
    const search = screen.getByLabelText('Search documents');
    await user.type(search, 'rainy season');
    expect(screen.getAllByText(/Rainy Season Session Plan/).length).toBeGreaterThan(0);

    await user.clear(search);
    await user.selectOptions(screen.getByLabelText('Category'), 'Safeguarding');
    expect(screen.getAllByText('Safeguarding').length).toBeGreaterThan(0);

    await user.clear(search);
    await user.selectOptions(screen.getByLabelText('Category'), '');
    await user.type(search, 'not-a-real-document-query');
    expect(screen.getByRole('heading', { name: 'No documents found' })).toBeTruthy();
  });

  it('opens a complete document detail view', async () => {
    const user = userEvent.setup();
    mountKnowledge();
    await user.click(screen.getAllByRole('button', { name: /Safeguarding Escalation Steps/ })[0]);
    const dialog = screen.getByRole('dialog', { name: 'Knowledge document details' });
    expect(within(dialog).getByText(/concern about a child's safety/i)).toBeTruthy();
  });

  it('returns source passages and reports insufficient evidence', async () => {
    const user = userEvent.setup();
    mountKnowledge();
    const question = screen.getByLabelText('Your question');
    await user.type(question, 'How do safety concerns escalate?');
    await user.click(screen.getByRole('button', { name: 'Find supporting passages' }));
    expect(screen.getByText('Supporting source documents')).toBeTruthy();
    expect(screen.getAllByText(/Safeguarding/i).length).toBeGreaterThan(0);

    await user.clear(question);
    await user.type(question, 'No matching rocket-fuel evidence');
    await user.click(screen.getByRole('button', { name: 'Find supporting passages' }));
    expect(screen.getByText(/No sufficiently relevant source passage/)).toBeTruthy();
  });
});
