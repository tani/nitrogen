import type { Tab } from "./model.ts";

export interface Visit {
  id: string;
  c: Exclude<Tab["c"], "private">;
  u: string;
  title: string;
  at: number;
}

export interface HistoryState {
  historyVersion?: number;
}

export type HistoryCommand =
  | ["history", Visit["c"], { query: string; page: number | "suggest" }]
  | ["forget", Visit["c"], string]
  | ["suggestions", number];

export const historyPageSize = 50;
export const suggestionLimit = 8;
