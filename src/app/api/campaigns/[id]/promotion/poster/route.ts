import { NextResponse } from "next/server";
import { apiError } from "@/lib/api";
import { getPrisma } from "@/lib/prisma";

type Context = { params: Promise<{ id: string }> };
export async function GET(_request: Request, context: Context) {
  try {
    const { id } = await context.params;
    const poster = await getPrisma().campaignPromotion.findUnique({where:{campaignId:id},select:{posterData:true,posterMimeType:true}});
    if (!poster?.posterData || !poster.posterMimeType) return new Response("Không tìm thấy poster.",{status:404});
    return new Response(new Uint8Array(poster.posterData),{headers:{"Content-Type":poster.posterMimeType,"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff","Content-Security-Policy":"default-src 'none'; sandbox"}});
  } catch(error) { return apiError(error); }
}
export async function POST(request: Request, context: Context) {
  try {
    const { id } = await context.params;
    const file = (await request.formData()).get("file");
    if (!(file instanceof File) || !["image/png","image/jpeg","image/webp"].includes(file.type)) return NextResponse.json({error:"Chọn poster PNG, JPG hoặc WebP."},{status:400});
    if (!file.size || file.size > 4 * 1024 * 1024) return NextResponse.json({error:"Poster tối đa 4 MB."},{status:413});
    const bytes = new Uint8Array(await file.arrayBuffer());
    const png = bytes[0] === 137 && bytes[1] === 80 && bytes[2] === 78 && bytes[3] === 71;
    const jpeg = bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
    const webp = new TextDecoder().decode(bytes.slice(0,4)) === "RIFF" && new TextDecoder().decode(bytes.slice(8,12)) === "WEBP";
    if (!(file.type === "image/png" && png || file.type === "image/jpeg" && jpeg || file.type === "image/webp" && webp)) return NextResponse.json({error:"File poster không phải ảnh hợp lệ."},{status:400});
    const prisma = getPrisma();
    if (!await prisma.campaign.findUnique({where:{id},select:{id:true}})) return NextResponse.json({error:"Không tìm thấy thiện pháp."},{status:404});
    const data = {posterData:bytes,posterMimeType:file.type,posterName:file.name.slice(0,255)};
    await prisma.campaignPromotion.upsert({where:{campaignId:id},create:{campaignId:id,...data},update:data});
    return NextResponse.json({posterName:data.posterName});
  } catch(error) { return apiError(error); }
}
export async function DELETE(_request: Request, context: Context) {
  try {
    const { id } = await context.params;
    await getPrisma().campaignPromotion.updateMany({where:{campaignId:id}, data:{posterData:null,posterMimeType:null,posterName:null}});
    return NextResponse.json({ok:true});
  } catch(error) { return apiError(error); }
}
