import { campaignEndDate, campaignEndDateSchema } from "@/lib/campaign-reception";
import { bankScope } from "@/lib/bank-scope";
import { NextResponse } from "next/server";
import { z } from "zod";
import { apiError } from "@/lib/api";
import { getPrisma } from "@/lib/prisma";
import { makeCampaignCode, normalizeTransferText } from "@/lib/text";
import {
  invalidatePublicCampaignCache,
  invalidatePublicCampaignListCache,
  warmPublicCampaignCaches,
  warmPublicCampaignListCache,
} from "@/lib/public-campaign";

const campaignSchema = z.object({
  bank: z.enum(["TECHCOMBANK", "MBBANK"]).default("TECHCOMBANK"),
  code: z.string().min(1),
  name: z.string().min(1),
  description: z.string().optional().nullable(),
  endDate: campaignEndDateSchema,
  status: z.enum(["ACTIVE", "PAUSED", "COMPLETED"]).default("ACTIVE"),
  keywords: z.array(z.string().min(1)).default([]),
});

export async function GET(request: Request) {
  try {
    const prisma = getPrisma();
    const campaigns = await prisma.campaign.findMany({
      where: { bankName: bankScope(new URL(request.url).searchParams.get("bank")) },
      include: {
        keywords: {
          orderBy: { createdAt: "asc" },
        },
      },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    });

    return NextResponse.json(campaigns);
  } catch (error) {
    return apiError(error);
  }
}

export async function POST(request: Request) {
  try {
    const body = campaignSchema.parse(await request.json());
    const prisma = getPrisma();
    const code = makeCampaignCode(body.code);
    const keywords = uniqueKeywords([body.code, ...body.keywords]);

    const campaign = await prisma.campaign.create({
      data: {
        bankName: body.bank,
        code,
        name: body.name.trim(),
        description: body.description?.trim() || null,
        status: body.status,
        endDate: campaignEndDate(body.endDate),
        keywords: {
          createMany: {
            data: keywords.map((keyword) => ({
              keyword,
              normalizedKeyword: normalizeTransferText(keyword),
              active: body.status !== "COMPLETED",
            })),
            skipDuplicates: true,
          },
        },
      },
      include: {
        keywords: true,
      },
    });
    const affectedCodes = invalidatePublicCampaignCache([campaign.code]);
    invalidatePublicCampaignListCache();
    await Promise.all([
      warmPublicCampaignCaches(affectedCodes),
      warmPublicCampaignListCache(),
    ]);

    return NextResponse.json(campaign, { status: 201 });
  } catch (error) {
    return apiError(error);
  }
}

function uniqueKeywords(keywords: string[]) {
  const seen = new Set<string>();
  return keywords
    .map((keyword) => keyword.trim())
    .filter((keyword) => {
      const normalized = normalizeTransferText(keyword);
      if (!normalized || seen.has(normalized)) {
        return false;
      }
      seen.add(normalized);
      return true;
    });
}
