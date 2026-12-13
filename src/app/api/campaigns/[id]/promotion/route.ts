import { invalidatePublicCampaignCache } from "@/lib/public-campaign";
import { NextResponse } from "next/server";
import { apiError } from "@/lib/api";
import { getPrisma } from "@/lib/prisma";
import { promotionContentSchema } from "@/lib/campaign-promotion";

type Context = { params: Promise<{ id: string }> };
export async function GET(_request: Request, context: Context) {
  try {
    const { id } = await context.params;
    const prisma = getPrisma();
    if (!await prisma.campaign.findUnique({where:{id},select:{id:true}})) return NextResponse.json({error:"Không tìm thấy thiện pháp."},{status:404});
    const promotion = await prisma.campaignPromotion.findUnique({
      where:{campaignId:id}, select:{content:true, posterName:true, updatedAt:true},
    });
    return NextResponse.json({content:promotion?.content ?? [], posterName:promotion?.posterName ?? null, updatedAt:promotion?.updatedAt.toISOString() ?? null}, {headers:{"Cache-Control":"private, no-store"}});
  } catch(error) { return apiError(error); }
}
export async function PUT(request: Request, context: Context) {
  try {
    const { id } = await context.params;
    const { content } = await request.json();
    const runs = promotionContentSchema.parse(content);
    const prisma = getPrisma();
    const campaign = await prisma.campaign.findUnique({where:{id},select:{code:true}});
    if (!campaign) return NextResponse.json({error:"Không tìm thấy thiện pháp."},{status:404});
    await prisma.campaignPromotion.upsert({where:{campaignId:id}, create:{campaignId:id,content:runs}, update:{content:runs}});
    invalidatePublicCampaignCache([campaign.code]);
    return NextResponse.json({ok:true});
  } catch(error) { return apiError(error); }
}
