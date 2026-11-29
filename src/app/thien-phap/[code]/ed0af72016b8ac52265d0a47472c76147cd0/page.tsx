import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { PublicCampaignView } from "@/components/public-campaign-view";
import { publicBankForHost } from "@/lib/bank-scope";
import { getCachedPublicCampaignData, getCachedPublicCampaignMeta } from "@/lib/public-campaign";

type Props = { params: Promise<{ code: string }> };
export const dynamic = "force-dynamic";
export const revalidate = 60;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const bank = publicBankForHost((await headers()).get("host"));
  const data = await getCachedPublicCampaignMeta((await params).code, bank);
  if (!data || data.bankName !== bank) notFound();
  return {
    title: `Thu chi · ${data.name}`,
    description: `Theo dõi thu, chi và quỹ hiện còn của thiện pháp ${data.code}.`,
    robots: { index: false, follow: false },
  };
}

export default async function CampaignAccountingPage({ params }: Props) {
  const bank = publicBankForHost((await headers()).get("host"));
  const data = await getCachedPublicCampaignData((await params).code, bank);
  if (!data || data.bankName !== bank) notFound();
  return <PublicCampaignView data={data} showAccounting />;
}
