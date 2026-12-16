export type TabDrop = { target: number; after: boolean };
type TargetAction = "duplicate" | "mute" | "closeOthers" | "closeRight";

export type TabCommand =
  | ["reopen" | "nextTab" | "previousTab" | TargetAction]
  | ["tabNumber", number]
  | ["close" | TargetAction, number]
  | ["moveTab", number, TabDrop];
