// Reconciliation from the three receipts supplied for this specific bank entry.
// Only prefill the editor. Never modify the ledger on import or page load.
export function expenseSuggestion(bank: string, row: {
  detail: string; transactionDate: Date; description: string; debitAmount: unknown;
  creditAmount: unknown; outflowType: string; campaign: unknown; allocations: unknown[];
}) {
  if (bank !== "TECHCOMBANK" || row.campaign || row.allocations.length ||
      row.outflowType !== "DONATION" || Number(row.creditAmount) !== 0 ||
      Number(row.debitAmount) !== 18336000 ||
      row.detail.replace(/\s/g, "") !== "FT26352921739208\\BNK" ||
      row.description.trim().toLowerCase() !== "dhamma cd tp 27,30,32" ||
      new Intl.DateTimeFormat("en-GB", {timeZone:"Asia/Ho_Chi_Minh"}).format(row.transactionDate) !== "18/12/2026") return;
  return [
    {code:"TP27", amount:11611000},
    {code:"TP30", amount:3478000},
    {code:"TP32", amount:3247000},
  ];
}
