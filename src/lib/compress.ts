// Always canvas-decode → re-encode every upload as JPEG. Callers can trust
// the returned Blob is always `image/jpeg`, regardless of the source format
// (HEIC, WebP, PNG, etc.). That keeps downstream pipelines — Fashn.ai and the
// staging imagescript mock — from tripping over formats they don't decode.
//
// The canvas `toBlob("image/jpeg")` re-encode is not free, but small-file
// uploads are not a hot path; correctness beats the microseconds we'd save
// by short-circuiting below a size threshold.

export const MAX_IMAGE_SIZE = 10 * 1024 * 1024;
export const UPLOAD_EXT = "jpg";
export const UPLOAD_MIME = "image/jpeg";

export async function compressImage(file: File, maxSize: number = MAX_IMAGE_SIZE): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(url);
      // Downscale only when the source is larger than the cap. Upscaling would
      // waste bytes without gaining quality.
      const scale = file.size > maxSize ? Math.sqrt(maxSize / file.size) : 1;
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      const ctx = canvas.getContext("2d")!;
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      canvas.toBlob(
        (blob) => {
          if (!blob) {
            reject(new Error("canvas.toBlob returned null"));
            return;
          }
          resolve(blob);
        },
        UPLOAD_MIME,
        0.85
      );
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Could not decode image"));
    };
    img.src = url;
  });
}
