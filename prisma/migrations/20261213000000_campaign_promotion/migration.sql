CREATE TABLE "CampaignPromotion" (
  "campaignId" TEXT NOT NULL,
  "content" JSONB NOT NULL DEFAULT '[]',
  "posterData" BYTEA,
  "posterMimeType" TEXT,
  "posterName" TEXT,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "CampaignPromotion_pkey" PRIMARY KEY ("campaignId"),
  CONSTRAINT "CampaignPromotion_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
