import { MAX_IMAGE_DATA_URL } from "./constants";

type Drawable = CanvasImageSource & { width: number; height: number };

function loadViaImg(file: File): Promise<Drawable> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("That photo format isn't supported. Try a JPEG or PNG."));
    };
    img.src = url;
  });
}

/**
 * Re-encodes a photo through a canvas. That one step strips every byte of EXIF
 * (GPS, camera, timestamps) and shrinks it for low data use.
 */
export async function compressImage(file: File): Promise<string> {
  if (!file.type.startsWith("image/")) throw new Error("Only photos can be shared.");
  if (file.size > 25 * 1024 * 1024) throw new Error("That photo is too large.");

  let source: Drawable;
  try {
    source = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    source = await loadViaImg(file);
  }

  for (const maxDim of [1280, 960, 720]) {
    const scale = Math.min(1, maxDim / Math.max(source.width, source.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(source.width * scale);
    canvas.height = Math.round(source.height * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Couldn't process that photo.");
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
    for (const q of [0.75, 0.62, 0.5]) {
      const url = canvas.toDataURL("image/jpeg", q);
      if (url.length <= MAX_IMAGE_DATA_URL) {
        if ("close" in source && typeof source.close === "function") source.close();
        return url;
      }
    }
  }
  throw new Error("Couldn't shrink that photo enough to send.");
}
