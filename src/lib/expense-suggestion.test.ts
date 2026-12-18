import {test} from "node:test";
import assert from "node:assert/strict";
import {expenseSuggestion} from "./expense-suggestion";

const row = {
  detail: "FT26352921739208\\BNK", transactionDate: new Date("2026-12-18T00:00:00+07:00"),
  description: "Dhamma cd tp 27,30,32", debitAmount: 18336000, creditAmount: 0,
  outflowType: "DONATION", campaign: null, allocations: [],
};

test("matches the three receipts for the unassigned bank debit", () => {
  const split = expenseSuggestion("TECHCOMBANK", row);
  assert.deepEqual(split?.map(item => [item.code,item.amount]), [["TP27",11611000],["TP30",3478000],["TP32",3247000]]);
  assert.equal(split?.reduce((sum,item)=>sum+item.amount,0), row.debitAmount);
});

test("no prefill for other entries, refunds or existing assignments", () => {
  assert.equal(expenseSuggestion("MBBANK", row), undefined);
  for (const change of [{detail:"other"},{campaign:{}},{allocations:[{}]},{outflowType:"REFUND"},{debitAmount:1},{transactionDate:new Date(0)}]) {
    assert.equal(expenseSuggestion("TECHCOMBANK",{...row,...change}), undefined);
  }
});
