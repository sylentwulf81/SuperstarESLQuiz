import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { OpenTriviaQuestion } from '@/shared/types';
import {
  ACTIVE_BOARDS_FOLDER_NAME,
  DRIVE_TOKEN_STORAGE_KEY,
  SUPERSTAR_FOLDER_NAME,
  clearDriveAccessToken,
  deleteQuestionBankFromDrive,
  getDriveFolderUrl,
  hasValidDriveToken,
  listQuestionBanksFromDrive,
  loadQuestionsFromDrive,
  pickAndReadDriveJsonFile,
  readDriveFileContentById,
  resetDriveStateForTests,
  saveQuestionBankToDrive,
  saveQuestionsToDrive,
  setDriveAccessToken,
} from './googleDrive';

interface MockDriveFile {
  id: string;
  name: string;
  mimeType: string;
  parents?: string[];
  appProperties?: Record<string, string>;
  trashed?: boolean;
  modifiedTime: string;
  content?: string;
}

function parseMultipart(body: string): { metadata: Record<string, any>; content: string } {
  const parts = body.split(/--superstar_esl_[^\r\n]+/);
  const jsonPart1 = parts[1]?.split('\r\n\r\n')[1]?.trim() || '{}';
  const jsonPart2 = parts[2]?.split('\r\n\r\n')[1]?.trim() || '{}';
  return {
    metadata: JSON.parse(jsonPart1),
    content: jsonPart2,
  };
}

function createDriveFetchMock() {
  const files = new Map<string, MockDriveFile>();
  let nextId = 1;
  let folderCreates = 0;

  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = (init?.method || 'GET').toUpperCase();

    // GET file media
    const mediaMatch = url.match(/\/drive\/v3\/files\/([^?]+)\?alt=media/);
    if (method === 'GET' && mediaMatch) {
      const id = decodeURIComponent(mediaMatch[1]);
      const file = files.get(id);
      if (!file || file.trashed) {
        return new Response(JSON.stringify({ error: { message: 'File not found' } }), { status: 404 });
      }
      return new Response(file.content || '{}', { status: 200 });
    }

    // GET list files
    if (method === 'GET' && url.includes('/drive/v3/files?')) {
      const qParam = new URL(url).searchParams.get('q') || '';
      const results: MockDriveFile[] = [];

      for (const f of files.values()) {
        if (f.trashed) continue;
        if (qParam.includes("mimeType = 'application/vnd.google-apps.folder'")) {
          if (f.mimeType !== 'application/vnd.google-apps.folder') continue;
          const nameMatch = qParam.match(/name = '([^']+)'/);
          if (nameMatch && f.name !== nameMatch[1]) continue;
          const parentMatch = qParam.match(/'([^']+)' in parents/);
          if (parentMatch && !(f.parents || []).includes(parentMatch[1])) continue;
          results.push(f);
        } else if (qParam.includes("key='superstarKind'")) {
          const kindMatch = qParam.match(/key='superstarKind' and value='([^']+)'/);
          if (kindMatch && f.appProperties?.superstarKind !== kindMatch[1]) continue;
          const idMatch = qParam.match(/key='superstarId' and value='([^']+)'/);
          if (idMatch && f.appProperties?.superstarId !== idMatch[1]) continue;
          const themeMatch = qParam.match(/key='superstarTheme' and value='([^']+)'/);
          if (themeMatch && f.appProperties?.superstarTheme !== themeMatch[1]) continue;
          results.push(f);
        }
      }

      return new Response(
        JSON.stringify({
          files: results.map(({ id, name, modifiedTime, appProperties }) => ({
            id,
            name,
            modifiedTime,
            appProperties,
          })),
        }),
        { status: 200 }
      );
    }

    // POST create folder (JSON)
    if (method === 'POST' && url.includes('/drive/v3/files?') && !url.includes('/upload/')) {
      const meta = JSON.parse(String(init?.body || '{}'));
      const id = `folder_${nextId++}`;
      if (meta.mimeType === 'application/vnd.google-apps.folder') {
        folderCreates += 1;
      }
      const created: MockDriveFile = {
        id,
        name: meta.name,
        mimeType: meta.mimeType,
        parents: meta.parents,
        modifiedTime: new Date().toISOString(),
      };
      files.set(id, created);
      return new Response(JSON.stringify({ id }), { status: 200 });
    }

    // POST multipart upload
    if (method === 'POST' && url.includes('/upload/drive/v3/files?')) {
      const { metadata, content } = parseMultipart(String(init?.body || ''));
      const id = `file_${nextId++}`;
      const created: MockDriveFile = {
        id,
        name: metadata.name,
        mimeType: metadata.mimeType || 'application/json',
        parents: metadata.parents,
        appProperties: metadata.appProperties,
        modifiedTime: new Date().toISOString(),
        content,
      };
      files.set(id, created);
      return new Response(JSON.stringify({ id, name: created.name, appProperties: created.appProperties }), {
        status: 200,
      });
    }

    // PATCH multipart update
    const uploadPatchMatch = url.match(/\/upload\/drive\/v3\/files\/([^?]+)\?/);
    if (method === 'PATCH' && uploadPatchMatch) {
      const id = decodeURIComponent(uploadPatchMatch[1]);
      const existing = files.get(id);
      if (!existing || existing.trashed) {
        return new Response(JSON.stringify({ error: { message: 'Not found' } }), { status: 404 });
      }
      const { metadata, content } = parseMultipart(String(init?.body || ''));
      expect('parents' in metadata).toBe(false);
      existing.name = metadata.name ?? existing.name;
      existing.appProperties = metadata.appProperties ?? existing.appProperties;
      existing.content = content;
      existing.modifiedTime = new Date().toISOString();
      return new Response(JSON.stringify({ id, name: existing.name }), { status: 200 });
    }

    // PATCH metadata (trash)
    const metaPatchMatch = url.match(/\/drive\/v3\/files\/([^?]+)$/);
    if (method === 'PATCH' && metaPatchMatch) {
      const id = decodeURIComponent(metaPatchMatch[1]);
      const existing = files.get(id);
      if (!existing) {
        return new Response(JSON.stringify({ error: { message: 'Not found' } }), { status: 404 });
      }
      const patch = JSON.parse(String(init?.body || '{}'));
      if (typeof patch.trashed === 'boolean') {
        existing.trashed = patch.trashed;
      }
      return new Response(JSON.stringify({ id }), { status: 200 });
    }

    return new Response(JSON.stringify({ error: { message: `Unhandled ${method} ${url}` } }), { status: 500 });
  });

  return { fetchMock, files, getFolderCreates: () => folderCreates };
}

const makeQuestion = (idx: number, title = `Prompt ${idx + 1}`): OpenTriviaQuestion => ({
  id: idx + 1,
  blockNumber: idx + 1,
  type: 'open_trivia',
  title,
  answer: `Answer ${idx + 1}`,
  category: 'holiday_trivia',
  rewardCoins: 1,
});

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  resetDriveStateForTests();
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('googleDrive storage client', () => {
  it('creates Superstar ESL folder once even under concurrent saves and updates renamed decks in place', async () => {
    const mock = createDriveFetchMock();
    vi.stubGlobal('fetch', mock.fetchMock);
    setDriveAccessToken('token_123', 'teacher@example.com');

    const [res1, res2] = await Promise.all([
      saveQuestionBankToDrive(
        'user_1',
        { id: 'deck_a', name: 'Winter Quiz', lessonGoal: 'Snow words', questions: [makeQuestion(0)] },
        'teacher@example.com'
      ),
      saveQuestionBankToDrive(
        'user_1',
        { id: 'deck_b', name: 'Summer Quiz', lessonGoal: 'Beach words', questions: [makeQuestion(0)] },
        'teacher@example.com'
      ),
    ]);

    expect(res1.saved?.id).toBe('deck_a');
    expect(res2.saved?.id).toBe('deck_b');
    expect(mock.getFolderCreates()).toBe(1);
    expect(getDriveFolderUrl('user_1')).toMatch(/^https:\/\/drive\.google\.com\/drive\/folders\/folder_/);

    // Rename & update deck_a -> should PATCH existing file rather than create a duplicate
    const beforeCount = mock.files.size;
    const renamed = await saveQuestionBankToDrive(
      'user_1',
      { id: 'deck_a', name: 'Christmas Quiz Renamed', lessonGoal: 'Holidays', questions: [makeQuestion(0, 'Santa')] },
      'teacher@example.com'
    );
    expect(renamed.saved?.name).toBe('Christmas Quiz Renamed');
    expect(mock.files.size).toBe(beforeCount);

    const listed = await listQuestionBanksFromDrive('user_1', 'teacher@example.com');
    expect(listed.map(d => d.name)).toContain('Christmas Quiz Renamed');
    expect(listed.find(d => d.id === 'deck_a')?.questions[0].title).toBe('Santa');

    // Folder structure check
    const folders = Array.from(mock.files.values()).filter(
      f => f.mimeType === 'application/vnd.google-apps.folder'
    );
    expect(folders.map(f => f.name)).toEqual([SUPERSTAR_FOLDER_NAME]);
  });

  it('moves deleted decks to Google Drive Trash and excludes them from listing', async () => {
    const mock = createDriveFetchMock();
    vi.stubGlobal('fetch', mock.fetchMock);
    setDriveAccessToken('token_123', 'teacher@example.com');

    await saveQuestionBankToDrive(
      'user_1',
      { id: 'deck_del', name: 'Delete Me', lessonGoal: '', questions: [makeQuestion(0)] },
      'teacher@example.com'
    );
    expect(await listQuestionBanksFromDrive('user_1', 'teacher@example.com')).toHaveLength(1);

    const deleted = await deleteQuestionBankFromDrive('user_1', 'deck_del', 'teacher@example.com');
    expect(deleted).toBe(true);
    expect(await listQuestionBanksFromDrive('user_1', 'teacher@example.com')).toHaveLength(0);
  });

  it('round-trips active board working decks in Active Boards subfolder per theme', async () => {
    const mock = createDriveFetchMock();
    vi.stubGlobal('fetch', mock.fetchMock);
    setDriveAccessToken('token_123', 'teacher@example.com');

    const ok = await saveQuestionsToDrive(
      'user_1',
      'christmas',
      [makeQuestion(0, 'What day is Christmas?')],
      {
        lessonGoal: 'Holiday Trivia',
        updatedAt: '2026-12-17T06:00:00.000Z',
        activeBankId: 'deck_xmas',
        activeBankName: 'Christmas Set',
      },
      'teacher@example.com'
    );
    expect(ok).toBe(true);

    const folders = Array.from(mock.files.values()).filter(
      f => f.mimeType === 'application/vnd.google-apps.folder'
    );
    expect(folders.map(f => f.name)).toEqual([SUPERSTAR_FOLDER_NAME, ACTIVE_BOARDS_FOLDER_NAME]);

    const loaded = await loadQuestionsFromDrive('user_1', 'christmas', 'teacher@example.com');
    expect(loaded?.questions[0].title).toBe('What day is Christmas?');
    expect(loaded?.lessonGoal).toBe('Holiday Trivia');
    expect(loaded?.activeBankId).toBe('deck_xmas');
    expect(loaded?.activeBankName).toBe('Christmas Set');
  });

  it('recovers if a cached Drive file was deleted externally (404) and surfaces helpful 403 API-disabled error', async () => {
    const mock = createDriveFetchMock();
    vi.stubGlobal('fetch', mock.fetchMock);
    setDriveAccessToken('token_123', 'teacher@example.com');

    await saveQuestionBankToDrive(
      'user_1',
      { id: 'deck_recreate', name: 'Test Deck', lessonGoal: '', questions: [makeQuestion(0)] },
      'teacher@example.com'
    );

    // Simulate external deletion in Drive behind cache
    for (const f of mock.files.values()) {
      if (f.appProperties?.superstarId === 'deck_recreate') f.trashed = true;
    }

    const recreated = await saveQuestionBankToDrive(
      'user_1',
      { id: 'deck_recreate', name: 'Test Deck', lessonGoal: '', questions: [makeQuestion(0, 'Recreated!')] },
      'teacher@example.com'
    );
    expect(recreated.saved?.questions[0].title).toBe('Recreated!');

    // Simulate Google Drive API disabled error
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            error: {
              message: 'Google Drive API has not been used in project 21125045635 before or it is disabled.',
              errors: [{ reason: 'accessNotConfigured' }],
            },
          }),
          { status: 403 }
        )
      )
    );
    const apiErr = await saveQuestionBankToDrive(
      'user_1',
      { id: 'deck_err', name: 'Blocked', lessonGoal: '', questions: [makeQuestion(0)] },
      'teacher@example.com'
    );
    expect(apiErr.saved).toBeNull();
    expect(apiErr.error).toContain('Google Drive API is not enabled');
  });

  it('fails gracefully without a Drive token or when offline', async () => {
    // Make dynamic GIS script load fail immediately in jsdom rather than waiting 4s
    const origAppend = document.head.appendChild.bind(document.head);
    vi.spyOn(document.head, 'appendChild').mockImplementation(((node: Node) => {
      const res = origAppend(node);
      if (node instanceof HTMLScriptElement && node.src.includes('accounts.google.com/gsi/client')) {
        queueMicrotask(() => node.dispatchEvent(new Event('error')));
      }
      return res;
    }) as typeof document.head.appendChild);

    const noToken = await saveQuestionBankToDrive('user_1', {
      id: 'deck_no_tok',
      name: 'No Token',
      lessonGoal: '',
      questions: [makeQuestion(0)],
    });
    expect(noToken.saved).toBeNull();
    expect(noToken.error).toContain('Sign in');

    setDriveAccessToken('token_123', 'teacher@example.com');
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    const offline = await saveQuestionBankToDrive(
      'user_1',
      { id: 'deck_off', name: 'Offline', lessonGoal: '', questions: [makeQuestion(0)] },
      'teacher@example.com'
    );
    expect(offline.saved).toBeNull();
    expect(offline.error).toContain('offline');
  });

  it('persists tokens in localStorage, migrates legacy sessionStorage tokens, rejects expired ones, and clears both stores', () => {
    setDriveAccessToken('tok_ls', 'teacher@example.com', 3600);
    expect(localStorage.getItem(DRIVE_TOKEN_STORAGE_KEY)).toBeTruthy();
    expect(sessionStorage.getItem(DRIVE_TOKEN_STORAGE_KEY)).toBeNull();

    // Simulate a fresh tab by preserving localStorage while clearing memoryToken
    const savedRaw = localStorage.getItem(DRIVE_TOKEN_STORAGE_KEY)!;
    resetDriveStateForTests();
    localStorage.setItem(DRIVE_TOKEN_STORAGE_KEY, savedRaw);
    expect(hasValidDriveToken('teacher@example.com')).toBe(true);
    expect(hasValidDriveToken('other@example.com')).toBe(false);

    // Migrate legacy sessionStorage token to localStorage on read
    resetDriveStateForTests();
    const legacyRecord = JSON.stringify({
      accessToken: 'tok_legacy',
      email: 'teacher@example.com',
      expiresAt: Date.now() + 60_000,
    });
    sessionStorage.setItem(DRIVE_TOKEN_STORAGE_KEY, legacyRecord);
    expect(hasValidDriveToken('teacher@example.com')).toBe(true);
    expect(localStorage.getItem(DRIVE_TOKEN_STORAGE_KEY)).toBeTruthy();
    expect(sessionStorage.getItem(DRIVE_TOKEN_STORAGE_KEY)).toBeNull();

    // clearDriveAccessToken wipes both stores
    sessionStorage.setItem(DRIVE_TOKEN_STORAGE_KEY, legacyRecord);
    clearDriveAccessToken();
    expect(localStorage.getItem(DRIVE_TOKEN_STORAGE_KEY)).toBeNull();
    expect(sessionStorage.getItem(DRIVE_TOKEN_STORAGE_KEY)).toBeNull();

    // Expired token in localStorage is rejected and removed
    const expiredRecord = JSON.stringify({
      accessToken: 'tok_expired',
      email: 'teacher@example.com',
      expiresAt: Date.now() - 1000,
    });
    localStorage.setItem(DRIVE_TOKEN_STORAGE_KEY, expiredRecord);
    expect(hasValidDriveToken('teacher@example.com')).toBe(false);
    expect(localStorage.getItem(DRIVE_TOKEN_STORAGE_KEY)).toBeNull();
  });

  it('round-trips deck format metadata for us_states decks', async () => {
    const mock = createDriveFetchMock();
    vi.stubGlobal('fetch', mock.fetchMock);
    setDriveAccessToken('token_123', 'teacher@example.com');

    const saved = await saveQuestionBankToDrive(
      'user_1',
      {
        id: 'deck_usa',
        name: 'US States Grammar',
        lessonGoal: 'Practice states',
        format: 'us_states',
        questions: [makeQuestion(0, 'Alaska question')],
      },
      'teacher@example.com'
    );
    expect(saved.saved?.format).toBe('us_states');

    const listed = await listQuestionBanksFromDrive('user_1', 'teacher@example.com');
    expect(listed).toHaveLength(1);
    expect(listed[0].id).toBe('deck_usa');
    expect(listed[0].format).toBe('us_states');
  });

  it('opens Google Drive File Picker filtered to application/json, ignores intermediate loaded event, and reads shared JSON file content', async () => {
    const mock = createDriveFetchMock();
    mock.files.set('shared_file_99', {
      id: 'shared_file_99',
      name: 'Colleague_Shared_Deck.json',
      mimeType: 'application/json',
      modifiedTime: new Date().toISOString(),
      content: JSON.stringify({
        name: 'Colleague Shared Deck',
        lessonGoal: 'Past tense',
        format: 'blocks',
        questions: [makeQuestion(0, 'What did you eat yesterday?')],
      }),
    });
    vi.stubGlobal('fetch', mock.fetchMock);

    // Without token -> needs_auth
    const origAppend = document.head.appendChild.bind(document.head);
    vi.spyOn(document.head, 'appendChild').mockImplementation(((node: Node) => {
      const res = origAppend(node);
      if (node instanceof HTMLScriptElement && node.src.includes('accounts.google.com/gsi/client')) {
        queueMicrotask(() => node.dispatchEvent(new Event('error')));
      }
      return res;
    }) as typeof document.head.appendChild);

    const unauthed = await pickAndReadDriveJsonFile('teacher@example.com');
    expect(unauthed.status).toBe('needs_auth');

    // Now set token and stub window.google.picker
    setDriveAccessToken('token_picker_1', 'teacher@example.com');

    let capturedAppId = '';
    let capturedToken = '';
    const capturedMimeTypes: string[] = [];
    let pickerCallback: ((data: any) => void) | null = null;

    class MockDocsView {
      setIncludeFolders() {
        return this;
      }
      setMimeTypes(mime: string) {
        capturedMimeTypes.push(mime);
        return this;
      }
      setOwnedByMe() {
        return this;
      }
    }
    class MockDocsUploadView {}
    class MockPickerBuilder {
      setAppId(id: string) {
        capturedAppId = id;
        return this;
      }
      setOAuthToken(tok: string) {
        capturedToken = tok;
        return this;
      }
      setDeveloperKey() {
        return this;
      }
      setOrigin() {
        return this;
      }
      setTitle() {
        return this;
      }
      addView() {
        return this;
      }
      setCallback(cb: (data: any) => void) {
        pickerCallback = cb;
        return this;
      }
      build() {
        return {
          setVisible: (visible: boolean) => {
            if (!visible || !pickerCallback) return;
            queueMicrotask(() => {
              pickerCallback?.({ action: 'loaded' });
              pickerCallback?.({
                action: 'picked',
                docs: [{ id: 'shared_file_99', name: 'Colleague_Shared_Deck.json' }],
              });
            });
          },
        };
      }
    }

    (window as any).google = {
      picker: {
        Action: { PICKED: 'picked', CANCEL: 'cancel', LOADED: 'loaded' },
        Response: { ACTION: 'action', DOCUMENTS: 'docs' },
        ViewId: { DOCS: 'docs' },
        DocsView: MockDocsView,
        DocsUploadView: MockDocsUploadView,
        PickerBuilder: MockPickerBuilder,
      },
    };

    const picked = await pickAndReadDriveJsonFile('teacher@example.com');
    expect(capturedToken).toBe('token_picker_1');
    expect(capturedAppId).toBe('782170815509');
    expect(capturedMimeTypes).toEqual(['application/json', 'application/json']);
    expect(picked.status).toBe('picked');
    if (picked.status === 'picked') {
      expect(picked.fileId).toBe('shared_file_99');
      expect(picked.fileName).toBe('Colleague_Shared_Deck.json');
      expect(JSON.parse(picked.content).name).toBe('Colleague Shared Deck');
    }

    // Direct readDriveFileContentById passes supportsAllDrives=true
    const directRead = await readDriveFileContentById('shared_file_99', 'teacher@example.com');
    expect(directRead.content).toContain('What did you eat yesterday?');

    // Verify clean cancel handling
    (window as any).google.picker.PickerBuilder = class extends MockPickerBuilder {
      build() {
        return {
          setVisible: () => {
            queueMicrotask(() => pickerCallback?.({ action: 'cancel' }));
          },
        };
      }
    };
    const cancelled = await pickAndReadDriveJsonFile('teacher@example.com');
    expect(cancelled.status).toBe('cancelled');

    delete (window as any).google;
  });
});
