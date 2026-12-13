import assert from "node:assert/strict";
import { test } from "node:test";
import { promotionContentSchema, promotionHtml, promotionZaloText } from "./campaign-promotion";

test("retains formatting and escapes content when preparing clipboard HTML", () => {
  const content = [{text:'Kính mời\nhùn phước <script>alert("x")</script>',bold:true,color:"#9f1239",italic:true,underline:true}];
  const html = promotionHtml(promotionContentSchema.parse(content));
  assert.match(html,/<strong>/);
  assert.match(html,/font-weight:700/);
  assert.match(html,/color:#9f1239/);
  assert.match(html,/font-style:italic/);
  assert.match(html,/text-decoration:underline/);
  assert.match(html,/Kính mời<br>hùn phước/);
  assert.doesNotMatch(html,/<script>/);
  assert.match(html,/&lt;script&gt;/);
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
