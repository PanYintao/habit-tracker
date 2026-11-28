import { describe, expect, it } from "vitest";
import { getLocalDateKey } from "./date";
import { loadTrackerState, saveTrackerState, STORAGE_KEY } from "./storage";
import type { TrackerState } from "./types";

describe("local storage helpers", () => {
  it("writes and reads a valid tracker state", () => {
    const state: TrackerState = {
      version: 1,
      habits: [{ id: "habit-1", name: "喝水", createdAt: "2026-10-09T00:00:00.000Z" }],
      completedByDate: { "2026-10-09": ["habit-1"] },
    };

    saveTrackerState(state, window.localStorage);

    expect(loadTrackerState(window.localStorage)).toEqual(state);
  });

  it("ignores malformed data and removes stale completion ids", () => {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        version: 1,
        habits: [{ id: "habit-1", name: "喝水", createdAt: "2026-10-09T00:00:00.000Z" }],
        completedByDate: {
          "2026-10-09": ["habit-1", "missing-habit"],
          "bad-date": ["habit-1"],
        },
      }),
    );

    expect(loadTrackerState(window.localStorage)).toEqual({
      version: 1,
      habits: [{ id: "habit-1", name: "喝水", createdAt: "2026-10-09T00:00:00.000Z" }],
      completedByDate: { "2026-10-09": ["habit-1"] },
    });
  });

  it("formats a date using the browser's local calendar date", () => {
    expect(getLocalDateKey(new Date(2026, 0, 2, 23, 30))).toBe("2026-01-02");
  });
});

