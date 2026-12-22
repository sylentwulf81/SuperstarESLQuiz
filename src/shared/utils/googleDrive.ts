import firebaseConfig from '../../../firebase-applet-config.json';
import type { DeckFormat, Question } from '@/shared/types';

export interface SavedQuestionSet {
  questions: Question[];
  lessonGoal?: string;
  updatedAt?: string;
  activeBankId?: string;
  activeBankName?: string;
}

export interface CloudQuestionBank {
  id: string;
  name: string;
  lessonGoal: string;
  questions: Question[];
  updatedAt: string;
  /** Library folder name; empty or missing means unfiled. */
  folder?: string;
  /** Optional short note shown on the deck card. */
  description?: string;
  /** Deck structure category: numbered blocks (Super Quiz Adventure) or 50 US states (Invade the USA). */
  format?: DeckFormat;
}

export interface SaveBankResult {
  saved: CloudQuestionBank | null;
  error?: string;
}

export const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
export const SUPERSTAR_FOLDER_NAME = 'SuperstarESL';
const LEGACY_SUPERSTAR_FOLDER_NAME = 'Superstar ESL';
export const ACTIVE_BOARDS_FOLDER_NAME = 'Active Boards';

export const DRIVE_TOKEN_STORAGE_KEY = 'superstar_gdrive_token_v1';
const ROOT_FOLDER_STORAGE_PREFIX = 'superstar_gdrive_folder_v2_';
const ACTIVE_FOLDER_STORAGE_PREFIX = 'superstar_gdrive_active_folder_v1_';
const DRIVE_API_BASE = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_BASE = 'https://www.googleapis.com/upload/drive/v3';
const DRIVE_TIMEOUT_MS = 15_000;
const GIS_SCRIPT_URL = 'https://accounts.google.com/gsi/client';
const GIS_TIMEOUT_MS = 4_000;
const INTERACTIVE_GIS_TIMEOUT_MS = 15_000;
const GAPI_SCRIPT_URL = 'https://apis.google.com/js/api.js';
const GAPI_TIMEOUT_MS = 10_000;

export type DrivePickedFileResult =
  | { status: 'picked'; fileId: string; fileName: string; content: string }
  | { status: 'cancelled' }
  | { status: 'needs_auth' }
  | { status: 'error'; error: string };

interface StoredDriveToken {
  accessToken: string;
  email?: string;
  expiresAt: number;
}

let memoryToken: StoredDriveToken | null = null;
const rootFolderCache = new Map<string, string>();
const activeBoardsFolderCache = new Map<string, string>();
const rootFolderPromises = new Map<string, Promise<string>>();
const activeBoardsFolderPromises = new Map<string, Promise<string>>();
const fileIdCache = new Map<string, string>();
const authExpiredListeners = new Set<() => void>();
let gisLoadPromise: Promise<boolean> | null = null;
let pickerLoadPromise: Promise<boolean> | null = null;

function notifyAuthExpired(): void {
  for (const listener of authExpiredListeners) {
    try {
      listener();
    } catch {
      // ignore listener errors
    }
  }
}

export function onDriveAuthExpired(listener: () => void): () => void {
  authExpiredListeners.add(listener);
  return () => {
    authExpiredListeners.delete(listener);
  };
}

export function resetDriveStateForTests(): void {
  memoryToken = null;
  rootFolderCache.clear();
  activeBoardsFolderCache.clear();
  rootFolderPromises.clear();
  activeBoardsFolderPromises.clear();
  fileIdCache.clear();
  authExpiredListeners.clear();
  gisLoadPromise = null;
  pickerLoadPromise = null;
  try {
    localStorage.removeItem(DRIVE_TOKEN_STORAGE_KEY);
  } catch {
    // ignore
  }
  try {
    sessionStorage.removeItem(DRIVE_TOKEN_STORAGE_KEY);
  } catch {
    // ignore
  }
}

function readStoredToken(): StoredDriveToken | null {
  if (memoryToken && Date.now() < memoryToken.expiresAt) {
    return memoryToken;
  }

  let raw: string | null = null;
  let migratedFromSession = false;

  try {
    raw = localStorage.getItem(DRIVE_TOKEN_STORAGE_KEY);
  } catch {
    // ignore
  }

  if (!raw) {
    try {
      raw = sessionStorage.getItem(DRIVE_TOKEN_STORAGE_KEY);
      if (raw) migratedFromSession = true;
    } catch {
      // ignore
    }
  }

  if (raw) {
    try {
      const parsed = JSON.parse(raw) as Partial<StoredDriveToken>;
      if (
        parsed &&
        typeof parsed.accessToken === 'string' &&
        parsed.accessToken.length > 0 &&
        typeof parsed.expiresAt === 'number' &&
        Date.now() < parsed.expiresAt
      ) {
        memoryToken = {
          accessToken: parsed.accessToken,
          email: typeof parsed.email === 'string' ? parsed.email : undefined,
          expiresAt: parsed.expiresAt,
        };
        if (migratedFromSession) {
          try {
            localStorage.setItem(DRIVE_TOKEN_STORAGE_KEY, JSON.stringify(memoryToken));
          } catch {
            // ignore
          }
          try {
            sessionStorage.removeItem(DRIVE_TOKEN_STORAGE_KEY);
          } catch {
            // ignore
          }
        }
        return memoryToken;
      }
    } catch {
      // ignore corrupt entry
    }

    // Expired or invalid token: clean up both stores
    try {
      localStorage.removeItem(DRIVE_TOKEN_STORAGE_KEY);
    } catch {
      // ignore
    }
    try {
      sessionStorage.removeItem(DRIVE_TOKEN_STORAGE_KEY);
    } catch {
      // ignore
    }
  }

  memoryToken = null;
  return null;
}

export function setDriveAccessToken(
  token: string,
  email?: string | null,
  expiresInSeconds = 3600
): void {
  if (!token) return;
  // Leave a 3-minute buffer before the 1-hour OAuth expiry (capped at 55 min)
  const ttlMs = Math.max(60_000, Math.min(Math.max(60, expiresInSeconds - 180) * 1000, 55 * 60 * 1000));
  const record: StoredDriveToken = {
    accessToken: token,
    email: email || undefined,
    expiresAt: Date.now() + ttlMs,
  };
  memoryToken = record;
  try {
    localStorage.setItem(DRIVE_TOKEN_STORAGE_KEY, JSON.stringify(record));
  } catch {
    // ignore
  }
  try {
    sessionStorage.removeItem(DRIVE_TOKEN_STORAGE_KEY);
  } catch {
    // ignore
  }
}

export function clearDriveAccessToken(): void {
  memoryToken = null;
  rootFolderCache.clear();
  activeBoardsFolderCache.clear();
  rootFolderPromises.clear();
  activeBoardsFolderPromises.clear();
  fileIdCache.clear();
  try {
    localStorage.removeItem(DRIVE_TOKEN_STORAGE_KEY);
  } catch {
    // ignore
  }
  try {
    sessionStorage.removeItem(DRIVE_TOKEN_STORAGE_KEY);
  } catch {
    // ignore
  }
}

export function hasValidDriveToken(email?: string | null): boolean {
  const stored = readStoredToken();
  if (!stored) return false;
  if (email && stored.email && email.toLowerCase() !== stored.email.toLowerCase()) {
    return false;
  }
  return true;
}

export function getDriveFolderUrl(userId: string): string | null {
  if (!userId) return null;
  let folderId = rootFolderCache.get(userId);
  if (!folderId) {
    try {
      folderId = localStorage.getItem(`${ROOT_FOLDER_STORAGE_PREFIX}${userId}`) || undefined;
      if (folderId) rootFolderCache.set(userId, folderId);
    } catch {
      // ignore
    }
  }
  return folderId ? `https://drive.google.com/drive/folders/${folderId}` : null;
}

function loadGisScript(): Promise<boolean> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.resolve(false);
  }
  const win = window as unknown as { google?: { accounts?: { oauth2?: unknown } } };
  if (win.google?.accounts?.oauth2) {
    return Promise.resolve(true);
  }
  if (gisLoadPromise) return gisLoadPromise;

  gisLoadPromise = new Promise<boolean>((resolve) => {
    const existing = document.querySelector(`script[src="${GIS_SCRIPT_URL}"]`) as HTMLScriptElement | null;
    const timer = setTimeout(() => resolve(false), GIS_TIMEOUT_MS);
    if (existing) {
      existing.addEventListener('load', () => {
        clearTimeout(timer);
        resolve(Boolean(win.google?.accounts?.oauth2));
      });
      existing.addEventListener('error', () => {
        clearTimeout(timer);
        resolve(false);
      });
      return;
    }

    const script = document.createElement('script');
    script.src = GIS_SCRIPT_URL;
    script.async = true;
    script.defer = true;
    script.onload = () => {
      clearTimeout(timer);
      resolve(Boolean(win.google?.accounts?.oauth2));
    };
    script.onerror = () => {
      clearTimeout(timer);
      resolve(false);
    };
    document.head.appendChild(script);
  });

  return gisLoadPromise;
}

type GisOAuth2 = {
  initTokenClient: (config: {
    client_id: string;
    scope: string;
    callback: (resp: { access_token?: string; expires_in?: number; error?: string }) => void;
    error_callback?: () => void;
  }) => { requestAccessToken: (opts?: { prompt?: string; hint?: string }) => void };
};

function getGisOAuth2(): GisOAuth2 | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    google?: { accounts?: { oauth2?: GisOAuth2 } };
  };
  return win.google?.accounts?.oauth2 ?? null;
}

export function preloadGisScript(): void {
  if (typeof window === 'undefined') return;
  const clientId = (firebaseConfig as { oAuthClientId?: string }).oAuthClientId;
  if (!clientId) return;
  void loadGisScript();
}

function requestTokenWithGis(
  oauth2: GisOAuth2,
  clientId: string,
  email: string | null | undefined,
  timeoutMs: number
): Promise<string | null> {
  return new Promise<string | null>((resolve) => {
    let settled = false;
    const finish = (token: string | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(token);
    };
    const timer = setTimeout(() => finish(null), timeoutMs);

    try {
      const client = oauth2.initTokenClient({
        client_id: clientId,
        scope: DRIVE_SCOPE,
        callback: (resp) => {
          if (resp?.access_token) {
            setDriveAccessToken(resp.access_token, email, resp.expires_in);
            finish(resp.access_token);
          } else {
            finish(null);
          }
        },
        error_callback: () => finish(null),
      });
      client.requestAccessToken({ prompt: '', ...(email ? { hint: email } : {}) });
    } catch {
      finish(null);
    }
  });
}

export async function trySilentDriveTokenRefresh(email?: string | null): Promise<string | null> {
  const existing = readStoredToken();
  if (existing && (!email || !existing.email || existing.email.toLowerCase() === email.toLowerCase())) {
    return existing.accessToken;
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return null;
  }

  const clientId = (firebaseConfig as { oAuthClientId?: string }).oAuthClientId;
  if (!clientId) return null;

  const loaded = await loadGisScript();
  if (!loaded) return null;

  const oauth2 = getGisOAuth2();
  if (!oauth2) return null;

  return requestTokenWithGis(oauth2, clientId, email, GIS_TIMEOUT_MS);
}

/**
 * Interactive 1-click Drive token renewal meant to run directly from a user gesture.
 * Uses the already-loaded GIS client synchronously when available so browsers don't block the popup.
 */
export async function requestDriveTokenInteractive(email?: string | null): Promise<string | null> {
  const existing = readStoredToken();
  if (existing && (!email || !existing.email || existing.email.toLowerCase() === email.toLowerCase())) {
    return existing.accessToken;
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return null;
  }

  const clientId = (firebaseConfig as { oAuthClientId?: string }).oAuthClientId;
  if (!clientId) return null;

  let oauth2 = getGisOAuth2();
  if (!oauth2) {
    const loaded = await loadGisScript();
    if (!loaded) return null;
    oauth2 = getGisOAuth2();
  }
  if (!oauth2) return null;

  return requestTokenWithGis(oauth2, clientId, email, INTERACTIVE_GIS_TIMEOUT_MS);
}

async function resolveDriveToken(email?: string | null): Promise<string | null> {
  const stored = readStoredToken();
  if (stored && (!email || !stored.email || stored.email.toLowerCase() === email.toLowerCase())) {
    return stored.accessToken;
  }
  return trySilentDriveTokenRefresh(email);
}

class DriveRequestError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function parseDriveError(status: number, bodyText: string): string {
  let reason = '';
  let apiMessage = '';
  try {
    const parsed = JSON.parse(bodyText);
    apiMessage = parsed?.error?.message || '';
    reason = parsed?.error?.errors?.[0]?.reason || parsed?.error?.status || '';
  } catch {
    // ignore non-JSON body
  }

  if (status === 401) {
    clearDriveAccessToken();
    notifyAuthExpired();
    return 'Google Drive backup paused — reconnect to sync.';
  }

  if (
    status === 403 &&
    (/accessNotConfigured/i.test(reason) || /API has not been used|not enabled/i.test(apiMessage))
  ) {
    return 'Google Drive API is not enabled yet in Google Cloud Console for this project.';
  }

  if (
    status === 403 &&
    (/insufficientPermissions|ACCESS_TOKEN_SCOPE_INSUFFICIENT/i.test(reason) ||
      /insufficient.*scope|insufficient authentication scopes/i.test(apiMessage))
  ) {
    clearDriveAccessToken();
    notifyAuthExpired();
    return 'Sign in to grant Google Drive folder access.';
  }

  return apiMessage || `Google Drive request failed (HTTP ${status}).`;
}

async function driveFetch(
  url: string,
  options: RequestInit,
  token: string,
  label: string
): Promise<Response> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new Error(`${label}: browser is offline.`);
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), DRIVE_TIMEOUT_MS);
  try {
    const headers = new Headers(options.headers);
    headers.set('Authorization', `Bearer ${token}`);
    const response = await fetch(url, {
      ...options,
      headers,
      signal: controller.signal,
    });
    if (!response.ok) {
      const bodyText = await response.text().catch(() => '');
      throw new DriveRequestError(response.status, parseDriveError(response.status, bodyText));
    }
    return response;
  } catch (err) {
    if (err instanceof DriveRequestError) throw err;
    if ((err as { name?: string } | null)?.name === 'AbortError') {
      throw new Error(`${label} timed out after ${Math.round(DRIVE_TIMEOUT_MS / 1000)}s.`);
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

function escapeDriveQueryValue(val: string): string {
  return val.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

function safeDeckFileName(name: string, id: string): string {
  const sanitized = name
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60);
  const base = sanitized || id;
  return base.toLowerCase().endsWith('.json') ? base : `${base}.json`;
}

function buildMultipartBody(
  metadata: Record<string, unknown>,
  jsonContent: string
): { contentType: string; body: string } {
  const boundary = `superstar_esl_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  const body =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${jsonContent}\r\n` +
    `--${boundary}--`;
  return {
    contentType: `multipart/related; boundary=${boundary}`,
    body,
  };
}

async function ensureFolder(
  token: string,
  cacheKey: string,
  storageKey: string,
  memoryMap: Map<string, string>,
  inflightMap: Map<string, Promise<string>>,
  folderName: string,
  parentId?: string
): Promise<string> {
  const memCached = memoryMap.get(cacheKey);
  if (memCached) return memCached;

  try {
    const lsCached = localStorage.getItem(storageKey);
    if (lsCached) {
      memoryMap.set(cacheKey, lsCached);
      return lsCached;
    }
  } catch {
    // ignore
  }

  const inflight = inflightMap.get(cacheKey);
  if (inflight) return inflight;

  const task = (async () => {
    const parentFilter = parentId ? ` and '${escapeDriveQueryValue(parentId)}' in parents` : '';
    const q = `name = '${escapeDriveQueryValue(folderName)}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false${parentFilter}`;
    const listUrl = `${DRIVE_API_BASE}/files?q=${encodeURIComponent(q)}&fields=files(id,name)&pageSize=5&spaces=drive`;
    const listRes = await driveFetch(listUrl, { method: 'GET' }, token, 'Finding Drive folder');
    const listJson = (await listRes.json()) as { files?: { id: string }[] };
    let folderId = listJson.files?.[0]?.id;

    if (!folderId) {
      const createRes = await driveFetch(
        `${DRIVE_API_BASE}/files?fields=id`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: folderName,
            mimeType: 'application/vnd.google-apps.folder',
            ...(parentId ? { parents: [parentId] } : {}),
          }),
        },
        token,
        'Creating Drive folder'
      );
      const created = (await createRes.json()) as { id: string };
      folderId = created.id;
    }

    memoryMap.set(cacheKey, folderId);
    try {
      localStorage.setItem(storageKey, folderId);
    } catch {
      // ignore
    }
    return folderId;
  })().finally(() => {
    inflightMap.delete(cacheKey);
  });

  inflightMap.set(cacheKey, task);
  return task;
}

function invalidateFolderCaches(userId: string): void {
  rootFolderCache.delete(userId);
  activeBoardsFolderCache.delete(userId);
  try {
    localStorage.removeItem(`${ROOT_FOLDER_STORAGE_PREFIX}${userId}`);
    localStorage.removeItem(`${ACTIVE_FOLDER_STORAGE_PREFIX}${userId}`);
  } catch {
    // ignore
  }
}

async function ensureRootFolder(token: string, userId: string): Promise<string> {
  const storageKey = `${ROOT_FOLDER_STORAGE_PREFIX}${userId}`;
  const memCached = rootFolderCache.get(userId);
  if (memCached) return memCached;

  try {
    const lsCached = localStorage.getItem(storageKey);
    if (lsCached) {
      rootFolderCache.set(userId, lsCached);
      return lsCached;
    }
  } catch {
    // ignore
  }

  const inflight = rootFolderPromises.get(userId);
  if (inflight) return inflight;

  const task = (async () => {
    const findByName = async (name: string): Promise<string | undefined> => {
      const q = `name = '${escapeDriveQueryValue(name)}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`;
      const listUrl = `${DRIVE_API_BASE}/files?q=${encodeURIComponent(q)}&fields=files(id,name)&pageSize=5&spaces=drive`;
      const listRes = await driveFetch(listUrl, { method: 'GET' }, token, 'Finding Drive folder');
      const listJson = (await listRes.json()) as { files?: { id: string }[] };
      return listJson.files?.[0]?.id;
    };

    let folderId = await findByName(SUPERSTAR_FOLDER_NAME);

    if (!folderId) {
      const legacyId = await findByName(LEGACY_SUPERSTAR_FOLDER_NAME);
      if (legacyId) {
        try {
          await driveFetch(
            `${DRIVE_API_BASE}/files/${encodeURIComponent(legacyId)}`,
            {
              method: 'PATCH',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ name: SUPERSTAR_FOLDER_NAME }),
            },
            token,
            'Renaming Drive folder to SuperstarESL'
          );
        } catch {
          // Even if rename fails, reuse the existing folder so decks stay together
        }
        folderId = legacyId;
      }
    }

    if (!folderId) {
      const createRes = await driveFetch(
        `${DRIVE_API_BASE}/files?fields=id`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: SUPERSTAR_FOLDER_NAME,
            mimeType: 'application/vnd.google-apps.folder',
          }),
        },
        token,
        'Creating SuperstarESL Drive folder'
      );
      const created = (await createRes.json()) as { id: string };
      folderId = created.id;
    }

    rootFolderCache.set(userId, folderId);
    try {
      localStorage.setItem(storageKey, folderId);
    } catch {
      // ignore
    }
    return folderId;
  })().finally(() => {
    rootFolderPromises.delete(userId);
  });

  rootFolderPromises.set(userId, task);
  return task;
}

async function ensureActiveBoardsFolder(token: string, userId: string): Promise<string> {
  const inflight = activeBoardsFolderPromises.get(userId);
  if (inflight) return inflight;

  const cached = activeBoardsFolderCache.get(userId);
  if (cached) return cached;

  try {
    const lsCached = localStorage.getItem(`${ACTIVE_FOLDER_STORAGE_PREFIX}${userId}`);
    if (lsCached) {
      activeBoardsFolderCache.set(userId, lsCached);
      return lsCached;
    }
  } catch {
    // ignore
  }

  const task = (async () => {
    const rootId = await ensureRootFolder(token, userId);
    const innerPromises = new Map<string, Promise<string>>();
    return ensureFolder(
      token,
      userId,
      `${ACTIVE_FOLDER_STORAGE_PREFIX}${userId}`,
      activeBoardsFolderCache,
      innerPromises,
      ACTIVE_BOARDS_FOLDER_NAME,
      rootId
    );
  })().finally(() => {
    activeBoardsFolderPromises.delete(userId);
  });

  activeBoardsFolderPromises.set(userId, task);
  return task;
}

function fileCacheKey(userId: string, kind: 'library' | 'working', key: string): string {
  return `${userId}:${kind}:${key}`;
}

async function findFileIdByAppProperty(
  token: string,
  userId: string,
  kind: 'library' | 'working',
  propKey: 'superstarId' | 'superstarTheme',
  propValue: string
): Promise<string | null> {
  const cKey = fileCacheKey(userId, kind, propValue);
  const cached = fileIdCache.get(cKey);
  if (cached) return cached;

  const q = `appProperties has { key='superstarKind' and value='${kind}' } and appProperties has { key='${propKey}' and value='${escapeDriveQueryValue(propValue)}' } and trashed = false`;
  const url = `${DRIVE_API_BASE}/files?q=${encodeURIComponent(q)}&fields=files(id,name)&pageSize=5&spaces=drive`;
  const res = await driveFetch(url, { method: 'GET' }, token, 'Looking up deck in Google Drive');
  const json = (await res.json()) as { files?: { id: string }[] };
  const id = json.files?.[0]?.id ?? null;
  if (id) fileIdCache.set(cKey, id);
  return id;
}

function newBankId(): string {
  return `lib${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

export async function saveQuestionBankToDrive(
  userId: string,
  bank: {
    id?: string;
    name: string;
    lessonGoal: string;
    questions: Question[];
    folder?: string;
    description?: string;
    format?: DeckFormat;
    updatedAt?: string;
  },
  userEmail?: string | null
): Promise<SaveBankResult> {
  if (!userId) {
    return { saved: null, error: 'User is not signed in' };
  }
  const token = await resolveDriveToken(userEmail);
  if (!token) {
    return { saved: null, error: 'Sign in to back up decks to your Drive.' };
  }

  const name = bank.name.trim().slice(0, 40);
  if (!name) {
    return { saved: null, error: 'Set name cannot be empty' };
  }
  if (!Array.isArray(bank.questions) || bank.questions.length === 0) {
    return { saved: null, error: 'No questions provided to save' };
  }

  const id = bank.id?.trim() || newBankId();
  const saved: CloudQuestionBank = {
    id,
    name,
    lessonGoal: bank.lessonGoal.trim(),
    questions: bank.questions,
    updatedAt: bank.updatedAt || new Date().toISOString(),
    ...(bank.folder !== undefined ? { folder: bank.folder } : {}),
    ...(bank.description !== undefined ? { description: bank.description } : {}),
    ...(bank.format ? { format: bank.format } : {}),
  };

  const filePayload = JSON.stringify({
    id: saved.id,
    kind: 'library',
    name: saved.name,
    lessonGoal: saved.lessonGoal,
    description: saved.description ?? '',
    folder: saved.folder ?? '',
    format: saved.format ?? 'blocks',
    updatedAt: saved.updatedAt,
    questions: saved.questions,
  });

  const fileName = safeDeckFileName(saved.name, id);
  const cKey = fileCacheKey(userId, 'library', id);

  try {
    let existingFileId = await findFileIdByAppProperty(token, userId, 'library', 'superstarId', id);
    if (existingFileId) {
      try {
        const patchBody = buildMultipartBody(
          {
            name: fileName,
            mimeType: 'application/json',
            appProperties: { superstarKind: 'library', superstarId: id },
          },
          filePayload
        );
        await driveFetch(
          `${DRIVE_UPLOAD_BASE}/files/${encodeURIComponent(existingFileId)}?uploadType=multipart&fields=id,name,modifiedTime,appProperties`,
          {
            method: 'PATCH',
            headers: { 'Content-Type': patchBody.contentType },
            body: patchBody.body,
          },
          token,
          'Updating deck in Google Drive'
        );
        return { saved };
      } catch (err) {
        if (err instanceof DriveRequestError && err.status === 404) {
          fileIdCache.delete(cKey);
          existingFileId = null;
        } else {
          throw err;
        }
      }
    }

    const createFile = async (folderId: string) => {
      const postBody = buildMultipartBody(
        {
          name: fileName,
          mimeType: 'application/json',
          parents: [folderId],
          appProperties: { superstarKind: 'library', superstarId: id },
        },
        filePayload
      );
      const res = await driveFetch(
        `${DRIVE_UPLOAD_BASE}/files?uploadType=multipart&fields=id,name,modifiedTime,appProperties`,
        {
          method: 'POST',
          headers: { 'Content-Type': postBody.contentType },
          body: postBody.body,
        },
        token,
        'Saving deck to Google Drive'
      );
      const created = (await res.json()) as { id?: string };
      if (created.id) {
        fileIdCache.set(cKey, created.id);
      }
    };

    const rootFolderId = await ensureRootFolder(token, userId);
    try {
      await createFile(rootFolderId);
    } catch (err) {
      if (err instanceof DriveRequestError && err.status === 404) {
        invalidateFolderCaches(userId);
        const freshFolderId = await ensureRootFolder(token, userId);
        await createFile(freshFolderId);
      } else {
        throw err;
      }
    }
    return { saved };
  } catch (err: any) {
    console.error('Failed to save question bank to Google Drive:', err);
    return {
      saved: null,
      error: err?.message || 'Could not save question deck to Google Drive.',
    };
  }
}

export async function listQuestionBanksFromDrive(
  userId: string,
  userEmail?: string | null
): Promise<CloudQuestionBank[]> {
  if (!userId) return [];
  const token = await resolveDriveToken(userEmail);
  if (!token) return [];

  try {
    // Ensure folder cache is populated for getDriveFolderUrl when possible
    void ensureRootFolder(token, userId).catch(() => undefined);

    const q = `appProperties has { key='superstarKind' and value='library' } and trashed = false`;
    const listUrl = `${DRIVE_API_BASE}/files?q=${encodeURIComponent(q)}&fields=files(id,name,modifiedTime,appProperties)&pageSize=100&spaces=drive`;
    const listRes = await driveFetch(listUrl, { method: 'GET' }, token, 'Listing decks from Google Drive');
    const listJson = (await listRes.json()) as {
      files?: { id: string; name: string; modifiedTime?: string; appProperties?: Record<string, string> }[];
    };
    const files = listJson.files ?? [];
    if (files.length === 0) return [];

    const banks: CloudQuestionBank[] = [];
    const batchSize = 6;
    for (let i = 0; i < files.length; i += batchSize) {
      const batch = files.slice(i, i + batchSize);
      const loaded = await Promise.all(
        batch.map(async (file): Promise<CloudQuestionBank | null> => {
          try {
            const mediaRes = await driveFetch(
              `${DRIVE_API_BASE}/files/${encodeURIComponent(file.id)}?alt=media`,
              { method: 'GET' },
              token,
              'Reading deck from Google Drive'
            );
            const data = (await mediaRes.json()) as Partial<CloudQuestionBank> & { id?: string };
            if (!data || !Array.isArray(data.questions) || data.questions.length === 0) return null;
            const bankId = data.id || file.appProperties?.superstarId || file.id;
            fileIdCache.set(fileCacheKey(userId, 'library', bankId), file.id);
            return {
              id: bankId,
              name: typeof data.name === 'string' && data.name.trim() ? data.name : file.name.replace(/\.json$/i, ''),
              lessonGoal: typeof data.lessonGoal === 'string' ? data.lessonGoal : '',
              questions: data.questions,
              updatedAt: typeof data.updatedAt === 'string' ? data.updatedAt : file.modifiedTime || '',
              folder: typeof data.folder === 'string' && data.folder.trim() ? data.folder : undefined,
              description:
                typeof data.description === 'string' && data.description.trim() ? data.description : undefined,
              ...(data.format === 'us_states'
                ? { format: 'us_states' as const }
                : data.format === 'blocks'
                ? { format: 'blocks' as const }
                : {}),
            };
          } catch {
            return null;
          }
        })
      );
      for (const item of loaded) {
        if (item) banks.push(item);
      }
    }

    banks.sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));
    return banks;
  } catch (err) {
    console.error('Failed to list question banks from Google Drive:', err);
    return [];
  }
}

export async function deleteQuestionBankFromDrive(
  userId: string,
  bankId: string,
  userEmail?: string | null
): Promise<boolean> {
  if (!userId || !bankId) return false;
  const token = await resolveDriveToken(userEmail);
  if (!token) return false;

  const cKey = fileCacheKey(userId, 'library', bankId);
  try {
    const fileId = await findFileIdByAppProperty(token, userId, 'library', 'superstarId', bankId);
    if (!fileId) {
      fileIdCache.delete(cKey);
      return true;
    }
    await driveFetch(
      `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ trashed: true }),
      },
      token,
      'Deleting deck from Google Drive'
    );
    fileIdCache.delete(cKey);
    return true;
  } catch (err) {
    if (err instanceof DriveRequestError && err.status === 404) {
      fileIdCache.delete(cKey);
      return true;
    }
    console.error('Failed to delete question bank from Google Drive:', err);
    return false;
  }
}

export async function saveQuestionsToDrive(
  userId: string,
  theme: string,
  questions: Question[],
  extras?: { lessonGoal?: string; updatedAt?: string; activeBankId?: string; activeBankName?: string },
  userEmail?: string | null
): Promise<boolean> {
  if (!userId) return false;
  const token = await resolveDriveToken(userEmail);
  if (!token) return false;

  const payload = JSON.stringify({
    kind: 'working',
    theme,
    questions,
    updatedAt: extras?.updatedAt || new Date().toISOString(),
    ...(extras?.lessonGoal !== undefined ? { lessonGoal: extras.lessonGoal } : {}),
    ...(extras?.activeBankId !== undefined ? { activeBankId: extras.activeBankId } : {}),
    ...(extras?.activeBankName !== undefined ? { activeBankName: extras.activeBankName } : {}),
  });
  const fileName = `active_${theme}.json`;
  const cKey = fileCacheKey(userId, 'working', theme);

  try {
    let existingFileId = await findFileIdByAppProperty(token, userId, 'working', 'superstarTheme', theme);
    if (existingFileId) {
      try {
        const patchBody = buildMultipartBody(
          {
            name: fileName,
            mimeType: 'application/json',
            appProperties: { superstarKind: 'working', superstarTheme: theme },
          },
          payload
        );
        await driveFetch(
          `${DRIVE_UPLOAD_BASE}/files/${encodeURIComponent(existingFileId)}?uploadType=multipart&fields=id`,
          {
            method: 'PATCH',
            headers: { 'Content-Type': patchBody.contentType },
            body: patchBody.body,
          },
          token,
          'Updating active board in Google Drive'
        );
        return true;
      } catch (err) {
        if (err instanceof DriveRequestError && err.status === 404) {
          fileIdCache.delete(cKey);
          existingFileId = null;
        } else {
          throw err;
        }
      }
    }

    const createWorking = async (folderId: string) => {
      const postBody = buildMultipartBody(
        {
          name: fileName,
          mimeType: 'application/json',
          parents: [folderId],
          appProperties: { superstarKind: 'working', superstarTheme: theme },
        },
        payload
      );
      const res = await driveFetch(
        `${DRIVE_UPLOAD_BASE}/files?uploadType=multipart&fields=id`,
        {
          method: 'POST',
          headers: { 'Content-Type': postBody.contentType },
          body: postBody.body,
        },
        token,
        'Saving active board to Google Drive'
      );
      const created = (await res.json()) as { id?: string };
      if (created.id) fileIdCache.set(cKey, created.id);
    };

    const activeFolderId = await ensureActiveBoardsFolder(token, userId);
    try {
      await createWorking(activeFolderId);
    } catch (err) {
      if (err instanceof DriveRequestError && err.status === 404) {
        invalidateFolderCaches(userId);
        const freshFolderId = await ensureActiveBoardsFolder(token, userId);
        await createWorking(freshFolderId);
      } else {
        throw err;
      }
    }
    return true;
  } catch (err) {
    console.error('Failed to save working questions to Google Drive:', err);
    return false;
  }
}

export async function loadQuestionsFromDrive(
  userId: string,
  theme: string,
  userEmail?: string | null
): Promise<SavedQuestionSet | null> {
  if (!userId) return null;
  const token = await resolveDriveToken(userEmail);
  if (!token) return null;

  const cKey = fileCacheKey(userId, 'working', theme);
  try {
    const fileId = await findFileIdByAppProperty(token, userId, 'working', 'superstarTheme', theme);
    if (!fileId) return null;

    const mediaRes = await driveFetch(
      `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}?alt=media`,
      { method: 'GET' },
      token,
      'Loading active board from Google Drive'
    );
    const data = (await mediaRes.json()) as Partial<SavedQuestionSet>;
    if (!data || !Array.isArray(data.questions) || data.questions.length === 0) {
      return null;
    }
    return {
      questions: data.questions,
      lessonGoal: typeof data.lessonGoal === 'string' ? data.lessonGoal : undefined,
      updatedAt: typeof data.updatedAt === 'string' ? data.updatedAt : undefined,
      activeBankId:
        typeof data.activeBankId === 'string' && data.activeBankId.trim() ? data.activeBankId : undefined,
      activeBankName:
        typeof data.activeBankName === 'string' && data.activeBankName.trim() ? data.activeBankName : undefined,
    };
  } catch (err) {
    if (err instanceof DriveRequestError && err.status === 404) {
      fileIdCache.delete(cKey);
      return null;
    }
    console.error('Failed to load working questions from Google Drive:', err);
    return null;
  }
}

export function resetCloudWriteCooldown(): void {
  // No-op kept for decoupled caller compatibility (Google Drive has no daily write cap)
}

interface GooglePickerDocument {
  id?: string;
  name?: string;
  mimeType?: string;
}

interface GooglePickerCallbackData {
  action?: string;
  docs?: GooglePickerDocument[];
  [key: string]: unknown;
}

interface GooglePickerView {
  setIncludeFolders: (include: boolean) => GooglePickerView;
  setMimeTypes: (mimeTypes: string) => GooglePickerView;
  setOwnedByMe: (ownedByMe: boolean) => GooglePickerView;
}

interface GooglePickerBuilder {
  setAppId: (appId: string) => GooglePickerBuilder;
  setOAuthToken: (token: string) => GooglePickerBuilder;
  setDeveloperKey: (key: string) => GooglePickerBuilder;
  setOrigin: (origin: string) => GooglePickerBuilder;
  setTitle: (title: string) => GooglePickerBuilder;
  addView: (view: unknown) => GooglePickerBuilder;
  setCallback: (cb: (data: GooglePickerCallbackData) => void) => GooglePickerBuilder;
  build: () => { setVisible: (visible: boolean) => void };
}

interface GooglePickerNamespace {
  Action: { PICKED: string; CANCEL: string; LOADED?: string };
  Response?: { ACTION?: string; DOCUMENTS?: string };
  ViewId: { DOCS: unknown };
  DocsView: new (viewId?: unknown) => GooglePickerView;
  DocsUploadView?: new () => unknown;
  PickerBuilder: new () => GooglePickerBuilder;
}

function getGooglePickerApi(): GooglePickerNamespace | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    google?: { picker?: GooglePickerNamespace };
  };
  return win.google?.picker ?? null;
}

function loadGooglePickerApi(): Promise<boolean> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.resolve(false);
  }
  if (getGooglePickerApi()?.PickerBuilder) {
    return Promise.resolve(true);
  }
  if (pickerLoadPromise) return pickerLoadPromise;

  const loadPickerModule = (): Promise<boolean> => {
    const win = window as unknown as {
      gapi?: {
        load: (
          apiName: string,
          options: {
            callback: () => void;
            onerror?: () => void;
            timeout?: number;
            ontimeout?: () => void;
          }
        ) => void;
      };
    };
    if (!win.gapi?.load) return Promise.resolve(false);
    return new Promise<boolean>((resolve) => {
      try {
        win.gapi!.load('picker', {
          callback: () => resolve(Boolean(getGooglePickerApi()?.PickerBuilder)),
          onerror: () => resolve(false),
          timeout: GAPI_TIMEOUT_MS,
          ontimeout: () => resolve(false),
        });
      } catch {
        resolve(false);
      }
    });
  };

  pickerLoadPromise = new Promise<boolean>((resolve) => {
    const win = window as unknown as { gapi?: { load?: unknown } };
    if (win.gapi?.load) {
      void loadPickerModule().then(resolve);
      return;
    }

    const existing = document.querySelector(`script[src="${GAPI_SCRIPT_URL}"]`) as HTMLScriptElement | null;
    const timer = setTimeout(() => resolve(false), GAPI_TIMEOUT_MS);

    const onScriptReady = () => {
      clearTimeout(timer);
      void loadPickerModule().then(resolve);
    };
    const onScriptError = () => {
      clearTimeout(timer);
      resolve(false);
    };

    if (existing) {
      existing.addEventListener('load', onScriptReady, { once: true });
      existing.addEventListener('error', onScriptError, { once: true });
      return;
    }

    const script = document.createElement('script');
    script.src = GAPI_SCRIPT_URL;
    script.async = true;
    script.defer = true;
    script.onload = onScriptReady;
    script.onerror = onScriptError;
    document.head.appendChild(script);
  }).then((ok) => {
    if (!ok) pickerLoadPromise = null;
    return ok;
  });

  return pickerLoadPromise;
}

/**
 * Downloads the raw text content of a Google Drive file by ID (including shared files
 * granted `drive.file` access when chosen in the Google Drive Picker).
 */
export async function readDriveFileContentById(
  fileId: string,
  userEmail?: string | null
): Promise<{ content: string | null; error?: string }> {
  if (!fileId) {
    return { content: null, error: 'No Google Drive file ID was provided.' };
  }
  const token = await resolveDriveToken(userEmail);
  if (!token) {
    return { content: null, error: 'Sign in to read files from Google Drive.' };
  }

  try {
    const mediaRes = await driveFetch(
      `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true`,
      { method: 'GET' },
      token,
      'Reading JSON file from Google Drive'
    );
    const content = await mediaRes.text();
    return { content };
  } catch (err: any) {
    console.error('Failed to read picked file from Google Drive:', err);
    return {
      content: null,
      error: err?.message || 'Could not download that file from Google Drive.',
    };
  }
}

/**
 * Opens Google's official Drive File Picker filtered to `.json` backup files (My Drive,
 * Shared with me, and Upload) so the user explicitly chooses which JSON question bank to import.
 * Passing `setAppId(messagingSenderId)` grants our `drive.file` OAuth token read permission
 * on any file the user selects—including question banks shared by other teachers.
 */
export async function pickAndReadDriveJsonFile(
  userEmail?: string | null,
  /** Progress for the caller's spinner: the picker is on screen, then a chosen file is being read. */
  onStage?: (stage: 'picker-open' | 'reading') => void
): Promise<DrivePickedFileResult> {
  const token = await resolveDriveToken(userEmail);
  if (!token) {
    return { status: 'needs_auth' };
  }

  const loaded = await loadGooglePickerApi();
  const pickerApi = getGooglePickerApi();
  if (!loaded || !pickerApi?.PickerBuilder) {
    return {
      status: 'error',
      error: 'Could not load the Google Drive file picker. Check your connection or ad blocker.',
    };
  }

  const cfg = firebaseConfig as { apiKey?: string; messagingSenderId?: string };
  if (!cfg.apiKey) {
    return {
      status: 'error',
      error: 'Missing Google API key for Google Drive Picker.',
    };
  }

  return new Promise<DrivePickedFileResult>((resolve) => {
    let settled = false;
    const finish = (result: DrivePickedFileResult) => {
      if (settled) return;
      settled = true;
      resolve(result);
    };

    try {
      const myDriveView = new pickerApi.DocsView(pickerApi.ViewId.DOCS)
        .setIncludeFolders(true)
        .setMimeTypes('application/json');

      const sharedWithMeView = new pickerApi.DocsView(pickerApi.ViewId.DOCS)
        .setIncludeFolders(true)
        .setOwnedByMe(false)
        .setMimeTypes('application/json');

      let builder = new pickerApi.PickerBuilder()
        .setOAuthToken(token)
        .setDeveloperKey(cfg.apiKey!)
        .setTitle('Select a Question Bank (.json)')
        .addView(myDriveView)
        .addView(sharedWithMeView);

      if (cfg.messagingSenderId) {
        builder = builder.setAppId(cfg.messagingSenderId);
      }
      if (typeof window !== 'undefined' && window.location?.origin) {
        builder = builder.setOrigin(window.location.origin);
      }
      if (pickerApi.DocsUploadView) {
        builder = builder.addView(new pickerApi.DocsUploadView());
      }

      const picker = builder
        .setCallback((data: GooglePickerCallbackData) => {
          const actionKey = pickerApi.Response?.ACTION || 'action';
          const docsKey = pickerApi.Response?.DOCUMENTS || 'docs';
          const action = String(data?.[actionKey] ?? data?.action ?? '');

          if (action === pickerApi.Action.CANCEL || action === 'cancel') {
            finish({ status: 'cancelled' });
            return;
          }

          if (action === pickerApi.Action.PICKED || action === 'picked') {
            const docs = (data?.[docsKey] ?? data?.docs) as GooglePickerDocument[] | undefined;
            const doc = docs?.[0];
            const fileId = doc?.id?.trim() || '';
            const fileName = doc?.name?.trim() || 'question_set.json';
            if (!fileId) {
              finish({ status: 'error', error: 'No file was returned by Google Drive Picker.' });
              return;
            }
            onStage?.('reading');
            void readDriveFileContentById(fileId, userEmail).then(({ content, error }) => {
              if (content === null) {
                finish({
                  status: 'error',
                  error: error || 'Could not read the selected file from Google Drive.',
                });
              } else {
                finish({ status: 'picked', fileId, fileName, content });
              }
            });
          }
          // Ignore intermediate 'loaded' callback events while the user is browsing the picker
        })
        .build();

      picker.setVisible(true);
      onStage?.('picker-open');
    } catch (err: any) {
      console.error('Failed to open Google Drive Picker:', err);
      finish({
        status: 'error',
        error:
          err?.message ||
          'Could not open Google Drive Picker. Ensure Google Picker API is enabled in Google Cloud Console.',
      });
    }
  });
}
