import { FormEvent, useEffect, useMemo, useState } from "react";
import type { AuthUser } from "./authClient";
import { getLocalDateKey } from "./date";
import {
  isHabitRepositoryError,
  type HabitRepository,
  type HabitRepositorySource,
} from "./habitRepository";
import {
  getHabitNameFormatError,
  MAX_HABIT_NAME_LENGTH,
  normalizeHabitName,
} from "./habitRules";
import { createLocalHabitRepository } from "./localHabitRepository";
import type { Habit } from "./types";

const QUICK_SUGGESTIONS = ["喝水", "运动", "阅读"];

interface AppProps {
  repository?: HabitRepository;
  currentUser?: AuthUser;
  onLogout?: () => Promise<void> | void;
}

function CheckIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="m5 12 4.2 4.2L19 6.5" />
    </svg>
  );
}

function PlusIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}

function EditIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="m14.5 5.5 4 4M4 20l3.8-.8L19.6 7.4a2.1 2.1 0 0 0-3-3L4.8 16.2 4 20Z" />
    </svg>
  );
}

function TrashIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M4 7h16M9 7V4h6v3m3 0-1 14H7L6 7m4 4v6m4-6v6" />
    </svg>
  );
}

function SparkleIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 3c.7 4.6 2.4 6.3 7 7-4.6.7-6.3 2.4-7 7-.7-4.6-2.4-6.3-7-7 4.6-.7 6.3-2.4 7-7Z" />
      <path d="M19 16c.3 2 1 2.7 3 3-2 .3-2.7 1-3 3-.3-2-1-2.7-3-3 2-.3 2.7-1 3-3Z" />
    </svg>
  );
}

function formatDateLabel(dateKey: string): string {
  return new Intl.DateTimeFormat("zh-CN", {
    month: "long",
    day: "numeric",
    weekday: "long",
  }).format(new Date(`${dateKey}T12:00:00`));
}

function getGreeting(): string {
  const hour = new Date().getHours();

  if (hour < 6) return "夜深了";
  if (hour < 11) return "早上好";
  if (hour < 14) return "中午好";
  if (hour < 18) return "下午好";
  return "晚上好";
}

function getRepositoryErrorMessage(error: unknown): string {
  if (isHabitRepositoryError(error)) {
    switch (error.code) {
      case "INVALID_NAME":
        return `习惯名称不能为空，且不要超过 ${MAX_HABIT_NAME_LENGTH} 个字`;
      case "DUPLICATE_NAME":
        return "这个习惯已经在列表里了";
      case "NOT_FOUND":
        return "这个习惯已经不存在了，请刷新后重试";
      case "INVALID_DATE":
        return "日期状态异常，请刷新页面后重试";
      case "VALIDATION_ERROR":
        return "提交的数据格式不正确，请检查后重试";
      case "NETWORK_UNAVAILABLE":
        return "无法连接服务器，请确认后端已经启动";
      case "SERVER_ERROR":
        return "服务器暂时无法处理请求，请稍后重试";
      case "STORAGE_UNAVAILABLE":
        return "浏览器暂时无法保存数据，请检查存储权限";
      case "UNAUTHENTICATED":
        return "登录状态已失效，请重新登录";
      case "FORBIDDEN":
        return "当前账号没有执行这个操作的权限";
      case "RATE_LIMITED":
        return "操作太频繁，请稍后再试";
    }
  }

  return "操作没有完成，请稍后再试";
}

function toggleIdInSet(ids: Set<string>, habitId: string): Set<string> {
  const nextIds = new Set(ids);

  if (nextIds.has(habitId)) {
    nextIds.delete(habitId);
  } else {
    nextIds.add(habitId);
  }

  return nextIds;
}

function App({
  repository: providedRepository,
  currentUser,
  onLogout,
}: AppProps = {}) {
  const repository = useMemo(
    () => providedRepository ?? createLocalHabitRepository(),
    [providedRepository],
  );
  const [habits, setHabits] = useState<Habit[]>([]);
  const [completedIds, setCompletedIds] = useState<string[]>([]);
  const [today, setToday] = useState(() => getLocalDateKey());
  const [habitName, setHabitName] = useState("");
  const [inputError, setInputError] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editError, setEditError] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [actionError, setActionError] = useState("");
  const [isAdding, setIsAdding] = useState(false);
  const [isRenaming, setIsRenaming] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [pendingHabitIds, setPendingHabitIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [reloadKey, setReloadKey] = useState(0);
  const [dataSource, setDataSource] = useState<HabitRepositorySource | null>(
    () => repository.getSource?.() ?? null,
  );

  useEffect(() => {
    let isActive = true;

    setIsLoading(true);
    setLoadError("");

    Promise.all([
      repository.listHabits(),
      repository.getCompletions(today),
    ])
      .then(([nextHabits, nextCompletedIds]) => {
        if (!isActive) return;
        setHabits(nextHabits);
        setCompletedIds(nextCompletedIds);
        setDataSource(repository.getSource?.() ?? null);
      })
      .catch((error: unknown) => {
        if (!isActive) return;
        setDataSource(repository.getSource?.() ?? null);
        setLoadError(getRepositoryErrorMessage(error));
      })
      .finally(() => {
        if (isActive) setIsLoading(false);
      });

    return () => {
      isActive = false;
    };
  }, [repository, reloadKey, today]);

  useEffect(() => {
    const refreshDate = () => setToday(getLocalDateKey());
    const now = new Date();
    const nextDay = new Date(now);
    nextDay.setHours(24, 0, 0, 100);

    const midnightTimer = window.setTimeout(
      refreshDate,
      nextDay.getTime() - now.getTime(),
    );

    window.addEventListener("focus", refreshDate);
    document.addEventListener("visibilitychange", refreshDate);

    return () => {
      window.clearTimeout(midnightTimer);
      window.removeEventListener("focus", refreshDate);
      document.removeEventListener("visibilitychange", refreshDate);
    };
  }, [today]);

  const completedIdSet = useMemo(() => new Set(completedIds), [completedIds]);
  const completedCount = habits.filter((habit) =>
    completedIdSet.has(habit.id),
  ).length;
  const totalCount = habits.length;
  const progress = totalCount === 0 ? 0 : (completedCount / totalCount) * 100;
  const dateLabel = formatDateLabel(today);

  const addPendingHabit = (habitId: string) => {
    setPendingHabitIds((current) => new Set(current).add(habitId));
  };

  const removePendingHabit = (habitId: string) => {
    setPendingHabitIds((current) => {
      const next = new Set(current);
      next.delete(habitId);
      return next;
    });
  };

  const createHabit = async (rawName: string): Promise<boolean> => {
    if (isAdding) return false;

    const name = normalizeHabitName(rawName);
    const formatError = getHabitNameFormatError(name);

    if (formatError) {
      setHabitName(rawName);
      setInputError(formatError);
      return false;
    }

    setIsAdding(true);
    setInputError("");
    setActionError("");

    try {
      const habit = await repository.addHabit(name);
      setDataSource(repository.getSource?.() ?? null);
      setHabits((current) => [...current, habit]);
      setHabitName("");
      return true;
    } catch (error: unknown) {
      setDataSource(repository.getSource?.() ?? null);
      setHabitName(rawName);
      setInputError(getRepositoryErrorMessage(error));
      return false;
    } finally {
      setIsAdding(false);
    }
  };

  const handleAddHabit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!isLoading && !loadError) {
      void createHabit(habitName);
    }
  };

  const handleQuickAdd = (name: string) => {
    void createHabit(name);
  };

  const toggleHabit = async (habitId: string) => {
    if (pendingHabitIds.has(habitId)) return;

    const wasCompleted = completedIdSet.has(habitId);
    const shouldBeCompleted = !wasCompleted;

    addPendingHabit(habitId);
    setActionError("");
    setCompletedIds((current) => Array.from(toggleIdInSet(new Set(current), habitId)));

    try {
      await repository.setCompletion(habitId, today, shouldBeCompleted);
      setDataSource(repository.getSource?.() ?? null);
    } catch (error: unknown) {
      setDataSource(repository.getSource?.() ?? null);
      setCompletedIds((current) => {
        const next = new Set(current);

        if (wasCompleted) {
          next.add(habitId);
        } else {
          next.delete(habitId);
        }

        return Array.from(next);
      });
      setActionError(getRepositoryErrorMessage(error));
    } finally {
      removePendingHabit(habitId);
    }
  };

  const startEditing = (habit: Habit) => {
    setEditingId(habit.id);
    setEditName(habit.name);
    setEditError("");
    setActionError("");
  };

  const cancelEditing = () => {
    setEditingId(null);
    setEditName("");
    setEditError("");
  };

  const handleEditHabit = async (
    event: FormEvent<HTMLFormElement>,
    habitId: string,
  ) => {
    event.preventDefault();

    if (isRenaming) return;

    const name = normalizeHabitName(editName);
    const formatError = getHabitNameFormatError(name);

    if (formatError) {
      setEditError(formatError);
      return;
    }

    setIsRenaming(true);
    setEditError("");
    setActionError("");

    try {
      const updatedHabit = await repository.renameHabit(habitId, name);
      setDataSource(repository.getSource?.() ?? null);
      setHabits((current) =>
        current.map((habit) =>
          habit.id === habitId ? updatedHabit : habit,
        ),
      );
      cancelEditing();
    } catch (error: unknown) {
      setDataSource(repository.getSource?.() ?? null);
      setEditError(getRepositoryErrorMessage(error));
    } finally {
      setIsRenaming(false);
    }
  };

  const deleteHabit = async (habit: Habit) => {
    const shouldDelete = window.confirm(
      `确定删除“${habit.name}”吗？\n这个习惯的打卡记录也会一起删除。`,
    );

    if (!shouldDelete || pendingHabitIds.has(habit.id)) {
      return;
    }

    addPendingHabit(habit.id);
    setActionError("");

    try {
      await repository.removeHabit(habit.id);
      setDataSource(repository.getSource?.() ?? null);
      setHabits((current) => current.filter((item) => item.id !== habit.id));
      setCompletedIds((current) => current.filter((id) => id !== habit.id));

      if (editingId === habit.id) {
        cancelEditing();
      }
    } catch (error: unknown) {
      setDataSource(repository.getSource?.() ?? null);
      setActionError(getRepositoryErrorMessage(error));
    } finally {
      removePendingHabit(habit.id);
    }
  };

  const retryLoading = () => {
    setActionError("");
    setReloadKey((current) => current + 1);
  };

  const handleLogout = async () => {
    if (!onLogout || isLoggingOut) return;

    setIsLoggingOut(true);
    setActionError("");

    try {
      await onLogout();
    } catch {
      setActionError("退出登录失败，请稍后再试");
      setIsLoggingOut(false);
    }
  };

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true">
            <CheckIcon />
          </span>
          <div>
            <p className="eyebrow">MY HABITS</p>
            <p className="brand-name">今日习惯</p>
          </div>
        </div>
        <div className="topbar-actions">
          <div className="date-pill">{dateLabel}</div>
          {currentUser && onLogout && (
            <div className="account-box">
              <span className="account-email" title={currentUser.email}>
                {currentUser.email}
              </span>
              <button
                type="button"
                className="logout-button"
                onClick={() => void handleLogout()}
                disabled={isLoggingOut}
              >
                {isLoggingOut ? "退出中..." : "退出"}
              </button>
            </div>
          )}
        </div>
      </header>

      <main>
        <section
          className="summary-card"
          aria-label={`今天完成 ${completedCount}/${totalCount} 项`}
        >
          <div className="summary-decoration summary-decoration-one" />
          <div className="summary-decoration summary-decoration-two" />

          <div className="summary-copy">
            <p className="greeting">{getGreeting()}，今天也要好好照顾自己。</p>
            <h1>把小小的坚持，变成看得见的进步。</h1>
            <p className="summary-note">
              {isLoading
                ? "正在读取今天的习惯……"
                : loadError
                  ? "暂时无法读取习惯数据，请稍后重试。"
                  : totalCount === 0
                    ? "添加第一个习惯，从今天开始。"
                    : completedCount === totalCount
                      ? "今天的习惯全部完成，给自己一个赞。"
                      : `还有 ${totalCount - completedCount} 项，慢慢来就好。`}
            </p>
          </div>

          <div className="score-panel">
            <p>今天完成</p>
            <div className="score-value">
              <strong>{isLoading ? "–" : completedCount}</strong>
              <span>/ {totalCount} 项</span>
            </div>
            <div
              className="progress-track"
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={totalCount}
              aria-valuenow={completedCount}
              aria-label="今日习惯完成进度"
            >
              <span style={{ width: `${progress}%` }} />
            </div>
          </div>
        </section>

        <section className="habits-section">
          <div className="section-heading">
            <div>
              <p className="section-kicker">TODAY</p>
              <h2>我的习惯</h2>
            </div>
            <span className="habit-total">{totalCount} 项</span>
          </div>

          {dataSource === "cache" && (
            <div className="cache-banner" role="status">
              服务器暂时不可用，当前显示上次缓存的数据；修改操作需要服务器恢复后可用。
            </div>
          )}

          {actionError && (
            <div className="data-error-banner" role="alert">
              <span>{actionError}</span>
              <button
                type="button"
                onClick={() => setActionError("")}
                aria-label="关闭错误提示"
              >
                关闭
              </button>
            </div>
          )}

          <form
            className="add-form"
            onSubmit={handleAddHabit}
            aria-busy={isAdding}
          >
            <label className="sr-only" htmlFor="habit-name">
              新习惯名称
            </label>
            <div className="add-input-wrap">
              <input
                id="habit-name"
                value={habitName}
                onChange={(event) => {
                  setHabitName(event.target.value);
                  if (inputError) setInputError("");
                }}
                placeholder="想坚持什么？比如早点睡"
                maxLength={MAX_HABIT_NAME_LENGTH}
                autoComplete="off"
                disabled={isLoading || Boolean(loadError) || isAdding}
                aria-describedby={inputError ? "habit-name-error" : undefined}
                aria-invalid={Boolean(inputError)}
              />
            </div>
            <button
              className="add-button"
              type="submit"
              disabled={isLoading || Boolean(loadError) || isAdding}
            >
              <PlusIcon />
              <span>{isAdding ? "添加中..." : "添加习惯"}</span>
            </button>
          </form>

          {inputError && (
            <p className="form-error" id="habit-name-error" role="alert">
              {inputError}
            </p>
          )}

          {loadError ? (
            <div className="empty-state load-error-state" role="alert">
              <span className="empty-icon" aria-hidden="true">
                <SparkleIcon />
              </span>
              <h3>暂时没有读取到习惯</h3>
              <p>{loadError}</p>
              <button
                type="button"
                className="retry-button"
                onClick={retryLoading}
              >
                再试一次
              </button>
            </div>
          ) : isLoading ? (
            <div className="empty-state loading-state" role="status">
              <span className="loading-spinner" aria-hidden="true" />
              <h3>正在整理今天的习惯</h3>
              <p>马上就好。</p>
            </div>
          ) : habits.length === 0 ? (
            <div className="empty-state">
              <span className="empty-icon" aria-hidden="true">
                <SparkleIcon />
              </span>
              <h3>从一个小习惯开始</h3>
              <p>每天完成时轻轻一点，把坚持记录下来。</p>
              <div className="suggestion-list" aria-label="示例习惯">
                {QUICK_SUGGESTIONS.map((suggestion) => (
                  <button
                    key={suggestion}
                    type="button"
                    className="suggestion-chip"
                    onClick={() => handleQuickAdd(suggestion)}
                    disabled={isAdding}
                  >
                    <PlusIcon />
                    {suggestion}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <ul className="habit-grid" aria-busy={pendingHabitIds.size > 0}>
              {habits.map((habit) => {
                const isCompleted = completedIdSet.has(habit.id);
                const isEditing = editingId === habit.id;
                const isPending = pendingHabitIds.has(habit.id);

                return (
                  <li
                    className={`habit-card${isCompleted ? " is-completed" : ""}${
                      isEditing ? " is-editing" : ""
                    }${isPending ? " is-pending" : ""}`}
                    key={habit.id}
                  >
                    {isEditing ? (
                      <form
                        className="edit-form"
                        onSubmit={(event) =>
                          void handleEditHabit(event, habit.id)
                        }
                      >
                        <label
                          className="sr-only"
                          htmlFor={`edit-${habit.id}`}
                        >
                          修改习惯名称
                        </label>
                        <input
                          id={`edit-${habit.id}`}
                          value={editName}
                          onChange={(event) => {
                            setEditName(event.target.value);
                            if (editError) setEditError("");
                          }}
                          maxLength={MAX_HABIT_NAME_LENGTH}
                          autoFocus
                          disabled={isRenaming}
                          onKeyDown={(event) => {
                            if (event.key === "Escape" && !isRenaming) {
                              cancelEditing();
                            }
                          }}
                        />
                        <div className="edit-actions">
                          <button
                            className="small-primary-button"
                            type="submit"
                            disabled={isRenaming}
                          >
                            {isRenaming ? "保存中..." : "保存"}
                          </button>
                          <button
                            className="small-text-button"
                            type="button"
                            onClick={cancelEditing}
                            disabled={isRenaming}
                          >
                            取消
                          </button>
                        </div>
                        {editError && (
                          <p className="edit-error" role="alert">
                            {editError}
                          </p>
                        )}
                      </form>
                    ) : (
                      <>
                        <button
                          className="habit-toggle"
                          type="button"
                          onClick={() => void toggleHabit(habit.id)}
                          aria-pressed={isCompleted}
                          aria-label={`${isCompleted ? "取消完成" : "标记完成"}：${habit.name}`}
                          disabled={isPending}
                        >
                          <span className="habit-check" aria-hidden="true">
                            <CheckIcon />
                          </span>
                          <span className="habit-content">
                            <span className="habit-name">{habit.name}</span>
                            <span className="habit-status">
                              {isPending
                                ? "正在保存..."
                                : isCompleted
                                  ? "今天已完成"
                                  : "等待今天的一小步"}
                            </span>
                          </span>
                        </button>
                        <div className="habit-actions">
                          <button
                            type="button"
                            className="icon-button"
                            onClick={() => startEditing(habit)}
                            aria-label={`编辑习惯：${habit.name}`}
                            title="编辑"
                            disabled={isPending}
                          >
                            <EditIcon />
                          </button>
                          <button
                            type="button"
                            className="icon-button danger-button"
                            onClick={() => void deleteHabit(habit)}
                            aria-label={`删除习惯：${habit.name}`}
                            title="删除"
                            disabled={isPending}
                          >
                            <TrashIcon />
                          </button>
                        </div>
                      </>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </main>

      <footer className="app-footer">
        <span className={`local-dot source-${dataSource ?? "local"}`} aria-hidden="true" />
        {dataSource === "remote"
          ? "已连接服务器，数据会保存到后端"
          : dataSource === "cache"
            ? "当前显示缓存的只读数据"
            : "记录仅保存在当前浏览器"}
      </footer>
    </div>
  );
}

export default App;
