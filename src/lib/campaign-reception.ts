import { z } from "zod";

// A configured date includes the entire day in Vietnam (UTC+7).
export const campaignEndDateSchema = z.iso.date().nullable().optional();

export function campaignEndDate(value: string | null | undefined) {
  return value ? new Date(`${value}T23:59:59.999+07:00`) : null;
}

export function campaignEndDateInput(value: string | null | undefined) {
  if (!value) return "";
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Ho_Chi_Minh", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(new Date(value));
  const part = (type: string) => parts.find((item) => item.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

export function campaignReceptionLabel(campaign: { status: "ACTIVE" | "PAUSED" | "COMPLETED"; endDate?: string | null }, now = new Date()) {
  const deadline = campaign.endDate ? new Date(campaign.endDate) : null;
  if (campaign.status === "COMPLETED" || (deadline && now > deadline)) return "Đã kết thúc";
  if (campaign.status === "PAUSED") return "Tạm dừng nhận";
  if (deadline) {
    const date = new Intl.DateTimeFormat("vi-VN", {
      timeZone: "Asia/Ho_Chi_Minh", day: "2-digit", month: "2-digit", year: "numeric",
    }).format(deadline);
    return `Nhận đến hết ngày ${date}`;
  }
  return "Đang nhận";
}

export function campaignStopNotice({code, name}: {code: string; name: string}) {
  return [
    `🙏 THÔNG BÁO DỪNG NHẬN HÙN PHƯỚC – ${code.trim().toUpperCase()}`,
    name.trim(),
    "",
    "Kính thưa quý thí chủ!",
    "",
    "Thiện pháp này đã dừng nhận hùn phước. Chúng con xin phép không nhận thêm để tổng kết và chuyển tứ vật dụng hợp luật đến nơi cúng dường.",
    "",
    "Kính mong quý thí chủ hoan hỷ không chuyển khoản thêm cho thiện pháp này.",
    "",
    "Chúng con thành kính tri ân và tùy hỷ phước thiện của quý vị!",
    "🙏 Sādhu! Sādhu! Sādhu!",
  ].join("\n");
}
