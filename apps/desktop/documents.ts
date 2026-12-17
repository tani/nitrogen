import { scriptLink } from "@nitrogen-browser/scripts/discovery.ts";

// Electron keeps just one onHeadersReceived listener per session. Never change
// the MIME type of a subresource (in particular, a site's own <script> tags).
export function setupDocuments(session: Electron.Session, rss: boolean, scripts: boolean) {
  if (!rss && !scripts) return;
  session.webRequest.onHeadersReceived(
    { urls: ["http://*/*", "https://*/*"], types: ["mainFrame"] },
    ({ responseHeaders: headers, statusCode, url }, reply) => {
      if (!headers) return reply({});
      const type = Object.keys(headers).find((key) => key.toLowerCase() === "content-type");
      const value = type && headers[type][0];
      if (!type || !value) return reply({});
      const script =
        scripts &&
        statusCode === 200 &&
        /^(?:text\/plain|application\/octet-stream|(?:application|text)\/(?:x-)?(?:java|ecma)script)\s*(?:;|$)/i.test(
          value,
        ) &&
        scriptLink(url);
      // RSS and Atom without an explicit encoding otherwise get Chromium's plain-text fallback.
      const feed =
        rss &&
        /^application\/(?:rss|atom)\+xml\s*(?:;|$)/i.test(value) &&
        !/;\s*charset\s*=/i.test(value);
      if (!script && !feed) return reply({});
      const disposition = Object.keys(headers).find(
        (key) => key.toLowerCase() === "content-disposition",
      );
      if (script) {
        if (disposition) delete headers[disposition];
        const charset = /;\s*charset\s*=\s*([^;]+)/i.exec(value)?.[1] ?? "utf-8";
        headers[type] = [`text/plain; charset=${charset}`];
      } else {
        if (disposition && /^attachment/i.test(headers[disposition][0])) return reply({});
        headers[type] = [value + "; charset=utf-8"];
      }
      reply({ responseHeaders: headers });
    },
  );
}
