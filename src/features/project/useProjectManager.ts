import { useCallback, useEffect, useRef, useState } from 'react';
import { useReactFlow } from '@xyflow/react';
import { APP_VERSION, AUTOSAVE_DELAY } from '../../shared/constants';
import { SCHEMA_VERSION, type CanvasNode, type MindEdge, type ProjectFile } from '../../shared/types';
import type { RecentProject } from '../../shared/ipc';
import { parseProject, serializeProject } from '../../lib/project';
import { useDocStore } from '../../store/documentStore';
import { useUiStore } from '../../store/uiStore';

function buildProjectFile(): ProjectFile {
  const s = useDocStore.getState();
  return {
    schemaVersion: SCHEMA_VERSION,
    meta: {
      id: s.projectId,
      name: s.name,
      createdAt: s.createdAt,
      updatedAt: new Date().toISOString(),
    },
    canvas: { ...s.canvas },
    viewport: { ...s.viewport },
    nodes: s.nodes as CanvasNode[],
    edges: s.edges as MindEdge[],
  };
}

export interface ProjectManager {
  ready: boolean;
  recents: RecentProject[];
  appVersion: string;
  newProject: () => Promise<boolean>;
  openProject: () => Promise<boolean>;
  openRecent: (filePath: string) => Promise<boolean>;
  removeRecent: (filePath: string) => Promise<void>;
  saveProject: (options?: { silent?: boolean }) => Promise<boolean>;
  saveProjectAs: () => Promise<boolean>;
  flushBeforeClose: () => Promise<boolean>;
}

/** Handles project lifecycle: startup restore, open/new/save, autosave and close flushing. */
export function useProjectManager(): ProjectManager {
  const [recents, setRecents] = useState<RecentProject[]>([]);
  const [appVersion, setAppVersion] = useState(APP_VERSION);
  const [ready, setReady] = useState(false);
  const readyRef = useRef(false);
  const saveChainRef = useRef<Promise<boolean>>(Promise.resolve(true));
  const notify = useUiStore((s) => s.notify);
  const rf = useReactFlow();

  const markReady = useCallback((value: boolean) => {
    readyRef.current = value;
    setReady(value);
  }, []);

  const refreshRecents = useCallback(async () => {
    try {
      const state = await window.mindspace.getAppState();
      setRecents(state.recentProjects);
    } catch {
      /* ignore */
    }
  }, []);

  /** Queues save operations so two writes never race. */
  const enqueue = useCallback((task: () => Promise<boolean>): Promise<boolean> => {
    const next = saveChainRef.current.then(task, task);
    saveChainRef.current = next.catch(() => false);
    return next;
  }, []);

  const doSave = useCallback(
    async (options: { saveAs?: boolean; silent?: boolean }): Promise<boolean> => {
      const { saveAs = false, silent = false } = options;
      try {
        const before = useDocStore.getState();
        if (!saveAs && !before.dirty && before.filePath) return true;
        const content = serializeProject(buildProjectFile());
        const suggested = `${before.name}.mindspace`;
        before.markSaving();
        const result =
          saveAs || !before.filePath
            ? await window.mindspace.saveProjectAs(content, suggested)
            : await window.mindspace.saveProject(before.filePath, content, suggested);
        if (result.canceled) {
          useDocStore.setState((s) => ({
            saveStatus: s.dirty ? 'dirty' : 'saved',
            savingRev: null,
          }));
          return false;
        }
        if (result.error || !result.path) {
          const message = result.error ?? '保存失败';
          useDocStore.getState().markSaveError(message);
          notify('error', message);
          return false;
        }
        useDocStore.getState().markSaved(result.path);
        try {
          await window.mindspace.clearRecovery();
        } catch {
          /* non fatal */
        }
        try {
          const recent = await window.mindspace.addRecent(result.path, useDocStore.getState().name);
          setRecents(recent);
        } catch {
          /* non fatal */
        }
        if (!silent) notify('success', `已保存：${result.path}`);
        return true;
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        useDocStore.getState().markSaveError(message);
        notify('error', `保存失败：${message}`);
        return false;
      }
    },
    [notify],
  );

  const saveProject = useCallback(
    (options?: { silent?: boolean }) => enqueue(() => doSave({ saveAs: false, silent: options?.silent })),
    [doSave, enqueue],
  );

  const saveProjectAs = useCallback(() => enqueue(() => doSave({ saveAs: true })), [doSave, enqueue]);

  /** Asks the user what to do with unsaved changes. */
  const resolveUnsaved = useCallback(async (): Promise<'proceed' | 'cancel'> => {
    if (!useDocStore.getState().dirty) return 'proceed';
    const choice = await useUiStore.getState().askConfirm({
      title: '有未保存的更改',
      message: '当前项目包含尚未保存的更改。要先保存再继续吗？',
      confirmLabel: '保存并继续',
      alternateLabel: '不保存',
      cancelLabel: '取消',
    });
    if (choice === 'cancel') return 'cancel';
    if (choice === 'alternate') return 'proceed';
    const saved = await saveProject({ silent: true });
    return saved ? 'proceed' : 'cancel';
  }, [saveProject]);

  const fitAfterLoad = useCallback(
    (project: ProjectFile) => {
      if (project.nodes.length === 0) return;
      const vp = project.viewport;
      if (Math.abs(vp.x) < 0.01 && Math.abs(vp.y) < 0.01 && Math.abs(vp.zoom - 1) < 0.001) {
        setTimeout(() => {
          try {
            void rf.fitView({ padding: 0.18, duration: 0 });
          } catch {
            /* ignore */
          }
        }, 120);
      }
    },
    [rf],
  );

  const loadFromContent = useCallback(
    async (content: string, filePath: string | null, options?: { dirty?: boolean }): Promise<ProjectFile> => {
      const project = parseProject(content);
      useDocStore.getState().loadProject(project, filePath, options);
      useUiStore.getState().setTool('select');
      useUiStore.getState().setGuides([]);
      useUiStore.getState().setEditingNode(null);
      useUiStore.getState().setEditingEdge(null);
      fitAfterLoad(project);
      return project;
    },
    [fitAfterLoad],
  );

  const newProject = useCallback(async (): Promise<boolean> => {
    const decision = await resolveUnsaved();
    if (decision === 'cancel') return false;
    try {
      await window.mindspace.clearRecovery();
    } catch {
      /* ignore */
    }
    useDocStore.getState().newProject();
    useUiStore.getState().setTool('select');
    useUiStore.getState().setGuides([]);
    useUiStore.getState().setEditingNode(null);
    useUiStore.getState().setEditingEdge(null);
    notify('info', '已创建新项目');
    return true;
  }, [notify, resolveUnsaved]);

  const openProject = useCallback(async (): Promise<boolean> => {
    const decision = await resolveUnsaved();
    if (decision === 'cancel') return false;
    try {
      const result = await window.mindspace.openProjectDialog();
      if (result.canceled) return false;
      if (result.error || !result.content || !result.path) {
        notify('error', result.error ?? '打开项目失败');
        return false;
      }
      const project = await loadFromContent(result.content, result.path);
      try {
        const recent = await window.mindspace.addRecent(result.path, project.meta.name);
        setRecents(recent);
        await window.mindspace.clearRecovery();
      } catch {
        /* non fatal */
      }
      notify('success', `已打开：${project.meta.name}`);
      return true;
    } catch (err) {
      notify('error', `打开项目失败：${err instanceof Error ? err.message : String(err)}`);
      return false;
    }
  }, [loadFromContent, notify, resolveUnsaved]);

  const openRecent = useCallback(
    async (filePath: string): Promise<boolean> => {
      const decision = await resolveUnsaved();
      if (decision === 'cancel') return false;
      try {
        const result = await window.mindspace.openProjectPath(filePath);
        if (result.canceled) return false;
        if (result.error || !result.content) {
          notify('error', result.error ?? '打开项目失败，文件可能已被移动或删除');
          setRecents(await window.mindspace.removeRecent(filePath));
          return false;
        }
        const project = await loadFromContent(result.content, result.path ?? filePath);
        const recent = await window.mindspace.addRecent(result.path ?? filePath, project.meta.name);
        setRecents(recent);
        await window.mindspace.clearRecovery();
        notify('success', `已打开：${project.meta.name}`);
        return true;
      } catch (err) {
        notify('error', `打开项目失败：${err instanceof Error ? err.message : String(err)}`);
        return false;
      }
    },
    [loadFromContent, notify, resolveUnsaved],
  );

  const removeRecent = useCallback(async (filePath: string): Promise<void> => {
    try {
      setRecents(await window.mindspace.removeRecent(filePath));
    } catch {
      /* ignore */
    }
  }, []);

  const flushBeforeClose = useCallback(async (): Promise<boolean> => {
    const state = useDocStore.getState();
    if (!state.dirty) return true;
    if (state.filePath) {
      return enqueue(() => doSave({ silent: true }));
    }
    try {
      const content = serializeProject(buildProjectFile());
      const result = await window.mindspace.writeRecovery(content, null);
      return result.ok;
    } catch {
      return false;
    }
  }, [doSave, enqueue]);

  /* ---------------- startup restore ---------------- */
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const app = await window.mindspace.getAppState();
        if (cancelled) return;
        setRecents(app.recentProjects);
        setAppVersion(app.version);
        if (app.recovery) {
          try {
            await loadFromContent(app.recovery.content, app.recovery.projectPath, { dirty: true });
            notify('info', '已恢复上次未保存的编辑内容');
            markReady(true);
            return;
          } catch {
            /* corrupted recovery: fall through to last project */
          }
        }
        if (app.lastProjectPath) {
          const result = await window.mindspace.openProjectPath(app.lastProjectPath);
          if (!cancelled && !result.canceled && result.content) {
            try {
              await loadFromContent(result.content, result.path ?? app.lastProjectPath);
              markReady(true);
              return;
            } catch (err) {
              notify('error', `上次的项目无法打开：${err instanceof Error ? err.message : String(err)}`);
            }
          }
        }
        if (!cancelled) {
          useDocStore.getState().newProject();
          markReady(true);
        }
      } catch (err) {
        if (!cancelled) {
          notify('error', `初始化失败：${err instanceof Error ? err.message : String(err)}`);
          markReady(true);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* ---------------- autosave ---------------- */
  const rev = useDocStore((s) => s.rev);
  const dirty = useDocStore((s) => s.dirty);
  const filePath = useDocStore((s) => s.filePath);

  useEffect(() => {
    if (!ready || !dirty) return;
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      if (cancelled) return;
      const state = useDocStore.getState();
      if (!state.dirty) return;
      // 1. Always keep a crash-recovery snapshot of unsaved edits.
      try {
        const content = serializeProject(buildProjectFile());
        await window.mindspace.writeRecovery(content, state.filePath);
      } catch {
        /* recovery is best-effort */
      }
      // 2. If the project already lives on disk, autosave it there too.
      const latest = useDocStore.getState();
      if (!cancelled && latest.filePath && latest.dirty) {
        await saveProject({ silent: true });
      }
    }, AUTOSAVE_DELAY);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
    // rev/filePath drive rescheduling; saveProject is stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rev, dirty, filePath, ready]);

  /* ---------------- window title ---------------- */
  const name = useDocStore((s) => s.name);
  const saveStatus = useDocStore((s) => s.saveStatus);
  useEffect(() => {
    const marker = dirty && saveStatus !== 'saving' ? '● ' : '';
    const title = `${marker}${name} — MindSpace`;
    document.title = title;
    try {
      window.mindspace.setTitle(title);
      window.mindspace.setDirty(dirty);
    } catch {
      /* ignore */
    }
  }, [name, dirty, saveStatus]);

  /* ---------------- close flush ---------------- */
  const flushRef = useRef(flushBeforeClose);
  flushRef.current = flushBeforeClose;
  useEffect(() => {
    const off = window.mindspace.onBeforeClose(() => {
      void (async () => {
        try {
          const ok = await flushRef.current();
          if (ok) {
            window.mindspace.confirmClose();
          } else {
            window.mindspace.cancelClose();
            notify('error', '保存失败，已取消关闭。请检查磁盘空间或文件权限后重试。');
          }
        } catch (err) {
          window.mindspace.cancelClose();
          notify('error', `关闭前保存失败：${err instanceof Error ? err.message : String(err)}`);
        }
      })();
    });
    return off;
  }, [notify]);

  // Refresh recent list when the window regains focus (files may have changed on disk).
  useEffect(() => {
    const onFocus = () => {
      void refreshRecents();
    };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [refreshRecents]);

  return {
    ready,
    recents,
    appVersion,
    newProject,
    openProject,
    openRecent,
    removeRecent,
    saveProject,
    saveProjectAs,
    flushBeforeClose,
  };
}
