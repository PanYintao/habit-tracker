import {
  isHabitRepositoryError,
  type HabitRepository,
  type HabitRepositorySource,
} from "./habitRepository";
import type { Habit } from "./types";

const CACHE_KEY_PREFIX = "habit-tracker:api-cache:v1:";

interface CacheState {
  version: 1;
  habits: Habit[];
  completionsByDate: Record<string, string[]>;
}

function createEmptyCache(): CacheState {
  return {
    version: 1,
    habits: [],
    completionsByDate: {},
  };
}

function readCache(storage: Storage | null, cacheKey: string): CacheState | null {
  if (!storage) return null;

  try {
    const rawValue = storage.getItem(cacheKey);
    if (!rawValue) return null;

    const parsed = JSON.parse(rawValue) as Partial<CacheState>;
    if (
      parsed.version !== 1 ||
      !Array.isArray(parsed.habits) ||
      typeof parsed.completionsByDate !== "object" ||
      parsed.completionsByDate === null ||
      Array.isArray(parsed.completionsByDate)
    ) {
      return null;
    }

    return {
      version: 1,
      habits: parsed.habits,
      completionsByDate: parsed.completionsByDate,
    };
  } catch {
    return null;
  }
}

function writeCache(storage: Storage | null, cacheKey: string, state: CacheState): void {
  if (!storage) return;

  try {
    storage.setItem(cacheKey, JSON.stringify(state));
  } catch {
    // The remote repository remains usable when the optional cache is unavailable.
  }
}

function canUseCache(error: unknown): boolean {
  return (
    isHabitRepositoryError(error) &&
    (error.code === "NETWORK_UNAVAILABLE" || error.code === "SERVER_ERROR")
  );
}

export function createCachedHabitRepository(
  remoteRepository: HabitRepository,
  storage: Storage | null,
  cacheNamespace = "default",
): HabitRepository {
  let source: HabitRepositorySource = "remote";
  // 缓存键包含用户命名空间，避免同一浏览器切换账号时读取上一个用户的数据。
  const cacheKey = `${CACHE_KEY_PREFIX}${encodeURIComponent(cacheNamespace)}`;

  function updateCache(operation: (state: CacheState) => CacheState): void {
    const current = readCache(storage, cacheKey) ?? createEmptyCache();
    writeCache(storage, cacheKey, operation(current));
  }

  return {
    getSource() {
      return source;
    },

    async listHabits() {
      try {
        const habits = await remoteRepository.listHabits();
        source = "remote";
        updateCache((cache) => ({ ...cache, habits }));
        return habits;
      } catch (error: unknown) {
        const cache = readCache(storage, cacheKey);

        if (canUseCache(error) && cache) {
          source = "cache";
          return cache.habits;
        }

        source = "remote";
        throw error;
      }
    },

    async addHabit(name) {
      const habit = await remoteRepository.addHabit(name);
      source = "remote";
      updateCache((cache) => ({
        ...cache,
        habits: [...cache.habits, habit],
      }));
      return habit;
    },

    async renameHabit(habitId, name) {
      const habit = await remoteRepository.renameHabit(habitId, name);
      source = "remote";
      updateCache((cache) => ({
        ...cache,
        habits: cache.habits.map((item) =>
          item.id === habitId ? habit : item,
        ),
      }));
      return habit;
    },

    async removeHabit(habitId) {
      await remoteRepository.removeHabit(habitId);
      source = "remote";
      updateCache((cache) => {
        const completionsByDate = Object.fromEntries(
          Object.entries(cache.completionsByDate)
            .map(
              ([date, ids]) =>
                [date, ids.filter((id) => id !== habitId)] as const,
            )
            .filter(([, ids]) => ids.length > 0),
        );

        return {
          ...cache,
          habits: cache.habits.filter((habit) => habit.id !== habitId),
          completionsByDate,
        };
      });
    },

    async getCompletions(date) {
      try {
        const completedHabitIds = await remoteRepository.getCompletions(date);
        source = "remote";
        updateCache((cache) => ({
          ...cache,
          completionsByDate: {
            ...cache.completionsByDate,
            [date]: completedHabitIds,
          },
        }));
        return completedHabitIds;
      } catch (error: unknown) {
        const cache = readCache(storage, cacheKey);

        if (canUseCache(error) && cache) {
          source = "cache";
          return cache.completionsByDate[date] ?? [];
        }

        source = "remote";
        throw error;
      }
    },

    async setCompletion(habitId, date, completed) {
      await remoteRepository.setCompletion(habitId, date, completed);
      source = "remote";
      updateCache((cache) => {
        const currentIds = new Set(cache.completionsByDate[date] ?? []);

        if (completed) {
          currentIds.add(habitId);
        } else {
          currentIds.delete(habitId);
        }

        const completionsByDate = { ...cache.completionsByDate };

        if (currentIds.size === 0) {
          delete completionsByDate[date];
        } else {
          completionsByDate[date] = Array.from(currentIds);
        }

        return { ...cache, completionsByDate };
      });
    },
  };
}
