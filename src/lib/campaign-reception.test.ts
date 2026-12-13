import assert from "node:assert/strict";
import { test } from "node:test";
import { campaignEndDate, campaignEndDateInput, campaignEndDateSchema, campaignReceptionLabel, campaignStopNotice } from "./campaign-reception";

test("date configuration validates calendar dates and round trips Vietnam end of day", () => {
  assert.equal(campaignEndDateSchema.safeParse("2026-02-30").success, false);
  assert.equal(campaignEndDateSchema.safeParse("13/12/2026").success, false);
  assert.equal(campaignEndDateSchema.safeParse(null).success, true);
  const deadline = campaignEndDate("2026-12-13")!;
  assert.equal(deadline.toISOString(), "2026-12-13T16:59:59.999Z");
  assert.equal(campaignEndDateInput(deadline.toISOString()), "2026-12-13");
  assert.equal(campaignEndDate(null), null);
});

test("accepts donations through the configured day and ends at Vietnam midnight", () => {
  const item = {status: "ACTIVE" as const, endDate: campaignEndDate("2026-12-13")!.toISOString()};
  assert.equal(campaignReceptionLabel(item, new Date("2026-12-13T16:59:59.999Z")), "Nhận đến hết ngày 13/12/2026");
  assert.equal(campaignReceptionLabel(item, new Date("2026-12-13T17:00:00Z")), "Đã kết thúc");
  assert.equal(campaignReceptionLabel({status:"ACTIVE"}), "Đang nhận");
  assert.equal(campaignReceptionLabel({status:"PAUSED"}), "Tạm dừng nhận");
  assert.equal(campaignReceptionLabel({...item,status:"COMPLETED"}, new Date("2026-12-12T00:00:00Z")), "Đã kết thúc");
});

test("stop notice uses the selected campaign without changing its status", () => {
  const campaign = {code:"tp29", name:"Cúng dường gạo", status:"ACTIVE"};
  const notice = campaignStopNotice(campaign);
  assert.ok(notice.includes("TP29\nCúng dường gạo"));
  assert.ok(notice.includes("chuyển tứ vật dụng hợp luật"));
  assert.equal(campaign.status, "ACTIVE");
});
