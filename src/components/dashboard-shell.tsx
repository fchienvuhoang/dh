"use client";

import { useModalEscape } from "./use-modal-escape";
import { campaignEndDateInput, campaignReceptionLabel, campaignStopNotice } from "@/lib/campaign-reception";
import { CampaignPromotionEditor, CampaignPromotionActions } from "@/components/campaign-promotion-editor";
import { publicBankOrigin } from "@/lib/bank-scope";
import { AppLoading } from "@/components/app-loading";
import { CampaignImageExport } from "@/components/campaign-image-export";

import {
  AlertCircle,
  ArrowUpFromLine,
  Ban,
  CheckCircle2,
  Check,
  Copy,
  ExternalLink,
  FileSpreadsheet,
  LogOut,
  Loader2,
  Link2,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Tags,
  Trash2,
  Upload,
  Wallet,
  X,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { DashboardRefresh, useDashboardRefresh, useDashboardResource } from "@/components/dashboard-rest";
import type { TransactionPage } from "@/lib/dashboard-transactions";
import { TransactionReceiptModal } from "@/components/public-campaign-view";
import { StatementShareControls, shareTime } from "@/components/statement-share-controls";
import type { BankScope } from "@/lib/bank-scope";
import Image from "next/image";
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import type React from "react";
import type {
  ShareBatchSummary,
  CampaignSummary,
  DashboardData,
  TransactionSummary,
} from "@/lib/dashboard";
import { buildCampaignStatement, buildCombinedCampaignStatement, formatTp04ExpenseDescription, selectedStatementCampaigns, shortVietnamDate } from "@/lib/campaign-statement";
import { normalizeTransferText, splitKeywords } from "@/lib/text";
import { TRANSFER_BILLS_ENABLED } from "@/lib/features";
import { nextCampaignDefaults } from "@/lib/campaign-defaults";

type Props = { bank: BankScope };

type ImportResponse = {
  fileName: string;
  totalRows: number;
  insertedRows: number;
  duplicateRows: number;
  ignoredRows?: number;
  unmatchedRows: number;
  accountNumber: string | null;
  closingBalance: number | null;
};

type CampaignModalState =
  | {
      mode: "create";
      defaults: ReturnType<typeof nextCampaignDefaults>;
    }
  | {
      mode: "edit";
      campaign: CampaignSummary;
    };

type AllocationRow = {
  campaignId: string;
  amount: string;
};

type RefundLinkRow = {
  originalTransactionId: string;
  amount: string;
};

type RefundCandidate = {
  id: string;
  transactionDate: string;
  description: string;
  detail: string;
  originalAmount: number;
  refundedAmount: number;
  refundableAmount: number;
};

type RefundCandidatesResponse = {
  refundAmount: number;
  links: { originalTransactionId: string; amount: number }[];
  candidates: RefundCandidate[];
};

type StatementExpense = {
  id: string;
  transactionDate: string;
  description: string;
  amount: number;
};

type CampaignBill = {
  transactionId: string | null;
  title: string | null;
  id: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: string;
};

const statusLabels = {
  ACTIVE: "Đang chạy",
  PAUSED: "Tạm dừng",
  COMPLETED: "Hoàn tất",
};

const statusClassNames = {
  ACTIVE: "border-emerald-200 bg-emerald-50 text-emerald-700",
  PAUSED: "border-amber-200 bg-amber-50 text-amber-700",
  COMPLETED: "border-zinc-200 bg-zinc-50 text-zinc-600",
};

const selectionStatusLabels = {
  ACTIVE: "Đang hoạt động",
  PAUSED: "Tạm dừng",
  COMPLETED: "Hoàn tất",
};

const selectionStatusPriority = {
  ACTIVE: 0,
  PAUSED: 1,
  COMPLETED: 2,
};

export function DashboardShell({ bank }: Props) {
  const [revision, setRevision] = useState(0);
  const refresh = useCallback(() => setRevision(value => value + 1), []);
  const overview = useDashboardResource<DashboardData>(`/api/dashboard/overview?bank=${bank}`, revision, 0, true);
  return <DashboardRefresh.Provider value={refresh}>
    {overview.data ? <Dashboard data={overview.data} revision={revision} overviewError={overview.error}/> : overview.loading ? (
      <AppLoading branded={bank !== "MBBANK"} caption="Đang tải dữ liệu quản trị…" />
    ) : (
      <main className="flex min-h-screen items-center justify-center bg-[#f7f7f4] p-6">
        <div className="w-full max-w-md"><h1 className="text-xl font-semibold">Quản lý thiện pháp và sao kê</h1><ResourceStatus loading={false} error={overview.error} onRetry={refresh}/></div>
      </main>
    )}
  </DashboardRefresh.Provider>;
}

function ResourceStatus({ loading, error, onRetry }: { loading: boolean; error?: string; onRetry: () => void }) {
  if (loading) return <p role="status" className="flex items-center gap-2 py-6 text-sm text-zinc-600"><Loader2 className="h-4 w-4 animate-spin"/>Đang tải dữ liệu…</p>;
  if (error) return <div role="alert" className="my-3 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{error}<button type="button" onClick={onRetry} className="ml-3 min-h-10 rounded border border-rose-300 bg-white px-3 font-semibold">Thử lại</button></div>;
  return null;
}

function TransactionPagination({ data, onPage }: { data: TransactionPage; onPage: (page: number) => void }) {
  const pages = Math.max(1, Math.ceil(data.total / data.pageSize));
  return <div className="my-3 flex flex-wrap items-center justify-between gap-2 text-sm text-zinc-600"><span>{data.total ? (data.page-1)*data.pageSize+1 : 0}–{Math.min(data.page*data.pageSize,data.total)} / {data.total.toLocaleString("vi-VN")} giao dịch</span><div className="flex items-center gap-2"><button type="button" disabled={data.page<=1} onClick={()=>onPage(data.page-1)} className="min-h-10 rounded border bg-white px-3 disabled:opacity-40">Trước</button><span>Trang {data.page}/{pages}</span><button type="button" disabled={data.page>=pages} onClick={()=>onPage(data.page+1)} className="min-h-10 rounded border bg-white px-3 disabled:opacity-40">Tiếp</button></div></div>;
}

function Dashboard({ data, revision, overviewError }: { data: DashboardData; revision: number; overviewError?: string }) {
  const refreshData = useDashboardRefresh();
  const router = useRouter();
  const [mainTab, setMainTab] = useState<"overview" | "transactions">("overview");
  const [activeTab, setActiveTab] = useState("all");
  const [query, setQuery] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [importResult, setImportResult] = useState<ImportResponse | null>(null);
  const [isImporting, setIsImporting] = useState(false);
  const [isSavingCampaign, setIsSavingCampaign] = useState(false);
  const [isReclassifying, setIsReclassifying] = useState(false);
  const [isBulkAssigning, setIsBulkAssigning] = useState(false);
  const [deletingCampaignId, setDeletingCampaignId] = useState<string | null>(null);
  const [pendingTransactionId, setPendingTransactionId] = useState<string | null>(null);
  const [campaignModal, setCampaignModal] = useState<CampaignModalState | null>(null);
  const [allocationTransaction, setAllocationTransaction] = useState<TransactionSummary | null>(null);
  const [refundTransaction, setRefundTransaction] = useState<TransactionSummary | null>(null);

  const [shareFilter, setShareFilter] = useState<"unshared" | "shared" | "all">("unshared");
  const [page, setPage] = useState(1);
  const [debitPage, setDebitPage] = useState(1);
  const parameters = new URLSearchParams({ bank: data.selectedBank, campaign: activeTab, q: query, share: shareFilter, page: String(page) });
  const statement = useDashboardResource<TransactionPage>(mainTab === "transactions" ? `/api/dashboard/transactions?${parameters}` : null, revision, query ? 250 : 0, true);
  const debits = useDashboardResource<TransactionPage>(mainTab === "overview" ? `/api/dashboard/transactions?bank=${data.selectedBank}&kind=debit&page=${debitPage}` : null, revision, 0, true);
  const changeCampaign = (tab: string) => { setActiveTab(tab); setPage(1); };
  const changeShare = (filter: "unshared" | "shared" | "all") => { setShareFilter(filter); setPage(1); };

  async function handleImport(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setMessage(null);
    setImportResult(null);
    setIsImporting(true);

    try {
      const form = event.currentTarget;
      const upload = new FormData(form);
      upload.set("bank", data.selectedBank);
      const response = await fetch("/api/import", {
        method: "POST",
        body: upload,
      });
      const json = await readJson<ImportResponse>(response);
      setImportResult(json);
      setMessage(`Đã import ${json.insertedRows}/${json.totalRows} giao dịch mới.`);
      form.reset();
      refreshData();
    } catch (caught) {
      setError(getErrorMessage(caught));
    } finally {
      setIsImporting(false);
    }
  }

  async function handleCampaignCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setMessage(null);
    setIsSavingCampaign(true);

    try {
      const form = event.currentTarget;
      const formData = new FormData(form);
      const payload = { ...campaignPayloadFromForm(formData), bank: data.selectedBank };
      await readJson(
        await fetch("/api/campaigns", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        }),
      );
      setMessage(`Đã tạo thiện pháp ${payload.code}.`);
      form.reset();
      setCampaignModal(null);
      refreshData();
    } catch (caught) {
      setError(getErrorMessage(caught));
    } finally {
      setIsSavingCampaign(false);
    }
  }

  async function handleCampaignUpdate(event: FormEvent<HTMLFormElement>, campaignId: string) {
    event.preventDefault();
    setError(null);
    setMessage(null);
    setIsSavingCampaign(true);

    try {
      const formData = new FormData(event.currentTarget);
      const payload = { ...campaignPayloadFromForm(formData), bank: data.selectedBank };
      await readJson(
        await fetch(`/api/campaigns/${campaignId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        }),
      );
      setMessage(`Đã cập nhật thiện pháp ${payload.code}.`);
      setCampaignModal(null);
      refreshData();
    } catch (caught) {
      setError(getErrorMessage(caught));
    } finally {
      setIsSavingCampaign(false);
    }
  }

  async function handleCampaignDelete(campaign: CampaignSummary) {
    if (campaign.transactionCount > 0) {
      setError("Chỉ có thể xóa thiện pháp chưa có giao dịch sao kê.");
      setMessage(null);
      return;
    }

    const confirmed = window.confirm(`Xóa thiện pháp "${campaign.code}"? Hành động này sẽ xóa cả bộ từ khóa.`);
    if (!confirmed) {
      return;
    }

    setError(null);
    setMessage(null);
    setDeletingCampaignId(campaign.id);

    try {
      await readJson(
        await fetch(`/api/campaigns/${campaign.id}`, {
          method: "DELETE",
        }),
      );
      setMessage(`Đã xóa thiện pháp ${campaign.code}.`);
      setCampaignModal(null);
      refreshData();
    } catch (caught) {
      setError(getErrorMessage(caught));
    } finally {
      setDeletingCampaignId(null);
    }
  }

  async function handleReclassify() {
    setError(null);
    setMessage(null);
    setIsReclassifying(true);

    try {
      const result = await readJson<{ totalRows: number; matchedRows: number; unmatchedRows: number }>(
        await fetch(`/api/reclassify?bank=${data.selectedBank}`, { method: "POST" }),
      );
      setMessage(
        `Đã phân loại lại ${result.totalRows} giao dịch: ${result.matchedRows} khớp, ${result.unmatchedRows} chưa khớp.`,
      );
      refreshData();
    } catch (caught) {
      setError(getErrorMessage(caught));
    } finally {
      setIsReclassifying(false);
    }
  }

  async function assignTransaction(
    transactionId: string,
    campaignId: string | null,
    outflowType?: "DONATION" | "REFUND",
  ) {
    setError(null);
    setMessage(null);
    setPendingTransactionId(transactionId);

    try {
      await readJson(
        await fetch(`/api/transactions/${transactionId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ campaignId, ...(outflowType ? { outflowType } : {}) }),
        }),
      );
      refreshData();
    } catch (caught) {
      setError(getErrorMessage(caught));
    } finally {
      setPendingTransactionId(null);
    }
  }

  async function assignTransactions(transactionIds: string[], campaignId: string) {
    setError(null);
    setMessage(null);
    setIsBulkAssigning(true);

    try {
      const result = await readJson<{ updatedCount: number; campaignCode: string }>(
        await fetch("/api/transactions/bulk-assign", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ transactionIds, campaignId }),
        }),
      );
      setMessage(
        `Đã gán ${result.updatedCount.toLocaleString("vi-VN")} giao dịch vào thiện pháp ${result.campaignCode}.`,
      );
      refreshData();
      return true;
    } catch (caught) {
      setError(getErrorMessage(caught));
      return false;
    } finally {
      setIsBulkAssigning(false);
    }
  }

  async function allocateTransaction(transactionId: string, allocations: { campaignId: string; amount: number }[]) {
    setError(null);
    setMessage(null);
    setPendingTransactionId(transactionId);

    try {
      await readJson(
        await fetch(`/api/transactions/${transactionId}/allocations`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ allocations }),
        }),
      );
      setMessage("Đã chia giao dịch cho các thiện pháp.");
      setAllocationTransaction(null);
      refreshData();
    } catch (caught) {
      setError(getErrorMessage(caught));
    } finally {
      setPendingTransactionId(null);
    }
  }

  async function saveRefundLinks(
    transactionId: string,
    links: { originalTransactionId: string; amount: number }[],
  ) {
    setError(null);
    setMessage(null);
    setPendingTransactionId(transactionId);

    try {
      await readJson(
        await fetch(`/api/transactions/${transactionId}/refund-links`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ links }),
        }),
      );
      setMessage("Đã liên kết khoản hoàn với khoản nhận ban đầu.");
      setRefundTransaction(null);
      refreshData();
    } catch (caught) {
      setError(getErrorMessage(caught));
    } finally {
      setPendingTransactionId(null);
    }
  }

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/dang-nhap");
    refreshData();
  }

  return (
    <div className="min-h-screen bg-[#f7f7f4] text-zinc-950">
      <header className="border-b border-zinc-200 bg-white">
        <div className="mx-auto flex max-w-[1600px] flex-col gap-4 px-4 py-5 sm:px-6 lg:flex-row lg:items-center lg:justify-between lg:px-8">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-emerald-700">
              {data.selectedBank === "MBBANK" ? "Metta · MB" : "Nhóm Dhamma · Techcombank"}
            </p>
            <h1 className="mt-1 text-2xl font-semibold tracking-normal text-zinc-950">
              Quản lý thiện pháp và sao kê
            </h1>
          </div>
          <div className="flex flex-col gap-2">
            <div className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
              <HeaderStat label="Giao dịch" value={data.overview.transactionCount.toLocaleString("vi-VN")} />
              <HeaderStat label="Chưa phân loại" value={data.overview.unmatchedCount.toLocaleString("vi-VN")} />
              <HeaderStat
                label="TK ngân hàng"
                value={data.bankAccount?.balanceAsOf ? money(data.overview.bankBalance) : "Chưa có số dư"}
                tone="emerald"
              />
              <HeaderStat
                label="Quỹ theo thiện pháp"
                value={money(data.overview.trackedFundBalance)}
                tone="amber"
              />
            </div>
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center justify-center gap-2 self-start rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-50 lg:self-end"
            >
              <LogOut className="h-4 w-4" />
              Đăng xuất
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1600px] space-y-5 px-4 py-5 sm:px-6 lg:px-8">
        <nav aria-label="Chọn ngân hàng" className="flex gap-2">
          {(["TECHCOMBANK", "MBBANK"] as const).map((bank) => (
            <a key={bank} href={`/?bank=${bank}`} aria-current={data.selectedBank === bank ? "page" : undefined}
              className={`rounded-md border px-4 py-2 text-sm font-semibold ${data.selectedBank === bank ? "border-emerald-700 bg-emerald-700 text-white" : "border-zinc-300 bg-white text-zinc-700"}`}>
              {bank === "TECHCOMBANK" ? "Techcombank · Dhamma" : "MB · Metta"}
            </a>
          ))}
        </nav>
        {data.ledger ? <div className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-900">
          Theo dõi từ <strong>{dateOnly(data.ledger.trackingFrom)}</strong> · Số dư chuyển sang <strong>{money(data.ledger.openingBalance)}</strong>.
          <span className="ml-1 text-xs text-emerald-700">Chỉ ghi nhận thu chi từ mốc này; giao dịch cũ hơn trong file sao kê sẽ được bỏ qua.</span>
        </div> : null}
        <StatusMessages message={message} error={error} />

        <Panel>
          <div className="flex flex-col gap-4 xl:flex-row xl:items-start xl:justify-between">
            <div className="min-w-0 flex-1">
              <PanelTitle icon={Upload} title="Import sao kê" />
              <form className="mt-4 grid gap-3 lg:grid-cols-[minmax(0,1fr)_auto]" onSubmit={handleImport}>
                <input
                  name="file"
                  type="file"
                  accept=".xlsx,.xls,.pdf,.zip,application/zip,application/x-zip-compressed,application/pdf,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                  disabled={isImporting}
                  required
                  className="block w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm file:mr-3 file:rounded-md file:border-0 file:bg-zinc-900 file:px-3 file:py-2 file:text-sm file:font-medium file:text-white"
                />
                <button
                  disabled={isImporting}
                  className="inline-flex items-center justify-center gap-2 rounded-md bg-zinc-950 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {isImporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileSpreadsheet className="h-4 w-4" />}
                  Nhập sao kê
                </button>
                <label className="text-sm text-zinc-600 lg:col-span-2">
                  Mật khẩu mở PDF (nếu có)
                  <input name="password" type="password" autoComplete="off" disabled={isImporting} placeholder="Chỉ nhập nếu PDF có mật khẩu" className="mt-1 block w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm sm:max-w-sm" />
                </label>
                <p className="text-xs leading-5 text-zinc-500 lg:col-span-2">
                  Hỗ trợ Excel, PDF và ZIP chứa một file Excel hoặc PDF sao kê Techcombank hoặc MB, tối đa 4 MB tải lên. ZIP tự dùng mật khẩu đã cấu hình.
                  Trên iPhone: lưu file vào Tệp rồi chọn tại đây. ZIP sẽ được giải nén tự động; File sao kê sau giải nén tối đa 20 MB. PDF ảnh quét chưa được hỗ trợ.
                </p>
              </form>
              <details className="mt-3 text-sm text-zinc-600">
                <summary className="cursor-pointer">Cài Dhamma lên màn hình chính iPhone</summary>
                <p className="mt-2 leading-6">Mở trang này trong Safari → Chia sẻ → Thêm vào Màn hình chính → Thêm. Sau đó mở biểu tượng Dhamma để sử dụng. Ứng dụng cần kết nối Internet để xem và nhập dữ liệu.</p>
              </details>
              {data.latestImport ? (
                <p className="mt-3 text-xs leading-5 text-zinc-500">
                  Lần import gần nhất: {data.latestImport.fileName}, {dateTime(data.latestImport.importedAt)}
                </p>
              ) : null}
            </div>

            <div className="flex flex-col gap-3 xl:w-80">
              <button
                type="button"
                onClick={() => setCampaignModal({ mode: "create", defaults: nextCampaignDefaults(data.campaigns) })}
                className="inline-flex items-center justify-center gap-2 rounded-md bg-emerald-700 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-800"
              >
                <Plus className="h-4 w-4" />
                Thêm thiện pháp
              </button>
              <button type="button" onClick={() => { setMainTab("transactions"); changeCampaign("unmatched"); setQuery(""); }} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-4 py-2 text-sm font-medium text-emerald-800 hover:bg-emerald-100">
                <Tags className="h-4 w-4" />Chọn nhiều giao dịch để gán
              </button>
              <button type="button" onClick={() => { setMainTab("transactions"); changeCampaign("all"); setQuery(""); }} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-md border border-sky-200 bg-sky-50 px-4 py-2 text-sm font-medium text-sky-900 hover:bg-sky-100"><Copy className="h-4 w-4"/>Chuẩn bị danh sách gửi nhóm</button>
              {importResult ? (
                <div className="rounded-md border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
                  <div className="flex items-center gap-2 font-medium">
                    <CheckCircle2 className="h-4 w-4" />
                    {importResult.fileName}
                  </div>
                  <dl className="mt-2 grid grid-cols-2 gap-2">
                    <StatLine label="Mới" value={importResult.insertedRows} />
                    <StatLine label="Trùng" value={importResult.duplicateRows} />
                    {importResult.ignoredRows ? <StatLine label="Trước mốc theo dõi" value={importResult.ignoredRows} /> : null}
                    <StatLine label="Tổng dòng" value={importResult.totalRows} />
                    <StatLine label="Chưa khớp" value={importResult.unmatchedRows} />
                  </dl>
                </div>
              ) : null}
            </div>
          </div>
        </Panel>

        <ResourceStatus loading={false} error={overviewError} onRetry={refreshData}/>
        <section className="space-y-5">
          <div className="flex gap-2 rounded-md border border-zinc-200 bg-white p-1">
            <MainTabButton
              active={mainTab === "overview"}
              count={data.campaigns.length}
              onClick={() => setMainTab("overview")}
            >
              Tổng quan thiện pháp
            </MainTabButton>
            <MainTabButton
              active={mainTab === "transactions"}
              count={data.overview.transactionCount}
              onClick={() => setMainTab("transactions")}
            >
              Giao dịch sao kê
            </MainTabButton>
          </div>

          {mainTab === "overview" ? (
            <>
              <CombinedCampaignStatementTemplate
                campaigns={data.campaigns}
                onSelect={(campaign) => setCampaignModal({ mode: "edit", campaign })}
                headerActions={
                  <button
                    onClick={handleReclassify}
                    disabled={isReclassifying}
                    className="inline-flex items-center justify-center gap-2 rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm font-medium text-zinc-800 hover:bg-zinc-50 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {isReclassifying ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
                    Phân loại lại
                  </button>
                }
              />

              <Panel>
                <PanelTitle icon={Wallet} title="Tổng hợp thu chi" />
                <FundSummaryTable data={data} />
              </Panel>

              <Panel>
                <PanelTitle icon={ArrowUpFromLine} title="Danh sách khoản chi từ sao kê" />
                <ResourceStatus loading={debits.loading} error={debits.error} onRetry={refreshData}/>
                {debits.data ? <>
                <TransactionPagination data={debits.data} onPage={setDebitPage}/>
                <DebitTransactionTable
                  onSplit={setAllocationTransaction}
                  bank={data.selectedBank}
                  transactions={debits.data.transactions}
                  campaigns={data.campaigns}
                  pendingTransactionId={pendingTransactionId}
                  onAssign={assignTransaction}
                  onLinkRefund={setRefundTransaction}
                /></> : null}
              </Panel>
            </>
          ) : (
            <Panel>
              <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                <PanelTitle icon={FileSpreadsheet} title="Giao dịch sao kê" />
                <div className="relative w-full lg:max-w-sm">
                  <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-zinc-400" />
                  <input
                    value={query}
                    onChange={(event) => { setQuery(event.target.value); setPage(1); }}
                    placeholder="Tìm nội dung, mã giao dịch..."
                    className="w-full rounded-md border border-zinc-300 bg-white py-2 pl-9 pr-3 text-sm outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100"
                  />
                </div>
              </div>

              <div className="mt-4 flex gap-2 overflow-x-auto pb-1">
                <TabButton
                  active={activeTab === "all"}
                  count={data.overview.transactionCount}
                  onClick={() => changeCampaign("all")}
                >
                  Tất cả
                </TabButton>
                <TabButton
                  active={activeTab === "unmatched"}
                  count={data.overview.unmatchedCount}
                  onClick={() => changeCampaign("unmatched")}
                >
                  Chưa phân loại
                </TabButton>
                {data.campaigns.map((campaign) => (
                  <TabButton
                    key={campaign.id}
                    active={activeTab === campaign.id}
                    count={campaign.transactionCount}
                    onClick={() => changeCampaign(campaign.id)}
                  >
                    {campaign.code}
                  </TabButton>
                ))}
              </div>

              <ResourceStatus loading={statement.loading} error={statement.error} onRetry={refreshData}/>
              {statement.data ? <>
              <TransactionPagination data={statement.data} onPage={setPage}/>
              <TransactionTable
                bank={data.selectedBank}
                shareBatches={data.shareBatches}
                key={`${activeTab}:${normalizeTransferText(query)}:${shareFilter}:${page}`}
                transactions={statement.data.transactions}
                shareFilter={shareFilter}
                onShareFilter={changeShare}
                shareCounts={statement.data.shareCounts}
                campaigns={data.campaigns}
                pendingTransactionId={pendingTransactionId}
                isBulkAssigning={isBulkAssigning || statement.loading}
                onAssign={assignTransaction}
                onBulkAssign={assignTransactions}
                onSplit={setAllocationTransaction}
              />
              <TransactionPagination data={statement.data} onPage={setPage}/>
              </> : null}
            </Panel>
          )}
        </section>
        {campaignModal ? (
          <CampaignModal
            state={campaignModal}
            isSaving={isSavingCampaign}
            isDeleting={campaignModal.mode === "edit" && deletingCampaignId === campaignModal.campaign.id}
            onClose={() => setCampaignModal(null)}
            onCreate={handleCampaignCreate}
            onUpdate={handleCampaignUpdate}
            onDelete={handleCampaignDelete}
          />
        ) : null}
        {allocationTransaction ? (
          <AllocationModal
            transaction={allocationTransaction}
            campaigns={data.campaigns}
            isSaving={pendingTransactionId === allocationTransaction.id}
            onClose={() => setAllocationTransaction(null)}
            onSave={allocateTransaction}
          />
        ) : null}
        {refundTransaction ? (
          <RefundLinkModal
            transaction={refundTransaction}
            isSaving={pendingTransactionId === refundTransaction.id}
            onClose={() => setRefundTransaction(null)}
            onSave={saveRefundLinks}
          />
        ) : null}
      </main>
    </div>
  );
}

function TransactionTable({
  bank,
  shareBatches,
  shareFilter,
  onShareFilter,
  shareCounts,
  transactions,
  campaigns,
  pendingTransactionId,
  isBulkAssigning,
  onAssign,
  onBulkAssign,
  onSplit,
}: {
  bank: BankScope;
  shareBatches: ShareBatchSummary[];
  shareFilter: "unshared" | "shared" | "all";
  onShareFilter: (filter: "unshared" | "shared" | "all") => void;
  shareCounts: TransactionPage["shareCounts"];
  transactions: TransactionSummary[];
  campaigns: CampaignSummary[];
  pendingTransactionId: string | null;
  isBulkAssigning: boolean;
  onAssign: (transactionId: string, campaignId: string | null, outflowType?: "DONATION" | "REFUND") => void;
  onBulkAssign: (transactionIds: string[], campaignId: string) => Promise<boolean>;
  onSplit: (transaction: TransactionSummary) => void;
}) {
  const [isSharing, setIsSharing] = useState(false);
  const busy = isBulkAssigning || isSharing;
  const visibleTransactions = transactions;
  const sortedCampaigns = sortCampaignsForSelection(campaigns);
  const [detailTransaction, setDetailTransaction] = useState<TransactionSummary | null>(null);
  const [selectedTransactionIds, setSelectedTransactionIds] = useState<Set<string>>(new Set());
  const [bulkCampaignId, setBulkCampaignId] = useState("");
  const selectAllToolbarRef = useRef<HTMLInputElement>(null);
  const selectAllTableRef = useRef<HTMLInputElement>(null);
  const allTransactionsSelected =
    visibleTransactions.length > 0 && visibleTransactions.every((transaction) => selectedTransactionIds.has(transaction.id));

  useEffect(() => {
    const isPartiallySelected = selectedTransactionIds.size > 0 && !allTransactionsSelected;
    for (const checkbox of [selectAllToolbarRef.current, selectAllTableRef.current]) {
      if (checkbox) checkbox.indeterminate = isPartiallySelected;
    }
  }, [allTransactionsSelected, selectedTransactionIds.size]);

  function toggleTransaction(transactionId: string) {
    setSelectedTransactionIds((current) => {
      const next = new Set(current);
      if (next.has(transactionId)) next.delete(transactionId);
      else next.add(transactionId);
      return next;
    });
  }

  function toggleAllTransactions() {
    setSelectedTransactionIds(
      allTransactionsSelected ? new Set() : new Set(visibleTransactions.map((transaction) => transaction.id)),
    );
  }

  async function handleBulkAssign() {
    if (!bulkCampaignId || selectedTransactionIds.size === 0) return;
    const saved = await onBulkAssign(visibleTransactions.filter(row => selectedTransactionIds.has(row.id)).map(row => row.id), bulkCampaignId);
    if (saved) {
      setSelectedTransactionIds(new Set());
      setBulkCampaignId("");
    }
  }

  return (
    <>
      <div className="mt-3 flex flex-wrap gap-2" aria-label="Lọc theo trạng thái gửi danh sách">
        {(["unshared", "shared", "all"] as const).map(filter => <button key={filter} type="button" disabled={busy} onClick={() => { onShareFilter(filter); setSelectedTransactionIds(new Set()); }} aria-pressed={shareFilter === filter} className={`rounded-md border px-3 py-2 text-xs font-semibold ${shareFilter === filter ? "border-sky-700 bg-sky-700 text-white" : "border-zinc-200 bg-white text-zinc-600"}`}>
          {filter === "unshared" ? "Chưa gửi" : filter === "shared" ? "Đã gửi" : "Tất cả trạng thái"} ({shareCounts[filter]})
        </button>)}
      </div>
      <StatementShareControls bank={bank} selected={visibleTransactions.filter(row => selectedTransactionIds.has(row.id))} batches={shareBatches} busy={busy} onBusyChange={setIsSharing} onRecorded={() => setSelectedTransactionIds(new Set())} />
      <div className="sticky top-2 z-20 mt-4 flex flex-col gap-2 rounded-md border border-emerald-200 bg-white/95 p-3 shadow-sm backdrop-blur lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-center gap-3">
          <label className="inline-flex cursor-pointer items-center gap-2 text-sm font-medium text-zinc-700">
            <input
              ref={selectAllToolbarRef}
              type="checkbox"
              checked={allTransactionsSelected}
              disabled={visibleTransactions.length === 0 || busy || pendingTransactionId !== null}
              onChange={toggleAllTransactions}
              className="h-5 w-5 shrink-0 rounded border-zinc-300 accent-emerald-600"
            />
            Chọn tất cả trên trang này
          </label>
          <span className="text-xs text-zinc-500">
            Đã chọn {visibleTransactions.filter(row => selectedTransactionIds.has(row.id)).length.toLocaleString("vi-VN")} giao dịch
          </span>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <SearchableCampaignSelect campaigns={sortedCampaigns} value={bulkCampaignId}
            label="Thiện pháp để gán các giao dịch đã chọn" placeholder="Chọn thiện pháp để gán"
            disabled={busy || pendingTransactionId !== null} onChange={setBulkCampaignId} />
          <button
            type="button"
            disabled={
              selectedTransactionIds.size === 0 ||
              !bulkCampaignId ||
              busy ||
              pendingTransactionId !== null
            }
            onClick={() => void handleBulkAssign()}
            className="inline-flex min-h-10 items-center justify-center gap-2 rounded-md bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Tags className="h-4 w-4" />}
            {busy ? "Đang gán..." : "Gán các giao dịch đã chọn"}
          </button>
          {selectedTransactionIds.size > 0 ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => setSelectedTransactionIds(new Set())}
              className="inline-flex h-10 w-10 items-center justify-center rounded-md border border-zinc-300 bg-white text-zinc-600 hover:bg-zinc-100 disabled:opacity-50"
              aria-label="Bỏ chọn tất cả giao dịch"
              title="Bỏ chọn"
            >
              <X className="h-4 w-4" />
            </button>
          ) : null}
        </div>
      </div>
      <div className="mt-4 overflow-hidden rounded-md border border-zinc-200">
        <div className="w-full">
        <table className="responsive-data-table transaction-data-table w-full text-left text-sm">
          <thead className="sticky top-0 bg-zinc-50 text-xs uppercase text-zinc-500">
            <tr>
              <th className="w-10 px-3 py-2">
                <input
                  ref={selectAllTableRef}
                  type="checkbox"
                  checked={allTransactionsSelected}
                  disabled={visibleTransactions.length === 0 || busy || pendingTransactionId !== null}
                  onChange={toggleAllTransactions}
                  aria-label="Chọn tất cả giao dịch trên trang này"
                  className="h-5 w-5 shrink-0 rounded border-zinc-300 accent-emerald-600"
                />
              </th>
              <th className="px-3 py-2">Ngày</th>
              <th className="px-3 py-2">Nội dung chuyển khoản</th>
              <th className="px-3 py-2">Chi tiết</th>
              <th className="px-3 py-2 text-right">Có</th>
              <th className="px-3 py-2 text-right">Nợ</th>
              <th className="px-3 py-2">Thiện pháp</th>
              <th className="px-3 py-2">Gán</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100 bg-white">
            {visibleTransactions.map((transaction) => (
              <tr
                key={transaction.id}
                className={
                  selectedTransactionIds.has(transaction.id)
                    ? "bg-emerald-50 hover:bg-emerald-100/70"
                    : transaction.campaign || transaction.allocations.length > 0
                    ? "hover:bg-zinc-50"
                    : "bg-rose-50/50 hover:bg-rose-50"
                }
              >
                <td data-label="Chọn" className="px-3 py-2 align-top">
                  <input
                    type="checkbox"
                    checked={selectedTransactionIds.has(transaction.id)}
                    disabled={busy || pendingTransactionId !== null}
                    onChange={() => toggleTransaction(transaction.id)}
                    aria-label={`Chọn giao dịch ${transaction.description}`}
                    className="h-5 w-5 shrink-0 rounded border-zinc-300 accent-emerald-600"
                  />
                </td>
                <td data-label="Ngày" className="px-3 py-2 text-zinc-600"><div className="whitespace-nowrap">{dateOnly(transaction.transactionDate)}</div><span className={`mt-1 inline-block rounded px-1.5 py-0.5 text-[10px] ${transaction.shareBatch ? "bg-zinc-100 text-zinc-500" : "bg-sky-50 font-medium text-sky-800"}`}>{transaction.shareBatch ? `Đã gửi ${shareTime(transaction.shareBatch.sentAt)}` : "Chưa gửi"}</span></td>
                <td data-label="Nội dung chuyển khoản" className="max-w-md px-3 py-2 align-top">
                  <div className="whitespace-pre-wrap break-words font-medium text-zinc-900">
                    {transaction.description}
                  </div>
                  <div className="mt-1 text-xs text-zinc-500">
                    {transaction.matchedKeyword ?? "Chưa có keyword khớp"}
                  </div>
                </td>
                <td data-label="Chi tiết" className="whitespace-nowrap px-3 py-2 text-xs">
                  <button
                    type="button"
                    onClick={() => setDetailTransaction(transaction)}
                    className="max-w-52 truncate rounded-md border border-zinc-200 bg-zinc-50 px-2.5 py-1.5 font-mono text-zinc-600 transition hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-800"
                    title="Mở chi tiết giao dịch"
                  >
                    {transaction.detail || "Xem chi tiết"}
                  </button>
                </td>
                <td data-label="Có" className="whitespace-nowrap px-3 py-2 text-right font-medium text-emerald-700">
                  {transaction.creditAmount > 0 ? money(transaction.creditAmount) : "-"}
                </td>
                <td data-label="Nợ" className="whitespace-nowrap px-3 py-2 text-right text-amber-700">
                  {transaction.debitAmount > 0 ? money(transaction.debitAmount) : "-"}
                </td>
                <td data-label="Thiện pháp" className="px-3 py-2">
                  {transaction.allocations.length > 0 ? (
                    <div className="flex flex-wrap gap-1">
                      {transaction.allocations.map((allocation) => (
                        <span
                          key={allocation.id}
                          className="inline-flex rounded-md border border-sky-200 bg-sky-50 px-2 py-1 text-xs font-medium text-sky-700"
                        >
                          {allocation.campaign.code}: {money(allocation.amount)}
                        </span>
                      ))}
                    </div>
                  ) : transaction.campaign ? (
                    <span className="inline-flex rounded-md border border-emerald-200 bg-emerald-50 px-2 py-1 text-xs font-medium text-emerald-700">
                      {transaction.campaign.code}
                    </span>
                  ) : (
                    <span className="inline-flex rounded-md border border-rose-200 bg-rose-50 px-2 py-1 text-xs font-medium text-rose-700">
                      Chưa phân loại
                    </span>
                  )}
                </td>
                <td data-label="Gán" className="px-3 py-2">
                  <div className="flex items-center gap-2">
                    <SearchableCampaignSelect campaigns={sortedCampaigns} value={transaction.campaign?.id ?? ""}
                      label={`Gán thiện pháp cho giao dịch ${transaction.id}`}
                      placeholder={transaction.allocations.length > 0 ? "Đã chia" : "Chưa phân loại"}
                      disabled={pendingTransactionId === transaction.id || busy}
                      onChange={(value) => onAssign(transaction.id, value || null)} />
                    {pendingTransactionId === transaction.id ? (
                      <span className="inline-flex items-center gap-1 whitespace-nowrap text-xs font-medium text-emerald-700">
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        Đang lưu...
                      </span>
                    ) : null}
                    {transaction.creditAmount > 0 || (transaction.debitAmount > 0 && transaction.outflowType === "DONATION") ? (
                      <button
                        type="button"
                        disabled={pendingTransactionId === transaction.id || busy}
                        onClick={() => onSplit(transaction)}
                        className="inline-flex items-center gap-1 rounded-md border border-sky-200 bg-sky-50 px-2 py-1.5 text-xs font-medium text-sky-700 hover:bg-sky-100 disabled:opacity-50"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        {transaction.debitAmount > 0 ? "Chia khoản chi" : "Chia"}
                      </button>
                    ) : null}
                  </div>
                </td>
              </tr>
            ))}
            {visibleTransactions.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-3 py-10 text-center text-zinc-500">
                  {shareFilter === "unshared" ? "Không có giao dịch chưa gửi trong kết quả này. Các khoản đã chốt nằm ở bộ lọc Đã gửi." : "Không có giao dịch phù hợp."}
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
        </div>
      </div>
      {detailTransaction ? (
        <StatementReceiptModal bank={bank} transaction={detailTransaction} onClose={() => setDetailTransaction(null)} />
      ) : null}
    </>
  );
}

function StatementReceiptModal({ bank, transaction, onClose }: { bank: BankScope; transaction: TransactionSummary; onClose: () => void }) {
  const campaignName = transaction.campaign?.name ?? (transaction.allocations.length ? transaction.allocations.map(item => `${item.campaign.name} (${money(item.amount)})`).join(" · ") : "Giao dịch chưa gán thiện pháp");
  const campaignCode = transaction.campaign?.code ?? (transaction.allocations.length ? transaction.allocations.map(item => item.campaign.code).join(" · ") : bank === "MBBANK" ? "mb" : "tcb");
  return <TransactionReceiptModal source="statement" bankName={bank} campaignName={campaignName} campaignCode={campaignCode} onClose={onClose} transaction={{
    id: transaction.id, transactionDate: transaction.transactionDate, createdAt: transaction.createdAt,
    statementRow: transaction.statementRow, description: transaction.description,
    debitAmount: transaction.debitAmount, creditAmount: transaction.creditAmount, outflowType: transaction.outflowType,
    refundLinks: transaction.refundLinks.map(link => ({amount: link.amount, transactionDate: link.originalTransaction.transactionDate, description: link.originalTransaction.description})),
  }} />;
}

function CopyStopNotice({ campaign }: { campaign: CampaignSummary }) {
  const [feedback, setFeedback] = useState("");
  useEffect(() => {
    if (!feedback) return;
    const timer = setTimeout(() => setFeedback(""), 3000);
    return () => clearTimeout(timer);
  }, [feedback]);

  return (
    <div className="pt-1.5">
      <button type="button" title={campaignStopNotice(campaign)}
        aria-label={`Copy thông báo dừng nhận hùn phước ${campaign.code}`}
        className="inline-flex min-h-8 items-center gap-1 rounded-md border border-amber-200 bg-amber-50 px-2 text-xs font-medium text-amber-900 hover:bg-amber-100"
        onKeyDown={event => event.stopPropagation()}
        onClick={async event => {
          event.stopPropagation();
          const copied = await copyToClipboard(campaignStopNotice(campaign)).catch(() => false);
          setFeedback(copied ? "Đã copy thông báo" : "Không thể copy, thử lại");
        }}>
        <Copy size={13}/><span role="status">{feedback || "Copy thông báo dừng nhận"}</span>
      </button>
    </div>
  );
}

function CampaignTable({
  campaigns,
  onSelect,
  selectedIds,
  onToggleStatement,
}: {
  campaigns: CampaignSummary[];
  onSelect: (campaign: CampaignSummary) => void;
  selectedIds: string[];
  onToggleStatement: (id: string, checked: boolean) => void;
}) {
  return (
    <div className="mt-4 overflow-hidden rounded-md border border-zinc-200">
      <div className="w-full">
        <table className="responsive-data-table campaign-data-table w-full text-left text-sm">
          <thead className="bg-zinc-50 text-xs uppercase text-zinc-500">
            <tr>
              <th className="px-3 py-2">Chọn</th>
              <th className="px-3 py-2">Mã</th>
              <th className="px-3 py-2">Thiện pháp</th>
              <th className="px-3 py-2">Trạng thái</th>
              <th className="px-3 py-2">Từ khóa</th>
              <th className="px-3 py-2 text-right">Hùn phước</th>
              <th className="px-3 py-2 text-right">Tổng chi</th>
              <th className="px-3 py-2 text-right">Hoàn lại</th>
              <th className="px-3 py-2 text-right">Còn lại</th>
              <th className="px-3 py-2 text-right">GD</th>
              <th className="px-3 py-2 text-right">Link công khai</th>
              <th className="px-3 py-2 text-right">Sửa</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100 bg-white">
            {campaigns.map((campaign) => (
              <tr
                key={campaign.id}
                role="button"
                tabIndex={0}
                onClick={() => onSelect(campaign)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    onSelect(campaign);
                  }
                }}
                className="cursor-pointer hover:bg-zinc-50 focus:bg-zinc-50 focus:outline-none"
              >
                <td data-label="Chọn" className="px-3 py-2" onClick={(event) => event.stopPropagation()} onKeyDown={(event) => event.stopPropagation()}>
                  <input type="checkbox" aria-label={`Chọn ${campaign.code} vào sao kê tổng hợp`} checked={selectedIds.includes(campaign.id)} onChange={(event) => onToggleStatement(campaign.id, event.target.checked)} className="h-4 w-4 accent-emerald-700 disabled:opacity-30" />
                </td>
                <td data-label="Mã" className="whitespace-nowrap px-3 py-2">
                  <span className="rounded-md bg-zinc-950 px-2 py-1 font-mono text-xs font-medium text-white">
                    {campaign.code}
                  </span>
                </td>
                <td data-label="Thiện pháp" className="max-w-xs px-3 py-2">
                  <div className="font-medium text-zinc-900">{campaign.name}</div>
                  {campaign.description ? (
                    <div className="mt-1 line-clamp-1 text-xs text-zinc-500">{campaign.description}</div>
                  ) : null}
                  <CampaignPromotionActions campaign={campaign} />
                  <CopyStopNotice campaign={campaign} />
                </td>
                <td data-label="Trạng thái" className="whitespace-nowrap px-3 py-2">
                  <span className={`rounded-md border px-2 py-1 text-xs font-medium ${statusClassNames[campaign.status]}`}>
                    {statusLabels[campaign.status]}
                  </span>
                  <p className="mt-1 text-xs leading-5 text-zinc-500">{campaignReceptionLabel(campaign)}</p>
                </td>
                <td data-label="Từ khóa" className="max-w-xs px-3 py-2">
                  <div className="flex flex-wrap gap-1">
                    {campaign.keywords.slice(0, 4).map((keyword) => {
                      const isDisabled = !keyword.active || campaign.status === "COMPLETED";

                      return (
                        <span
                          key={keyword.id}
                          title={isDisabled ? "Từ khóa đã bị vô hiệu hóa" : "Từ khóa đang hoạt động"}
                          className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs ${
                            isDisabled
                              ? "bg-zinc-100 text-zinc-400 line-through"
                              : "bg-emerald-50 text-emerald-700"
                          }`}
                        >
                          {isDisabled ? <Ban className="h-3 w-3" /> : null}
                          {keyword.keyword}
                        </span>
                      );
                    })}
                    {campaign.keywords.length > 4 ? (
                      <span className="rounded-md bg-zinc-100 px-2 py-1 text-xs text-zinc-500">
                        +{campaign.keywords.length - 4}
                      </span>
                    ) : null}
                    {campaign.keywords.length > 0 &&
                    (campaign.status === "COMPLETED" || campaign.keywords.every((keyword) => !keyword.active)) ? (
                      <span className="inline-flex items-center gap-1 rounded-md border border-zinc-200 bg-white px-2 py-1 text-xs font-medium text-zinc-500">
                        <Ban className="h-3 w-3" />
                        Đã vô hiệu hóa
                      </span>
                    ) : null}
                  </div>
                </td>
                <td data-label="Hùn phước" className="whitespace-nowrap px-3 py-2 text-right font-medium text-emerald-700">
                  {money(campaign.income)}
                </td>
                <td data-label="Tổng chi" className="whitespace-nowrap px-3 py-2 text-right text-amber-700">
                  {money(campaign.expenses)}
                </td>
                <td data-label="Hoàn lại" className="whitespace-nowrap px-3 py-2 text-right text-rose-700">
                  {money(campaign.refunds)}
                </td>
                <td data-label="Còn lại" className="whitespace-nowrap px-3 py-2 text-right font-semibold text-zinc-950">
                  {money(campaign.balance)}
                </td>
                <td data-label="GD" className="whitespace-nowrap px-3 py-2 text-right text-zinc-600">
                  {campaign.transactionCount.toLocaleString("vi-VN")}
                </td>
                <td data-label="Link công khai" className="whitespace-nowrap px-3 py-2 text-right">
                  <a
                    href={publicCampaignPath(campaign.code, campaign.bankName)}
                    target="_blank"
                    rel="noreferrer"
                    onClick={(event) => event.stopPropagation()}
                    className="inline-flex items-center justify-center gap-1 rounded-md border border-zinc-300 bg-white px-2 py-1 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    Thí chủ xem
                  </a>
                </td>
                <td data-label="Sửa" className="whitespace-nowrap px-3 py-2 text-right text-zinc-500">
                  <button
                    type="button"
                    aria-label={`Cài đặt thiện pháp ${campaign.code}`}
                    title="Cài đặt thiện pháp"
                    onClick={(event) => { event.stopPropagation(); onSelect(campaign); }}
                    onKeyDown={(event) => event.stopPropagation()}
                    className="campaign-settings-button inline-flex items-center justify-center rounded-md border border-zinc-300 bg-white text-zinc-700 hover:bg-zinc-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600"
                  >
                    <Settings className="h-5 w-5" />
                  </button>
                </td>
              </tr>
            ))}
            {campaigns.length === 0 ? (
              <tr>
                <td colSpan={12} className="px-3 py-8 text-center text-zinc-500">
                  Chưa có thiện pháp nào.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function DebitTransactionTable({
  bank,
  transactions,
  campaigns,
  pendingTransactionId,
  onAssign,
  onSplit,
  onLinkRefund,
}: {
  bank: BankScope;
  transactions: TransactionSummary[];
  campaigns: CampaignSummary[];
  pendingTransactionId: string | null;
  onAssign: (transactionId: string, campaignId: string | null, outflowType?: "DONATION" | "REFUND") => void;
  onSplit: (transaction: TransactionSummary) => void;
  onLinkRefund: (transaction: TransactionSummary) => void;
}) {
  const sortedCampaigns = sortCampaignsForSelection(campaigns);
  const [detailTransaction, setDetailTransaction] = useState<TransactionSummary | null>(null);

  return (
    <>
      <div className="mt-4 overflow-hidden rounded-md border border-zinc-200">
        <div className="w-full">
        <table className="responsive-data-table debit-data-table w-full text-left text-sm">
          <thead className="sticky top-0 bg-zinc-50 text-xs uppercase text-zinc-500">
            <tr>
              <th className="px-3 py-2">Ngày</th>
              <th className="px-3 py-2">Nội dung chuyển khoản</th>
              <th className="px-3 py-2">Chi tiết</th>
              <th className="px-3 py-2 text-right">Nợ</th>
              <th className="px-3 py-2">Thiện pháp</th>
              <th className="px-3 py-2">Loại chuyển ra</th>
              <th className="px-3 py-2">Gán / liên kết</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100 bg-white">
            {transactions.map((transaction) => (
              <tr
                key={transaction.id}
                className={transaction.campaign ? "hover:bg-zinc-50" : "bg-amber-50/60 hover:bg-amber-50"}
              >
                <td data-label="Ngày" className="whitespace-nowrap px-3 py-2 align-top text-zinc-600">
                  {dateOnly(transaction.transactionDate)}
                </td>
                <td data-label="Nội dung chuyển khoản" className="max-w-md px-3 py-2 align-top">
                  <div className="whitespace-pre-wrap break-words font-medium text-zinc-900">
                    {transaction.description}
                  </div>
                </td>
                <td data-label="Chi tiết" className="whitespace-nowrap px-3 py-2 align-top text-xs">
                  <button
                    type="button"
                    onClick={() => setDetailTransaction(transaction)}
                    className="max-w-52 truncate rounded-md border border-zinc-200 bg-zinc-50 px-2.5 py-1.5 font-mono text-zinc-600 transition hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-800"
                    title="Mở chi tiết giao dịch"
                  >
                    {transaction.detail || "Xem chi tiết"}
                  </button>
                </td>
                <td data-label="Nợ" className="whitespace-nowrap px-3 py-2 text-right align-top font-medium text-amber-700">
                  {money(transaction.debitAmount)}
                </td>
                <td data-label="Thiện pháp" className="px-3 py-2 align-top">
                  {transaction.allocations.length ? transaction.allocations.map(item => (
                    <div key={item.id} className="text-xs font-medium text-emerald-800">{item.campaign.code}: {money(item.amount)}</div>
                  )) : transaction.campaign ? (
                    <span className="inline-flex rounded-md border border-emerald-200 bg-emerald-50 px-2 py-1 text-xs font-medium text-emerald-700">
                      {transaction.campaign.code}
                    </span>
                  ) : (
                    <span className="inline-flex rounded-md border border-amber-200 bg-amber-50 px-2 py-1 text-xs font-medium text-amber-700">
                      Chưa gán
                    </span>
                  )}
                </td>
                <td data-label="Loại chuyển ra" className="px-3 py-2 align-top">
                  <select
                    value={transaction.outflowType}
                    disabled={pendingTransactionId === transaction.id}
                    onChange={(event) =>
                      onAssign(
                        transaction.id,
                        transaction.campaign?.id ?? null,
                        event.target.value as "DONATION" | "REFUND",
                      )
                    }
                    className="w-32 rounded-md border border-zinc-300 bg-white px-2 py-1.5 text-xs outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100"
                  >
                    <option value="DONATION">Cúng dường</option>
                    <option value="REFUND">Hoàn lại</option>
                  </select>
                </td>
                <td data-label="Gán / liên kết" className="px-3 py-2 align-top">
                  <div className="flex flex-col items-start gap-2">
                    <SearchableCampaignSelect campaigns={sortedCampaigns} value={transaction.campaign?.id ?? ""}
                      label={`Gán thiện pháp cho khoản chi ${transaction.id}`} placeholder={transaction.allocations.length ? "Đã chia" : "Chưa gán"}
                      disabled={pendingTransactionId === transaction.id}
                      onChange={(value) => onAssign(transaction.id, value || null, transaction.outflowType)} />
                    {pendingTransactionId === transaction.id ? (
                      <span className="inline-flex items-center gap-1 whitespace-nowrap text-xs font-medium text-emerald-700">
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        Đang lưu...
                      </span>
                    ) : null}
                    {transaction.outflowType === "DONATION" && (
                      <button type="button" disabled={pendingTransactionId === transaction.id} onClick={() => onSplit(transaction)}
                        className="rounded-md border border-sky-200 bg-sky-50 px-2 py-1.5 text-xs font-medium text-sky-700">Chia khoản chi</button>
                    )}
                    {transaction.outflowType === "REFUND" && transaction.campaign ? (
                      <button
                        type="button"
                        onClick={() => onLinkRefund(transaction)}
                        className="inline-flex items-center gap-1.5 rounded-md border border-sky-200 bg-sky-50 px-2 py-1.5 text-xs font-medium text-sky-700 hover:bg-sky-100"
                      >
                        <Link2 className="h-3.5 w-3.5" />
                        {transaction.refundLinks.length > 0
                          ? `Đã liên kết ${money(transaction.refundLinks.reduce((sum, link) => sum + link.amount, 0))}`
                          : "Liên kết khoản nhận"}
                      </button>
                    ) : null}
                  </div>
                </td>
              </tr>
            ))}
            {transactions.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-3 py-10 text-center text-zinc-500">
                  Chưa có khoản chi nào từ cột NỢ trong sao kê.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
        </div>
      </div>
      {detailTransaction ? (
        <StatementReceiptModal bank={bank} transaction={detailTransaction} onClose={() => setDetailTransaction(null)} />
      ) : null}
    </>
  );
}


function FundSummaryTable({ data }: { data: DashboardData }) {
  const totalCampaignIncome = data.campaigns.reduce((sum, campaign) => sum + campaign.income, 0);
  const totalCampaignRefunds = data.campaigns.reduce((sum, campaign) => sum + campaign.refunds, 0);
  const totalExpenses = data.overview.totalExpenses;
  const openingBalance = data.ledger?.openingBalance ?? 0;
  const currentAmount = openingBalance + totalCampaignIncome + totalCampaignRefunds - totalExpenses;
  const bankDifference = data.overview.bankBalance - currentAmount;

  const rows = [
    ...(data.ledger ? [{ label: "Số dư chuyển sang", value: openingBalance, note: `Đầu ngày ${dateOnly(data.ledger.trackingFrom)}, không tính là khoản hùn phước mới.`, className: "text-zinc-950" }] : []),
    {
      label: "Tổng hùn phước sau hoàn lại",
      value: totalCampaignIncome,
      note: "Tổng tiền vào của các thiện pháp sau khi trừ hoàn lại.",
      className: "text-emerald-700",
    },
    {
      label: "Tổng chi đã ghi nhận",
      value: totalExpenses,
      note: "Cộng cột NỢ trong sao kê.",
      className: "text-amber-700",
    },
    {
      label: "Số tiền hiện tại",
      value: currentAmount,
      note: data.ledger ? "Số dư chuyển sang cộng thu và hoàn lại, rồi trừ toàn bộ chi từ mốc theo dõi." : "Hùn phước cộng hoàn lại rồi trừ toàn bộ cột NỢ, để không trừ hoàn hai lần.",
      className: "text-zinc-950",
    },
    {
      label: "Số dư tài khoản ngân hàng",
      unknown: !data.bankAccount?.balanceAsOf,
      value: data.overview.bankBalance,
      note: data.bankAccounts.length
        ? data.bankAccounts.map((account) => `${account.bankName} ${account.accountNumber}`).join(" · ")
        : "Chưa có thông tin tài khoản từ sao kê.",
      className: "text-zinc-950",
    },
    {
      label: "Chênh lệch tài khoản và sổ theo dõi",
      unknown: !data.bankAccount?.balanceAsOf,
      value: bankDifference,
      note: "Số dư ngân hàng trừ số tiền hiện tại theo thu chi.",
      className: bankDifference === 0 ? "text-zinc-700" : "text-rose-700",
    },
    {
      label: "Thu chưa phân loại",
      value: data.overview.unmatchedIncome,
      note: "Khoản thu chưa nằm trong tổng thu thiện pháp.",
      className: "text-rose-700",
    },
    {
      label: "Chi từ sao kê chưa gán",
      value: data.overview.unmatchedDebit,
      note: "Dòng NỢ chưa được gán vào thiện pháp nào.",
      className: "text-amber-700",
    },
  ];

  return (
    <div className="mt-4 overflow-hidden rounded-md border border-zinc-200">
      <table className="responsive-data-table summary-data-table w-full text-left text-sm">
        <thead className="bg-zinc-50 text-xs uppercase text-zinc-500">
          <tr>
            <th className="px-3 py-2">Khoản mục</th>
            <th className="px-3 py-2">Cách tính / ghi chú</th>
            <th className="px-3 py-2 text-right">Số tiền</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-zinc-100 bg-white">
          {rows.map((row) => (
            <tr key={row.label}>
              <td data-label="Khoản mục" className="px-3 py-2 font-medium text-zinc-900">{row.label}</td>
              <td data-label="Cách tính / ghi chú" className="px-3 py-2 text-zinc-500">{row.note}</td>
              <td data-label="Số tiền" className={`whitespace-nowrap px-3 py-2 text-right font-semibold ${row.className}`}>
                {row.unknown ? "Chưa có số dư" : money(row.value)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function RefundLinkModal({
  transaction,
  isSaving,
  onClose,
  onSave,
}: {
  transaction: TransactionSummary;
  isSaving: boolean;
  onClose: () => void;
  onSave: (
    transactionId: string,
    links: { originalTransactionId: string; amount: number }[],
  ) => Promise<void>;
}) {
  const [data, setData] = useState<RefundCandidatesResponse | null>(null);
  const [rows, setRows] = useState<RefundLinkRow[]>([]);
  const [query, setQuery] = useState("");
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void fetch(`/api/transactions/${transaction.id}/refund-links`)
      .then((response) => readJson<RefundCandidatesResponse>(response))
      .then((response) => {
        if (!active) return;
        setData(response);
        setRows(
          response.links.length > 0
            ? response.links.map((link) => ({
                originalTransactionId: link.originalTransactionId,
                amount: String(link.amount),
              }))
            : [{ originalTransactionId: "", amount: "" }],
        );
      })
      .catch((error) => {
        if (active) setLoadError(getErrorMessage(error));
      });
    return () => {
      active = false;
    };
  }, [transaction.id]);

  const normalizedQuery = normalizeTransferText(query);
  const visibleCandidates = (data?.candidates ?? []).filter((candidate) =>
    !normalizedQuery || normalizeTransferText(
      `${candidate.description} ${candidate.detail} ${dateOnly(candidate.transactionDate)}`,
    ).includes(normalizedQuery),
  );
  const linkedTotal = rows.reduce((sum, row) => sum + (Number(row.amount) || 0), 0);
  const selectedIds = rows.map((row) => row.originalTransactionId).filter(Boolean);
  const isValid = Boolean(data) && rows.length > 0 && rows.every((row) => {
    const candidate = data?.candidates.find((item) => item.id === row.originalTransactionId);
    return candidate && Number(row.amount) > 0 && Number(row.amount) <= candidate.refundableAmount;
  }) && new Set(selectedIds).size === selectedIds.length &&
    Math.round(linkedTotal * 100) === Math.round((data?.refundAmount ?? 0) * 100);

  function updateRow(index: number, patch: Partial<RefundLinkRow>) {
    setRows((current) => current.map((row, rowIndex) => rowIndex === index ? { ...row, ...patch } : row));
  }

  function selectCandidate(index: number, candidateId: string) {
    const candidate = data?.candidates.find((item) => item.id === candidateId);
    const otherTotal = rows.reduce(
      (sum, row, rowIndex) => sum + (rowIndex === index ? 0 : Number(row.amount) || 0),
      0,
    );
    const amount = candidate
      ? Math.min(candidate.refundableAmount, Math.max(0, (data?.refundAmount ?? 0) - otherTotal))
      : 0;
    updateRow(index, {
      originalTransactionId: candidateId,
      amount: amount > 0 ? String(amount) : "",
    });
  }

  useModalEscape(onClose, 70);
  return (
    <div className="fixed inset-0 z-[70] flex items-start justify-center overflow-y-auto bg-zinc-950/40 px-3 py-5 sm:px-4 sm:py-8">
      <div className="w-full max-w-4xl rounded-md border border-zinc-200 bg-white shadow-xl">
        <div className="flex items-start justify-between gap-3 border-b border-zinc-200 px-4 py-4 sm:px-5">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-zinc-950">Liên kết khoản hoàn</h2>
            <p className="mt-1 text-sm text-zinc-500">
              Khoản hoàn: <strong className="text-amber-700">{money(transaction.debitAmount)}</strong>
              {transaction.campaign ? ` · ${transaction.campaign.code}` : ""}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-zinc-200 text-zinc-600 hover:bg-zinc-50"
            aria-label="Đóng"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form
          className="space-y-4 px-4 py-4 sm:px-5"
          onSubmit={(event) => {
            event.preventDefault();
            if (!isValid) return;
            void onSave(transaction.id, rows.map((row) => ({
              originalTransactionId: row.originalTransactionId,
              amount: Number(row.amount),
            })));
          }}
        >
          <div className="rounded-md bg-zinc-50 p-3 text-sm leading-6 text-zinc-700">
            {transaction.description}
          </div>

          {loadError ? (
            <div className="rounded-md border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">{loadError}</div>
          ) : !data ? (
            <div className="flex items-center justify-center gap-2 py-10 text-sm text-zinc-500">
              <Loader2 className="h-4 w-4 animate-spin" /> Đang tải các khoản nhận...
            </div>
          ) : (
            <>
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-zinc-400" />
                <input
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Tìm thí chủ, nội dung chuyển khoản, mã giao dịch..."
                  className="w-full rounded-md border border-zinc-300 bg-white py-2 pl-9 pr-3 text-sm outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100"
                />
              </div>

              <div className="space-y-3">
                {rows.map((row, index) => {
                  const selectedCandidate = data.candidates.find((candidate) => candidate.id === row.originalTransactionId);
                  const options = selectedCandidate && !visibleCandidates.some((candidate) => candidate.id === selectedCandidate.id)
                    ? [selectedCandidate, ...visibleCandidates]
                    : visibleCandidates;
                  return (
                    <div key={index} className="rounded-md border border-zinc-200 p-3">
                      <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_180px_auto]">
                        <select
                          value={row.originalTransactionId}
                          onChange={(event) => selectCandidate(index, event.target.value)}
                          className="min-w-0 rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-600"
                          required
                        >
                          <option value="">Chọn khoản nhận vào</option>
                          {options.map((candidate) => (
                            <option
                              key={candidate.id}
                              value={candidate.id}
                              disabled={
                                (selectedIds.includes(candidate.id) && candidate.id !== row.originalTransactionId) ||
                                candidate.refundableAmount <= 0
                              }
                            >
                              {dateOnly(candidate.transactionDate)} · {money(candidate.refundableAmount)} còn lại · {candidate.description}
                            </option>
                          ))}
                        </select>
                        <input
                          type="number"
                          min="1"
                          step="1"
                          max={selectedCandidate?.refundableAmount}
                          value={row.amount}
                          onChange={(event) => updateRow(index, { amount: event.target.value })}
                          placeholder="Số tiền hoàn"
                          className="min-w-0 rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-600"
                          required
                        />
                        <button
                          type="button"
                          disabled={rows.length <= 1}
                          onClick={() => setRows((current) => current.filter((_, rowIndex) => rowIndex !== index))}
                          className="inline-flex h-10 w-10 items-center justify-center rounded-md border border-zinc-200 text-zinc-500 hover:bg-zinc-50 disabled:opacity-30"
                          aria-label="Xóa liên kết"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                      {selectedCandidate ? (
                        <div className="mt-2 grid gap-1 text-xs text-zinc-500 sm:grid-cols-3">
                          <span>Nhận: {money(selectedCandidate.originalAmount)}</span>
                          <span>Đã hoàn trước: {money(selectedCandidate.refundedAmount)}</span>
                          <span>Có thể hoàn: {money(selectedCandidate.refundableAmount)}</span>
                          <span className="break-words sm:col-span-3">{selectedCandidate.description}</span>
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={() => setRows((current) => [...current, { originalTransactionId: "", amount: "" }])}
                className="inline-flex items-center gap-1 rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-50"
              >
                <Plus className="h-4 w-4" /> Thêm khoản nhận
              </button>

              <div className="grid grid-cols-2 gap-2 rounded-md border border-zinc-200 bg-zinc-50 p-3 text-sm">
                <div>
                  <div className="text-zinc-500">Đã liên kết</div>
                  <div className="mt-1 font-semibold text-zinc-950">{money(linkedTotal)}</div>
                </div>
                <div className="text-right">
                  <div className="text-zinc-500">Còn phải liên kết</div>
                  <div className={`mt-1 font-semibold ${linkedTotal === data.refundAmount ? "text-emerald-700" : "text-rose-700"}`}>
                    {money(data.refundAmount - linkedTotal)}
                  </div>
                </div>
              </div>
            </>
          )}

          <div className="flex flex-col-reverse gap-2 border-t border-zinc-100 pt-4 sm:flex-row sm:justify-end">
            <button type="button" onClick={onClose} className="rounded-md border border-zinc-300 px-4 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-50">
              Hủy
            </button>
            <button
              disabled={!isValid || isSaving}
              className="inline-flex items-center justify-center gap-2 rounded-md bg-emerald-700 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Link2 className="h-4 w-4" />}
              Lưu liên kết
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function AllocationModal({
  transaction,
  campaigns,
  isSaving,
  onClose,
  onSave,
}: {
  transaction: TransactionSummary;
  campaigns: CampaignSummary[];
  isSaving: boolean;
  onClose: () => void;
  onSave: (
    transactionId: string,
    allocations: { campaignId: string; amount: number }[],
  ) => Promise<void>;
}) {
  const isExpense = transaction.debitAmount > 0;
  const total = isExpense ? transaction.debitAmount : transaction.creditAmount;
  const availableCampaigns = sortCampaignsForSelection(
    campaigns.filter(campaign => isExpense || campaign.status !== "COMPLETED"),
  );
  const [rows, setRows] = useState<AllocationRow[]>(() => {
    if (transaction.allocations.length >= 2) return transaction.allocations.map(item => ({
      campaignId: item.campaign.id, amount: String(item.amount),
    }));
    if (isExpense && transaction.suggestedSplit) return transaction.suggestedSplit.map(item => ({
      campaignId: availableCampaigns.find(c => c.code.toUpperCase() === item.code)?.id ?? "",
      amount: String(item.amount),
    }));
    return [{ campaignId: "", amount: "" }, { campaignId: "", amount: "" }];
  });
  const allocatedTotal = rows.reduce((sum, row) => sum + (Number(row.amount) || 0), 0);
  const remaining = total - allocatedTotal;
  const selectedCampaignIds = rows.map((row) => row.campaignId).filter(Boolean);
  const isValid =
    rows.length >= 2 &&
    rows.every((row) => row.campaignId && Number(row.amount) > 0) &&
    new Set(selectedCampaignIds).size === selectedCampaignIds.length &&
    Math.round(allocatedTotal * 100) === Math.round(total * 100);

  function updateRow(index: number, patch: Partial<AllocationRow>) {
    setRows((current) =>
      current.map((row, rowIndex) => (rowIndex === index ? { ...row, ...patch } : row)),
    );
  }

  useModalEscape(onClose, 60);
  return (
    <div className="fixed inset-0 z-[60] flex items-start justify-center overflow-y-auto bg-zinc-950/40 px-4 py-8">
      <div className="w-full max-w-2xl rounded-md border border-zinc-200 bg-white shadow-xl">
        <div className="flex items-start justify-between gap-3 border-b border-zinc-200 px-5 py-4">
          <div>
            <h2 className="text-base font-semibold text-zinc-950">{isExpense ? "Chia khoản chi" : "Chia giao dịch"} cho nhiều thiện pháp</h2>
            <p className="mt-1 text-sm text-zinc-500">
              Số tiền giao dịch: <strong className="text-zinc-900">{money(total)}</strong>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-zinc-200 text-zinc-600 hover:bg-zinc-50"
            aria-label="Đóng"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form
          className="space-y-4 px-5 py-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (!isValid) return;
            void onSave(
              transaction.id,
              rows.map((row) => ({ campaignId: row.campaignId, amount: Number(row.amount) })),
            );
          }}
        >
          <p className="rounded-md bg-zinc-50 p-3 text-sm leading-6 text-zinc-600">
            {transaction.description}
          </p>

          <div className="space-y-2">
            {rows.map((row, index) => (
              <div key={index} className="grid grid-cols-[1fr_1fr_auto] gap-2">
                <SearchableCampaignSelect campaigns={availableCampaigns} value={row.campaignId}
                  label={`Thiện pháp nhận phân bổ ${index + 1}`} placeholder="Chọn thiện pháp"
                  onChange={(value) => updateRow(index, { campaignId: value })}
                  disabledCampaignIds={selectedCampaignIds} required />
                <input
                  type="number"
                  min="1"
                  step="1"
                  value={row.amount}
                  onChange={(event) => updateRow(index, { amount: event.target.value })}
                  placeholder="Số tiền"
                  className="min-w-0 rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-600"
                  required
                />
                <button
                  type="button"
                  disabled={rows.length <= 2}
                  onClick={() => setRows((current) => current.filter((_, rowIndex) => rowIndex !== index))}
                  className="inline-flex h-10 w-10 items-center justify-center rounded-md border border-zinc-200 text-zinc-500 hover:bg-zinc-50 disabled:opacity-30"
                  aria-label="Xóa phần phân bổ"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setRows((current) => [...current, { campaignId: "", amount: "" }])}
            className="inline-flex items-center gap-1 rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-50"
          >
            <Plus className="h-4 w-4" />
            Thêm thiện pháp
          </button>

          <div className="grid grid-cols-2 gap-2 rounded-md border border-zinc-200 bg-zinc-50 p-3 text-sm">
            <div>
              <div className="text-zinc-500">Đã phân bổ</div>
              <div className="mt-1 font-semibold text-zinc-950">{money(allocatedTotal)}</div>
            </div>
            <div className="text-right">
              <div className="text-zinc-500">Còn lại</div>
              <div className={`mt-1 font-semibold ${remaining === 0 ? "text-emerald-700" : "text-rose-700"}`}>
                {money(remaining)}
              </div>
            </div>
          </div>

          <div className="flex justify-end gap-2 border-t border-zinc-100 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-zinc-300 bg-white px-4 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-50"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={!isValid || isSaving}
              className="inline-flex items-center gap-2 rounded-md bg-zinc-950 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {isSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              Lưu phân bổ
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function sortCampaignsForSelection(campaigns: CampaignSummary[]) {
  return [...campaigns].sort((left, right) => {
    const statusDifference =
      selectionStatusPriority[left.status] - selectionStatusPriority[right.status];
    if (statusDifference !== 0) return statusDifference;
    return left.code.localeCompare(right.code, "vi");
  });
}

function campaignOptionLabel(campaign: CampaignSummary) {
  const marker = campaign.status === "ACTIVE" ? "●" : "○";
  return `${marker} ${campaign.code} — ${selectionStatusLabels[campaign.status]}`;
}

async function copyToClipboard(text: string) {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through for browsers that block Clipboard API access.
    }
  }

  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.setAttribute("readonly", "");
  textarea.style.position = "fixed";
  textarea.style.opacity = "0";
  document.body.appendChild(textarea);
  textarea.select();
  const didCopy = document.execCommand("copy");
  textarea.remove();
  return didCopy;
}

function SearchableCampaignSelect({ campaigns, value, onChange, label, placeholder, disabled = false, disabledCampaignIds = [], required = false }: {
  campaigns: CampaignSummary[];
  value: string;
  onChange: (value: string) => void;
  label: string;
  placeholder: string;
  disabled?: boolean;
  disabledCampaignIds?: string[];
  required?: boolean;
}) {
  const [query, setQuery] = useState("");
  const normalizedQuery = normalizeTransferText(query);
  const matches = campaigns.filter((campaign) => normalizeTransferText(`${campaign.code} ${campaign.name}`).includes(normalizedQuery));
  const selected = campaigns.find((campaign) => campaign.id === value);
  // Keep the current value available while searching so filtering never unassigns it.
  const options = selected && !matches.some((campaign) => campaign.id === value) ? [selected, ...matches] : matches;
  return (
    <div className="w-full min-w-0 space-y-1 sm:min-w-48">
      <div className="relative">
        <Search className="pointer-events-none absolute left-2 top-2.5 h-3.5 w-3.5 text-zinc-400" />
        <input type="search" value={query} disabled={disabled} onChange={(event) => setQuery(event.target.value)}
          aria-label={`Tìm kiếm: ${label}`} placeholder="Tìm mã hoặc tên thiện pháp..."
          className="min-h-9 w-full rounded-md border border-zinc-300 bg-white py-2 pl-7 pr-2 text-xs disabled:opacity-60" />
      </div>
      <select value={value} onChange={(event) => { onChange(event.target.value); setQuery(""); }}
        aria-label={label} disabled={disabled} required={required}
        title={selected ? `${selected.code} — ${selected.name}` : placeholder}
        className={`min-h-10 w-full rounded-md border px-2 py-2 text-xs font-medium disabled:opacity-60 ${campaignSelectClassName(value, campaigns)}`}>
        <option value="">{placeholder}</option>
        <CampaignOptionGroups campaigns={options} currentCampaignId={value} disabledCampaignIds={disabledCampaignIds} />
      </select>
      {selected ? <p className="break-words text-xs leading-5 text-zinc-600">{selected.name}</p> : null}
      {normalizedQuery && matches.length === 0 ? <p role="status" className="text-xs text-zinc-500">Không tìm thấy thiện pháp phù hợp.</p> : null}
    </div>
  );
}

function CampaignOptionGroups({
  campaigns,
  currentCampaignId,
  disabledCampaignIds = [],
  showName = true,
}: {
  campaigns: CampaignSummary[];
  currentCampaignId?: string;
  disabledCampaignIds?: string[];
  showName?: boolean;
}) {
  const activeCampaigns = campaigns.filter((campaign) => campaign.status === "ACTIVE");
  const inactiveCampaigns = campaigns.filter((campaign) => campaign.status !== "ACTIVE");

  const renderOption = (campaign: CampaignSummary) => (
    <option
      key={campaign.id}
      value={campaign.id}
      disabled={
        disabledCampaignIds.includes(campaign.id) && campaign.id !== currentCampaignId
      }
    >
      {campaignOptionLabel(campaign)}{showName ? ` — ${campaign.name}` : ""}
    </option>
  );

  return (
    <>
      {activeCampaigns.length > 0 ? (
        <optgroup label="● ĐANG HOẠT ĐỘNG">
          {activeCampaigns.map(renderOption)}
        </optgroup>
      ) : null}
      {inactiveCampaigns.length > 0 ? (
        <optgroup label="○ KHÔNG HOẠT ĐỘNG">
          {inactiveCampaigns.map(renderOption)}
        </optgroup>
      ) : null}
    </>
  );
}

function campaignSelectClassName(campaignId: string | undefined, campaigns: CampaignSummary[]) {
  const campaign = campaigns.find((item) => item.id === campaignId);
  if (!campaign) return "border-zinc-300 bg-white text-zinc-700";
  if (campaign.status === "ACTIVE") {
    return "border-emerald-300 bg-emerald-50 text-emerald-800";
  }
  if (campaign.status === "PAUSED") {
    return "border-amber-300 bg-amber-50 text-amber-800";
  }
  return "border-zinc-300 bg-zinc-100 text-zinc-600";
}

function CombinedCampaignStatementTemplate({ campaigns, onSelect, headerActions }: {
  campaigns: CampaignSummary[];
  onSelect: (campaign: CampaignSummary) => void;
  headerActions: React.ReactNode;
}) {
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [campaignTab, setCampaignTab] = useState<"current" | "completed">("current");
  const [campaignQuery, setCampaignQuery] = useState("");
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState<string | null>(null);
  const activeCampaigns = sortCampaignsForSelection(campaigns.filter((campaign) => campaign.status === "ACTIVE"));
  const completedCampaigns = campaigns.filter((campaign) => campaign.status === "COMPLETED" && campaign.balance === 0);
  const currentCampaigns = campaigns.filter((campaign) => campaign.status !== "COMPLETED" || campaign.balance !== 0);
  const normalizedQuery = normalizeTransferText(campaignQuery);
  const visibleCampaigns = (campaignTab === "current" ? currentCampaigns : completedCampaigns)
    .filter((campaign) => normalizeTransferText(`${campaign.code} ${campaign.name}`).includes(normalizedQuery));
  const selectableCampaigns = visibleCampaigns;
  const selected = selectedStatementCampaigns(campaigns, selectedIds);
  const ready = selected.length > 0;
  const statement = buildCombinedCampaignStatement(campaigns, selectedIds);

  function select(ids: string[]) {
    setSelectedIds(ids);
    setCopied(false);
    setCopyError(null);
  }

  async function handleCopy() {
    if (!ready) return;
    try {
      if (!await copyToClipboard(statement)) throw new Error("Không sao chép được. Bạn có thể chọn nội dung bên dưới để sao chép thủ công.");
      setCopied(true);
      setCopyError(null);
    } catch (error) {
      setCopyError(getErrorMessage(error));
    }
  }

  return (
    <Panel>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <PanelTitle icon={Settings} title="Danh sách thiện pháp" />
          <p className="mt-1 text-sm text-zinc-500">Tích chọn thiện pháp trong bảng để copy sao kê tổng hợp.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" disabled={!ready} onClick={() => void handleCopy()} className="inline-flex items-center justify-center gap-2 rounded-md bg-zinc-950 px-3 py-2 text-sm font-medium text-white hover:bg-zinc-800 disabled:opacity-50">
            {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
            <span aria-live="polite">{copied ? "Đã copy" : `Copy sao kê tổng hợp${selected.length ? ` (${selected.length})` : ""}`}</span>
          </button>
          {headerActions}
        </div>
      </div>
      <div className="relative mt-4 sm:ml-auto sm:max-w-sm">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
        <input type="search" value={campaignQuery} onChange={(event) => setCampaignQuery(event.target.value)} aria-label="Tìm thiện pháp theo mã hoặc tên" placeholder="Tìm theo tên thiện pháp..." className="min-h-11 w-full rounded-md border border-zinc-300 bg-white py-2 pl-9 pr-3 text-sm" />
      </div>
      <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2" aria-label="Lọc danh sách thiện pháp">
        {([
          { value: "current", label: "Đang hoạt động / còn số dư", count: currentCampaigns.length },
          { value: "completed", label: "Hoàn tất · hết số dư", count: completedCampaigns.length },
        ] as const).map((tab) => (
          <button key={tab.value} type="button" aria-pressed={campaignTab === tab.value} onClick={() => setCampaignTab(tab.value)} className={`min-h-11 rounded-md border px-3 py-2 text-sm font-medium transition-colors ${campaignTab === tab.value ? "border-indigo-600 bg-indigo-600 text-white" : "border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50"}`}>
            {tab.label} ({tab.count.toLocaleString("vi-VN")})
          </button>
        ))}
      </div>
      {selectableCampaigns.length ? <>
        <div className="mt-4 flex items-center gap-3 text-sm">
          <button type="button" onClick={() => select([...new Set([...selectedIds, ...selectableCampaigns.map((campaign) => campaign.id)])])} className="font-medium text-emerald-700 hover:underline">Chọn tất cả đang hiển thị</button>
          <button type="button" onClick={() => select([])} className="text-zinc-500 hover:underline">Bỏ chọn</button>
          <span className="text-zinc-500">Đã chọn {selected.length}/{campaigns.length}</span>
        </div>

      </> : null}
      <CampaignTable campaigns={visibleCampaigns} onSelect={onSelect} selectedIds={selectedIds} onToggleStatement={(id, checked) => select(checked ? [...selectedIds, id] : selectedIds.filter((item) => item !== id))} />
      {copyError ? <p role="alert" className="mt-3 text-sm text-rose-700">{copyError}</p> : null}
      {ready ? <section className="mt-4 overflow-hidden rounded-md border border-zinc-200">
        <div className="flex items-center justify-between gap-3 border-b border-zinc-200 bg-white px-3 py-2">
          <span className="text-sm font-medium text-zinc-700">Nội dung sao kê · {selected.length} thiện pháp</span>
          <button type="button" onClick={() => void handleCopy()} aria-label="Copy sao kê tổng hợp" className="inline-flex shrink-0 items-center justify-center gap-2 rounded-md bg-zinc-950 px-3 py-2 text-sm font-medium text-white hover:bg-zinc-800">
            {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
            <span aria-live="polite">{copied ? "Đã copy" : "Copy"}</span>
          </button>
        </div>
        <div role="textbox" aria-readonly="true" aria-label="Nội dung sao kê tổng hợp" className="max-h-[36rem] select-text overflow-y-auto whitespace-pre-wrap break-words bg-zinc-50 p-4 text-sm leading-6 text-zinc-800">{statement}</div>
      </section> : selected.length === 0 && activeCampaigns.length > 0 ? <p className="mt-4 text-sm text-zinc-500">Chọn thiện pháp để xem trước nội dung sao kê.</p> : null}
    </Panel>
  );
}

function CampaignStatementTemplate({ campaign }: { campaign: CampaignSummary }) {
  const [copied, setCopied] = useState(false);
  const [expenses, setExpenses] = useState<StatementExpense[] | null>(null);
  const [expenseError, setExpenseError] = useState<string | null>(null);
  const includesExpenseDetails = campaign.bankName !== "MBBANK" && campaign.code.toLocaleLowerCase("vi-VN") === "tp04";
  const sortedExpenses = useMemo(() =>
    [...(expenses ?? [])].sort((left, right) =>
      new Date(right.transactionDate).getTime() - new Date(left.transactionDate).getTime(),
    ),
  [expenses]);
  const expensesMatchTotal = expenses?.reduce((sum, expense) => sum + expense.amount, 0) === campaign.expenses;
  const isStatementReady = !includesExpenseDetails || (expenses !== null && expensesMatchTotal);
  const statement = buildCampaignStatement(campaign, sortedExpenses);

  useEffect(() => {
    if (!includesExpenseDetails) return;

    const controller = new AbortController();
    fetch(`/api/campaigns/${campaign.id}/statement-expenses`, { signal: controller.signal })
      .then((response) => readJson<{ transactions: StatementExpense[] }>(response))
      .then(({ transactions }) => setExpenses(transactions))
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setExpenseError(getErrorMessage(error));
      });

    return () => controller.abort();
  }, [campaign.id, includesExpenseDetails]);

  async function handleCopy() {
    if (!isStatementReady) return;
    const didCopy = await copyToClipboard(statement);
    if (!didCopy) return;

    setCopied(true);
    window.setTimeout(() => setCopied(false), 2_000);
  }

  return (
    <section className="overflow-hidden rounded-md border border-[#e3c8d4] bg-[#fffafb]">
      <div className="flex flex-col gap-3 border-b border-[#ecd8e1] px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 className="text-sm font-semibold text-[#4c173b]">Mẫu sao kê để chia sẻ</h3>
          <p className="mt-1 text-xs leading-5 text-zinc-500">
            Mẫu tự cập nhật tổng hùn phước và link công khai của thiện pháp này.
          </p>
        </div>
      </div>
      {includesExpenseDetails && !expenses ? (
        <p className="px-4 py-2 text-xs text-zinc-600">
          {expenseError ?? "Đang tải chi tiết các khoản cúng dường..."}
        </p>
      ) : null}
      {includesExpenseDetails && expenses && !expensesMatchTotal ? (
        <p className="px-4 py-2 text-xs text-rose-700">
          Tổng chi tiết chưa khớp tổng cúng dường. Vui lòng tải lại trang trước khi sao chép.
        </p>
      ) : null}
      {isStatementReady ? (
        <div className={includesExpenseDetails ? "border-t border-[#ecd8e1]" : undefined}>
          <div className="flex items-center justify-between gap-3 px-4 py-3">
            <h4 className="text-sm font-semibold text-[#4c173b]">Nội dung sao kê dạng văn bản</h4>
            <button
              type="button"
              onClick={() => void handleCopy()}
              aria-label={copied ? "Đã sao chép nội dung sao kê" : "Sao chép nội dung sao kê"}
              title={copied ? "Đã sao chép" : "Sao chép nội dung sao kê"}
              className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md border transition ${
                copied
                  ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                  : "border-[#c998ad] bg-white text-[#6b2349] hover:bg-[#f9eaf1]"
              }`}
            >
              {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
            </button>
          </div>
          <div
            role="textbox"
            aria-readonly="true"
            aria-label={`Mẫu sao kê thiện pháp ${campaign.code}`}
            className={`w-full select-text overflow-y-auto whitespace-pre-wrap break-words border-t border-zinc-100 bg-white px-4 py-2 text-sm leading-5 text-zinc-800 ${includesExpenseDetails ? "max-h-[28rem]" : "h-64"}`}
          >
            {statement.split("\n").map((line, index) => (
              <div key={`${index}-${line}`}>{line || <br />}</div>
            ))}
          </div>
        </div>
      ) : null}
    </section>
  );
}

function CampaignBillManager({ campaign }: { campaign: CampaignSummary }) {
  const [expenses, setExpenses] = useState<StatementExpense[]>([]);
  const [titles, setTitles] = useState<Record<string, string>>({});
  const [bills, setBills] = useState<CampaignBill[] | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/campaigns/${campaign.id}/statement-expenses`, { signal: controller.signal })
      .then((response) => readJson<{ transactions: StatementExpense[] }>(response))
      .then(({ transactions }) => setExpenses(transactions))
      .catch((caught: unknown) => { if (!controller.signal.aborted) setError(getErrorMessage(caught)); });
    fetch(`/api/campaigns/${campaign.id}/bills`, { signal: controller.signal })
      .then((response) => readJson<{ bills: CampaignBill[] }>(response))
      .then(({ bills: loadedBills }) => setBills(loadedBills))
      .catch((caught: unknown) => {
        if (!controller.signal.aborted) setError(getErrorMessage(caught));
      });
    return () => controller.abort();
  }, [campaign.id]);

  async function uploadBills(files: File[], expense: StatementExpense) {
    if (files.length === 0) return;
    setError(null);
    setIsUploading(true);
    try {
      for (const file of files) {
        const formData = new FormData();
        formData.set("file", file);
        formData.set("transactionId", expense.id);
        formData.set("title", titles[expense.id] ?? formatTp04ExpenseDescription(expense.description));
        const result = await readJson<{ bill: CampaignBill }>(await fetch(
          `/api/campaigns/${campaign.id}/bills`,
          { method: "POST", body: formData },
        ));
        setBills((current) => [result.bill, ...(current ?? [])]);
      }

    } catch (caught) {
      setError(getErrorMessage(caught));
    } finally {
      setIsUploading(false);
    }
  }

  async function deleteBill(bill: CampaignBill) {
    if (!window.confirm(`Xóa ảnh bill “${bill.originalName}”?`)) return;
    setError(null);
    setDeletingId(bill.id);
    try {
      await readJson(await fetch(`/api/campaign-bills/${bill.id}`, { method: "DELETE" }));
      setBills((current) => current?.filter((item) => item.id !== bill.id) ?? []);
    } catch (caught) {
      setError(getErrorMessage(caught));
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <section className="overflow-hidden rounded-md border border-[#e3c8d4] bg-[#fffafb]">
      <div className="border-b border-[#ecd8e1] px-4 py-3">
        <h3 className="text-sm font-semibold text-[#4c173b]">Hình ảnh bill chuyển tiền</h3>
        <p className="mt-1 text-xs leading-5 text-zinc-500">
          Ảnh tải lên sẽ tự động xuất hiện tại trang công khai. Hỗ trợ JPG, PNG, WebP; tối đa 4 MB mỗi ảnh.
        </p>
      </div>

      <div className="p-4">
        <div className="space-y-3">
          {expenses.map((expense, index) => (
            <div key={expense.id} className="rounded-md border border-[#e3c8d4] bg-white p-3">
              <p className="text-sm font-semibold">{index + 1}. {formatTp04ExpenseDescription(expense.description)}</p>
              <p className="mt-1 text-xs text-zinc-500">{shortVietnamDate(expense.transactionDate)} · {money(expense.amount)}</p>
              <label className="mt-3 block text-xs">Tên khoản cúng dường hiển thị cùng bill
                <input className="mt-1 w-full rounded border p-2" maxLength={255} value={titles[expense.id] ?? formatTp04ExpenseDescription(expense.description)} onChange={(event) => setTitles((current) => ({ ...current, [expense.id]: event.target.value }))} />
              </label>
              <label className="mt-3 block cursor-pointer rounded border-2 border-dashed border-[#d8b4c4] p-3 text-center text-sm text-[#6b2349]">
                {isUploading ? "Đang tải ảnh lên..." : "Tải bill cho khoản cúng dường này"}
                <input type="file" accept="image/jpeg,image/png,image/webp" multiple disabled={isUploading || !((titles[expense.id] ?? expense.description).trim())} className="sr-only" onChange={(event) => { const files = Array.from(event.currentTarget.files ?? []); event.currentTarget.value = ""; void uploadBills(files, expense); }} />
              </label>
              <div className="mt-3 flex flex-wrap gap-2">
                {bills?.filter((bill) => bill.transactionId === expense.id).map((bill) => (
                  <div key={bill.id} className="rounded border p-2">
                    <a href={`/tp/media/${bill.id}`} target="_blank" rel="noreferrer"><Image src={`/tp/media/${bill.id}`} alt={bill.title ?? expense.description} width={120} height={160} unoptimized className="h-40 w-30 object-contain" /></a>
                    <button type="button" disabled={deletingId === bill.id} onClick={() => void deleteBill(bill)} className="mt-1 text-xs text-rose-600">Xóa bill</button>
                  </div>
                ))}
              </div>
              <p className="mt-2 text-xs text-zinc-500">{bills?.filter((bill) => bill.transactionId === expense.id).length ?? 0} ảnh bill đã tải lên</p>
            </div>
          ))}
          {expenses.length === 0 ? <p className="text-xs text-zinc-500">Chưa có khoản chi cúng dường được gắn với thiện pháp này.</p> : null}
        </div>

        {error ? <p role="alert" className="mt-3 text-xs text-rose-700">{error}</p> : null}
        {bills === null && !error ? <p className="mt-3 text-xs text-zinc-500">Đang tải danh sách ảnh...</p> : null}
        {bills?.length === 0 ? <p className="mt-3 text-xs text-zinc-500">Chưa có ảnh bill nào.</p> : null}
        {bills && bills.some((bill) => !bill.transactionId) ? (
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
            {bills.filter((bill) => !bill.transactionId).map((bill) => (
              <article key={bill.id} className="overflow-hidden rounded-md border border-zinc-200 bg-white">
                <a
                  href={`/tp/media/${bill.id}`}
                  target="_blank"
                  rel="noreferrer"
                  className="relative block aspect-[3/4] bg-zinc-100"
                  title={`Mở ảnh ${bill.originalName}`}
                >
                  <Image
                    src={`/tp/media/${bill.id}`}
                    alt={`Bill chuyển tiền ${bill.originalName}`}
                    fill
                    unoptimized
                    sizes="(max-width: 640px) 50vw, 210px"
                    className="object-contain"
                  />
                </a>
                <div className="flex items-center gap-2 p-2">
                  <p className="min-w-0 flex-1 truncate text-xs text-zinc-600" title={bill.originalName}>
                    {bill.title ?? "Bill chưa gắn khoản cúng dường"}
                  </p>
                  <button
                    type="button"
                    disabled={deletingId === bill.id}
                    onClick={() => void deleteBill(bill)}
                    aria-label={`Xóa ảnh ${bill.originalName}`}
                    className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-rose-600 hover:bg-rose-50 disabled:opacity-50"
                  >
                    {deletingId === bill.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
                  </button>
                </div>
              </article>
            ))}
          </div>
        ) : null}
      </div>
    </section>
  );
}

function CampaignModal({
  state,
  isSaving,
  isDeleting,
  onClose,
  onCreate,
  onUpdate,
  onDelete,
}: {
  state: CampaignModalState;
  isSaving: boolean;
  isDeleting: boolean;
  onClose: () => void;
  onCreate: (event: FormEvent<HTMLFormElement>) => void;
  onUpdate: (event: FormEvent<HTMLFormElement>, campaignId: string) => void;
  onDelete: (campaign: CampaignSummary) => void;
}) {
  const campaign = state.mode === "edit" ? state.campaign : null;
  const canDelete = campaign ? campaign.transactionCount === 0 : false;

  useModalEscape(onClose, 50);
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-zinc-950/40 px-4 py-8">
      <div className="w-full max-w-2xl rounded-md border border-zinc-200 bg-white shadow-xl">
        <div className="flex items-start justify-between gap-3 border-b border-zinc-200 px-5 py-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="rounded-md bg-zinc-100 p-2 text-zinc-700">
                <Tags className="h-4 w-4" />
              </span>
              <h2 className="text-base font-semibold text-zinc-950">
                {campaign ? "Sửa thiện pháp" : "Thêm thiện pháp"}
              </h2>
            </div>
            {campaign ? (
              <>
                <div className="mt-3 grid grid-cols-3 gap-2 text-xs">
                  <MiniStat label="Hùn phước" value={money(campaign.income)} />
                  <MiniStat label="Chi" value={money(campaign.expenses)} />
                  <MiniStat label="GD" value={campaign.transactionCount.toLocaleString("vi-VN")} />
                </div>
                <a
                  href={publicCampaignPath(campaign.code, campaign.bankName)}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-3 inline-flex items-center gap-2 rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm font-medium text-zinc-800 hover:bg-zinc-50"
                >
                  <ExternalLink className="h-4 w-4" />
                  Mở link public
                </a>
              </>
            ) : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-zinc-200 text-zinc-600 hover:bg-zinc-50 hover:text-zinc-950"
            aria-label="Đóng"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form
          key={campaign?.id ?? "create"}
          className="space-y-4 px-5 py-4"
          onSubmit={(event) => (campaign ? onUpdate(event, campaign.id) : onCreate(event))}
        >
          <div className="grid gap-4 md:grid-cols-2">
            <Input name="code" label="Mã" defaultValue={campaign?.code ?? (state.mode === "create" ? state.defaults.code : "")} placeholder="TP31" required />
            <Select name="status" label="Trạng thái" defaultValue={campaign?.status ?? "ACTIVE"}>
              <option value="ACTIVE">Đang chạy</option>
              <option value="PAUSED">Tạm dừng</option>
              <option value="COMPLETED">Hoàn tất</option>
            </Select>
          </div>
          <Input
            name="name"
            label="Tên thiện pháp"
            defaultValue={campaign?.name ?? ""}
            placeholder="Cúng dường y áo..."
            required
          />
          <Textarea
            name="keywords"
            label="Từ khóa"
            rows={5}
            defaultValue={campaign?.keywords.map((keyword) => keyword.keyword).join("\n") ?? (state.mode === "create" ? state.defaults.keywords : "")}
            placeholder={"thien phap 31\nthien phap tp31"}
          />
          <Input name="endDate" type="date" label="Nhận hùn phước đến hết ngày" defaultValue={campaignEndDateInput(campaign?.endDate)} />
          <p className="text-xs leading-5 text-zinc-500">Để trống nếu chưa có hạn nhận. Nhận đến 23:59 ngày đã chọn, theo giờ Việt Nam; sau đó sao kê hiển thị “Đã kết thúc”.</p>
          <Textarea name="description" label="Ghi chú" rows={3} defaultValue={campaign?.description ?? ""} />

          {campaign ? <CampaignPromotionEditor key={campaign.id} campaignId={campaign.id} code={campaign.code} /> : <p className="text-xs text-zinc-500">Tạo thiện pháp trước để lưu poster và nội dung kêu gọi.</p>}

          {TRANSFER_BILLS_ENABLED && campaign ? <CampaignBillManager campaign={campaign} /> : null}
          {campaign ? <CampaignStatementTemplate campaign={campaign} /> : null}
          {campaign ? <CampaignImageExport key={`${campaign.id}-${campaign.code}-${campaign.name}`} code={campaign.code} name={campaign.name} /> : null}

          <div className="flex flex-col-reverse gap-3 border-t border-zinc-100 pt-4 sm:flex-row sm:items-center sm:justify-between">
            {campaign ? (
              <div>
                <button
                  type="button"
                  disabled={!canDelete || isDeleting}
                  onClick={() => onDelete(campaign)}
                  className="inline-flex items-center justify-center gap-2 rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-sm font-medium text-rose-700 hover:bg-rose-100 disabled:cursor-not-allowed disabled:border-zinc-200 disabled:bg-zinc-50 disabled:text-zinc-400"
                >
                  {isDeleting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
                  Xóa
                </button>
                <p className="mt-2 text-xs leading-5 text-zinc-500">
                  {canDelete ? "Có thể xóa vì chưa có giao dịch sao kê." : "Không thể xóa khi đã có giao dịch sao kê."}
                </p>
              </div>
            ) : (
              <span />
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                className="inline-flex items-center justify-center rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm font-medium text-zinc-800 hover:bg-zinc-50"
              >
                Hủy
              </button>
              <button
                disabled={isSaving}
                className="inline-flex items-center justify-center gap-2 rounded-md bg-emerald-700 px-3 py-2 text-sm font-medium text-white hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Tags className="h-4 w-4" />}
                {campaign ? "Cập nhật" : "Tạo thiện pháp"}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}

function HeaderStat({ label, value, tone = "zinc" }: { label: string; value: string; tone?: "zinc" | "emerald" | "amber" }) {
  const color = tone === "emerald" ? "text-emerald-700" : tone === "amber" ? "text-amber-700" : "text-zinc-950";
  return (
    <div className="rounded-md border border-zinc-200 bg-zinc-50 px-3 py-2">
      <div className="text-xs text-zinc-500">{label}</div>
      <div className={`mt-1 text-sm font-semibold ${color}`}>{value}</div>
    </div>
  );
}

function Panel({ children }: { children: React.ReactNode }) {
  return <div className="rounded-md border border-zinc-200 bg-white p-4 shadow-sm">{children}</div>;
}

function PanelTitle({ icon: Icon, title }: { icon: typeof Upload; title: string }) {
  return (
    <div className="flex items-center gap-2">
      <span className="rounded-md bg-zinc-100 p-2 text-zinc-700">
        <Icon className="h-4 w-4" />
      </span>
      <h2 className="text-sm font-semibold text-zinc-950">{title}</h2>
    </div>
  );
}

function TabButton({
  active,
  children,
  count,
  onClick,
}: {
  active: boolean;
  children: React.ReactNode;
  count?: number;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className={`inline-flex items-center gap-2 whitespace-nowrap rounded-md border px-3 py-2 text-sm font-medium ${
        active
          ? "border-zinc-950 bg-zinc-950 text-white"
          : "border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50"
      }`}
    >
      {children}
      {typeof count === "number" ? <TabCountBadge active={active} count={count} /> : null}
    </button>
  );
}

function MainTabButton({
  active,
  children,
  count,
  onClick,
}: {
  active: boolean;
  children: React.ReactNode;
  count?: number;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className={`inline-flex flex-1 items-center justify-center gap-2 rounded-md px-3 py-2 text-sm font-medium ${
        active ? "bg-zinc-950 text-white" : "text-zinc-600 hover:bg-zinc-50 hover:text-zinc-950"
      }`}
    >
      {children}
      {typeof count === "number" ? <TabCountBadge active={active} count={count} /> : null}
    </button>
  );
}

function TabCountBadge({ active, count }: { active: boolean; count: number }) {
  return (
    <span
      className={`shrink-0 rounded-md px-1.5 py-0.5 text-xs font-semibold ${
        active ? "bg-white/15 text-white" : "bg-zinc-100 text-zinc-600"
      }`}
    >
      {count.toLocaleString("vi-VN")}
    </span>
  );
}

function Input({
  label,
  className = "",
  ...props
}: React.InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  return (
    <label className="block text-sm">
      <span className="font-medium text-zinc-700">{label}</span>
      <input
        {...props}
        className={`mt-1 w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100 ${className}`}
      />
    </label>
  );
}

function Textarea({
  label,
  className = "",
  rows = 3,
  ...props
}: React.TextareaHTMLAttributes<HTMLTextAreaElement> & { label: string }) {
  return (
    <label className="block text-sm">
      <span className="font-medium text-zinc-700">{label}</span>
      <textarea
        rows={rows}
        {...props}
        className={`mt-1 w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100 ${className}`}
      />
    </label>
  );
}

function Select({
  label,
  children,
  className = "",
  ...props
}: React.SelectHTMLAttributes<HTMLSelectElement> & { label: string }) {
  return (
    <label className="block text-sm">
      <span className="font-medium text-zinc-700">{label}</span>
      <select
        {...props}
        className={`mt-1 w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100 ${className}`}
      >
        {children}
      </select>
    </label>
  );
}

function StatusMessages({ message, error }: { message: string | null; error: string | null }) {
  if (!message && !error) {
    return null;
  }

  return (
    <div
      className={`rounded-md border p-3 text-sm ${
        error ? "border-rose-200 bg-rose-50 text-rose-700" : "border-emerald-200 bg-emerald-50 text-emerald-700"
      }`}
    >
      <div className="flex items-start gap-2">
        {error ? <AlertCircle className="mt-0.5 h-4 w-4" /> : <CheckCircle2 className="mt-0.5 h-4 w-4" />}
        <span>{error ?? message}</span>
      </div>
    </div>
  );
}

function StatLine({ label, value }: { label: string; value: number }) {
  return (
    <div>
      <dt className="text-xs text-emerald-700/70">{label}</dt>
      <dd className="font-semibold">{value.toLocaleString("vi-VN")}</dd>
    </div>
  );
}

function MiniStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md bg-zinc-50 p-2">
      <div className="text-zinc-500">{label}</div>
      <div className="mt-1 font-semibold text-zinc-900">{value}</div>
    </div>
  );
}

function campaignPayloadFromForm(formData: FormData) {
  return {
    code: String(formData.get("code") ?? ""),
    name: String(formData.get("name") ?? ""),
    description: String(formData.get("description") ?? ""),
    status: String(formData.get("status") ?? "ACTIVE"),
    endDate: String(formData.get("endDate") ?? "").trim() || null,
    keywords: splitKeywords(String(formData.get("keywords") ?? "")),
    ...(formData.has("promotionContent") ? { promotionContent: JSON.parse(String(formData.get("promotionContent"))) } : {}),
  };
}

function publicCampaignPath(code: string, bank?: string) {
  return `${publicBankOrigin(bank)}/tp/${encodeURIComponent(code)}`;
}

async function readJson<T>(response: Response): Promise<T> {
  const json = await response.json().catch(() => ({})) as { error?: unknown };
  if (!response.ok) {
    throw new Error(typeof json.error === "string" ? json.error : "Request failed.");
  }

  return json as T;
}

function getErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : "Có lỗi không xác định.";
}

function money(value: number) {
  return new Intl.NumberFormat("vi-VN", {
    style: "currency",
    currency: "VND",
    maximumFractionDigits: 0,
  }).format(value || 0);
}

function dateOnly(value: string) {
  return new Intl.DateTimeFormat("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(new Date(value));
}

function dateTime(value: string) {
  return new Intl.DateTimeFormat("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}
