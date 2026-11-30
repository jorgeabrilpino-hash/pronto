export interface XmlInvoiceData {
  series?: string;
  number?: string;
  faceAmount?: string;
  /**
   * Currency of the XML total, present when the file has one: an ISO 4217 code, or null when
   * it cannot be confirmed. `faceAmount` is filled only for a clear 'USD'.
   */
  currency?: string | null;
  issueDate?: string;
  dueDate?: string;
}

function text(doc: Document, tag: string): string | undefined {
  const v = doc.getElementsByTagName(tag)[0]?.textContent?.trim();
  return v ? v : undefined;
}

/**
 * The one currency the total is stated in, from its `currencyID` and the document currency.
 * Null when both are missing, when they disagree or when they are not a three letter code.
 * A 'USD' document does not vouch for a total that names no currency of its own.
 */
function totalCurrency(doc: Document, total: Element): string | null {
  const own = total.getAttribute('currencyID')?.trim().toUpperCase() || undefined;
  const declared = text(doc, 'cbc:DocumentCurrencyCode')?.toUpperCase();
  const code = own ?? declared;
  if (!code || !/^[A-Z]{3}$/.test(code)) return null;
  if (own && declared && own !== declared) return null;
  return code === 'USD' && !own ? null : code;
}

/**
 * Reads a Peruvian electronic invoice (UBL 2.1). The XML wins over typed values.
 * Returns only the fields it could read; never throws on a foreign XML.
 * Pronto records USDC and converts nothing, so a total in another currency is not copied.
 */
export function parseInvoiceXml(xml: string): XmlInvoiceData {
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length > 0) return {};
  const out: XmlInvoiceData = {};
  const id = /^([A-Z0-9]{4})-0*(\d{1,8})$/.exec(text(doc, 'cbc:ID') ?? '');
  if (id?.[1] && id[2]) {
    out.series = id[1];
    out.number = id[2];
  }
  const total = doc.getElementsByTagName('cbc:PayableAmount')[0];
  if (total) {
    out.currency = totalCurrency(doc, total);
    const amount = total.textContent?.trim();
    if (out.currency === 'USD' && amount && /^\d+(\.\d{1,7})?$/.test(amount))
      out.faceAmount = amount.replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '');
  }
  const issue = text(doc, 'cbc:IssueDate');
  if (issue && /^\d{4}-\d{2}-\d{2}$/.test(issue)) out.issueDate = issue;
  const due = text(doc, 'cbc:DueDate') ?? text(doc, 'cbc:PaymentDueDate');
  if (due && /^\d{4}-\d{2}-\d{2}$/.test(due)) out.dueDate = due;
  return out;
}
