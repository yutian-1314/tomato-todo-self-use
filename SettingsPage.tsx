import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { clearSessions } from './db';
import {
  BACKUP_REMINDER_DAYS,
  buildExport,
  daysSinceBackup,
  downloadExport,
  importData,
  markExported,
} from './export';
import {
  getNotificationPermission,
  isIos,
  promptInstall,
  requestNotificationPermission,
  useInstallState,
  type NotificationPermissionState,
} from './pwa';
import type { Settings as SettingsData, ThemePreference } from './settings';
import { clearLists, clearTasks } from './tasks';
import { clearActiveTimer } from './useTimer';
import './SettingsPage.css';

export interface SettingsProps {
  settings: SettingsData;
  onChange: (patch: Partial<SettingsData>) => void;
}

const THEMES: { value: ThemePreference; label: string }[] = [
  { value: 'system', label: '跟随系统' },
  { value: 'light', label: '浅色' },
  { value: 'dark', label: '深色' },
];

const TIMER_FIELDS = [
  { key: 'countdownMinutes', label: '倒计时时长（分钟）' },
  { key: 'focusMinutes', label: '番茄专注时长（分钟）' },
  { key: 'shortBreakMinutes', label: '短休息（分钟）' },
  { key: 'longBreakMinutes', label: '长休息（分钟）' },
  { key: 'cyclesBeforeLongBreak', label: '几个专注后长休息' },
] as const;

export default function SettingsPage({ settings, onChange }: SettingsProps) {
  const [confirming, setConfirming] = useState(false);
  const [message, setMessage] = useState('');
  const [backupDays, setBackupDays] = useState<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setBackupDays(daysSinceBackup());
  }, []);
  const [permission, setPermission] =
    useState<NotificationPermissionState>(getNotificationPermission);
  const { canInstall, standalone } = useInstallState();

  const handleGoalChange = (value: string) => {
    const minutes = Number(value);
    onChange({
      dailyGoalMinutes: Number.isFinite(minutes) ? Math.min(Math.max(minutes, 0), 1440) : 0,
    });
  };

  const handleTimerChange = (key: (typeof TIMER_FIELDS)[number]['key'], value: string) => {
    const parsed = Number(value);
    if (!Number.isFinite(parsed)) return;
    onChange({ [key]: Math.max(1, Math.round(parsed)) } as Partial<SettingsData>);
  };

  const handleNotificationToggle = async (checked: boolean) => {
    if (!checked) {
      onChange({ notificationsEnabled: false });
      return;
    }
    const result = await requestNotificationPermission();
    setPermission(result);
    onChange({ notificationsEnabled: result === 'granted' });
  };

  const handleClear = async () => {
    await clearSessions();
    await clearTasks();
    await clearLists();
    clearActiveTimer();
    setConfirming(false);
  };

  const handleExport = async () => {
    downloadExport(await buildExport());
    markExported();
    setBackupDays(0);
    setMessage('已导出到下载目录');
  };

  const handleImport = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    try {
      const summary = await importData(JSON.parse(await file.text()));
      setMessage(
        `已导入 ${summary.sessions} 条专注记录、${summary.tasks} 个任务、${summary.lists} 个清单`
      );
    } catch {
      setMessage('导入失败：文件格式不对');
    }
  };

  const notificationHint =
    permission === 'unsupported'
      ? '当前浏览器不支持通知。'
      : permission === 'denied'
        ? '通知权限被拒绝，需要在浏览器设置里重新开启。'
        : '每次计时结束都会弹出应用内提示；开启后，切到后台还会发系统通知。';

  return (
    <div className="settings">
      <section className="card settings__section">
        <h2 className="settings__title">每日目标</h2>
        <label className="settings__field">
          <span className="settings__label">每天专注多少分钟</span>
          <input
            className="settings__input"
            type="number"
            min={0}
            max={1440}
            step={15}
            value={settings.dailyGoalMinutes}
            onChange={(event) => handleGoalChange(event.target.value)}
          />
        </label>
        <p className="settings__hint">填 0 表示不设目标，专注页不再显示进度条。</p>
      </section>

      <section className="card settings__section">
        <h2 className="settings__title">计时</h2>
        {TIMER_FIELDS.map(({ key, label }) => (
          <label key={key} className="settings__field">
            <span className="settings__label">{label}</span>
            <input
              className="settings__input"
              type="number"
              min={1}
              step={1}
              value={settings[key]}
              onChange={(event) => handleTimerChange(key, event.target.value)}
            />
          </label>
        ))}
      </section>

      <section className="card settings__section">
        <h2 className="settings__title">外观</h2>
        <div className="segmented" role="group" aria-label="主题">
          {THEMES.map(({ value, label }) => (
            <button
              key={value}
              type="button"
              className="segmented__item"
              aria-pressed={settings.theme === value}
              onClick={() => onChange({ theme: value })}
            >
              {label}
            </button>
          ))}
        </div>
      </section>

      <section className="card settings__section">
        <h2 className="settings__title">通知</h2>
        <label className="settings__field">
          <span className="settings__label">计时结束时提醒我</span>
          <input
            className="settings__switch"
            type="checkbox"
            checked={settings.notificationsEnabled}
            disabled={permission === 'unsupported'}
            onChange={(event) => void handleNotificationToggle(event.target.checked)}
          />
        </label>
        <label className="settings__field">
          <span className="settings__label">任务到期当天提醒</span>
          <input
            className="settings__switch"
            type="checkbox"
            checked={settings.dueRemindersEnabled}
            disabled={permission === 'unsupported'}
            onChange={(event) => onChange({ dueRemindersEnabled: event.target.checked })}
          />
        </label>
        <p className="settings__hint">{notificationHint}</p>
      </section>

      <section className="card settings__section">
        <h2 className="settings__title">安装</h2>
        {standalone ? (
          <p className="settings__hint">已经安装到主屏幕。</p>
        ) : canInstall ? (
          <button type="button" className="btn" onClick={() => void promptInstall()}>
            安装到主屏幕
          </button>
        ) : (
          <p className="settings__hint">
            {isIos()
              ? '在 Safari 里点分享按钮，选择「添加到主屏幕」。'
              : '用浏览器菜单里的「安装应用」或「添加到主屏幕」。'}
          </p>
        )}
      </section>

      <section className="card settings__section">
        <h2 className="settings__title">数据</h2>
        <div className="settings__actions">
          <button type="button" className="btn" onClick={() => void handleExport()}>
            导出数据
          </button>
          <button type="button" className="btn" onClick={() => fileInputRef.current?.click()}>
            导入数据
          </button>
          <input
            ref={fileInputRef}
            className="settings__file"
            type="file"
            accept="application/json"
            onChange={(event) => void handleImport(event)}
            aria-label="选择导入文件"
          />
        </div>
        {message && <p className="settings__hint">{message}</p>}
        {backupDays !== 0 && (backupDays === null || backupDays >= BACKUP_REMINDER_DAYS) && (
          <p className="settings__hint settings__hint--warn">
            {backupDays === null
              ? '还没有备份过，建议导出一份。'
              : `已经 ${backupDays} 天没有备份了，建议导出一份。`}
          </p>
        )}
        <p className="settings__hint">导入按 id 合并，不会删掉本地已有的数据。</p>
        <p className="settings__hint">
          清空后专注记录、任务和进行中的计时都会被删除，无法恢复。设置本身会保留。
        </p>
        {confirming ? (
          <div className="settings__confirm">
            <button type="button" className="btn btn--danger" onClick={() => void handleClear()}>
              确认清空
            </button>
            <button type="button" className="btn" onClick={() => setConfirming(false)}>
              取消
            </button>
          </div>
        ) : (
          <button type="button" className="btn" onClick={() => setConfirming(true)}>
            清空全部数据
          </button>
        )}
      </section>
    </div>
  );
}
