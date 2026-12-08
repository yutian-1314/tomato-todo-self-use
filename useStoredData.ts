import { useEffect, useState } from 'react';
import { subscribe, type ChangeKind } from './db';
import { reportError } from './errors';

export const WATCH_SESSIONS: ChangeKind[] = ['sessions'];
export const WATCH_TASKS: ChangeKind[] = ['tasks'];
export const WATCH_TASKS_AND_LISTS: ChangeKind[] = ['tasks', 'lists'];
export const WATCH_SESSIONS_AND_TASKS: ChangeKind[] = ['sessions', 'tasks'];

/**
 * 从 IndexedDB 读数据并订阅变化。
 * 初始值在服务端和首次客户端渲染时保持一致，数据在挂载后加载。
 * load 必须用 useCallback 包住，kinds 用上面导出的常量，否则每次渲染都会重新加载。
 */
export function useStoredData<T>(load: () => Promise<T>, initial: T, kinds: ChangeKind[]): T {
  const [data, setData] = useState(initial);

  useEffect(() => {
    let alive = true;

    const reload = (): void => {
      load()
        .then((next) => {
          if (alive) setData(next);
        })
        .catch(() => {
          // 读不到数据时保留上一次的值，但要让用户知道
          reportError('读取数据失败：浏览器存储不可用');
        });
    };

    reload();
    const unsubscribe = subscribe((kind) => {
      if (kinds.includes(kind)) reload();
    });
    return () => {
      alive = false;
      unsubscribe();
    };
  }, [load, kinds]);

  return data;
}
