import type { Bindings } from "@nitrogen-browser/shared/commands";
import type { Visit } from "@nitrogen-browser/shared/history";
import type { PrivacyData } from "@nitrogen-browser/shared/privacy";
import type { Script } from "@nitrogen-browser/shared/model";
import type { SavedTab } from "@nitrogen-browser/tabs/policy.ts";

export interface Library {
  bindings?: Bindings;
  history?: Visit[];
  privacy?: PrivacyData;
  books: string[];
  feeds: string[];
  scripts: (Script & { native?: boolean; localId?: string })[];
  savedTabs?: SavedTab[];
}
