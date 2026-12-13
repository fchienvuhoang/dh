import assert from "node:assert/strict";
import { test } from "node:test";
import { publicPromotion, promotionContentSchema, promotionText, promotionRuns, promotionZaloText } from "./campaign-promotion";

test("save, reload and copy preserve blank lines and trailing breaks", () => {
  const text = "\n🙏 TP29\n\n\n🌾 500 kg\n- Ngân hàng\n- Số tài khoản\n\n";
  const old = [{text:"\n🙏 ",bold:true},{text:text.slice(4).replaceAll("\n","\r\n")}];
  const saved = JSON.stringify(promotionRuns(promotionText(old)));
  const loaded = promotionContentSchema.parse(JSON.parse(saved));
  assert.deepEqual(loaded, [{text}]);
  assert.equal(promotionText(loaded), text);
  assert.equal(promotionZaloText(loaded), text);
  assert.deepEqual(promotionRuns(""), []);
});

test("long paragraphs keep emoji intact across storage chunks", () => {
  const text = "a".repeat(29999) + "🙏\n\nTP29";
  const runs = promotionContentSchema.parse(promotionRuns(text));
  assert.equal(runs[1].text, "🙏\n\nTP29");
  assert.equal(promotionText(runs), text);
});

test("rejects unsafe style values and oversized content", () => {
  assert.equal(promotionContentSchema.safeParse([{text:"test",color:'red; background:url(https://invalid.example)'}]).success,false);
  assert.equal(promotionContentSchema.safeParse(Array.from({length:4},()=>({text:"a".repeat(30000)}))).success,false);
  assert.deepEqual(promotionContentSchema.parse([{text:"Poster",bold:true,unexpected:"discard"}]),[{text:"Poster",bold:true}]);
});

test("Zalo copy keeps paragraph breaks and removes Markdown from TP29", () => {
  const runs = [{text:"🙏 **TP29**\\\r\n\\\r\n🌾 "}, {text:"500 kg",bold:true}, {text:"\\\nTP29 – [Họ tên] – [SĐT]"}];
  assert.equal(promotionZaloText(runs), "🙏 TP29\n\n🌾 500 kg\nTP29 – [Họ tên] – [SĐT]");
});

test("public appeal retains paragraphs and only offers an unambiguous account", () => {
  const text = "🙏 TP29\n\n- Số tài khoản: **0012345678**\n- Nội dung chuyển khoản: TP29 @All";
  assert.deepEqual(publicPromotion([{text}]), {
    text: "🙏 TP29\n\n- Số tài khoản: 0012345678\n- Nội dung chuyển khoản: TP29", account: "0012345678",
  });
  assert.equal(publicPromotion([{text:text+"\nSTK: 123456789"}])?.account, null);
  assert.equal(publicPromotion([{text:"  "}]), null);
  assert.equal(publicPromotion(undefined), null);
});
