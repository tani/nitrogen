import { session, type WebContents } from "electron";
import type { Tab } from "@nitrogen-browser/shared/model";
import {
  dataNames,
  permissionNames,
  type CertificateInfo,
  type PrivacyState,
  type SitePermission,
} from "@nitrogen-browser/shared/privacy.ts";
import type { ShellWindow } from "@nitrogen-browser/tabs";
import type { Context, ExtensionHost } from "./extensions.ts";

type Container = Tab["c"];
type Details = Electron.PermissionCheckHandlerHandlerDetails &
  Pick<Electron.MediaAccessPermissionRequest, "mediaTypes">;

function webURL(value: string) {
  const url = URL.parse(value);
  if (url?.protocol === "https:" || url?.protocol === "http:") return url;
}

function trustworthy(url: URL) {
  return (
    url.protocol === "https:" ||
    url.hostname === "localhost" ||
    url.hostname === "[::1]" ||
    /^127\.\d+\.\d+\.\d+$/.test(url.hostname)
  );
}

function allows(allowed: SitePermission[], permission: string, details: Details) {
  switch (permission) {
    case "media": {
      const media = (type?: string) =>
        (type === "video" && allowed.includes("camera")) ||
        (type === "audio" && allowed.includes("microphone"));
      const types = details.mediaTypes;
      return types ? types.length > 0 && types.every(media) : media(details.mediaType);
    }
    case "geolocation":
    case "geolocation-approximate":
      return allowed.includes("geolocation");
    case "notifications":
      return allowed.includes("notifications");
    default:
      return false;
  }
}

export function privacy(host: ExtensionHost, ctx: Context) {
  const { personal = {}, work = {} } = ctx.db.privacy ?? {};
  const permissions: Record<Container, Record<string, SitePermission[]>> = {
    personal,
    work,
    private: {},
  };
  const certificates = new Map<Container, Map<string, CertificateInfo>>();

  function available(c: Container) {
    return c === "personal" || (ctx.enabled.containers && (c === "private" || c === "work"));
  }

  function changed(c: Container) {
    if (c === "private") return ctx.send();
    ctx.db.privacy = { personal, work };
    ctx.save();
  }

  function currentSite(win: ShellWindow) {
    const tab = ctx.tabs.find((t) => t.id === win.settingsTab && t.owner === win);
    if (!tab) return;
    const { id, c } = tab;
    const wc = tab.v?.webContents;
    const url = webURL(tab.u);
    if (!url) return;
    const canGrant =
      trustworthy(url) && !!wc && !wc.isDestroyed() && wc.mainFrame.origin === url.origin;
    const certificate =
      url.protocol === "https:" ? certificates.get(c)?.get(url.hostname) : undefined;
    return { id, c, origin: url.origin, canGrant, certificate };
  }

  function state(win: ShellWindow): PrivacyState {
    if (win.settingsTab === undefined) return {};
    return {
      site: currentSite(win),
      permissions: ctx.enabled.containers ? permissions : { personal },
    };
  }

  function setup(s: Electron.Session, c: Container) {
    function check(
      wc: WebContents | null,
      permission: string,
      details: Details,
      requestingOrigin?: string,
    ) {
      if (!wc || wc.isDestroyed() || !details.isMainFrame || !details.requestingUrl) return false;
      const origin = wc.mainFrame.origin;
      const allowed = permissions[c][origin];
      if (!allowed || !allows(allowed, permission, details)) return false;
      const url = webURL(details.requestingUrl);
      return (
        !!url &&
        url.origin === origin &&
        trustworthy(url) &&
        ctx.tabs.some((t) => t.c === c && t.v?.webContents === wc) &&
        (requestingOrigin === undefined || webURL(requestingOrigin)?.origin === origin) &&
        (details.securityOrigin === undefined ||
          webURL(details.securityOrigin)?.origin === origin) &&
        (details.embeddingOrigin === undefined ||
          webURL(details.embeddingOrigin)?.origin === origin)
      );
    }
    s.setPermissionCheckHandler((wc, permission, origin, details) =>
      check(wc, permission, details, origin),
    );
    s.setPermissionRequestHandler((wc, permission, reply, details) =>
      reply(check(wc, permission, details)),
    );

    // The verifier identifies a hostname, not a tab or port. Keep only recent observations.
    const recent = new Map<string, CertificateInfo>();
    certificates.set(c, recent);
    s.setCertificateVerifyProc((request, reply) => {
      reply(-3); // Always defer to Chromium, including Certificate Transparency checks.
      const { hostname, certificate, verificationResult } = request;
      recent.delete(hostname);
      if (recent.size >= 256) recent.delete(recent.keys().next().value!);
      recent.set(hostname, {
        subject: certificate.subjectName,
        issuer: certificate.issuerName,
        validFrom: certificate.validStart * 1000,
        validTo: certificate.validExpiry * 1000,
        fingerprint: certificate.fingerprint,
        result: verificationResult,
        observed: Date.now(),
      });
    });
  }

  host.command("sitePermission", (win, target, change) => {
    const site = currentSite(win);
    if (
      !site?.canGrant ||
      site.id !== target?.id ||
      site.origin !== target.origin ||
      site.c !== target.c ||
      !available(site.c) ||
      typeof change?.permission !== "string" ||
      !Object.hasOwn(permissionNames, change.permission) ||
      typeof change.allow !== "boolean"
    )
      throw Error("Invalid site permission");
    const { c, origin } = site;
    const { permission, allow } = change;
    const grants = permissions[c];
    const list = grants[origin] ?? [];
    const index = list.indexOf(permission);
    if (index >= 0 === allow) return;
    if (allow) list.push(permission);
    else list.splice(index, 1);
    if (list.length) grants[origin] = list;
    else delete grants[origin];
    changed(c);
  });

  host.command("revokeSite", (win, c, origin) => {
    if (
      win.settingsTab === undefined ||
      !available(c) ||
      typeof origin !== "string" ||
      !Object.hasOwn(permissions[c], origin)
    )
      throw Error("Invalid site");
    delete permissions[c][origin];
    changed(c);
  });

  host.command("clearData", async (win, c, kinds) => {
    if (
      win.settingsTab === undefined ||
      !available(c) ||
      !Array.isArray(kinds) ||
      !kinds.length ||
      kinds.length > Object.keys(dataNames).length
    )
      throw Error("Invalid data selection");
    const dataTypes: NonNullable<Electron.ClearDataOptions["dataTypes"]> = [];
    for (const kind of kinds) {
      if (kind === "cookies" || kind === "cache") dataTypes.push(kind);
      else if (kind === "storage")
        dataTypes.push(
          "localStorage",
          "indexedDB",
          "fileSystems",
          "serviceWorkers",
          "backgroundFetch",
        );
      else throw Error("Invalid data type");
    }
    // Do not mark an unopened container as initialized: pages still needs to install its hooks.
    const s = session.fromPartition(c === "private" ? "temporary" : `persist:${c}`);
    await s.clearData({ dataTypes });
    // Electron includes Cache Storage under "cache", not under the storage data types.
    if (kinds.includes("cache")) certificates.get(c)?.clear();
    else if (kinds.includes("storage")) await s.clearStorageData({ storages: ["cachestorage"] });
    ctx.send();
  });

  return { setup, state };
}
