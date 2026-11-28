export interface Habit {
  id: string;
  name: string;
  createdAt: string;
}

export interface TrackerState {
  version: 1;
  habits: Habit[];
  completedByDate: Record<string, string[]>;
}
