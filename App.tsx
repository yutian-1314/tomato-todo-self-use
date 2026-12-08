import { Suspense, lazy, useEffect, useState } from 'react';
import { useDueReminders } from './dueReminders';
import ErrorBanner from './ErrorBanner';
import FocusPage from './FocusPage';
import Heatmap from './Heatmap';
import { ChartIcon, ClockIcon, ListIcon, SlidersIcon } from './icons';
import InstallDialog from './InstallDialog';
import SettingsPage from './SettingsPage';
import { useSettings } from './settings';
import TodoPage from './TodoPage';

// 图表库体积较大，统计页切过去时再加载
const Statistics = lazy(() => import('./Statistics'));

type Page = 'focus' | 'todo' | 'statistics' | 'settings';

const TABS = [
  { page: 'focus', label: '专注', Icon: ClockIcon },
  { page: 'todo', label: '待办', Icon: ListIcon },
  { page: 'statistics', label: '统计', Icon: ChartIcon },
  { page: 'settings', label: '设置', Icon: SlidersIcon },
] as const;

export default function App() {
  const [page, setPage] = useState<Page>('focus');
  const [settings, updateSettings] = useSettings();
  useDueReminders(settings.dueRemindersEnabled);

  useEffect(() => {
    const root = document.documentElement;
    if (settings.theme === 'system') root.removeAttribute('data-theme');
    else root.dataset.theme = settings.theme;
  }, [settings.theme]);

  return (
    <>
      <ErrorBanner />
      <InstallDialog />
      <main className="app">
        {/* 专注页常驻挂载：切到其他页时计时和任务标签都不中断 */}
        <div className={page === 'focus' ? 'page' : 'page page--hidden'}>
          <FocusPage settings={settings} onChange={updateSettings} active={page === 'focus'} />
        </div>

        {page === 'todo' && <TodoPage />}

        {page === 'statistics' && (
          <>
            <Suspense fallback={null}>
              <Statistics />
            </Suspense>
            <section className="card">
              <Heatmap />
            </section>
          </>
        )}

        {page === 'settings' && <SettingsPage settings={settings} onChange={updateSettings} />}
      </main>

      <nav className="tabbar" aria-label="主导航">
        <div className="tabbar__inner">
          {TABS.map(({ page: item, label, Icon }) => (
            <button
              key={item}
              type="button"
              className="tabbar__item"
              aria-current={page === item ? 'page' : undefined}
              onClick={() => setPage(item)}
            >
              <Icon />
              <span>{label}</span>
            </button>
          ))}
        </div>
      </nav>
    </>
  );
}
