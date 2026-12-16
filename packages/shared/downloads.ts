import type { Tab } from "./model.ts";

export interface Download {
  id: number;
  name: string;
  c: Tab["c"];
  status: "progressing" | "stalled" | "saving" | "completed" | "cancelled" | "interrupted";
  received?: number;
  total?: number;
}

export interface DownloadState {
  downloads?: Download[];
}

export type DownloadCommand =
  | ["print" | "pdf" | "savePage"]
  | ["cancelDownload" | "resumeDownload" | "revealDownload", number]
  | ["clearDownloads"];
