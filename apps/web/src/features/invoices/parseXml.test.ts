import { describe, expect, it } from 'vitest';
import { parseInvoiceXml } from './parseXml';

const XML = `<?xml version="1.0"?>
<Invoice xmlns="urn:oasis:names:specification:ubl:schema:xsd:Invoice-2" xmlns:cbc="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2" xmlns:cac="urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2">
  <cbc:ID>F001-00000123</cbc:ID>
  <cbc:IssueDate>2026-11-20</cbc:IssueDate>
  <cbc:DueDate>2026-12-20</cbc:DueDate>
  <cac:LegalMonetaryTotal><cbc:PayableAmount currencyID="USD">1000.00</cbc:PayableAmount></cac:LegalMonetaryTotal>
</Invoice>`;

describe('parseInvoiceXml', () => {
  it('reads series, number, amount and dates', () => {
    expect(parseInvoiceXml(XML)).toEqual({
      series: 'F001',
      number: '123',
      faceAmount: '1000',
      currency: 'USD',
      issueDate: '2026-11-20',
      dueDate: '2026-12-20',
    });
  });

  const AMOUNT = '<cbc:PayableAmount currencyID="USD">';
  const withCurrency = (amount: string | null, document?: string) => {
    const tag =
      amount === null ? '<cbc:PayableAmount>' : `<cbc:PayableAmount currencyID="${amount}">`;
    const header = document
      ? `<cbc:DocumentCurrencyCode>${document}</cbc:DocumentCurrencyCode>`
      : '';
    return XML.replace(AMOUNT, tag).replace('<cbc:IssueDate>', `${header}<cbc:IssueDate>`);
  };
  const REST = { series: 'F001', number: '123', issueDate: '2026-11-20', dueDate: '2026-12-20' };

  it('takes the amount when the document currency also says USD', () => {
    expect(parseInvoiceXml(withCurrency('USD', 'USD'))).toEqual({
      ...REST,
      faceAmount: '1000',
      currency: 'USD',
    });
  });

  it.each([
    ['a PEN amount', 'PEN', undefined, 'PEN'],
    ['a PEN document and amount', 'PEN', 'PEN', 'PEN'],
    ['another currency', 'EUR', undefined, 'EUR'],
    ['a PEN document without a currency on the amount', null, 'PEN', 'PEN'],
    ['no currency at all', null, undefined, null],
    ['a USD document without a currency on the amount', null, 'USD', null],
    ['an amount and a document that disagree', 'USD', 'PEN', null],
    ['the opposite disagreement', 'PEN', 'USD', null],
    ['a currency that is not a three letter code', 'Soles', undefined, null],
  ])('leaves the amount empty with %s and keeps the rest', (_name, amount, document, currency) => {
    expect(parseInvoiceXml(withCurrency(amount, document))).toEqual({ ...REST, currency });
  });

  it('returns nothing for a foreign or broken file', () => {
    expect(parseInvoiceXml('<a><b></a>')).toEqual({});
    expect(parseInvoiceXml('<html></html>')).toEqual({});
  });
});
