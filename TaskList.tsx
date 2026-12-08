import { useCallback, useState, type FormEvent } from 'react';
import { CloseIcon } from './icons';
import { addTask, readTodayTasks, removeTask, toggleTask, type Task } from './tasks';
import { useStoredData, WATCH_TASKS } from './useStoredData';
import { useTodayString } from './time';
import './TaskList.css';

export interface TaskListProps {
  /** 当前正在专注的任务 id，用来高亮对应行 */
  activeTaskId: string;
  /** 点击任务标题时调用，由页面决定是否开始计时 */
  onStartTask: (task: Task) => void;
}

const EMPTY_TASKS: Task[] = [];

export default function TaskList({ activeTaskId, onStartTask }: TaskListProps) {
  const [title, setTitle] = useState('');
  const today = useTodayString();
  const load = useCallback(() => readTodayTasks(today), [today]);
  const tasks = useStoredData(load, EMPTY_TASKS, WATCH_TASKS);

  const handleAdd = (event: FormEvent) => {
    event.preventDefault();
    const trimmed = title.trim();
    if (!trimmed) return;
    void addTask({ title: trimmed, dueDate: today });
    setTitle('');
  };

  return (
    <section className="card tasks">
      <h2 className="tasks__title">今日任务</h2>

      <form className="tasks__form" onSubmit={handleAdd}>
        <input
          className="tasks__input"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          placeholder="添加一件今天要做的事"
          aria-label="新任务"
        />
        <button type="submit" className="btn">
          添加
        </button>
      </form>

      {tasks.length === 0 ? (
        <p className="tasks__empty">还没有任务，点一条任务就能开始计时</p>
      ) : (
        <ul className="tasks__list">
          {tasks.map((task) => (
            <li key={task.id} className={`task${task.id === activeTaskId ? ' task--active' : ''}`}>
              <input
                type="checkbox"
                className="task__check"
                checked={task.done}
                onChange={() => void toggleTask(task)}
                aria-label={`标记「${task.title}」为${task.done ? '未完成' : '已完成'}`}
              />
              <button
                type="button"
                className={`task__title${task.done ? ' task__title--done' : ''}`}
                onClick={() => onStartTask(task)}
              >
                {task.title}
              </button>
              {task.dueDate !== null && task.dueDate < today && !task.done && (
                <span className="task__tag">逾期</span>
              )}
              <button
                type="button"
                className="task__remove"
                onClick={() => void removeTask(task)}
                aria-label={`删除「${task.title}」`}
              >
                <CloseIcon />
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
