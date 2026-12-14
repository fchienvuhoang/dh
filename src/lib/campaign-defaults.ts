export function nextCampaignDefaults(campaigns: readonly { code: string }[]) {
  const largest = campaigns.reduce((maximum, campaign) => {
    const match = /^tp(\d+)$/i.exec(campaign.code.trim());
    const number = match ? Number(match[1]) : 0;
    return Number.isSafeInteger(number) ? Math.max(maximum, number) : maximum;
  }, 0);
  const number = largest + 1;
  return {
    code: `TP${number}`,
    keywords: `thien phap ${number}\nthien phap tp${number}`,
  };
}
