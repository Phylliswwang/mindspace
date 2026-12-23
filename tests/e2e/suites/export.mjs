// Suite 6: 导出 PNG / PDF
// PNG：默认设置、1x/2x/3x 清晰度、白色/透明背景、全部/选中区域（含跨选中节点的连线）、
//      文件名与保存提示、导出只读不改文档、Esc 关闭对话框。
// PDF：默认 A4 纵向自动分页、A3 横向 + 适应单页、自定义页面尺寸 100×150mm + 3x、
//      远距离内容的多页自动分页（页数估算 + 实际页数）、适应单页、选中区域导出、
//      打开项目时的未保存确认、空画布保护（PNG/PDF 均禁用导出且不产生文件）。
//
// 说明：MINDSPACE_TEST_DIR 让保存对话框变成确定性桩实现：导出文件写入 testDir/<建议文件名>。
// 同一分钟内的导出会复用同一个时间戳文件名，因此每次点击“导出”前先清空 testDir 中旧的导出文件；
// 每份导出结果会另存到 env.savedDir 作为归档，便于最后核对数量与格式。
import { copyFileSync, existsSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import {
  assert,
  assertEq,
  assertMatch,
  assertNear,
  attach,
  createEnv,
  launchApp,
  pdfInfo,
  pngIhdr,
  pngPixels,
  step,
  writeImageFixtures,
} from '../lib.mjs';

export const title = 'Suite 6 · 导出 PNG 与 PDF';

/* ------------------------------------------------------------------ */
/* Pure helpers                                                        */
/* ------------------------------------------------------------------ */

const PNG_DEFAULT_SUMMARY = ['导出内容', '3 个节点 · 1 条连接线', '图片尺寸', '1720 × 1002 px', '背景', '白色'];
const PDF_DEFAULT_SUMMARY = ['导出内容', '3 个节点 · 1 条连接线', '页面规格', '210 × 297 mm · 纵向', '预计页数', '1 页', '导出尺寸', '1720 × 1002 px'];
const FAR_DEFAULT_SUMMARY = ['导出内容', '2 个节点 · 1 条连接线', '页面规格', '210 × 297 mm · 纵向', '预计页数', '8 页', '导出尺寸', '6720 × 4480 px'];
const EMPTY_SUMMARY = ['导出内容', '0 个节点 · 0 条连接线', '导出内容', '暂无可导出内容'];

const lines = (text) =>
  text
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);

function pdfAssert(label, buf, expectedPages, wmm, hmm) {
  const info = pdfInfo(buf);
  const images = (buf.toString('latin1').match(/\/Subtype\s*\/Image\b/g) || []).length;
  assertEq(`${label}：PDF 文件头版本为 1.3`, info.header, '%PDF-1.3');
  assertEq(`${label}：页数为 ${expectedPages}`, info.pages, expectedPages);
  assertEq(`${label}：MediaBox 数量与页数一致`, info.boxes.length, expectedPages);
  assertEq(`${label}：所有页面的 MediaBox 相同`, new Set(info.boxes).size, expectedPages > 0 ? 1 : 0);
  const nums = (info.boxes[0] ?? '')
    .split(/\s+/)
    .filter(Boolean)
    .map(Number);
  assertEq(`${label}：页面原点为 (0,0)`, [nums[0], nums[1]], [0, 0]);
  assertNear(`${label}：页面宽度 ${wmm}mm（pt）`, nums[2], (wmm / 25.4) * 72, 0.05);
  assertNear(`${label}：页面高度 ${hmm}mm（pt）`, nums[3], (hmm / 25.4) * 72, 0.05);
  assert(`${label}：PDF 非空（${info.size} 字节）`, info.size > 5000, `size=${info.size}`);
  assert(`${label}：内嵌位图页面对象（${images} 个 Image XObject）`, images >= 1, `images=${images}`);
  return info;
}

/** Counts pixels in a region of an exported PNG matching a simple predicate. */
function scanPng(page, buf, region, mode) {
  return page.evaluate(
    async ({ b64, region: r, mode: m }) => {
      const img = new Image();
      img.src = 'data:image/png;base64,' + b64;
      await img.decode();
      const c = document.createElement('canvas');
      c.width = img.naturalWidth;
      c.height = img.naturalHeight;
      const ctx = c.getContext('2d');
      ctx.drawImage(img, 0, 0);
      const data = ctx.getImageData(r.x, r.y, r.w, r.h).data;
      let count = 0;
      for (let i = 0; i < data.length; i += 4) {
        const red = data[i];
        const green = data[i + 1];
        const blue = data[i + 2];
        const alpha = data[i + 3];
        if (m === 'nonWhite' && alpha > 0 && (red < 245 || green < 245 || blue < 245)) count += 1;
        if (m === 'dark' && alpha > 0 && red < 120 && green < 120 && blue < 120) count += 1;
      }
      return count;
    },
    { b64: buf.toString('base64'), region, mode },
  );
}

/** Alpha channel histogram of an exported PNG. */
function pngAlphaStats(page, buf) {
  return page.evaluate(async (b64) => {
    const img = new Image();
    img.src = 'data:image/png;base64,' + b64;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = img.naturalWidth;
    c.height = img.naturalHeight;
    const ctx = c.getContext('2d');
    ctx.drawImage(img, 0, 0);
    const data = ctx.getImageData(0, 0, c.width, c.height).data;
    let transparent = 0;
    let opaque = 0;
    let partial = 0;
    for (let i = 3; i < data.length; i += 4) {
      const a = data[i];
      if (a === 0) transparent += 1;
      else if (a === 255) opaque += 1;
      else partial += 1;
    }
    return { total: data.length / 4, transparent, opaque, partial };
  }, buf.toString('base64'));
}

const docCore = (s) => ({
  name: s.name,
  filePath: s.filePath,
  dirty: s.dirty,
  nodes: s.nodes,
  edges: s.edges,
  past: s.past,
  future: s.future,
});

export async function run() {
  const env = createEnv('export');
  writeImageFixtures(env.imagesDir);
  const ctx = await launchApp(env);
  const { app, page, errors } = ctx;
  const h = attach(page);

  /* ------------------------- page helpers ------------------------- */

  const exportFiles = () =>
    readdirSync(env.testDir)
      .filter((f) => f.endsWith('.png') || f.endsWith('.pdf'))
      .sort();

  const waitFor = async (fn, timeout = 8000, interval = 80) => {
    const t0 = Date.now();
    for (;;) {
      const value = await fn();
      if (value) return { value, elapsed: Date.now() - t0 };
      if (Date.now() - t0 > timeout) throw new Error(`waitFor timed out after ${timeout}ms`);
      await h.sleep(interval);
    }
  };

  const clearExports = async () => {
    for (const f of exportFiles()) rmSync(path.join(env.testDir, f), { force: true });
    await waitFor(() => exportFiles().length === 0, 3000, 50);
  };

  let exportSeq = 0;
  const waitExport = async (ext) => {
    await waitFor(async () => (await dialog().count()) === 0, 60000, 120);
    const { value: file } = await waitFor(() => {
      const files = exportFiles().filter((f) => f.endsWith(ext));
      if (files.length !== 1) return null;
      const full = path.join(env.testDir, files[0]);
      return existsSync(full) && readFileSync(full).length > 100 ? full : null;
    }, 10000, 100);
    await h.sleep(160);
    exportSeq += 1;
    const kept = path.join(env.savedDir, `export-${String(exportSeq).padStart(2, '0')}${ext}`);
    const buf = readFileSync(file);
    copyFileSync(file, kept);
    return { file, kept, buf, name: path.basename(file), index: exportSeq };
  };

  /** Clears the previous export (same-minute name collision) then confirms and waits for the new file. */
  const exportAndWait = async (ext) => {
    await clearExports();
    await page.locator('[data-testid="export-confirm-button"]').click();
    return waitExport(ext);
  };

  const dialog = () => page.locator('[data-testid="export-dialog"]');
  const summary = async () => lines(await page.locator('[data-testid="export-summary"]').innerText());
  const pixelSize = () => page.locator('[data-testid="export-pixel-size"]').innerText();
  const pageCount = () => page.locator('[data-testid="export-page-count"]').innerText();
  const seg = (label, text) => dialog().locator(`[role="group"][aria-label="${label}"] button`, { hasText: text });
  const pressed = (label) => dialog().locator(`[role="group"][aria-label="${label}"] button[aria-pressed="true"]`).innerText();
  const aria = async (testId, attr) => page.locator(`[data-testid="${testId}"]`).getAttribute(attr);
  const scopeText = async (testId) => lines(await page.locator(`[data-testid="${testId}"]`).innerText());
  const openPng = async () => {
    await page.locator('[data-testid="export-png-button"]').click();
    await h.sleep(380);
  };
  const openPdf = async () => {
    await page.locator('[data-testid="export-pdf-button"]').click();
    await h.sleep(420);
  };

  const openPath = path.join(env.testDir, 'open.mindspace');
  let idA = '';
  let idB = '';
  const pngRuns = {};

  try {
    /* ================================================================ */
    /* 1. 准备导出素材                                                   */
    /* ================================================================ */

    await step('准备导出素材：暖色卡片 A、白色卡片 B、A→B 连线与一张左红右蓝的图片', async () => {
      await h.addCard(260, 180, '导出卡片A', '这是正文内容');
      let s = await h.state();
      const a = s.nodes[0];
      idA = a.id;
      assertEq('卡片 A 位于 flow(140,72) 240×112 z1', [a.type, a.x, a.y, a.w, a.h, a.z, a.title, a.body], ['text', 140, 72, 240, 112, 1, '导出卡片A', '这是正文内容']);

      await h.addCard(760, 180, '导出卡片B', '第二张卡片');
      s = await h.state();
      const b = s.nodes[1];
      idB = b.id;
      assertEq('卡片 B 位于 flow(640,72) 240×112 z2', [b.type, b.x, b.y, b.w, b.h, b.z, b.title, b.body], ['text', 640, 72, 240, 112, 2, '导出卡片B', '第二张卡片']);
      assertEq('两张卡片 ID 互不相同', idA !== idB, true);

      // 把 A 的背景改为暖色 #FEF3C7，便于在导出的位图中确认像素归属
      await page.mouse.click(220, 165);
      await h.sleep(260);
      await h.swatch('背景颜色 #FEF3C7');
      s = await h.state();
      assertEq('仅卡片 A 被选中', s.nodes.map((n) => n.sel), [true, false]);
      assertEq('卡片 A 背景变为 #FEF3C7，B 保持 #FFFFFF', [s.nodes[0].style.background, s.nodes[1].style.background], ['#FEF3C7', '#FFFFFF']);

      // 从 A 的右侧锚点连接到 B 的左侧锚点
      await h.connect(idA, 'right', idB, 'left');
      s = await h.state();
      assertEq('A→B 连线创建成功', s.edges.length, 1);
      const e = s.edges[0];
      assertEq('连线两端与锚点正确', [e.source, e.target, e.sh, e.th], [idA, idB, 'right', 'left']);
      assertEq('连线使用默认「关联关系」语义（显示标签与默认样式）', [e.relation, e.style.path, e.style.lineStyle, e.style.arrow], [
        { type: 'association', name: '关联关系', showLabel: true },
        'bezier',
        'solid',
        'end',
      ]);

      // 取消选中后按 I 插入图片（测试目录中唯一的图片 01-red.png：320×200，左红右蓝）
      await page.mouse.click(300, 700);
      await h.sleep(260);
      s = await h.state();
      assertEq('点击空白处取消选中', s.nodes.map((n) => n.sel), [false, false]);

      await page.keyboard.press('i');
      await waitFor(async () => (await h.state()).nodes.length === 3, 9000, 100);
      await h.sleep(240);
      s = await h.state();
      const img = s.nodes[2];
      assertEq('插入 1 张图片：类型 image、名称 01-red.png、320×200', [img.type, img.name, img.natW, img.natH, img.w, img.h], ['image', '01-red.png', 320, 200, 320, 200]);
      assertEq('图片放置于视口中心：flow(386,253) z3，且为唯一选中项', [img.x, img.y, img.z, img.sel, s.nodes[0].sel, s.nodes[1].sel], [386, 253, 3, true, false, false]);
      assertEq('插入图片后的成功提示', s.toast, { kind: 'success', message: '已插入 1 张图片' });
      assertEq('画布上共 3 个节点 DOM、1 条连线', [await page.locator('.react-flow__node').count(), s.edges.length], [3, 1]);
      assertEq('此时没有导出文件', exportFiles(), []);
    });

    /* ================================================================ */
    /* 2. PNG：默认设置 + 1x 白色背景全量导出                            */
    /* ================================================================ */

    await step('PNG 默认状态（2x、白底、全量 1720×1002 px、选中区域可用）并导出 1x 白底全量：860×501 像素与内容校验', async () => {
      await openPng();
      let s = await h.state();
      assertEq('导出对话框打开且格式为 PNG', s.exportDialog, { open: true, format: 'png' });
      assertEq('对话框标题', await page.locator('#export-title').innerText(), '导出 PNG 图片');
      assertEq('默认摘要：3 节点 1 连线 / 1720×1002 / 白色', await summary(), PNG_DEFAULT_SUMMARY);
      assertEq('默认图片尺寸文本', await pixelSize(), '1720 × 1002 px');
      assertEq('默认选中：格式 PNG、清晰度 2x、背景白色', [await pressed('导出格式'), await pressed('导出清晰度'), await pressed('导出背景')], ['PNG 图片', '2x', '白色背景']);
      assertEq('默认导出范围为全部内容，选中区域可用但未选中', [await aria('export-scope-all', 'aria-checked'), await aria('export-scope-selection', 'aria-checked'), await page.locator('[data-testid="export-scope-selection"]').isDisabled()], ['true', 'false', false]);
      assertEq('选中区域文案（图片当前被选中）', await scopeText('export-scope-selection'), ['选中区域（1 个节点）', '只导出选中的节点及它们之间的连接线']);
      assertEq('全部内容文案', await scopeText('export-scope-all'), ['全部内容', '导出整个画布中的所有节点与连接线']);
      assertEq('PNG 对话框不显示 PDF 专属设置', [await dialog().locator('[aria-label="PDF 页面尺寸"]').count(), await page.locator('[data-testid="export-fit-single"]').count(), await page.locator('[data-testid="export-fit-tile"]').count()], [0, 0, 0]);
      const docBefore = docCore(s);

      await seg('导出清晰度', '1x').click();
      await h.sleep(260);
      assertEq('切到 1x 后清晰度为 1x', await pressed('导出清晰度'), '1x');
      assertEq('切到 1x 后图片尺寸变为 860×501', await pixelSize(), '860 × 501 px');
      assertEq('1x 摘要', await summary(), ['导出内容', '3 个节点 · 1 条连接线', '图片尺寸', '860 × 501 px', '背景', '白色']);

      const r = await exportAndWait('.png');
      pngRuns[1] = r;
      assertMatch('1x 导出文件名带项目名与时间戳', r.name, /^未命名项目-\d{8}-\d{4}\.png$/);
      assertEq('1x PNG 位于测试目录且已归档', [existsSync(r.file), existsSync(r.kept), r.file, r.kept], [true, true, path.join(env.testDir, r.name), path.join(env.savedDir, 'export-01.png')]);
      assertEq('1x PNG 头信息：860×501、8 位 RGBA', pngIhdr(r.buf), { sig: '89504e470d0a1a0a', w: 860, h: 501, bitDepth: 8, colorType: 6 });

      const px = await pngPixels(page, r.buf, [
        ['corner', 2, 2],
        ['cardA', 280, 160],
        ['imgRed', 386, 341],
        ['imgBlue', 546, 341],
        ['outsideBelowB', 100, 480],
      ]);
      assertEq('1x 白底像素：左上角与画布外留白为纯白', [px.corner, px.outsideBelowB], [[255, 255, 255, 255], [255, 255, 255, 255]]);
      assertEq('1x 白底像素：卡片 A 为暖色 #FEF3C7', px.cardA, [254, 243, 199, 255]);
      assertEq('1x 白底像素：内嵌图片左半红色 #EF4444、右半蓝色 #3B82F6', [px.imgRed, px.imgBlue], [[239, 68, 68, 255], [59, 130, 246, 255]]);

      s = await h.state();
      assertEq('导出成功后对话框关闭', [await dialog().count(), s.exportDialog.open], [0, false]);
      assertEq('导出成功提示包含完整保存路径', s.toast, { kind: 'success', message: `已导出：${r.file}` });
      assertEq('PNG 导出只读：节点、连线、选中状态与历史均不变', docCore(s), docBefore);
    });

    /* ================================================================ */
    /* 3. PNG：2x / 3x 清晰度                                            */
    /* ================================================================ */

    await step('PNG 2x 与 3x 白底全量导出：每次打开重置为默认设置，输出 1720×1002 与 2580×1503，2x 像素位置按倍率放大', async () => {
      // 2x
      await openPng();
      assertEq('再次打开 PNG 对话框：默认仍为 2x 白底全量', [await pressed('导出清晰度'), await pressed('导出背景'), await pixelSize(), await summary()], ['2x', '白色背景', '1720 × 1002 px', PNG_DEFAULT_SUMMARY]);
      const r2 = await exportAndWait('.png');
      pngRuns[2] = r2;
      assertMatch('2x 导出文件名格式正确', r2.name, /^未命名项目-\d{8}-\d{4}\.png$/);
      assertEq('2x PNG 头信息：1720×1002、8 位 RGBA', pngIhdr(r2.buf), { sig: '89504e470d0a1a0a', w: 1720, h: 1002, bitDepth: 8, colorType: 6 });
      const px2 = await pngPixels(page, r2.buf, [
        ['corner', 2, 2],
        ['cardA', 560, 320],
        ['imgRed', 772, 682],
        ['imgBlue', 1092, 682],
      ]);
      assertEq('2x 白底像素：角落纯白，卡片 A 暖色', [px2.corner, px2.cardA], [[255, 255, 255, 255], [254, 243, 199, 255]]);
      assertEq('2x 白底像素：图片红/蓝两半按 2 倍坐标取色正确', [px2.imgRed, px2.imgBlue], [[239, 68, 68, 255], [59, 130, 246, 255]]);
      assertEq('2x 导出成功提示', (await h.state()).toast, { kind: 'success', message: `已导出：${r2.file}` });

      // 3x
      await openPng();
      await seg('导出清晰度', '3x').click();
      await h.sleep(260);
      assertEq('切到 3x 后清晰度为 3x', await pressed('导出清晰度'), '3x');
      assertEq('3x 摘要中的图片尺寸为 2580×1503 px', await summary(), ['导出内容', '3 个节点 · 1 条连接线', '图片尺寸', '2580 × 1503 px', '背景', '白色']);
      const r3 = await exportAndWait('.png');
      pngRuns[3] = r3;
      assertMatch('3x 导出文件名格式正确', r3.name, /^未命名项目-\d{8}-\d{4}\.png$/);
      assertEq('3x PNG 头信息：2580×1503、8 位 RGBA', pngIhdr(r3.buf), { sig: '89504e470d0a1a0a', w: 2580, h: 1503, bitDepth: 8, colorType: 6 });
      assert('更高清晰度产生更大的文件（3x > 2x > 1x）', r3.buf.length > r2.buf.length && r2.buf.length > pngRuns[1].buf.length, `${r3.buf.length} / ${r2.buf.length} / ${pngRuns[1].buf.length}`);
      assertEq('3x 导出成功提示', (await h.state()).toast, { kind: 'success', message: `已导出：${r3.file}` });
    });

    /* ================================================================ */
    /* 4. PNG：透明背景                                                  */
    /* ================================================================ */

    await step('PNG 1x 透明背景全量导出：留白与画布外区域 alpha=0，卡片与图片保持不透明；每次打开背景重置为白色', async () => {
      await openPng();
      // 上次导出选了 3x 透明前先确认重置
      assertEq('重新打开 PNG 对话框后清晰度与背景重置为 2x / 白色', [await pressed('导出清晰度'), await pressed('导出背景')], ['2x', '白色背景']);
      await seg('导出清晰度', '1x').click();
      await h.sleep(220);
      await seg('导出背景', '透明背景').click();
      await h.sleep(260);
      assertEq('背景切换为透明', await pressed('导出背景'), '透明背景');
      assertEq('透明背景摘要', await summary(), ['导出内容', '3 个节点 · 1 条连接线', '图片尺寸', '860 × 501 px', '背景', '透明']);

      const r = await exportAndWait('.png');
      pngRuns.transparent = r;
      assertMatch('透明 PNG 文件名格式正确', r.name, /^未命名项目-\d{8}-\d{4}\.png$/);
      assertEq('透明 PNG 头信息：860×501、含 alpha 通道（colorType 6）', pngIhdr(r.buf), { sig: '89504e470d0a1a0a', w: 860, h: 501, bitDepth: 8, colorType: 6 });

      const px = await pngPixels(page, r.buf, [
        ['corner', 2, 2],
        ['paddingRight', 850, 20],
        ['emptyTopCenter', 430, 25],
        ['cardA', 280, 160],
        ['imgRed', 386, 341],
      ]);
      assertEq('透明 PNG 像素：左上角、右侧留白与顶部空白完全透明', [px.corner, px.paddingRight, px.emptyTopCenter], [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]]);
      assertEq('透明 PNG 像素：卡片 A 与图片保持完全不透明', [px.cardA, px.imgRed], [[254, 243, 199, 255], [239, 68, 68, 255]]);

      const alpha = await pngAlphaStats(page, r.buf);
      assertEq('透明 PNG 像素总数等于 860×501', alpha.total, 860 * 501);
      assert('透明 PNG 含大量全透明像素（>150000）', alpha.transparent > 150000, `transparent=${alpha.transparent}`);
      assert('透明 PNG 保留不透明的内容像素（>110000）', alpha.opaque > 110000, `opaque=${alpha.opaque}`);
      assert('透明 PNG 含抗锯齿/阴影产生的半透明像素', alpha.partial > 0, `partial=${alpha.partial}`);
      assertEq('透明 PNG 导出成功提示', (await h.state()).toast, { kind: 'success', message: `已导出：${r.file}` });
    });

    /* ================================================================ */
    /* 5. PNG：选中区域导出                                              */
    /* ================================================================ */

    await step('PNG 选中区域：打开时仍默认全部内容；仅选 B 导出 360×232；Ctrl 多选 A+B 导出 860×232 且包含两者之间的连线', async () => {
      // 仅选中 B
      await page.mouse.click(800, 200);
      await h.sleep(280);
      let s = await h.state();
      assertEq('单击 B 后仅选中卡片 B', s.nodes.filter((n) => n.sel).map((n) => n.title), ['导出卡片B']);

      await openPng();
      assertEq('只选中 B 时打开对话框仍默认「全部内容」', [await aria('export-scope-all', 'aria-checked'), await summary()], ['true', PNG_DEFAULT_SUMMARY]);
      assertEq('选中区域卡片显示 1 个节点', await scopeText('export-scope-selection'), ['选中区域（1 个节点）', '只导出选中的节点及它们之间的连接线']);

      await page.locator('[data-testid="export-scope-selection"]').click();
      await h.sleep(260);
      assertEq('切换为选中区域后单选项状态', [await aria('export-scope-selection', 'aria-checked'), await aria('export-scope-all', 'aria-checked')], ['true', 'false']);
      await seg('导出清晰度', '1x').click();
      await h.sleep(240);
      assertEq('选中 B：默认白色背景、1x 摘要为 1 节点 0 连线 360×232', await summary(), ['导出内容', '1 个节点 · 0 条连接线', '图片尺寸', '360 × 232 px', '背景', '白色']);
      assertEq('选中 B：图片尺寸文本', await pixelSize(), '360 × 232 px');

      const r1 = await exportAndWait('.png');
      pngRuns.selection1 = r1;
      assertMatch('选中区域 PNG 文件名格式正确', r1.name, /^未命名项目-\d{8}-\d{4}\.png$/);
      assertEq('选中 B 导出 PNG 头信息：360×232、8 位 RGBA', pngIhdr(r1.buf), { sig: '89504e470d0a1a0a', w: 360, h: 232, bitDepth: 8, colorType: 6 });
      const px1 = await pngPixels(page, r1.buf, [
        ['corner', 2, 2],
        ['textArea', 30, 30],
        ['bottomRightPad', 350, 225],
      ]);
      assertEq('选中 B PNG 像素：四角留白为纯白', [px1.corner, px1.textArea, px1.bottomRightPad], [[255, 255, 255, 255], [255, 255, 255, 255], [255, 255, 255, 255]]);
      // 选中 B 时 B 自身成为舞台原点：舞台坐标 (60,60)-(300,172)
      const bNonWhite = await scanPng(page, r1.buf, { x: 60, y: 60, w: 240, h: 112 }, 'nonWhite');
      const bDark = await scanPng(page, r1.buf, { x: 60, y: 60, w: 240, h: 112 }, 'dark');
      assert('选中 B PNG 在卡片区域内渲染出卡片内容（边框/文字非白像素 >100）', bNonWhite > 100, `nonWhite=${bNonWhite}`);
      assert('选中 B PNG 在卡片区域内渲染出深色文字像素（>30）', bDark > 30, `dark=${bDark}`);
      assertEq('选中 B 导出成功提示', (await h.state()).toast, { kind: 'success', message: `已导出：${r1.file}` });

      // Ctrl 多选 A + B
      await page.mouse.click(220, 165);
      await h.sleep(220);
      await page.keyboard.down('Control');
      await page.mouse.click(800, 200);
      await page.keyboard.up('Control');
      await h.sleep(300);
      s = await h.state();
      assertEq('单击 A 后 Ctrl 单击 B，多选 A 与 B', s.nodes.filter((n) => n.sel).map((n) => n.title), ['导出卡片A', '导出卡片B']);

      await openPng();
      assertEq('多选时打开对话框仍默认全部内容（3 个节点）', await summary(), PNG_DEFAULT_SUMMARY);
      await page.locator('[data-testid="export-scope-selection"]').click();
      await h.sleep(260);
      assertEq('多选时选中区域卡片显示 2 个节点', await scopeText('export-scope-selection'), ['选中区域（2 个节点）', '只导出选中的节点及它们之间的连接线']);
      await seg('导出清晰度', '1x').click();
      await h.sleep(240);
      assertEq('选中 A+B：摘要为 2 节点 1 连线 860×232 白色', await summary(), ['导出内容', '2 个节点 · 1 条连接线', '图片尺寸', '860 × 232 px', '背景', '白色']);
      assertEq('选中 A+B：图片尺寸文本', await pixelSize(), '860 × 232 px');

      const r2 = await exportAndWait('.png');
      pngRuns.selection2 = r2;
      assertMatch('多选区域 PNG 文件名格式正确', r2.name, /^未命名项目-\d{8}-\d{4}\.png$/);
      assertEq('选中 A+B 导出 PNG 头信息：860×232、8 位 RGBA', pngIhdr(r2.buf), { sig: '89504e470d0a1a0a', w: 860, h: 232, bitDepth: 8, colorType: 6 });
      const px2 = await pngPixels(page, r2.buf, [
        ['corner', 2, 2],
        ['topEmpty', 430, 20],
        ['cardA', 280, 160],
      ]);
      assertEq('选中 A+B PNG 像素：四角留白与顶部空白为纯白，卡片 A 为暖色', [px2.corner, px2.topEmpty, px2.cardA], [[255, 255, 255, 255], [255, 255, 255, 255], [254, 243, 199, 255]]);
      const aNonWhite = await scanPng(page, r2.buf, { x: 60, y: 60, w: 240, h: 112 }, 'nonWhite');
      const bNonWhite2 = await scanPng(page, r2.buf, { x: 560, y: 60, w: 240, h: 112 }, 'nonWhite');
      const edgeNonWhite = await scanPng(page, r2.buf, { x: 300, y: 96, w: 260, h: 40 }, 'nonWhite');
      assert('选中 A+B PNG 同时渲染了卡片 A 与卡片 B 的内容', aNonWhite > 100 && bNonWhite2 > 100, `A=${aNonWhite} B=${bNonWhite2}`);
      assert('选中 A+B PNG 在 A、B 之间（x 300..560）渲染了连线及关系标签（非白像素 >100）', edgeNonWhite > 100, `edge=${edgeNonWhite}`);
      assertEq('选中 A+B 导出成功提示', (await h.state()).toast, { kind: 'success', message: `已导出：${r2.file}` });

      // Esc 关闭对话框
      await openPng();
      assertEq('再次打开 PNG 对话框', [(await h.state()).exportDialog.open, await dialog().count()], [true, 1]);
      await page.keyboard.press('Escape');
      await h.sleep(320);
      s = await h.state();
      assertEq('按 Esc 关闭导出对话框且 UI 状态同步', [await dialog().count(), s.exportDialog.open], [0, false]);
      assertEq('Esc 关闭不改变选中状态与文档', s.nodes.filter((n) => n.sel).map((n) => n.title), ['导出卡片A', '导出卡片B']);
    });

    /* ================================================================ */
    /* 6. PDF：默认 A4 纵向自动分页                                      */
    /* ================================================================ */

    await step('PDF 默认状态：A4 纵向、自动分页、2x；未选中节点时禁用选中区域；导出 1 页 A4 纵向 PDF', async () => {
      await page.mouse.click(300, 700);
      await h.sleep(260);
      let s = await h.state();
      assertEq('点击空白处取消全部选中', s.nodes.filter((n) => n.sel).length, 0);

      await openPdf();
      s = await h.state();
      assertEq('导出对话框打开且格式为 PDF', s.exportDialog, { open: true, format: 'pdf' });
      assertEq('对话框标题', await page.locator('#export-title').innerText(), '导出 PDF 文档');
      assertEq('默认 PDF 摘要', await summary(), PDF_DEFAULT_SUMMARY);
      assertEq('默认页面规格文本：A4（210 × 297 mm）', await pressed('PDF 页面尺寸'), 'A4（210 × 297 mm）');
      assertEq('默认页面方向：纵向', await pressed('PDF 页面方向'), '纵向');
      assertEq('默认输出分辨率：2x', await pressed('PDF 输出分辨率'), '2x');
      assertEq('默认页面适配为自动分页（tile=true、single=false）', [await aria('export-fit-tile', 'aria-checked'), await aria('export-fit-single', 'aria-checked')], ['true', 'false']);
      assertEq('默认导出范围为全部内容', [await aria('export-scope-all', 'aria-checked'), await aria('export-scope-selection', 'aria-checked')], ['true', 'false']);
      assertEq('未选中节点时禁用选中区域并给出说明', [await page.locator('[data-testid="export-scope-selection"]').isDisabled(), await scopeText('export-scope-selection')], [true, ['选中区域', '当前没有选中任何节点']]);
      assertEq('PDF 对话框不显示 PNG 专属设置', [await dialog().locator('[aria-label="导出清晰度"]').count(), await dialog().locator('[aria-label="导出背景"]').count()], [0, 0]);
      assertEq('确认与取消按钮文案', [await page.locator('[data-testid="export-confirm-button"]').innerText(), await page.locator('[data-testid="export-cancel-button"]').innerText(), await page.locator('[data-testid="export-close-button"]').getAttribute('aria-label')], ['导出 PDF', '取消', '关闭导出对话框']);
      const docBefore = docCore(s);

      const r = await exportAndWait('.pdf');
      pngRuns.pdfDefault = r;
      assertMatch('默认 PDF 文件名带项目名与时间戳', r.name, /^未命名项目-\d{8}-\d{4}\.pdf$/);
      assertEq('默认 PDF 位于测试目录且已归档', [existsSync(r.file), existsSync(r.kept), r.kept], [true, true, path.join(env.savedDir, 'export-07.pdf')]);
      pdfAssert('默认 A4 纵向自动分页 PDF', r.buf, 1, 210, 297);

      s = await h.state();
      assertEq('PDF 导出后对话框关闭', [await dialog().count(), s.exportDialog.open], [0, false]);
      assertEq('PDF 导出成功提示包含完整保存路径', s.toast, { kind: 'success', message: `已导出：${r.file}` });
      assertEq('PDF 导出只读：节点、连线、选中状态与历史均不变', docCore(s), docBefore);
    });

    /* ================================================================ */
    /* 7. PDF：A3 横向 + 适应单页                                        */
    /* ================================================================ */

    await step('PDF A3 + 横向 + 适应单页：重新打开后设置重置，导出 1 页 420×297mm 横向 PDF', async () => {
      await openPdf();
      assertEq('再次打开 PDF 对话框：设置重置为 A4 / 纵向 / 2x / 自动分页', [await pressed('PDF 页面尺寸'), await pressed('PDF 页面方向'), await pressed('PDF 输出分辨率'), await aria('export-fit-tile', 'aria-checked')], ['A4（210 × 297 mm）', '纵向', '2x', 'true']);
      assertEq('重置后的摘要', await summary(), PDF_DEFAULT_SUMMARY);

      await seg('PDF 页面尺寸', 'A3').click();
      await h.sleep(240);
      await seg('PDF 页面方向', '横向').click();
      await h.sleep(240);
      await page.locator('[data-testid="export-fit-single"]').click();
      await h.sleep(280);
      assertEq('设置后的分段控件状态：A3 / 横向 / 2x', [await pressed('PDF 页面尺寸'), await pressed('PDF 页面方向'), await pressed('PDF 输出分辨率')], ['A3（297 × 420 mm）', '横向', '2x']);
      assertEq('页面适配切换为适应单页（single=true、tile=false）', [await aria('export-fit-single', 'aria-checked'), await aria('export-fit-tile', 'aria-checked')], ['true', 'false']);
      assertEq('A3 横向单页摘要', await summary(), ['导出内容', '3 个节点 · 1 条连接线', '页面规格', '420 × 297 mm · 横向', '预计页数', '1 页', '导出尺寸', '1720 × 1002 px']);

      const r = await exportAndWait('.pdf');
      pngRuns.pdfA3 = r;
      assertMatch('A3 PDF 文件名格式正确', r.name, /^未命名项目-\d{8}-\d{4}\.pdf$/);
      pdfAssert('A3 横向适应单页 PDF', r.buf, 1, 420, 297);
      assertEq('A3 PDF 导出成功提示', (await h.state()).toast, { kind: 'success', message: `已导出：${r.file}` });
    });

    /* ================================================================ */
    /* 8. PDF：自定义尺寸 + 3x                                           */
    /* ================================================================ */

    await step('PDF 自定义页面 150×100mm（纵向取 100×150）+ 适应单页 + 3x：输入框切换、摘要 2580×1503px，导出 1 页 100×150mm PDF', async () => {
      await openPdf();
      assertEq('重新打开后仍为默认 A4 / 纵向 / 自动分页 / 2x', [await pressed('PDF 页面尺寸'), await pressed('PDF 页面方向'), await aria('export-fit-tile', 'aria-checked'), await pressed('PDF 输出分辨率')], ['A4（210 × 297 mm）', '纵向', 'true', '2x']);
      assertEq('自定义尺寸输入框默认隐藏', await dialog().locator('.export-custom-size').count(), 0);

      await seg('PDF 页面尺寸', '自定义').click();
      await h.sleep(260);
      const widthInput = dialog().locator('input[aria-label="页面宽度"]');
      const heightInput = dialog().locator('input[aria-label="页面高度"]');
      assertEq('选择自定义后出现宽高输入框，默认 210×297', [await widthInput.count(), await heightInput.count(), await widthInput.inputValue(), await heightInput.inputValue()], [1, 1, '210', '297']);
      await h.setNumber(widthInput, 150);
      await h.setNumber(heightInput, 100);
      await page.locator('[data-testid="export-fit-single"]').click();
      await h.sleep(240);
      await seg('PDF 输出分辨率', '3x').click();
      await h.sleep(280);

      assertEq('自定义设置后的分段控件状态', [await pressed('PDF 页面尺寸'), await pressed('PDF 页面方向'), await pressed('PDF 输出分辨率')], ['自定义', '纵向', '3x']);
      assertEq('自定义 150×100 纵向取短边为宽：页面规格 100 × 150 mm，预计 1 页', await summary(), ['导出内容', '3 个节点 · 1 条连接线', '页面规格', '100 × 150 mm · 纵向', '预计页数', '1 页', '导出尺寸', '2580 × 1503 px']);
      assertEq('预计页数文本为 1 页', await pageCount(), '1 页');

      const r = await exportAndWait('.pdf');
      pngRuns.pdfCustom = r;
      assertMatch('自定义 PDF 文件名格式正确', r.name, /^未命名项目-\d{8}-\d{4}\.pdf$/);
      pdfAssert('自定义 100×150mm 3x 单页 PDF', r.buf, 1, 100, 150);
      assertEq('自定义 PDF 导出成功提示', (await h.state()).toast, { kind: 'success', message: `已导出：${r.file}` });
    });

    /* ================================================================ */
    /* 9. 打开远距离节点项目 + 自动分页页数估算                          */
    /* ================================================================ */

    const farDoc = {
      schemaVersion: 1,
      meta: { id: 'prj_far', name: '分页测试', createdAt: '2026-01-03T00:00:00.000Z', updatedAt: '2026-01-03T00:00:00.000Z' },
      canvas: { background: 'dots', backgroundColor: '#F5F6FA', gridSize: 20, snapToGrid: false, showGuides: true, snapToNodes: true },
      viewport: { x: 0, y: 0, zoom: 1 },
      nodes: [
        { id: 'far_1', type: 'text', position: { x: 0, y: 0 }, width: 240, height: 120, zIndex: 1, data: { title: '左上节点', body: '分页测试', cardType: 'core' } },
        { id: 'far_2', type: 'text', position: { x: 3000, y: 2000 }, width: 240, height: 120, zIndex: 2, data: { title: '右下节点', body: '第二页内容', cardType: 'normal' } },
      ],
      edges: [
        {
          id: 'far_e',
          source: 'far_1',
          target: 'far_2',
          sourceHandle: 'right',
          targetHandle: 'left',
          data: { relation: { type: 'association', name: '关联关系', showLabel: true } },
        },
      ],
    };

    await step('Ctrl+O 打开手工构造的《分页测试》（未保存更改先确认「不保存」）：自动适应视图 29%，验证不同纸张/方向/分辨率下的预计页数', async () => {
      writeFileSync(openPath, JSON.stringify(farDoc));
      let s = await h.state();
      assertEq('打开前当前项目有未保存更改', [s.name, s.dirty, s.nodes.length], ['未命名项目', true, 3]);

      await page.keyboard.press('Control+o');
      await h.sleep(420);
      const confirm = page.locator('[data-testid="confirm-dialog"]');
      assertEq('打开项目前弹出未保存确认框', await confirm.isVisible(), true);
      assertEq('确认框标题与按钮', [await page.locator('#confirm-title').innerText(), await confirm.locator('button').allInnerTexts()], ['有未保存的更改', ['不保存', '取消', '保存并继续']]);
      await page.locator('[data-testid="confirm-alt"]').click();

      await waitFor(async () => (await h.state()).name === '分页测试', 9000, 100);
      await waitFor(async () => (await h.zoomText()) === '29%', 3000, 80);
      await h.sleep(220);
      s = await h.state();
      assertEq('打开后的文档摘要', [s.name, s.filePath, s.dirty, s.saveStatus, s.nodes.map((n) => n.title), s.edges.length, s.past, s.future], ['分页测试', openPath, false, 'saved', ['左上节点', '右下节点'], 1, [], []]);
      assertEq('打开成功提示', s.toast, { kind: 'success', message: '已打开：分页测试' });

      // 包围盒 3240×2120，画布 1111×765，padding 0.18：水平留白 84、垂直留白 58
      // zoom = min((1111-168)/3240, (765-116)/2120) = min(943/3240, 649/2120) = 943/3240 ≈ 0.29105 → 29%
      const zoom = 943 / 3240;
      assertNear('自动适应视图缩放 ≈ 29.1%', s.viewport.zoom, zoom, 0.001);
      assertNear('自动适应后视口 x 使包围盒水平居中', s.viewport.x, 1111 / 2 - 1620 * zoom, 2);
      assertNear('自动适应后视口 y 使包围盒垂直居中', s.viewport.y, 765 / 2 - 1060 * zoom, 2);
      assertEq('缩放百分比文本', await h.zoomText(), '29%');
      await clearExports();
      assertEq('清理上一份导出后测试目录无导出文件', exportFiles(), []);

      await openPdf();
      assertEq('默认摘要：2 节点 1 连线 / A4 纵向 / 8 页 / 6720×4480', await summary(), FAR_DEFAULT_SUMMARY);
      assertEq('默认预计页数文本', await pageCount(), '8 页');
      assertEq('默认页面适配为自动分页 2x', [await aria('export-fit-tile', 'aria-checked'), await pressed('PDF 输出分辨率')], ['true', '2x']);

      await seg('PDF 输出分辨率', '3x').click();
      await h.sleep(280);
      assertEq('A4 纵向 3x 预计页数', await pageCount(), '18 页');
      assertEq('A4 纵向 3x 摘要（导出尺寸 10080 × 6720 px）', await summary(), ['导出内容', '2 个节点 · 1 条连接线', '页面规格', '210 × 297 mm · 纵向', '预计页数', '18 页', '导出尺寸', '10080 × 6720 px']);

      await seg('PDF 输出分辨率', '2x').click();
      await h.sleep(260);
      assertEq('切回 2x 预计页数回到 8 页', await pageCount(), '8 页');

      await seg('PDF 页面尺寸', 'A3').click();
      await h.sleep(260);
      assertEq('A3 纵向 2x 预计页数', await pageCount(), '6 页');

      await seg('PDF 页面方向', '横向').click();
      await h.sleep(260);
      assertEq('A3 横向 2x 预计页数', await pageCount(), '4 页');

      await seg('PDF 页面尺寸', 'A4').click();
      await h.sleep(260);
      assertEq('A4 横向 2x 预计页数', await pageCount(), '9 页');

      await seg('PDF 页面方向', '纵向').click();
      await h.sleep(260);
      assertEq('恢复 A4 纵向 2x 后预计页数与摘要回到默认', [await pageCount(), await summary()], ['8 页', FAR_DEFAULT_SUMMARY]);

      // 仅估算，不导出：取消关闭对话框，不应生成任何文件
      await page.keyboard.press('Escape');
      await h.sleep(320);
      assertEq('Esc 关闭估算对话框', [await dialog().count(), (await h.state()).exportDialog.open], [0, false]);
      assertEq('仅估算不产生导出文件', exportFiles(), []);
      assertEq('归档导出数量仍为 9', readdirSync(env.savedDir).length, 9);
    });

    /* ================================================================ */
    /* 10. PDF：自动分页实际导出 8 页                                    */
    /* ================================================================ */

    await step('《分页测试》默认自动分页导出：实际生成 8 页 A4 纵向 PDF，每页 MediaBox 一致，文件名跟随项目名', async () => {
      await openPdf();
      assertEq('打开时默认摘要恢复为 A4 纵向 2x 自动分页 8 页', await summary(), FAR_DEFAULT_SUMMARY);
      const r = await exportAndWait('.pdf');
      pngRuns.farTile = r;
      assertMatch('分页 PDF 文件名使用当前项目名', r.name, /^分页测试-\d{8}-\d{4}\.pdf$/);
      const info = pdfAssert('《分页测试》自动分页 PDF', r.buf, 8, 210, 297);
      assert('8 页 PDF 体积明显大于单页 PDF（>100000 字节）', info.size > 100000, `size=${info.size}`);
      const s = await h.state();
      assertEq('分页导出后对话框关闭、显示成功提示', [await dialog().count(), s.exportDialog.open, s.toast], [0, false, { kind: 'success', message: `已导出：${r.file}` }]);
      assertEq('分页导出不改变文档内容与已保存状态', [s.name, s.dirty, s.nodes.length, s.edges.length, s.past], ['分页测试', false, 2, 1, []]);
    });

    /* ================================================================ */
    /* 11. PDF：适应单页                                                 */
    /* ================================================================ */

    await step('《分页测试》切换「适应单页」：预计页数 1 页，导出 1 页 A4 纵向 PDF', async () => {
      await openPdf();
      assertEq('重新打开：默认仍为自动分页 8 页', [await aria('export-fit-tile', 'aria-checked'), await pageCount()], ['true', '8 页']);
      await page.locator('[data-testid="export-fit-single"]').click();
      await h.sleep(280);
      assertEq('切到适应单页后的单选项状态', [await aria('export-fit-single', 'aria-checked'), await aria('export-fit-tile', 'aria-checked')], ['true', 'false']);
      assertEq('适应单页摘要：1 页、6720×4480 px', await summary(), ['导出内容', '2 个节点 · 1 条连接线', '页面规格', '210 × 297 mm · 纵向', '预计页数', '1 页', '导出尺寸', '6720 × 4480 px']);
      assertEq('适应单页预计页数文本', await pageCount(), '1 页');

      const r = await exportAndWait('.pdf');
      pngRuns.farSingle = r;
      assertMatch('适应单页 PDF 文件名使用当前项目名', r.name, /^分页测试-\d{8}-\d{4}\.pdf$/);
      pdfAssert('《分页测试》适应单页 PDF', r.buf, 1, 210, 297);
      const s = await h.state();
      assertEq('适应单页导出成功提示、对话框关闭', [await dialog().count(), s.exportDialog.open, s.toast], [0, false, { kind: 'success', message: `已导出：${r.file}` }]);
    });

    /* ================================================================ */
    /* 12. PDF：选中区域                                                 */
    /* ================================================================ */

    await step('只选中《左上节点》导出 PDF：默认仍为全部内容，切到选中区域后摘要为 1 节点 0 连线 720×480 px，实际 1 页', async () => {
      await h.clickNode('far_1', 0.2, 0.25);
      let s = await h.state();
      assertEq('点击左上节点后仅它被选中', s.nodes.filter((n) => n.sel).map((n) => n.title), ['左上节点']);

      await openPdf();
      assertEq('只选中 1 个节点时打开对话框仍默认全部内容（2 节点 1 连线）', [await aria('export-scope-all', 'aria-checked'), await summary()], ['true', FAR_DEFAULT_SUMMARY]);
      assertEq('选中区域卡片显示 1 个节点且可用', [await page.locator('[data-testid="export-scope-selection"]').isDisabled(), await scopeText('export-scope-selection')], [false, ['选中区域（1 个节点）', '只导出选中的节点及它们之间的连接线']]);

      await page.locator('[data-testid="export-scope-selection"]').click();
      await h.sleep(300);
      assertEq('切换为选中区域后单选项状态', [await aria('export-scope-selection', 'aria-checked'), await aria('export-scope-all', 'aria-checked')], ['true', 'false']);
      assertEq('选中区域 PDF 摘要：1 节点 0 连线、A4 纵向、1 页、720×480 px', await summary(), ['导出内容', '1 个节点 · 0 条连接线', '页面规格', '210 × 297 mm · 纵向', '预计页数', '1 页', '导出尺寸', '720 × 480 px']);

      const r = await exportAndWait('.pdf');
      pngRuns.farSelection = r;
      assertMatch('选中区域 PDF 文件名使用当前项目名', r.name, /^分页测试-\d{8}-\d{4}\.pdf$/);
      pdfAssert('《分页测试》选中区域 PDF', r.buf, 1, 210, 297);
      s = await h.state();
      assertEq('选中区域 PDF 导出成功提示、对话框关闭', [await dialog().count(), s.exportDialog.open, s.toast], [0, false, { kind: 'success', message: `已导出：${r.file}` }]);
      assertEq('导出后保持原来的节点选中状态', s.nodes.filter((n) => n.sel).map((n) => n.title), ['左上节点']);
    });

    /* ================================================================ */
    /* 13. 空画布保护 + 最终核对                                         */
    /* ================================================================ */

    await step('空画布导出保护：Ctrl+N 新建后打开 PNG 对话框显示「暂无可导出内容」且禁用导出与选中区域；对话框内切换格式、关闭按钮均正常，不产生任何文件', async () => {
      let s = await h.state();
      assertEq('新建前当前项目为已保存的《分页测试》', [s.name, s.dirty], ['分页测试', false]);

      await page.keyboard.press('Control+n');
      await h.sleep(520);
      s = await h.state();
      assertEq('干净状态 Ctrl+N 直接新建空白项目（无确认框）', [s.confirm, s.name, s.filePath, s.dirty, s.nodes.length, s.edges.length, s.past, s.toast], [null, '未命名项目', null, false, 0, 0, [], { kind: 'info', message: '已创建新项目' }]);
      await clearExports();
      assertEq('清空旧导出后测试目录无导出文件', exportFiles(), []);

      await openPng();
      assertEq('空画布打开 PNG 对话框', [(await h.state()).exportDialog.open, await page.locator('#export-title').innerText()], [true, '导出 PNG 图片']);
      assertEq('空画布摘要显示暂无可导出内容', await summary(), EMPTY_SUMMARY);
      assertEq('空画布禁用导出按钮与选中区域', [await page.locator('[data-testid="export-confirm-button"]').isDisabled(), await page.locator('[data-testid="export-scope-selection"]').isDisabled()], [true, true]);
      assertEq('空画布时选中区域说明为未选中任何节点', await scopeText('export-scope-selection'), ['选中区域', '当前没有选中任何节点']);
      assertEq('空画布不显示尺寸行（无像素尺寸元素），确认按钮仍为「导出 PNG」', [await page.locator('[data-testid="export-pixel-size"]').count(), await page.locator('[data-testid="export-confirm-button"]').innerText(), await page.locator('[data-testid="export-error"]').count()], [0, '导出 PNG', 0]);

      // 在对话框内切换为 PDF：标题、按钮与摘要同步更新，仍为空画布禁用态
      await seg('导出格式', 'PDF 文档').click();
      await h.sleep(280);
      assertEq('对话框内切到 PDF 后标题与选中格式', [await page.locator('#export-title').innerText(), await pressed('导出格式')], ['导出 PDF 文档', 'PDF 文档']);
      assertEq('空画布 PDF：摘要仍为暂无可导出内容，导出与选中区域均禁用', [await summary(), await page.locator('[data-testid="export-confirm-button"]').isDisabled(), await page.locator('[data-testid="export-scope-selection"]').isDisabled(), await page.locator('[data-testid="export-confirm-button"]').innerText()], [EMPTY_SUMMARY, true, true, '导出 PDF']);
      assertEq('切到 PDF 后出现页面适配控件但不显示页数行或 PNG 背景控件', [await page.locator('[data-testid="export-fit-tile"]').count(), await page.locator('[data-testid="export-page-count"]').count(), await dialog().locator('[aria-label="导出背景"]').count()], [1, 0, 0]);

      // 切回 PNG 并点击取消按钮关闭
      await seg('导出格式', 'PNG 图片').click();
      await h.sleep(260);
      assertEq('切回 PNG 后标题、摘要与禁用状态恢复', [await page.locator('#export-title').innerText(), await summary(), await page.locator('[data-testid="export-confirm-button"]').isDisabled()], ['导出 PNG 图片', EMPTY_SUMMARY, true]);
      await page.locator('[data-testid="export-cancel-button"]').click();
      await h.sleep(320);
      s = await h.state();
      assertEq('点击取消关闭对话框，未生成任何 PNG 文件', [await dialog().count(), s.exportDialog.open, exportFiles()], [0, false, []]);

      // 通过顶部按钮直接打开 PDF 空画布对话框，并由右上角关闭按钮关闭
      await openPdf();
      assertEq('空画布从顶部打开 PDF 对话框', [await page.locator('#export-title').innerText(), await summary(), await page.locator('[data-testid="export-confirm-button"]').isDisabled(), await page.locator('[data-testid="export-scope-selection"]').isDisabled(), await page.locator('[data-testid="export-page-count"]').count()], ['导出 PDF 文档', EMPTY_SUMMARY, true, true, 0]);
      assertEq('空画布 PDF 对话框不显示 PNG 专属设置', [await dialog().locator('[aria-label="导出清晰度"]').count(), await dialog().locator('[aria-label="导出背景"]').count()], [0, 0]);
      await page.locator('[data-testid="export-close-button"]').click();
      await h.sleep(320);
      s = await h.state();
      assertEq('点击右上角关闭按钮关闭 PDF 对话框，未生成任何 PDF 文件', [await dialog().count(), s.exportDialog.open, exportFiles()], [0, false, []]);
      assertEq('空画布导出尝试不改变文档与提示', [s.name, s.nodes.length, s.past, s.toast], ['未命名项目', 0, [], { kind: 'info', message: '已创建新项目' }]);
    });

    await step('最终核对：共归档 12 份导出（6 PNG + 6 PDF），PNG 均为 8 位 RGBA，PDF 页数与纸张规格与预期一致', async () => {
      const saved = readdirSync(env.savedDir).sort();
      assertEq('归档目录中 12 份导出文件', saved, [
        'export-01.png',
        'export-02.png',
        'export-03.png',
        'export-04.png',
        'export-05.png',
        'export-06.png',
        'export-07.pdf',
        'export-08.pdf',
        'export-09.pdf',
        'export-10.pdf',
        'export-11.pdf',
        'export-12.pdf',
      ]);
      assertEq('PNG 与 PDF 数量分别为 6 与 6', [saved.filter((f) => f.endsWith('.png')).length, saved.filter((f) => f.endsWith('.pdf')).length], [6, 6]);
      for (const f of saved) {
        assert(`归档文件 ${f} 非空`, readFileSync(path.join(env.savedDir, f)).length > 0);
      }
      assertEq('PNG 导出序号与文件名一一对应（01→12）', [pngRuns[1].index, pngRuns[2].index, pngRuns[3].index, pngRuns.transparent.index, pngRuns.selection1.index, pngRuns.selection2.index], [1, 2, 3, 4, 5, 6]);
      assertEq('PDF 导出序号与文件名一一对应（07→12）', [pngRuns.pdfDefault.index, pngRuns.pdfA3.index, pngRuns.pdfCustom.index, pngRuns.farTile.index, pngRuns.farSingle.index, pngRuns.farSelection.index], [7, 8, 9, 10, 11, 12]);
      assertEq('1x/2x/3x 归档副本与首次导出字节完全一致', [1, 2, 3].map((k) => readFileSync(pngRuns[k].kept).equals(pngRuns[k].buf)), [true, true, true]);
      assertEq('最终测试目录中无残留导出文件（空画布未生成文件）', exportFiles(), []);
    });

    await step('无页面错误', async () => {
      assertEq('启动窗口未产生页面错误或 console.error', errors, []);
    });
  } finally {
    try {
      await app.close();
    } catch {
      /* already closed */
    }
  }
}
