import { useCallback, useEffect, useState } from 'react';
import { formatDayLabel } from './heatmapData';
import { CheckIcon, CloseIcon, PauseIcon, PlayIcon, ResetIcon } from './icons';
import Onboarding from './Onboarding';
import { showNotification } from './pwa';
import type { Settings } from './settings';
import TaskList from './TaskList';
import type { Task } from './tasks';
import { useTodayString } from './time';
import TimerSettings from './TimerSettings';
import type { InterruptionReason } from './types';
import { useTimer, type TimerMode, type TimerPhase } from './useTimer';
import './FocusPage.css';

export interface FocusPageProps {
  settings: Settings;
  onChange: (patch: Partial<Settings>) => void;
  /** 当前是否是显示中的页面；不在前台时阶段结束要靠通知提醒 */
  active: boolean;
}

const MODES: { value: TimerMode; label: string }[] = [
  { value: 'stopwatch', label: '正计时' },
  { value: 'countdown', label: '倒计时' },
  { value: 'pomodoro', label: '番茄钟' },
];

const REASONS: { value: InterruptionReason; label: string }[] = [
  { value: 'phone', label: '手机' },
  { value: 'people', label: '他人' },
  { value: 'thoughts', label: '思绪' },
  { value: 'other', label: '其他' },
];

const PHASE_LABELS = { focus: '专注中', shortBreak: '短休息', longBreak: '长休息' } as const;

/** 打断原因可以跳过，不选也会自动收起 */
const REASON_HIDE_MS = 8000;

export default function FocusPage({ settings, onChange, active }: FocusPageProps) {
  const handlePhaseEnd = useCallback(
    (ended: TimerPhase, next: TimerPhase | null): void => {
      const title = next === null ? '倒计时结束' : ended === 'focus' ? '专注结束' : '休息结束';
      const body =
        next === null ? '本次专注已记录' : next === 'focus' ? '回到专注吧' : '该休息一下了';
      setPhaseNotice({ title, body });

      if (!settings.notificationsEnabled) return;
      if (active && document.visibilityState === 'visible') return;
      void showNotification(title, body);
    },
    [settings.notificationsEnabled, active]
  );

  const {
    mode,
    phase,
    isRunning,
    elapsedSeconds,
    formattedTime,
    todayTotalSeconds,
    completedCycles,
    error,
    task,
    taskId,
    setTask,
    start,
    pause,
    reset,
    recordInterruption,
    skipPhase,
    complete,
  } = useTimer(
    {
      mode: settings.timerMode,
      countdownMinutes: settings.countdownMinutes,
      focusMinutes: settings.focusMinutes,
      shortBreakMinutes: settings.shortBreakMinutes,
      longBreakMinutes: settings.longBreakMinutes,
      cyclesBeforeLongBreak: settings.cyclesBeforeLongBreak,
    },
    handlePhaseEnd
  );
  const today = useTodayString();
  const [lastSaved, setLastSaved] = useState('');
  const [showReasons, setShowReasons] = useState(false);
  const [phaseNotice, setPhaseNotice] = useState<{ title: string; body: string } | null>(null);

  const [hours, minutes, seconds] = formattedTime.split(':');
  const todayMinutes = Math.floor(todayTotalSeconds / 60);
  const goalRatio =
    settings.dailyGoalMinutes > 0 ? Math.min(todayMinutes / settings.dailyGoalMinutes, 1) : 0;
  const goalDone = settings.dailyGoalMinutes > 0 && todayMinutes >= settings.dailyGoalMinutes;
  const isBreak = phase !== 'focus';
  const status = isRunning ? PHASE_LABELS[phase] : elapsedSeconds > 0 ? '已暂停' : '准备开始';

  const handleComplete = async () => {
    const result = await complete();
    const name = result?.records[0]?.task;
    setLastSaved(
      result
        ? `已记录 ${result.totalSeconds} 秒${
            result.records.length > 1 ? '（跨零点，已按天拆分）' : ''
          }${name ? ` · ${name}` : ''}`
        : ''
    );
    // 结束后再给一次补记原因的机会，可以跳过
    if (result) setShowReasons(true);
  };

  useEffect(() => {
    if (!showReasons) return;
    const id = window.setTimeout(() => setShowReasons(false), REASON_HIDE_MS);
    return () => window.clearTimeout(id);
  }, [showReasons]);

  const handleStartTask = (item: Task) => {
    setTask({ id: item.id, title: item.title });
    if (!isRunning) start();
    setShowReasons(false);
  };

  const handleToggle = () => {
    if (isRunning) {
      pause();
      setShowReasons(true);
      return;
    }
    start();
    setShowReasons(false);
  };

  const handleReset = () => {
    reset();
    setShowReasons(false);
  };

  return (
    <>
      <Onboarding />

      <header className="focus__header">
        <p className="focus__date">{formatDayLabel(today)}</p>
        <p className="focus__summary">
          今日已专注 <strong>{todayMinutes}</strong> 分钟
        </p>
        {settings.dailyGoalMinutes > 0 && (
          <div className="focus__goal">
            <div className="focus__goal-track">
              <div className="focus__goal-fill" style={{ width: `${goalRatio * 100}%` }} />
            </div>
            <span className={`focus__goal-text${goalDone ? ' focus__goal-text--done' : ''}`}>
              目标 {settings.dailyGoalMinutes} 分钟{goalDone ? ' · 已达成' : ''}
            </span>
          </div>
        )}
        {goalDone && <p className="focus__goal-note">今日目标已达成，继续保持。</p>}
      </header>

      <section className="card focus">
        <div className="segmented" role="group" aria-label="计时模式">
          {MODES.map(({ value, label }) => (
            <button
              key={value}
              type="button"
              className="segmented__item"
              aria-pressed={mode === value}
              onClick={() => onChange({ timerMode: value })}
            >
              {label}
            </button>
          ))}
        </div>

        <TimerSettings mode={mode} settings={settings} onChange={onChange} disabled={isRunning} />

        <div className="focus__label">
          <span className={`focus__dot${isRunning ? ' focus__dot--running' : ''}`} />
          {status}
        </div>

        {task && (
          <div className="focus__task">
            <span>正在专注：{task}</span>
            <button
              type="button"
              className="focus__task-clear"
              onClick={() => setTask(null)}
              aria-label="取消任务关联"
            >
              <CloseIcon />
            </button>
          </div>
        )}

        <div className="focus__time">
          <span key={`h-${hours}`} className="focus__digit">
            {hours}
          </span>
          <span className="focus__colon">:</span>
          <span key={`m-${minutes}`} className="focus__digit">
            {minutes}
          </span>
          <span className="focus__colon">:</span>
          <span key={`s-${seconds}`} className="focus__digit">
            {seconds}
          </span>
        </div>

        {mode === 'pomodoro' && (
          <p className="focus__cycle">
            已完成 {completedCycles} 个番茄 · 每 {settings.cyclesBeforeLongBreak} 个长休息一次
          </p>
        )}

        <div className="focus__actions">
          <button type="button" className="btn btn--primary" onClick={handleToggle}>
            {isRunning ? <PauseIcon /> : <PlayIcon />}
            {isRunning ? '暂停' : '开始'}
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => void handleComplete()}
            disabled={isBreak}
          >
            <CheckIcon />
            完成并记录
          </button>
        </div>

        {showReasons && (
          <div className="focus__interrupt">
            <span className="focus__interrupt-label">因为什么中断？（可跳过）</span>
            <div className="focus__interrupt-options">
              {REASONS.map(({ value, label }) => (
                <button
                  key={value}
                  type="button"
                  className="focus__reason"
                  onClick={() => {
                    recordInterruption(value);
                    setShowReasons(false);
                  }}
                >
                  {label}
                </button>
              ))}
              <button
                type="button"
                className="focus__reason focus__reason--skip"
                onClick={() => setShowReasons(false)}
              >
                跳过
              </button>
            </div>
          </div>
        )}

        <div className="focus__secondary">
          <button type="button" className="focus__reset" onClick={handleReset}>
            <ResetIcon />
            重置
          </button>
          {mode !== 'stopwatch' && (
            <button type="button" className="focus__reset" onClick={() => void skipPhase()}>
              跳过这一段
            </button>
          )}
        </div>

        {error && <p className="focus__notice focus__notice--error">{error}</p>}
        {lastSaved && <p className="focus__notice">{lastSaved}</p>}
      </section>

      <TaskList activeTaskId={taskId} onStartTask={handleStartTask} />

      {phaseNotice && (
        <div
          className="phase-notice"
          role="dialog"
          aria-modal="true"
          aria-label={phaseNotice.title}
        >
          <div className="phase-notice__card">
            <span className="phase-notice__eyebrow">番茄钟提醒</span>
            <h2 className="phase-notice__title">{phaseNotice.title}</h2>
            <p className="phase-notice__body">{phaseNotice.body}</p>
            <button type="button" className="btn btn--primary" onClick={() => setPhaseNotice(null)}>
              知道了
            </button>
          </div>
        </div>
      )}
    </>
  );
}
