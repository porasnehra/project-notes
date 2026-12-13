import type {
  ExtensionSettings,
  GeminiModelId,
  PrintPreferences,
  StudyGuide,
} from '../types/notes';

const SETTINGS_KEY = 'lecturesnap_settings';
const GUIDE_KEY_PREFIX = 'lecturesnap_guide_';
const LATEST_VIDEO_ID_KEY = 'lecturesnap_latest_video_id';
const LEGACY_LATEST_GUIDE_KEY = 'lecturesnap_latest_guide';
const PRINT_PAYLOAD_KEY = 'lecturesnap_print_payload';

const IDB_NAME = 'lecturesnap_db';
const IDB_STORE = 'kv';
const IDB_VERSION = 1;

export const DEFAULT_SETTINGS: ExtensionSettings = {
  apiKey: '',
  model: 'gemini-3.8-flash',
};

export const AVAILABLE_MODELS: Array<{ id: GeminiModelId; label: string; description: string }> = [
  {
    id: 'gemini-3.8-flash',
    label: 'Gemini 3.8 Flash',
    description: 'Fast, high-accuracy multimodal default',
  },
  {
    id: 'gemini-3.5-flash-lite',
    label: 'Gemini 3.5 Flash-Lite',
    description: 'Ultra-fast, lowest cost for long lectures',
  },
  {
    id: 'gemini-4-hydrogen',
    label: 'Gemini 4 Hydrogen',
    description: 'Frontier speed and dense diagram reasoning',
  },
  {
    id: 'gemini-4-argon',
    label: 'Gemini 4 Argon',
    description: 'Deepest mathematical and formula reasoning',
  },
];

function hasChromeStorage(): boolean {
  return typeof chrome !== 'undefined' && Boolean(chrome.storage?.local);
}

function hasIndexedDb(): boolean {
  return typeof indexedDB !== 'undefined';
}

function openIdb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(IDB_NAME, IDB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Failed to open IndexedDB'));
  });
}

async function idbGet<T>(key: string): Promise<T | null> {
  if (!hasIndexedDb()) {
    return null;
  }
  const db = await openIdb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readonly');
    const store = tx.objectStore(IDB_STORE);
    const req = store.get(key);
    req.onsuccess = () => {
      db.close();
      resolve((req.result as T | undefined) ?? null);
    };
    req.onerror = () => {
      db.close();
      reject(req.error ?? new Error('IndexedDB read failed'));
    };
  });
}

async function idbSet<T>(key: string, value: T): Promise<void> {
  if (!hasIndexedDb()) {
    return;
  }
  const db = await openIdb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readwrite');
    const store = tx.objectStore(IDB_STORE);
    store.put(value, key);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error('IndexedDB write failed'));
    };
  });
}

export async function clearLegacyGuideStorage(): Promise<void> {
  if (!hasChromeStorage()) {
    return;
  }
  const all = await chrome.storage.local.get(null);
  const keysToRemove = Object.keys(all).filter(
    (key) =>
      key === LEGACY_LATEST_GUIDE_KEY ||
      key === LATEST_VIDEO_ID_KEY ||
      key === PRINT_PAYLOAD_KEY ||
      key.startsWith(GUIDE_KEY_PREFIX)
  );
  if (keysToRemove.length > 0) {
    await chrome.storage.local.remove(keysToRemove);
  }
}

export function slimGuideForPrint(guide: StudyGuide): StudyGuide {
  return {
    ...guide,
    sections: guide.sections.map((section) => {
      const idx = Math.max(0, Math.min(section.candidates.length - 1, section.bestFrameIndex));
      const activeFrame = section.candidates[idx];
      return {
        ...section,
        bestFrameIndex: 0,
        candidates: activeFrame ? [activeFrame] : [],
      };
    }),
  };
}

export async function getSettings(): Promise<ExtensionSettings> {
  if (!hasChromeStorage()) {
    return DEFAULT_SETTINGS;
  }
  const result = await chrome.storage.local.get(SETTINGS_KEY);
  const stored = result[SETTINGS_KEY] as Partial<ExtensionSettings> | undefined;
  return {
    apiKey: typeof stored?.apiKey === 'string' ? stored.apiKey : '',
    model: stored?.model && AVAILABLE_MODELS.some((m) => m.id === stored.model)
      ? stored.model
      : DEFAULT_SETTINGS.model,
  };
}

export async function saveSettings(settings: ExtensionSettings): Promise<void> {
  if (!hasChromeStorage()) {
    return;
  }
  await chrome.storage.local.set({
    [SETTINGS_KEY]: {
      apiKey: settings.apiKey.trim(),
      model: settings.model,
    },
  });
}

export async function saveStudyGuide(guide: StudyGuide): Promise<void> {
  await clearLegacyGuideStorage().catch(() => {});
  if (hasIndexedDb()) {
    await idbSet(`${GUIDE_KEY_PREFIX}${guide.videoId}`, guide);
    await idbSet(LATEST_VIDEO_ID_KEY, guide.videoId);
    return;
  }
  if (hasChromeStorage()) {
    await chrome.storage.local.set({
      [`${GUIDE_KEY_PREFIX}${guide.videoId}`]: guide,
      [LATEST_VIDEO_ID_KEY]: guide.videoId,
    });
  }
}

export async function getStudyGuide(videoId?: string): Promise<StudyGuide | null> {
  if (hasIndexedDb()) {
    let targetId = videoId;
    if (!targetId) {
      targetId = (await idbGet<string>(LATEST_VIDEO_ID_KEY)) ?? undefined;
    }
    if (targetId) {
      const found = await idbGet<StudyGuide>(`${GUIDE_KEY_PREFIX}${targetId}`);
      if (found) {
        return found;
      }
    }
  }
  if (!hasChromeStorage()) {
    return null;
  }
  const legacy = await chrome.storage.local.get(LEGACY_LATEST_GUIDE_KEY);
  return (legacy[LEGACY_LATEST_GUIDE_KEY] as StudyGuide | undefined) ?? null;
}

export interface PrintPayload {
  guide: StudyGuide;
  preferences: PrintPreferences;
}

export async function savePrintPayload(payload: PrintPayload): Promise<void> {
  const slimPayload: PrintPayload = {
    guide: slimGuideForPrint(payload.guide),
    preferences: payload.preferences,
  };

  if (hasIndexedDb()) {
    await idbSet(PRINT_PAYLOAD_KEY, slimPayload);
    return;
  }
  if (hasChromeStorage()) {
    await chrome.storage.local.set({ [PRINT_PAYLOAD_KEY]: slimPayload });
  }
}

export async function getPrintPayload(): Promise<PrintPayload | null> {
  if (hasIndexedDb()) {
    const found = await idbGet<PrintPayload>(PRINT_PAYLOAD_KEY);
    if (found) {
      return found;
    }
  }
  if (hasChromeStorage()) {
    const result = await chrome.storage.local.get(PRINT_PAYLOAD_KEY);
    if (result[PRINT_PAYLOAD_KEY]) {
      return result[PRINT_PAYLOAD_KEY] as PrintPayload;
    }
  }
  return null;
}
