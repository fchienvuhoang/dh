import { statementOpening } from "./statement-opening";
import { campaignReceptionLabel } from "@/lib/campaign-reception";
import { publicBankOrigin } from "@/lib/bank-scope";
import type { CampaignSummary } from "@/lib/dashboard";
import { normalizeTransferText } from "@/lib/text";

type StatementExpense = { transactionDate: string; description: string; amount: number };


const statementGreeting = "KÍNH CHÚC QUÝ VỊ AN VUI TRONG CHÁNH PHÁP.";
const statementBlessings = [
  "🌺 Sādhu! Sādhu! Sādhu!",
  "Lành thay! Lành thay! Lành thay!",
  "🌺 Idaṃ me puññaṃ nibbānassa paccayo hotu.",
  "Nguyện phước báu này của tôi là duyên lành đưa đến Niết-bàn.",
  "🌺 Buddhasāsanaṃ ciraṃ tiṭṭhatu.",
  "Nguyện Giáo pháp của Đức Phật trường tồn lâu dài.",
];

export function buildCampaignStatement(campaign: CampaignSummary, expenses: StatementExpense[] = [], bodyOnly = false) {
  const date = vietnamDate(new Date());
  const code = campaign.code.toLocaleUpperCase("vi-VN");
  const name = campaign.name.trim().replace(/[.。]+$/, "").toLocaleUpperCase("vi-VN");
  const publicUrl = `${publicBankOrigin(campaign.bankName)}${publicCampaignPath(campaign.code)}`;

  if (campaign.bankName !== "MBBANK" && campaign.code.toLocaleLowerCase("vi-VN") === "tp04") {
    return [
      ...(!bodyOnly ? [statementOpening, "", `🏦 SAO KÊ ${code} · ${date}`, `🌺 ${name}`, ""] : []),
      `💰 Tổng hùn phước: ${money(campaign.income)}`,
      `💝 Tổng cúng dường: ${money(campaign.expenses)}`,
      `🌿 Tịnh tài hiện tại: ${money(campaign.balance)}`,
      "",
      `CHI TIẾT ${String(expenses.length).padStart(2, "0")} KHOẢN CÚNG DƯỜNG`,
      ...expenses.map((expense, index) =>
        `${index + 1}. ${shortVietnamDate(expense.transactionDate)} · ${money(expense.amount)} – ${formatTp04ExpenseDescription(expense.description)}`,
      ),
      `🔎 Chi tiết: ${publicUrl}`,
      ...(!bodyOnly ? ["", ...statementBlessings] : []),
    ].join("\n");
  }

  return [
    ...(!bodyOnly ? [
      statementOpening, "",
      `🏦 SAO KÊ ${code} · ${date}`,
      `🙏 ${campaign.bankName === "MBBANK" ? "Metta" : "Dhamma Group"} · ${name}`, "",
    ] : []),
    ...((campaign.openingBalance ?? 0) > 0 ? [`🌿 Số dư chuyển sang: ${money(campaign.openingBalance!)}`] : []),
    `💰 Tổng hùn phước: ${money(campaign.income)}`,
    ...((campaign.openingBalance ?? 0) > 0 ? [`🌿 Tịnh tài hiện tại: ${money(campaign.balance)}`] : []),
    `🔎 Chi tiết: ${publicUrl}`,
    ...(!bodyOnly ? ["", ...statementBlessings] : []),
  ].join("\n");
}

export function formatTp04ExpenseDescription(description: string) {
  const normalized = normalizeTransferText(description);
  const knownDescriptions: Array<[string[], string]> = [
    [["50 hop dao lam", "myanmar"], "Cúng dường 50 hộp dao lam tới chư Tăng Myanmar."],
    [["dat bat 2000 vi", "pol"], "Cúng dường đặt bát 2.000 vị tại POL."],
    [["vt pa auk", "pausi"], "Cúng dường vật thực Pa-Auk, POL Pa-Auk Pausi."],
    [["mahavihara", "m obi"], "Cúng dường Kathina Mahāvihāra Hmawbi."],
    [["mawlamyine"], "Cúng dường Kathina Pa-Auk Mawlamyine."],
    [["ntt14"], "Cúng dường Kathina chùa Ngài Tam Tạng 14."],
    [["jatila"], "Cúng dường Kathina chùa Ngài Jatila."],
    [["dhamma gone"], "Cúng dường lễ dâng y Kathina Pa-Auk Dhamma Gone."],
    [["01 bo y", "kathina pol"], "Cúng dường 01 bộ y Kathina POL."],
  ];
  const known = knownDescriptions.find(([keywords]) =>
    keywords.every((keyword) => normalized.includes(keyword)),
  );
  if (known) return known[1];

  const cleaned = description
    .replace(/\btp04\b/gi, "")
    .replace(/\b(?:nh[oó]m\s+)?dhamma(?:\s+group)?(?:\s+vn)?\b/gi, "")
    .replace(/\bcd\b/i, "Cúng dường")
    .replace(/\s*[-–—]\s*/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[.。]+$/, "");
  return `${cleaned || "Khoản cúng dường"}.`;
}

function vietnamDate(date: Date) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Ho_Chi_Minh",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).formatToParts(date);
  const value = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value ?? "";
  return `${value("day")}.${value("month")}.${value("year")}`;
}

export function shortVietnamDate(value: string) {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Ho_Chi_Minh",
    day: "2-digit",
    month: "2-digit",
  }).format(new Date(value));
}

function publicCampaignPath(code: string) {
  return `/tp/${encodeURIComponent(code)}`;
}

function money(value: number) {
  return new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND", maximumFractionDigits: 0 }).format(value || 0);
}

export function selectedStatementCampaigns(campaigns: CampaignSummary[], ids: string[]) {
  const selectedIds = new Set(ids);
  return campaigns.filter((campaign) => selectedIds.has(campaign.id))
    .sort((a, b) => a.code.localeCompare(b.code, "vi"));
}

export function buildCombinedCampaignStatement(campaigns: CampaignSummary[], ids: string[], now = new Date()) {
  const selected = selectedStatementCampaigns(campaigns, ids);
  if (!selected.length) return "";
  return [
    statementOpening, "",
    `🏦 SAO KÊ TỔNG HỢP ${selected.map((campaign) => campaign.code.toLocaleUpperCase("vi-VN")).join(" · ")} · ${vietnamDate(now)}`,
    "", statementGreeting,
    `🙏 ${selected[0].bankName === "MBBANK" ? "Metta" : "Dhamma Group"} cập nhật sao kê của ${selected.length} thiện pháp:`,
    "ℹ️ TVD: tứ vật dụng hợp luật. Con số bên dưới thể hiện trị giá vật dụng.", "",
    ...selected.flatMap((campaign, index) => [
      `${index + 1}. ${campaign.code.toLocaleUpperCase("vi-VN")} — ${campaign.name.trim().toLocaleUpperCase("vi-VN")} (${campaignReceptionLabel(campaign, now)})`,
      `🌿 TVD hợp luật: ${money(campaign.income)}`,
      `🔎 ${publicBankOrigin(campaign.bankName)}${publicCampaignPath(campaign.code)}`, "",
    ]),
    ...statementBlessings,
  ].join("\n");
}
