import { MAX_IMAGE_DIMENSION } from '../shared/constants';
import type { PickedImage } from '../shared/ipc';

export interface ProcessedImage {
  dataUrl: string;
  mime: string;
  width: number;
  height: number;
}

export function loadImage(dataUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('图片解码失败，文件可能已损坏'));
    img.src = dataUrl;
  });
}

/**
 * Prepares an imported image for embedding into the project file:
 * - images larger than MAX_IMAGE_DIMENSION are downscaled (keeping aspect ratio)
 * - heavy images are re-encoded as WebP (alpha sources) or JPEG to keep project files small
 * Small images are embedded untouched to preserve original quality.
 */
export async function processImage(picked: PickedImage): Promise<ProcessedImage> {
  const img = await loadImage(picked.dataUrl);
  const naturalWidth = img.naturalWidth;
  const naturalHeight = img.naturalHeight;
  if (!naturalWidth || !naturalHeight) throw new Error('无法读取图片尺寸');

  const needsResize = Math.max(naturalWidth, naturalHeight) > MAX_IMAGE_DIMENSION;
  const needsCompress = picked.size > 1.5 * 1024 * 1024;
  if (!needsResize && !needsCompress) {
    return { dataUrl: picked.dataUrl, mime: picked.mime, width: naturalWidth, height: naturalHeight };
  }

  const scale = Math.min(1, MAX_IMAGE_DIMENSION / Math.max(naturalWidth, naturalHeight));
  const width = Math.max(1, Math.round(naturalWidth * scale));
  const height = Math.max(1, Math.round(naturalHeight * scale));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('当前环境不支持图片压缩');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, width, height);

  const hasAlpha = picked.mime === 'image/png' || picked.mime === 'image/webp';
  const mime = hasAlpha ? 'image/webp' : 'image/jpeg';
  const dataUrl = canvas.toDataURL(mime, 0.9);
  if (dataUrl.length < picked.dataUrl.length || needsResize) {
    return { dataUrl, mime, width, height };
  }
  return { dataUrl: picked.dataUrl, mime: picked.mime, width: naturalWidth, height: naturalHeight };
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
}
