import { z } from "zod";

export const promotionColor = /^(#[\da-f]{3,8}|rgb\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*\))$/i;
export const promotionRunSchema = z.object({
  text: z.string().max(30000),
  bold: z.boolean().optional(),
  italic: z.boolean().optional(),
  underline: z.boolean().optional(),
  color: z.string().regex(promotionColor).optional(),
});
export const promotionContentSchema = z.array(promotionRunSchema).max(5000)
  .refine((runs) => runs.reduce((sum, run) => sum + run.text.length, 0) <= 100000, "Nội dung quá dài.");
export type PromotionRun = z.infer<typeof promotionRunSchema>;

export function promotionText(runs: PromotionRun[]) {
  return runs.map(run => run.text).join("").replace(/\r\n?/g, "\n");
}

export function promotionRuns(text: string): PromotionRun[] {
  const runs: PromotionRun[] = [];
  for (let start = 0; start < text.length;) {
    let end = Math.min(start + 30000, text.length);
    // Keep emoji intact across storage chunks.
    if (end < text.length && /[\uD800-\uDBFF]/.test(text[end - 1])) end--;
    runs.push({text: text.slice(start, end)});
    start = end;
  }
  return runs;
}

export function promotionZaloText(runs: PromotionRun[]) {
  return promotionText(runs)
    .replace(/\\[ \t]*(?=\n|$)/g, "")
    .replace(/\*\*([^*\n]+)\*\*/g, "$1");
}

export function publicPromotion(content: unknown) {
  const parsed = promotionContentSchema.safeParse(content);
  if (!parsed.success) return null;
  const text = promotionZaloText(parsed.data).replace(/\s+@All\s*$/i, "").trim();
  if (!text) return null;
  const accounts = text.split("\n").map(line =>
    line.match(/^\s*(?:[-•🔸]|🏦)?\s*(?:Số tài khoản|STK)\s*:\s*([0-9]{6,24})\s*$/iu)?.[1]
  ).filter(Boolean);
  return { text, account: accounts.length === 1 ? accounts[0] : null };
}
