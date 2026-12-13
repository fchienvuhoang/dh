"use client";

import Image from "next/image";
import { Bold, Check, Copy, Download, ImagePlus, Italic, Save, Underline } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { promotionContentSchema, promotionHtml, promotionRunsFromHtml, promotionZaloText, type PromotionRun } from "@/lib/campaign-promotion";
import { copyElementAsPng, downloadElementAsPng } from "@/lib/download-element-image";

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
  const editor = useRef<HTMLDivElement>(null);
  const preview = useRef<HTMLDivElement>(null);
  const [content,setContent] = useState<PromotionRun[]>([]);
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
      setContent(runs); setPoster(data.posterName); setVersion(data.updatedAt ?? "");
      if (editor.current) editor.current.innerHTML = promotionHtml(runs);
      setLoaded(true); setError("");
    }).catch(caught => {if (!controller.signal.aborted) setError(caught instanceof Error ? caught.message : "Không tải được nội dung.");});
    return () => controller.abort();
  },[endpoint,retry]);

  function changed() {
    setDirty(true); setMessage("");
    try {setContent(promotionRunsFromHtml(editor.current?.innerHTML ?? "")); setError("");}
    catch {setError("Nội dung quá dài. Vui lòng rút gọn trước khi lưu.");}
  }
  async function action(task:()=>Promise<void>,success:string) {
    setBusy(true);setError("");setMessage("");
    try {await task();setMessage(success);}
    catch(caught) {setError(caught instanceof Error ? caught.message : "Không thực hiện được.");}
    finally {setBusy(false);}
  }
  const posterTypes = ["image/png","image/jpeg","image/webp"];
  async function uploadPoster(file: Blob) {
    if (!posterTypes.includes(file.type)) throw new Error("Vui lòng chọn ảnh PNG, JPG hoặc WebP.");
    if (file.size > 4*1024*1024) throw new Error("Poster tối đa 4 MB.");
    const body = new FormData();
    body.set("file",file,file instanceof File ? file.name : "poster."+file.type.split("/")[1]);
    const data = await json<{posterName:string}>(await fetch(`${endpoint}/poster`,{method:"POST",body}));
    setPoster(data.posterName);
    setVersion(String(Date.now()));
  }
  async function pastePoster() {
    let items: ClipboardItems;
    try { items = await navigator.clipboard.read(); }
    catch { throw new Error("Hãy chọn vùng poster rồi nhấn ⌘V hoặc Ctrl+V để dán ảnh."); }
    for (const item of items) {
      const type = item.types.find(value=>posterTypes.includes(value));
      if (type) return uploadPoster(await item.getType(type));
    }
    throw new Error("Hãy sao chép ảnh trước khi dán poster.");
  }
  function format(command:string,value?:string) {
    editor.current?.focus(); document.execCommand(command,false,value); changed();
  }
  async function save() {
    const runs = promotionRunsFromHtml(editor.current?.innerHTML ?? "");
    await json(await fetch(endpoint,{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({content:runs})}));
    setContent(runs);setDirty(false);
  }
  function copyRich() {
    if (!navigator.clipboard?.write || typeof ClipboardItem === "undefined") throw new Error("Trình duyệt chưa hỗ trợ copy định dạng. Bạn có thể bôi chọn nội dung để copy hoặc dùng Copy ảnh nội dung.");
    const runs = promotionRunsFromHtml(editor.current?.innerHTML ?? "");
    const html = `<html><body><!--StartFragment--><div>${promotionHtml(runs)}</div><!--EndFragment--></body></html>`;
    return navigator.clipboard.write([new ClipboardItem({"text/html":new Blob([html],{type:"text/html"}),"text/plain":new Blob([runs.map(run=>run.text).join("")],{type:"text/plain"})})]);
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
        const file = Array.from(event.clipboardData.files).find(item=>item.type.startsWith("image/"));
        if (!file) { setError("Hãy sao chép ảnh trước khi dán poster."); return; }
        void action(()=>uploadPoster(file),"Đã lưu poster.");
      }}>
        <p className="text-xs font-semibold">Poster kêu gọi</p>
        {poster ? <a href={posterUrl} target="_blank" rel="noreferrer" title="Mở poster kích thước đầy đủ"><Image src={posterUrl} alt={`Poster kêu gọi ${code}`} width={360} height={480} unoptimized className="max-h-64 w-full rounded-md border bg-white object-contain" /></a> : <div className="rounded-md border border-dashed border-zinc-300 bg-white px-3 py-8 text-center text-xs text-zinc-400">Chưa có poster</div>}
        <label className={`${buttonClass} w-full ${busy || !loaded ? "pointer-events-none opacity-50" : "cursor-pointer"}`}><ImagePlus size={14}/>{poster ? "Đổi poster" : "Tải poster lên"}
          <input type="file" accept="image/png,image/jpeg,image/webp" disabled={busy || !loaded} className="sr-only" onChange={event=>{
            const file=event.currentTarget.files?.[0];event.currentTarget.value="";
            if (file) void action(()=>uploadPoster(file),"Đã lưu poster.");
          }}/>
        </label>
        <button type="button" className={`${buttonClass} w-full`} disabled={busy || !loaded} onClick={()=>void action(pastePoster,"Đã lưu poster.")}>Dán poster</button>
        <p className="text-xs text-zinc-500">Chọn vùng poster rồi nhấn ⌘V hoặc Ctrl+V để dán và lưu ngay{poster ? " thay poster hiện tại" : ""}.</p>
        <p className="text-xs text-zinc-500">JPG, PNG, WebP · tối đa 4 MB</p>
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
            if(window.confirm("Xóa poster đang lưu của thiện pháp này?"))void action(async()=>{await json(await fetch(`${endpoint}/poster`,{method:"DELETE"}));setPoster(null);},"Đã xóa poster.");
          }}>Xóa poster</button>
        </> : null}
      </div>
      <div className="min-w-0">
        <p className="mb-2 text-xs font-semibold">Nội dung hùn phước</p>
        <div className="overflow-hidden rounded-md border border-zinc-300 bg-white">
          <div role="toolbar" aria-label="Định dạng nội dung kêu gọi" className="flex flex-wrap items-center gap-1 border-b bg-zinc-50 p-2">
            {([{command:"bold",label:"Chữ đậm",Icon:Bold},{command:"italic",label:"Chữ nghiêng",Icon:Italic},{command:"underline",label:"Gạch chân",Icon:Underline}]).map(({command,label,Icon})=><button type="button" key={command} title={label} aria-label={label} disabled={busy || !loaded} className="rounded border border-zinc-200 bg-white p-2 disabled:opacity-50" onMouseDown={event=>event.preventDefault()} onClick={()=>format(command)}><Icon size={15}/></button>)}
            <span className="mx-1 text-xs text-zinc-500">Màu chữ</span>
            {([{color:"#27272a",label:"Đen"},{color:"#9f1239",label:"Đỏ"},{color:"#166534",label:"Xanh lá"},{color:"#1d4ed8",label:"Xanh dương"},{color:"#7e22ce",label:"Tím"}]).map(({color,label})=><button type="button" key={color} title={label} aria-label={`Màu ${label}`} disabled={busy || !loaded} className="h-7 w-7 rounded-full border-4 border-white ring-1 ring-zinc-200 disabled:opacity-50" style={{backgroundColor:color}} onMouseDown={event=>event.preventDefault()} onClick={()=>format("foreColor",color)}/>)}
            <button type="button" className="ml-1 text-xs underline disabled:opacity-50" disabled={busy || !loaded} onMouseDown={event=>event.preventDefault()} onClick={()=>format("removeFormat")}>Bỏ định dạng</button>
          </div>
          <div ref={editor} role="textbox" aria-label="Nội dung kêu gọi hùn phước" aria-multiline="true" contentEditable={loaded && !busy} suppressContentEditableWarning
            className="min-h-52 max-h-96 overflow-y-auto whitespace-pre-wrap break-words p-3 text-sm leading-6 outline-none focus:ring-2 focus:ring-inset focus:ring-emerald-200"
            onInput={changed}
            onPaste={event=>{
              event.preventDefault();
              try {const html=event.clipboardData.getData("text/html"); const runs=html ? promotionRunsFromHtml(html) : [{text:event.clipboardData.getData("text/plain")}];document.execCommand("insertHTML",false,promotionHtml(runs));changed();}
              catch {setError("Không dán được nội dung. Hãy thử một đoạn ngắn hơn.");}
            }}/>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" disabled={busy || !loaded || !dirty} className={`${buttonClass} !border-emerald-700 !bg-emerald-700 !text-white`} onClick={()=>void action(save,"Đã lưu nội dung kêu gọi.")}><Save size={14}/>Lưu nội dung</button>
          <button type="button" disabled={busy || !loaded || !hasContent} className={buttonClass} onClick={()=>void action(async()=>{
            const runs = promotionRunsFromHtml(editor.current?.innerHTML ?? "");
            await navigator.clipboard.writeText(promotionZaloText(runs));
          },"Đã copy văn bản cho Zalo, giữ xuống dòng và khoảng cách giữa các đoạn.")}><Copy size={14}/>Copy cho Zalo</button>
          <button type="button" disabled={busy || !loaded || !hasContent} className={buttonClass} onClick={()=>void action(copyRich,"Đã copy nội dung kèm định dạng.")}><Copy size={14}/>Copy có định dạng</button>
          <button type="button" disabled={busy || !loaded || !hasContent} className={buttonClass} onClick={()=>void action(async()=>{if(preview.current) { const details=preview.current.closest("details");if(details) details.open=true;await copyElementAsPng(preview.current); }},"Đã copy ảnh nội dung.")}><Copy size={14}/>Copy ảnh nội dung</button>
          <button type="button" disabled={busy || !loaded || !hasContent} className={buttonClass} onClick={()=>void action(async()=>{if(preview.current) { const details=preview.current.closest("details");if(details) details.open=true;await downloadElementAsPng(preview.current,`${code}-keu-goi`); }},"Đã tải ảnh nội dung.")}><Download size={14}/>Tải ảnh nội dung</button>
        </div>
        <p className="mt-2 text-xs leading-5 text-zinc-500">Bôi chọn chữ để đổi màu hoặc in đậm. “Copy cho Zalo” chỉ sao chép văn bản và xuống dòng. Với “Copy có định dạng”, định dạng phụ thuộc phiên bản ứng dụng. Dùng ảnh nội dung nếu muốn giữ nguyên cách trình bày.</p>
        <details className="mt-3 text-xs text-zinc-500"><summary>Xem trước nội dung thành ảnh</summary><div className="mt-2 overflow-x-auto"><div ref={preview} className="w-[480px] max-w-full whitespace-pre-wrap break-words bg-white p-5 text-sm leading-6 text-zinc-800">{content.map((run,index)=><span key={index} style={{fontWeight:run.bold?700:400,fontStyle:run.italic?"italic":"normal",textDecoration:run.underline?"underline":"none",color:run.color}}>{run.text}</span>)}</div></div></details>
      </div>
    </div>
    {error ? <p role="alert" className="mt-3 text-xs text-rose-700">{error}</p> : null}
    {message ? <p role="status" className="mt-3 flex items-center gap-1 text-xs text-emerald-700"><Check size={14}/>{message}</p> : null}
  </section>;
}
