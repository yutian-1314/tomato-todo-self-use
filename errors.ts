type Listener = (message: string) => void;

const listeners = new Set<Listener>();

/** 把存储写入失败之类的错误交给界面提示，避免静默丢数据 */
export function reportError(message: string): void {
  listeners.forEach((listener) => listener(message));
}

export function subscribeErrors(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
