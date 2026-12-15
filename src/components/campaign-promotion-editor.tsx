"use client";

import { useDashboardRefresh } from "./dashboard-rest";
import type { CampaignSummary } from "@/lib/dashboard";
import Image from "next/image";
import { Check, Copy, Download, ImagePlus, Save, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { promotionContentSchema, promotionRuns, promotionText, promotionZaloText, type PromotionRun } from "@/lib/campaign-promotion";
import { copyElementAsPng, downloadElementAsPng } from "@/lib/download-element-image";

import { preparePoster, posterLimitMB } from "@/lib/prepare-poster";

type Promotion = {content:PromotionRun[]; posterName:string|null; updatedAt:string|null};
const buttonClass = "inline-flex min-h-9 items-center justify-center gap-1.5 rounded-md border border-zinc-300 bg-white px-3 py-2 text-xs font-medium hover:bg-zinc-50 disabled:opacity-50";
async function json<T>(response:Response):Promise<T> {
  const value = await response.json();
  if (!response.ok) throw new Error(value.error || "Không thực hiện được. Vui lòng thử lại.");
  return value as T;
}
async function posterPng(url:string) {
  const response = await fetch(url);
  if (!response.ok) throw new Error("Không tải được poster.");
  const bitmap = await createImageBitmap(await response.blob());
  try {
    const canvas = document.createElement("canvas");
    canvas.width = bitmap.width; canvas.height = bitmap.height;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Không tạo được ảnh để copy.");
    context.drawImage(bitmap,0,0);
    return await new Promise<Blob>((resolve,reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error("Không chuyển được poster sang PNG.")),"image/png"));
  } finally {bitmap.close();}
}

export function CampaignPromotionEditor({campaignId, code}:{campaignId:string; code:string}) {
  const refresh = useDashboardRefresh();
  const pasteBox = useRef<HTMLTextAreaElement>(null);
  const preview = useRef<HTMLDivElement>(null);
  const [text,setText] = useState("");
  const content = promotionRuns(text);
  const [poster,setPoster] = useState<string|null>(null);
  const [version,setVersion] = useState("");
  const [loaded,setLoaded] = useState(false);
  const [retry,setRetry] = useState(0);
  const [dirty,setDirty] = useState(false);
  const [busy,setBusy] = useState(false);
  const [message,setMessage] = useState("");
  const [error,setError] = useState("");
  const endpoint = `/api/campaigns/${campaignId}/promotion`;
  const posterUrl = `${endpoint}/poster?v=${encodeURIComponent(version)}`;

  useEffect(() => {
    const controller = new AbortController();
    fetch(endpoint,{signal:controller.signal}).then(response => json<Promotion>(response)).then(data => {
      const runs = promotionContentSchema.parse(data.content);
      setText(promotionText(runs)); setPoster(data.posterName); setVersion(data.updatedAt ?? "");
      setLoaded(true); setError("");
    }).catch(caught => {if (!controller.signal.aborted) setError(caught instanceof Error ? caught.message : "Không tải được nội dung.");});
    return () => controller.abort();
  },[endpoint,retry]);

  async function action(task:()=>Promise<void>,success:string) {
    setBusy(true);setError("");setMessage("");
    try {await task();setMessage(success);}
    catch(caught) {setError(caught instanceof Error ? caught.message : "Không thực hiện được.");}
    finally {setBusy(false);}
  }
  const posterTypes = ["image/png","image/jpeg","image/webp"];
  async function uploadPoster(file: Blob) {
    if (!posterTypes.includes(file.type)) throw new Error("Vui lòng chọn ảnh PNG, JPG hoặc WebP.");
    file = await preparePoster(file);
    const body = new FormData();
    body.set("file",file,file instanceof File ? file.name : "poster."+file.type.split("/")[1]);
    const data = await json<{posterName:string}>(await fetch(`${endpoint}/poster`,{method:"POST",body}));
    setPoster(data.posterName);
    setVersion(String(Date.now()));
    refresh();
  }
  async function pastePoster() {
    let items: ClipboardItems;
    try { items = await navigator.clipboard.read(); }
    catch { pasteBox.current?.focus(); throw new Error("Nhấn ⌘V hoặc Ctrl+V trong ô dán poster."); }
    for (const item of items) {
      const type = item.types.find(value=>posterTypes.includes(value));
      if (type) return uploadPoster(await item.getType(type));
    }
    throw new Error("Hãy sao chép ảnh trước khi dán poster.");
  }
  async function save() {
    await json(await fetch(endpoint,{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({content})}));
    setDirty(false);
    refresh();
  }
  const hasContent = content.some(run => run.text.trim());

  return <section className="rounded-lg border border-emerald-200 bg-emerald-50/40 p-4">
    {loaded ? <input type="hidden" name="promotionContent" value={JSON.stringify(content)} /> : null}
    <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-sm font-semibold text-emerald-950">Poster & nội dung kêu gọi</h3><span className="text-xs text-zinc-500">{dirty ? "Nội dung chưa lưu" : loaded ? "Đã tải nội dung đã lưu" : "Đang tải..."}</span></div>
    <p className="mt-1 text-xs leading-5 text-zinc-500">Lưu riêng cho thiện pháp này. Bấm Lưu nội dung hoặc Cập nhật thiện pháp để lưu bài viết.</p>
    {!loaded && error ? <button type="button" className={`${buttonClass} mt-2`} onClick={()=>setRetry(value=>value+1)}>Thử tải lại</button> : null}
    <div className="mt-4 grid items-start gap-4 md:grid-cols-[180px_minmax(0,1fr)]">
      <div className="min-w-0 space-y-2 rounded-md focus-within:ring-2 focus-within:ring-emerald-500" tabIndex={0} role="group" aria-label="Dán ảnh poster" onPaste={event=>{
        if (busy || !loaded) return;
        event.preventDefault();
        const file = Array.from(event.clipboardData.files).find(item=>item.type.startsWith("image/"))
          ?? Array.from(event.clipboardData.items).find(item=>item.kind==="file" && item.type.startsWith("image/"))?.getAsFile();
        if (!file) { setError("Hãy chọn “Sao chép hình ảnh” thay vì sao chép đường dẫn."); return; }
        void action(()=>uploadPoster(file),"Đã lưu poster.");
      }}>
        <p className="text-xs font-semibold">Poster kêu gọi</p>
        {poster ? <a href={posterUrl} target="_blank" rel="noreferrer" title="Mở poster kích thước đầy đủ"><Image src={posterUrl} alt={`Poster kêu gọi ${code}`} width={360} height={480} unoptimized className="max-h-64 w-full rounded-md border bg-white object-contain" /></a> : null}
        <textarea ref={pasteBox} aria-label="Dán ảnh poster" rows={3} value="" onChange={()=>{}}
          disabled={!loaded} readOnly={busy} spellCheck={false}
          placeholder={poster ? "Nhấn vào đây, dán ảnh mới để thay poster (⌘V / Ctrl+V)" : "Nhấn vào đây rồi dán ảnh bằng ⌘V hoặc Ctrl+V"}
          className="block w-full resize-none rounded-md border-2 border-dashed border-emerald-400 bg-white p-3 text-center text-xs leading-5 placeholder:text-emerald-800 focus:outline-2 focus:outline-emerald-600"/>
        <button type="button" className={`${buttonClass} w-full`} disabled={busy || !loaded} onClick={()=>void action(pastePoster,"Đã lưu poster.")}>Dán poster</button>
        <p className="text-xs text-zinc-500">Ảnh được lưu ngay. Ảnh trên 4 MB sẽ được nén tự động trước khi lưu.</p>
        <label className={`${buttonClass} w-full ${busy || !loaded ? "pointer-events-none opacity-50" : "cursor-pointer"}`}><ImagePlus size={14}/>{poster ? "Đổi poster" : "Tải poster lên"}
          <input type="file" accept="image/png,image/jpeg,image/webp" disabled={busy || !loaded} className="sr-only" onChange={event=>{
            const file=event.currentTarget.files?.[0];event.currentTarget.value="";
            if (file) void action(()=>uploadPoster(file),"Đã lưu poster.");
          }}/>
        </label>
        <p className="text-xs text-zinc-500">JPG, PNG, WebP · tối đa {posterLimitMB} MB</p>
        {poster ? <>
          <button type="button" className={`${buttonClass} w-full`} disabled={busy} onClick={()=>void action(async()=>{
            if (!navigator.clipboard?.write || typeof ClipboardItem === "undefined") throw new Error("Thiết bị chưa hỗ trợ copy ảnh. Hãy tải poster rồi gửi vào Zalo.");
            await navigator.clipboard.write([new ClipboardItem({"image/png":posterPng(posterUrl)})]);
          },"Đã copy poster. Bạn có thể dán vào Zalo.")}><Copy size={14}/>Copy poster</button>
          <button type="button" className={`${buttonClass} w-full`} disabled={busy} onClick={()=>void action(async()=>{
            const response=await fetch(posterUrl);if(!response.ok)throw new Error("Không tải được poster.");
            const url=URL.createObjectURL(await response.blob());const link=document.createElement("a");link.href=url;link.download=poster;link.click();window.setTimeout(()=>URL.revokeObjectURL(url),1000);
          },"Đã tải poster.")}><Download size={14}/>Tải poster</button>
          <button type="button" className="text-xs text-rose-600" disabled={busy} onClick={()=>{
            if(window.confirm("Xóa poster đang lưu của thiện pháp này?"))void action(async()=>{await json(await fetch(`${endpoint}/poster`,{method:"DELETE"}));setPoster(null);refresh();},"Đã xóa poster.");
          }}>Xóa poster</button>
        </> : null}
      </div>
      <div className="min-w-0">
        <p className="mb-2 text-xs font-semibold">Nội dung hùn phước</p>
        <textarea aria-label="Nội dung kêu gọi hùn phước" rows={12} maxLength={100000}
          disabled={!loaded || busy} value={text}
          onChange={event=>{setText(event.currentTarget.value);setDirty(true);setMessage("");setError("");}}
          className="block w-full resize-y rounded-md border border-zinc-300 bg-white p-3 text-sm leading-6 focus:ring-2 focus:ring-emerald-200" />
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" disabled={busy || !loaded || !dirty} className={`${buttonClass} !border-emerald-700 !bg-emerald-700 !text-white`} onClick={()=>void action(save,"Đã lưu nội dung kêu gọi.")}><Save size={14}/>Lưu nội dung</button>
          <button type="button" disabled={busy || !loaded || !hasContent} className={buttonClass} onClick={()=>void action(async()=>{
            await navigator.clipboard.writeText(promotionZaloText(content));
          },"Đã copy văn bản cho Zalo, giữ xuống dòng và khoảng cách giữa các đoạn.")}><Copy size={14}/>Copy cho Zalo</button>
          <button type="button" disabled={busy || !loaded || !hasContent} className={buttonClass} onClick={()=>void action(async()=>{if(preview.current) { const details=preview.current.closest("details");if(details) details.open=true;await copyElementAsPng(preview.current); }},"Đã copy ảnh nội dung.")}><Copy size={14}/>Copy ảnh nội dung</button>
          <button type="button" disabled={busy || !loaded || !hasContent} className={buttonClass} onClick={()=>void action(async()=>{if(preview.current) { const details=preview.current.closest("details");if(details) details.open=true;await downloadElementAsPng(preview.current,`${code}-keu-goi`); }},"Đã tải ảnh nội dung.")}><Download size={14}/>Tải ảnh nội dung</button>
        </div>
        <p className="mt-2 text-xs leading-5 text-zinc-500">Nội dung được lưu dưới dạng văn bản thuần, giữ nguyên các đoạn và dòng trống. Khi copy cho Zalo, tự thêm @All ở cuối nếu nội dung chưa có.</p>
        <details className="mt-3 text-xs text-zinc-500"><summary>Xem trước nội dung thành ảnh</summary><div className="mt-2 overflow-x-auto"><div ref={preview} className="w-[480px] max-w-full whitespace-pre-wrap break-words bg-white p-5 text-sm leading-6 text-zinc-800">{text}</div></div></details>
      </div>
    </div>
    {error ? <p role="alert" className="mt-3 text-xs text-rose-700">{error}</p> : null}
    {message ? <p role="status" className="mt-3 flex items-center gap-1 text-xs text-emerald-700"><Check size={14}/>{message}</p> : null}
  </section>;
}

export function CampaignPromotionActions({campaign}: {campaign: CampaignSummary}) {
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState("");
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(""), 3500);
    return () => clearTimeout(timer);
  }, [notice]);

  const info = campaign.promotion;
  if (!info?.poster && !info?.hasText) return null;
  const endpoint = `/api/campaigns/${campaign.id}/promotion`;
  const url = `${endpoint}/poster?v=${encodeURIComponent(info.version)}`;
  async function loadText() {
    const data = await json<Promotion>(await fetch(endpoint, {cache:"no-store"}));
    const text = promotionZaloText(promotionContentSchema.parse(data.content));
    if (!text.trim()) throw new Error("Chưa có nội dung hùn phước.");
    return text;
  }
  async function copy(image: boolean) {
    setPending(true);
    setNotice("");
    try {
      // Start clipboard access during the click, before the network request resolves.
      if (navigator.clipboard?.write && typeof ClipboardItem !== "undefined") {
        const item = image
          ? new ClipboardItem({"image/png": posterPng(url)})
          : new ClipboardItem({"text/plain": loadText().then(text => new Blob([text], {type:"text/plain"}))});
        await navigator.clipboard.write([item]);
      } else if (!image && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(await loadText());
      } else {
        throw new Error("Trình duyệt chưa hỗ trợ sao chép.");
      }
      setNotice(image ? "Đã copy ảnh" : "Đã copy nội dung");
    } catch (error) {
      setNotice(error instanceof Error && !(error instanceof DOMException) ? error.message : "Không thể copy. Hãy kiểm tra quyền sao chép.");
    } finally {
      setPending(false);
    }
  }
  const style = "inline-flex min-h-8 items-center gap-1 rounded-md border border-emerald-200 bg-white px-2 text-xs font-medium text-emerald-800 hover:bg-emerald-50 disabled:opacity-50";
  return (
    <div className="flex cursor-default flex-wrap items-center gap-2 pt-2" onClick={e=>e.stopPropagation()} onKeyDown={e=>e.stopPropagation()}>
      {info.poster && <PosterPreview url={url} code={campaign.code} />}
      <div className="flex flex-col items-start gap-1">
        {info.poster && <button type="button" className={style} disabled={pending} onClick={()=>void copy(true)}><Copy size={13}/>Copy ảnh</button>}
        {info.hasText && <button type="button" className={style} disabled={pending} onClick={()=>void copy(false)}><Copy size={13}/>Copy nội dung</button>}
      </div>
      {(pending || notice) && <span role="status" className="w-full text-xs text-zinc-600">{pending ? "Đang copy…" : notice}</span>}
    </div>
  );
}

function PosterPreview({url, code}: {url: string; code: string}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" aria-label={`Xem poster ${code}`} aria-haspopup="dialog"
        className="cursor-zoom-in rounded-md focus-visible:outline-2 focus-visible:outline-emerald-600"
        onClick={() => { dialog.current?.showModal(); setOpen(true); }}>
        <Image src={url} alt={`Poster ${code}`} width={60} height={80} unoptimized
          className="h-20 w-15 rounded-md border border-zinc-200 bg-zinc-50 object-contain"/>
      </button>
      <dialog ref={dialog} aria-label={`Poster ${code}`} onClose={() => setOpen(false)}
        onClick={event => { if (event.target === event.currentTarget) event.currentTarget.close(); }}
        className="fixed inset-0 m-0 h-dvh max-h-none w-full max-w-none bg-transparent p-0 backdrop:bg-zinc-950/90 open:flex open:items-center open:justify-center">
        <button type="button" aria-label="Đóng poster" onClick={() => dialog.current?.close()}
          className="absolute right-3 top-2 z-10 rounded-full bg-white p-2 text-zinc-900 hover:bg-zinc-100">
          <X size={22}/>
        </button>
        {open && <Image src={url} alt={`Poster ${code}`} width={1600} height={2200} unoptimized loading="eager"
          className="h-auto max-h-[calc(100dvh-7rem)] w-auto max-w-[96vw] object-contain"/>}
      </dialog>
    </>
  );
}
