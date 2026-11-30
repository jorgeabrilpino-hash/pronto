import type { PublicCompany } from '@pronto/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '@/api/endpoints';
import { resetMockApi, server } from '@/mocks/server';
import { ADDR, loginAs, logout } from '@/test/helpers';
import { ReceivableDetail } from './ReceivableDetail';
import { uploadAttachment } from './upload';

/** S3: a rejected invoice can be resent above 30 days only with the written agreement. */

const AGREED =
  'Tenemos un acuerdo escrito con escritura pública o firmas legalizadas, y no es abusivo para mí. Adjunto el documento.';

const day = (offset: number) =>
  new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
const file = (name: string) => new File(['x'.repeat(100)], name, { type: 'application/pdf' });

beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
beforeEach(() => resetMockApi());
afterEach(() => {
  vi.restoreAllMocks();
  logout();
  server.resetHandlers();
});
afterAll(() => server.close());

async function openResend() {
  await loginAs(ADDR.supplier);
  const buyer: PublicCompany = await api.lookup({ code: 'PR-4N8WTD' });
  const doc = await uploadAttachment(file('factura.pdf'));
  const invoice = await api.sendInvoice({
    buyerCompanyId: buyer.id,
    series: 'F001',
    number: '7777',
    faceAmount: '500',
    currency: 'USDC',
    issueDate: day(-1),
    dueDate: day(20),
    longerTermAgreed: false,
    attachmentIds: [doc.id],
  });
  logout();
  await loginAs(ADDR.buyer);
  await api.rejectInvoice(invoice.id, 'La fecha no coincide');
  logout();
  await loginAs(ADDR.supplier);

  const resend = vi.spyOn(api, 'resendInvoice');
  const user = userEvent.setup({ applyAccept: false });
  const router = createMemoryRouter([{ path: '/cobrar/:id', element: <ReceivableDetail /> }], {
    initialEntries: [`/cobrar/${invoice.id}`],
  });
  const view = render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  await user.click(await screen.findByRole('button', { name: 'Corregir y reenviar' }));
  const setDue = (value: string) =>
    fireEvent.change(screen.getByLabelText('Vencimiento'), { target: { value } });
  const submit = () => screen.getByRole('button', { name: 'Reenviar' });
  const agreementInput = () =>
    view.baseElement.querySelector<HTMLInputElement>('input[aria-label="Documento del acuerdo"]');
  return { invoice, user, resend, setDue, submit, agreementInput };
}

describe('resending a rejected invoice', () => {
  it('asks nothing extra while the term stays within 30 days', async () => {
    const { invoice, user, resend, setDue, submit } = await openResend();
    setDue(day(25));
    expect(screen.queryByRole('checkbox', { name: AGREED })).toBeNull();
    await user.click(submit());
    await waitFor(() => expect(resend).toHaveBeenCalledTimes(1));
    expect(resend.mock.calls[0]?.[0]).toBe(invoice.id);
    expect(Object.keys(resend.mock.calls[0]?.[1] ?? {}).sort()).toEqual(['dueDate', 'faceAmount']);
    expect(resend.mock.calls[0]?.[1]).toMatchObject({ dueDate: day(25) });
  });

  it('needs the agreement and the declaration above 30 days, and sends both', async () => {
    const { user, resend, setDue, submit, agreementInput } = await openResend();
    setDue(day(45));
    expect(submit()).toBeDisabled();
    const input = agreementInput();
    if (!input) throw new Error('no agreement input');
    await user.upload(input, file('acuerdo.pdf'));
    await screen.findByText('acuerdo.pdf');
    expect(submit()).toBeDisabled();
    await user.click(screen.getByRole('checkbox', { name: AGREED }));
    await user.click(submit());
    await waitFor(() => expect(resend).toHaveBeenCalledTimes(1));
    expect(resend.mock.calls[0]?.[1]).toMatchObject({
      dueDate: day(45),
      longerTermAgreed: true,
      agreementAttachmentId: expect.any(String),
    });
    const updated = await resend.mock.results[0]?.value;
    expect(updated.agreementAttachment).not.toBeNull();
    expect(updated.status).toBe('sent');
  });
});
