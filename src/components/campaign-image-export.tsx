"use client";

import { useEffect, useRef, useState } from "react";
import { Download, Loader2, Trash2, Upload } from "lucide-react";

type ExportImage = { name: string; url: string; blob: Blob };
type Props = { code: string; name: string };

function download(url: string, name: string) {
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
}

function wrapText(context: CanvasRenderingContext2D, text: string, width: number) {
  const lines: string[] = [];
  let line = "";
  for (const character of text) {
    if (line && context.measureText(line + character).width > width) {
      lines.push(line.trim());
      line = "";
    }
    line += character;
  }
  if (line.trim()) lines.push(line.trim());
  return lines;
}

async function stampImage(file: File, label: string): Promise<Blob> {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) throw new Error("Chỉ hỗ trợ ảnh JPG, PNG hoặc WebP.");
  if (file.size > 20 * 1024 * 1024) throw new Error("Ảnh vượt quá 20 MB.");
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  try {
    const scale = Math.min(1, 2560 / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Trình duyệt không hỗ trợ xử lý ảnh.");
    const padding = Math.max(1, Math.round(Math.min(width, height) * 0.04));
    let fontSize = Math.max(1, Math.round(Math.min(width * 0.055, height * 0.12)));
    let lines: string[];
    let lineHeight: number;
    do {
      context.font = `700 ${fontSize}px Arial, sans-serif`;
      lines = wrapText(context, label, width - padding * 2);
      lineHeight = fontSize * 1.3;
      if (lines.length * lineHeight <= height * 0.35 || fontSize <= 1) break;
      fontSize = Math.max(1, Math.floor(fontSize * 0.9));
    } while (true);
    canvas.width = width;
    canvas.height = height;
    context.drawImage(bitmap, 0, 0, width, height);
    context.font = `700 ${fontSize}px Arial, sans-serif`;
    context.globalAlpha = 0.85;
    context.fillStyle = "#ffffff";
    context.strokeStyle = "rgba(0, 0, 0, 0.65)";
    context.lineWidth = Math.max(1, fontSize * 0.06);
    context.lineJoin = "round";
    context.shadowColor = "rgba(0, 0, 0, 0.75)";
    context.shadowBlur = fontSize * 0.15;
    context.shadowOffsetY = fontSize * 0.04;
    context.textAlign = "center";
    context.textBaseline = "middle";
    const textTop = height - padding - lines.length * lineHeight;
    lines.forEach((line, index) => {
      const y = textTop + lineHeight * (index + 0.5);
      context.strokeText(line, width / 2, y);
      context.fillText(line, width / 2, y);
    });
    return await new Promise<Blob>((resolve, reject) => canvas.toBlob(
      (blob) => blob ? resolve(blob) : reject(new Error("Không thể xuất ảnh. Vui lòng thử lại.")), "image/png",
    ));
  } finally {
    bitmap.close();
  }
}

export function CampaignImageExport({ code, name }: Props) {
  const [images, setImages] = useState<ExportImage[]>([]);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const urls = useRef(new Set<string>());
  const mounted = useRef(true);
  const label = `${code.toLocaleUpperCase("vi-VN")} - ${name.trim().replace(/\s+/g, " ")}`;
  useEffect(() => {
    const currentUrls = urls.current;
    mounted.current = true;
    return () => {
      mounted.current = false;
      currentUrls.forEach((url) => URL.revokeObjectURL(url));
      currentUrls.clear();
    };
  }, []);

  async function processFiles(files: File[]) {
    if (!files.length || busy) return;
    setBusy(true);
    setErrors([]);
    const failures: string[] = [];
    for (const file of files) {
      try {
        const blob = await stampImage(file, label);
        if (!mounted.current) return;
        const url = URL.createObjectURL(blob);
        urls.current.add(url);
        const image = { name: `${code.toLowerCase().replace(/[^a-z0-9_-]/g, "_")}-${file.name.replace(/\.[^.]+$/, "")}.png`, blob, url };
        setImages((current) => [...current, image]);
      } catch (error) {
        failures.push(`${file.name}: ${error instanceof Error ? error.message : "Không thể đọc ảnh."}`);
      }
      if (!mounted.current) return;
    }
    setErrors(failures);
    setBusy(false);
  }

  async function downloadAll() {
    setBusy(true);
    setErrors([]);
    let zipUrl: string | undefined;
    try {
      const { ZipWriter, BlobWriter, BlobReader } = await import("@zip.js/zip.js");
      const writer = new ZipWriter(new BlobWriter("application/zip"));
      for (const [index, image] of images.entries()) {
        await writer.add(`${index + 1}-${image.name}`, new BlobReader(image.blob));
      }
      const blob = await writer.close();
      if (!mounted.current) return;
      zipUrl = URL.createObjectURL(blob);
      download(zipUrl, `${code.toLowerCase().replace(/[^a-z0-9_-]/g, "_")}-anh.zip`);
    } catch {
      if (mounted.current) setErrors(["Không thể tạo ZIP. Bạn có thể tải từng ảnh hoặc thử lại."]);
    } finally {
      if (zipUrl) {
        const url = zipUrl;
        window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
      }
      if (mounted.current) setBusy(false);
    }
  }

  return <section className="rounded-md border border-[#e3c8d4] bg-[#fffafb] p-4">
    <h3 className="text-sm font-semibold text-[#4c173b]">Chèn tên thiện pháp vào ảnh</h3>
    <p className="mt-1 break-words text-xs leading-5 text-zinc-600">Tự chèn watermark “{label}” bằng chữ trắng lớn, hơi trong suốt, có viền và bóng ở phần dưới ảnh. Chọn nhiều ảnh JPG, PNG hoặc WebP, tối đa 20 MB/ảnh. Ảnh xuất PNG, cạnh dài tối đa 2.560 px.</p>
    <p className="mt-1 text-xs text-zinc-500">Ảnh chỉ được xử lý trên thiết bị và sẽ mất khỏi danh sách khi đóng cửa sổ này. Hãy tải ảnh về sau khi xử lý.</p>
    <div className="mt-3 flex flex-wrap items-center gap-2">
      <label className={`inline-flex min-h-10 items-center gap-2 rounded-md bg-[#6b2349] px-3 py-2 text-sm font-medium text-white ${busy ? "opacity-50" : "cursor-pointer"}`}>
        {busy ? <Loader2 className="h-4 w-4 animate-spin"/> : <Upload className="h-4 w-4"/>} {busy ? "Đang xử lý..." : "Chọn ảnh"}
        <input type="file" accept="image/jpeg,image/png,image/webp" multiple disabled={busy} className="sr-only" onChange={(event) => {
          const files = Array.from(event.target.files ?? []);
          event.target.value = "";
          void processFiles(files);
        }}/>
      </label>
      {images.length > 0 && <button type="button" disabled={busy} onClick={() => void downloadAll()} className="inline-flex min-h-10 items-center gap-2 rounded-md border border-[#c998ad] bg-white px-3 py-2 text-sm text-[#6b2349] disabled:opacity-50"><Download className="h-4 w-4"/>Tải tất cả ({images.length}) · ZIP</button>}
    </div>
    {errors.length > 0 && <div role="alert" className="mt-3 text-sm text-rose-700">{errors.map((error, index) => <p key={index}>{error}</p>)}</div>}
    <div aria-live="polite" className="mt-3 text-xs text-zinc-600">{images.length > 0 ? `${images.length} ảnh đã chèn chữ` : ""}</div>
    <div className="mt-2 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {images.map((image) => <div key={image.url} className="overflow-hidden rounded-md border border-zinc-200 bg-white">
        {/* Blob previews are generated locally and cannot use Next image optimization. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={image.url} alt={`Ảnh đã chèn ${label}`} className="h-48 w-full object-contain"/>
        <div className="flex items-center justify-between gap-2 border-t border-zinc-100 p-2">
          <button type="button" onClick={() => download(image.url, image.name)} className="inline-flex min-h-9 items-center gap-1 text-sm font-medium text-[#6b2349]"><Download className="h-4 w-4"/>Tải ảnh PNG</button>
          <button type="button" disabled={busy} aria-label={`Xóa ${image.name}`} onClick={() => {
            URL.revokeObjectURL(image.url);
            urls.current.delete(image.url);
            setImages((current) => current.filter((item) => item.url !== image.url));
          }} className="p-2 text-zinc-500 disabled:opacity-50"><Trash2 className="h-4 w-4"/></button>
        </div>
      </div>)}
    </div>
  </section>;
}
