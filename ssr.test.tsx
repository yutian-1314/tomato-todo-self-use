// @vitest-environment node
import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import FocusPage from './FocusPage';
import Heatmap from './Heatmap';
import SettingsPage from './SettingsPage';
import { DEFAULT_SETTINGS } from './settings';
import Statistics from './Statistics';

const noop = () => {};

describe('服务端渲染', () => {
  it('没有 window、localStorage 和 indexedDB 时也能渲染', () => {
    expect(typeof window).toBe('undefined');

    expect(() => renderToString(<Heatmap />)).not.toThrow();
    expect(() => renderToString(<Statistics />)).not.toThrow();
    expect(() =>
      renderToString(<FocusPage settings={DEFAULT_SETTINGS} onChange={noop} active />)
    ).not.toThrow();
    expect(() =>
      renderToString(<SettingsPage settings={DEFAULT_SETTINGS} onChange={noop} />)
    ).not.toThrow();
  });
});
