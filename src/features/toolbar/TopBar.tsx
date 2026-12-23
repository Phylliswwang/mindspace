import { useEffect, useRef, useState } from 'react';
import { useReactFlow, useViewport } from '@xyflow/react';
import { useShallow } from 'zustand/react/shallow';
import {
  Check,
  ChevronDown,
  Clock,
  FileImage,
  FilePlus2,
  FileText,
  FolderOpen,
  Keyboard,
  LoaderCircle,
  Maximize,
  Pencil,
  Redo2,
  Save,
  SaveAll,
  Scan,
  TriangleAlert,
  Undo2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { CanvasNode, MindEdge } from '../../shared/types';
import type { ProjectManager } from '../project/useProjectManager';
import {
  canRedo as canRedoSelector,
  canUndo as canUndoSelector,
  useDocStore,
} from '../../store/documentStore';
import { useUiStore } from '../../store/uiStore';
import { REDO_COMBO, modCombo } from '../../lib/platform';
import { Logo } from './Logo';

interface TopBarProps {
  manager: ProjectManager;
}

export function TopBar({ manager }: TopBarProps) {
  const rf = useReactFlow<CanvasNode, MindEdge>();
  const { zoom } = useViewport();

  const name = useDocStore((s) => s.name);
  const filePath = useDocStore((s) => s.filePath);
  const dirty = useDocStore((s) => s.dirty);
  const saveStatus = useDocStore((s) => s.saveStatus);
  const saveError = useDocStore((s) => s.saveError);
  const lastSavedAt = useDocStore((s) => s.lastSavedAt);
  const undo = useDocStore((s) => s.undo);
  const redo = useDocStore((s) => s.redo);
  const canUndo = useDocStore(canUndoSelector);
  const canRedo = useDocStore(canRedoSelector);
  const setName = useDocStore((s) => s.setName);
  const selectedIds = useDocStore(useShallow((s) => s.nodes.filter((n) => n.selected).map((n) => n.id)));

  const openExport = useUiStore((s) => s.openExport);
  const setShortcutsOpen = useUiStore((s) => s.setShortcutsOpen);
  const notify = useUiStore((s) => s.notify);

  const [menuOpen, setMenuOpen] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [draftName, setDraftName] = useState(name);
  const menuRef = useRef<HTMLDivElement>(null);
  const renameRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) setMenuOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [menuOpen]);

  useEffect(() => {
    if (renaming) {
      renameRef.current?.focus();
      renameRef.current?.select();
    }
  }, [renaming]);

  const startRename = () => {
    setDraftName(name);
    setRenaming(true);
    setMenuOpen(false);
  };

  const commitRename = () => {
    setName(draftName);
    setRenaming(false);
  };

  const fitAll = () => {
    void rf.fitView({ padding: 0.18, duration: 220 });
  };

  const fitSelection = () => {
    if (selectedIds.length === 0) {
      notify('info', '请先选中要适应的节点');
      return;
    }
    void rf.fitView({ nodes: selectedIds.map((id) => ({ id })), padding: 0.25, duration: 220 });
  };

  const status =
    saveStatus === 'saving'
      ? { label: '保存中…', cls: 'saving', icon: <LoaderCircle size={13} className="spin" /> }
      : saveStatus === 'error'
        ? { label: '保存失败', cls: 'error', icon: <TriangleAlert size={13} /> }
        : dirty
          ? { label: filePath ? '未保存' : '未保存到文件', cls: 'dirty', icon: <span className="status-dot" /> }
          : filePath
            ? { label: '已保存', cls: 'saved', icon: <Check size={13} /> }
            : { label: '新项目', cls: 'saved', icon: <span className="status-dot" /> };

  const statusTitle =
    saveStatus === 'error'
      ? saveError ?? '保存失败'
      : lastSavedAt
        ? `上次保存：${new Date(lastSavedAt).toLocaleTimeString()}`
        : filePath ?? '尚未保存为项目文件';

  return (
    <header className="topbar">
      <div className="topbar-left">
        <div className="brand" title="MindSpace — 自由画布式思维导图与知识关系编辑">
          <Logo size={28} />
          <span className="brand-name">MindSpace</span>
        </div>
        <span className="topbar-divider" />
        <div className="project-switcher" ref={menuRef}>
          {renaming ? (
            <input
              ref={renameRef}
              className="project-rename-input"
              value={draftName}
              maxLength={80}
              onChange={(e) => setDraftName(e.target.value)}
              onBlur={commitRename}
              onKeyDown={(e) => {
                e.stopPropagation();
                if (e.key === 'Enter') {
                  e.preventDefault();
                  commitRename();
                } else if (e.key === 'Escape') {
                  e.preventDefault();
                  setRenaming(false);
                }
              }}
              aria-label="项目名称"
            />
          ) : (
            <button
              type="button"
              className="project-name-btn"
              onClick={() => setMenuOpen((v) => !v)}
              title={`${filePath ?? '尚未保存为项目文件'}（点击打开项目菜单）`}
              data-testid="project-menu-button"
            >
              <span className="project-name-text">{name}</span>
              <ChevronDown size={14} />
            </button>
          )}
          {menuOpen && (
            <div className="dropdown project-menu" role="menu">
              <button type="button" className="dropdown-item" onClick={startRename}>
                <Pencil size={14} /> 重命名项目
              </button>
              <button
                type="button"
                className="dropdown-item"
                onClick={() => {
                  setMenuOpen(false);
                  void manager.saveProjectAs();
                }}
              >
                <SaveAll size={14} /> 另存为… <span className="dropdown-shortcut">{modCombo('S', true)}</span>
              </button>
              <div className="dropdown-sep" />
              <div className="dropdown-label">
                <Clock size={12} /> 最近打开
              </div>
              {manager.recents.length === 0 ? (
                <div className="dropdown-empty">暂无最近项目</div>
              ) : (
                <div className="recent-list">
                  {manager.recents.map((item) => (
                    <div key={item.path} className="recent-item">
                      <button
                        type="button"
                        className="recent-open"
                        title={item.path}
                        onClick={() => {
                          setMenuOpen(false);
                          void manager.openRecent(item.path);
                        }}
                      >
                        <span className="recent-name">{item.name}</span>
                        <span className="recent-path">{item.path}</span>
                      </button>
                      <button
                        type="button"
                        className="recent-remove"
                        title="从最近列表移除"
                        aria-label="从最近列表移除"
                        onClick={(e) => {
                          e.stopPropagation();
                          void manager.removeRecent(item.path);
                        }}
                      >
                        <X size={13} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
              <div className="dropdown-sep" />
              <button
                type="button"
                className="dropdown-item"
                onClick={() => {
                  setMenuOpen(false);
                  setShortcutsOpen(true);
                }}
              >
                <Keyboard size={14} /> 快捷键说明
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="topbar-center">
        <div className="btn-group">
          <button type="button" className="tb-icon-btn" onClick={() => undo()} disabled={!canUndo} title={`撤销 (${modCombo('Z')})`} aria-label="撤销">
            <Undo2 size={17} />
          </button>
          <button type="button" className="tb-icon-btn" onClick={() => redo()} disabled={!canRedo} title={`重做 (${REDO_COMBO})`} aria-label="重做">
            <Redo2 size={17} />
          </button>
        </div>
        <span className="topbar-divider thin" />
        <div className="btn-group">
          <button type="button" className="tb-icon-btn" onClick={() => rf.zoomOut({ duration: 150 })} title={`缩小画布 (${modCombo('-')})`} aria-label="缩小画布">
            <ZoomOut size={17} />
          </button>
          <button type="button" className="zoom-value" onClick={() => rf.zoomTo(1, { duration: 150 })} title="重置为 100%（点击）" data-testid="zoom-value">
            {Math.round(zoom * 100)}%
          </button>
          <button type="button" className="tb-icon-btn" onClick={() => rf.zoomIn({ duration: 150 })} title={`放大画布 (${modCombo('=')})`} aria-label="放大画布">
            <ZoomIn size={17} />
          </button>
        </div>
        <div className="btn-group">
          <button type="button" className="tb-icon-btn" onClick={fitAll} title={`适应全部内容 (${modCombo('0')})`} aria-label="适应全部内容">
            <Maximize size={16} />
          </button>
          <button type="button" className="tb-icon-btn" onClick={fitSelection} title="适应选中内容" aria-label="适应选中内容">
            <Scan size={16} />
          </button>
        </div>
      </div>

      <div className="topbar-right">
        <span className={`save-status is-${status.cls}`} title={statusTitle} data-testid="save-status">
          {status.icon}
          <span>{status.label}</span>
        </span>
        <span className="topbar-divider thin" />
        <button type="button" className="top-btn" onClick={() => void manager.newProject()} title={`新建项目 (${modCombo('N')})`}>
          <FilePlus2 size={15} /> <span>新建</span>
        </button>
        <button type="button" className="top-btn" onClick={() => void manager.openProject()} title={`打开项目 (${modCombo('O')})`}>
          <FolderOpen size={15} /> <span>打开</span>
        </button>
        <button
          type="button"
          className="top-btn top-btn-primary"
          onClick={() => void manager.saveProject()}
          title={`保存项目 (${modCombo('S')})`}
          data-testid="save-button"
        >
          <Save size={15} /> <span>保存</span>
        </button>
        <span className="topbar-divider thin" />
        <button type="button" className="top-btn" onClick={() => openExport('png')} title="导出为 PNG 图片" data-testid="export-png-button">
          <FileImage size={15} /> <span>PNG</span>
        </button>
        <button type="button" className="top-btn" onClick={() => openExport('pdf')} title="导出为 PDF 文档" data-testid="export-pdf-button">
          <FileText size={15} /> <span>PDF</span>
        </button>
      </div>
    </header>
  );
}
