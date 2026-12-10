import { useCallback, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { parseLocalDate } from './heatmapData';
import {
  formatDuration,
  formatGrowth,
  getStatistics,
  type PeriodCompletion,
  type TaskSharePeriod,
} from './stats';
import { useStoredData, WATCH_SESSIONS_AND_TASKS } from './useStoredData';
import { useTodayString } from './time';
import './Statistics.css';

/** 饼图最多分 6 块：前 5 个任务加一个「其他」 */
const MAX_SLICES = 5;

const TASK_PERIODS: { value: TaskSharePeriod; label: string }[] = [
  { value: 'day', label: '日' },
  { value: 'week', label: '周' },
  { value: 'month', label: '月' },
  { value: 'year', label: '年' },
];

function formatRate(completion: PeriodCompletion): string {
  return completion.rate === null ? '—' : `${Math.round(completion.rate * 100)}%`;
}

function rateHint(completion: PeriodCompletion): string {
  return completion.total === 0
    ? '没有到期任务'
    : `完成 ${completion.done} / ${completion.total} 项`;
}

export default function Statistics() {
  const today = useTodayString();
  const load = useCallback(() => getStatistics(parseLocalDate(today)), [today]);
  const data = useStoredData(load, null, WATCH_SESSIONS_AND_TASKS);
  const [taskPeriod, setTaskPeriod] = useState<TaskSharePeriod>('week');

  // 挂载后才读存储，服务端和首次客户端渲染保持一致
  if (!data) return null;

  const {
    today: todayStats,
    week,
    month,
    allTime,
    streakDays,
    last7Days,
    timeSlots,
    completion,
    byTask,
    taskShare,
    interruptions,
  } = data;
  const timedMinutes = timeSlots.reduce((sum, slot) => sum + slot.minutes, 0);
  const maxTaskSeconds = byTask.reduce((max, item) => Math.max(max, item.seconds), 0);
  const interruptionTotal = interruptions.reduce((sum, item) => sum + item.count, 0);
  const share = taskShare[taskPeriod];
  const taskTotal = share.reduce((sum, item) => sum + item.seconds, 0);
  const slices = [
    ...share.slice(0, MAX_SLICES).map((item) => ({ name: item.title, value: item.seconds })),
    ...(share.length > MAX_SLICES
      ? [
          {
            name: '其他',
            value: share.slice(MAX_SLICES).reduce((sum, item) => sum + item.seconds, 0),
          },
        ]
      : []),
  ];
  const growthClass =
    week.growthPercent === null || week.growthPercent === 0
      ? ''
      : week.growthPercent > 0
        ? ' stat__growth--up'
        : ' stat__growth--down';

  return (
    <div className="statistics">
      <article className="card stat stat--hero">
        <h2 className="stat__label">历史总专注</h2>
        <p className="stat__value stat__value--hero">{formatDuration(allTime.seconds)}</p>
        <p className="stat__hint">
          共 {allTime.sessions} 次专注 · {allTime.days} 天有记录
        </p>
      </article>

      <div className="statistics__cards">
        <article className="card stat">
          <h2 className="stat__label">今日专注</h2>
          <p className="stat__value">{formatDuration(todayStats.seconds)}</p>
          <p className="stat__hint">完成 {todayStats.sessions} 次</p>
        </article>

        <article className="card stat">
          <h2 className="stat__label">本周专注</h2>
          <p className="stat__value">{formatDuration(week.seconds)}</p>
          <p className="stat__hint">
            较上周
            <span className={`stat__growth${growthClass}`}>{formatGrowth(week.growthPercent)}</span>
          </p>
        </article>

        <article className="card stat">
          <h2 className="stat__label">本月专注</h2>
          <p className="stat__value">{formatDuration(month.seconds)}</p>
          <p className="stat__hint">完成 {month.sessions} 次</p>
        </article>

        <article className="card stat">
          <h2 className="stat__label">连续打卡</h2>
          <p className="stat__value">
            {streakDays}
            <span className="stat__unit"> 天</span>
          </p>
          <p className="stat__hint">{todayStats.sessions > 0 ? '今日已打卡' : '今日未打卡'}</p>
        </article>

        <article className="card stat">
          <h2 className="stat__label">今日完成率</h2>
          <p className="stat__value">{formatRate(completion.today)}</p>
          <p className="stat__hint">{rateHint(completion.today)}</p>
        </article>

        <article className="card stat">
          <h2 className="stat__label">本周完成率</h2>
          <p className="stat__value">{formatRate(completion.week)}</p>
          <p className="stat__hint">{rateHint(completion.week)}</p>
        </article>
      </div>

      <section className="card statistics__section">
        <header className="statistics__header">
          <h2 className="statistics__title">最近 7 天</h2>
          <span className="statistics__sub">单位：分钟</span>
        </header>

        <div className="statistics__chart">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={last7Days} margin={{ top: 24, right: 8, left: -20, bottom: 0 }}>
              <CartesianGrid vertical={false} stroke="var(--border)" />
              <XAxis
                dataKey="weekday"
                axisLine={false}
                tickLine={false}
                tick={{ fill: 'var(--text-muted)', fontSize: 12 }}
              />
              <YAxis
                axisLine={false}
                tickLine={false}
                tick={{ fill: 'var(--text-muted)', fontSize: 12 }}
              />
              <Bar dataKey="minutes" fill="var(--accent)" radius={[6, 6, 0, 0]} maxBarSize={32}>
                <LabelList
                  dataKey="minutes"
                  position="top"
                  fill="var(--text-muted)"
                  fontSize={12}
                />
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>

      <section className="card statistics__section">
        <header className="statistics__header">
          <h2 className="statistics__title">时段分布</h2>
          <span className="statistics__sub">
            {timedMinutes > 0 ? `共 ${timedMinutes} 分钟` : '暂无数据'}
          </span>
        </header>

        <ul className="slots">
          {timeSlots.map((slot) => (
            <li key={slot.key} className="slot">
              <div className="slot__head">
                <span className="slot__label">{slot.label}</span>
                <span className="slot__range">{slot.range}</span>
                <span className="slot__value">
                  {slot.minutes} 分钟 · {Math.round(slot.ratio * 100)}%
                </span>
              </div>
              <div className="slot__track">
                <div className="slot__fill" style={{ width: `${slot.ratio * 100}%` }} />
              </div>
            </li>
          ))}
        </ul>
      </section>

      {interruptions.length > 0 && (
        <section className="card statistics__section">
          <header className="statistics__header">
            <h2 className="statistics__title">打断原因</h2>
            <span className="statistics__sub">共 {interruptionTotal} 次</span>
          </header>

          <ul className="slots">
            {interruptions.map((item) => (
              <li key={item.reason} className="slot">
                <div className="slot__head">
                  <span className="slot__label">{item.label}</span>
                  <span className="slot__value">
                    {item.count} 次 · {Math.round((item.count / interruptionTotal) * 100)}%
                  </span>
                </div>
                <div className="slot__track">
                  <div
                    className="slot__fill"
                    style={{ width: `${(item.count / interruptionTotal) * 100}%` }}
                  />
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="card statistics__section">
        <header className="statistics__header">
          <h2 className="statistics__title">任务占比</h2>
          <span className="statistics__sub">
            {taskTotal > 0 ? `共 ${formatDuration(taskTotal)}` : '暂无数据'}
          </span>
        </header>

        <div className="segmented statistics__period" role="group" aria-label="占比周期">
          {TASK_PERIODS.map(({ value, label }) => (
            <button
              key={value}
              type="button"
              className="segmented__item"
              aria-pressed={taskPeriod === value}
              onClick={() => setTaskPeriod(value)}
            >
              {label}
            </button>
          ))}
        </div>

        {slices.length === 0 ? (
          <p className="statistics__empty">还没有关联任务的专注记录</p>
        ) : (
          <>
            <div className="statistics__pie">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={slices}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={52}
                    outerRadius={84}
                    paddingAngle={2}
                    stroke="var(--surface)"
                    strokeWidth={2}
                    isAnimationActive={false}
                  >
                    {slices.map((slice, index) => (
                      <Cell key={slice.name} fill={`var(--chart-${(index % 6) + 1})`} />
                    ))}
                  </Pie>
                  <Tooltip
                    formatter={(value) => formatDuration(Number(value))}
                    contentStyle={{
                      backgroundColor: 'var(--surface)',
                      border: '1px solid var(--border)',
                      borderRadius: 12,
                      fontSize: 12,
                    }}
                    itemStyle={{ color: 'var(--text)' }}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>

            <ul className="pie-legend">
              {slices.map((slice, index) => (
                <li key={slice.name} className="pie-legend__item">
                  <span
                    className="pie-legend__dot"
                    style={{ backgroundColor: `var(--chart-${(index % 6) + 1})` }}
                  />
                  <span className="pie-legend__name">{slice.name}</span>
                  <span className="pie-legend__value">
                    {formatDuration(slice.value)} · {Math.round((slice.value / taskTotal) * 100)}%
                  </span>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>

      <section className="card statistics__section">
        <header className="statistics__header">
          <h2 className="statistics__title">按任务</h2>
          <span className="statistics__sub">
            {byTask.length > 0 ? `共 ${byTask.length} 个任务` : '暂无数据'}
          </span>
        </header>

        {byTask.length === 0 ? (
          <p className="statistics__empty">还没有关联任务的专注记录</p>
        ) : (
          <ul className="slots">
            {byTask.map((item) => (
              <li key={item.title} className="slot">
                <div className="slot__head">
                  <span className="slot__label">{item.title}</span>
                  <span className="slot__value">
                    {item.sessions} 次 · {formatDuration(item.seconds)}
                    {item.estimate !== null ? ` · 预计 ${item.estimate} 个` : ''}
                  </span>
                </div>
                <div className="slot__track">
                  <div
                    className="slot__fill"
                    style={{
                      width: `${maxTaskSeconds > 0 ? (item.seconds / maxTaskSeconds) * 100 : 0}%`,
                    }}
                  />
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
