import type { Prisma } from "@prisma/client";
import { getPrisma } from "./prisma";
import { redactPhoneNumbers } from "./privacy";

export async function allocatedExpenses(campaignId: string, bankWhere: Prisma.BankTransactionWhereInput) {
  const rows = await getPrisma().transactionAllocation.findMany({
    where: { campaignId, transaction: { ...bankWhere, debitAmount: {gt:0}, outflowType:"DONATION" } },
    select: { id:true, amount:true, transaction:{select:{transactionDate:true, description:true}} },
  });
  return rows.map(row => ({
    id: row.id, amount: Number(row.amount), transactionDate: row.transaction.transactionDate.toISOString(),
    description: redactPhoneNumbers(row.transaction.description),
  }));
}
