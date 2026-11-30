import type { PublicCompany } from '@pronto/shared';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { describe, expect, it } from 'vitest';
import { parseInvoiceXml } from '../parseXml';
import type { Uploaded } from '../upload';
import { StepData } from './StepData';

/** The XML currency is never read as USDC unless it is clearly USD. */

const BUYER: PublicCompany = {
  id: '00000000-0000-4000-8000-000000000001',
  code: 'PR-4N8WTD',
  legalName: 'Comprador de prueba SAC',
  ruc: '20605871241',
} as PublicCompany;

const DOC: Uploaded = {
  id: '00000000-0000-4000-8000-000000000002',
  kind: 'xml',
  name: 'factura.xml',
  sizeBytes: 100,
};

const xml = (currency: string | null) => {
  const attribute = currency === null ? '' : ` currencyID="${currency}"`;
  return `<?xml version="1.0"?>
<Invoice xmlns="urn:oasis:names:specification:ubl:schema:xsd:Invoice-2" xmlns:cbc="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2" xmlns:cac="urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2">
  <cbc:ID>F001-00000123</cbc:ID>
  <cbc:IssueDate>2026-11-20</cbc:IssueDate>
  <cac:LegalMonetaryTotal><cbc:PayableAmount${attribute}>1000.00</cbc:PayableAmount></cac:LegalMonetaryTotal>
</Invoice>`;
};

function open(content: string | null) {
  const step = (
    <StepData
      buyer={BUYER}
      doc={DOC}
      prefill={content === null ? {} : parseInvoiceXml(content)}
      onBack={() => undefined}
      onSent={() => undefined}
    />
  );
  render(<RouterProvider router={createMemoryRouter([{ path: '/', element: step }])} />);
  return { amount: () => screen.getByLabelText<HTMLInputElement>('Importe') };
}

const IN_PEN =
  'El XML está en PEN. Pronto no convierte monedas: escribe el importe en USDC. La serie, el número y las fechas del XML se conservan.';
const UNKNOWN =
  'No pudimos confirmar la moneda del XML. Pronto no convierte monedas: escribe el importe en USDC. La serie, el número y las fechas del XML se conservan.';
const IN_USD = 'El XML está en USD. El importe se registrará como USDC de prueba.';

describe('new invoice from an XML', () => {
  it('in soles leaves the amount empty, says why and still lets the supplier type it', async () => {
    const { amount } = open(xml('PEN'));
    expect(amount()).toHaveValue('');
    expect(screen.getByRole('note')).toHaveTextContent(IN_PEN);
    expect(screen.getByLabelText('Número')).toHaveValue('123');
    await userEvent.type(amount(), '270,50');
    expect(amount()).toHaveValue('270,50');
    expect(screen.getByRole('note')).toHaveTextContent(IN_PEN);
  });

  it('without a confirmed currency leaves the amount empty and says so', () => {
    const { amount } = open(xml(null));
    expect(amount()).toHaveValue('');
    expect(screen.getByRole('note')).toHaveTextContent(UNKNOWN);
  });

  it('in USD fills the amount and says it becomes test USDC', () => {
    const { amount } = open(xml('USD'));
    expect(amount()).toHaveValue('1000');
    expect(screen.getByRole('note')).toHaveTextContent(IN_USD);
  });

  it('shows no currency note for a PDF or a photo', () => {
    const { amount } = open(null);
    expect(amount()).toHaveValue('');
    expect(screen.queryByRole('note')).toBeNull();
  });
});
