import assert from "node:assert/strict";
import { test } from "node:test";
import { newStatementRows, statementReference } from "./statement-deduplication";

const original = { accountId: "account", detail: "19800000000\\DDA", transactionDate: new Date("2026-10-31T12:00:00Z"), description: "Thanh toan tu dong no lai chi tieu TK 19800000000 - So tien 42381 VND", debitAmount: 42381, creditAmount: 0, balanceAfter: 123772161 };
const pdf = { ...original, detail: "TCB-PDF-generated", description: original.description.replace("chi tieu", "chi  tieu") };

test("recurring DDA payments get distinct stable keys and still match legacy and PDF imports", () => {
  const next = { ...original, transactionDate: new Date("2026-12-02T05:00:00Z"), description: "Thanh toan tu dong no lai chi tieu TK 19800000000 - So tien 15545 VND", debitAmount: 15545, balanceAfter: 16125979 };
  const canonical = { ...original, detail: statementReference(original, "account-number") };
  const nextCanonical = { ...next, detail: statementReference(next, "account-number") };
  assert.notEqual(canonical.detail, nextCanonical.detail);
  assert.equal(statementReference(canonical, "account-number"), canonical.detail);
  assert.notEqual(statementReference(next, "other-account"), nextCanonical.detail);
  assert.equal(newStatementRows([next], [original], "account").length, 1);
  assert.equal(newStatementRows([nextCanonical], [original], "account").length, 1);
  assert.equal(newStatementRows([canonical], [original], "account").length, 0);
  assert.equal(newStatementRows([original], [canonical], "account").length, 0);
  assert.equal(newStatementRows([canonical], [pdf], "account").length, 0);
  assert.equal(newStatementRows([pdf], [canonical], "account").length, 0);
  assert.equal(newStatementRows([nextCanonical], [nextCanonical], "account").length, 0);
});

test("same fee imported across Excel and PDF is skipped in both directions", () => {
  assert.equal(newStatementRows([pdf], [original], "account").length, 0);
  assert.equal(newStatementRows([original], [pdf], "account").length, 0);
  assert.equal(newStatementRows([pdf], [pdf], "account").length, 0);
});

test("equal amount alone never merges a compensating receipt or another transaction", () => {
  for (const row of [
    { ...pdf, debitAmount: 0, creditAmount: 42381 },
    { ...pdf, balanceAfter: 123814542 },
    { ...pdf, transactionDate: new Date("2026-11-01T12:00:00Z") },
    { ...pdf, description: "A different payment" },
    { ...pdf, balanceAfter: null },
  ]) assert.equal(newStatementRows([row], [original], "account").length, 1);
  assert.equal(newStatementRows([pdf], [{ ...original, accountId: "other" }], "account").length, 1);
});

test("distinct bank references are kept and matching rows are consumed once", () => {
  assert.equal(newStatementRows([{ ...original, detail: "FTdifferent" }], [original], "account").length, 1);
  assert.equal(newStatementRows([pdf, { ...pdf, detail: "TCB-PDF-second" }], [original], "account").length, 1);
  assert.equal(newStatementRows([pdf, original], [original], "account").length, 1);
});

test("MB PDF and Excel deduplicate by bank reference, local date and direction even without PDF balances", () => {
  const base = {transactionDate:new Date("2026-11-15T17:00:00Z"),description:"cung duong",debitAmount:0,creditAmount:100,balanceAfter:null};
  const pdf = {...base,detail:`MBPDF-123-FT123-${"a".repeat(64)}`};
  const excel = {...base,detail:`MB-123-FT123-${"b".repeat(64)}`,balanceAfter:500,accountId:"mb"};
  assert.equal(newStatementRows([pdf],[excel],"mb").length,0);
  assert.equal(newStatementRows([excel],[{...pdf,accountId:"mb"}],"mb").length,0);
  assert.equal(newStatementRows([pdf],[excel],"other-bank").length,1);
  assert.equal(newStatementRows([{...pdf,creditAmount:101}],[excel],"mb").length,1);
});

test("repeated MB PDFs match despite extracted spacing but preserve distinct payments", () => {
  const base = { accountId: "mb", transactionDate: new Date("2026-11-26T05:28:00Z"), description: "Tat toan TK: 7301647069652", debitAmount: 4750000, creditAmount: 0, balanceAfter: null,
    detail: `MBPDF-123-ONLINE.AC.CLOSURE-7301647069652-${"a".repeat(64)}` };
  const repeated = { ...base, description: "Tat toan TK:7301647069652", detail: base.detail.replace("a".repeat(64), "b".repeat(64)) };
  assert.equal(newStatementRows([repeated], [base], "mb").length, 0);
  assert.equal(newStatementRows([base], [repeated], "mb").length, 0);
  for (const row of [
    { ...repeated, transactionDate: new Date("2026-11-26T05:29:00Z") },
    { ...repeated, description: "Tat toan TK:7301647069653" },
    { ...repeated, debitAmount: 4750001 },
    { ...repeated, debitAmount: 0, creditAmount: 4750000 },
    { ...repeated, detail: repeated.detail.replace("CLOSURE", "OTHER") },
  ]) assert.equal(newStatementRows([row], [base], "mb").length, 1);
  assert.equal(newStatementRows([repeated], [base], "other-account").length, 1);
  assert.equal(newStatementRows([repeated, { ...repeated, detail: repeated.detail.replace("b".repeat(64), "c".repeat(64)) }], [base], "mb").length, 1);
});

test("MB FT references identify re-exported PDFs despite changed sender prefixes", () => {
  const original = { accountId: "mb", transactionDate: new Date("2026-11-27T03:48:00Z"), description: "NGUYEN THI HANH GD CHI VA GD BAN NGUYEN TIEN HUNG H UN PHUOC", debitAmount: 0, creditAmount: 600000, balanceAfter: null,
    detail: `MBPDF-123-FT26331460080015-${"a".repeat(64)}` };
  const repeated = { ...original, description: "GD CHI VA GD BAN NGUYEN TIEN HUNG HUN PHUOC", detail: original.detail.replace("a".repeat(64), "b".repeat(64)) };
  assert.equal(newStatementRows([repeated], [original], "mb").length, 0);
  assert.equal(newStatementRows([original], [repeated], "mb").length, 0);
  for (const row of [
    { ...repeated, detail: repeated.detail.replace("FT26331460080015", "FT26331460080016") },
    { ...repeated, transactionDate: new Date("2026-11-28T03:48:00Z") },
    { ...repeated, creditAmount: 600001 },
    { ...repeated, debitAmount: 600000, creditAmount: 0 },
  ]) assert.equal(newStatementRows([row], [original], "mb").length, 1);
  assert.equal(newStatementRows([repeated], [original], "other-account").length, 1);
  assert.equal(newStatementRows([repeated, { ...repeated, detail: repeated.detail.replace("b".repeat(64), "c".repeat(64)) }], [original], "mb").length, 1);
});
