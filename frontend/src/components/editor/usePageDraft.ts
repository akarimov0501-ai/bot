import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import {
  ApiError,
  deletePageDraftApi,
  fetchPageEditorApi,
  publishPageApi,
  savePageDraftApi,
} from '@/api/client';
import { normalizeThemeConfig } from '@/data/shopStore';
import type { ThemeConfig } from '@/types';

const HISTORY_LIMIT = 60;
/** Shu vaqt ichida bitta matnga yozilganlar bitta "orqaga" qadami bo'ladi. */
const MERGE_MS = 1500;
const AUTOSAVE_MS = 1200;

export type UpdateConfig = (change: (config: ThemeConfig) => ThemeConfig, key?: string) => void;

interface History {
  past: ThemeConfig[];
  present: ThemeConfig;
  future: ThemeConfig[];
  key?: string;
  at: number;
}

type HistoryAction =
  | { type: 'reset'; config: ThemeConfig }
  | { type: 'update'; change: (config: ThemeConfig) => ThemeConfig; key?: string; at: number }
  | { type: 'undo' }
  | { type: 'redo' };

function historyReducer(state: History, action: HistoryAction): History {
  const { past, present, future } = state;
  switch (action.type) {
    case 'reset':
      return { past: [], present: action.config, future: [], at: 0 };
    case 'update': {
      const next = action.change(present);
      if (next === present) return state;
      const merge =
        action.key !== undefined && action.key === state.key && action.at - state.at < MERGE_MS;
      return {
        past: merge ? past : [...past, present].slice(-HISTORY_LIMIT),
        present: next,
        future: [],
        key: action.key,
        at: action.at,
      };
    }
    case 'undo':
      if (!past.length) return state;
      return {
        past: past.slice(0, -1),
        present: past[past.length - 1],
        future: [present, ...future],
        at: 0,
      };
    case 'redo':
      if (!future.length) return state;
      return { past: [...past, present], present: future[0], future: future.slice(1), at: 0 };
  }
}

export type SaveState = 'saved' | 'saving' | 'error';

/** Dizayn boshqa joyda o'zgargan: sotuvchi qaysi biri qolishini tanlaydi. */
interface Conflict {
  mine: ThemeConfig;
  published: ThemeConfig;
}

const errorText = (e: unknown) =>
  e instanceof ApiError ? e.message : "Internetga ulanib bo'lmadi";

/**
 * Tahrirlanayotgan sahifa: o'zgarishlar tarixi, qoralamani avtomatik saqlash va chop etish.
 */
export function usePageDraft(slug: string) {
  const [history, dispatch] = useReducer(historyReducer, null, () => ({
    past: [],
    present: normalizeThemeConfig(null),
    future: [],
    at: 0,
  }));
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [published, setPublished] = useState('');
  const [saveState, setSaveState] = useState<SaveState>('saved');
  const [saveError, setSaveError] = useState('');
  const [publishing, setPublishing] = useState(false);
  const [conflict, setConflict] = useState<Conflict | null>(null);

  const config = history.present;
  const serialized = useMemo(() => JSON.stringify(config), [config]);
  const latest = useRef({ config, serialized });
  latest.current = { config, serialized };
  /** Serverdagi holat: `saved` — sahifa qayta ochilsa chiqadigan dizayn. */
  const server = useRef({ rev: 0, published: '', saved: '' });
  const running = useRef<Promise<boolean> | null>(null);

  const load = useCallback(async () => {
    const state = await fetchPageEditorApi(slug);
    const live = normalizeThemeConfig(state.theme_config);
    const liveJson = JSON.stringify(live);
    server.current = { rev: state.theme_rev, published: liveJson, saved: liveJson };
    setPublished(liveJson);
    return { state, live };
  }, [slug]);

  const start = useCallback(async () => {
    setLoaded(false);
    setLoadError('');
    try {
      const { state, live } = await load();
      const draft = state.draft && normalizeThemeConfig(state.draft.config);
      if (draft && state.draft?.base_rev === state.theme_rev) {
        server.current.saved = JSON.stringify(draft);
        dispatch({ type: 'reset', config: draft });
      } else {
        dispatch({ type: 'reset', config: live });
        if (draft) setConflict({ mine: draft, published: live });
      }
      setLoaded(true);
    } catch (e) {
      setLoadError(errorText(e));
    }
  }, [load]);

  useEffect(() => {
    start();
  }, [start]);

  const handleFailure = useCallback(
    async (e: unknown) => {
      setSaveState('error');
      setSaveError(errorText(e));
      if (e instanceof ApiError && e.status === 409) {
        try {
          const mine = latest.current.config;
          const { live } = await load();
          setConflict({ mine, published: live });
        } catch {
          /* keyingi urinishda qayta so'raladi */
        }
      }
    },
    [load],
  );

  /** Qoralamani saqlaydi. Saqlash ketayotganda yozilgan o'zgarishlar ham shu yerda ketadi. */
  const flush = useCallback((): Promise<boolean> => {
    const save = async () => {
      try {
        while (latest.current.serialized !== server.current.saved) {
          const { config: next, serialized: json } = latest.current;
          setSaveState('saving');
          if (json === server.current.published) await deletePageDraftApi(slug);
          else await savePageDraftApi(slug, next, server.current.rev);
          server.current.saved = json;
        }
        setSaveState('saved');
        setSaveError('');
        return true;
      } catch (e) {
        await handleFailure(e);
        return false;
      }
    };
    if (!running.current) {
      running.current = save().finally(() => {
        running.current = null;
      });
    }
    return running.current;
  }, [slug, handleFailure]);

  const isUnsaved = loaded && !conflict && serialized !== server.current.saved;

  useEffect(() => {
    if (!loaded || conflict || serialized === server.current.saved) return;
    const timer = window.setTimeout(flush, AUTOSAVE_MS);
    return () => window.clearTimeout(timer);
  }, [serialized, loaded, conflict, flush]);

  // Telegram oynasi ogohlantirmasdan yopiladi: fonga o'tishi bilan saqlab qo'yamiz
  const canFlush = useRef(false);
  canFlush.current = loaded && !conflict;
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === 'hidden' && canFlush.current) flush();
    };
    document.addEventListener('visibilitychange', onHide);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      if (canFlush.current) flush();
    };
  }, [flush]);

  useEffect(() => {
    if (!isUnsaved) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [isUnsaved]);

  const publish = async (): Promise<boolean> => {
    setPublishing(true);
    try {
      // Yo'ldagi qoralama chop etilganidan keyin yetib borib, eskisini qaytarmasin
      await running.current;
      const { config: next, serialized: json } = latest.current;
      const state = await publishPageApi(slug, next, server.current.rev);
      server.current = { rev: state.theme_rev, published: json, saved: json };
      setPublished(json);
      setSaveState('saved');
      setSaveError('');
      return true;
    } catch (e) {
      await handleFailure(e);
      return false;
    } finally {
      setPublishing(false);
    }
  };

  /** Xaridorlar ko'rib turgan holatga qaytadi. "Orqaga" bilan qoralamani tiklasa bo'ladi. */
  const revertToPublished = () => {
    const live = normalizeThemeConfig(JSON.parse(server.current.published) as ThemeConfig);
    dispatch({ type: 'update', change: () => live, at: Date.now() });
  };

  const resolveConflict = async (keep: 'mine' | 'published') => {
    if (!conflict) return;
    dispatch({ type: 'reset', config: conflict[keep] });
    if (keep === 'mine') {
      server.current.saved = '';
    } else {
      try {
        await deletePageDraftApi(slug);
      } catch (e) {
        setSaveError(errorText(e));
        return;
      }
      setSaveState('saved');
    }
    setSaveError('');
    setConflict(null);
  };

  const update = useCallback<UpdateConfig>(
    (change, key) => dispatch({ type: 'update', change, key, at: Date.now() }),
    [],
  );

  return {
    config,
    update,
    undo: () => dispatch({ type: 'undo' }),
    redo: () => dispatch({ type: 'redo' }),
    canUndo: history.past.length > 0,
    canRedo: history.future.length > 0,
    loaded,
    loadError,
    retryLoad: start,
    saveState: isUnsaved && saveState === 'saved' ? ('saving' as SaveState) : saveState,
    saveError,
    flush,
    hasChanges: loaded && serialized !== published,
    publishing,
    publish,
    revertToPublished,
    conflict: conflict !== null,
    resolveConflict,
  };
}
