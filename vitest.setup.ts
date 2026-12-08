import 'fake-indexeddb/auto';

// recharts 的 ResponsiveContainer 依赖 ResizeObserver，jsdom 里没有
if (typeof globalThis.ResizeObserver === 'undefined') {
  globalThis.ResizeObserver = class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  } as unknown as typeof ResizeObserver;
}
