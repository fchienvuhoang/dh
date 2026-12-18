import { allocatedExpenses } from "./allocated-expenses";
import { activeBankTransactionWhere, getBankLedger, ledgerOpeningForCampaign } from "@/lib/bank-ledger";
import { type BankScope } from "@/lib/bank-scope";
import { revalidateTag, unstable_cache } from "next/cache";
import { PrismaClientKnownRequestError } from "@prisma/client/runtime/client";
import { decimalToNumber } from "@/lib/money";
import { getPrisma, withDatabaseReadRetry } from "@/lib/prisma";
import { redactPhoneNumbers } from "@/lib/privacy";
import { makeCampaignCode } from "@/lib/text";
import { TRANSFER_BILLS_ENABLED } from "@/lib/features";

const PUBLIC_CAMPAIGN_DATA_CACHE_VERSION = "campaign-split-expenses-v14";
const PUBLIC_CAMPAIGN_LIST_TAG = "public-campaign-list";

export type ActivePublicCampaign = {
  endDate: Date | string | null;
  code: string;
  name: string;
  description: string | null;
};

export type PublicCampaignData = {
  endDate?: string | null;
  bankName: string;
  openingBalance: number;
  trackingFrom: string | null;
  code: string;
  name: string;
  description: string | null;
  status: "ACTIVE" | "PAUSED" | "COMPLETED";
  income: number;
  expenses: number;
  refunds: number;
  balance: number;
  transactionCount: number;
  transactions: PublicCampaignTransaction[];
  bills: PublicCampaignBill[];
  donations: { id: string; title: string; amount: number; transactionDate: string }[];
};

export type PublicCampaignBill = {
  transactionId: string | null;
  title: string | null;
  id: string;
  originalName: string;
  createdAt: string;
};

export type PublicCampaignTransaction = {
  id: string;
  transactionDate: string;
  createdAt: string;
  statementRow: number | null;
  description: string;
  debitAmount: number;
  creditAmount: number;
  outflowType: "DONATION" | "REFUND";
  refundLinks: PublicRefundLink[];
};

export type PublicRefundLink = {
  amount: number;
  transactionDate: string;
  description: string;
};

export async function getPublicCampaignMeta(code: string, bank: BankScope = "TECHCOMBANK") {
  const prisma = getPrisma();
  const normalizedCode = makeCampaignCode(code);

  return withDatabaseReadRetry(() => prisma.campaign.findUnique({
    where: { bankName_code: { bankName: bank, code: normalizedCode } },
    select: {
      bankName: true,
      code: true,
      name: true,
      description: true,
    },
  }));
}

export async function getActivePublicCampaigns(bank: BankScope = "TECHCOMBANK"): Promise<ActivePublicCampaign[]> {
  const prisma = getPrisma();
  return withDatabaseReadRetry(() => prisma.campaign.findMany({
    where: { status: "ACTIVE", bankName: bank },
    // Filter expiry after reading the cached list.
    select: {
      endDate: true,
      code: true,
      name: true,
      description: true,
    },
    orderBy: { createdAt: "desc" },
  }));
}

export async function getCachedActivePublicCampaigns(bank: BankScope = "TECHCOMBANK") {
  const rows = await unstable_cache(() => getActivePublicCampaigns(bank), ["active-public-campaigns-bank-v4", bank], {
    revalidate: false,
    tags: [PUBLIC_CAMPAIGN_LIST_TAG],
  })();
  return rows.filter(row => !row.endDate || new Date(row.endDate).getTime() >= Date.now());
}

export function invalidatePublicCampaignListCache() {
  revalidateTag(PUBLIC_CAMPAIGN_LIST_TAG, { expire: 0 });
}

export async function warmPublicCampaignListCache() {
  await getCachedActivePublicCampaigns();
}

function publicCampaignTag(code: string) {
  return `public-campaign:${makeCampaignCode(code)}`;
}

export function getCachedPublicCampaignMeta(code: string, bank: BankScope = "TECHCOMBANK") {
  const normalizedCode = makeCampaignCode(code);
  return unstable_cache(
    () => getPublicCampaignMeta(normalizedCode, bank),
    ["public-campaign-meta-bank-v2", bank, normalizedCode],
    { revalidate: false, tags: [publicCampaignTag(normalizedCode)] },
  )();
}

export function getPublicCampaignData(code: string, bank: BankScope = "TECHCOMBANK"): Promise<PublicCampaignData | null> {
  return withDatabaseReadRetry(() => loadPublicCampaignData(code, bank));
}

async function loadPublicCampaignBills(campaignId: string) {
  try {
    return await getPrisma().campaignBill.findMany({
      where: { campaignId, OR: [{ transactionId: null }, { transaction: { campaignId, outflowType: "DONATION", debitAmount: { gt: 0 } } }] },
      select: { id: true, originalName: true, createdAt: true, transactionId: true, title: true },
      orderBy: { createdAt: "desc" },
    });
  } catch (error) {
    // During a rollout, the optional bill table may not have been migrated yet.
    // Keep the financial report available; other database errors must still surface.
    if (error instanceof PrismaClientKnownRequestError && error.code === "P2021" &&
        error.meta?.modelName === "CampaignBill") {
      console.warn("Public campaign bills unavailable: apply the CampaignBill migration.");
      return [];
    }
    throw error;
  }
}

async function loadPublicCampaignData(code: string, bank: BankScope): Promise<PublicCampaignData | null> {
  const prisma = getPrisma();
  const normalizedCode = makeCampaignCode(code);
  const campaign = await prisma.campaign.findUnique({
    where: { bankName_code: { bankName: bank, code: normalizedCode } },
    select: {
      id: true,
      bankName: true,
      code: true,
      name: true,
      description: true,
      status: true,
      endDate: true,
    },
  });

  if (!campaign) {
    return null;
  }

  const ledger = await getBankLedger(bank);
  const bankWhere = await activeBankTransactionWhere(bank);
  const openingBalance = ledgerOpeningForCampaign(ledger, campaign.id);
  const [transactionSums, refundSums, allocationSums, transactions, allocations, bills, donations, splitExpenses] = await Promise.all([
    prisma.bankTransaction.aggregate({
      where: {
        ...bankWhere,
        campaignId: campaign.id,
        outflowType: "DONATION",
      },
      _sum: {
        creditAmount: true,
        debitAmount: true,
      },
      _count: true,
    }),
    prisma.bankTransaction.aggregate({
      where: { ...bankWhere, campaignId: campaign.id, outflowType: "REFUND" },
      _sum: { debitAmount: true },
      _count: true,
    }),
    prisma.transactionAllocation.aggregate({
      where: { campaignId: campaign.id, transaction: { ...bankWhere, creditAmount: {gt:0} } },
      _sum: { amount: true },
      _count: true,
    }),
    prisma.bankTransaction.findMany({
      where: {
        ...bankWhere,
        campaignId: campaign.id,
      },
      select: {
        id: true,
        transactionDate: true,
        createdAt: true,
        statementRow: true,
        description: true,
        debitAmount: true,
        creditAmount: true,
        outflowType: true,
        refundLinks: {
          where: { originalTransaction: bankWhere },
          select: {
            amount: true,
            originalTransaction: {
              select: { transactionDate: true, description: true },
            },
          },
          orderBy: { createdAt: "asc" },
        },
        receivedRefundLinks: {
          where: { refundTransaction: { ...bankWhere, campaignId: campaign.id } },
          select: {
            amount: true,
            refundTransaction: {
              select: { transactionDate: true, description: true },
            },
          },
          orderBy: { createdAt: "asc" },
        },
      },
      orderBy: [{ transactionDate: "desc" }, { createdAt: "desc" }, { statementRow: "desc" }],
      take: 1000,
    }),
    prisma.transactionAllocation.findMany({
      where: { campaignId: campaign.id, transaction: bankWhere },
      select: {
        id: true,
        amount: true,
        transaction: {
          select: {
            debitAmount: true,
            transactionDate: true,
            createdAt: true,
            statementRow: true,
            description: true,
            receivedRefundLinks: {
              where: { refundTransaction: { ...bankWhere, campaignId: campaign.id } },
              select: {
                amount: true,
                refundTransaction: {
                  select: { transactionDate: true, description: true },
                },
              },
              orderBy: { createdAt: "asc" },
            },
          },
        },
      },
      orderBy: { transaction: { transactionDate: "desc" } },
      take: 1000,
    }),
    TRANSFER_BILLS_ENABLED ? loadPublicCampaignBills(campaign.id) : Promise.resolve([]),
    prisma.bankTransaction.findMany({
      where: { ...bankWhere, campaignId: campaign.id, outflowType: "DONATION", debitAmount: { gt: 0 } },
      select: { id: true, description: true, debitAmount: true, transactionDate: true },
      orderBy: [{ transactionDate: "desc" }, { createdAt: "desc" }, { statementRow: "desc" }],
    }),
    allocatedExpenses(campaign.id, bankWhere),
  ]);

  const grossIncome =
    decimalToNumber(transactionSums._sum.creditAmount) +
    decimalToNumber(allocationSums._sum.amount);
  const expenses = decimalToNumber(transactionSums._sum.debitAmount) + splitExpenses.reduce((sum,row)=>sum+row.amount,0);
  const refunds = decimalToNumber(refundSums._sum.debitAmount);
  const income = grossIncome - refunds;
  const publicTransactions: PublicCampaignTransaction[] = [
    ...transactions.map((transaction) => ({
      id: transaction.id,
      transactionDate: transaction.transactionDate.toISOString(),
      createdAt: transaction.createdAt.toISOString(),
      statementRow: transaction.statementRow,
      description: redactPhoneNumbers(transaction.description),
      debitAmount: decimalToNumber(transaction.debitAmount),
      creditAmount: decimalToNumber(transaction.creditAmount),
      outflowType: transaction.outflowType,
      refundLinks: transaction.creditAmount.greaterThan(0)
        ? transaction.receivedRefundLinks.map((link) => ({
            amount: decimalToNumber(link.amount),
            transactionDate: link.refundTransaction.transactionDate.toISOString(),
            description: redactPhoneNumbers(link.refundTransaction.description),
          }))
        : transaction.refundLinks.map((link) => ({
            amount: decimalToNumber(link.amount),
            transactionDate: link.originalTransaction.transactionDate.toISOString(),
            description: redactPhoneNumbers(link.originalTransaction.description),
          })),
    })),
    ...allocations.map((allocation) => ({
      id: allocation.id,
      transactionDate: allocation.transaction.transactionDate.toISOString(),
      createdAt: allocation.transaction.createdAt.toISOString(),
      statementRow: allocation.transaction.statementRow,
      description: redactPhoneNumbers(allocation.transaction.description),
      debitAmount: Number(allocation.transaction.debitAmount) > 0 ? Number(allocation.amount) : 0,
      creditAmount: Number(allocation.transaction.debitAmount) > 0 ? 0 : Number(allocation.amount),
      outflowType: "DONATION" as const,
      refundLinks: allocation.transaction.receivedRefundLinks.map((link) => ({
        amount: decimalToNumber(link.amount),
        transactionDate: link.refundTransaction.transactionDate.toISOString(),
        description: redactPhoneNumbers(link.refundTransaction.description),
      })),
    })),
  ]
    .sort((left, right) => {
      const dateDifference =
        new Date(right.transactionDate).getTime() - new Date(left.transactionDate).getTime();
      if (dateDifference !== 0) return dateDifference;
      const createdDifference =
        new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime();
      if (createdDifference !== 0) return createdDifference;
      return (right.statementRow ?? 0) - (left.statementRow ?? 0);
    })
    .slice(0, 1000);

  return {
    bankName: campaign.bankName,
    openingBalance,
    trackingFrom: ledger?.trackingFrom.toISOString() ?? null,
    code: campaign.code,
    name: campaign.name,
    description: campaign.description,
    status: campaign.status,
    endDate: campaign.endDate?.toISOString() ?? null,
    income,
    expenses,
    refunds,
    balance: openingBalance + income - expenses,
    transactionCount: transactionSums._count + allocationSums._count + splitExpenses.length,
    transactions: publicTransactions,
    donations: [...donations.map((transaction) => ({
      id: transaction.id,
      title: redactPhoneNumbers(transaction.description),
      amount: decimalToNumber(transaction.debitAmount),
      transactionDate: transaction.transactionDate.toISOString(),
    })), ...splitExpenses.map(row => ({ ...row, title: row.description }))].sort((a,b)=>b.transactionDate.localeCompare(a.transactionDate)),
    bills: bills.map((bill) => ({
      transactionId: bill.transactionId,
      title: bill.title ? redactPhoneNumbers(bill.title) : null,
      id: bill.id,
      originalName: bill.originalName,
      createdAt: bill.createdAt.toISOString(),
    })),
  };
}

export async function getCachedPublicCampaignData(code: string, bank: BankScope = "TECHCOMBANK") {
  const normalizedCode = makeCampaignCode(code);
  const data = await unstable_cache(
    () => getPublicCampaignData(normalizedCode, bank),
    ["public-campaign-data", PUBLIC_CAMPAIGN_DATA_CACHE_VERSION, bank, normalizedCode],
    { revalidate: 60, tags: [publicCampaignTag(normalizedCode)] },
  )();
  if (data?.endDate && Date.now() > Date.parse(data.endDate)) {
    return { ...data, status: "COMPLETED" as const };
  }
  return data;
}

export function invalidatePublicCampaignCache(codes: Iterable<string | null | undefined>) {
  const normalizedCodes = new Set(
    [...codes].filter((code): code is string => Boolean(code)).map(makeCampaignCode),
  );

  for (const code of normalizedCodes) {
    revalidateTag(publicCampaignTag(code), { expire: 0 });
  }

  return [...normalizedCodes];
}

export async function warmPublicCampaignCaches(codes: Iterable<string>) {
  const normalizedCodes = [...new Set([...codes].map(makeCampaignCode))];
  // Imports can affect many campaigns. Warm them sequentially so refreshing the
  // public cache does not create a burst of database connections.
  for (const code of normalizedCodes) {
    for (const bank of ["TECHCOMBANK", "MBBANK"] as const) {
      await getCachedPublicCampaignMeta(code, bank);
      await getCachedPublicCampaignData(code, bank);
    }
  }
}
