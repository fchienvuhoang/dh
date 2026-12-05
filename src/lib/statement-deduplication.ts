import { compactTransferText } from "@/lib/text";
import { createHash } from "node:crypto";

type ComparableStatementRow = {
  detail: string;
  transactionDate: Date;
  description: string;
  debitAmount: number;
  creditAmount: number;
  balanceAfter: number | null;
};
type ExistingStatementRow = ComparableStatementRow & { accountId: string | null };

export function isPdfFallbackReference(detail: string) {
  return detail.startsWith("TCB-PDF-");
}

function identity(row: ComparableStatementRow) {
  if (row.balanceAfter == null) return null;
  return JSON.stringify([
    row.transactionDate.toISOString().slice(0, 10),
    compactTransferText(row.description),
    row.debitAmount.toFixed(2), row.creditAmount.toFixed(2), row.balanceAfter.toFixed(2),
  ]);
}

export function isRecurringBankReference(detail: string) {
  return /\\DDA$/i.test(detail) || detail.startsWith("TCB-DDA-");
}

// DDA identifies an account, not an individual payment. Keep the original
// reference in raw data while giving each payment a stable unique key.
export function statementReference(row: ComparableStatementRow, accountNumber: string) {
  if (!/\\DDA$/i.test(row.detail)) return row.detail;
  const key = [accountNumber, row.detail.toUpperCase(), identity(row) ?? [row.transactionDate.toISOString(), compactTransferText(row.description), row.debitAmount.toFixed(2), row.creditAmount.toFixed(2)]];
  return "TCB-DDA-" + createHash("sha256").update(JSON.stringify(key)).digest("hex");
}

function mbIdentity(row: ComparableStatementRow) {
  const match = row.detail.match(/^MB(?:PDF)?-\d+-(.+)-[a-f0-9]{64}$/);
  if (!match) return null;
  return JSON.stringify([match[1], new Date(row.transactionDate.getTime() + 7 * 3600000).toISOString().slice(0, 10), row.debitAmount.toFixed(2), row.creditAmount.toFixed(2)]);
}

// A PDF may omit an Excel transaction reference (e.g. interest and bank fees).
// Match those rows only on the same account, bank date, full normalized content,
// debit/credit direction, amounts and running balance. Consume matches one-to-one.
export function newStatementRows<T extends ComparableStatementRow>(rows: T[], existing: ExistingStatementRow[], accountId: string): T[] {
  const existingByDetail = new Map(existing.map((row) => [row.detail, row]));
  const consumed = new Set<ExistingStatementRow>();
  const exactDuplicates = new Set<T>();
  for (const row of rows) {
    const match = existingByDetail.get(row.detail);
    if (match && (!isRecurringBankReference(row.detail) || (match.accountId === accountId && identity(row) !== null && identity(row) === identity(match)))) { consumed.add(match); exactDuplicates.add(row); }
  }
  const mbMatches = new Map<string, ExistingStatementRow[]>();
  for (const row of existing) {
    if (row.accountId !== accountId || consumed.has(row)) continue;
    const key = mbIdentity(row);
    if (key) mbMatches.set(key, [...(mbMatches.get(key) ?? []), row]);
  }
  const byIdentity = new Map<string, ExistingStatementRow[]>();
  for (const row of existing) {
    if (row.accountId !== accountId || consumed.has(row)) continue;
    const key = identity(row);
    if (key !== null) byIdentity.set(key, [...(byIdentity.get(key) ?? []), row]);
  }
  return rows.filter((row) => {
    if (exactDuplicates.has(row)) return false;
    const mbKey = mbIdentity(row);
    const mbCandidates = mbKey ? mbMatches.get(mbKey) : undefined;
    const mbIndex = mbCandidates?.findIndex((match) => {
      if (consumed.has(match)) return false;
      const pdf = row.detail.startsWith("MBPDF-");
      const existingPdf = match.detail.startsWith("MBPDF-");
      if (pdf !== existingPdf) return true;
      // FT is the bank's transaction number. Sender prefixes and wrapping can
      // change across PDF exports without changing that transaction.
      if (pdf && existingPdf && /^MBPDF-\d+-FT\d+-[a-f0-9]{64}$/.test(row.detail)) return true;
      // PDF text extraction can move spaces between repeated exports. Generic
      // MB references may recur, so require the exact time and normalized text.
      return pdf && existingPdf && row.transactionDate.getTime() === match.transactionDate.getTime()
        && compactTransferText(row.description) === compactTransferText(match.description);
    }) ?? -1;
    if (mbCandidates && mbIndex >= 0) { consumed.add(mbCandidates.splice(mbIndex, 1)[0]); return false; }
    const key = identity(row);
    if (key === null) return true;
    const matches = byIdentity.get(key);
    const index = matches?.findIndex((match) => !consumed.has(match) && (isPdfFallbackReference(row.detail) || isPdfFallbackReference(match.detail) || (isRecurringBankReference(row.detail) && isRecurringBankReference(match.detail)))) ?? -1;
    if (!matches || index < 0) return true;
    consumed.add(matches.splice(index, 1)[0]);
    return false;
  });
}
