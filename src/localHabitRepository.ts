import type { Habit, TrackerState } from "./types";
import {
  getBrowserStorage,
  loadTrackerState,
  saveTrackerState,
} from "./storage";
import {
  getHabitNameFormatError,
  normalizeHabitName,
} from "./habitRules";
import {
  HabitRepositoryError,
  type HabitRepository,
} from "./habitRepository";

function createHabitId(): string {
  if (typeof globalThis.crypto?.randomUUID === "function") {
    return globalThis.crypto.randomUUID();
  }

  return `habit-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function hasDuplicateName(
  habits: Habit[],
  name: string,
  ignoredHabitId?: string,
): boolean {
  return habits.some(
    (habit) =>
      habit.id !== ignoredHabitId &&
      habit.name.toLocaleLowerCase() === name.toLocaleLowerCase(),
  );
}

function assertValidHabitName(
  rawName: string,
  habits: Habit[],
  ignoredHabitId?: string,
): string {
  const name = normalizeHabitName(rawName);
  const formatError = getHabitNameFormatError(name);

  if (formatError) {
    throw new HabitRepositoryError("INVALID_NAME");
  }

  if (hasDuplicateName(habits, name, ignoredHabitId)) {
    throw new HabitRepositoryError("DUPLICATE_NAME");
  }

  return name;
}

function assertValidDate(date: string): void {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw new HabitRepositoryError("INVALID_DATE");
  }
}

export function createLocalHabitRepository(
  storage: Storage | null = getBrowserStorage(),
): HabitRepository {
  let mutationQueue: Promise<void> = Promise.resolve();

  function enqueueMutation<T>(operation: () => T): Promise<T> {
    const result = mutationQueue.then(operation);
    mutationQueue = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  }

  async function readState<T>(reader: (state: TrackerState) => T): Promise<T> {
    await mutationQueue;
    return reader(loadTrackerState(storage));
  }

  function mutateState<T>(
    operation: (state: TrackerState) => { nextState: TrackerState; result: T },
  ): Promise<T> {
    return enqueueMutation(() => {
      const { nextState, result } = operation(loadTrackerState(storage));

      if (!saveTrackerState(nextState, storage)) {
        throw new HabitRepositoryError("STORAGE_UNAVAILABLE");
      }

      return result;
    });
  }

  return {
    getSource() {
      return "local" as const;
    },

    listHabits() {
      return readState((state) => state.habits.map((habit) => ({ ...habit })));
    },

    addHabit(rawName) {
      return mutateState((state) => {
        const name = assertValidHabitName(rawName, state.habits);
        const habit: Habit = {
          id: createHabitId(),
          name,
          createdAt: new Date().toISOString(),
        };

        return {
          nextState: {
            ...state,
            habits: [...state.habits, habit],
          },
          result: { ...habit },
        };
      });
    },

    renameHabit(habitId, rawName) {
      return mutateState((state) => {
        const existingHabit = state.habits.find((habit) => habit.id === habitId);

        if (!existingHabit) {
          throw new HabitRepositoryError("NOT_FOUND");
        }

        const name = assertValidHabitName(rawName, state.habits, habitId);
        const updatedHabit = { ...existingHabit, name };

        return {
          nextState: {
            ...state,
            habits: state.habits.map((habit) =>
              habit.id === habitId ? updatedHabit : habit,
            ),
          },
          result: { ...updatedHabit },
        };
      });
    },

    removeHabit(habitId) {
      return mutateState((state) => {
        if (!state.habits.some((habit) => habit.id === habitId)) {
          throw new HabitRepositoryError("NOT_FOUND");
        }

        const completedByDate = Object.fromEntries(
          Object.entries(state.completedByDate)
            .map(([date, ids]) => [date, ids.filter((id) => id !== habitId)] as const)
            .filter(([, ids]) => ids.length > 0),
        );

        return {
          nextState: {
            ...state,
            habits: state.habits.filter((habit) => habit.id !== habitId),
            completedByDate,
          },
          result: undefined,
        };
      });
    },

    getCompletions(date) {
      return readState((state) => {
        assertValidDate(date);
        return [...(state.completedByDate[date] ?? [])];
      });
    },

    setCompletion(habitId, date, completed) {
      return mutateState((state) => {
        assertValidDate(date);

        if (!state.habits.some((habit) => habit.id === habitId)) {
          throw new HabitRepositoryError("NOT_FOUND");
        }

        const currentIds = new Set(state.completedByDate[date] ?? []);

        if (completed) {
          currentIds.add(habitId);
        } else {
          currentIds.delete(habitId);
        }

        const completedByDate = { ...state.completedByDate };

        if (currentIds.size === 0) {
          delete completedByDate[date];
        } else {
          completedByDate[date] = Array.from(currentIds);
        }

        return {
          nextState: {
            ...state,
            completedByDate,
          },
          result: undefined,
        };
      });
    },
  };
}
