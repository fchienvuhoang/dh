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

const escapeHtml = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
export function promotionHtml(runs: PromotionRun[]) {
  return runs.map((run) => {
    const styles = [run.bold ? "font-weight:700" : "", run.italic ? "font-style:italic" : "", run.underline ? "text-decoration:underline" : "", run.color && promotionColor.test(run.color) ? `color:${run.color}` : ""].filter(Boolean).join(";");
    const span = `<span${styles ? ` style="${styles}"` : ""}>${escapeHtml(run.text).replace(/\n/g, "<br>")}</span>`;
    return run.bold ? `<strong>${span}</strong>` : span;
  }).join("");
}

// Read only text and supported inline formatting. Never save or render pasted HTML.
export function promotionRunsFromHtml(html: string): PromotionRun[] {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const result: PromotionRun[] = [];
  const push = (run: PromotionRun) => {
    const previous = result[result.length - 1];
    if (previous && previous.bold === run.bold && previous.italic === run.italic && previous.underline === run.underline && previous.color === run.color) previous.text += run.text;
    else result.push(run);
  };
  const newline = () => { if (result.length && !result[result.length - 1].text.endsWith("\n")) push({text:"\n"}); };
  function visit(node: Node, format: Omit<PromotionRun, "text">) {
    if (node.nodeType === Node.TEXT_NODE) { if (node.textContent) push({...format, text:node.textContent}); return; }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const el = node as HTMLElement;
    if (["SCRIPT", "STYLE", "IFRAME", "OBJECT", "IMG", "SVG", "TEMPLATE"].includes(el.tagName)) return;
    if (el.tagName === "BR") { push({...format, text:"\n"}); return; }
    const block = ["P", "DIV", "LI", "H1", "H2", "H3", "BLOCKQUOTE"].includes(el.tagName);
    if (block) newline();
    const next = {...format};
    if (["B", "STRONG"].includes(el.tagName) || /^(bold|[6-9]00)$/.test(el.style.fontWeight)) next.bold = true;
    if (el.style.fontWeight === "normal" || el.style.fontWeight === "400") delete next.bold;
    if (["I", "EM"].includes(el.tagName) || el.style.fontStyle === "italic") next.italic = true;
    if (el.style.fontStyle === "normal") delete next.italic;
    if (el.tagName === "U" || el.style.textDecoration.includes("underline")) next.underline = true;
    const color = el.style.color || (el.tagName === "FONT" ? el.getAttribute("color") : null);
    if (color && promotionColor.test(color)) next.color = color;
    Array.from(el.childNodes).forEach(child => visit(child, next));
    if (block) newline();
  }
  Array.from(doc.body.childNodes).forEach(node => visit(node, {}));
  if (result.length) result[result.length - 1].text = result[result.length - 1].text.replace(/\n$/, "");
  return promotionContentSchema.parse(result.filter(run => run.text));
}

export function promotionZaloText(runs: PromotionRun[]) {
  return runs.map(run => run.text).join("")
    .replace(/\r\n?/g, "\n")
    .replace(/\\[ \t]*(?=\n|$)/g, "")
    .replace(/\*\*([^*\n]+)\*\*/g, "$1");
}
