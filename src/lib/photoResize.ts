"use client";
/**
 * Prepares a photo on the device before it is shared (WCW-064): turned upright,
 * resized to fit 1280 px and re-encoded as JPEG. Drawing to a canvas and
 * encoding again keeps only the pixels, so EXIF data (camera, time, GPS
 * location) never leaves the phone.
 */
import { tr } from "./i18n";
import { fitSize, PHOTO_MAX_BYTES, QUALITY_STEPS } from "./domain/dayPhotos";

export class PhotoError extends Error {}

async function decode(file: Blob): Promise<{ img: CanvasImageSource; w: number; h: number; close: () => void }> {
  if (typeof createImageBitmap === "function") {
    try {
      const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
      return { img: bmp, w: bmp.width, h: bmp.height, close: () => bmp.close() };
    } catch { /* fall back to <img> (older Safari) */ }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = "async";
    img.src = url;
    await img.decode();
    return { img, w: img.naturalWidth, h: img.naturalHeight, close: () => URL.revokeObjectURL(url) };
  } catch {
    URL.revokeObjectURL(url);
    throw new PhotoError(tr("That file isn’t a photo this phone can open. Try another one."));
  }
}

const toBlob = (c: HTMLCanvasElement, q: number) =>
  new Promise<Blob | null>((res) => c.toBlob(res, "image/jpeg", q));

export async function preparePhoto(file: Blob): Promise<{ blob: Blob; width: number; height: number }> {
  if (!file.type.startsWith("image/") && file.type !== "") throw new PhotoError(tr("Pick a photo, not another kind of file."));
  const { img, w, h, close } = await decode(file);
  try {
    let { width, height } = fitSize(w, h);
    if (!width) throw new PhotoError(tr("That photo looks empty. Try another one."));
    for (let shrink = 0; shrink < 3; shrink++) {
      const c = document.createElement("canvas");
      c.width = width;
      c.height = height;
      const ctx = c.getContext("2d");
      if (!ctx) throw new PhotoError(tr("This browser can’t prepare photos."));
      ctx.fillStyle = "#fff"; // transparent PNGs get a white background, not black
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(img, 0, 0, width, height);
      for (const q of QUALITY_STEPS) {
        const blob = await toBlob(c, q);
        if (blob && blob.size <= PHOTO_MAX_BYTES) return { blob, width, height };
      }
      ({ width, height } = fitSize(width, height, Math.round(Math.max(width, height) * 0.75)));
    }
    throw new PhotoError(tr("That photo is too detailed to share. Try another one."));
  } finally {
    close();
  }
}
