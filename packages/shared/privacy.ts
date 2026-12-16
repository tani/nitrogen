import type { Tab } from "./model.ts";

export const permissionNames = {
  camera: "カメラ",
  microphone: "マイク",
  geolocation: "位置情報",
  notifications: "通知",
} as const;
export const dataNames = {
  cookies: "Cookie",
  cache: "キャッシュ",
  storage: "サイトのストレージ",
} as const;

type Container = Tab["c"];
export type SitePermission = keyof typeof permissionNames;
export type DataKind = keyof typeof dataNames;
type Site = Pick<Tab, "id" | "c"> & { origin: string };
type Grants = Record<string, SitePermission[]>;
export type PrivacyData = Partial<Record<Exclude<Container, "private">, Grants>>;

export interface CertificateInfo {
  subject: string;
  issuer: string;
  validFrom: number;
  validTo: number;
  fingerprint: string;
  result: string;
  observed: number;
}
export interface PrivacyState {
  site?: Site & { canGrant: boolean; certificate?: CertificateInfo };
  permissions?: Partial<Record<Container, Grants>>;
}
export type PrivacyCommand =
  | ["sitePermission", Site, { permission: SitePermission; allow: boolean }]
  | ["revokeSite", Container, string]
  | ["clearData", Container, DataKind[]];
