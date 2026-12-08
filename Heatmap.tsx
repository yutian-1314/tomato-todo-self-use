import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent,
} from 'react';
import { getSessions } from './db';
import {
  buildHeatmapData,
  buildMonthData,
  buildWeekData,
  formatHeatmapTooltip,
  formatMonthTitle,
  formatWeekRange,
  getHeatmapLevel,
  getMonthLabels,
  groupIntoWeeks,
  parseLocalDate,
  WEEKDAY_LABELS,
  type HeatmapDay,
} from './heatmapData';
import { useStoredData, WATCH_SESSIONS } from './useStoredData';
import { useTodayString } from './time';
import './Heatmap.css';

const LEVELS = [0, 1, 2, 3, 4] as const;
const TOOLTIP_MARGIN = 8;
const EMPTY_DAYS: HeatmapDay[] = [];

export type HeatmapView = 'week' | 'month' | 'year';

const VIEWS: { view: HeatmapView; label: string }[] = [
  { view: 'week', label: '周' },
  { view: 'month', label: '月' },
  { view: 'year', label: '年' },
];

export interface HeatmapProps {
  /** 初始视图，默认 'month' */
  defaultView?: HeatmapView;
  /** 年视图统计天数，默认 365 */
  days?: number;
}

interface HoverState {
  day: HeatmapDay;
  x: number;
  y: number;
}

export default function Heatmap({ defaultView = 'month', days = 365 }: HeatmapProps) {
  const [view, setView] = useState<HeatmapView>(defaultView);
  const [hover, setHover] = useState<HoverState | null>(null);
  const tooltipRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const today = useTodayString();

  const load = useCallback(async () => {
    const sessions = await getSessions();
    const base = parseLocalDate(today);
    return view === 'week'
      ? buildWeekData(sessions, base)
      : view === 'month'
        ? buildMonthData(sessions, base)
        : buildHeatmapData(sessions, days, base);
  }, [view, days, today]);

  const data = useStoredData(load, EMPTY_DAYS, WATCH_SESSIONS);

  const weeks = useMemo(() => groupIntoWeeks(data), [data]);
  const monthLabels = useMemo(() => getMonthLabels(weeks), [weeks]);

  useEffect(() => {
    // 年视图最新的一周在最右，默认滚到那边才能看到今天
    const el = scrollRef.current;
    if (!el || view !== 'year') return;
    el.scrollLeft = el.scrollWidth;
  }, [view, weeks]);

  const handleEnter = (event: MouseEvent<HTMLDivElement>, day: HeatmapDay): void => {
    const rect = event.currentTarget.getBoundingClientRect();
    setHover({ day, x: rect.left + rect.width / 2, y: rect.top });
  };

  useLayoutEffect(() => {
    const el = tooltipRef.current;
    if (!hover || !el) return;
    // 贴边的格子会让居中的 Tooltip 溢出视口，按自身宽度把横坐标收回来
    const half = el.offsetWidth / 2;
    const min = half + TOOLTIP_MARGIN;
    const max = Math.max(min, window.innerWidth - half - TOOLTIP_MARGIN);
    const x = Math.min(Math.max(hover.x, min), max);
    if (x !== hover.x) setHover({ ...hover, x });
  }, [hover]);

  const renderCell = (day: HeatmapDay | null, key: string) =>
    day ? (
      <div
        key={key}
        role="img"
        aria-label={formatHeatmapTooltip(day)}
        className={`heatmap__cell heatmap__cell--level-${getHeatmapLevel(day.minutes)}`}
        onMouseEnter={(event) => handleEnter(event, day)}
        onMouseLeave={() => setHover(null)}
        onClick={(event) => handleEnter(event, day)}
      >
        {view !== 'year' && (
          <span className="heatmap__day">{parseLocalDate(day.date).getDate()}</span>
        )}
      </div>
    ) : (
      <div key={key} className="heatmap__cell heatmap__cell--empty" aria-hidden="true" />
    );

  const renderWeeks = () =>
    weeks.map((week, weekIndex) =>
      week.map((day, dayIndex) =>
        renderCell(day, day ? day.date : `empty-${weekIndex}-${dayIndex}`)
      )
    );

  const title =
    view === 'week'
      ? `本周（${formatWeekRange(today)}）`
      : view === 'month'
        ? formatMonthTitle(today)
        : null;

  return (
    <div className="heatmap" role="group" aria-label="专注时长热力图">
      <div className="heatmap__toolbar">
        <div className="segmented" role="group" aria-label="视图切换">
          {VIEWS.map(({ view: item, label }) => (
            <button
              key={item}
              type="button"
              className="segmented__item"
              aria-pressed={item === view}
              onClick={() => setView(item)}
            >
              {label}
            </button>
          ))}
        </div>
        {title && <span className="heatmap__title">{title}</span>}
      </div>

      <div ref={scrollRef} className="heatmap__scroll" onScroll={() => setHover(null)}>
        {view === 'year' ? (
          <>
            <div className="heatmap__months">
              {monthLabels.map(({ index, label }) => (
                <span
                  key={`${label}-${index}`}
                  className="heatmap__month"
                  style={{ left: `calc(${index} * (var(--cell-size) + var(--cell-gap)))` }}
                >
                  {label}
                </span>
              ))}
            </div>

            <div className="heatmap__body">
              <div className="heatmap__weekdays" aria-hidden="true">
                {WEEKDAY_LABELS.map((label) => (
                  <span key={label}>{label}</span>
                ))}
              </div>

              <div className="heatmap__grid">{renderWeeks()}</div>
            </div>
          </>
        ) : (
          <>
            <div className="heatmap__weekdays heatmap__weekdays--row" aria-hidden="true">
              {WEEKDAY_LABELS.map((label) => (
                <span key={label}>{label}</span>
              ))}
            </div>

            <div className="heatmap__grid heatmap__grid--calendar">{renderWeeks()}</div>
          </>
        )}

        <div className="heatmap__legend" aria-hidden="true">
          <span>少</span>
          {LEVELS.map((level) => (
            <div key={level} className={`heatmap__cell heatmap__cell--level-${level}`} />
          ))}
          <span>多</span>
        </div>
      </div>

      {hover && (
        <div
          ref={tooltipRef}
          className="heatmap__tooltip"
          role="tooltip"
          style={{ left: hover.x, top: hover.y }}
        >
          {formatHeatmapTooltip(hover.day)}
        </div>
      )}
    </div>
  );
}
