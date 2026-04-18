export const MAX_IMAGE_SIZE = 10 * 1024 * 1024;

export async function compressImage(file: File, maxSize: number = MAX_IMAGE_SIZE): Promise<Blob> {
  if (file.size <= maxSize) return file;

  return new Promise((resolve) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(url);
      const canvas = document.createElement("canvas");
      const scale = Math.sqrt(maxSize / file.size);
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      const ctx = canvas.getContext("2d")!;
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      canvas.toBlob((blob) => resolve(blob || file), "image/jpeg", 0.85);
    };
    img.src = url;
  });
}

export function pickExtension(fileName: string, fallback: string = "jpg"): string {
  const dotIdx = fileName.lastIndexOf(".");
  if (dotIdx <= 0) return fallback;
  const ext = fileName.slice(dotIdx + 1);
  if (!ext || ext.length > 5) return fallback;
  return ext.toLowerCase();
}
