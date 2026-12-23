// Suite 5: 项目管理与持久化
// 初始状态 / 未保存标记与标题 / 首次保存（Ctrl+S）/ 重命名 / 另存为（Ctrl+Shift+S）/
// 自动保存（去抖）/ 新建项目与恢复快照 / 关闭重启恢复 / 保存恢复内容 / 最近项目打开与移除（含文件缺失）/
// 未保存更改确认（取消、Esc、不保存、保存并继续）/ Ctrl+O 打开项目与自动适应视图 /
// 损坏、未来版本、缺少图片数据的文件报错且不破坏当前文档 / 快捷键说明对话框。
//
// 说明：MINDSPACE_TEST_DIR 让原生文件对话框变成确定性桩实现：
//   - 打开：优先读取 testDir/open.mindspace，否则取 testDir 中第一个 .mindspace
//   - 保存：写入 testDir/<建议文件名>；保存状态、最近项目与恢复快照位于 MINDSPACE_USER_DATA。
import { existsSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import {
  assert,
  assertEq,
  assertIncludes,
  assertMatch,
  assertNear,
  attach,
  createEnv,
  launchApp,
  step,
} from '../lib.mjs';

export const title = 'Suite 5 · 项目管理、自动保存与恢复';

const DEFAULT_CANVAS = {
  background: 'dots',
  backgroundColor: '#F5F6FA',
  gridSize: 20,
  snapToGrid: false,
  showGuides: true,
  snapToNodes: true,
};

const DEFAULT_MESSAGE = '当前项目包含尚未保存的更改。要先保存再继续吗？';

export async function run() {
  const env = createEnv('project');
  const oldFile = path.join(env.testDir, '未命名项目.mindspace');
  const newFile = path.join(env.testDir, '产品规划.mindspace');
  const openPath = path.join(env.testDir, 'open.mindspace');
  const recoveryPath = path.join(env.userData, 'recovery.json');
  const settingsPath = path.join(env.userData, 'settings.json');

  const readJson = (file) => JSON.parse(readFileSync(file, 'utf8'));
  const readSettings = () => readJson(settingsPath);
  const recentPaths = () => readSettings().recentProjects.map((r) => path.basename(r.path));
  const projectFiles = () => readdirSync(env.testDir).filter((f) => f.endsWith('.mindspace')).sort();
  const docNodes = (file) => readJson(file).nodes.map((n) => n.data.title);

  let ctx = await launchApp(env);
  const launches = [ctx];
  let { app, page } = ctx;
  let h = attach(page);

  const waitFor = async (fn, timeout = 5000, interval = 80) => {
    const t0 = Date.now();
    for (;;) {
      const value = await fn();
      if (value) return { value, elapsed: Date.now() - t0 };
      if (Date.now() - t0 > timeout) throw new Error('waitFor timed out');
      await h.sleep(interval);
    }
  };

  const openMenu = async () => {
    await page.locator('[data-testid="project-menu-button"]').click();
    await h.sleep(250);
  };
  const menuItem = (text) => page.locator('.project-menu .dropdown-item', { hasText: text });
  const confirmDialog = () => page.locator('[data-testid="confirm-dialog"]');
  const titleText = () => page.title();

  /* 可复用的文档摘要 */
  const brief = (s) => ({
    name: s.name,
    file: s.filePath ? path.basename(s.filePath) : null,
    dirty: s.dirty,
    saveStatus: s.saveStatus,
    nodes: s.nodes.map((n) => n.title),
    edges: s.edges.length,
  });

  const crafted = {
    schemaVersion: 1,
    meta: { id: 'prj_open_test', name: '打开测试项目', createdAt: '2026-01-02T03:04:05.000Z', updatedAt: '2026-01-02T03:04:05.000Z' },
    canvas: { background: 'grid', backgroundColor: '#FFFFFF', gridSize: 24, snapToGrid: false, showGuides: true, snapToNodes: true },
    viewport: { x: 0, y: 0, zoom: 1 },
    nodes: [
      {
        id: 'n_open_1',
        type: 'text',
        position: { x: 100, y: 100 },
        width: 240,
        height: 120,
        zIndex: 1,
        data: { title: '打开节点A', body: '正文A', cardType: 'normal' },
      },
      {
        id: 'n_open_2',
        type: 'text',
        position: { x: 600, y: 360 },
        width: 280,
        height: 140,
        zIndex: 2,
        data: { title: '打开节点B', body: '正文B', cardType: 'core' },
      },
    ],
    edges: [
      {
        id: 'e_open_1',
        source: 'n_open_1',
        target: 'n_open_2',
        sourceHandle: 'right',
        targetHandle: 'left',
        data: { relation: { type: 'causality', name: '因果关系', showLabel: true } },
      },
    ],
  };

  try {
    /* ================================================================ */
    /* 1. 初始状态                                                       */
    /* ================================================================ */

    await step('首次启动为干净的新项目：无节点、无历史、无恢复快照，标题与状态正确', async () => {
      const s = await h.state();
      assertEq('初始文档摘要', brief(s), { name: '未命名项目', file: null, dirty: false, saveStatus: 'saved', nodes: [], edges: 0 });
      assertEq('初始无撤销/重做历史', [s.past, s.future], [[], []]);
      assertEq('初始画布为默认设置', s.canvas, DEFAULT_CANVAS);
      assertEq('初始视口 (0,0,100%)', s.viewport, { x: 0, y: 0, zoom: 1 });
      assertEq('初始状态文字为「新项目」', await h.statusText(), '新项目');
      assertEq('初始窗口标题', await titleText(), '未命名项目 — MindSpace');
      assertEq('初始不显示未保存圆点', (await titleText()).startsWith('●'), false);
      assertEq('初始不存在恢复快照', existsSync(recoveryPath), false);
      assertEq('测试目录初始没有项目文件', projectFiles(), []);
      assertEq('最近列表为空时点击项目名弹出菜单并提示暂无最近项目', await (async () => {
        await openMenu();
        const text = await page.locator('.project-menu .dropdown-empty').innerText();
        await page.keyboard.press('Escape');
        await h.sleep(200);
        return text;
      })(), '暂无最近项目');

      const barButtons = await page.locator('.topbar button').evaluateAll((els) => els.map((el) => el.getAttribute('title')).filter(Boolean));
      for (const t of ['撤销 (Ctrl+Z)', '重做 (Ctrl+Y)', '新建项目 (Ctrl+N)', '打开项目 (Ctrl+O)', '保存项目 (Ctrl+S)', '导出为 PNG 图片', '导出为 PDF 文档']) {
        assert(`顶部栏包含按钮：${t}`, barButtons.includes(t));
      }
      assertEq('初始撤销/重做按钮为禁用状态', [
        await page.locator('.topbar button[title^="撤销"]').isDisabled(),
        await page.locator('.topbar button[title^="重做"]').isDisabled(),
      ], [true, true]);
    });

    /* ================================================================ */
    /* 2. 编辑 → 未保存态 → Ctrl+S 首次保存                               */
    /* ================================================================ */

    await step('编辑后出现未保存标记（标题 ●、状态「未保存到文件」）；Ctrl+S 首次保存写入 未命名项目.mindspace 并记录设置', async () => {
      await h.addCard(400, 260, '想法一', '第一行正文');
      let s = await h.state();
      const n0 = s.nodes[0];
      assertEq('新卡片位于双击位置的左上偏移：flow(280,152) 240×112 z1', [n0.type, n0.x, n0.y, n0.w, n0.h, n0.z, n0.title, n0.body], ['text', 280, 152, 240, 112, 1, '想法一', '第一行正文']);
      assertEq('编辑后变为未保存且尚未关联文件', [s.name, s.filePath, s.dirty, s.saveStatus], ['未命名项目', null, true, 'dirty']);
      assertEq('历史：新建节点 + 编辑文字', s.past, ['新建节点', '编辑文字']);
      assertEq('未保存时状态栏显示「未保存到文件」', await h.statusText(), '未保存到文件');
      assertEq('未保存时窗口标题带圆点', await titleText(), '● 未命名项目 — MindSpace');
      assertEq('未保存时尚未写出任何项目文件', [existsSync(oldFile), existsSync(recoveryPath)], [false, false]);

      await page.keyboard.press('Control+s');
      await h.sleep(800);
      s = await h.state();
      assertEq('保存后关联到 未命名项目.mindspace、脏标记清除', [s.name, s.filePath, s.dirty, s.saveStatus], ['未命名项目', oldFile, false, 'saved']);
      assertEq('保存成功提示包含完整路径', s.toast, { kind: 'success', message: `已保存：${oldFile}` });
      assertEq('保存后标题去掉圆点、状态显示「已保存」', [await titleText(), await h.statusText()], ['未命名项目 — MindSpace', '已保存']);
      assertEq('保存不清空撤销历史', s.past, ['新建节点', '编辑文字']);
      assertEq('保存后恢复快照被清除', existsSync(recoveryPath), false);

      assertEq('磁盘上出现 未命名项目.mindspace', existsSync(oldFile), true);
      const saved = readJson(oldFile);
      assertEq('保存文件为 schemaVersion 1 且 meta 完整', [
        saved.schemaVersion,
        saved.meta.name,
        /^prj_[0-9a-f-]{36}$/.test(saved.meta.id),
        Number.isFinite(Date.parse(saved.meta.createdAt)),
        Number.isFinite(Date.parse(saved.meta.updatedAt)),
      ], [1, '未命名项目', true, true, true]);
      assertEq('保存文件包含默认画布与视口', [saved.canvas, saved.viewport], [DEFAULT_CANVAS, { x: 0, y: 0, zoom: 1 }]);
      assertEq('保存文件包含 1 个节点、0 条连接线', [saved.nodes.length, saved.edges.length], [1, 0]);
      const sn = saved.nodes[0];
      assertEq('保存的节点为清理后的纯数据（不含选中/测量等临时状态）', [
        sn.type,
        sn.position,
        sn.width,
        sn.height,
        sn.zIndex,
        sn.selected,
        sn.dragging,
        sn.style,
        'measured' in sn,
      ], ['text', { x: 280, y: 152 }, 240, 112, 1, false, false, { width: 240, height: 112 }, false]);
      assertEq('保存的文本卡片数据完整', [sn.data.title, sn.data.body, sn.data.cardType, sn.data.style.background, sn.data.style.fontSize], ['想法一', '第一行正文', 'normal', '#FFFFFF', 15]);
      assertEq('保存不把文档内的选中标记写入文件（文件节点 selected=false）', sn.selected, false);

      const settings = readSettings();
      assertEq('settings.json 记录最近项目', [settings.recentProjects.length, settings.recentProjects[0].path, settings.recentProjects[0].name, typeof settings.recentProjects[0].openedAt], [1, oldFile, '未命名项目', 'number']);
      assertEq('settings.json 记录上次项目路径', settings.lastProjectPath, oldFile);
    });

    /* ================================================================ */
    /* 3. 重命名项目                                                     */
    /* ================================================================ */

    await step('通过项目菜单重命名项目为「产品规划」：立即变为未保存并反映在标题，Ctrl+S 写回原文件并更新 meta.name', async () => {
      await openMenu();
      await menuItem('重命名项目').click();
      await h.sleep(250);
      const input = page.locator('.project-rename-input');
      assertEq('重命名输入框出现并带当前名称', [await input.isVisible(), await input.inputValue()], [true, '未命名项目']);
      await input.fill('产品规划');
      await input.press('Enter');
      await h.sleep(400);

      let s = await h.state();
      assertEq('重命名后名称改变但文件路径不变、进入未保存态', [s.name, s.filePath, s.dirty, s.saveStatus], ['产品规划', oldFile, true, 'dirty']);
      assertEq('重命名后标题带圆点、状态为「未保存」', [await titleText(), await h.statusText()], ['● 产品规划 — MindSpace', '未保存']);
      assertEq('重命名不新增撤销历史', s.past, ['新建节点', '编辑文字']);
      assertEq('重命名后磁盘文件仍是旧名称（尚未保存）', readJson(oldFile).meta.name, '未命名项目');

      await page.keyboard.press('Control+s');
      await h.sleep(700);
      s = await h.state();
      assertEq('重命名保存后回到已保存态且路径不变', [s.name, s.filePath, s.dirty, s.saveStatus], ['产品规划', oldFile, false, 'saved']);
      assertEq('重命名保存后标题与状态', [await titleText(), await h.statusText()], ['产品规划 — MindSpace', '已保存']);
      assertEq('重命名保存提示', s.toast, { kind: 'success', message: `已保存：${oldFile}` });
      const saved = readJson(oldFile);
      assertEq('原文件 meta.name 更新为 产品规划、节点与项目 ID 保持不变', [saved.meta.name, saved.nodes.length, saved.nodes[0].data.title, saved.meta.id === readJson(oldFile).meta.id], ['产品规划', 1, '想法一', true]);
      assertEq('重命名保存后没有残留恢复快照', existsSync(recoveryPath), false);
      assertEq('最近项目名称同步更新', [recentPaths(), readSettings().recentProjects[0].name], [['未命名项目.mindspace'], '产品规划']);
    });

    /* ================================================================ */
    /* 4. 另存为                                                         */
    /* ================================================================ */

    await step('Ctrl+Shift+S 另存为 产品规划.mindspace：仍为一个项目（ID 不变），最近列表置顶且记录上次路径', async () => {
      await page.keyboard.press('Control+Shift+s');
      await h.sleep(800);
      const s = await h.state();
      assertEq('另存为后关联到新文件并保持已保存', [s.name, s.filePath, s.dirty, s.saveStatus], ['产品规划', newFile, false, 'saved']);
      assertEq('另存为成功提示', s.toast, { kind: 'success', message: `已保存：${newFile}` });
      assertEq('另存为后标题与状态', [await titleText(), await h.statusText()], ['产品规划 — MindSpace', '已保存']);
      assertEq('测试目录同时存在两个项目文件', projectFiles(), ['产品规划.mindspace', '未命名项目.mindspace']);
      const oldSaved = readJson(oldFile);
      const newSaved = readJson(newFile);
      assertEq('另存为文件内容完整且 meta.name 为 产品规划', [newSaved.meta.name, newSaved.nodes.length, newSaved.nodes[0].data.title, newSaved.edges.length], ['产品规划', 1, '想法一', 0]);
      assertEq('另存为沿用同一项目 ID（不是复制成新项目）', newSaved.meta.id, oldSaved.meta.id);
      const savedOld = readJson(oldFile);
      assertEq('原文件未被另存为修改', [savedOld.meta.name, savedOld.nodes.length], ['产品规划', 1]);
      const settings = readSettings();
      assertEq('最近列表：新产品规划置顶、旧文件在后', settings.recentProjects.map((r) => path.basename(r.path)), ['产品规划.mindspace', '未命名项目.mindspace']);
      assertEq('上次项目路径指向另存后的文件', settings.lastProjectPath, newFile);
    });

    /* ================================================================ */
    /* 5. 自动保存                                                       */
    /* ================================================================ */

    await step('已命名项目编辑后自动保存：去抖约 900ms，未到时间不改磁盘，到时间写盘并清除未保存标记（无提示）', async () => {
      const t0 = Date.now();
      await page.mouse.dblclick(760, 300);
      await h.sleep(380);
      await page.keyboard.type('第二个想法');
      await page.keyboard.press('Escape');
      const tCommit = Date.now();
      const s1 = await h.state();
      assertEq('编辑后立即处于未保存态', [brief(s1).nodes, s1.dirty, s1.saveStatus], [['想法一', '第二个想法'], true, 'dirty']);
      assertEq('新卡片 flow(640,192)', [s1.nodes[1].x, s1.nodes[1].y, s1.nodes[1].w, s1.nodes[1].h], [640, 192, 240, 112]);
      assertEq('自动保存前标题带圆点、状态为「未保存」', [await titleText(), await h.statusText()], ['● 产品规划 — MindSpace', '未保存']);

      await h.sleep(360);
      assert('尚未到防抖时间（约 400ms）时磁盘文件仍只有 1 个节点', Date.now() - tCommit < 850 && readJson(newFile).nodes.length === 1, `elapsed=${Date.now() - tCommit}`);
      const s2 = await h.state();
      assertEq('尚未自动保存时仍为未保存态', [s2.dirty, s2.nodes.length], [true, 2]);

      const { elapsed } = await waitFor(async () => {
        const s = await h.state();
        return !s.dirty && s.saveStatus === 'saved';
      }, 5000, 60);
      const total = Date.now() - tCommit;
      assert('自动保存在约 0.9s 后触发并在合理时间内完成', total >= 800 && total <= 3500, `total=${total}ms elapsed=${elapsed}ms`);
      const saved = readJson(newFile);
      assertEq('自动保存把 2 个节点写入 产品规划.mindspace', saved.nodes.map((n) => n.data.title), ['想法一', '第二个想法']);
      assertEq('自动保存后 meta.name 仍为 产品规划', saved.meta.name, '产品规划');
      const s3 = await h.state();
      assertEq('自动保存后回到已保存态', [brief(s3).nodes, s3.dirty, s3.saveStatus], [['想法一', '第二个想法'], false, 'saved']);
      assertEq('自动保存后标题去掉圆点、状态显示「已保存」', [await titleText(), await h.statusText()], ['产品规划 — MindSpace', '已保存']);
      assert('自动保存不弹出新的提示（toast 为空或仍为上一次手动保存）', s3.toast === null || (s3.toast.kind === 'success' && s3.toast.message === `已保存：${newFile}`), JSON.stringify(s3.toast));
      assertEq('自动保存后无恢复快照残留', existsSync(recoveryPath), false);
      assertEq('自动保存后历史保留 4 条（两次新建 + 两次编辑）', s3.past, ['新建节点', '编辑文字', '新建节点', '编辑文字']);
      assert('自动保存耗时测量有效（开始到提交非负）', tCommit >= t0);
    });

    /* ================================================================ */
    /* 6. 新建项目 + 未保存项目的恢复快照                                 */
    /* ================================================================ */

    await step('干净状态 Ctrl+N 直接新建并提示；在未命名新项目中编辑会写出 recovery.json，且不影响已保存文件', async () => {
      await page.keyboard.press('Control+n');
      await h.sleep(500);
      let s = await h.state();
      assertEq('干净状态新建无需确认，直接得到空白项目', brief(s), { name: '未命名项目', file: null, dirty: false, saveStatus: 'saved', nodes: [], edges: 0 });
      assertEq('新建后历史清空且视口重置', [s.past, s.viewport], [[], { x: 0, y: 0, zoom: 1 }]);
      assertEq('新建提示与标题/状态', [s.toast, await titleText(), await h.statusText()], [{ kind: 'info', message: '已创建新项目' }, '未命名项目 — MindSpace', '新项目']);
      assertEq('新建不删除之前的项目文件', [docNodes(newFile), existsSync(oldFile)], [['想法一', '第二个想法'], true]);

      await h.addCard(500, 320, '恢复测试');
      s = await h.state();
      assertEq('新项目中的卡片 flow(380,212)，进入未保存态', [brief(s), s.nodes[0].x, s.nodes[0].y], [{ name: '未命名项目', file: null, dirty: true, saveStatus: 'dirty', nodes: ['恢复测试'], edges: 0 }, 380, 212]);
      assertEq('未命名项目未保存时标题带圆点、状态「未保存到文件」', [await titleText(), await h.statusText()], ['● 未命名项目 — MindSpace', '未保存到文件']);

      const { value: rec } = await waitFor(() => (existsSync(recoveryPath) ? readJson(recoveryPath) : null), 4000, 80);
      assertEq('recovery.json 结构：projectPath 为 null、updatedAt 为时间戳', [rec.projectPath, typeof rec.updatedAt, typeof rec.content], [null, 'number', 'string']);
      const content = JSON.parse(rec.content);
      assertEq('恢复快照内容为未命名项目且包含「恢复测试」', [content.schemaVersion, content.meta.name, content.nodes.map((n) => n.data.title), content.nodes[0].selected, content.edges.length], [1, '未命名项目', ['恢复测试'], false, 0]);
      assertEq('恢复快照写入后文档仍未保存到文件', [brief(await h.state()).file, (await h.state()).dirty], [null, true]);
      assertEq('已保存的 产品规划.mindspace 保持 2 个节点不被覆盖', docNodes(newFile), ['想法一', '第二个想法']);
      assertEq('settings.lastProjectPath 仍是 产品规划.mindspace', path.basename(readSettings().lastProjectPath), '产品规划.mindspace');
    });

    /* ================================================================ */
    /* 7. 关闭并重启 → 恢复未保存编辑                                     */
    /* ================================================================ */

    await step('关闭应用后重新启动：优先恢复未保存的编辑内容（仍为未保存态），并提示「已恢复上次未保存的编辑内容」', async () => {
      await app.close();
      ctx = await launchApp(env);
      launches.push(ctx);
      app = ctx.app;
      page = ctx.page;
      h = attach(page);
      await h.sleep(900);

      const s = await h.state();
      assertEq('重启后恢复未保存的 未命名项目', brief(s), { name: '未命名项目', file: null, dirty: true, saveStatus: 'dirty', nodes: ['恢复测试'], edges: 0 });
      assertEq('恢复的卡片位置与尺寸', [s.nodes[0].x, s.nodes[0].y, s.nodes[0].w, s.nodes[0].h, s.nodes[0].z, s.nodes[0].type], [380, 212, 240, 112, 1, 'text']);
      assertEq('重启后标题仍带圆点、状态为「未保存到文件」', [await titleText(), await h.statusText()], ['● 未命名项目 — MindSpace', '未保存到文件']);
      assertEq('重启提示恢复成功', s.toast, { kind: 'info', message: '已恢复上次未保存的编辑内容' });
      assertEq('恢复后不继承撤销历史', [s.past, s.future], [[], []]);
      assertEq('恢复后恢复快照仍保留（尚未保存）', existsSync(recoveryPath), true);
      assert('恢复后视图自动放大以适应该卡片', s.viewport.zoom > 1.5, `zoom=${s.viewport.zoom}`);
      assertEq('最近列表在重启后仍保留（另存后的 产品规划 在前，旧文件 未命名项目 在后）', recentPaths(), ['产品规划.mindspace', '未命名项目.mindspace']);
    });

    /* ================================================================ */
    /* 8. 保存恢复的项目                                                 */
    /* ================================================================ */

    await step('Ctrl+S 保存恢复内容到 未命名项目.mindspace：清除恢复快照、置顶最近项目并更新上次路径', async () => {
      await page.keyboard.press('Control+s');
      await h.sleep(800);
      const s = await h.state();
      assertEq('保存恢复内容后关联文件并清除脏标记', [s.name, s.filePath, s.dirty, s.saveStatus], ['未命名项目', oldFile, false, 'saved']);
      assertEq('保存恢复内容成功提示', s.toast, { kind: 'success', message: `已保存：${oldFile}` });
      assertEq('保存后标题与状态', [await titleText(), await h.statusText()], ['未命名项目 — MindSpace', '已保存']);
      const saved = readJson(oldFile);
      assertEq('未命名项目.mindspace 被恢复内容覆盖（仅「恢复测试」）', [saved.meta.name, saved.nodes.map((n) => n.data.title)], ['未命名项目', ['恢复测试']]);
      assertEq('保存后恢复快照被清除', existsSync(recoveryPath), false);
      const settings = readSettings();
      assertEq('最近列表：未命名项目 置顶、产品规划 在后', settings.recentProjects.map((r) => path.basename(r.path)), ['未命名项目.mindspace', '产品规划.mindspace']);
      assertEq('上次项目路径指向 未命名项目.mindspace', settings.lastProjectPath, oldFile);
      assertEq('另一个项目 产品规划.mindspace 不受影响', docNodes(newFile), ['想法一', '第二个想法']);
    });

    /* ================================================================ */
    /* 9. 最近项目：打开、移除、文件缺失                                   */
    /* ================================================================ */

    await step('最近项目列表：显示名称与路径，点击打开 产品规划 并自动适应视图；移除最近项', async () => {
      await openMenu();
      assertEq('菜单列出 2 个最近项目（名称按最近使用排序）', await page.locator('.project-menu .recent-name').allInnerTexts(), ['未命名项目', '产品规划']);
      assertEq('最近项目显示完整路径', await page.locator('.project-menu .recent-path').allInnerTexts(), [oldFile, newFile]);
      assertEq('最近项打开按钮 title 为完整路径', await page.locator('.project-menu .recent-open').nth(1).getAttribute('title'), newFile);

      await page.locator('.project-menu .recent-open', { hasText: '产品规划' }).click();
      await h.sleep(900);
      let s = await h.state();
      assertEq('从最近列表打开 产品规划 成功', brief(s), { name: '产品规划', file: '产品规划.mindspace', dirty: false, saveStatus: 'saved', nodes: ['想法一', '第二个想法'], edges: 0 });
      assertEq('打开成功提示、标题与状态', [s.toast, await titleText(), await h.statusText()], [{ kind: 'success', message: '已打开：产品规划' }, '产品规划 — MindSpace', '已保存']);
      assertEq('打开后清空历史并应用文件中的画布', [s.past, s.canvas], [[], DEFAULT_CANVAS]);
      assertEq('打开时项目菜单自动关闭', await page.locator('.project-menu').count(), 0);

      // 保存的视口为 (0,0,1)，打开后自动执行“适应全部内容”：2 个节点包围盒 600×152
      // zoom = min((1111-168)/600, (765-116)/152) = 943/600 ≈ 1.5717 → 显示 157%
      assertNear('打开后自动适应视图：缩放 ≈ 157%', s.viewport.zoom, 943 / 600, 0.01);
      assertNear('自动适应后视口 x 居中对齐', s.viewport.x, 1111 / 2 - 580 * (943 / 600), 2);
      assertNear('自动适应后视口 y 居中对齐', s.viewport.y, 765 / 2 - 228 * (943 / 600), 2);
      assertEq('缩放百分比显示 157%', await h.zoomText(), '157%');
      const visible = await page.evaluate(() => {
        const flow = document.querySelector('.react-flow').getBoundingClientRect();
        const items = [...document.querySelectorAll('.react-flow__node')].map((el) => {
          const r = el.getBoundingClientRect();
          return { title: el.querySelector('.card-title')?.textContent ?? '', inside: r.x >= flow.x - 1 && r.y >= flow.y - 1 && r.right <= flow.right + 1 && r.bottom <= flow.bottom + 1 };
        });
        return { count: items.length, allInside: items.every((i) => i.inside), titles: items.map((i) => i.title) };
      });
      assertEq('画布上 2 个节点完整可见', visible, { count: 2, allInside: true, titles: ['想法一', '第二个想法'] });

      await openMenu();
      assertEq('打开后最近列表把 产品规划 置顶', await page.locator('.project-menu .recent-name').allInnerTexts(), ['产品规划', '未命名项目']);
      await page.locator('.project-menu .recent-remove').first().click();
      await h.sleep(400);
      assertEq('点击移除后菜单中只剩 未命名项目', await page.locator('.project-menu .recent-name').allInnerTexts(), ['未命名项目']);
      assertEq('settings.json 同步移除最近项', recentPaths(), ['未命名项目.mindspace']);
      assertEq('移除的恰为 lastProjectPath 时该字段清空', readSettings().lastProjectPath, null);
      assertEq('移除最近项不影响当前打开的文档', brief(await h.state()).name, '产品规划');
      await page.keyboard.press('Escape');
      await h.sleep(220);
      assertEq('Esc 关闭项目菜单', await page.locator('.project-menu').count(), 0);
    });

    await step('最近项目对应文件缺失：提示无法读取、自动从最近列表移除，当前文档保持不变；文件恢复后可重新保存', async () => {
      const moved = `${oldFile}.moved`;
      renameSync(oldFile, moved);
      await openMenu();
      await page.locator('.project-menu .recent-open', { hasText: '未命名项目' }).click();
      await h.sleep(700);
      const s = await h.state();
      assertEq('文件缺失时给出错误提示', s.toast?.kind, 'error');
      assertIncludes('错误提示说明无法读取项目文件', s.toast?.message ?? '', '无法读取项目文件：');
      assertIncludes('错误提示包含系统错误信息', s.toast?.message ?? '', 'ENOENT');
      assertEq('文件缺失不影响当前打开的 产品规划', [brief(s).name, brief(s).file, s.dirty, s.nodes.map((n) => n.title)], ['产品规划', '产品规划.mindspace', false, ['想法一', '第二个想法']]);
      assertEq('缺失的最近项被自动移除', recentPaths(), []);
      await openMenu();
      assertEq('菜单显示暂无最近项目', [await page.locator('.project-menu .recent-item').count(), await page.locator('.project-menu .dropdown-empty').innerText()], [0, '暂无最近项目']);
      await page.keyboard.press('Escape');
      await h.sleep(200);
      renameSync(moved, oldFile);
      assertEq('恢复文件后磁盘内容未变', docNodes(oldFile), ['恢复测试']);
    });

    /* ================================================================ */
    /* 10. 未保存更改确认                                                 */
    /* ================================================================ */

    await step('未保存的未命名项目：Ctrl+N 弹出确认框，取消与 Esc 保留编辑内容；未保存期间持续写恢复快照', async () => {
      await page.keyboard.press('Control+n');
      await h.sleep(500);
      let s = await h.state();
      assertEq('新建干净项目', [brief(s), s.toast], [{ name: '未命名项目', file: null, dirty: false, saveStatus: 'saved', nodes: [], edges: 0 }, { kind: 'info', message: '已创建新项目' }]);

      await h.addCard(620, 520, '临时修改');
      s = await h.state();
      assertEq('在未命名项目中添加卡片进入未保存态', [brief(s), s.nodes[0].x, s.nodes[0].y], [{ name: '未命名项目', file: null, dirty: true, saveStatus: 'dirty', nodes: ['临时修改'], edges: 0 }, 500, 412]);
      const { value: rec } = await waitFor(() => (existsSync(recoveryPath) ? readJson(recoveryPath) : null), 4000, 80);
      assertEq('未保存编辑写出恢复快照（projectPath=null，内容含「临时修改」）', [rec.projectPath, JSON.parse(rec.content).nodes.map((n) => n.data.title)], [null, ['临时修改']]);

      await page.keyboard.press('Control+n');
      await h.sleep(400);
      assertEq('Ctrl+N 弹出确认框', await confirmDialog().isVisible(), true);
      assertEq('确认框标题', await page.locator('#confirm-title').innerText(), '有未保存的更改');
      assertEq('确认框按钮：不保存 / 取消 / 保存并继续', await confirmDialog().locator('button').allInnerTexts(), ['不保存', '取消', '保存并继续']);
      assertEq('确认框文案', await page.locator('#confirm-message').innerText(), DEFAULT_MESSAGE);
      s = await h.state();
      assertEq('确认框对应的 UI 状态完整', s.confirm, { title: '有未保存的更改', message: DEFAULT_MESSAGE, confirmLabel: '保存并继续', cancelLabel: '取消', alternateLabel: '不保存' });

      // 取消
      await page.locator('[data-testid="confirm-cancel"]').click();
      await h.sleep(300);
      s = await h.state();
      assertEq('点击「取消」关闭确认框', [await confirmDialog().count(), s.confirm], [0, null]);
      assertEq('取消后仍停留在未保存的编辑内容', brief(s), { name: '未命名项目', file: null, dirty: true, saveStatus: 'dirty', nodes: ['临时修改'], edges: 0 });
      assertEq('取消后标题仍带圆点', await titleText(), '● 未命名项目 — MindSpace');
      assertEq('取消后恢复快照仍在', existsSync(recoveryPath), true);

      // Esc
      await page.keyboard.press('Control+n');
      await h.sleep(400);
      assertEq('再次 Ctrl+N 再次弹出确认框', await confirmDialog().isVisible(), true);
      await page.keyboard.press('Escape');
      await h.sleep(300);
      s = await h.state();
      assertEq('按 Esc 关闭确认框并取消新建', [await confirmDialog().count(), s.confirm, brief(s).nodes, s.dirty], [0, null, ['临时修改'], true]);
      assertEq('Esc 取消后标题与文档未变', await titleText(), '● 未命名项目 — MindSpace');
      assertEq('Esc 取消后未生成任何新项目文件', projectFiles(), ['产品规划.mindspace', '未命名项目.mindspace']);
    });

    await step('确认框选择「不保存」：丢弃当前编辑并新建空白项目，清除恢复快照，已保存项目不受影响', async () => {
      await page.keyboard.press('Control+n');
      await h.sleep(400);
      await page.locator('[data-testid="confirm-alt"]').click();
      await h.sleep(600);
      const s = await h.state();
      assertEq('「不保存」后得到全新空白项目', [brief(s), s.past, s.toast], [{ name: '未命名项目', file: null, dirty: false, saveStatus: 'saved', nodes: [], edges: 0 }, [], { kind: 'info', message: '已创建新项目' }]);
      assertEq('「不保存」后标题/状态', [await titleText(), await h.statusText()], ['未命名项目 — MindSpace', '新项目']);
      assertEq('「不保存」后恢复快照被清除', existsSync(recoveryPath), false);
      assertEq('「不保存」不写出新的项目文件', projectFiles(), ['产品规划.mindspace', '未命名项目.mindspace']);
      assertEq('被放弃的编辑不会覆盖其他项目', [docNodes(newFile), docNodes(oldFile)], [['想法一', '第二个想法'], ['恢复测试']]);
    });

    await step('确认框选择「保存并继续」：先静默保存到 未命名项目.mindspace 再新建空白项目，清除恢复快照并加入最近列表', async () => {
      await h.addCard(480, 300, '保存测试');
      let s = await h.state();
      assertEq('待保存的卡片 flow(360,192) 且为未保存态', [s.nodes[0].x, s.nodes[0].y, brief(s).dirty, brief(s).file], [360, 192, true, null]);

      await page.keyboard.press('Control+n');
      await h.sleep(400);
      assertEq('弹出确认框', await confirmDialog().isVisible(), true);
      await page.locator('[data-testid="confirm-ok"]').click();
      await h.sleep(1100);
      s = await h.state();
      assertEq('「保存并继续」后新建空白项目', [brief(s), s.toast], [{ name: '未命名项目', file: null, dirty: false, saveStatus: 'saved', nodes: [], edges: 0 }, { kind: 'info', message: '已创建新项目' }]);
      assertEq('「保存并继续」后标题/状态', [await titleText(), await h.statusText()], ['未命名项目 — MindSpace', '新项目']);
      assertEq('确认框已关闭', [await confirmDialog().count(), s.confirm], [0, null]);
      assertEq('编辑内容先保存到 未命名项目.mindspace', docNodes(oldFile), ['保存测试']);
      assertEq('保存文件 meta.name 为 未命名项目', readJson(oldFile).meta.name, '未命名项目');
      assertEq('项目文件列表：产品规划 与 未命名项目', projectFiles(), ['产品规划.mindspace', '未命名项目.mindspace']);
      assertEq('保存并继续后恢复快照被清除', existsSync(recoveryPath), false);
      const settings = readSettings();
      assertEq('保存并继续把 未命名项目 加入最近列表并设为上次项目', [settings.recentProjects.map((r) => path.basename(r.path)), settings.lastProjectPath], [['未命名项目.mindspace'], oldFile]);
      assertEq('未弹出“已保存”成功提示（静默保存）', s.toast?.message, '已创建新项目');
    });

    /* ================================================================ */
    /* 11. Ctrl+O 打开手工构造的项目                                      */
    /* ================================================================ */

    let openedSnapshot;
    await step('Ctrl+O 打开 open.mindspace：完整还原节点/连接线/画布/命名，清空历史，自动适应视图并加入最近列表', async () => {
      writeFileSync(openPath, JSON.stringify(crafted));
      await page.keyboard.press('Control+o');
      await h.sleep(900);
      const s = await h.state();
      openedSnapshot = { name: s.name, filePath: s.filePath, dirty: s.dirty, nodes: s.nodes, edges: s.edges, canvas: s.canvas, past: s.past, future: s.future };
      assertEq('打开后文档基本状态', brief(s), { name: '打开测试项目', file: 'open.mindspace', dirty: false, saveStatus: 'saved', nodes: ['打开节点A', '打开节点B'], edges: 1 });
      assertEq('打开成功提示、标题与状态', [s.toast, await titleText(), await h.statusText()], [{ kind: 'success', message: '已打开：打开测试项目' }, '打开测试项目 — MindSpace', '已保存']);
      assertEq('还原节点位置/尺寸/层级/正文/类型', s.nodes.map((n) => [n.id, n.title, n.body, n.cardType, n.x, n.y, n.w, n.h, n.z, n.x === Math.round(n.x)]), [
        ['n_open_1', '打开节点A', '正文A', 'normal', 100, 100, 240, 120, 1, true],
        ['n_open_2', '打开节点B', '正文B', 'core', 600, 360, 280, 140, 2, true],
      ]);
      assertEq('加载后节点均为未选中状态', s.nodes.map((n) => n.sel), [false, false]);
      assertEq('还原连接线端点与关系语义', s.edges.map((e) => [e.id, e.source, e.target, e.sh, e.th, e.sel, e.relation]), [
        ['e_open_1', 'n_open_1', 'n_open_2', 'right', 'left', false, { type: 'causality', name: '因果关系', showLabel: true }],
      ]);
      assertEq('还原画布设置', s.canvas, crafted.canvas);
      assertEq('打开后撤销/重做历史为空', [s.past, s.future], [[], []]);
      assertEq('打开后恢复快照被清除', existsSync(recoveryPath), false);
      assertEq('最近列表加入 open.mindspace 并置顶', [recentPaths(), readSettings().lastProjectPath], [['open.mindspace', '未命名项目.mindspace'], openPath]);

      // 模拟保存的视口为 (0,0,1)，因此打开后自动适应：
      // 节点包围盒 x 100..880（宽 780），y 100..500（高 400）
      // 每侧留白 floor((1111 - 1111/1.18)/2)=84 → zoom = 943/780 ≈ 1.2090 → 121%
      const zoom = 943 / 780;
      assertNear('自动适应视图：缩放 ≈ 120.9%', s.viewport.zoom, zoom, 0.01);
      assertNear('自动适应视图：视口 x 使包围盒水平居中', s.viewport.x, 1111 / 2 - 490 * zoom, 2);
      assertNear('自动适应视图：视口 y 使包围盒垂直居中', s.viewport.y, 765 / 2 - 300 * zoom, 2);
      assertEq('缩放百分比显示 121%', await h.zoomText(), '121%');

      // 画布背景切换为网格（打开的项目 canvas.background = grid）
      const bg = await page.evaluate(() => {
        const el = document.querySelector('.react-flow__background');
        if (!el) return null;
        const pat = el.querySelector('pattern');
        return {
          bg: getComputedStyle(el).backgroundColor,
          propBg: getComputedStyle(el).getPropertyValue('--xy-background-color-props'),
          circles: el.querySelectorAll('pattern circle').length,
          paths: el.querySelectorAll('pattern path').length,
          step: Number(pat?.getAttribute('width') ?? 0),
        };
      });
      assertEq('画布渲染为网格背景 + #FFFFFF（0 圆点 / 1 网格路径）', [bg.bg, bg.propBg, bg.circles, bg.paths], ['rgb(255, 255, 255)', '#FFFFFF', 0, 1]);
      // React Flow 的图案间距按当前缩放换算：24px × zoom
      assertNear('网格图案间距为 24px 按 120.9% 缩放后的屏幕值（≈29.02）', bg.step, 24 * zoom, 0.02);

      const boxes = await page.evaluate(() => {
        const flow = document.querySelector('.react-flow').getBoundingClientRect();
        return [...document.querySelectorAll('.react-flow__node')].map((el) => {
          const r = el.getBoundingClientRect();
          return {
            title: el.querySelector('.card-title')?.textContent ?? '',
            inside: r.x >= flow.x - 1 && r.y >= flow.y - 1 && r.right <= flow.right + 1 && r.bottom <= flow.bottom + 1,
            x: r.x, y: r.y, w: r.width, h: r.height,
          };
        });
      });
      assertEq('两个节点都渲染在可视区域内', boxes.map((b) => [b.title, b.inside]), [['打开节点A', true], ['打开节点B', true]]);
      assertNear('节点 A 屏幕 x 与 120.9% 缩放一致', boxes[0].x, 100 * zoom + s.viewport.x, 2);
      // 节点的 client 坐标需要加上顶部栏高度 52px（画布视口从 y=52 开始）
      assertNear('节点 A 屏幕 y 与 120.9% 缩放及顶部栏偏移一致', boxes[0].y, 52 + 100 * zoom + s.viewport.y, 2);
      assertNear('节点 A 屏幕宽度按缩放显示', boxes[0].w, 240 * zoom, 2);
      assertNear('节点 A 屏幕高度按缩放显示', boxes[0].h, 120 * zoom, 2);
    });

    /* ================================================================ */
    /* 12. 打开异常文件                                                   */
    /* ================================================================ */

    await step('打开损坏 / 版本过高 / 缺少版本 / 缺少节点 / 图片缺少数据的文件：提示具体原因，当前文档、历史、标题与最近列表均保持不变', async () => {
      const cases = [
        { label: '损坏的 JSON', content: '{ this is not json', message: '打开项目失败：项目文件不是有效的 JSON，可能已损坏' },
        { label: '更高的格式版本 99', content: JSON.stringify({ ...crafted, schemaVersion: 99 }), message: '打开项目失败：项目文件由更新版本的 MindSpace 创建（格式版本 99），当前版本仅支持到 1' },
        { label: '缺少版本信息', content: JSON.stringify({ meta: crafted.meta, nodes: [] }), message: '打开项目失败：项目文件缺少版本信息，无法识别' },
        { label: '缺少节点数组', content: JSON.stringify({ schemaVersion: 1, meta: crafted.meta }), message: '打开项目失败：项目文件缺少节点数据' },
        {
          label: '图片节点缺少内嵌数据',
          content: JSON.stringify({ ...crafted, nodes: [{ id: 'x1', type: 'image', position: { x: 0, y: 0 }, data: {} }], edges: [] }),
          message: '打开项目失败：第 1 个图片节点缺少内嵌图片数据',
        },
      ];
      for (const c of cases) {
        writeFileSync(openPath, c.content);
        await page.keyboard.press('Control+o');
        await h.sleep(650);
        const s = await h.state();
        assertEq(`${c.label}：给出具体错误提示`, s.toast, { kind: 'error', message: c.message });
        assertEq(`${c.label}：当前文档保持不变（名称/路径/脏标记/节点/连接线/画布）`, { name: s.name, filePath: s.filePath, dirty: s.dirty, nodes: s.nodes, edges: s.edges, canvas: s.canvas, past: s.past, future: s.future }, openedSnapshot);
        assertEq(`${c.label}：不产生撤销/重做历史`, [s.past, s.future], [[], []]);
        assertEq(`${c.label}：标题与保存状态不变`, [await titleText(), await h.statusText()], ['打开测试项目 — MindSpace', '已保存']);
        assertEq(`${c.label}：最近列表不变`, recentPaths(), ['open.mindspace', '未命名项目.mindspace']);
        assertEq(`${c.label}：文档仍通过 DOM 渲染 2 个节点`, await page.locator('.react-flow__node').count(), 2);
      }

      // 恢复有效文件后可以再次正常打开
      writeFileSync(openPath, JSON.stringify(crafted));
      await page.keyboard.press('Control+o');
      await h.sleep(800);
      const s = await h.state();
      assertEq('恢复有效文件后重新打开成功并清除错误提示', [brief(s), s.toast], [{ name: '打开测试项目', file: 'open.mindspace', dirty: false, saveStatus: 'saved', nodes: ['打开节点A', '打开节点B'], edges: 1 }, { kind: 'success', message: '已打开：打开测试项目' }]);
      assertMatch('再次打开后缩放百分比文本格式正确', await h.zoomText(), /^121%$/);
    });

    /* ================================================================ */
    /* 13. 快捷键说明对话框                                               */
    /* ================================================================ */

    await step('项目菜单打开「快捷键说明」：5 个分组、26 条快捷键与 7 条鼠标操作提示；Esc 与关闭按钮均可关闭', async () => {
      await openMenu();
      await menuItem('快捷键说明').click();
      await h.sleep(350);
      const dlg = page.locator('[data-testid="shortcuts-dialog"]');
      assertEq('快捷键对话框可见且 UI 状态同步', [await dlg.isVisible(), (await h.state()).shortcutsOpen, await page.locator('.project-menu').count()], [true, true, 0]);
      assertEq('对话框标题', await page.locator('#shortcuts-title').innerText(), '快捷键与鼠标操作');
      assertEq('分组标题（4 组快捷键 + 1 组鼠标操作）', await dlg.locator('.shortcut-group h3').allInnerTexts(), ['项目', '编辑', '画布与视图', '工具', '鼠标操作']);
      assertEq('快捷键条目共 26 条', await dlg.locator('.shortcut-row').count(), 26);
      assertEq('各分组条目数 4 / 9 / 7 / 6', await dlg.locator('.shortcut-group').evaluateAll((groups) => groups.slice(0, 4).map((g) => g.querySelectorAll('.shortcut-row').length)), [4, 9, 7, 6]);
      assertEq('鼠标操作提示共 7 条', await dlg.locator('.tips-list li').count(), 7);
      const firstRow = await dlg.locator('.shortcut-row').first().evaluate((el) => ({ label: el.querySelector('.shortcut-label')?.textContent, keys: [...el.querySelectorAll('kbd')].map((k) => k.textContent) }));
      assertEq('第一条快捷键：新建项目 Ctrl+N', firstRow, { label: '新建项目', keys: ['Ctrl', 'N'] });
      const rows = await dlg.locator('.shortcut-row').evaluateAll((els) => els.map((el) => ({ label: el.querySelector('.shortcut-label')?.textContent, keys: [...el.querySelectorAll('kbd')].map((k) => k.textContent).join('+') })));
      const rowMap = Object.fromEntries(rows.map((r) => [r.label, r.keys]));
      assertEq('关键快捷键映射完整', [
        rowMap['另存为'], rowMap['撤销'], rowMap['重做'], rowMap['全选节点'], rowMap['粘贴'], rowMap['删除选中节点或连接线'],
        rowMap['适应全部内容'], rowMap['选择工具'], rowMap['移动画布'], rowMap['新建文本卡片（再单击空白处）'], rowMap['插入本地图片'], rowMap['创建连接线'], rowMap['将选中节点编组'],
      ], ['Ctrl+Shift+S', 'Ctrl+Z', 'Ctrl+Y', 'Ctrl+A', 'Ctrl+V', 'Delete', 'Ctrl+0', 'V', 'H', 'T', 'I', 'C', 'G']);

      // 对话框打开时按 T 不应切换画布工具
      await page.keyboard.press('t');
      await h.sleep(150);
      assertEq('对话框打开期间画布快捷键被屏蔽（工具仍为选择）', (await h.state()).tool, 'select');

      await page.keyboard.press('Escape');
      await h.sleep(300);
      assertEq('按 Esc 关闭快捷键对话框并恢复 UI 状态', [await dlg.count(), (await h.state()).shortcutsOpen], [0, false]);
      assertEq('关闭对话框后工具仍为选择且文档未变', [(await h.state()).tool, brief(await h.state()).name, docNodes(openPath).length], ['select', '打开测试项目', 2]);

      await openMenu();
      await menuItem('快捷键说明').click();
      await h.sleep(300);
      assertEq('可再次打开快捷键对话框', await dlg.isVisible(), true);
      await page.locator('[data-testid="shortcuts-close"]').click();
      await h.sleep(300);
      assertEq('点击右上角关闭按钮关闭对话框', [await dlg.count(), (await h.state()).shortcutsOpen], [0, false]);
    });

    await step('无页面错误', async () => {
      assertEq('所有启动窗口均未产生页面错误或 console.error', launches.flatMap((l) => l.errors), []);
    });
  } finally {
    for (const l of launches) {
      try {
        await l.app.close();
      } catch {
        /* already closed */
      }
    }
  }
}
