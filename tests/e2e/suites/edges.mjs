// Suite 2: 连接线创建、16 种关系语义、名称/标签编辑、线条样式、重连、防重复、删除清理与几何跟随。
import {
  attach,
  assert,
  assertEq,
  assertIncludes,
  byTitle,
  createEnv,
  launchApp,
  step,
  assertNear,
} from '../lib.mjs';

export const title = 'Suite 2 · 连接线与关系语义';

const RELATION_LABELS = [
  '从属关系', '包含关系', '并列关系', '组成关系', '因果关系', '推导关系', '对比关系', '关联关系',
  '举例说明', '解释说明', '支持论据', '反驳关系', '前置条件', '时间顺序', '引用关系', '自定义关系',
];
const DEFAULT_STYLE = { path: 'bezier', lineStyle: 'solid', arrow: 'end', color: '#64748B', width: 2, labelBg: '#FFFFFF', labelColor: '#334155' };

export async function run() {
  const env = createEnv('edges');
  const { app, page, errors } = await launchApp(env);
  const h = attach(page);
  const ids = {};
  let edgeId = '';
  let styleAfterEdits = null;

  const edgeDom = (id) =>
    page.evaluate((id) => {
      const g = document.querySelector(`.react-flow__edge[data-id="${CSS.escape(id)}"]`);
      if (!g) return null;
      const p = g.querySelector('.react-flow__edge-path');
      const cs = getComputedStyle(p);
      const label = document.querySelector('.edge-label');
      return {
        d: p.getAttribute('d'),
        stroke: cs.stroke,
        strokeWidth: cs.strokeWidth,
        dasharray: cs.strokeDasharray,
        linecap: cs.getPropertyValue('stroke-linecap'),
        markerEnd: p.getAttribute('marker-end'),
        markerStart: p.getAttribute('marker-start'),
        labelText: label?.querySelector('.edge-label-text')?.textContent ?? null,
        labelBg: label ? getComputedStyle(label).backgroundColor : null,
        labelColor: label ? getComputedStyle(label).color : null,
        labelCount: document.querySelectorAll('.edge-label').length,
      };
    }, id);

  const seg = (group, text) => page.locator(`.inspector [role="group"][aria-label="${group}"] button`, { hasText: text });
  const relationSelect = () => page.locator('.inspector select[aria-label="关系类型"]');
  const nameInput = () => page.locator('.inspector .stack-field input[type="text"]');
  const labelSwitch = () => page.locator('.inspector label.toggle-field', { hasText: '显示关系名称' }).locator('button[role="switch"]');

  try {
    await step('准备 3 张卡片 A / B / C', async () => {
      await h.addCard(220, 180, 'A', '起点');
      await h.addCard(620, 160, 'B', '中间');
      await h.addCard(620, 480, 'C', '终点');
      const s = await h.state();
      assertEq('共 3 张卡片', s.nodes.length, 3);
      for (const [name, x, y] of [['A', 100, 72], ['B', 500, 52], ['C', 500, 372]]) {
        const n = byTitle(s, name);
        assert(`${name} 卡片存在`, Boolean(n));
        ids[name] = n.id;
        assertEq(`${name} 位置`, [n.x, n.y], [x, y]);
      }
      assertEq('初始没有连接线', s.edges.length, 0);
    });

    await step('从锚点拖出连接线 A→B（右侧 → 左侧）', async () => {
      await h.connect(ids.A, 'right', ids.B, 'left');
      const s = await h.state();
      assertEq('生成 1 条连接线', s.edges.length, 1);
      const e = s.edges[0];
      edgeId = e.id;
      assertEq('连接线端点 A.right → B.left', [e.source, e.sh, e.target, e.th], [ids.A, 'right', ids.B, 'left']);
      assertEq('默认关系语义为关联关系', e.relation, { type: 'association', name: '关联关系', showLabel: true });
      assertEq('默认线条样式', e.style, DEFAULT_STYLE);
      assert('新连接线自动选中', e.sel);
      assertEq('所有节点取消选中', s.nodes.filter((n) => n.sel).length, 0);
      assertEq('历史记录为创建连接线', s.past[s.past.length - 1], '创建连接线');
      assertEq('属性面板显示连接线', await h.inspectorTitle(), '连接线');
      assertEq('属性面板副标题为关系名称', await h.inspectorSub(), '关联关系');

      const dom = await edgeDom(edgeId);
      assert('画布存在连接线路径', Boolean(dom?.d));
      assertEq('路径为默认贝塞尔曲线', dom.d.includes('C'), true);
      assertEq('默认线条颜色', dom.stroke, 'rgb(100, 116, 139)');
      assertEq('默认线条粗细 2px', dom.strokeWidth, '2px');
      assertEq('默认实线无虚线', dom.dasharray, 'none');
      assert('默认单向箭头（仅终点 marker）', Boolean(dom.markerEnd?.includes('ms-arrow-end-')) && dom.markerStart === null);
      assertEq('默认显示关系名称标签', dom.labelText, '关联关系');
      assertEq('默认标签背景为白色', dom.labelBg, 'rgb(255, 255, 255)');
    });

    await step('关系语义：16 种关系类型（2 个分组）且默认样式独立', async () => {
      const sel = relationSelect();
      assertEq('关系类型下拉共 16 项', await sel.locator('option').allInnerTexts(), RELATION_LABELS);
      assertEq('关系类型分为逻辑关系 / 补充关系两组', await sel.locator('optgroup').evaluateAll((els) => els.map((el) => el.label)), ['逻辑关系', '补充关系']);
      assertEq('逻辑关系 8 项', await sel.locator('optgroup').nth(0).locator('option').count(), 8);
      assertEq('补充关系 8 项', await sel.locator('optgroup').nth(1).locator('option').count(), 8);
      assertEq('当前选中 association', await sel.inputValue(), 'association');
      assertIncludes('显示关系类型说明', await page.locator('.inspector .field-hint').first().innerText(), 'A 与 B 相关');

      // 逐个切换全部 16 种类型，验证关系名随预设变化而样式保持不变
      const values = ['subordinate', 'inclusion', 'parallel', 'composition', 'causality', 'derivation', 'contrast', 'association', 'example', 'explanation', 'evidence', 'rebuttal', 'precondition', 'sequence', 'citation', 'custom'];
      for (let i = 0; i < values.length; i++) {
        await sel.selectOption(values[i]);
        await h.sleep(140);
        const e = (await h.state()).edges[0];
        assertEq(`切换到 ${values[i]}：类型与预设名称`, [e.relation.type, e.relation.name], [values[i], RELATION_LABELS[i]]);
      }
      // 停在因果关系
      await sel.selectOption('causality');
      await h.sleep(220);
      let s = await h.state();
      let e = s.edges[0];
      assertEq('选择因果关系', e.relation, { type: 'causality', name: '因果关系', showLabel: true });
      assertEq('修改关系类型不改变线条样式', e.style, DEFAULT_STYLE);
      assertEq('属性面板副标题同步为因果关系', await h.inspectorSub(), '因果关系');
      assertIncludes('因果关系说明文字', await page.locator('.inspector .field-hint').first().innerText(), 'A 导致 B');
      assertEq('画布标签文字同步', (await edgeDom(edgeId)).labelText, '因果关系');
    });

    await step('编辑关系名称：实时写入、失焦回退、合并撤销/重做', async () => {
      const input = nameInput();
      assertEq('关系名称输入框初值', await input.inputValue(), '因果关系');
      await input.fill('因为…所以…');
      await h.sleep(140);
      let s = await h.state();
      assertEq('关系名称实时写入 store', s.edges[0].relation.name, '因为…所以…');
      assertEq('关系名称实时显示在画布', (await edgeDom(edgeId)).labelText, '因为…所以…');
      assertEq('属性面板副标题实时更新', await h.inspectorSub(), '因为…所以…');
      await input.press('Tab');
      await h.sleep(150);

      // 撤销 / 重做（此时焦点不在输入框）
      await page.keyboard.press('Control+z');
      await h.sleep(300);
      s = await h.state();
      assertEq('撤销恢复关系名称', s.edges[0].relation.name, '因果关系');
      assertEq('撤销不改变关系类型', s.edges[0].relation.type, 'causality');
      await page.keyboard.press('Control+y');
      await h.sleep(300);
      s = await h.state();
      assertEq('重做恢复关系名称', s.edges[0].relation.name, '因为…所以…');

      // 撤销/重做后重新选中连接线（历史快照只保留节点选中态）
      await h.clickEdge(edgeId, 0.3);
      assertEq('重新点击选中连接线', await h.inspectorTitle(), '连接线');
      assertEq('点击选中后标签文字保持', (await edgeDom(edgeId)).labelText, '因为…所以…');

      await nameInput().fill('');
      await nameInput().press('Tab');
      await h.sleep(250);
      s = await h.state();
      assertEq('清空名称失焦后回退为关系类型预设名', s.edges[0].relation.name, '因果关系');
      assertEq('回退后标签文字', (await edgeDom(edgeId)).labelText, '因果关系');

      await nameInput().fill('导致');
      await nameInput().press('Tab');
      await h.sleep(250);
      s = await h.state();
      assertEq('自定义关系名称生效', s.edges[0].relation, { type: 'causality', name: '导致', showLabel: true });
      assertEq('自定义关系名称标签', (await edgeDom(edgeId)).labelText, '导致');
    });

    await step('显示/隐藏关系名称', async () => {
      await labelSwitch().click();
      await h.sleep(220);
      let s = await h.state();
      assertEq('关闭显示关系名称', s.edges[0].relation.showLabel, false);
      assertEq('关闭后标签从画布消失', await page.locator('.edge-label').count(), 0);
      assert('开关 aria-checked=false', (await labelSwitch().getAttribute('aria-checked')) === 'false');
      await labelSwitch().click();
      await h.sleep(220);
      s = await h.state();
      assertEq('重新显示关系名称', s.edges[0].relation.showLabel, true);
      assertEq('重新显示后标签恢复', (await edgeDom(edgeId)).labelCount, 1);
      assertEq('标签文字保持', (await edgeDom(edgeId)).labelText, '导致');
    });

    await step('线条外观：路径（直线/折线/曲线）、线型、箭头', async () => {
      const base = await edgeDom(edgeId);
      // 线条路径
      await seg('线条路径', '直线').click();
      await h.sleep(240);
      assertEq('切换到直线', (await h.state()).edges[0].style.path, 'straight');
      let d = await edgeDom(edgeId);
      assert('直线路径 d 不含曲线指令 C', !d.d.includes('C') && d.d.includes('L'));
      assert('直线路径与贝塞尔不同', d.d !== base.d);

      await seg('线条路径', '折线').click();
      await h.sleep(240);
      assertEq('切换到折线', (await h.state()).edges[0].style.path, 'step');
      const dStep = (await edgeDom(edgeId)).d;
      assert('折线路径与直线/曲线均不同', dStep !== base.d && dStep !== d.d && dStep.includes('L'));

      await seg('线条路径', '曲线').click();
      await h.sleep(240);
      assertEq('切换回曲线', (await h.state()).edges[0].style.path, 'bezier');
      assertEq('恢复曲线后路径与初始一致', (await edgeDom(edgeId)).d, base.d);
      assertEq('分段按钮保留选中态', await seg('线条路径', '曲线').getAttribute('aria-pressed'), 'true');

      // 线条类型
      await seg('线条类型', '虚线').click();
      await h.sleep(240);
      assertEq('切换到虚线', (await h.state()).edges[0].style.lineStyle, 'dashed');
      let dom = await edgeDom(edgeId);
      assert('虚线产生 dasharray', dom.dasharray !== 'none' && dom.dasharray.length > 0);
      await seg('线条类型', '点线').click();
      await h.sleep(240);
      assertEq('切换到点线', (await h.state()).edges[0].style.lineStyle, 'dotted');
      dom = await edgeDom(edgeId);
      assert('点线产生 dasharray', dom.dasharray !== 'none' && dom.dasharray.length > 0);
      assertEq('点线使用圆头线帽', dom.linecap, 'round');
      await seg('线条类型', '实线').click();
      await h.sleep(240);
      assertEq('恢复实线', (await h.state()).edges[0].style.lineStyle, 'solid');
      dom = await edgeDom(edgeId);
      assertEq('实线无 dasharray', dom.dasharray, 'none');
      assertEq('实线线帽为 butt', dom.linecap, 'butt');

      // 箭头
      await seg('箭头类型', '双向').click();
      await h.sleep(240);
      assertEq('切换到双向箭头', (await h.state()).edges[0].style.arrow, 'both');
      dom = await edgeDom(edgeId);
      assert('双向箭头同时具备起点与终点 marker', Boolean(dom.markerStart?.includes('ms-arrow-start-')) && Boolean(dom.markerEnd?.includes('ms-arrow-end-')));
      await seg('箭头类型', '无箭头').click();
      await h.sleep(240);
      assertEq('切换到无箭头', (await h.state()).edges[0].style.arrow, 'none');
      dom = await edgeDom(edgeId);
      assertEq('无箭头时没有 marker', [dom.markerStart, dom.markerEnd], [null, null]);
      await seg('箭头类型', '单向').click();
      await h.sleep(240);
      assertEq('切换回单向箭头', (await h.state()).edges[0].style.arrow, 'end');
      dom = await edgeDom(edgeId);
      assert('单向箭头仅终点 marker', dom.markerStart === null && Boolean(dom.markerEnd?.includes('ms-arrow-end-')));
      await seg('箭头类型', '双向').click();
      await h.sleep(240);
    });

    await step('线条颜色、粗细、标签配色；语义与样式互不影响；重置样式', async () => {
      await h.swatch('线条颜色 #DC2626');
      let e = (await h.state()).edges[0];
      assertEq('线条颜色写入', e.style.color, '#DC2626');
      assertEq('线条颜色 DOM 生效', (await edgeDom(edgeId)).stroke, 'rgb(220, 38, 38)');

      await h.setRange(page.locator('.inspector input[aria-label="线条粗细"]'), 5);
      e = (await h.state()).edges[0];
      assertEq('线条粗细写入 5', e.style.width, 5);
      assertEq('线条粗细 DOM 生效', (await edgeDom(edgeId)).strokeWidth, '5px');

      await h.swatch('标签背景颜色 #FEF3C7');
      e = (await h.state()).edges[0];
      assertEq('标签背景颜色写入', e.style.labelBg, '#FEF3C7');
      assertEq('标签背景 DOM 生效', (await edgeDom(edgeId)).labelBg, 'rgb(254, 243, 199)');

      await h.swatch('标签文字颜色 #BE123C');
      e = (await h.state()).edges[0];
      assertEq('标签文字颜色写入', e.style.labelColor, '#BE123C');
      assertEq('标签文字颜色 DOM 生效', (await edgeDom(edgeId)).labelColor, 'rgb(190, 18, 60)');

      styleAfterEdits = { path: 'bezier', lineStyle: 'solid', arrow: 'both', color: '#DC2626', width: 5, labelBg: '#FEF3C7', labelColor: '#BE123C' };
      assertEq('样式编辑后的完整样式', e.style, styleAfterEdits);
      assertEq('样式编辑不影响关系语义', e.relation, { type: 'causality', name: '导致', showLabel: true });

      // 修改关系类型 → 语义更新，样式保持
      await relationSelect().selectOption('precondition');
      await h.sleep(260);
      e = (await h.state()).edges[0];
      assertEq('修改关系类型后语义更新并自动带入预设名', e.relation, { type: 'precondition', name: '前置条件', showLabel: true });
      assertEq('修改关系类型不改变已自定义的线条样式', e.style, styleAfterEdits);
      assertEq('标签显示新的关系名称', (await edgeDom(edgeId)).labelText, '前置条件');

      await page.keyboard.press('Control+z');
      await h.sleep(320);
      e = (await h.state()).edges[0];
      assertEq('撤销恢复原关系语义（含自定义名称）', e.relation, { type: 'causality', name: '导致', showLabel: true });
      assertEq('撤销关系类型后样式仍保持', e.style, styleAfterEdits);

      await h.clickEdge(edgeId, 0.3);
      assertEq('重新选中连接线', await h.inspectorTitle(), '连接线');
      await page.locator('.inspector button', { hasText: '重置样式' }).click();
      await h.sleep(280);
      e = (await h.state()).edges[0];
      assertEq('重置样式恢复默认线条样式', e.style, DEFAULT_STYLE);
      assertEq('重置样式不影响关系语义', e.relation, { type: 'causality', name: '导致', showLabel: true });
      const dom = await edgeDom(edgeId);
      assertEq('重置后 DOM 线条颜色/粗细', [dom.stroke, dom.strokeWidth], ['rgb(100, 116, 139)', '2px']);
      assert('重置后仅保留终点箭头', dom.markerStart === null && Boolean(dom.markerEnd));
      assertEq('重置后标签背景恢复白色', dom.labelBg, 'rgb(255, 255, 255)');

      // 样式修改同样不改变语义
      await seg('线条路径', '折线').click();
      await h.sleep(220);
      e = (await h.state()).edges[0];
      assertEq('修改样式后语义保持', e.relation, { type: 'causality', name: '导致', showLabel: true });
      assertEq('折线路径写入', e.style.path, 'step');
      await seg('线条路径', '曲线').click();
      await h.sleep(220);
    });

    await step('双击标签快速改名（Enter 提交 / Esc 取消）', async () => {
      const label = page.locator('.edge-label');
      await label.dblclick();
      await h.sleep(300);
      let s = await h.state();
      assertEq('双击标签进入编辑态', s.editingEdgeId, edgeId);
      const input = page.locator('.edge-label-input');
      assertEq('内联输入框初始值', await input.inputValue(), '导致');
      assert('内联输入框自动聚焦并全选', await page.evaluate(() => document.activeElement?.classList.contains('edge-label-input') && document.activeElement.selectionStart === 0 && document.activeElement.selectionEnd === document.activeElement.value.length));
      await page.keyboard.type('导致问题');
      await page.keyboard.press('Enter');
      await h.sleep(320);
      s = await h.state();
      assertEq('Enter 提交内联改名', s.edges[0].relation.name, '导致问题');
      assertEq('提交后退出编辑态', s.editingEdgeId, null);
      assertEq('标签文字更新', (await edgeDom(edgeId)).labelText, '导致问题');
      assertEq('内联改名生成历史记录', s.past[s.past.length - 1], '修改关系名称');

      await label.dblclick();
      await h.sleep(280);
      await page.keyboard.type('不会保存');
      await page.keyboard.press('Escape');
      await h.sleep(280);
      s = await h.state();
      assertEq('Esc 取消内联改名', s.edges[0].relation.name, '导致问题');
      assertEq('Esc 后退出编辑态', s.editingEdgeId, null);
      assertEq('取消后标签文字未变', (await edgeDom(edgeId)).labelText, '导致问题');
    });

    await step('双击连接线编辑名称（标签隐藏时自动显示标签）', async () => {
      // 选中连接线并隐藏标签
      await h.clickEdge(edgeId, 0.3);
      await labelSwitch().click();
      await h.sleep(240);
      assertEq('标签已隐藏', await page.locator('.edge-label').count(), 0);

      let p = await h.edgePoint(edgeId, 0.3);
      await page.mouse.dblclick(p.x, p.y);
      await h.sleep(320);
      let s = await h.state();
      assertEq('双击连接线自动开启标签显示', s.edges[0].relation.showLabel, true);
      assertEq('双击连接线进入名称编辑', s.editingEdgeId, edgeId);
      assertEq('标签自动出现并可编辑', await page.locator('.edge-label-input').inputValue(), '导致问题');
      await page.keyboard.type('触发');
      await page.keyboard.press('Enter');
      await h.sleep(320);
      s = await h.state();
      assertEq('双击连接线改名成功', s.edges[0].relation.name, '触发');
      assertEq('新名称显示在标签', (await edgeDom(edgeId)).labelText, '触发');
    });

    await step('拖动端点重连：终点与起点均可修改，非法重连保持不变', async () => {
      await h.clickEdge(edgeId, 0.3);
      assertEq('连接线处于选中态', await h.inspectorTitle(), '连接线');
      const updaters = await page.locator('.react-flow__edgeupdater').count();
      assertEq('选中后出现两个重连端点', updaters, 2);

      // 终点 B.left → C.left
      await h.reconnectEdge(edgeId, 'target', ids.C, 'left');
      let s = await h.state();
      let e = s.edges[0];
      assertEq('重连终点后 A.right → C.left', [e.source, e.sh, e.target, e.th], [ids.A, 'right', ids.C, 'left']);
      assertEq('重连生成历史记录', s.past[s.past.length - 1], '修改连接线端点');
      assertEq('重连后仍是同一条连接线', s.edges.length, 1);

      // 起点 A.right → B.bottom
      await h.clickEdge(edgeId, 0.35);
      await h.reconnectEdge(edgeId, 'source', ids.B, 'bottom');
      s = await h.state();
      e = s.edges[0];
      assertEq('重连起点后 B.bottom → C.left', [e.source, e.sh, e.target, e.th], [ids.B, 'bottom', ids.C, 'left']);
      assertEq('重连不改关系语义', e.relation, { type: 'causality', name: '触发', showLabel: true });

      // 非法重连：把终点拖到起点所在节点 B 自己的锚点上（自连接）
      await h.clickEdge(edgeId, 0.35);
      await h.reconnectEdge(edgeId, 'target', ids.B, 'left');
      s = await h.state();
      e = s.edges[0];
      assertEq('非法重连（自连接）不改变端点', [e.source, e.sh, e.target, e.th], [ids.B, 'bottom', ids.C, 'left']);
      assertEq('非法重连不产生新连接线', s.edges.length, 1);
    });

    let e2 = '';
    let e3 = '';
    let e4 = '';
    await step('防重复连接、反向连接、禁止自连接、连接工具建线', async () => {
      const before = (await h.state()).edges.map((e) => e.id);
      // 新建 A.right → B.left
      await h.connect(ids.A, 'right', ids.B, 'left');
      let s = await h.state();
      assertEq('新建连接后共 2 条', s.edges.length, 2);
      const created = s.edges.find((e) => !before.includes(e.id));
      e2 = created.id;
      assertEq('新连接 A.right → B.left', [created.source, created.sh, created.target, created.th], [ids.A, 'right', ids.B, 'left']);
      assertEq('新连接为默认关联关系与默认样式', [created.relation, created.style], [{ type: 'association', name: '关联关系', showLabel: true }, DEFAULT_STYLE]);
      assert('新连接处于选中态', created.sel);

      // 完全相同的锚点 → 重复连接被拒绝
      await h.connect(ids.A, 'right', ids.B, 'left');
      s = await h.state();
      assertEq('相同锚点重复连接被拒绝', s.edges.length, 2);
      assert('被拒绝后没有新增连接线', s.edges.some((e) => e.id === e2));

      // 反向连接（B.left → A.right）允许，属于不同方向/锚点对
      await h.connect(ids.B, 'left', ids.A, 'right');
      s = await h.state();
      assertEq('反向连接允许，共 3 条', s.edges.length, 3);
      const reverse = s.edges.find((e) => !before.includes(e.id) && e.id !== e2);
      e3 = reverse.id;
      assertEq('反向连接 B.left → A.right', [reverse.source, reverse.sh, reverse.target, reverse.th], [ids.B, 'left', ids.A, 'right']);

      // 自连接被拒绝：A.right → A.left
      await h.connect(ids.A, 'right', ids.A, 'left');
      s = await h.state();
      assertEq('同一节点自连接被拒绝', s.edges.length, 3);

      // 连接工具：按 C 切换工具，拖出 A.bottom → C.top 后自动回到选择工具
      await page.keyboard.press('c');
      await h.sleep(200);
      assertEq('按 C 切换到连接工具', (await h.state()).tool, 'connect');
      await h.connect(ids.A, 'bottom', ids.C, 'top');
      s = await h.state();
      assertEq('连接工具建线后共 4 条', s.edges.length, 4);
      const toolEdge = s.edges.find((e) => !before.includes(e.id) && e.id !== e2 && e.id !== e3);
      e4 = toolEdge.id;
      assertEq('连接工具新线 A.bottom → C.top', [toolEdge.source, toolEdge.sh, toolEdge.target, toolEdge.th], [ids.A, 'bottom', ids.C, 'top']);
      assertEq('连接完成后工具回到选择', s.tool, 'select');
    });

    await step('删除节点级联清理相连的连接线，撤销完整恢复', async () => {
      const allIds = (await h.state()).edges.map((e) => e.id).sort();
      assertEq('删除前共 4 条连接线', allIds.length, 4);
      assert('删除前存在四条目标线', [edgeId, e2, e3, e4].every((id) => allIds.includes(id)));

      await h.clickNode(ids.B, 0.2, 0.25);
      assertEq('选中节点 B', (await h.state()).nodes.filter((n) => n.sel).map((n) => n.id), [ids.B]);
      await page.keyboard.press('Delete');
      await h.sleep(350);
      let s = await h.state();
      assertEq('删除 B 后剩 2 个节点', s.nodes.map((n) => n.id).sort(), [ids.A, ids.C].sort());
      assertEq('与 B 相连的 3 条连接线被级联删除，仅剩 A→C', s.edges.map((e) => e.id), [e4]);
      assertEq('删除历史记录', s.past[s.past.length - 1], '删除选中对象');
      assertEq('删除后显示画布设置', await h.inspectorTitle(), '画布设置');

      await page.keyboard.press('Control+z');
      await h.sleep(350);
      s = await h.state();
      assertEq('撤销恢复被删除的节点 B', s.nodes.length, 3);
      assertEq('撤销完整恢复 4 条连接线', s.edges.map((e) => e.id).sort(), allIds);
      assertEq('撤销后恢复的 B 内容完整', byTitle(s, 'B')?.title, 'B');
      assertEq('撤销后不保留已删除节点的选中态，回到画布设置', await h.inspectorTitle(), '画布设置');
    });

    await step('删除单条连接线：属性面板按钮与 Delete 键，均可撤销', async () => {
      // 属性面板删除 A.bottom → C.top
      await h.clickEdge(e4, 0.4);
      let s = await h.state();
      assertEq('点击选中 A→C 连接线', s.edges.filter((e) => e.sel).map((e) => e.id), [e4]);
      assertEq('属性面板显示连接线', await h.inspectorTitle(), '连接线');
      await page.locator('.inspector button', { hasText: '删除这条连接线' }).click();
      await h.sleep(320);
      s = await h.state();
      assertEq('删除后剩 3 条连接线', s.edges.length, 3);
      assert('目标连接线已删除', !s.edges.some((e) => e.id === e4));
      assertEq('节点不受影响', s.nodes.length, 3);
      await page.keyboard.press('Control+z');
      await h.sleep(320);
      s = await h.state();
      assertEq('撤销恢复被删除的连接线', s.edges.length, 4);
      assert('恢复的连接线 id 不变', s.edges.some((e) => e.id === e4));

      // 键盘 Delete 删除选中的连接线（重叠的 A↔B 两条线中命中上层的那一条）
      await h.clickEdge(e2, 0.3);
      s = await h.state();
      const selEdge = s.edges.find((e) => e.sel);
      assert('点击后有一条连接线被选中', Boolean(selEdge));
      assert('被选中的是 A↔B 之间的某一条', [e2, e3].includes(selEdge.id));
      await page.keyboard.press('Delete');
      await h.sleep(320);
      s = await h.state();
      assertEq('Delete 删除选中连接线后剩 3 条', s.edges.length, 3);
      assert('被选中的连接线已删除', !s.edges.some((e) => e.id === selEdge.id));
      assertEq('节点未被删除', s.nodes.length, 3);
      await page.keyboard.press('Control+z');
      await h.sleep(320);
      s = await h.state();
      assertEq('撤销 Delete 恢复 4 条连接线', s.edges.map((e) => e.id).sort(), [edgeId, e2, e3, e4].sort());
    });

    await step('移动节点时连接线几何实时跟随，撤销恢复', async () => {
      const before = await edgeDom(e4);
      const c0 = byTitle(await h.state(), 'C');
      const b = await h.nodeBox(ids.C);
      // 从卡片左上区域（避开四个锚点）拖动
      await h.drag(b.x + 45, b.y + 28, b.x + 45 + 80, b.y + 28 + 50);
      let s = await h.state();
      let c = s.nodes.find((n) => n.id === ids.C);
      assertNear('C 按拖动距离移动 (+80, +50) 且未触发吸附', c.x - c0.x, 80, 1.5);
      assertNear('C 纵向移动 +50', c.y - c0.y, 50, 1.5);
      assertEq('C 成为唯一选中节点', s.nodes.filter((n) => n.sel).map((n) => n.id), [ids.C]);
      const moved = await edgeDom(e4);
      assert('连接线路径随节点移动而变化', moved.d !== before.d);
      assertEq('移动不改变连接关系', s.edges.find((e) => e.id === e4).target, ids.C);

      await page.keyboard.press('Control+z');
      await h.sleep(350);
      s = await h.state();
      c = s.nodes.find((n) => n.id === ids.C);
      assertEq('撤销恢复 C 的位置', [c.x, c.y], [c0.x, c0.y]);
      assertEq('撤销后连接线路径恢复', (await edgeDom(e4)).d, before.d);
      assertEq('撤销移动保留 C 的选中态', s.nodes.filter((n) => n.sel).map((n) => n.id), [ids.C]);
    });

    await step('无页面错误', async () => {
      assertEq('渲染进程未产生错误', errors, []);
    });
  } finally {
    await app.close();
  }
}
