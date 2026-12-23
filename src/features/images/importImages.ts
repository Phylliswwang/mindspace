import { processImage } from '../../lib/image';
import { createImageNode } from '../../lib/project';
import { useDocStore } from '../../store/documentStore';
import { useUiStore } from '../../store/uiStore';

/**
 * Opens the native image picker, normalizes the selected images and inserts
 * them as image nodes. If no position is given, images are placed at the
 * center of the current viewport.
 */
export async function importImagesAt(position: { x: number; y: number } | null): Promise<number> {
  const notify = useUiStore.getState().notify;
  try {
    const result = await window.mindspace.pickImages();
    if (result.canceled) return 0;
    if (result.error || result.images.length === 0) {
      notify('error', result.error ?? '未选择图片');
      return 0;
    }

    let base = position;
    if (!base) {
      const flowEl = document.querySelector('.react-flow') as HTMLElement | null;
      const rect = flowEl?.getBoundingClientRect();
      const vp = useDocStore.getState().viewport;
      if (rect) {
        base = {
          x: (rect.width / 2 - vp.x) / vp.zoom,
          y: (rect.height / 2 - vp.y) / vp.zoom,
        };
      } else {
        base = { x: 120, y: 120 };
      }
    }

    const created = [];
    let offset = 0;
    for (const picked of result.images) {
      const processed = await processImage(picked);
      const node = createImageNode({
        position: { x: base.x - 170 + offset, y: base.y - 130 + offset },
        assetId: `asset_${Date.now()}_${created.length}`,
        name: picked.name,
        mime: processed.mime,
        dataUrl: processed.dataUrl,
        naturalWidth: processed.width,
        naturalHeight: processed.height,
      });
      created.push(node);
      offset += 32;
    }
    useDocStore.getState().addNodes(created, '插入图片');
    notify('success', `已插入 ${created.length} 张图片`);
    return created.length;
  } catch (err) {
    notify('error', `插入图片失败：${err instanceof Error ? err.message : String(err)}`);
    return 0;
  }
}
