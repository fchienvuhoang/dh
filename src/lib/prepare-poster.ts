export const posterLimitMB = 20;
const uploadLimit = 4 * 1024 * 1024;

export async function preparePoster(image: Blob): Promise<Blob> {
  if (image.size > posterLimitMB * 1024 * 1024) {
    throw new Error(`Poster tối đa ${posterLimitMB} MB.`);
  }
  if (image.size <= uploadLimit) return image;

  const bitmap = await createImageBitmap(image);
  const canvas = document.createElement("canvas");
  try {
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Không thể xử lý ảnh poster.");
    const longest = Math.max(bitmap.width, bitmap.height);
    for (let edge = Math.min(4096, longest); ; edge = Math.max(1280, Math.floor(edge * 0.75))) {
      canvas.width = Math.max(1, Math.round(bitmap.width * edge / longest));
      canvas.height = Math.max(1, Math.round(bitmap.height * edge / longest));
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      for (const quality of [0.95, 0.86]) {
        const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, "image/jpeg", quality));
        if (blob?.size && blob.size <= uploadLimit) return blob;
      }
      if (edge <= 1280) throw new Error("Không thể nén poster. Vui lòng thử ảnh khác.");
    }
  } finally {
    bitmap.close();
    canvas.width = canvas.height = 0;
  }
}
