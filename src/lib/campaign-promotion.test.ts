import assert from "node:assert/strict";
import { test } from "node:test";
import { promotionContentSchema, promotionHtml } from "./campaign-promotion";

test("retains formatting and escapes content when preparing clipboard HTML", () => {
  const content = [{text:'Kính mời\nhùn phước <script>alert("x")</script>',bold:true,color:"#9f1239",italic:true,underline:true}];
  const html = promotionHtml(promotionContentSchema.parse(content));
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
