// Suite 4: 画布工具与交互
// 多选对齐/等距分布/批量外观/多选图层/图层面板/画布设置（背景、颜色、网格、吸附开关）与撤销/
// 工具快捷键与左侧工具栏/文本工具创建/Delete 与 Backspace/框选/Ctrl+C 与 Ctrl+V/
// 对齐辅助线与节点吸附、网格吸附/平移工具/空格拖动平移/缩放（Ctrl+滚轮、按钮、适应全部与选中）。
import {
  attach,
  assert,
  assertEq,
  assertNear,
  assertIncludes,
  byTitle,
  createEnv,
  launchApp,
  step,
} from '../lib.mjs';

export const title = 'Suite 4 · 画布工具与交互';

const DEFAULT_CANVAS = {
  background: 'dots',
  backgroundColor: '#F5F6FA',
  gridSize: 20,
  snapToGrid: false,
  showGuides: true,
  snapToNodes: true,
};

// 初始 3 张卡片（A 与 B 默认 240×112，C 宽度调整为 320）
const INITIAL = {
  A: [140, 72, 240, 112],
  B: [500, 152, 240, 112],
  C: [780, 372, 320, 112],
};

const TOOL_HINTS = {
  select: '拖动节点移动 · 拖动锚点连线 · 空白处拖动框选 · 空格 + 拖动平移 · 双击空白新建卡片',
  pan: '按住左键拖动平移画布 · 滚轮缩放',
  text: '单击空白处创建文本卡片',
  connect: '从任意节点的锚点拖到另一个节点建立关系',
};

export async function run() {
  const env = createEnv('canvas-tools');
  const { app, page, errors } = await launchApp(env);
  const h = attach(page);

  const ids = {};
  let t1Id = '';

  const layout = (s) =>
    Object.fromEntries(s.nodes.map((n) => [n.title ?? n.label, [Math.round(n.x), Math.round(n.y), Math.round(n.w), Math.round(n.h)]]));
  const xy = (s) => Object.fromEntries(s.nodes.map((n) => [n.title ?? n.label, [Math.round(n.x), Math.round(n.y)]]));
  const selTitles = (s) => s.nodes.filter((n) => n.sel).map((n) => n.title ?? n.label).sort();
  const zMap = (s) => Object.fromEntries(s.nodes.map((n) => [n.title ?? n.label, n.z]));

  const toolDom = () =>
    page.evaluate(() => ({
      wrap: document.querySelector('.canvas-wrap')?.className ?? '',
      pressed: [...document.querySelectorAll('.left-tool-btn[aria-pressed="true"]')].map((b) => b.getAttribute('data-tool')),
      hint: document.querySelector('.canvas-hint')?.innerText ?? '',
    }));

  const bgInfo = () =>
    page.evaluate(() => {
      const b = document.querySelector('.react-flow__background');
      if (!b) return null;
      const cs = getComputedStyle(b);
      const pat = b.querySelector('pattern');
      return {
        bgColor: cs.backgroundColor,
        propBg: cs.getPropertyValue('--xy-background-color-props'),
        propColor: cs.getPropertyValue('--xy-background-pattern-color-props'),
        patW: pat?.getAttribute('width') ?? null,
        patH: pat?.getAttribute('height') ?? null,
        circles: b.querySelectorAll('pattern circle').length,
        paths: b.querySelectorAll('pattern path').length,
      };
    });

  const DOM_Z = (id) =>
    page.evaluate((id) => {
      const el = document.querySelector(`.react-flow__node[data-id="${CSS.escape(id)}"]`);
      return el ? Number(el.style.zIndex) : null;
    }, id);

  const clickBg = async (label) => {
    await page.locator('.inspector [role="group"][aria-label="背景样式"] button', { hasText: label }).click();
    await h.sleep(280);
  };
  const switchBtn = (label) => page.locator('.inspector label.toggle-field', { hasText: label }).locator('button[role="switch"]');
  const clickSwitch = async (label) => {
    await switchBtn(label).click();
    await h.sleep(240);
  };
  const undo = async (times = 1, ms = 320) => {
    for (let i = 0; i < times; i++) {
      await page.keyboard.press('Control+z');
      await h.sleep(ms);
    }
  };
  const blurActive = async () => {
    await page.evaluate(() => document.activeElement instanceof HTMLElement && document.activeElement.blur());
    await h.sleep(80);
  };

  try {
    /* ================================================================ */
    /* 准备：3 张卡片并调整 C 宽度                                          */
    /* ================================================================ */

    await step('准备 3 张卡片 A / B / C，选中 C 并把宽度调整为 320', async () => {
      await h.addCard(260, 180, 'A', '');
      await h.addCard(620, 260, 'B', '');
      await h.addCard(900, 480, 'C', '');
      let s = await h.state();
      for (const name of ['A', 'B', 'C']) ids[name] = byTitle(s, name).id;
      assertEq('初始 3 张卡片位置与尺寸（默认 240×112）', layout(s), { ...INITIAL, C: [780, 372, 240, 112] });
      assertEq('初始历史：3 次新建 + 3 次编辑', s.past, ['新建节点', '编辑文字', '新建节点', '编辑文字', '新建节点', '编辑文字']);
      assertEq('新建卡片后为全选之外的选中态（最后一次为 C）', selTitles(s), ['C']);

      // 点击 C 的空白区域（卡片 y 424..536），属性面板显示文本卡片
      await page.mouse.click(870, 520);
      await h.sleep(300);
      s = await h.state();
      assertEq('点击选中 C', selTitles(s), ['C']);
      assertEq('属性面板显示文本卡片与标题', [await h.inspectorTitle(), await h.inspectorSub()], ['文本卡片', 'C']);

      await h.setNumber(page.locator('.inspector input[aria-label="宽度"]'), 320);
      s = await h.state();
      assertEq('C 宽度改为 320 且其余卡片不受影响', layout(s), INITIAL);
      assertEq('调整尺寸写入历史', s.past[s.past.length - 1], '调整卡片大小');
      assertEq('调整尺寸后共 7 条历史', s.past.length, 7);
      const cb = await h.nodeBox(ids.C);
      assertNear('C 的 DOM 宽度为 320', cb.w, 320, 0.6);
      assertNear('C 的 DOM 高度为 112', cb.h, 112, 0.6);

      // 取消选中：点击空白处
      await page.mouse.click(600, 760);
      await h.sleep(260);
      s = await h.state();
      assertEq('点击空白处取消选中', selTitles(s), []);
      assertEq('未选中时属性面板显示画布设置', [await h.inspectorTitle(), await h.inspectorSub()], ['画布设置', '未选中对象']);
    });

    /* ================================================================ */
    /* Ctrl+A 全选 + 6 种对齐                                              */
    /* ================================================================ */

    await step('Ctrl+A 全选，依次验证 6 种对齐（左/右/水平居中/顶/垂直居中/底），每次撤销恢复', async () => {
      await page.keyboard.press('Control+a');
      await h.sleep(320);
      let s = await h.state();
      assertEq('Ctrl+A 全选 3 个节点', selTitles(s), ['A', 'B', 'C']);
      assertEq('多选属性面板', [await h.inspectorTitle(), await h.inspectorSub()], ['多选', '3 个节点 · 0 条连接线']);
      assertEq('对齐前历史仍为 7 条', s.past.length, 7);

      // 选中范围：x 140..1100（宽 960，中心 620），y 72..484（高 412，中心 278）
      const cases = [
        { title: '左对齐', desc: '左对齐：全部 x=140', exp: { A: [140, 72], B: [140, 152], C: [140, 372] } },
        { title: '右对齐', desc: '右对齐：右边缘都到 1100（A/B 860，C 780）', exp: { A: [860, 72], B: [860, 152], C: [780, 372] } },
        { title: '水平居中', desc: '水平居中：中心 x=620（A/B 500，C 460）', exp: { A: [500, 72], B: [500, 152], C: [460, 372] } },
        { title: '顶对齐', desc: '顶对齐：全部 y=72', exp: { A: [140, 72], B: [500, 72], C: [780, 72] } },
        { title: '垂直居中', desc: '垂直居中：中心 y=278（全部 y=222）', exp: { A: [140, 222], B: [500, 222], C: [780, 222] } },
        { title: '底对齐', desc: '底对齐：下边缘都到 484（全部 y=372）', exp: { A: [140, 372], B: [500, 372], C: [780, 372] } },
      ];
      for (const c of cases) {
        await page.locator(`.inspector button[title="${c.title}"]`).click();
        await h.sleep(320);
        s = await h.state();
        assertEq(c.desc, xy(s), c.exp);
        assertEq(`${c.title} 后历史记录为对齐节点`, s.past[s.past.length - 1], '对齐节点');
        assertEq(`${c.title} 后历史为 8 条`, s.past.length, 8);
        assertEq(`${c.title} 后仍保持多选`, selTitles(s), ['A', 'B', 'C']);

        await undo();
        s = await h.state();
        assertEq(`${c.title} 撤销后恢复初始布局`, layout(s), INITIAL);
        assertEq(`${c.title} 撤销后历史回到 7 条`, s.past.length, 7);
        assertEq(`${c.title} 撤销后重做栈存在`, s.future, ['对齐节点']);
        assertEq(`${c.title} 撤销后多选保留`, selTitles(s), ['A', 'B', 'C']);
      }
    });

    await step('水平等距 / 垂直等距分布，可撤销', async () => {
      await page.locator('.inspector button', { hasText: '水平等距' }).click();
      await h.sleep(320);
      let s = await h.state();
      // 中心 x：A=260，C=940 → 间距 340 → B 中心 600 → B.x = 480
      assertEq('水平等距：B 移动到 x=480', layout(s), {
        A: [140, 72, 240, 112],
        B: [480, 152, 240, 112],
        C: [780, 372, 320, 112],
      });
      assertEq('水平等距历史记录', s.past[s.past.length - 1], '等距分布节点');
      assertEq('水平等距后历史 8 条', s.past.length, 8);
      await undo();
      s = await h.state();
      assertEq('撤销水平等距恢复初始布局', layout(s), INITIAL);

      await page.locator('.inspector button', { hasText: '垂直等距' }).click();
      await h.sleep(320);
      s = await h.state();
      // 中心 y：A=128，C=428 → 间距 150 → B 中心 278 → B.y = 222
      assertEq('垂直等距：B 移动到 y=222', layout(s), {
        A: [140, 72, 240, 112],
        B: [500, 222, 240, 112],
        C: [780, 372, 320, 112],
      });
      assertEq('垂直等距历史记录', s.past[s.past.length - 1], '等距分布节点');
      await undo();
      s = await h.state();
      assertEq('撤销垂直等距恢复初始布局', layout(s), INITIAL);
      assertEq('两次分布撤销后历史回到 7 条', s.past.length, 7);
    });

    /* ================================================================ */
    /* 批量外观                                                          */
    /* ================================================================ */

    await step('多选批量修改背景色（一次撤销整体恢复）', async () => {
      let s = await h.state();
      assertEq('批量修改前 3 张卡片均为默认白色背景', s.nodes.map((n) => n.style.background), ['#FFFFFF', '#FFFFFF', '#FFFFFF']);
      const sw = page.locator('.inspector .swatch[aria-label*="#FEF3C7"]');
      assertEq('批量外观色块归属于统一背景颜色（3 张卡片）', await sw.getAttribute('aria-label'), '统一背景颜色（3 张卡片） #FEF3C7');
      await sw.click();
      await h.sleep(320);
      s = await h.state();
      assertEq('3 张卡片背景统一为 #FEF3C7', s.nodes.map((n) => n.style.background), ['#FEF3C7', '#FEF3C7', '#FEF3C7']);
      assertEq('批量修改背景色历史记录', s.past[s.past.length - 1], '批量修改背景色');
      assertEq('批量修改只产生一条历史（共 8 条）', s.past.length, 8);
      const domBg = await page.evaluate((id) => {
        const el = document.querySelector(`.react-flow__node[data-id="${CSS.escape(id)}"] .card-surface`);
        return el ? getComputedStyle(el).backgroundColor : null;
      }, ids.A);
      assertEq('卡片 A 的画布背景即时更新为 rgb(254, 243, 199)', domBg, 'rgb(254, 243, 199)');

      await undo();
      s = await h.state();
      assertEq('一次撤销全部恢复白色背景', s.nodes.map((n) => n.style.background), ['#FFFFFF', '#FFFFFF', '#FFFFFF']);
      assertEq('撤销后历史回到 7 条', s.past.length, 7);
      assertEq('撤销后仍保持 3 个节点多选', selTitles(s), ['A', 'B', 'C']);
    });

    /* ================================================================ */
    /* 多选图层顺序                                                      */
    /* ================================================================ */

    await step('多选 A+B（不含 C）后置于顶层 / 置于底层，并与撤销、重做配合', async () => {
      // 点击空白清空选择，再点 A，按住 Ctrl 加选 B
      await page.mouse.click(600, 760);
      await h.sleep(240);
      await page.mouse.click(200, 170);
      await h.sleep(240);
      await page.keyboard.down('Control');
      await page.mouse.click(580, 240);
      await page.keyboard.up('Control');
      await h.sleep(300);
      let s = await h.state();
      assertEq('Ctrl 加选得到 A、B 两个节点', selTitles(s), ['A', 'B']);
      assertEq('多选两个节点时属性面板副标题', await h.inspectorSub(), '2 个节点 · 0 条连接线');
      assertEq('初始层级 A1 B2 C3', zMap(s), { A: 1, B: 2, C: 3 });

      await page.locator('.inspector button[title="置于顶层"]').click();
      await h.sleep(320);
      s = await h.state();
      assertEq('置顶后层级：C 降到最底，A、B 在上且相对顺序不变', zMap(s), { A: 2, B: 3, C: 1 });
      assertEq('图层操作历史记录', s.past[s.past.length - 1], '调整图层顺序');
      assertEq('置顶后历史 8 条', s.past.length, 8);
      assertEq('置顶后仍选中 A、B', selTitles(s), ['A', 'B']);
      // React Flow 在 DOM 中把选中节点抬高 1000 层
      assertEq('DOM z-index：选中节点 +1000，未选中的 C 保持 1', [await DOM_Z(ids.A), await DOM_Z(ids.B), await DOM_Z(ids.C)], [1002, 1003, 1]);

      await undo();
      s = await h.state();
      assertEq('撤销置顶恢复 A1 B2 C3', zMap(s), { A: 1, B: 2, C: 3 });
      assertEq('撤销后历史回到 7 条', s.past.length, 7);
      assertEq('撤销后选中 A、B 保留', selTitles(s), ['A', 'B']);

      await page.keyboard.press('Control+y');
      await h.sleep(320);
      s = await h.state();
      assertEq('重做恢复置顶层级 A2 B3 C1', zMap(s), { A: 2, B: 3, C: 1 });
      assertEq('重做后历史 8 条且无待重做', [s.past.length, s.future.length], [8, 0]);

      await page.locator('.inspector button[title="置于底层"]').click();
      await h.sleep(320);
      s = await h.state();
      assertEq('置底后 A、B 回到 C 下方：A1 B2 C3', zMap(s), { A: 1, B: 2, C: 3 });
      assertEq('置底历史记录', s.past[s.past.length - 1], '调整图层顺序');
      assertEq('置底后历史 9 条', s.past.length, 9);

      await undo();
      s = await h.state();
      assertEq('撤销置底回到 A2 B3 C1', zMap(s), { A: 2, B: 3, C: 1 });
      await undo();
      s = await h.state();
      assertEq('再撤销回到初始 A1 B2 C3', zMap(s), { A: 1, B: 2, C: 3 });
      assertEq('全部撤销后历史 7 条', s.past.length, 7);
      assertEq('全部撤销后仍选中 A、B', selTitles(s), ['A', 'B']);
    });

    /* ================================================================ */
    /* 图层面板                                                          */
    /* ================================================================ */

    await step('图层面板按 z 从高到低列出，点击图层项可快速选中节点', async () => {
      await page.mouse.click(600, 760);
      await h.sleep(280);
      let s = await h.state();
      assertEq('空白处点击后无选中', selTitles(s), []);
      assertEq('属性面板回到画布设置', [await h.inspectorTitle(), await h.inspectorSub()], ['画布设置', '未选中对象']);

      const layers = await page.locator('.layer-item').allInnerTexts();
      assertEq('图层列表从高到低：C(z3) → B(z2) → A(z1)', layers, ['C\nz3', 'B\nz2', 'A\nz1']);
      assertEq('图层顺序标题显示数量', await page.locator('.insp-section-head h3', { hasText: '图层顺序' }).innerText(), '图层顺序（3）');
      assertEq('图层项 title 提示', await page.locator('.layer-item').nth(1).getAttribute('title'), '选择：B');
      assertEq('无选中时图层项均未高亮', await page.locator('.layer-item.is-selected').count(), 0);

      await page.locator('.layer-item', { hasText: 'B' }).click();
      await h.sleep(300);
      s = await h.state();
      assertEq('点击图层 B 只选中 B', selTitles(s), ['B']);
      assertEq('属性面板切换为文本卡片', [await h.inspectorTitle(), await h.inspectorSub()], ['文本卡片', 'B']);
      assertEq('画布中 B 节点处于选中态', await page.locator(`.react-flow__node.selected[data-id="${ids.B}"]`).count(), 1);
      // 选中节点后属性面板切换为节点检查器，画布设置与图层列表随之隐藏
      assertEq('选中节点后图层列表隐藏', await page.locator('.layer-item').count(), 0);

      await page.keyboard.press('Escape');
      await h.sleep(280);
      s = await h.state();
      assertEq('按 Esc 清除选中', selTitles(s), []);
      assertEq('Esc 后回到画布设置', [await h.inspectorTitle(), await h.inspectorSub()], ['画布设置', '未选中对象']);
      assertEq('图层列表重新出现且 3 项均未高亮', [await page.locator('.layer-item').count(), await page.locator('.layer-item.is-selected').count()], [3, 0]);
    });

    /* ================================================================ */
    /* 画布设置                                                          */
    /* ================================================================ */

    await step('画布设置：背景样式（点阵/网格/纯色）、画布颜色、网格间距、三个吸附开关，全部可撤销', async () => {
      let s = await h.state();
      assertEq('初始画布设置', s.canvas, DEFAULT_CANVAS);
      assertEq('初始背景 DOM（点阵 20px，深色点）', await bgInfo(), {
        bgColor: 'rgb(245, 246, 250)',
        propBg: '#F5F6FA',
        propColor: 'rgba(15, 23, 42, 0.2)',
        patW: '20',
        patH: '20',
        circles: 1,
        paths: 0,
      });
      assertEq('背景样式分段按钮初始选中点阵', await page.locator('.inspector [role="group"][aria-label="背景样式"] button[aria-pressed="true"]').innerText(), '点阵');
      assertEq('三个吸附开关初始状态', [
        await switchBtn('对齐辅助线').getAttribute('aria-checked'),
        await switchBtn('节点吸附').getAttribute('aria-checked'),
        await switchBtn('网格吸附').getAttribute('aria-checked'),
      ], ['true', 'true', 'false']);

      // 1) 网格
      await clickBg('网格');
      s = await h.state();
      assertEq('切换为网格背景', s.canvas.background, 'grid');
      assertEq('网格背景历史记录', s.past[s.past.length - 1], '修改画布背景');
      assertEq('网格背景后历史 8 条', s.past.length, 8);
      assertEq('网格 DOM：线型图案（0 圆 / 1 路径），点颜色 6% 不透明度', await bgInfo(), {
        bgColor: 'rgb(245, 246, 250)',
        propBg: '#F5F6FA',
        propColor: 'rgba(15, 23, 42, 0.06)',
        patW: '20',
        patH: '20',
        circles: 0,
        paths: 1,
      });

      // 2) 纯色
      await clickBg('纯色');
      s = await h.state();
      assertEq('切换为纯色背景', s.canvas.background, 'solid');
      assertEq('纯色背景历史记录', s.past[s.past.length - 1], '修改画布背景');
      const solidDom = await bgInfo();
      assertEq('纯色 DOM：图案颜色透明', [solidDom.propColor, solidDom.patW, solidDom.patH], ['transparent', '1000', '1000']);

      // 3) 画布颜色
      await h.swatch('画布颜色 #EEF2FF');
      s = await h.state();
      assertEq('画布颜色改为 #EEF2FF', s.canvas.backgroundColor, '#EEF2FF');
      assertEq('画布颜色历史记录', s.past[s.past.length - 1], '修改画布颜色');
      assertEq('画布颜色后历史 10 条', s.past.length, 10);
      const colorDom = await bgInfo();
      assertEq('画布颜色 DOM 生效（浅靛蓝）', [colorDom.bgColor, colorDom.propBg], ['rgb(238, 242, 255)', '#EEF2FF']);

      // 4) 网格间距
      await h.setRange(page.locator('.inspector input[aria-label="网格间距"]'), 32);
      s = await h.state();
      assertEq('网格间距改为 32', s.canvas.gridSize, 32);
      assertEq('网格间距历史记录', s.past[s.past.length - 1], '修改网格间距');
      assertEq('网格间距后历史 11 条', s.past.length, 11);
      assertEq('滑块右侧显示 32 px', await page.locator('.inspector .slider-field', { hasText: '网格间距' }).locator('.slider-value').innerText(), '32 px');

      // 5) 点阵（验证 32px 间距写入图案，颜色为深色 20% 不透明度）
      await clickBg('点阵');
      s = await h.state();
      assertEq('切回点阵背景', s.canvas.background, 'dots');
      assertEq('点阵背景历史记录', s.past[s.past.length - 1], '修改画布背景');
      assertEq('点阵历史 12 条', s.past.length, 12);
      assertEq('点阵 DOM：圆点图案，间距 32，点颜色 20%', await bgInfo(), {
        bgColor: 'rgb(238, 242, 255)',
        propBg: '#EEF2FF',
        propColor: 'rgba(15, 23, 42, 0.2)',
        patW: '32',
        patH: '32',
        circles: 1,
        paths: 0,
      });

      // 6) 辅助与吸附开关
      await clickSwitch('对齐辅助线');
      s = await h.state();
      assertEq('关闭对齐辅助线', s.canvas.showGuides, false);
      assertEq('切换对齐辅助线历史记录', s.past[s.past.length - 1], '切换对齐辅助线');
      assertEq('历史 13 条', s.past.length, 13);
      await clickSwitch('节点吸附');
      s = await h.state();
      assertEq('关闭节点吸附', s.canvas.snapToNodes, false);
      assertEq('切换节点吸附历史记录', s.past[s.past.length - 1], '切换节点吸附');
      assertEq('历史 14 条', s.past.length, 14);
      await clickSwitch('网格吸附');
      s = await h.state();
      assertEq('开启网格吸附', s.canvas.snapToGrid, true);
      assertEq('切换网格吸附历史记录', s.past[s.past.length - 1], '切换网格吸附');
      assertEq('历史 15 条', s.past.length, 15);
      assertEq('三个开关切换后的状态', [
        await switchBtn('对齐辅助线').getAttribute('aria-checked'),
        await switchBtn('节点吸附').getAttribute('aria-checked'),
        await switchBtn('网格吸附').getAttribute('aria-checked'),
      ], ['false', 'false', 'true']);
      assertEq('全部修改后的画布设置', s.canvas, {
        background: 'dots',
        backgroundColor: '#EEF2FF',
        gridSize: 32,
        snapToGrid: true,
        showGuides: false,
        snapToNodes: false,
      });

      // 连续撤销 8 次，逐条回退
      await undo(8, 150);
      s = await h.state();
      assertEq('撤销 8 次后画布设置恢复默认', s.canvas, DEFAULT_CANVAS);
      assertEq('撤销 8 次后历史回到 7 条', s.past.length, 7);
      assertEq('撤销后画布背景 DOM 恢复初始点阵', await bgInfo(), {
        bgColor: 'rgb(245, 246, 250)',
        propBg: '#F5F6FA',
        propColor: 'rgba(15, 23, 42, 0.2)',
        patW: '20',
        patH: '20',
        circles: 1,
        paths: 0,
      });
      assertEq('撤销后开关 DOM 恢复默认', [
        await switchBtn('对齐辅助线').getAttribute('aria-checked'),
        await switchBtn('节点吸附').getAttribute('aria-checked'),
        await switchBtn('网格吸附').getAttribute('aria-checked'),
      ], ['true', 'true', 'false']);
      assertEq('撤销画布设置不影响卡片', layout(s), INITIAL);
      assertEq('重做栈保留 8 条画布操作', s.future.length, 8);
    });

    /* ================================================================ */
    /* 对齐辅助线与吸附                                                  */
    /* ================================================================ */

    // 缓慢分步拖动 C：先轻微越过拖动阈值（该段位移被 React Flow 阈值吞掉），再精确移动 (dx, dy)
    const slowDragC = async ({ dx, dy, nudgeX = -2, nudgeY = 0, steps = 6, inspect }) => {
      const cb = await h.nodeBox(ids.C);
      const sx = cb.x + 60;
      const sy = cb.y + 86;
      await page.mouse.move(sx, sy);
      await page.mouse.down();
      await h.sleep(80);
      await page.mouse.move(sx + nudgeX, sy + nudgeY);
      await h.sleep(80);
      for (let i = 1; i <= steps; i++) {
        await page.mouse.move(sx + nudgeX + (dx * i) / steps, sy + nudgeY + (dy * i) / steps);
        await h.sleep(55);
      }
      await h.sleep(160);
      if (inspect) await inspect();
      await page.mouse.up();
      await h.sleep(340);
    };

    await step('对齐辅助线与节点吸附：C 拖到 B 右边缘附近自动吸附并显示垂直参考线；关闭节点吸附后仅提示不吸附', async () => {
      await page.mouse.click(600, 760);
      await h.sleep(220);
      // 选中并拖动 C：向左 36px → 期望 x=744，与 B 右边缘 740 相差 4px（阈值 7px）→ 吸附到 740
      await h.clickNode(ids.C, 0.3, 0.8);
      assertEq('拖动前选中 C', selTitles(await h.state()), ['C']);
      await slowDragC({
        dx: -36,
        dy: 0,
        inspect: async () => {
          const during = await h.state();
          const c = byTitle(during, 'C');
          assertEq('拖动中 C 吸附对齐到 x=740（B 的右边缘），y 不变', [Math.round(c.x * 100) / 100, Math.round(c.y * 100) / 100], [740, 372]);
          assertEq('拖动中显示 1 条垂直对齐辅助线（位置 740）', during.guides.map((g) => [g.orientation, g.position]), [['vertical', 740]]);
          assertEq('拖动事务进行中', during.tx, true);
          const guideDom = await page.evaluate(() =>
            [...document.querySelectorAll('.ms-guide')].map((el) => ({
              cls: el.className,
              left: el.style.left,
              top: el.style.top,
              height: el.style.height,
            })),
          );
          assertEq('画布渲染 1 条辅助线 DOM', guideDom.length, 1);
          assertEq('辅助线 DOM 为垂直参考线，位于 x=740 并连接两节点范围', [guideDom[0].cls.includes('ms-guide-v'), guideDom[0].left, guideDom[0].top, guideDom[0].height], [true, '740px', '134px', '368px']);
        },
      });
      let s = await h.state();
      assertEq('松开后 C 停留在吸附位置 (740, 372)', [byTitle(s, 'C').x, byTitle(s, 'C').y], [740, 372]);
      assertEq('松开后辅助线清空', s.guides, []);
      assertEq('松开后辅助线 DOM 移除', await page.locator('.ms-guide').count(), 0);
      assertEq('辅助线不写入文档；拖动生成一条移动历史', [s.past[s.past.length - 1], s.past.length], ['移动节点', 8]);
      assertEq('拖动后 C 仍为选中态', selTitles(s), ['C']);

      await undo();
      s = await h.state();
      assertEq('撤销拖动恢复 C 到 (780, 372)', [byTitle(s, 'C').x, byTitle(s, 'C').y], [780, 372]);

      // 关闭“节点吸附”：仍显示参考线，但不吸附
      await page.mouse.click(600, 760);
      await h.sleep(240);
      assertEq('清空选择后回到画布设置', await h.inspectorTitle(), '画布设置');
      await clickSwitch('节点吸附');
      s = await h.state();
      assertEq('关闭节点吸附（历史记录）', [s.canvas.snapToNodes, s.past[s.past.length - 1], s.past.length], [false, '切换节点吸附', 8]);

      await h.clickNode(ids.C, 0.3, 0.8);
      await slowDragC({
        dx: -36,
        dy: 0,
        inspect: async () => {
          const during = await h.state();
          const c = byTitle(during, 'C');
          assertNear('关闭吸附后拖动中 C 不吸附加固，x≈744', c.x, 744, 0.75);
          assertEq('关闭吸附后仍显示垂直参考线（740）', during.guides.map((g) => [g.orientation, g.position]), [['vertical', 740]]);
          assertEq('参考线 DOM 仍渲染 1 条', await page.locator('.ms-guide-v').count(), 1);
        },
      });
      s = await h.state();
      assertNear('关闭吸附后松开鼠标 C 保持在 x≈744（未吸附到 740）', byTitle(s, 'C').x, 744, 0.75);
      assertEq('松开后 C 的 y 不变', byTitle(s, 'C').y, 372);
      assertEq('松开后参考线消失', [s.guides, s.past[s.past.length - 1]], [[], '移动节点']);

      await undo();
      s = await h.state();
      assertEq('撤销不吸附拖动恢复 x=780', byTitle(s, 'C').x, 780);
      await undo();
      s = await h.state();
      assertEq('再撤销恢复节点吸附开启', [s.canvas.snapToNodes, s.past.length], [true, 7]);
      assertEq('撤销后 C 位置不变', [byTitle(s, 'C').x, byTitle(s, 'C').y], [780, 372]);
    });

    await step('网格吸附：开启后拖动 C，位置对齐到 20px 网格', async () => {
      await page.keyboard.press('Escape');
      await h.sleep(220);
      assertEq('Esc 清空选择后回到画布设置', await h.inspectorTitle(), '画布设置');
      await clickSwitch('网格吸附');
      let s = await h.state();
      assertEq('开启网格吸附（历史记录）', [s.canvas.snapToGrid, s.past[s.past.length - 1]], [true, '切换网格吸附']);

      await h.clickNode(ids.C, 0.3, 0.8);
      await slowDragC({
        dx: -36,
        dy: 13,
        nudgeX: 0,
        nudgeY: 2,
        steps: 7,
        inspect: async () => {
          const during = await h.state();
          const c = byTitle(during, 'C');
          // 未吸附目标为 (744, 385) → 20px 网格取整为 (740, 380)
          assertEq('拖动中 C 按 20px 网格吸附到 (740, 380)', [c.x, c.y], [740, 380]);
          assertEq('吸附位置均为 20 的倍数', [c.x % 20, c.y % 20], [0, 0]);
        },
      });
      s = await h.state();
      assertEq('松开后 C 保持网格位置 (740, 380)', [byTitle(s, 'C').x, byTitle(s, 'C').y], [740, 380]);
      assertEq('网格吸附拖动写入历史', s.past[s.past.length - 1], '移动节点');

      await undo();
      s = await h.state();
      assertEq('撤销网格吸附拖动恢复 (780, 372)', [byTitle(s, 'C').x, byTitle(s, 'C').y], [780, 372]);
      await page.keyboard.press('Escape');
      await h.sleep(220);
      assertEq('Esc 后回到画布设置', await h.inspectorTitle(), '画布设置');
      await clickSwitch('网格吸附');
      s = await h.state();
      assertEq('关闭网格吸附并恢复默认画布设置', [s.canvas, s.canvas.snapToGrid], [DEFAULT_CANVAS, false]);
      assertEq('画布设置恢复后无选中对象', selTitles(s), []);
    });

    /* ================================================================ */
    /* 工具快捷键与左侧工具栏                                             */
    /* ================================================================ */

    await step('工具快捷键 H / C / T / V 切换工具，左侧工具栏联动并显示对应操作提示', async () => {
      for (const [key, tool] of [['h', 'pan'], ['c', 'connect'], ['t', 'text'], ['v', 'select']]) {
        await blurActive();
        await page.keyboard.press(key);
        await h.sleep(180);
        const s = await h.state();
        const dom = await toolDom();
        assertEq(`按 ${key.toUpperCase()} 切换到 ${tool} 工具`, s.tool, tool);
        assertEq(`${tool} 工具时画布包装类`, dom.wrap, `canvas-wrap tool-${tool}`);
        assertEq(`${tool} 工具时仅对应左侧按钮 aria-pressed=true`, dom.pressed, [tool]);
        assertIncludes(`${tool} 工具底部提示文案`, dom.hint, TOOL_HINTS[tool]);
        assertEq(`${tool} 工具切换不写入历史`, s.past.length, 9);
      }
    });

    await step('左侧工具栏按钮点击切换工具（平移/连线/文本/选择），Esc 从非选择工具回退到选择工具', async () => {
      const titles = await page.locator('.left-tool-btn').evaluateAll((els) => els.map((el) => el.getAttribute('title')));
      assertEq('左侧工具栏 6 个工具及快捷键提示', titles, ['选择 (V)', '移动画布 (H)', '新建文本卡片 (T)', '插入图片 (I)', '创建连接线 (C)', '创建分组 (G)']);
      assertEq('左侧工具栏 2 个分隔线（选择/画布 | 创建 | 连线/分组）', await page.locator('.left-toolbar-sep').count(), 2);

      for (const tool of ['pan', 'connect', 'text', 'select']) {
        await page.locator(`.left-tool-btn[data-tool="${tool}"]`).click();
        await h.sleep(200);
        const s = await h.state();
        const dom = await toolDom();
        assertEq(`点击工具栏按钮切换到 ${tool}`, s.tool, tool);
        assertEq(`${tool} 按钮 aria-pressed 与画布包装类`, [await page.locator(`.left-tool-btn[data-tool="${tool}"]`).getAttribute('aria-pressed'), dom.wrap], ['true', `canvas-wrap tool-${tool}`]);
        assertEq(`${tool} 提示文案`, (await toolDom()).hint.includes(TOOL_HINTS[tool]), true);
      }

      // 非选择工具（文本工具）按 Esc → 回到选择工具，不创建任何内容
      await blurActive();
      await page.locator('.left-tool-btn[data-tool="text"]').click();
      await h.sleep(180);
      assertEq('点击文本工具后处于文本工具', (await h.state()).tool, 'text');
      await page.keyboard.press('Escape');
      await h.sleep(220);
      let s = await h.state();
      assertEq('Esc 后回到选择工具', [s.tool, (await toolDom()).wrap], ['select', 'canvas-wrap tool-select']);
      assertEq('Esc 未创建任何节点', s.nodes.length, 3);

      // 选择工具下：有选中节点时按 Esc 先清空选择
      await h.clickNode(ids.A);
      assertEq('选中 A', selTitles(await h.state()), ['A']);
      await page.keyboard.press('Escape');
      await h.sleep(220);
      s = await h.state();
      assertEq('选择工具下 Esc 清空选中', [selTitles(s), s.tool, await h.inspectorTitle()], [[], 'select', '画布设置']);
    });

    /* ================================================================ */
    /* 文本工具单击创建                                                   */
    /* ================================================================ */

    await step('文本工具单击空白处创建卡片并直接进入标题编辑，输入 T1 后 Esc 提交', async () => {
      await blurActive();
      await page.keyboard.press('t');
      await h.sleep(180);
      assertEq('按 T 进入文本工具', (await h.state()).tool, 'text');
      await page.mouse.click(360, 660);
      await h.sleep(420);
      let s = await h.state();
      assertEq('单击后新增 1 张卡片（共 4 个节点）', s.nodes.length, 4);
      const t1 = s.nodes[s.nodes.length - 1];
      t1Id = t1.id;
      assertEq('文本工具创建的卡片位于点击位置左上偏移 (120,56)：flow(240, 552)', [t1.type, t1.x, t1.y, t1.w, t1.h, t1.z], ['text', 240, 552, 240, 112, 4]);
      assertEq('新卡片默认无标题、处于选中态', [t1.title, t1.sel], ['', true]);
      assertEq('创建后自动切回选择工具', s.tool, 'select');
      assertEq('创建后自动进入编辑态（editingNodeId 指向新卡片）', s.editingNodeId, t1Id);
      const active = await page.evaluate(() => ({ tag: document.activeElement?.tagName ?? '', cls: String(document.activeElement?.className ?? '') }));
      assertEq('焦点落在标题文本域', [active.tag, active.cls.includes('card-editor-title')], ['TEXTAREA', true]);
      assertEq('创建动作生成历史记录「新建节点」', [s.past[s.past.length - 1], s.past.length], ['新建节点', 10]);
      assertEq('属性面板显示新卡片', await h.inspectorTitle(), '文本卡片');

      await page.keyboard.type('T1');
      await h.sleep(150);
      s = await h.state();
      assertEq('输入实时写入标题', s.nodes.find((n) => n.id === t1Id).title, 'T1');
      await page.keyboard.press('Escape');
      await h.sleep(320);
      s = await h.state();
      const after = s.nodes.find((n) => n.id === t1Id);
      assertEq('Esc 退出编辑并保留标题 T1', [s.editingNodeId, after.title], [null, 'T1']);
      assertEq('编辑提交生成历史记录「编辑文字」且只增加一条', [s.past[s.past.length - 1], s.past.length], ['编辑文字', 11]);
      assertEq('提交后仍选中 T1 且工具为选择', [selTitles(s), s.tool], [['T1'], 'select']);
      const domTitle = await page.evaluate((id) => document.querySelector(`.react-flow__node[data-id="${CSS.escape(id)}"] .card-title`)?.textContent ?? null, t1Id);
      assertEq('画布 DOM 渲染标题 T1', domTitle, 'T1');
      const tb = await h.nodeBox(t1Id);
      assertEq('T1 卡片 DOM 位置与尺寸（flow 240,552 → 屏幕 240,604）', [Math.round(tb.x), Math.round(tb.y), Math.round(tb.w), Math.round(tb.h)], [240, 604, 240, 112]);
    });

    await step('文本工具下双击空白处只创建一张卡片，Esc 后删除该空卡片', async () => {
      await blurActive();
      await page.keyboard.press('t');
      await h.sleep(180);
      await page.mouse.dblclick(540, 700);
      await h.sleep(480);
      let s = await h.state();
      assertEq('双击空白只新增 1 张卡片（共 5 个节点）', s.nodes.length, 5);
      const t2 = s.nodes[s.nodes.length - 1];
      assertEq('双击创建卡片位置 flow(420, 592)（取第一次点击位置）', [t2.x, t2.y, t2.w, t2.h, t2.title], [420, 592, 240, 112, '']);
      assertEq('进入新卡片编辑态并切回选择工具', [s.editingNodeId, s.tool], [t2.id, 'select']);
      assertEq('仅新增一条历史记录（新建节点）', [s.past[s.past.length - 1], s.past.length], ['新建节点', 12]);

      await page.keyboard.press('Escape');
      await h.sleep(240);
      s = await h.state();
      assertEq('未输入内容直接 Esc 不产生编辑历史', [s.editingNodeId, s.past.length, s.nodes.length], [null, 12, 5]);
      assertEq('空卡片仍处于选中态', selTitles(s), ['']);

      await page.keyboard.press('Delete');
      await h.sleep(320);
      s = await h.state();
      assertEq('Delete 删除选中的空卡片，恢复 4 个节点', s.nodes.map((n) => n.title).sort(), ['A', 'B', 'C', 'T1']);
      assertEq('删除空卡片历史记录', [s.past[s.past.length - 1], s.past.length], ['删除选中对象', 13]);
      assertEq('删除后属性面板回到画布设置', await h.inspectorTitle(), '画布设置');
    });

    /* ================================================================ */
    /* 键盘删除 Delete / Backspace                                       */
    /* ================================================================ */

    await step('Delete 删除选中的 C 并级联清理，撤销恢复（不保留已删除节点选中态）；Backspace 删除 T1 并可撤销', async () => {
      await h.clickNode(ids.C, 0.3, 0.8);
      let s = await h.state();
      assertEq('点击选中 C', [selTitles(s), await h.inspectorTitle(), await h.inspectorSub()], [['C'], '文本卡片', 'C']);

      await page.keyboard.press('Delete');
      await h.sleep(340);
      s = await h.state();
      assertEq('Delete 后 C 被移除', [s.nodes.map((n) => n.title).sort(), byTitle(s, 'C')], [['A', 'B', 'T1'], undefined]);
      assertEq('删除历史记录', [s.past[s.past.length - 1], s.past.length], ['删除选中对象', 14]);
      assertEq('删除后画布与面板回到画布设置', [await h.inspectorTitle(), await h.inspectorSub()], ['画布设置', '未选中对象']);
      assertEq('DOM 中不再有 C 节点', await page.locator(`.react-flow__node[data-id="${ids.C}"]`).count(), 0);

      await undo();
      s = await h.state();
      assertEq('撤销删除恢复 C 及其宽度 320', layout(s), { ...INITIAL, T1: [240, 552, 240, 112] });
      assertEq('撤销后历史回到 13 条', s.past.length, 13);
      assertEq('撤销删除不重新选中已删除的节点', [selTitles(s), await h.inspectorTitle()], [[], '画布设置']);
      assertEq('DOM 中 C 节点恢复', await page.locator(`.react-flow__node[data-id="${ids.C}"]`).count(), 1);

      // Backspace 删除 T1
      const tb = await h.nodeBox(t1Id);
      await page.mouse.click(tb.x + 40, tb.y + 26);
      await h.sleep(300);
      s = await h.state();
      assertEq('点击选中 T1', [selTitles(s), await h.inspectorTitle(), await h.inspectorSub()], [['T1'], '文本卡片', 'T1']);
      await page.keyboard.press('Backspace');
      await h.sleep(340);
      s = await h.state();
      assertEq('Backspace 移除 T1', [s.nodes.map((n) => n.title).sort(), byTitle(s, 'T1')], [['A', 'B', 'C'], undefined]);
      assertEq('Backspace 删除历史记录', [s.past[s.past.length - 1], s.past.length], ['删除选中对象', 14]);

      await undo();
      s = await h.state();
      assertEq('撤销恢复 T1', layout(s), { ...INITIAL, T1: [240, 552, 240, 112] });
      assertEq('撤销后回到 13 条历史', s.past.length, 13);
    });

    /* ================================================================ */
    /* 框选                                                              */
    /* ================================================================ */

    await step('空白处拖动框选：显示选区矩形并选中被完整包围的 A、B（部分相交的 C 与未相交的 T1 不选中），不触发画布平移', async () => {
      let s = await h.state();
      assertEq('框选前无选中对象', [selTitles(s), await h.inspectorTitle()], [[], '画布设置']);
      assertEq('框选前视口仍为 (0,0,1)', s.viewport, { x: 0, y: 0, zoom: 1 });

      await page.mouse.move(120, 90);
      await page.mouse.down();
      await page.mouse.move(460, 300, { steps: 8 });
      await page.mouse.move(1000, 560, { steps: 8 });
      await h.sleep(220);
      const rect = await page.evaluate(() => {
        const els = document.querySelectorAll('.react-flow__selection');
        if (els.length !== 1) return { count: els.length };
        const r = els[0].getBoundingClientRect();
        return { count: els.length, x: r.x, y: r.y, w: r.width, h: r.height };
      });
      assertEq('拖动过程中只渲染 1 个选区矩形', rect.count, 1);
      assertNear('选区矩形左边界为按下位置 x=120', rect.x, 120, 2.5);
      assertNear('选区矩形上边界为按下位置 y=90', rect.y, 90, 2.5);
      assertNear('选区矩形宽度 880', rect.w, 880, 2.5);
      assertNear('选区矩形高度 470', rect.h, 470, 2.5);

      await page.mouse.up();
      await h.sleep(340);
      s = await h.state();
      // React Flow 默认 SelectionMode.Full：只有被选区矩形完整包围的节点才会选中。
      // 选区 (120,90)-(1000,560)：A（140..380, 124..236）与 B（500..740, 204..316）完整在内；
      // C（780..1100, 424..536）右边缘超出 1000，T1（240..480, 604..716）在选区下方。
      assertEq('松开后选中 A、B，不选部分相交的 C 与选区外的 T1', selTitles(s), ['A', 'B']);
      assertEq('框选后属性面板显示多选 2 个节点', [await h.inspectorTitle(), await h.inspectorSub()], ['多选', '2 个节点 · 0 条连接线']);
      assertEq('框选后选区矩形移除', await page.locator('.react-flow__selection').count(), 0);
      assertEq('框选不触发画布平移（视口保持 0,0,1）', s.viewport, { x: 0, y: 0, zoom: 1 });
      assertEq('框选不写入历史', s.past.length, 13);
    });

    /* ================================================================ */
    /* Ctrl+C / Ctrl+V                                                   */
    /* ================================================================ */

    await step('Ctrl+C / Ctrl+V：复制选中的 A、B，连续粘贴依次偏移 +24 与 +48，新节点选中并置于最高层，可撤销', async () => {
      await page.keyboard.press('Control+c');
      await h.sleep(180);
      await page.keyboard.press('Control+v');
      await h.sleep(380);
      let s = await h.state();
      assertEq('首次粘贴新增 2 个节点（共 6 个）', s.nodes.length, 6);
      assertEq('粘贴历史记录', [s.past[s.past.length - 1], s.past.length], ['粘贴', 14]);
      const first = s.nodes.slice(4);
      assertEq('首次粘贴的 2 个节点为 A/B 的副本', first.map((n) => n.title), ['A', 'B']);
      assertEq('副本相对原节点偏移 +24 / +24', first.map((n) => [n.x, n.y]), [[164, 96], [524, 176]]);
      assertEq('副本保留原尺寸 240×112', first.map((n) => [n.w, n.h]), [[240, 112], [240, 112]]);
      assertEq('副本获得新的唯一 ID', first.every((n) => ![ids.A, ids.B, ids.C, t1Id].includes(n.id)), true);
      assertEq('副本层级依次为 5、6', first.map((n) => n.z), [5, 6]);
      assertEq('仅副本处于选中态，原节点取消选中', s.nodes.map((n) => n.sel), [false, false, false, false, true, true]);
      assertEq('粘贴后属性面板显示多选 2 个节点', [await h.inspectorTitle(), await h.inspectorSub()], ['多选', '2 个节点 · 0 条连接线']);
      assertEq('副本保留卡片类型与样式（背景保持白色）', first.map((n) => [n.cardType, n.style.background, n.style.fontSize]), [['normal', '#FFFFFF', 15], ['normal', '#FFFFFF', 15]]);
      assertEq('画布渲染 6 个节点 DOM', await page.locator('.react-flow__node').count(), 6);

      await page.keyboard.press('Control+v');
      await h.sleep(380);
      s = await h.state();
      assertEq('第二次粘贴再新增 2 个节点（共 8 个）', s.nodes.length, 8);
      assertEq('第二次粘贴历史记录', [s.past[s.past.length - 1], s.past.length], ['粘贴', 15]);
      const second = s.nodes.slice(6);
      assertEq('第二次粘贴相对原节点偏移 +48 / +48', second.map((n) => [n.title, n.x, n.y]), [['A', 188, 120], ['B', 548, 200]]);
      assertEq('第二次粘贴层级依次为 7、8', second.map((n) => n.z), [7, 8]);
      assertEq('仅第二次粘贴的副本被选中', s.nodes.map((n) => n.sel), [false, false, false, false, false, false, true, true]);
      assertEq('全部节点 ID 互不相同', new Set(s.nodes.map((n) => n.id)).size, 8);
      assertEq('画布渲染 8 个节点 DOM', await page.locator('.react-flow__node').count(), 8);

      await undo();
      s = await h.state();
      assertEq('撤销第二次粘贴回到 6 个节点', s.nodes.length, 6);
      assertEq('撤销后历史 14 条', s.past.length, 14);
      assertEq('撤销后无残留选中（被撤销的副本不存在）', [selTitles(s), await h.inspectorTitle()], [[], '画布设置']);

      await undo();
      s = await h.state();
      assertEq('撤销首次粘贴回到最初 4 个节点', s.nodes.map((n) => n.title), ['A', 'B', 'C', 'T1']);
      assertEq('撤销后布局与层级恢复', [layout(s), zMap(s)], [{ ...INITIAL, T1: [240, 552, 240, 112] }, { A: 1, B: 2, C: 3, T1: 4 }]);
      assertEq('撤销后历史回到 13 条', s.past.length, 13);
      assertEq('撤销后画布渲染 4 个节点 DOM', await page.locator('.react-flow__node').count(), 4);
    });

    /* ================================================================ */
    /* 平移：H 工具 / 空格 + 拖动                                          */
    /* ================================================================ */

    await step('平移工具（H）：按住左键拖动 (-80, -60) 平移画布，不移动节点、不写入历史', async () => {
      await blurActive();
      await page.keyboard.press('h');
      await h.sleep(200);
      let s = await h.state();
      assertEq('H 进入平移工具', [s.tool, s.viewport], ['pan', { x: 0, y: 0, zoom: 1 }]);
      const pastBefore = s.past.length;

      await page.mouse.move(760, 640);
      await page.mouse.down();
      await page.mouse.move(720, 610, { steps: 5 });
      await page.mouse.move(680, 580, { steps: 5 });
      await h.sleep(120);
      await page.mouse.up();
      await h.sleep(380);
      s = await h.state();
      assertNear('平移工具拖动后视口 x 变化 -80', s.viewport.x - 0, -80, 1);
      assertNear('平移工具拖动后视口 y 变化 -60', s.viewport.y - 0, -60, 1);
      assertEq('平移不改变缩放', s.viewport.zoom, 1);
      assertEq('平移不移动节点（文档坐标不变）', layout(s), { ...INITIAL, T1: [240, 552, 240, 112] });
      assertEq('平移不写入历史', s.past.length, pastBefore);
      assertEq('平移后画布提示仍为平移工具', (await toolDom()).hint.includes('按住左键拖动平移画布'), true);
    });

    await step('空格 + 拖动平移：仅按住空格期间可平移，松开后恢复选择工具', async () => {
      await blurActive();
      await page.keyboard.press('v');
      await h.sleep(180);
      let s = await h.state();
      assertEq('V 回到选择工具', s.tool, 'select');
      assertEq('平移后节点文档坐标仍不变', layout(s), { ...INITIAL, T1: [240, 552, 240, 112] });
      const before = s.viewport;
      const pastBefore = s.past.length;

      await page.keyboard.down('Space');
      await h.sleep(200);
      s = await h.state();
      const domDown = await toolDom();
      assertEq('按住空格进入空格平移态', [s.spacePanning, domDown.wrap], [true, 'canvas-wrap tool-select space-pan']);
      assertEq('空格平移时工具仍为选择工具', s.tool, 'select');

      await page.mouse.move(760, 620);
      await page.mouse.down();
      await page.mouse.move(735, 600, { steps: 4 });
      await page.mouse.move(710, 580, { steps: 4 });
      await h.sleep(120);
      await page.mouse.up();
      await h.sleep(260);
      await page.keyboard.up('Space');
      await h.sleep(300);
      s = await h.state();
      assertNear('空格 + 拖动后视口 x 变化 -50', s.viewport.x - before.x, -50, 1.5);
      assertNear('空格 + 拖动后视口 y 变化 -40', s.viewport.y - before.y, -40, 1.5);
      assertEq('松开空格退出空格平移态且包装类恢复', [s.spacePanning, (await toolDom()).wrap], [false, 'canvas-wrap tool-select']);
      assertEq('空格平移不移动节点', layout(s), { ...INITIAL, T1: [240, 552, 240, 112] });
      assertEq('空格平移不写入历史', s.past.length, pastBefore);
      assertEq('两次平移后累计视口约 (-130, -100)', [Math.round(s.viewport.x), Math.round(s.viewport.y), s.viewport.zoom], [-130, -100, 1]);
    });

    /* ================================================================ */
    /* 缩放                                                              */
    /* ================================================================ */

    await step('Ctrl + 滚轮缩放（以指针为中心）、滚轮缩放；缩放按钮与点击百分比重置 100%；不写入历史', async () => {
      let s = await h.state();
      const pastBefore = s.past.length;
      assertEq('缩放前百分比文本 100%', await h.zoomText(), '100%');
      const v0 = s.viewport;

      await page.mouse.move(600, 400);
      await page.keyboard.down('Control');
      await page.mouse.wheel(0, -240);
      await h.sleep(320);
      await page.keyboard.up('Control');
      await h.sleep(380);
      s = await h.state();
      const z1 = s.viewport.zoom;
      assertNear('Ctrl + 滚轮向上放大到约 139%', z1, 1.395, 0.03);
      assert('Ctrl + 滚轮向上后缩放大于 130%', z1 > 1.3);
      assertEq('缩放百分比文本与视口缩放一致', await h.zoomText(), `${Math.round(z1 * 100)}%`);
      assert('以指针为中心缩放，视口平移分量随之改变', Math.abs(s.viewport.x - v0.x) > 50 && Math.abs(s.viewport.y - v0.y) > 50);
      assertEq('缩放不改变节点文档坐标', layout(s), { ...INITIAL, T1: [240, 552, 240, 112] });

      await page.mouse.wheel(0, 120);
      await h.sleep(420);
      s = await h.state();
      const z2 = s.viewport.zoom;
      assertNear('滚轮向下缩小到约 118%', z2, 1.181, 0.03);
      assert('滚轮向下后缩放小于上一步', z2 < z1);
      assertEq('缩小后百分比文本同步', await h.zoomText(), `${Math.round(z2 * 100)}%`);

      await page.locator('button[title^="放大画布"]').click();
      await h.sleep(480);
      s = await h.state();
      const z3 = s.viewport.zoom;
      assert('点击放大按钮后缩放增大', z3 > z2 + 0.05);
      assertEq('放大按钮后百分比文本同步', await h.zoomText(), `${Math.round(z3 * 100)}%`);

      await page.locator('button[title^="缩小画布"]').click();
      await h.sleep(480);
      s = await h.state();
      const z4 = s.viewport.zoom;
      assert('点击缩小按钮后缩放减小', z4 < z3 - 0.05);
      assertNear('缩小按钮把缩放恢复到点击放大前的水平', z4, z2, 0.03);
      assertEq('缩小按钮后百分比文本同步', await h.zoomText(), `${Math.round(z4 * 100)}%`);

      await page.locator('[data-testid="zoom-value"]').click();
      await h.sleep(480);
      s = await h.state();
      assertNear('点击缩放百分比重置为 100%', s.viewport.zoom, 1, 0.001);
      assertEq('重置后百分比文本 100%', await h.zoomText(), '100%');
      assertEq('缩放全程不写入历史', s.past.length, pastBefore);
      assertEq('缩放全程不改变节点文档坐标', layout(s), { ...INITIAL, T1: [240, 552, 240, 112] });
    });

    await step('适应全部内容 / 适应选中内容（未选中提示、单节点最大化居中）与 Ctrl+0', async () => {
      const pastBefore = (await h.state()).past.length;
      const flowRect = await h.box('.react-flow');
      assertEq('画布区域尺寸（顶部栏 52px）', [Math.round(flowRect.x), Math.round(flowRect.y), Math.round(flowRect.w), Math.round(flowRect.h)], [0, 52, 1111, 765]);

      // 适应全部内容
      await page.locator('button[title^="适应全部内容"]').click();
      await h.sleep(700);
      let s = await h.state();
      const fitZoom = s.viewport.zoom;
      const fitText = await h.zoomText();
      // 4 个节点包围盒 960×592，画布 1111×765，padding 0.18：每侧留白 floor((1111 - 1111/1.18)/2) = 84，
      // 水平方向受限 → zoom = (1111 - 168) / 960 ≈ 0.9823，节点恰好铺满画布且全部可见。
      assertNear('适应全部内容后缩放到恰好容纳 4 个节点（≈98.2%）', fitZoom, 943 / 960, 0.006);
      assertEq('适应全部内容后百分比文本与视口一致', fitText, `${Math.round(fitZoom * 100)}%`);
      const boxes = await page.evaluate(() => {
        const flow = document.querySelector('.react-flow').getBoundingClientRect();
        const items = [...document.querySelectorAll('.react-flow__node')].map((el) => {
          const r = el.getBoundingClientRect();
          return { title: el.querySelector('.card-title')?.textContent ?? '', x: r.x, y: r.y, right: r.right, bottom: r.bottom };
        });
        return {
          flow: { x: flow.x, y: flow.y, right: flow.right, bottom: flow.bottom },
          items,
        };
      });
      assertEq('适应全部内容后画布上有 4 个节点', boxes.items.length, 4);
      for (const b of boxes.items) {
        assert(
          `节点「${b.title}」完整位于画布可视区域内`,
          b.x >= boxes.flow.x - 1 && b.y >= boxes.flow.y - 1 && b.right <= boxes.flow.right + 1 && b.bottom <= boxes.flow.bottom + 1,
          JSON.stringify({ item: b, flow: boxes.flow }),
        );
      }

      // 未选中任何节点时点击“适应选中内容”：仅提示
      await page.locator('button[title^="适应选中内容"]').click();
      await h.sleep(320);
      s = await h.state();
      assertEq('未选中节点时点击适应选中内容给出提示', s.toast, { kind: 'info', message: '请先选中要适应的节点' });
      assertNear('提示后视口保持不变', s.viewport.zoom, fitZoom, 0.0001);

      // 选中 B 后适应选中内容
      await h.clickNode(ids.B);
      s = await h.state();
      assertEq('点击选中 B', [selTitles(s), await h.inspectorTitle(), await h.inspectorSub()], [['B'], '文本卡片', 'B']);
      await page.locator('button[title^="适应选中内容"]').click();
      await h.sleep(700);
      s = await h.state();
      assertNear('适应单个节点后缩放到最大 300%', s.viewport.zoom, 3, 0.01);
      assertEq('适应选中内容后百分比文本 300%', await h.zoomText(), '300%');
      const bb = await h.nodeBox(ids.B);
      assertNear('B 节点在视口中水平居中', bb.cx, flowRect.cx, 2);
      assertNear('B 节点在视口中垂直居中', bb.cy, flowRect.cy, 2);
      assertNear('B 节点按 300% 放大后的宽度 720', bb.w, 720, 2);
      assertNear('B 节点按 300% 放大后的高度 336', bb.h, 336, 2);
      assertEq('适应视图不改变选中对象和文档坐标', [selTitles(s), layout(s)], [['B'], { ...INITIAL, T1: [240, 552, 240, 112] }]);

      // Ctrl+0 适应全部内容
      await page.keyboard.press('Control+0');
      await h.sleep(700);
      s = await h.state();
      assertNear('Ctrl+0 适应全部内容，缩放与按钮一致', s.viewport.zoom, fitZoom, 0.011);
      assertEq('Ctrl+0 后百分比文本与按钮一致', await h.zoomText(), fitText);
      assertEq('Ctrl+0 不写入历史', s.past.length, pastBefore);
    });

    await step('无页面错误', async () => {
      assertEq('渲染进程未产生错误', errors, []);
    });
  } finally {
    await app.close();
  }
}
