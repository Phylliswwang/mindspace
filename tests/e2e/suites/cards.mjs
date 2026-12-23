// Suite 1: 卡片创建、内联编辑、类型预设、文字样式、尺寸、属性面板内容编辑与撤销/重做。
import {
  attach,
  assert,
  assertEq,
  assertNear,
  createEnv,
  launchApp,
  step,
} from '../lib.mjs';

export const title = 'Suite 1 · 卡片编辑与文字样式';

const PRESETS = {
  normal: { label: '普通卡片', background: '#FFFFFF', color: '#1F2937', fontSize: 15, bold: false, align: 'left', borderColor: '#E2E8F0', borderRadius: 12 },
  core: { label: '核心主题', background: '#4F46E5', color: '#FFFFFF', fontSize: 20, bold: true, align: 'center', borderColor: '#4338CA', borderRadius: 16 },
  subtopic: { label: '子主题', background: '#EEF2FF', color: '#312E81', fontSize: 16, bold: true, align: 'left', borderColor: '#C7D2FE', borderRadius: 12 },
  question: { label: '问题', background: '#FFF7ED', color: '#9A3412', fontSize: 15, bold: false, align: 'left', borderColor: '#FDBA74', borderRadius: 12 },
  conclusion: { label: '结论', background: '#ECFDF5', color: '#065F46', fontSize: 15, bold: false, align: 'left', borderColor: '#6EE7B7', borderRadius: 12 },
  important: { label: '重要信息', background: '#FEF2F2', color: '#991B1B', fontSize: 15, bold: false, align: 'left', borderColor: '#FCA5A5', borderRadius: 12 },
  todo: { label: '待办事项', background: '#F0F9FF', color: '#075985', fontSize: 15, bold: false, align: 'left', borderColor: '#7DD3FC', borderRadius: 12 },
};

export async function run() {
  const env = createEnv('cards');
  const { app, page, errors } = await launchApp(env);
  const h = attach(page);
  let firstId = '';
  let secondId = '';
  let thirdId = '';

  const selectedCardCss = () =>
    page.evaluate(() => {
      const root = document.querySelector('.react-flow__node-text.selected');
      if (!root) return null;
      const surf = root.querySelector('.card-surface');
      const titleEl = root.querySelector('.card-title');
      const cs = getComputedStyle(surf);
      const ts = titleEl ? getComputedStyle(titleEl) : null;
      return {
        bg: cs.backgroundColor,
        color: cs.color,
        fontSize: cs.fontSize,
        textAlign: cs.textAlign,
        borderWidth: cs.borderTopWidth,
        borderColor: cs.borderTopColor,
        radius: cs.borderTopLeftRadius,
        shadow: cs.boxShadow,
        titleWeight: ts?.fontWeight ?? null,
        titleStyle: ts?.fontStyle ?? null,
        tag: root.querySelector('.card-type-tag')?.textContent ?? null,
      };
    });

  try {
    await step('初始状态', async () => {
      const s = await h.state();
      assertEq('没有节点', s.nodes.length, 0);
      assertEq('没有连接线', s.edges.length, 0);
      assertEq('默认项目名', s.name, '未命名项目');
      assertEq('初始没有未保存更改', s.dirty, false);
      assertEq('默认右侧显示画布设置', await h.inspectorTitle(), '画布设置');
      assertEq('默认缩放 100%', await h.zoomText(), '100%');
      assertEq('窗口标题', await page.title(), '未命名项目 — MindSpace');
      assertEq('保存状态显示新项目', await h.statusText(), '新项目');
      assert('撤销按钮初始禁用', await page.locator('button[aria-label="撤销"]').isDisabled());
      assert('重做按钮初始禁用', await page.locator('button[aria-label="重做"]').isDisabled());
    });

    await step('双击空白新建卡片：直接输入标题与正文（Tab 切换）', async () => {
      await page.mouse.dblclick(260, 180);
      await h.sleep(380);
      let s = await h.state();
      assertEq('双击后创建 1 个节点', s.nodes.length, 1);
      firstId = s.nodes[0]?.id ?? '';
      assertEq('创建后自动进入编辑', s.editingNodeId, firstId);
      assertEq(
        '标题输入框自动聚焦',
        await page.evaluate(() => document.activeElement?.className),
        'card-editor-title nodrag nopan nowheel',
      );

      await page.keyboard.type('核心主题');
      await page.keyboard.press('Tab');
      await page.keyboard.type('第一行正文');
      await page.keyboard.press('Escape');
      await h.sleep(350);

      s = await h.state();
      const card = s.nodes[0];
      assertEq('节点类型为 text', card.type, 'text');
      assertNear('位置 x = 双击点 - 120', card.x, 140);
      assertNear('位置 y = 双击点 - 顶栏 52 - 56', card.y, 72);
      assertEq('默认宽 240', card.w, 240);
      assertEq('默认高 112', card.h, 112);
      assertEq('标题写入', card.title, '核心主题');
      assertEq('正文写入', card.body, '第一行正文');
      assertEq('默认卡片类型 normal', card.cardType, 'normal');
      assertEq(
        '默认文字样式',
        [card.style.background, card.style.color, card.style.fontSize, card.style.bold, card.style.italic, card.style.align, card.style.borderColor, card.style.borderWidth, card.style.borderRadius, card.style.shadow],
        ['#FFFFFF', '#1F2937', 15, false, false, 'left', '#E2E8F0', 1, 12, true],
      );
      assertEq('Esc 后退出编辑', s.editingNodeId, null);
      assertEq('编辑事务合并为一条历史记录', s.past, ['新建节点', '编辑文字']);
      assert('新卡片处于选中状态', card.sel);

      assertEq('画布渲染标题', await page.locator('.react-flow__node-text .card-title').innerText(), '核心主题');
      assertEq('画布渲染正文', await page.locator('.react-flow__node-text .card-body').innerText(), '第一行正文');
      const css = await selectedCardCss();
      assertEq('DOM 背景色', css.bg, 'rgb(255, 255, 255)');
      assertEq('DOM 圆角', css.radius, '12px');
      assertEq('DOM 字号', css.fontSize, '15px');
      assertEq('DOM 边框宽度', css.borderWidth, '1px');
      assertEq('DOM 标题字重', css.titleWeight, '700');
      assert('DOM 阴影存在', css.shadow !== 'none');
      assertEq('normal 类型不显示类型标签', css.tag, null);
      assertEq('属性面板显示文本卡片', await h.inspectorTitle(), '文本卡片');
      assertEq('属性面板副标题为卡片标题', await h.inspectorSub(), '核心主题');
      assertEq('保存状态显示未保存到文件', await h.statusText(), '未保存到文件');
      assertEq('未保存时标题带圆点', await page.title(), '● 未命名项目 — MindSpace');
    });

    let placeholderCardId = '';
    await step('空卡片占位提示 + Ctrl+Enter 完成编辑 + 再次编辑聚焦正文', async () => {
      await page.mouse.dblclick(700, 560);
      await h.sleep(380);
      await page.keyboard.press('Escape');
      await h.sleep(320);
      let s = await h.state();
      placeholderCardId = s.nodes.find((n) => n.title === '' && n.type === 'text')?.id ?? '';
      const empty = s.nodes.find((n) => n.id === placeholderCardId);
      assert('空卡片已创建', Boolean(empty));
      assertEq('空卡片位置', [empty.x, empty.y], [580, 452]);
      assertEq('空卡片标题/正文为空', [empty.title, empty.body], ['', '']);
      assertEq('空卡片未输入内容不新增历史', s.past, ['新建节点', '编辑文字', '新建节点']);
      assertEq('空卡片显示占位提示', await page.locator('.react-flow__node-text .card-placeholder').innerText(), '双击编辑文本');
      assertEq('空卡片副标题回退为“卡片设置”', await h.inspectorSub(), '卡片设置');

      // 双击卡片进入编辑，空标题聚焦标题框
      await page.mouse.dblclick(700, 560);
      await h.sleep(350);
      assertEq(
        '空卡片再次编辑聚焦标题',
        await page.evaluate(() => document.activeElement?.className),
        'card-editor-title nodrag nopan nowheel',
      );
      await page.keyboard.type('第三张');
      await page.keyboard.press('Control+Enter');
      await h.sleep(320);
      s = await h.state();
      thirdId = placeholderCardId;
      const third = s.nodes.find((n) => n.id === thirdId);
      assertEq('Ctrl+Enter 结束编辑', s.editingNodeId, null);
      assertEq('标题写入空卡片', third.title, '第三张');
      assertEq('正文仍为空', third.body, '');
      assertEq('历史记录追加编辑', s.past[s.past.length - 1], '编辑文字');

      // 已有标题时再次双击应聚焦正文
      await page.mouse.dblclick(700, 560);
      await h.sleep(350);
      assertEq(
        '已有标题时再次编辑聚焦正文',
        await page.evaluate(() => document.activeElement?.className),
        'card-editor-body nodrag nopan nowheel',
      );
      await page.keyboard.type('正文通过快捷键完成');
      await page.keyboard.press('Control+Enter');
      await h.sleep(320);
      s = await h.state();
      const third2 = s.nodes.find((n) => n.id === thirdId);
      assertEq('正文写入', third2.body, '正文通过快捷键完成');
      assertEq('标题保持不变', third2.title, '第三张');
      assertEq('标题与正文切换卡片后 DOM 渲染', [await page.locator(`.react-flow__node-text[data-id="${thirdId}"] .card-title`).innerText(), await page.locator(`.react-flow__node-text[data-id="${thirdId}"] .card-body`).innerText()], ['第三张', '正文通过快捷键完成']);
    });

    await step('再建一张卡片并验证单击选中唯一化', async () => {
      await h.addCard(820, 330, '第二张', '补充说明');
      let s = await h.state();
      assertEq('共 3 个节点', s.nodes.length, 3);
      secondId = s.nodes.find((n) => n.title === '第二张')?.id ?? '';
      const second = s.nodes.find((n) => n.id === secondId);
      assertEq('第二张位置', [second.x, second.y], [700, 222]);
      assertEq('第二张为唯一选中节点', s.nodes.filter((n) => n.sel).map((n) => n.title), ['第二张']);
      assertEq('属性面板副标题', await h.inspectorSub(), '第二张');

      await h.clickNode(firstId);
      s = await h.state();
      assertEq('单击第一张后仅它选中', s.nodes.filter((n) => n.sel).map((n) => n.title), ['核心主题']);
      assertEq('属性面板切换到第一张', await h.inspectorSub(), '核心主题');
    });

    await step('属性面板编辑标题/正文，同字段快速输入合并为一步撤销', async () => {
      const titleInput = page.locator('.inspector input[placeholder="输入标题"]');
      const bodyInput = page.locator('.inspector textarea');
      assertEq('属性面板标题输入框初值', await titleInput.inputValue(), '核心主题');
      assertEq('属性面板正文输入框初值', await bodyInput.inputValue(), '第一行正文');

      // 两次快速输入会被合并（coalesce），一次撤销即可回到输入前
      await titleInput.fill('核心');
      await titleInput.fill('核心主题·改');
      await h.sleep(150);
      let s = await h.state();
      assertEq('标题输入实时写入', s.nodes.find((n) => n.id === firstId).title, '核心主题·改');
      assertEq('副标题实时更新', await h.inspectorSub(), '核心主题·改');
      assertEq('画布标题实时更新', await page.locator(`.react-flow__node-text[data-id="${firstId}"] .card-title`).innerText(), '核心主题·改');

      await bodyInput.fill('更新后的正文');
      await h.sleep(150);
      s = await h.state();
      assertEq('正文输入实时写入', s.nodes.find((n) => n.id === firstId).body, '更新后的正文');

      // 让输入框失焦，Ctrl+Z 才会交给文档撤销而不是原生文本撤销
      await h.clickNode(firstId);
      await page.keyboard.press('Control+z');
      await h.sleep(300);
      s = await h.state();
      assertEq('一次撤销还原正文', s.nodes.find((n) => n.id === firstId).body, '第一行正文');
      assertEq('撤销保留节点选中', s.nodes.filter((n) => n.sel).map((n) => n.id), [firstId]);
      assertEq('撤销后属性面板仍为文本卡片', await h.inspectorTitle(), '文本卡片');
      await page.keyboard.press('Control+z');
      await h.sleep(300);
      s = await h.state();
      assertEq('再撤销一次合并的标题输入回到“核心主题”', s.nodes.find((n) => n.id === firstId).title, '核心主题');
      await page.keyboard.press('Control+y');
      await page.keyboard.press('Control+y');
      await h.sleep(320);
      s = await h.state();
      assertEq('两次重做恢复标题和正文', [s.nodes.find((n) => n.id === firstId).title, s.nodes.find((n) => n.id === firstId).body], ['核心主题·改', '更新后的正文']);
      assertEq('重做后历史尾部回到修改文字', s.future.length, 0);
    });

    await step('7 种卡片类型预设样式', async () => {
      const typeSelect = page.locator('.inspector select[aria-label="卡片类型"]');
      assertEq('卡片类型下拉共 7 项', await typeSelect.locator('option').allInnerTexts(), Object.values(PRESETS).map((p) => p.label));
      for (const [type, preset] of Object.entries(PRESETS)) {
        await typeSelect.selectOption(type);
        await h.sleep(220);
        const s = await h.state();
        const node = s.nodes.find((n) => n.id === firstId);
        assertEq(`类型 ${type}：记录 cardType`, node.cardType, type);
        assertEq(
          `类型 ${type}：应用预设样式`,
          [node.style.background, node.style.color, node.style.fontSize, node.style.bold, node.style.align, node.style.borderColor, node.style.borderRadius],
          [preset.background, preset.color, preset.fontSize, preset.bold, preset.align, preset.borderColor, preset.borderRadius],
        );
        const css = await selectedCardCss();
        assertEq(`类型 ${type}：DOM 类型标签`, css.tag, type === 'normal' ? null : preset.label);
        assertEq(`类型 ${type}：DOM 背景即时生效`, css.bg, hexToRgb(preset.background));
      }
      const s = await h.state();
      assertEq('切换卡片类型产生历史记录', s.past[s.past.length - 1], '切换卡片类型');
    });

    await step('外观样式：背景/文字颜色、HEX 校验、字号、粗斜体、对齐、边框、圆角、阴影', async () => {
      // 回到普通卡片作为干净基线
      await page.locator('.inspector select[aria-label="卡片类型"]').selectOption('normal');
      await h.sleep(250);

      await h.swatch('背景颜色 #FEF3C7');
      let s = await h.state();
      let card = s.nodes.find((n) => n.id === firstId);
      assertEq('预设背景色写入', card.style.background, '#FEF3C7');
      assertEq('预设背景色 DOM 生效', (await selectedCardCss()).bg, 'rgb(254, 243, 199)');

      const bgHex = page.locator('.inspector input[aria-label="背景颜色 HEX 颜色"]');
      await bgHex.fill('#123ABC');
      await bgHex.press('Enter');
      await h.sleep(250);
      s = await h.state();
      card = s.nodes.find((n) => n.id === firstId);
      assertEq('HEX 自定义颜色写入（大写规范化）', card.style.background, '#123ABC');
      assertEq('HEX 自定义颜色 DOM 生效', (await selectedCardCss()).bg, 'rgb(18, 58, 188)');
      await bgHex.fill('not-a-color');
      await bgHex.press('Enter');
      await h.sleep(250);
      s = await h.state();
      assertEq('非法 HEX 不修改样式', s.nodes.find((n) => n.id === firstId).style.background, '#123ABC');
      assertEq('非法 HEX 后输入框回退到当前值', await bgHex.inputValue(), '#123ABC');

      await h.swatch('字体颜色 #FFFFFF');
      s = await h.state();
      assertEq('字体颜色写入', s.nodes.find((n) => n.id === firstId).style.color, '#FFFFFF');
      assertEq('字体颜色 DOM 生效', (await selectedCardCss()).color, 'rgb(255, 255, 255)');

      const fontSelect = page.locator('.inspector select[aria-label="字体大小"]');
      assertEq('字号选项包含 12~48 共 12 档', await fontSelect.locator('option').count(), 12);
      await fontSelect.selectOption('24');
      await h.sleep(220);
      s = await h.state();
      assertEq('字号写入 24', s.nodes.find((n) => n.id === firstId).style.fontSize, 24);
      assertEq('字号 DOM 生效', (await selectedCardCss()).fontSize, '24px');

      const boldBtn = page.locator('.inspector button[title="粗体"]');
      await boldBtn.click();
      await h.sleep(200);
      s = await h.state();
      assertEq('粗体开启', s.nodes.find((n) => n.id === firstId).style.bold, true);
      assertEq('粗体按钮 aria-pressed', await boldBtn.getAttribute('aria-pressed'), 'true');
      assertEq('粗体 DOM 字重 800', (await selectedCardCss()).titleWeight, '800');

      const italicBtn = page.locator('.inspector button[title="斜体"]');
      await italicBtn.click();
      await h.sleep(200);
      s = await h.state();
      assertEq('斜体开启', s.nodes.find((n) => n.id === firstId).style.italic, true);
      assertEq('斜体按钮 aria-pressed', await italicBtn.getAttribute('aria-pressed'), 'true');
      assertEq('斜体 DOM 生效', (await selectedCardCss()).titleStyle, 'italic');

      for (const [btnTitle, align, domAlign] of [['居中', 'center', 'center'], ['右对齐', 'right', 'right'], ['左对齐', 'left', 'left']]) {
        await page.locator(`.inspector button[title="${btnTitle}"]`).click();
        await h.sleep(200);
        s = await h.state();
        assertEq(`对齐按钮“${btnTitle}”写入`, s.nodes.find((n) => n.id === firstId).style.align, align);
        assertEq(`对齐“${btnTitle}” DOM 生效`, (await selectedCardCss()).textAlign, domAlign);
      }

      await h.swatch('边框颜色 #BE123C');
      s = await h.state();
      assertEq('边框颜色写入', s.nodes.find((n) => n.id === firstId).style.borderColor, '#BE123C');

      await h.setRange(page.locator('.inspector input[aria-label="边框粗细"]'), 4);
      s = await h.state();
      assertEq('边框粗细写入 4', s.nodes.find((n) => n.id === firstId).style.borderWidth, 4);
      let css = await selectedCardCss();
      assertEq('边框粗细 DOM 生效', css.borderWidth, '4px');
      assertEq('边框颜色 DOM 生效', css.borderColor, 'rgb(190, 18, 60)');

      await h.setRange(page.locator('.inspector input[aria-label="圆角大小"]'), 20);
      s = await h.state();
      assertEq('圆角大小写入 20', s.nodes.find((n) => n.id === firstId).style.borderRadius, 20);
      assertEq('圆角大小 DOM 生效', (await selectedCardCss()).radius, '20px');

      const shadowSwitch = page.locator('.inspector label.toggle-field', { hasText: '阴影' }).locator('button[role="switch"]');
      await shadowSwitch.click();
      await h.sleep(220);
      s = await h.state();
      assertEq('关闭阴影写入', s.nodes.find((n) => n.id === firstId).style.shadow, false);
      assertEq('关闭阴影 DOM 生效', (await selectedCardCss()).shadow, 'none');
      await shadowSwitch.click();
      await h.sleep(220);
      s = await h.state();
      assertEq('重新开启阴影写入', s.nodes.find((n) => n.id === firstId).style.shadow, true);
      assert('重新开启阴影 DOM 生效', (await selectedCardCss()).shadow !== 'none');

      // 对齐修改（不同 coalesce key，必然产生新历史项）→ 撤销/重做
      await page.locator('.inspector button[title="右对齐"]').click();
      await h.sleep(220);
      assertEq('撤销前对齐为 right', (await h.state()).nodes.find((n) => n.id === firstId).style.align, 'right');
      await page.keyboard.press('Control+z');
      await h.sleep(300);
      s = await h.state();
      assertEq('撤销对齐修改', s.nodes.find((n) => n.id === firstId).style.align, 'left');
      assertEq('撤销后卡片仍选中且属性面板不跳走', await h.inspectorTitle(), '文本卡片');
      await page.keyboard.press('Control+y');
      await h.sleep(300);
      assertEq('重做对齐修改', (await h.state()).nodes.find((n) => n.id === firstId).style.align, 'right');
      await page.locator('.inspector button[title="左对齐"]').click();
      await h.sleep(220);
    });

    await step('尺寸输入：宽度/高度、最小值限制、DOM 尺寸同步', async () => {
      const widthInput = page.locator('.inspector input[aria-label="宽度"]');
      const heightInput = page.locator('.inspector input[aria-label="高度"]');
      assertEq('宽度输入框初值 240', await widthInput.inputValue(), '240');
      assertEq('高度输入框初值 112', await heightInput.inputValue(), '112');

      await h.setNumber(widthInput, 320);
      let s = await h.state();
      assertEq('宽度修改为 320', s.nodes.find((n) => n.id === firstId).w, 320);
      let b = await h.nodeBox(firstId);
      assertNear('节点 DOM 宽度 320', b.w, 320, 0.6);

      await h.setNumber(widthInput, 50);
      s = await h.state();
      assertEq('宽度低于下限被夹到 120', s.nodes.find((n) => n.id === firstId).w, 120);

      await h.setNumber(widthInput, 300);
      await h.setNumber(heightInput, 40);
      s = await h.state();
      assertEq('高度低于下限被夹到 64', s.nodes.find((n) => n.id === firstId).h, 64);

      await h.setNumber(heightInput, 180);
      s = await h.state();
      const card = s.nodes.find((n) => n.id === firstId);
      assertEq('最终尺寸 300 × 180', [card.w, card.h], [300, 180]);
      b = await h.nodeBox(firstId);
      assertNear('节点 DOM 宽 300', b.w, 300, 0.6);
      assertNear('节点 DOM 高 180', b.h, 180, 0.6);
      assertEq('尺寸输入产生历史记录', s.past[s.past.length - 1], '调整卡片大小');
    });

    await step('属性面板“复制 / 删除”与撤销；Escape 取消选中', async () => {
      await page.locator('.inspector button', { hasText: '复制 (Ctrl+D)' }).click();
      await h.sleep(350);
      let s = await h.state();
      assertEq('复制后 4 个节点', s.nodes.length, 4);
      const copy = s.nodes.find((n) => n.sel);
      const original = s.nodes.find((n) => n.id === firstId);
      assert('复制产生新 id 并选中副本', copy && copy.id !== firstId);
      assertEq('副本偏移 +24 / +24', [copy.x - original.x, copy.y - original.y], [24, 24]);
      assert('副本位于原节点上层', copy.z > original.z);
      assertEq('副本保留文字与样式', [copy.title, copy.body, copy.w, copy.h, copy.style.background], [original.title, original.body, original.w, original.h, original.style.background]);
      assertEq('复制后历史记录', s.past[s.past.length - 1], '复制节点');

      await page.locator('.inspector .btn-row-2 button', { hasText: '删除' }).click();
      await h.sleep(320);
      s = await h.state();
      assertEq('删除副本后剩 3 个节点', s.nodes.length, 3);
      assertEq('删除产生历史记录', s.past[s.past.length - 1], '删除选中对象');
      assertEq('删除后无选中节点，面板回到画布设置', await h.inspectorTitle(), '画布设置');

      await page.keyboard.press('Control+z');
      await h.sleep(320);
      s = await h.state();
      assertEq('撤销删除恢复 4 个节点', s.nodes.length, 4);
      await page.keyboard.press('Control+z');
      await h.sleep(320);
      s = await h.state();
      assertEq('撤销复制回到 3 个节点', s.nodes.length, 3);
      assert('撤销后原卡片仍存在', s.nodes.some((n) => n.id === firstId));

      await h.clickNode(secondId);
      assertEq('单击第二张选中', (await h.state()).nodes.filter((n) => n.sel).map((n) => n.title), ['第二张']);
      await page.keyboard.press('Escape');
      await h.sleep(250);
      s = await h.state();
      assertEq('Escape 取消选中', s.nodes.filter((n) => n.sel).length, 0);
      assertEq('取消选中后显示画布设置', await h.inspectorTitle(), '画布设置');
      assertEq('图层列表显示全部 3 个节点', await page.locator('.layer-item').count(), 3);
      assertEq('撤销复制后保留 3 张卡片', s.nodes.map((n) => n.title), ['核心主题·改', '第三张', '第二张']);
    });

    await step('无页面错误', async () => {
      assertEq('渲染进程未产生错误', errors, []);
    });
  } finally {
    await app.close();
  }
}

function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return `rgb(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255})`;
}
