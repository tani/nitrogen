import type { Bindings } from "@sumi/shared/commands";
import type { Visit } from "@sumi/shared/history";
import type { PrivacyData } from "@sumi/shared/privacy";
import type { Script } from "@sumi/shared/model";
import type { SavedTab } from "@sumi/tabs/policy.ts";

export interface Library {
  bindings?: Bindings;
  history?: Visit[];
  privacy?: PrivacyData;
  books: string[];
  feeds: string[];
  scripts: (Script & { native?: boolean; localId?: string })[];
  savedTabs?: SavedTab[];
}
