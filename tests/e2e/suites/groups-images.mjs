// Suite 3: 分组（创建/移动成员/改名配色/解散/删除保留成员）与图片（插入/裁剪填充/旋转/透明度/圆角/宽高比/图层/复制删除撤销/替换/JPG/WebP）。
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import {
  attach,
  assert,
  assertEq,
  assertNear,
  byTitle,
  createEnv,
  fsx,
  launchApp,
  step,
  writeGreenFixture,
  writeImageFixtures,
} from '../lib.mjs';

export const title = 'Suite 3 · 分组与图片';

const DEFAULT_IMAGE_STYLE = {
  borderRadius: 10,
  borderColor: '#E2E8F0',
  borderWidth: 0,
  shadow: true,
  opacity: 1,
  objectFit: 'cover',
  crop: { top: 0, right: 0, bottom: 0, left: 0 },
};

export async function run() {
  const env = createEnv('groups-images');
  const { app, page, errors } = await launchApp(env);
  const h = attach(page);

  const ids = {};
  let groupId = '';
  let img1 = '';
  let img2 = '';
  let groupBox0 = null;

  const groupDom = () =>
    page.evaluate(() => {
      const n = document.querySelector('.react-flow__node-group');
      if (!n) return null;
      const frame = n.querySelector('.group-frame');
      const label = n.querySelector('.group-label');
      const r = n.getBoundingClientRect();
      const cs = getComputedStyle(frame);
      return {
        label: label?.textContent ?? null,
        background: cs.backgroundColor,
        borderColor: cs.borderColor,
        z: n.style.zIndex,
        rect: { x: r.x, y: r.y, w: r.width, h: r.height },
        resizerCount: n.querySelectorAll('.react-flow__resize-control').length,
      };
    });

  const selectedImageDom = () =>
    page.evaluate(() => {
      const n = document.querySelector('.react-flow__node-image.selected');
      if (!n) return null;
      const rot = n.querySelector('.image-rotator');
      const img = n.querySelector('img');
      const surf = n.querySelector('.image-surface');
      const cs = getComputedStyle(surf);
      return {
        rotator: rot?.style.transform ?? '',
        imgW: img?.style.width ?? '',
        imgH: img?.style.height ?? '',
        imgLeft: img?.style.left ?? '',
        imgTop: img?.style.top ?? '',
        objectFit: img?.style.objectFit ?? '',
        opacity: cs.opacity,
        radius: cs.borderTopLeftRadius,
        alt: img?.getAttribute('alt') ?? null,
        src: img?.getAttribute('src') ?? '',
      };
    });

  const images = (s) => s.nodes.filter((n) => n.type === 'image');
  const imagesSorted = (s) => [...images(s)].sort((a, b) => a.z - b.z);
  const zText = (s, id) => s.nodes.find((n) => n.id === id)?.z;

  try {
    /* ============================ 分组 ============================ */

    await step('未选中节点按 G：提示先选择节点，不产生分组', async () => {
      await page.mouse.click(150, 720);
      await h.sleep(200);
      await page.keyboard.press('g');
      await h.sleep(320);
      const s = await h.state();
      assertEq('没有创建任何节点', s.nodes.length, 0);
      assertEq('没有产生历史记录', s.past, []);
      assertEq('提示先选择节点', s.toast, { kind: 'info', message: '请先选择要编组的节点（框选或按住 Ctrl 多选）' });
    });

    await step('准备 3 张卡片 A / B / C', async () => {
      await h.addCard(260, 180, 'A', 'aaa');
      await h.addCard(560, 180, 'B', 'bbb');
      await h.addCard(860, 180, 'C', 'ccc');
      const s = await h.state();
      assertEq('共 3 张卡片', s.nodes.map((n) => n.title), ['A', 'B', 'C']);
      for (const [name, x, y] of [['A', 140, 72], ['B', 440, 72], ['C', 740, 72]]) {
        const n = byTitle(s, name);
        ids[name] = n.id;
        assertEq(`${name} 位置`, [n.x, n.y], [x, y]);
      }
    });

    await step('Ctrl 多选 B + C 后按 G 创建分组', async () => {
      await h.clickNode(ids.B, 0.2, 0.25);
      await page.keyboard.down('Control');
      await page.mouse.click((await h.nodeBox(ids.C)).x + 48, (await h.nodeBox(ids.C)).y + 28);
      await page.keyboard.up('Control');
      await h.sleep(280);
      let s = await h.state();
      assertEq('B 与 C 同时选中', s.nodes.filter((n) => n.sel).map((n) => n.title).sort(), ['B', 'C']);
      assertEq('多选时属性面板显示多选', [await h.inspectorTitle(), await h.inspectorSub()], ['多选', '2 个节点 · 0 条连接线']);

      await page.keyboard.press('g');
      await h.sleep(400);
      s = await h.state();
      assertEq('新增 1 个分组节点', s.nodes.length, 4);
      const group = s.nodes.find((n) => n.type === 'group');
      assert('分组节点存在', Boolean(group));
      groupId = group.id;
      assertEq('分组成员为 B 与 C', [...group.memberIds].sort(), [ids.B, ids.C].sort());
      assertEq('分组默认名称按已有分组数 +1', group.label, '分组 1');
      assertEq('分组默认颜色', group.color, '#6366F1');
      assertEq('分组默认背景', group.background, 'rgba(99, 102, 241, 0.07)');
      // B: x 440..680, C: x 740..980 → bounds x 440 w 540, y 72 h 112；padding 左右 28、上 44、下 28
      assertEq('分组包围盒（含内边距）', [group.x, group.y, group.w, group.h], [412, 28, 596, 184]);
      assertEq('正则节点 z-index 归一且分组位于底层', s.nodes.filter((n) => n.type !== 'group').map((n) => [n.title, n.z]).sort(), [['A', 2], ['B', 3], ['C', 4]]);
      assertEq('分组 z-index 为 1', group.z, 1);
      assertEq('仅分组处于选中态', s.nodes.filter((n) => n.sel).map((n) => n.type), ['group']);
      assertEq('提示创建成功', s.toast, { kind: 'success', message: '已创建分组，拖动分组可整体移动成员' });
      assertEq('历史记录为创建分组', s.past[s.past.length - 1], '创建分组');
      assertEq('属性面板显示分组', [await h.inspectorTitle(), await h.inspectorSub()], ['分组', '分组 1']);
      assertEq('成员 A 未移动', byTitle(s, 'A').x, 140);

      const gd = await groupDom();
      assert('画布渲染分组节点', Boolean(gd));
      assertEq('画布分组标签', gd.label, '分组 1');
      assertEq('分组框背景色', gd.background, 'rgba(99, 102, 241, 0.07)');
      assertEq('分组框边框色（选中 85%）', gd.borderColor, 'rgba(99, 102, 241, 0.85)');
      assertNear('分组 DOM 宽度', gd.rect.w, 596, 0.6);
      assertNear('分组 DOM 高度', gd.rect.h, 184, 0.6);
      assert('选中分组显示缩放手柄', gd.resizerCount > 0);
      assertIncludesHint(await page.locator('.inspector .field-hint').first().innerText(), '分组内有 2 个成员节点');
      groupBox0 = gd.rect;
    });

    await step('拖动分组空白区域：成员与分组一起移动，A 不动；撤销恢复', async () => {
      // 从分组底部内边距（卡片 C 下方、远离画布上边缘以免触发自动平移）开始拖动
      const g0 = await groupDom();
      const sx = g0.rect.x + g0.rect.w - 70;
      const sy = g0.rect.y + g0.rect.h - 14;
      assertEq('拖动起点位于分组框内且不在任何成员卡片上', await page.evaluate(({ x, y }) => {
        const el = document.elementFromPoint(x, y);
        return { inGroup: !!el?.closest('.group-frame'), inCard: !!el?.closest('.ms-card') };
      }, { x: sx, y: sy }), { inGroup: true, inCard: false });
      // 先小幅移动越过拖动阈值（React Flow 以越过阈值的那次指针位置为起点），再移动 (40, 60)
      await page.mouse.move(sx, sy);
      await page.mouse.down();
      await h.sleep(80);
      await page.mouse.move(sx + 2, sy + 2);
      await h.sleep(80);
      for (let i = 1; i <= 10; i++) {
        await page.mouse.move(sx + 2 + i * 4, sy + 2 + i * 6);
        await h.sleep(60);
      }
      await h.sleep(150);
      await page.mouse.up();
      await h.sleep(340);
      let s = await h.state();
      const g = s.nodes.find((n) => n.id === groupId);
      const b = byTitle(s, 'B');
      const c = byTitle(s, 'C');
      const a = byTitle(s, 'A');
      assertNear('分组自身向右移动 40', g.x - 412, 40, 0.75);
      assertNear('分组自身向下移动 60', g.y - 28, 60, 0.75);
      assertNear('成员 B 跟随移动 dx=40', b.x - 440, 40, 0.75);
      assertNear('成员 B 跟随移动 dy=60', b.y - 72, 60, 0.75);
      assertNear('成员 C 跟随移动 dx=40', c.x - 740, 40, 0.75);
      assertNear('成员 C 跟随移动 dy=60', c.y - 72, 60, 0.75);
      assertNear('成员与分组位移一致（dx）', b.x - 440, g.x - 412, 0.01);
      assertNear('成员与分组位移一致（dy）', c.y - 72, g.y - 28, 0.01);
      assertEq('非成员 A 保持不动', [a.x, a.y], [140, 72]);
      assertEq('分组仍包含 B、C 两个成员', [...g.memberIds].sort(), [ids.B, ids.C].sort());
      assertEq('拖动生成历史记录', s.past[s.past.length - 1], '移动节点');

      await page.keyboard.press('Control+z');
      await h.sleep(350);
      s = await h.state();
      assertEq('撤销恢复分组位置', [s.nodes.find((n) => n.id === groupId).x, s.nodes.find((n) => n.id === groupId).y], [412, 28]);
      assertEq('撤销恢复成员位置', [byTitle(s, 'B').x, byTitle(s, 'B').y, byTitle(s, 'C').x, byTitle(s, 'C').y], [440, 72, 740, 72]);
      assertEq('撤销后分组保持选中', s.nodes.filter((n) => n.sel).map((n) => n.id), [groupId]);
    });

    await step('点击分组空白区域选中分组，改名、改色、调整背景浓度与尺寸', async () => {
      const gd0 = await groupDom();
      // 分组右下内边距区域（在卡片 C 下方）
      await page.mouse.click(gd0.rect.x + gd0.rect.w - 40, gd0.rect.y + gd0.rect.h - 16);
      await h.sleep(300);
      let s = await h.state();
      assertEq('点击分组框选中分组', s.nodes.filter((n) => n.sel).map((n) => n.id), [groupId]);
      assertEq('属性面板显示分组', [await h.inspectorTitle(), await h.inspectorSub()], ['分组', '分组 1']);

      const nameInput = page.locator('.inspector .stack-field input[type="text"]').first();
      assertEq('分组名称输入框初值', await nameInput.inputValue(), '分组 1');
      await nameInput.fill('核心分组');
      await h.sleep(280);
      s = await h.state();
      assertEq('分组名称写入', s.nodes.find((n) => n.id === groupId).label, '核心分组');
      assertEq('画布标签实时更新', (await groupDom()).label, '核心分组');

      await h.swatch('分组颜色 #059669');
      s = await h.state();
      let g = s.nodes.find((n) => n.id === groupId);
      assertEq('分组颜色写入', g.color, '#059669');
      assertEq('分组背景随颜色同步（保持原浓度 7%）', g.background, 'rgba(5, 150, 105, 0.07)');
      let gd = await groupDom();
      assertEq('分组框边框即时生效（选中 85% 不透明度）', gd.borderColor, 'rgba(5, 150, 105, 0.85)');
      assertEq('分组框背景即时生效', gd.background, 'rgba(5, 150, 105, 0.07)');

      await h.setRange(page.locator('.inspector input[aria-label="背景浓度"]'), 15);
      s = await h.state();
      g = s.nodes.find((n) => n.id === groupId);
      assertEq('背景浓度 15%', g.background, 'rgba(5, 150, 105, 0.15)');
      assertEq('背景浓度 DOM 生效', (await groupDom()).background, 'rgba(5, 150, 105, 0.15)');

      await h.setNumber(page.locator('.inspector input[aria-label="宽度"]'), 640);
      await h.setNumber(page.locator('.inspector input[aria-label="高度"]'), 240);
      s = await h.state();
      g = s.nodes.find((n) => n.id === groupId);
      assertEq('调整分组尺寸', [g.w, g.h], [640, 240]);
      gd = await groupDom();
      assertNear('分组 DOM 宽 640', gd.rect.w, 640, 0.6);
      assertNear('分组 DOM 高 240', gd.rect.h, 240, 0.6);
      assertIncludesHint(await page.locator('.inspector .field-hint').first().innerText(), '分组内有 2 个成员节点');

      // 输入框失焦后撤销合并后的改名步骤
      await page.locator('.inspector .stack-field input[type="text"]').first().press('Tab');
      await h.sleep(150);
    });

    await step('解散分组（保留成员节点）并可撤销', async () => {
      await page.locator('.inspector button', { hasText: '解散分组（保留成员节点）' }).click();
      await h.sleep(350);
      let s = await h.state();
      assertEq('分组被移除，成员 B、C 保留', s.nodes.filter((n) => n.type !== 'group').map((n) => n.title).sort(), ['A', 'B', 'C']);
      assertEq('不再有分组节点', s.nodes.filter((n) => n.type === 'group').length, 0);
      assertEq('成员位置不受解散影响', [byTitle(s, 'B').x, byTitle(s, 'B').y], [440, 72]);
      assertEq('解散历史记录', s.past[s.past.length - 1], '取消分组');
      assertEq('解散后无选中对象，面板回到画布设置', await h.inspectorTitle(), '画布设置');
      assertEq('画布无分组 DOM', await page.locator('.react-flow__node-group').count(), 0);

      await page.keyboard.press('Control+z');
      await h.sleep(350);
      s = await h.state();
      const g = s.nodes.find((n) => n.type === 'group');
      assert('撤销恢复分组', Boolean(g));
      assertEq('恢复的分组保留改名/配色/尺寸', [g.id, g.label, g.color, g.background, g.w, g.h], [groupId, '核心分组', '#059669', 'rgba(5, 150, 105, 0.15)', 640, 240]);
      assertEq('恢复的分组保留成员', [...g.memberIds].sort(), [ids.B, ids.C].sort());
      assertEq('恢复后的画布分组标签', (await groupDom()).label, '核心分组');
    });

    await step('删除分组仅移除边框、保留成员；删除成员会从分组中剔除，均可撤销', async () => {
      const gd = await groupDom();
      await page.mouse.click(gd.rect.x + gd.rect.w - 40, gd.rect.y + gd.rect.h - 16);
      await h.sleep(280);
      assertEq('选中分组', (await h.state()).nodes.filter((n) => n.sel).map((n) => n.type), ['group']);
      await page.keyboard.press('Delete');
      await h.sleep(350);
      let s = await h.state();
      assertEq('删除分组后仅剩 3 张卡片', s.nodes.map((n) => n.title).sort(), ['A', 'B', 'C']);
      assertEq('删除历史记录', s.past[s.past.length - 1], '删除选中对象');
      await page.keyboard.press('Control+z');
      await h.sleep(350);
      s = await h.state();
      assertEq('撤销恢复分组', s.nodes.filter((n) => n.type === 'group').length, 1);

      // 删除成员 B
      await h.clickNode(ids.B, 0.2, 0.25);
      assertEq('选中 B', (await h.state()).nodes.filter((n) => n.sel).map((n) => n.id), [ids.B]);
      await page.keyboard.press('Delete');
      await h.sleep(350);
      s = await h.state();
      assertEq('B 被删除', s.nodes.some((n) => n.id === ids.B), false);
      let g = s.nodes.find((n) => n.type === 'group');
      assertEq('分组成员列表自动剔除 B，仅剩 C', g.memberIds, [ids.C]);
      assertEq('其余节点保持', s.nodes.filter((n) => n.type !== 'group').map((n) => n.title).sort(), ['A', 'C']);

      await page.keyboard.press('Control+z');
      await h.sleep(350);
      s = await h.state();
      g = s.nodes.find((n) => n.type === 'group');
      assertEq('撤销恢复成员 B', byTitle(s, 'B')?.title, 'B');
      assertEq('撤销恢复分组完整成员', [...g.memberIds].sort(), [ids.B, ids.C].sort());
    });

    /* ============================ 图片插入 ============================ */

    await step('准备 2 张图片素材并按 I 批量插入', async () => {
      writeImageFixtures(env.imagesDir); // 01-red.png 320×200（左红右蓝）、02-green.png 200×200 绿
      writeGreenFixture(env.imagesDir);
      await page.mouse.click(150, 720);
      await h.sleep(220);
      const before = (await h.state()).past.length;
      await page.keyboard.press('i');
      await h.sleep(1400);
      let s = await h.state();
      assertEq('一次插入 2 张图片', images(s).length, 2);
      assertEq('图片插入成功提示', s.toast, { kind: 'success', message: '已插入 2 张图片' });
      assertEq('插入图片生成一条历史记录', s.past[s.past.length - 1], '插入图片');
      assertEq('历史记录只增加一条', s.past.length, before + 1);
      assertEq('属性面板显示多选 2 个节点', [await h.inspectorTitle(), await h.inspectorSub()], ['多选', '2 个节点 · 0 条连接线']);

      const [a, b] = images(s);
      img1 = a.id;
      img2 = b.id;
      assertEq('按文件名排序：第一张 01-red.png', a.name, '01-red.png');
      assertEq('第二张 02-green.png', b.name, '02-green.png');
      assertEq('图片类型为 image', [a.type, b.type], ['image', 'image']);
      assertEq('01-red 写入原始尺寸（320×200 未超过上限不缩放）', [a.w, a.h, a.natW, a.natH], [320, 200, 320, 200]);
      assertEq('02-green 写入原始尺寸', [b.w, b.h, b.natW, b.natH], [200, 200, 200, 200]);
      assertEq('MIME 与内嵌 data URL', [a.mime, a.dataUrlHead, b.mime, b.dataUrlHead], ['image/png', 'data:image/png;base64,iVBORw0K', 'image/png', 'data:image/png;base64,iVBORw0K']);
      assertEq('默认旋转 0、锁定宽高比', [a.rot, b.rot, a.keep, b.keep], [0, 0, true, true]);
      assertEq('默认图片样式', a.style, DEFAULT_IMAGE_STYLE);
      assert('新插入图片处于选中态', a.sel && b.sel);
      assert('第二张层级高于第一张', b.z > a.z);

      // 位置 = 视口中心 − (170, 130)，第二张再偏移 (32, 32)
      const rect = await h.box('.react-flow');
      const base = { x: (rect.w / 2 - s.viewport.x) / s.viewport.zoom, y: (rect.h / 2 - s.viewport.y) / s.viewport.zoom };
      assertEq('第一张位于视口中心（偏移 -170,-130）', [a.x, a.y], [Math.round(base.x - 170), Math.round(base.y - 130)]);
      assertEq('第二张依次偏移 +32,+32', [b.x - a.x, b.y - a.y], [32, 32]);

      assertEq('画布渲染 2 个图片节点', await page.locator('.react-flow__node-image').count(), 2);
      const domImgs = await page.evaluate(() =>
        [...document.querySelectorAll('.react-flow__node-image')].map((n) => ({
          id: n.getAttribute('data-id'),
          alt: n.querySelector('img')?.getAttribute('alt'),
          z: n.style.zIndex,
        })),
      );
      assertEq('DOM 图片与数据对应', domImgs.map((d) => [d.id, d.alt]).sort(), [[img1, '01-red.png'], [img2, '02-green.png']].sort());
      // React Flow 会把选中的节点在 DOM 中抬高 1000 层；两张新图片均处于选中态
      assertEq('DOM z-index 与数据一致（选中节点 +1000）', domImgs.map((d) => [d.id, Number(d.z)]).sort(), [[img1, a.z + 1000], [img2, b.z + 1000]].sort());
    });

    await step('选中单张图片，属性面板显示图片信息与默认样式控件', async () => {
      const b = await h.nodeBox(img1);
      // 第二张图片盖住第一张右侧，点击第一张左侧 15px 处（避开左侧锚点中心）
      await page.mouse.click(b.x + 15, b.cy);
      await h.sleep(350);
      const s = await h.state();
      assertEq('仅选中第一张图片', s.nodes.filter((n) => n.sel).map((n) => n.id), [img1]);
      assertEq('属性面板显示图片与文件名', [await h.inspectorTitle(), await h.inspectorSub()], ['图片', '01-red.png']);
      assertEq('图片信息名称', await page.locator('.inspector .image-info-name').innerText(), '01-red.png');
      assertEq('图片信息原始尺寸', await page.locator('.inspector .image-info-meta').innerText(), '原始尺寸 320 × 200 px');
      assertEq('默认填充方式为填充裁剪', await page.locator('.inspector [role="group"][aria-label="填充方式"] button[aria-pressed="true"]').innerText(), '填充裁剪');
      assertEq('锁定按钮初始标题', await page.locator('.inspector button[title="已锁定宽高比"]').count(), 1);
      const dom = await selectedImageDom();
      assertEq('画布图片初始无旋转', dom.rotator, '');
      assertEq('画布图片初始 opactiy 1、圆角 10px', [dom.opacity, dom.radius], ['1', '10px']);
      assertEq('画布图片初始完整显示（100%）', [dom.imgW, dom.imgH, dom.imgLeft, dom.imgTop, dom.objectFit], ['100%', '100%', '0%', '0%', 'cover']);
    });

    await step('旋转、填充方式、裁剪、不透明度、圆角', async () => {
      await h.setRange(page.locator('.inspector input[aria-label="旋转"]'), 30);
      let s = await h.state();
      let n = s.nodes.find((x) => x.id === img1);
      assertEq('旋转写入 30°', n.rot, 30);
      let dom = await selectedImageDom();
      assertEq('旋转 DOM 生效', dom.rotator, 'rotate(30deg)');

      await page.locator('.inspector [role="group"][aria-label="填充方式"] button', { hasText: '完整显示' }).click();
      await h.sleep(220);
      s = await h.state();
      n = s.nodes.find((x) => x.id === img1);
      assertEq('填充方式切换为完整显示 contain', n.style.objectFit, 'contain');
      assertEq('分段按钮选中态', await page.locator('.inspector [role="group"][aria-label="填充方式"] button[aria-pressed="true"]').innerText(), '完整显示');
      dom = await selectedImageDom();
      assertEq('object-fit 样式生效', dom.objectFit, 'contain');

      await h.setRange(page.locator('.inspector input[aria-label="上"]'), 10);
      s = await h.state();
      n = s.nodes.find((x) => x.id === img1);
      assertEq('裁剪上 10% 写入', n.style.crop, { top: 10, right: 0, bottom: 0, left: 0 });
      dom = await selectedImageDom();
      assertEq('裁剪后图片宽度仍为 100%', parseFloat(dom.imgW), 100);
      assertNear('裁剪后图片高度放大为 100/90 ≈ 111.11%', parseFloat(dom.imgH), 111.1111, 0.01);
      assertNear('裁剪后图片顶部偏移 -10/90 ≈ -11.11%', parseFloat(dom.imgTop), -11.1111, 0.01);
      assertEq('裁剪后图片左侧偏移保持 0%', parseFloat(dom.imgLeft), 0);

      await h.setRange(page.locator('.inspector input[aria-label="不透明度"]'), 0.5);
      s = await h.state();
      n = s.nodes.find((x) => x.id === img1);
      assertEq('不透明度写入 0.5', n.style.opacity, 0.5);
      dom = await selectedImageDom();
      assertEq('不透明度 DOM 生效', dom.opacity, '0.5');

      await h.setRange(page.locator('.inspector input[aria-label="圆角"]'), 16);
      s = await h.state();
      n = s.nodes.find((x) => x.id === img1);
      assertEq('圆角写入 16', n.style.borderRadius, 16);
      dom = await selectedImageDom();
      assertEq('圆角 DOM 生效', dom.radius, '16px');
    });

    await step('宽高比锁定：解锁自由拉伸，锁定后按比例联动', async () => {
      const lockBtn = () => page.locator('.inspector button[title="已锁定宽高比"], .inspector button[title="未锁定宽高比"]').first();
      const widthInput = page.locator('.inspector input[aria-label="宽度"]');
      const heightInput = page.locator('.inspector input[aria-label="高度"]');
      const img = async () => (await h.state()).nodes.find((x) => x.id === img1);

      await lockBtn().click();
      await h.sleep(220);
      let n = await img();
      assertEq('解锁后 keepAspectRatio=false', n.keep, false);
      assertEq('解锁按钮标题变化', await lockBtn().getAttribute('title'), '未锁定宽高比');
      assertIncludesHint(await page.locator('.inspector .field-hint-inline').innerText(), '可自由拉伸变形');

      await h.setNumber(widthInput, 400);
      n = await img();
      assertEq('解锁后改宽为 400，高度不变', [n.w, n.h], [400, 200]);
      await h.setNumber(heightInput, 150);
      n = await img();
      assertEq('解锁后改高为 150，宽度不变', [n.w, n.h], [400, 150]);
      let b = await h.nodeBox(img1);
      assertNear('节点 DOM 宽 400', b.w, 400, 0.6);
      assertNear('节点 DOM 高 150', b.h, 150, 0.6);

      await lockBtn().click();
      await h.sleep(220);
      n = await img();
      assertEq('重新锁定 keepAspectRatio=true', n.keep, true);
      await h.setNumber(widthInput, 200);
      n = await img();
      assertEq('锁定后改宽 200，高度按 150/400 比例变为 75', [n.w, n.h], [200, 75]);
      await h.setNumber(heightInput, 150);
      n = await img();
      assertEq('锁定后改高 150，宽度按比例变为 400', [n.w, n.h], [400, 150]);
      await h.setNumber(widthInput, 200);
      n = await img();
      assertEq('再改宽 200，高度回到 75', [n.w, n.h], [200, 75]);
      b = await h.nodeBox(img1);
      assertNear('节点 DOM 宽 200', b.w, 200, 0.6);
      assertNear('节点 DOM 高 75', b.h, 75, 0.6);
    });

    await step('重置旋转与裁剪、重置裁剪，可撤销', async () => {
      await page.locator('.inspector button', { hasText: '重置旋转与裁剪' }).click();
      await h.sleep(300);
      let s = await h.state();
      let n = s.nodes.find((x) => x.id === img1);
      assertEq('重置旋转为 0', n.rot, 0);
      assertEq('重置全部裁剪为 0', n.style.crop, { top: 0, right: 0, bottom: 0, left: 0 });
      assertEq('重置不影响填充方式/不透明度/圆角', [n.style.objectFit, n.style.opacity, n.style.borderRadius, n.w, n.h], ['contain', 0.5, 16, 200, 75]);
      let dom = await selectedImageDom();
      assertEq('重置后无旋转 transform', dom.rotator, '');
      assertEq('重置后图片恢复 100% 铺满', [parseFloat(dom.imgW), parseFloat(dom.imgH), parseFloat(dom.imgLeft), parseFloat(dom.imgTop)], [100, 100, 0, 0]);
      assertEq('重置图片变换的历史记录（旋转与裁剪）', s.past.slice(-2), ['重置图片变换', '重置裁剪']);
      assertEq('重置后“重置旋转与裁剪”按钮隐藏', await page.locator('.inspector button', { hasText: '重置旋转与裁剪' }).count(), 0);

      await h.setRange(page.locator('.inspector input[aria-label="左"]'), 20);
      s = await h.state();
      n = s.nodes.find((x) => x.id === img1);
      assertEq('仅设置左侧裁剪 20%', n.style.crop, { top: 0, right: 0, bottom: 0, left: 20 });
      dom = await selectedImageDom();
      assertNear('左侧裁剪后图片宽度为 125%', parseFloat(dom.imgW), 125, 0.01);
      assertNear('左侧裁剪后图片左偏移为 -25%', parseFloat(dom.imgLeft), -25, 0.01);

      await page.locator('.inspector button', { hasText: '重置裁剪' }).first().click();
      await h.sleep(280);
      s = await h.state();
      n = s.nodes.find((x) => x.id === img1);
      assertEq('重置裁剪清空四个方向的裁剪', n.style.crop, { top: 0, right: 0, bottom: 0, left: 0 });
      assertEq('重置裁剪历史记录', s.past[s.past.length - 1], '重置裁剪');
      assertEq('重置裁剪后旋转按钮隐藏（无需重置旋转）', await page.locator('.inspector button', { hasText: '重置旋转与裁剪' }).count(), 0);

      await page.keyboard.press('Control+z');
      await h.sleep(300);
      s = await h.state();
      assertEq('撤销重置裁剪恢复左侧 20%', s.nodes.find((x) => x.id === img1).style.crop.left, 20);
      await page.keyboard.press('Control+y');
      await h.sleep(300);
      s = await h.state();
      assertEq('重做恢复无裁剪', s.nodes.find((x) => x.id === img1).style.crop, { top: 0, right: 0, bottom: 0, left: 0 });
    });

    await step('图层顺序：置顶 / 置底 / 上移一层 / 下移一层', async () => {
      let s = await h.state();
      const order0 = imagesSorted(s).map((n) => n.id);
      assertEq('初始两张图片按插入顺序叠放', order0, [img1, img2]);
      assertEq('第一张图片仍为选中态', s.nodes.filter((n) => n.sel).map((n) => n.id), [img1]);

      await page.locator('.inspector button[title="置于顶层"]').click();
      await h.sleep(260);
      s = await h.state();
      const maxZ = Math.max(...s.nodes.map((n) => n.z));
      assertEq('置顶后成为全局最高层', zText(s, img1), maxZ);
      assert('置顶后层级高于第二张图片', zText(s, img1) > zText(s, img2));
      let domZ = await page.evaluate((id) => Number(document.querySelector(`.react-flow__node-image[data-id="${id}"]`).style.zIndex), img1);
      assertEq('置顶 DOM z-index 同步（选中节点 +1000）', domZ, maxZ + 1000);

      await page.locator('.inspector button[title="置于底层"]').click();
      await h.sleep(260);
      s = await h.state();
      const groupCount = s.nodes.filter((n) => n.type === 'group').length;
      assertEq('置底后位于分组之上、其余常规节点之下', zText(s, img1), groupCount + 1);
      assert('置底后层级低于第二张图片', zText(s, img1) < zText(s, img2));
      assertEq('置底后仍为选中态且属性面板不变', await h.inspectorTitle(), '图片');

      await page.locator('.inspector button[title="上移一层"]').click();
      await h.sleep(260);
      s = await h.state();
      assertEq('上移一层后层级 +1', zText(s, img1), groupCount + 2);

      await page.locator('.inspector button[title="下移一层"]').click();
      await h.sleep(260);
      s = await h.state();
      assertEq('下移一层后回到原位', zText(s, img1), groupCount + 1);
      domZ = await page.evaluate((id) => Number(document.querySelector(`.react-flow__node-image[data-id="${id}"]`).style.zIndex), img1);
      assertEq('下移一层 DOM z-index 同步（选中节点 +1000）', domZ, groupCount + 1 + 1000);
      assertEq('图层操作后第一张图片仍选中', s.nodes.filter((n) => n.sel).map((n) => n.id), [img1]);
    });

    await step('复制图片（偏移 +24/+24）、删除副本并逐步撤销', async () => {
      const before = (await h.state()).nodes.find((n) => n.id === img1);
      await page.locator('.inspector button', { hasText: '复制 (Ctrl+D)' }).click();
      await h.sleep(350);
      let s = await h.state();
      assertEq('复制后共 3 张图片', images(s).length, 3);
      const copy = s.nodes.find((n) => n.sel);
      assert('复制后仅副本被选中', copy && copy.type === 'image' && copy.id !== img1 && copy.id !== img2);
      assertEq('副本偏移 +24 / +24', [copy.x - before.x, copy.y - before.y], [24, 24]);
      assertEq('副本保留名称、尺寸、图片数据与样式', [copy.name, copy.w, copy.h, copy.rot, copy.keep, copy.style.objectFit, copy.style.opacity, copy.style.borderRadius, copy.dataUrlLen], [before.name, before.w, before.h, before.rot, before.keep, before.style.objectFit, before.style.opacity, before.style.borderRadius, before.dataUrlLen]);
      assert('副本位于最高层', copy.z === Math.max(...s.nodes.map((n) => n.z)));
      assertEq('复制提示', s.toast, { kind: 'success', message: '已复制 1 个节点' });
      assertEq('复制历史记录', s.past[s.past.length - 1], '复制节点');

      await page.locator('.inspector .btn-row-2 button', { hasText: '删除' }).click();
      await h.sleep(350);
      s = await h.state();
      assertEq('删除副本后剩 2 张图片', images(s).length, 2);
      assert('副本已删除', !s.nodes.some((n) => n.id === copy.id));
      assertEq('删除后回到画布设置', await h.inspectorTitle(), '画布设置');

      await page.keyboard.press('Control+z');
      await h.sleep(350);
      s = await h.state();
      assertEq('撤销删除恢复副本', images(s).length, 3);
      assert('恢复的副本 id 不变', s.nodes.some((n) => n.id === copy.id));
      await page.keyboard.press('Control+z');
      await h.sleep(350);
      s = await h.state();
      assertEq('撤销复制回到 2 张图片', images(s).length, 2);
      assertEq('原有两张图片不变', imagesSorted(s).map((n) => n.name), ['01-red.png', '02-green.png']);
    });

    await step('替换图片：选中剩余素材 02-green.png，保持宽高比重算尺寸', async () => {
      let s = await h.state();
      const before1 = s.nodes.find((n) => n.id === img1);
      const b = await h.nodeBox(img1);
      await page.mouse.click(b.x + 15, b.cy);
      await h.sleep(320);
      s = await h.state();
      assertEq('重新选中第一张图片', s.nodes.filter((n) => n.sel).map((n) => n.id), [img1]);

      // 让测试选择器只返回 02-green.png
      fsx.rmSync(path.join(env.imagesDir, '01-red.png'));
      await page.locator('.inspector .link-btn', { hasText: '替换' }).click();
      await h.sleep(1300);
      s = await h.state();
      const after1 = s.nodes.find((n) => n.id === img1);
      assertEq('替换提示', s.toast, { kind: 'success', message: '图片已替换' });
      assertEq('替换历史记录', s.past[s.past.length - 1], '替换图片');
      assertEq('文件名更新为选中素材', after1.name, '02-green.png');
      assertEq('原始尺寸更新为 200×200', [after1.natW, after1.natH, after1.mime], [200, 200, 'image/png']);
      assert('内嵌图片数据已更换', after1.dataUrlLen !== before1.dataUrlLen || after1.dataUrlHead !== before1.dataUrlHead);
      assertEq('保持宽高比：宽度不变 200，高度按 200/200 重算为 200', [after1.w, after1.h], [200, 200]);
      assertEq('替换不改变旋转/填充/不透明度/圆角', [after1.rot, after1.style.objectFit, after1.style.opacity, after1.style.borderRadius, after1.keep], [0, 'contain', 0.5, 16, true]);
      assertEq('节点 id 与位置不变（原位替换）', [after1.id, after1.x, after1.y], [img1, before1.x, before1.y]);
      assertEq('属性面板副标题更新', await h.inspectorSub(), '02-green.png');
      const dom = await selectedImageDom();
      assertEq('画布图片 alt 与预览数据更新', [dom.alt, dom.src.slice(0, 22)], ['02-green.png', 'data:image/png;base64,']);
      const b2 = await h.nodeBox(img1);
      assertNear('节点 DOM 宽更新为 200', b2.w, 200, 0.6);
      assertNear('节点 DOM 高更新为 200', b2.h, 200, 0.6);
    });

    await step('JPG / WebP 图片与忽略不支持扩展名', async () => {
      const dataUrls = await page.evaluate(() => {
        const mk = (w, h, color, type) => {
          const c = document.createElement('canvas');
          c.width = w;
          c.height = h;
          const g = c.getContext('2d');
          g.fillStyle = color;
          g.fillRect(0, 0, w, h);
          return c.toDataURL(type, 0.9);
        };
        return { jpg: mk(300, 180, '#f97316', 'image/jpeg'), webp: mk(240, 160, '#8b5cf6', 'image/webp') };
      });
      assert('生成 JPEG 数据', dataUrls.jpg.startsWith('data:image/jpeg;base64,'));
      assert('生成 WebP 数据', dataUrls.webp.startsWith('data:image/webp;base64,'));
      // 只保留 03-photo.jpg、04-pic.webp 与一个不支持的 bad.gif
      for (const f of fsx.readdirSync(env.imagesDir)) fsx.rmSync(path.join(env.imagesDir, f));
      writeFileSync(path.join(env.imagesDir, '03-photo.jpg'), Buffer.from(dataUrls.jpg.split(',')[1], 'base64'));
      writeFileSync(path.join(env.imagesDir, '04-pic.webp'), Buffer.from(dataUrls.webp.split(',')[1], 'base64'));
      writeFileSync(path.join(env.imagesDir, 'bad.gif'), Buffer.from('GIF89a-not-supported'));

      await page.mouse.click(150, 720);
      await h.sleep(220);
      await page.keyboard.press('i');
      await h.sleep(1400);
      const s = await h.state();
      const all = images(s);
      assertEq('新增 2 张图片（忽略不支持的扩展名）', all.length, 4);
      assertEq('提示插入 2 张图片', s.toast, { kind: 'success', message: '已插入 2 张图片' });
      const jpg = all.find((n) => n.name === '03-photo.jpg');
      const webp = all.find((n) => n.name === '04-pic.webp');
      assert('JPEG 图片节点存在', Boolean(jpg));
      assert('WebP 图片节点存在', Boolean(webp));
      assertEq('JPEG MIME 与 data URL', [jpg.mime, jpg.dataUrlHead.startsWith('data:image/jpeg;base64,/9j/')], ['image/jpeg', true]);
      assertEq('JPEG 原始尺寸 300×180', [jpg.natW, jpg.natH, jpg.w, jpg.h], [300, 180, 300, 180]);
      assertEq('WebP MIME 与 data URL', [webp.mime, webp.dataUrlHead.startsWith('data:image/webp;base64,UklGR')], ['image/webp', true]);
      assertEq('WebP 原始尺寸 240×160', [webp.natW, webp.natH, webp.w, webp.h], [240, 160, 240, 160]);
      assert('新插入的两张图片选中，旧图片取消选中', jpg.sel && webp.sel && !all.find((n) => n.id === img1).sel);
      assertEq('画布渲染 4 个图片节点，DOM 预览与 MIME 对应', await page.evaluate(() => [...document.querySelectorAll('.react-flow__node-image img')].map((i) => ({ alt: i.getAttribute('alt'), src: i.getAttribute('src')?.slice(0, 16) }))), [
        { alt: '02-green.png', src: 'data:image/png;b' },
        { alt: '02-green.png', src: 'data:image/png;b' },
        { alt: '03-photo.jpg', src: 'data:image/jpeg;b' },
        { alt: '04-pic.webp', src: 'data:image/webp;b' },
      ].map((x) => ({ alt: x.alt, src: x.src.slice(0, 16) })));
    });

    await step('无页面错误', async () => {
      assertEq('渲染进程未产生错误', errors, []);
    });
  } finally {
    await app.close();
  }
}

function assertIncludesHint(actual, needle) {
  assert(`提示文字包含「${needle}」`, typeof actual === 'string' && actual.includes(needle), `got ${JSON.stringify(actual)}`);
}
