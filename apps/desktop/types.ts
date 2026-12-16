import type { Script } from "@sumi/shared/model";
import type { SavedTab } from "@sumi/tabs/policy.ts";

export interface Library {
  books: string[];
  feeds: string[];
  scripts: (Script & { native?: boolean; localId?: string })[];
  savedTabs?: SavedTab[];
}
