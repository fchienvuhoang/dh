import { headers } from "next/headers";
import { publicBankForHost } from "@/lib/bank-scope";
import type { Metadata } from "next";
import { ArrowDown, ArrowUpRight, HeartHandshake, Sprout } from "lucide-react";
import Link from "next/link";
import { TransferSyntax } from "@/components/transfer-syntax";
import { PublicPageNav, PublicPageFooter } from "@/components/public-page-chrome";
import { getCachedActivePublicCampaigns } from "@/lib/public-campaign";

export const metadata: Metadata = {
  title: "Các thiện pháp đang thực hiện",
  description: "Danh sách các thiện pháp đang được nhóm thực hiện.",
};

export default async function ActiveCampaignsPage() {
  const bank = publicBankForHost((await headers()).get("host"));
  const isMetta = bank === "MBBANK";
  const campaigns = await getCachedActivePublicCampaigns(bank);

  return (
    <div className={`public-site public-directory ${isMetta ? "metta-public" : "dhamma-public"}`}>
      <PublicPageNav isMetta={isMetta} />
      <header className="public-directory-hero">
        <div className="public-directory-intro">
          <p className="public-eyebrow"><Sprout size={16} /> THIỆN TÂM KẾT NỐI</p>
          <h1>Cùng gieo những<br /><em>hạt giống an lành.</em></h1>
          <p>Mỗi sự phát tâm đều góp phần vun bồi điều tốt đẹp. Kính mời quý vị cùng đồng hành và theo dõi các thiện pháp đang thực hiện.</p>
          <a href="#campaigns" className="public-hero-link">Khám phá các thiện pháp <ArrowDown size={16} /></a>
        </div>
        <div className="public-directory-art" aria-hidden="true">
          <div className="public-art-orbit"><Sprout strokeWidth={0.8} /></div>
          <span>TỪ TÂM KHỞI NGUYỆN</span>
          <p>Cho đi bằng tâm lành.<br />Đón nhận bằng hoan hỷ.</p>
        </div>
      </header>
      <main id="campaigns" className="public-directory-main">
        <div className="public-section-heading">
          <div><p className="public-eyebrow">CÙNG NHAU VUN BỒI</p><h2>Các thiện pháp đang thực hiện</h2></div>
          <span className="public-count">{campaigns.length.toLocaleString("vi-VN")} thiện pháp</span>
        </div>
        {campaigns.length > 0 ? (
          <section className="public-campaign-grid" aria-label="Các thiện pháp đang thực hiện">
            {campaigns.map((campaign, index) => (
              <article key={campaign.code} className="public-campaign-tile">
                <div className="public-tile-top"><span className="public-tile-number">{String(index + 1).padStart(2, "0")}</span><span className="public-active-badge"><span />Đang thực hiện</span></div>
                <h3>{campaign.name}</h3>
                {campaign.description ? <p className="public-tile-description">{campaign.description}</p> : null}
                <div className="public-tile-bottom">
                  <TransferSyntax code={campaign.code} />
                  <Link href={`/thien-phap/${encodeURIComponent(campaign.code)}`} className="public-tile-link">Xem chi tiết thiện pháp<ArrowUpRight size={18} /></Link>
                </div>
              </article>
            ))}
          </section>
        ) : (
          <section className="public-directory-empty"><HeartHandshake size={32} strokeWidth={1.2} /><h2>Những duyên lành đang được ươm mầm</h2><p>Hiện chưa có thiện pháp nào đang thực hiện. Kính mời quý vị quay lại sau.</p></section>
        )}
      </main>
      <PublicPageFooter isMetta={isMetta} />
    </div>
  );
}
