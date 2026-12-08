import {
  isFocusSession,
  normalizeTask,
  type FocusSession,
  type Task,
  type TaskList,
} from './types';

const DB_NAME = 'pomodoro';
const DB_VERSION = 2;
const STORE_SESSIONS = 'sessions';
const STORE_TASKS = 'tasks';
const STORE_LISTS = 'lists';

/** 迁移标记和旧数据键，只在迁移时用到 */
const MIGRATED_KEY = 'focus_migrated_to_idb';
const LEGACY_SESSIONS_KEY = 'focus_sessions';
const LEGACY_TASKS_KEY = 'focus_tasks';

/** 写入会通知订阅者改动了哪一类数据，避免无关的订阅者全量重读 */
export type ChangeKind = 'sessions' | 'tasks' | 'lists';

type Listener = (kind: ChangeKind) => void;

const listeners = new Set<Listener>();

function createChannel(): BroadcastChannel | null {
  if (typeof BroadcastChannel === 'undefined') return null;
  const instance = new BroadcastChannel('pomodoro-db');
  instance.addEventListener('message', (event: MessageEvent<ChangeKind>) => {
    listeners.forEach((listener) => listener(event.data));
  });
  // Node 里的 BroadcastChannel 会让进程不退出
  (instance as unknown as { unref?: () => void }).unref?.();
  return instance;
}

const channel = createChannel();

/** 订阅数据变化；同一标签页的写入和别的标签页的写入都会通知 */
export function subscribe(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function notify(kind: ChangeKind): void {
  listeners.forEach((listener) => listener(kind));
  channel?.postMessage(kind);
}

/** 主键按时间生成，字典序即时间序 */
export function createId(): string {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

function toPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function whenDone(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error);
  });
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_SESSIONS)) {
        db.createObjectStore(STORE_SESSIONS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_TASKS)) {
        db.createObjectStore(STORE_TASKS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_LISTS)) {
        db.createObjectStore(STORE_LISTS, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function readLegacyRaw(key: string): unknown[] {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function readLegacy<T>(key: string, guard: (value: unknown) => value is T): T[] {
  return readLegacyRaw(key).filter(guard);
}

/** 首次打开时把 localStorage 里的旧数据搬进 IndexedDB，成功后才删旧键 */
async function migrateFromLocalStorage(db: IDBDatabase): Promise<void> {
  if (typeof localStorage === 'undefined' || localStorage.getItem(MIGRATED_KEY)) return;

  const sessions = readLegacy(LEGACY_SESSIONS_KEY, isFocusSession);
  const tasks = readLegacyRaw(LEGACY_TASKS_KEY)
    .map(normalizeTask)
    .filter((task): task is Task => task !== null);
  if (sessions.length === 0 && tasks.length === 0) {
    localStorage.setItem(MIGRATED_KEY, '1');
    return;
  }

  const transaction = db.transaction([STORE_SESSIONS, STORE_TASKS], 'readwrite');
  const sessionStore = transaction.objectStore(STORE_SESSIONS);
  for (const session of sessions) sessionStore.put({ ...session, id: createId() });
  const taskStore = transaction.objectStore(STORE_TASKS);
  for (const task of tasks) taskStore.put(task);
  await whenDone(transaction);

  localStorage.setItem(MIGRATED_KEY, '1');
  localStorage.removeItem(LEGACY_SESSIONS_KEY);
  localStorage.removeItem(LEGACY_TASKS_KEY);
}

let ready: Promise<IDBDatabase> | null = null;

function getDatabase(): Promise<IDBDatabase> {
  if (!ready) {
    ready = openDatabase()
      .then(async (db) => {
        await migrateFromLocalStorage(db);
        return db;
      })
      .catch((error: unknown) => {
        ready = null;
        throw error;
      });
  }
  return ready;
}

export async function getSessions(): Promise<FocusSession[]> {
  const db = await getDatabase();
  const store = db.transaction(STORE_SESSIONS, 'readonly').objectStore(STORE_SESSIONS);
  return (await toPromise(store.getAll())) as FocusSession[];
}

export async function addSession(session: Omit<FocusSession, 'id'>): Promise<FocusSession> {
  const [record] = await addSessions([session]);
  return record;
}

/** 一次写入多条记录（跨零点的专注会拆成多条） */
export async function addSessions(sessions: Omit<FocusSession, 'id'>[]): Promise<FocusSession[]> {
  const records = sessions.map((session) => ({ ...session, id: createId() }));
  const db = await getDatabase();
  const transaction = db.transaction(STORE_SESSIONS, 'readwrite');
  const store = transaction.objectStore(STORE_SESSIONS);
  for (const record of records) store.add(record);
  await whenDone(transaction);
  notify('sessions');
  return records;
}

/** 按 id 覆盖写入，导入数据时用 */
export async function putSessions(sessions: FocusSession[]): Promise<void> {
  const db = await getDatabase();
  const transaction = db.transaction(STORE_SESSIONS, 'readwrite');
  const store = transaction.objectStore(STORE_SESSIONS);
  for (const session of sessions) store.put(session);
  await whenDone(transaction);
  notify('sessions');
}

export async function clearSessions(): Promise<void> {
  const db = await getDatabase();
  const transaction = db.transaction(STORE_SESSIONS, 'readwrite');
  transaction.objectStore(STORE_SESSIONS).clear();
  await whenDone(transaction);
  notify('sessions');
}

export async function getTasks(): Promise<Task[]> {
  const db = await getDatabase();
  const store = db.transaction(STORE_TASKS, 'readonly').objectStore(STORE_TASKS);
  const all = (await toPromise(store.getAll())) as unknown[];
  return all.map(normalizeTask).filter((task): task is Task => task !== null);
}

export async function putTask(task: Task): Promise<void> {
  const db = await getDatabase();
  const transaction = db.transaction(STORE_TASKS, 'readwrite');
  transaction.objectStore(STORE_TASKS).put(task);
  await whenDone(transaction);
  notify('tasks');
}

export async function putTasks(tasks: Task[]): Promise<void> {
  const db = await getDatabase();
  const transaction = db.transaction(STORE_TASKS, 'readwrite');
  const store = transaction.objectStore(STORE_TASKS);
  for (const task of tasks) store.put(task);
  await whenDone(transaction);
  notify('tasks');
}

export async function deleteTask(id: string): Promise<void> {
  await deleteTasks([id]);
}

export async function deleteTasks(ids: string[]): Promise<void> {
  const db = await getDatabase();
  const transaction = db.transaction(STORE_TASKS, 'readwrite');
  const store = transaction.objectStore(STORE_TASKS);
  for (const id of ids) store.delete(id);
  await whenDone(transaction);
  notify('tasks');
}

export async function getLists(): Promise<TaskList[]> {
  const db = await getDatabase();
  const store = db.transaction(STORE_LISTS, 'readonly').objectStore(STORE_LISTS);
  return (await toPromise(store.getAll())) as TaskList[];
}

export async function putList(list: TaskList): Promise<void> {
  const db = await getDatabase();
  const transaction = db.transaction(STORE_LISTS, 'readwrite');
  transaction.objectStore(STORE_LISTS).put(list);
  await whenDone(transaction);
  notify('lists');
}

export async function deleteList(id: string): Promise<void> {
  const db = await getDatabase();
  const transaction = db.transaction(STORE_LISTS, 'readwrite');
  transaction.objectStore(STORE_LISTS).delete(id);
  await whenDone(transaction);
  notify('lists');
}

export async function clearTasks(): Promise<void> {
  const db = await getDatabase();
  const transaction = db.transaction(STORE_TASKS, 'readwrite');
  transaction.objectStore(STORE_TASKS).clear();
  await whenDone(transaction);
  notify('tasks');
}

export async function clearLists(): Promise<void> {
  const db = await getDatabase();
  const transaction = db.transaction(STORE_LISTS, 'readwrite');
  transaction.objectStore(STORE_LISTS).clear();
  await whenDone(transaction);
  notify('lists');
}
