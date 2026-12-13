import assert from "node:assert/strict";
import { test } from "node:test";
import type { CampaignSummary } from "./dashboard";
import { buildCampaignStatement, buildCombinedCampaignStatement, selectedStatementCampaigns } from "./campaign-statement";

function campaign(code: string, status: CampaignSummary["status"] = "ACTIVE"): CampaignSummary {
  return { id: code, code, name: `Thiện pháp ${code}`, description: null, status, income: 123456, debit: 100, expenses: 100, refunds: 0, balance: 123356, transactionCount: 2, keywords: [] };
}

test("combines exactly the selected campaigns, with a single greeting and blessing", () => {
  const campaigns = [campaign("tp01"), campaign("tp02"), campaign("tp03"), campaign("tp05", "PAUSED"), campaign("tp06", "COMPLETED")];
  const all = buildCombinedCampaignStatement(campaigns, campaigns.map((item) => item.id));
  assert.match(all, /của 5 thiện pháp/);
  for (const code of ["tp01", "tp02", "tp03"]) assert.ok(all.includes(`/tp/${code}`));
  const two = buildCombinedCampaignStatement(campaigns, ["tp01", "tp03", "tp03", "tp05", "tp06", "deleted"]);
  assert.match(two, /của 4 thiện pháp/);
  assert.ok(two.includes("1. TP01"));
  assert.ok(two.includes("2. TP03"));
  for (const code of ["tp02"]) assert.ok(!two.includes(code.toUpperCase()) && !two.includes(`/tp/${code}`));
  assert.equal(two.split("KÍNH CHÚC QUÝ VỊ").length - 1, 1);
  assert.equal(two.split("🌺 Sādhu! Sādhu! Sādhu!").length - 1, 1);
  assert.equal(buildCombinedCampaignStatement(campaigns, []), "");
  assert.equal(selectedStatementCampaigns(campaigns, ["tp03", "tp01"]).length, 2);
});

test("combined entries use a compact goods value and a bare public link, including TP04", () => {
  const text = buildCombinedCampaignStatement([campaign("tp04"), campaign("tp09")], ["tp04", "tp09"]);
  assert.equal(text.split("🌿 TVD hợp luật: 123.456").length - 1, 2);
  assert.doesNotMatch(text, /Tổng hùn phước|Chi tiết|CHI TIẾT|💰/);
  assert.ok(text.includes("🔎 https://dhamma.danasangha.org/tp/tp04"));
  assert.ok(text.includes("/tp/tp09"));
});

test("Metta statements use Metta public links and group name, independently of Dhamma", () => {
  const mb = { ...campaign("tp01"), bankName: "MBBANK" as const };
  const metta = buildCombinedCampaignStatement([mb], [mb.id]);
  assert.ok(metta.includes("https://metta.danasangha.org/tp/tp01"));
  assert.ok(metta.includes("Metta cập nhật sao kê"));
  assert.ok(!metta.includes("Dhamma Group"));
  const dhamma = buildCombinedCampaignStatement([campaign("tp01")], ["tp01"]);
  assert.ok(dhamma.includes("https://dhamma.danasangha.org/tp/tp01"));
});

test("compact goods value uses income without adding carryover", () => {
  const item = {...campaign("cdvatthuc"), bankName:"MBBANK" as const, openingBalance:100000, income:320000, expenses:0, balance:420000};
  const text=buildCombinedCampaignStatement([item],[item.id]);
  assert.match(text,/TVD hợp luật: 320\.000/);
  assert.doesNotMatch(text,/100\.000|420\.000|Số dư chuyển sang|Tịnh tài hiện tại/);
});

 test("combined entries show reception dates and explain TVD only once", () => {
  const items = [campaign("tp01"), {...campaign("tp02"), endDate: "2026-12-13T16:59:59.999Z"}, {...campaign("tp03"), endDate: "2026-12-12T16:59:59.999Z"}, campaign("tp04", "COMPLETED")];
  const text = buildCombinedCampaignStatement(items, items.map(item => item.id), new Date("2026-12-13T10:00:00Z"));
  assert.match(text, /THIỆN PHÁP TP01 \(Đang nhận\)/);
  assert.match(text, /THIỆN PHÁP TP02 \(Nhận đến hết ngày 13\/12\/2026\)/);
  assert.match(text, /THIỆN PHÁP TP03 \(Đã kết thúc\)/);
  assert.match(text, /THIỆN PHÁP TP04 \(Đã kết thúc\)/);
  assert.equal(text.split("ℹ️ TVD:").length - 1, 1);
});

test("preserves the approved statement line breaks without extra blank lines", () => {
  const first = {...campaign("tp26"), name:"Thiện pháp thứ nhất", income:26325999};
  const second = {...campaign("tp27"), name:"Thiện pháp thứ hai", income:6866000};
  const text = buildCombinedCampaignStatement([first, second], [first.id, second.id], new Date("2026-12-13T10:00:00Z"));
  const expected = `🙏 Buddhaṃ bhagavantaṃ abhivādemi.
Dhammaṃ namassāmi.
Saṅghaṃ namāmi.
Chúng con thành kính đảnh lễ Phật, Pháp, Tăng.

🏦 SAO KÊ TỔNG HỢP TP26 · TP27 · 13.12.2026

KÍNH CHÚC QUÝ VỊ AN VUI TRONG CHÁNH PHÁP.
🙏 Dhamma Group cập nhật sao kê của 2 thiện pháp:
ℹ️ TVD: tứ vật dụng hợp luật. Con số bên dưới thể hiện trị giá vật dụng.

1. TP26 — THIỆN PHÁP THỨ NHẤT (Đang nhận)
🌿 TVD hợp luật: 26.325.999 ₫
🔎 https://dhamma.danasangha.org/tp/tp26

2. TP27 — THIỆN PHÁP THỨ HAI (Đang nhận)
🌿 TVD hợp luật: 6.866.000 ₫
🔎 https://dhamma.danasangha.org/tp/tp27

🌺 Sādhu! Sādhu! Sādhu!
Lành thay! Lành thay! Lành thay!
🌺 Idaṃ me puññaṃ nibbānassa paccayo hotu.
Nguyện phước báu này của tôi là duyên lành đưa đến Niết-bàn.
🌺 Buddhasāsanaṃ ciraṃ tiṭṭhatu.
Nguyện Giáo pháp của Đức Phật trường tồn lâu dài.`;
  assert.equal(text, expected);
});

test("opens each standalone statement once and skips fragments", () => {
  for (const code of ["tp04","tp29"]) {
    const text = buildCampaignStatement(campaign(code));
    assert.ok(text.startsWith("🙏 Buddhaṃ bhagavantaṃ abhivādemi."));
    assert.equal(text.split("Saṅghaṃ namāmi.").length, 2);
    assert.ok(!buildCampaignStatement(campaign(code), [], true).includes("Saṅghaṃ namāmi."));
  }
});
