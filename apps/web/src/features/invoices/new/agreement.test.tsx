import type { Invoice, PublicCompany } from '@pronto/shared';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '@/api/endpoints';
import { resetMockApi, server } from '@/mocks/server';
import { ADDR, loginAs, logout } from '@/test/helpers';
import { InvoiceCard } from '../InvoiceCard';
import { type Uploaded, uploadAttachment } from '../upload';
import { StepData } from './StepData';

/** S3: above 30 days the written agreement is attached and shown as not verified. */

const AGREED =
  'Tenemos un acuerdo escrito con escritura pública o firmas legalizadas, y no es abusivo para mí. Adjunto el documento.';
const NOT_VERIFIED = 'Pronto no verifica este documento ni confirma que cumpla la ley.';
const ON_CARD = 'Acuerdo de plazo adjunto · no verificado por Pronto';

const day = (offset: number) =>
  new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
const file = (name: string, type: string) => new File(['x'.repeat(100)], name, { type });

beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
beforeEach(() => resetMockApi());
afterEach(() => {
  vi.restoreAllMocks();
  logout();
  server.resetHandlers();
});
afterAll(() => server.close());

async function setup(dueIn: number) {
  await loginAs(ADDR.supplier);
  const buyer: PublicCompany = await api.lookup({ code: 'PR-4N8WTD' });
  const doc: Uploaded = await uploadAttachment(file('factura.pdf', 'application/pdf'));
  const send = vi.spyOn(api, 'sendInvoice');
  const onSent = vi.fn();
  const user = userEvent.setup({ applyAccept: false });
  const prefill = { number: '4242', faceAmount: '500', issueDate: day(-1), dueDate: day(dueIn) };
  const step = (
    <StepData buyer={buyer} doc={doc} prefill={prefill} onBack={() => undefined} onSent={onSent} />
  );
  const view = render(
    <RouterProvider router={createMemoryRouter([{ path: '/', element: step }])} />,
  );
  const picker = () => view.container.querySelector<HTMLInputElement>('input[type="file"]');
  const attach = async (f: File) => {
    const input = picker();
    if (!input) throw new Error('no file input');
    await user.upload(input, f);
  };
  const submit = () => user.click(screen.getByRole('button', { name: 'Enviar' }));
  return { user, doc, send, onSent, attach, picker, submit };
}

describe('new invoice with a term above 30 days', () => {
  it('asks for the document and the exact declaration, with the visible note', async () => {
    await setup(45);
    expect(screen.getByRole('checkbox', { name: AGREED })).not.toBeChecked();
    expect(screen.getByText(NOT_VERIFIED)).toBeVisible();
    expect(screen.getByRole('button', { name: 'Adjuntar el acuerdo' })).toBeEnabled();
  });

  it('does not send with only the checkbox', async () => {
    const { user, send, submit } = await setup(45);
    await user.click(screen.getByRole('checkbox', { name: AGREED }));
    await submit();
    expect(screen.getByText('Adjunta el documento del acuerdo')).toBeInTheDocument();
    expect(send).not.toHaveBeenCalled();
  });

  it('does not send with only the document', async () => {
    const { send, attach, submit } = await setup(45);
    await attach(file('acuerdo.pdf', 'application/pdf'));
    await screen.findByText('acuerdo.pdf');
    await submit();
    expect(screen.getByText('Marca la declaración para continuar')).toBeInTheDocument();
    expect(send).not.toHaveBeenCalled();
  });

  it('refuses an XML as the agreement', async () => {
    const { send, attach } = await setup(45);
    await attach(file('acuerdo.xml', 'text/xml'));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.queryByText('acuerdo.xml')).toBeNull();
    expect(send).not.toHaveBeenCalled();
  });

  it('sends both, and the invoice keeps the agreement apart from its document', async () => {
    const { user, doc, send, onSent, attach, submit } = await setup(45);
    await attach(file('acuerdo.png', 'image/png'));
    await screen.findByText('acuerdo.png');
    await user.click(screen.getByRole('checkbox', { name: AGREED }));
    await submit();
    await waitFor(() => expect(onSent).toHaveBeenCalled());
    const body = send.mock.calls[0]?.[0];
    expect(body).toMatchObject({ longerTermAgreed: true, attachmentIds: [doc.id] });
    expect(body?.agreementAttachmentId).toEqual(expect.any(String));
    const stored = await api.invoice(onSent.mock.calls[0]?.[0] as string);
    expect(stored.agreementAttachment?.id).toBe(body?.agreementAttachmentId);
    expect(stored.attachments.map((a) => a.id)).toEqual([doc.id]);
  });

  it('a term of 30 days asks for nothing and sends no agreement', async () => {
    const { send, onSent, picker, submit } = await setup(29);
    expect(screen.queryByRole('checkbox')).toBeNull();
    expect(screen.queryByText(NOT_VERIFIED)).toBeNull();
    expect(picker()).toBeNull();
    await submit();
    await waitFor(() => expect(onSent).toHaveBeenCalled());
    expect(send.mock.calls[0]?.[0]).not.toHaveProperty('agreementAttachmentId');
    expect(send.mock.calls[0]?.[0]).toMatchObject({ longerTermAgreed: false });
  });
});

function invoice(agreementAttachment: Invoice['agreementAttachment']): Invoice {
  const company = { id: crypto.randomUUID(), code: 'PR-7K4Q2M', legalName: 'A SAC', ruc: '1' };
  return {
    id: crypto.randomUUID(),
    supplier: company,
    buyer: { ...company, legalName: 'B SAC' },
    series: 'F001',
    number: '1',
    faceAmount: '500.0000000',
    currency: 'USDC',
    issueDate: day(-1),
    dueDate: day(45),
    longerTermAgreed: agreementAttachment !== null,
    maxDiscountBps: null,
    status: 'sent',
    displayStatus: 'sent',
    rejectionReason: null,
    attachments: [],
    agreementAttachment,
    offer: null,
    createdAt: new Date().toISOString(),
  };
}

describe('invoice card', () => {
  it.each(['supplier', 'buyer'] as const)(
    'shows the agreement as not verified, with a way to open it (%s)',
    async (side) => {
      const open = vi.spyOn(api, 'attachmentUrl').mockResolvedValue({ url: 'https://x.test/a' });
      vi.spyOn(window, 'open').mockReturnValue(null);
      const id = crypto.randomUUID();
      render(
        <InvoiceCard
          inv={invoice({ id, kind: 'pdf', mime: 'application/pdf', sizeBytes: 100 })}
          side={side}
        />,
      );
      expect(screen.getByText(ON_CARD)).toBeInTheDocument();
      await userEvent.click(screen.getByRole('button', { name: 'Abrir el acuerdo' }));
      expect(open).toHaveBeenCalledWith(id);
    },
  );

  it('says nothing without an agreement', () => {
    render(<InvoiceCard inv={invoice(null)} side="buyer" />);
    expect(screen.queryByText(ON_CARD)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Abrir el acuerdo' })).toBeNull();
  });
});
