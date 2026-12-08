import type { Settings } from './settings';
import type { TimerMode } from './useTimer';

interface Field {
  key:
    | 'countdownMinutes'
    | 'focusMinutes'
    | 'shortBreakMinutes'
    | 'longBreakMinutes'
    | 'cyclesBeforeLongBreak';
  label: string;
  unit: string;
  max: number;
}

const COUNTDOWN_FIELDS: Field[] = [
  { key: 'countdownMinutes', label: '时长', unit: '分钟', max: 240 },
];

const POMODORO_FIELDS: Field[] = [
  { key: 'focusMinutes', label: '专注', unit: '分钟', max: 240 },
  { key: 'shortBreakMinutes', label: '短休', unit: '分钟', max: 120 },
  { key: 'longBreakMinutes', label: '长休', unit: '分钟', max: 240 },
  { key: 'cyclesBeforeLongBreak', label: '循环', unit: '个', max: 12 },
];

interface TimerSettingsProps {
  mode: TimerMode;
  settings: Settings;
  onChange: (patch: Partial<Settings>) => void;
  /** 计时进行中不让改，避免中途改目标时长直接结束当前段 */
  disabled: boolean;
}

export default function TimerSettings({ mode, settings, onChange, disabled }: TimerSettingsProps) {
  if (mode === 'stopwatch') return null;

  const fields = mode === 'countdown' ? COUNTDOWN_FIELDS : POMODORO_FIELDS;

  return (
    <div className="focus__settings">
      {fields.map(({ key, label, unit, max }) => (
        <label key={key} className="focus__setting">
          <span className="focus__setting-label">{label}</span>
          <input
            className="focus__setting-input"
            type="number"
            min={1}
            max={max}
            value={settings[key]}
            disabled={disabled}
            aria-label={`${label}（${unit}）`}
            onChange={(event) => {
              const value = Number(event.target.value);
              if (!Number.isFinite(value)) return;
              onChange({
                [key]: Math.min(Math.max(Math.round(value), 1), max),
              } as Partial<Settings>);
            }}
          />
          <span className="focus__setting-unit">{unit}</span>
        </label>
      ))}
    </div>
  );
}
