import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useEditorEvidence } from './editor-evidence';
import type { Windows } from '../mac-desktop/use-windows';
import type { FileData, PracticeLink } from './use-practice-link';
import { projectFiles, statementPath, validatePath } from './workspace-files';

const blank = { path: '', text: '' };
type Change = {
  path: string;
  create?: boolean;
  close?: string;
  target?: 'orca' | 'vsc';
};

export function useWorkFiles(
  link: PracticeLink,
  windows: Windows,
  running: boolean,
  blocked: boolean,
  confirmDiscard: () => void,
  initialTarget: 'orca' | 'vsc' = 'vsc',
  evidenceEnabled = false,
) {
  const { files, opened, saved, send, connected } = link;
  const evidence = useEditorEvidence(
    evidenceEnabled && running && !blocked
      ? (data) => {
          send({ type: 'web.action', data });
        }
      : undefined,
  );
  const [tabs, setTabs] = useState<string[]>([]);
  const [draft, setDraft] = useState<FileData>(blank);
  const [lastSaved, setLastSaved] = useState<FileData>(blank);
  const [preview, setPreview] = useState<FileData | null>(null);
  const opening = useRef<{ requestId: string; target: 'orca' | 'vsc' } | null>(
    null,
  );
  const refreshing = useRef<string | null>(null);
  const previewing = useRef<string | null>(null);
  const writing = useRef<{ id: string; data: FileData } | null>(null);
  const next = useRef<Change | null>(null);
  const initial = useRef(true);
  const previousFiles = useRef(files);
  const dirty = draft.path !== lastSaved.path || draft.text !== lastSaved.text;
  const statement = useMemo(() => statementPath(files), [files]);
  const entries = useMemo(
    () => projectFiles(files, draft, dirty),
    [files, draft, dirty],
  );

  const read = useCallback(
    (
      path: string,
      target: 'orca' | 'vsc' | 'browser' = 'vsc',
      automatic = false,
    ) => {
      if (!running || !path) return;
      const requestId = crypto.randomUUID();
      if (
        send({
          type: 'file.read',
          requestId,
          data: { path, ...(automatic ? { automatic: true } : {}) },
        })
      ) {
        if (target === 'browser') previewing.current = requestId;
        else opening.current = { requestId, target };
      }
    },
    [running, send],
  );

  useEffect(() => {
    if (!connected || !running || !statement || !initial.current) return;
    initial.current = false;
    read(statement, initialTarget, true);
  }, [connected, running, statement, read, initialTarget]);

  useEffect(() => {
    if (!opened) return;
    const loaded = { path: opened.path, text: opened.text };
    if (refreshing.current === opened.requestId) {
      refreshing.current = null;
      if (!dirty && draft.path === loaded.path) {
        setDraft(loaded);
        setLastSaved(loaded);
      }
    } else if (previewing.current === opened.requestId) {
      previewing.current = null;
      setPreview(loaded);
      windows.open('browser');
      send({ type: 'web.action', data: { action: 'preview' } });
    } else if (opening.current?.requestId === opened.requestId) {
      const { target } = opening.current;
      opening.current = null;
      setDraft(loaded);
      setLastSaved(loaded);
      setTabs((list) =>
        list.includes(loaded.path) ? list : [...list, loaded.path],
      );
      windows.open(target);
    }
  }, [opened, windows, send, dirty, draft.path]);

  useEffect(() => {
    if (saved && writing.current?.id === saved.requestId) {
      setLastSaved(writing.current.data);
      writing.current = null;
    }
  }, [saved]);

  useEffect(() => {
    if (previousFiles.current === files) return;
    const names = new Set(files.map((file) => file.path));
    const removed = new Set(
      previousFiles.current
        .filter((file) => !names.has(file.path))
        .map((file) => file.path),
    );
    previousFiles.current = files;
    if (
      !dirty &&
      draft.path &&
      names.has(draft.path) &&
      !opening.current &&
      running &&
      connected
    ) {
      const requestId = crypto.randomUUID();
      if (
        send({
          type: 'file.read',
          requestId,
          data: { path: draft.path, automatic: true },
        })
      )
        refreshing.current = requestId;
    }
    if (!removed.size) return;
    // Finder나 CLI가 삭제한 파일은 닫되 아직 저장하지 않은 편집 내용은 보존한다.
    setTabs((list) =>
      list.filter(
        (name) => !removed.has(name) || (dirty && name === draft.path),
      ),
    );
    if (preview && removed.has(preview.path)) setPreview(null);
    if (removed.has(draft.path)) {
      if (!dirty) setDraft(blank);
      setLastSaved(blank);
      writing.current = null;
    }
  }, [files, draft.path, dirty, preview, send, running, connected]);

  function save() {
    if (!dirty || !draft.path || blocked) return;
    evidence.finish();
    const id = crypto.randomUUID();
    if (send({ type: 'file.write', requestId: id, data: draft }))
      writing.current = { id, data: draft };
  }

  function change(action: Change, discard = false) {
    initial.current = false;
    const { path, create, close, target = 'vsc' } = action;
    if (path === draft.path && dirty && !close) {
      windows.open(target);
      return;
    }
    if (dirty && !discard) {
      next.current = action;
      confirmDiscard();
      return;
    }
    evidence.finish();
    if (discard && evidenceEnabled && running && dirty)
      send({
        type: 'web.action',
        data: { action: 'edit.discard', path: draft.path },
      });
    opening.current = null;
    const remaining = tabs.filter(
      (tab) => tab !== close && (tab !== draft.path || lastSaved.path === tab),
    );
    if (create || !path || close || discard) {
      setTabs(create ? [...remaining, path] : remaining);
      setDraft(create ? { path, text: '' } : blank);
      setLastSaved(blank);
      writing.current = null;
    }
    if (create) windows.open(target);
    else read(path, target);
  }

  function closeTab(name: string) {
    const remaining = tabs.filter((tab) => tab !== name);
    if (name !== draft.path) setTabs(remaining);
    else
      change({
        path:
          remaining[Math.min(tabs.indexOf(name), remaining.length - 1)] ?? '',
        close: name,
      });
  }

  return {
    editorEvents: evidence.bind({ path: draft.path }, draft.text),
    finishEdit: evidence.finish,
    shared: {
      files: entries,
      editable: entries,
      validatePath,
      onCreate: (path: string) => change({ path, create: true }),
      onOpen: (path: string) => change({ path }),
    },
    statement,
    draft,
    dirty,
    tabs,
    closeTab,
    preview,
    previewHtml: (path: string) => read(path, 'browser'),
    openInOrca: (path: string) => change({ path, target: 'orca' }),
    changePath(path: string) {
      opening.current = null;
      writing.current = null;
      setTabs([
        ...tabs.filter((tab) => tab !== draft.path || lastSaved.path === tab),
        path,
      ]);
      setDraft({ path, text: draft.text });
    },
    edit(text: string) {
      // 느린 열기 응답이 그사이 입력한 내용을 덮어쓰지 않게 한다.
      opening.current = null;
      setDraft({ ...draft, text });
    },
    save,
    discard() {
      if (next.current) change(next.current, true);
      next.current = null;
    },
  };
}
