import { useEffect } from 'react';
import { Keyboard, X } from 'lucide-react';
import { useUiStore } from '../../store/uiStore';
import { MOD_KEY, REDO_KEYS, modKeys } from '../../lib/platform';

interface ShortcutItem {
  keys: string[];
  label: string;
}

interface ShortcutGroup {
  title: string;
  items: ShortcutItem[];
}

const GROUPS: ShortcutGroup[] = [
  {
    title: '项目',
    items: [
      { keys: modKeys('N'), label: '新建项目' },
      { keys: modKeys('O'), label: '打开项目' },
      { keys: modKeys('S'), label: '保存项目' },
      { keys: modKeys('S', true), label: '另存为' },
    ],
  },
  {
    title: '编辑',
    items: [
      { keys: modKeys('Z'), label: '撤销' },
      { keys: REDO_KEYS, label: '重做' },
      { keys: modKeys('A'), label: '全选节点' },
      { keys: modKeys('C'), label: '复制' },
      { keys: modKeys('X'), label: '剪切' },
      { keys: modKeys('V'), label: '粘贴' },
      { keys: modKeys('D'), label: '复制一份（原位偏移）' },
      { keys: ['Delete'], label: '删除选中节点或连接线' },
      { keys: ['Esc'], label: '退出编辑 / 取消选择 / 回到选择工具' },
    ],
  },
  {
    title: '画布与视图',
    items: [
      { keys: ['滚轮'], label: '缩放画布' },
      { keys: modKeys('滚轮'), label: '缩放画布' },
      { keys: modKeys('='), label: '放大' },
      { keys: modKeys('-'), label: '缩小' },
      { keys: modKeys('0'), label: '适应全部内容' },
      { keys: ['空格', '拖动'], label: '平移画布' },
      { keys: ['中键', '拖动'], label: '平移画布' },
    ],
  },
  {
    title: '工具',
    items: [
      { keys: ['V'], label: '选择工具' },
      { keys: ['H'], label: '移动画布' },
      { keys: ['T'], label: '新建文本卡片（再单击空白处）' },
      { keys: ['I'], label: '插入本地图片' },
      { keys: ['C'], label: '创建连接线' },
      { keys: ['G'], label: '将选中节点编组' },
    ],
  },
];

const MOUSE_TIPS = [
  '双击空白处：新建文本卡片并进入编辑',
  `双击卡片：编辑标题与正文；${MOD_KEY} + Enter 或点击外部完成`,
  '拖动节点四周的圆点：连接到其他节点的锚点',
  '选中连接线后拖动两端端点：重新连接起点或终点',
  '双击连接线或标签：快速修改关系名称',
  '拖动节点四角控制点：调整大小（图片可保持宽高比）',
  `按住 ${MOD_KEY} 单击：多选；空白处拖动：框选`,
];

export function ShortcutsDialog() {
  const open = useUiStore((s) => s.shortcutsOpen);
  const setOpen = useUiStore((s) => s.setShortcutsOpen);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        setOpen(false);
      }
    };
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, [open, setOpen]);

  if (!open) return null;

  return (
    <div
      className="modal-overlay"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) setOpen(false);
      }}
    >
      <div className="modal shortcuts-modal" role="dialog" aria-modal="true" aria-labelledby="shortcuts-title" data-testid="shortcuts-dialog">
        <div className="modal-head">
          <div className="modal-head-icon">
            <Keyboard size={18} />
          </div>
          <div className="modal-head-text">
            <h2 id="shortcuts-title">快捷键与鼠标操作</h2>
            <p>在输入框或文本编辑状态下，快捷键不会触发，避免影响正常输入</p>
          </div>
          <button
            type="button"
            className="modal-close"
            onClick={() => setOpen(false)}
            aria-label="关闭快捷键说明"
            data-testid="shortcuts-close"
          >
            <X size={18} />
          </button>
        </div>
        <div className="modal-body shortcuts-body">
          <div className="shortcut-groups">
            {GROUPS.map((group) => (
              <section key={group.title} className="shortcut-group">
                <h3>{group.title}</h3>
                <ul>
                  {group.items.map((item) => (
                    <li key={`${group.title}-${item.label}-${item.keys.join('+')}`} className="shortcut-row">
                      <span className="shortcut-label">{item.label}</span>
                      <span className="shortcut-keys">
                        {item.keys.map((key) => (
                          <kbd key={key}>{key}</kbd>
                        ))}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
          <section className="shortcut-group shortcut-mouse">
            <h3>鼠标操作</h3>
            <ul className="tips-list">
              {MOUSE_TIPS.map((tip) => (
                <li key={tip}>{tip}</li>
              ))}
            </ul>
          </section>
        </div>
        <div className="modal-foot">
          <button type="button" className="btn btn-primary" onClick={() => setOpen(false)}>
            知道了
          </button>
        </div>
      </div>
    </div>
  );
}
