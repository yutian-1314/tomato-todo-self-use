import {
  useCallback,
  useMemo,
  useState,
  type FormEvent,
  type KeyboardEvent,
  type PointerEvent,
} from 'react';
import { CloseIcon, GripIcon } from './icons';
import {
  addList,
  addTask,
  readLists,
  readTasks,
  removeList,
  removeTask,
  reorderTasks,
  toggleTask,
  type Priority,
  type RepeatRule,
  type Task,
  type TaskList,
} from './tasks';
import { useStoredData, WATCH_TASKS_AND_LISTS } from './useStoredData';
import { useTodayString } from './time';
import { DEFAULT_LIST_ID } from './types';
import './TodoPage.css';

interface TodoData {
  lists: TaskList[];
  tasks: Task[];
}

const EMPTY: TodoData = { lists: [], tasks: [] };
const ALL = 'all';

const PRIORITY_LABELS: Record<Priority, string> = { high: '高', medium: '中', low: '低' };
const REPEAT_LABELS: Record<RepeatRule, string> = { none: '不重复', daily: '每天', weekly: '每周' };

function formatShortDate(date: string): string {
  const [, month, day] = date.split('-');
  return `${Number(month)}月${Number(day)}日`;
}

export default function TodoPage() {
  const today = useTodayString();
  const load = useCallback(
    async () => ({ lists: await readLists(), tasks: await readTasks() }),
    []
  );
  const { lists, tasks } = useStoredData(load, EMPTY, WATCH_TASKS_AND_LISTS);

  const [listId, setListId] = useState<string>(ALL);
  const [title, setTitle] = useState('');
  const [priority, setPriority] = useState<Priority>('medium');
  const [dueDate, setDueDate] = useState('');
  const [repeat, setRepeat] = useState<RepeatRule>('none');
  const [estimate, setEstimate] = useState('');
  const [newListName, setNewListName] = useState('');
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [subtaskTitle, setSubtaskTitle] = useState<Record<string, string>>({});
  const [drag, setDrag] = useState<{ id: string; overId: string } | null>(null);

  const groups = useMemo(() => {
    const known = new Map(lists.map((list) => [list.id, list]));
    const ids = new Set<string>();
    if (listId === ALL) {
      lists.forEach((list) => ids.add(list.id));
      tasks.forEach((task) => ids.add(task.listId));
    } else {
      ids.add(listId);
    }
    return [...ids].map((id) => ({
      id,
      name: known.get(id)?.name ?? '默认清单',
      list: known.get(id) ?? null,
    }));
  }, [lists, tasks, listId]);

  const handleAddTask = (event: FormEvent) => {
    event.preventDefault();
    const trimmed = title.trim();
    if (!trimmed) return;
    void addTask({
      title: trimmed,
      listId: listId === ALL ? DEFAULT_LIST_ID : listId,
      priority,
      dueDate: dueDate || null,
      repeat,
      estimate: estimate === '' ? null : Number(estimate),
    });
    setTitle('');
  };

  const handleAddList = (event: FormEvent) => {
    event.preventDefault();
    const trimmed = newListName.trim();
    if (!trimmed) return;
    void addList(trimmed);
    setNewListName('');
  };

  const handleAddSubtask = (event: FormEvent, parent: Task) => {
    event.preventDefault();
    const trimmed = (subtaskTitle[parent.id] ?? '').trim();
    if (!trimmed) return;
    void addTask({ title: trimmed, listId: parent.listId, parentId: parent.id });
    setSubtaskTitle((prev) => ({ ...prev, [parent.id]: '' }));
  };

  const handleDragStart = (event: PointerEvent<HTMLButtonElement>, task: Task) => {
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    setDrag({ id: task.id, overId: task.id });
  };

  const handleDragMove = (event: PointerEvent<HTMLButtonElement>) => {
    if (!drag) return;
    const row = document.elementFromPoint(event.clientX, event.clientY)?.closest('[data-task-id]');
    const overId = row?.getAttribute('data-task-id');
    if (overId && overId !== drag.overId) setDrag({ ...drag, overId });
  };

  const handleDragEnd = (ids: string[]) => {
    if (drag && drag.id !== drag.overId) {
      const next = [...ids];
      const from = next.indexOf(drag.id);
      const to = next.indexOf(drag.overId);
      if (from !== -1 && to !== -1) {
        next.splice(from, 1);
        next.splice(to, 0, drag.id);
        void reorderTasks(next);
      }
    }
    setDrag(null);
  };

  const handleDragKeyDown = (event: KeyboardEvent, task: Task, ids: string[]) => {
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
    event.preventDefault();

    const index = ids.indexOf(task.id);
    const target = event.key === 'ArrowUp' ? index - 1 : index + 1;
    if (index === -1 || target < 0 || target >= ids.length) return;

    const next = [...ids];
    [next[index], next[target]] = [next[target], next[index]];
    void reorderTasks(next);
  };

  return (
    <div className="todo">
      <section className="card todo__panel">
        <div className="todo__lists" role="group" aria-label="清单筛选">
          <button
            type="button"
            className="todo__chip"
            aria-pressed={listId === ALL}
            onClick={() => setListId(ALL)}
          >
            全部
          </button>
          {lists.map((list) => (
            <button
              key={list.id}
              type="button"
              className="todo__chip"
              aria-pressed={listId === list.id}
              onClick={() => setListId(list.id)}
            >
              {list.name}
            </button>
          ))}
        </div>

        <form className="todo__new-list" onSubmit={handleAddList}>
          <input
            className="todo__input"
            value={newListName}
            onChange={(event) => setNewListName(event.target.value)}
            placeholder="新建清单"
            aria-label="新清单名称"
          />
          <button type="submit" className="btn">
            新建
          </button>
        </form>

        <form className="todo__form" onSubmit={handleAddTask}>
          <input
            className="todo__input"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="添加任务"
            aria-label="新任务"
          />
          <div className="todo__options">
            <select
              className="todo__select"
              value={priority}
              onChange={(event) => setPriority(event.target.value as Priority)}
              aria-label="优先级"
            >
              <option value="high">高优先级</option>
              <option value="medium">中优先级</option>
              <option value="low">低优先级</option>
            </select>
            <input
              className="todo__select"
              type="date"
              value={dueDate}
              onChange={(event) => setDueDate(event.target.value)}
              aria-label="截止日期"
            />
            <select
              className="todo__select"
              value={repeat}
              onChange={(event) => setRepeat(event.target.value as RepeatRule)}
              aria-label="重复规则"
            >
              <option value="none">不重复</option>
              <option value="daily">每天</option>
              <option value="weekly">每周</option>
            </select>
            <input
              className="todo__select"
              type="number"
              min={1}
              max={20}
              value={estimate}
              onChange={(event) => setEstimate(event.target.value)}
              placeholder="预计番茄数"
              aria-label="预计番茄数"
            />
            <button type="submit" className="btn">
              添加
            </button>
          </div>
        </form>
      </section>

      {groups.map((group) => {
        const groupTasks = tasks.filter(
          (task) => task.listId === group.id && task.parentId === null
        );
        return (
          <section key={group.id} className="card todo__group">
            <header className="todo__group-head">
              <h2 className="todo__group-title">{group.name}</h2>
              {group.list && (
                <button
                  type="button"
                  className="todo__remove"
                  onClick={() => void removeList(group.list as TaskList)}
                  aria-label={`删除清单「${group.name}」`}
                >
                  <CloseIcon />
                </button>
              )}
            </header>

            {groupTasks.length === 0 ? (
              <p className="todo__empty">这个清单还没有任务</p>
            ) : (
              <ul className="todo__list">
                {groupTasks.map((task) => {
                  const subs = tasks.filter((item) => item.parentId === task.id);
                  const doneSubs = subs.filter((item) => item.done).length;
                  const isOpen = expanded[task.id] === true;
                  return (
                    <li
                      key={task.id}
                      className={`todo__item${
                        drag?.id === task.id ? ' todo__item--dragging' : ''
                      }${drag && drag.overId === task.id && drag.id !== task.id ? ' todo__item--over' : ''}`}
                    >
                      <div className="todo__row" data-task-id={task.id}>
                        <button
                          type="button"
                          className="todo__drag"
                          aria-label={`拖动排序：${task.title}`}
                          onPointerDown={(event) => handleDragStart(event, task)}
                          onPointerMove={handleDragMove}
                          onPointerUp={() => handleDragEnd(groupTasks.map((item) => item.id))}
                          onPointerCancel={() => setDrag(null)}
                          onKeyDown={(event) =>
                            handleDragKeyDown(
                              event,
                              task,
                              groupTasks.map((item) => item.id)
                            )
                          }
                        >
                          <GripIcon />
                        </button>
                        <input
                          type="checkbox"
                          className="todo__check"
                          checked={task.done}
                          onChange={() => void toggleTask(task)}
                          aria-label={`标记「${task.title}」为${task.done ? '未完成' : '已完成'}`}
                        />
                        <span className={`todo__title${task.done ? ' todo__title--done' : ''}`}>
                          {task.title}
                        </span>
                        <span className={`todo__priority todo__priority--${task.priority}`}>
                          {PRIORITY_LABELS[task.priority]}
                        </span>
                        {task.dueDate && (
                          <span
                            className={`todo__due${
                              task.dueDate < today && !task.done ? ' todo__due--overdue' : ''
                            }`}
                          >
                            {formatShortDate(task.dueDate)}
                          </span>
                        )}
                        {task.repeat !== 'none' && (
                          <span className="todo__repeat">{REPEAT_LABELS[task.repeat]}</span>
                        )}
                        {task.estimate !== null && (
                          <span className="todo__repeat">预计 {task.estimate} 个</span>
                        )}
                        <button
                          type="button"
                          className="todo__subtask-toggle"
                          onClick={() => setExpanded((prev) => ({ ...prev, [task.id]: !isOpen }))}
                          aria-expanded={isOpen}
                        >
                          子任务 {doneSubs}/{subs.length}
                        </button>
                        <button
                          type="button"
                          className="todo__remove"
                          onClick={() => void removeTask(task)}
                          aria-label={`删除「${task.title}」`}
                        >
                          <CloseIcon />
                        </button>
                      </div>

                      {isOpen && (
                        <ul className="todo__subtasks">
                          {subs.map((sub) => (
                            <li key={sub.id} className="todo__subtask">
                              <input
                                type="checkbox"
                                className="todo__check"
                                checked={sub.done}
                                onChange={() => void toggleTask(sub)}
                                aria-label={`标记「${sub.title}」为${sub.done ? '未完成' : '已完成'}`}
                              />
                              <span
                                className={`todo__title${sub.done ? ' todo__title--done' : ''}`}
                              >
                                {sub.title}
                              </span>
                              <button
                                type="button"
                                className="todo__remove"
                                onClick={() => void removeTask(sub)}
                                aria-label={`删除「${sub.title}」`}
                              >
                                <CloseIcon />
                              </button>
                            </li>
                          ))}
                          <li className="todo__subtask">
                            <form
                              className="todo__subtask-form"
                              onSubmit={(event) => handleAddSubtask(event, task)}
                            >
                              <input
                                className="todo__input"
                                value={subtaskTitle[task.id] ?? ''}
                                onChange={(event) =>
                                  setSubtaskTitle((prev) => ({
                                    ...prev,
                                    [task.id]: event.target.value,
                                  }))
                                }
                                placeholder="添加子任务"
                                aria-label={`给「${task.title}」添加子任务`}
                              />
                              <button type="submit" className="btn">
                                添加子任务
                              </button>
                            </form>
                          </li>
                        </ul>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        );
      })}
    </div>
  );
}
