import { DomainError, InvoiceSchema } from '@pronto/shared';
import { describe, expect, it } from 'vitest';
import { expectCode, type Kit, makeKit } from './kit';

/** S3: a term above 30 days needs the written agreement attached, not only a checkbox. */

const LONG = { dueDate: '2027-01-30', longerTermAgreed: true };

async function setup() {
  const k = makeKit();
  const supplier = await k.company(1);
  const buyer = await k.company(2);
  const outsider = await k.company(3);
  const send = (extra: Record<string, unknown>, document: string) =>
    k.uc.sendInvoice.execute(supplier.actor, k.invoiceInput(buyer.id, document, extra));
  return { k, supplier, buyer, outsider, send };
}

async function expectAgreementError(p: Promise<unknown>): Promise<void> {
  const error = await expectCode(p, 'VALIDATION_ERROR');
  expect(error).toBeInstanceOf(DomainError);
  expect(error.details?.field).toBe('agreementAttachmentId');
}

async function pending(k: Kit, actor: Parameters<Kit['readyAttachment']>[0]) {
  const reply = await k.uc.requestUploadUrl.execute(actor, {
    kind: 'pdf',
    mime: 'application/pdf',
    sizeBytes: 10,
  });
  return reply.attachmentId;
}

describe('07 SendInvoice: the agreement of a term above 30 days', () => {
  it('is required, even with the declaration checked, and nothing is stored', async () => {
    const { k, supplier, send } = await setup();
    const doc = await k.readyAttachment(supplier.actor);
    await expectAgreementError(send(LONG, doc));
    expect(await k.a.invoices.listFor(supplier.id, 'supplier')).toEqual([]);
    expect((await k.a.attachments.byId(doc))?.invoiceId).toBeNull();
  });

  it.each(['pdf', 'image'] as const)(
    'is kept apart from the documents and linked to the invoice (%s)',
    async (kind) => {
      const { k, supplier, send } = await setup();
      const doc = await k.readyAttachment(supplier.actor);
      const agreement = await k.readyAttachment(supplier.actor, kind);
      const inv = await send({ ...LONG, agreementAttachmentId: agreement }, doc);
      expect(InvoiceSchema.parse(inv)).toEqual(inv);
      expect(inv.agreementAttachment).toMatchObject({ id: agreement, kind });
      expect(inv.attachments.map((a) => a.id)).toEqual([doc]);
      expect((await k.a.attachments.byId(agreement))?.invoiceId).toBe(inv.id);
    },
  );

  it('must be ready, owned by the supplier, a PDF or an image, and not a document', async () => {
    const { k, supplier, buyer, outsider, send } = await setup();
    const doc = await k.readyAttachment(supplier.actor);
    const attempt = (agreementAttachmentId: string) =>
      send({ ...LONG, agreementAttachmentId }, doc);
    await expectAgreementError(attempt(k.a.ids.uuid()));
    await expectAgreementError(attempt(await pending(k, supplier.actor)));
    await expectAgreementError(attempt(await k.readyAttachment(outsider.actor)));
    await expectAgreementError(attempt(await k.readyAttachment(buyer.actor)));
    await expectAgreementError(attempt(await k.readyAttachment(supplier.actor, 'xml')));
    await expectAgreementError(attempt(doc));
    expect(await k.a.invoices.listFor(supplier.id, 'supplier')).toEqual([]);
  });

  it('cannot be a file already used by another invoice', async () => {
    const { k, supplier, send } = await setup();
    const used = await k.readyAttachment(supplier.actor);
    await send({}, used);
    const doc = await k.readyAttachment(supplier.actor);
    await expectAgreementError(send({ ...LONG, agreementAttachmentId: used }, doc));
  });

  it('must be absent for a term of 30 days or less', async () => {
    const { k, supplier, send } = await setup();
    const doc = await k.readyAttachment(supplier.actor);
    const agreement = await k.readyAttachment(supplier.actor);
    await expectAgreementError(send({ agreementAttachmentId: agreement }, doc));
    const inv = await send({}, doc);
    expect(inv.agreementAttachment).toBeNull();
  });

  it('only the supplier and the buyer can get its download URL', async () => {
    const { k, supplier, buyer, outsider, send } = await setup();
    const doc = await k.readyAttachment(supplier.actor);
    const agreement = await k.readyAttachment(supplier.actor);
    await send({ ...LONG, agreementAttachmentId: agreement }, doc);
    for (const party of [supplier, buyer]) {
      const reply = await k.uc.getAttachmentUrl.execute(party.actor, agreement);
      expect(reply.url).toMatch(/^https?:/);
    }
    await expectCode(k.uc.getAttachmentUrl.execute(outsider.actor, agreement), 'FORBIDDEN');
  });
});

describe('10 EditAndResend: the agreement follows the term', () => {
  async function rejected(long: boolean) {
    const base = await setup();
    const { k, supplier, buyer, send } = base;
    const doc = await k.readyAttachment(supplier.actor);
    const agreement = await k.readyAttachment(supplier.actor);
    const inv = await send(long ? { ...LONG, agreementAttachmentId: agreement } : {}, doc);
    await k.uc.rejectInvoice.execute(buyer.actor, inv.id, { reason: 'Fecha distinta' });
    const resend = (input: Record<string, unknown>) =>
      k.uc.editAndResend.execute(supplier.actor, inv.id, input);
    return { ...base, doc, agreement, id: inv.id, resend };
  }

  it('extending past 30 days needs the agreement', async () => {
    const { k, agreement, id, resend } = await rejected(false);
    await expectAgreementError(resend(LONG));
    const resent = await resend({ ...LONG, agreementAttachmentId: agreement });
    expect(resent.status).toBe('sent');
    expect(resent.agreementAttachment?.id).toBe(agreement);
    expect(resent.attachments).toHaveLength(1);
    expect((await k.a.attachments.byId(agreement))?.invoiceId).toBe(id);
  });

  it('keeps the stored agreement when the term stays above 30 days', async () => {
    const { agreement, resend } = await rejected(true);
    const resent = await resend({ faceAmount: '900' });
    expect(resent.agreementAttachment?.id).toBe(agreement);
  });

  it('accepts the stored agreement sent again', async () => {
    const { agreement, resend } = await rejected(true);
    const resent = await resend({ agreementAttachmentId: agreement });
    expect(resent.agreementAttachment?.id).toBe(agreement);
  });

  it('a new date above 30 days needs a new agreement: the stored one stated another term', async () => {
    const { k, supplier, resend } = await rejected(true);
    await expectAgreementError(resend({ dueDate: '2027-03-01' }));
    await expectAgreementError(resend({ issueDate: '2026-11-01' }));
    const next = await k.readyAttachment(supplier.actor);
    const resent = await resend({ dueDate: '2027-03-01', agreementAttachmentId: next });
    expect(resent.agreementAttachment?.id).toBe(next);
  });

  it('a replaced agreement stops being part of the invoice', async () => {
    const { k, supplier, buyer, agreement, doc, resend } = await rejected(true);
    const next = await k.readyAttachment(supplier.actor);
    const resent = await resend({ agreementAttachmentId: next });
    expect(resent.agreementAttachment?.id).toBe(next);
    expect(resent.attachments.map((a) => a.id)).toEqual([doc]);
    expect((await k.a.attachments.byId(agreement))?.invoiceId).toBeNull();
    await expectCode(k.uc.getAttachmentUrl.execute(buyer.actor, agreement), 'FORBIDDEN');
  });

  it('shortening to 30 days or less removes it, and refuses a new one', async () => {
    const { k, doc, agreement, resend } = await rejected(true);
    await expectAgreementError(resend({ dueDate: '2026-12-20', agreementAttachmentId: agreement }));
    const resent = await resend({ dueDate: '2026-12-20' });
    expect(resent.agreementAttachment).toBeNull();
    expect(resent.attachments.map((a) => a.id)).toEqual([doc]);
    expect((await k.a.attachments.byId(agreement))?.invoiceId).toBeNull();
  });

  it('refuses the invoice document, a foreign file and an XML as the agreement', async () => {
    const { k, supplier, outsider, doc, resend } = await rejected(true);
    await expectAgreementError(resend({ agreementAttachmentId: doc }));
    await expectAgreementError(
      resend({ agreementAttachmentId: await k.readyAttachment(outsider.actor) }),
    );
    await expectAgreementError(
      resend({ agreementAttachmentId: await k.readyAttachment(supplier.actor, 'xml') }),
    );
  });
});
