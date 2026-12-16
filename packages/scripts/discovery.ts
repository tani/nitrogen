export const maxScriptLength = 1024 * 1024;

export function scriptLink(link: string) {
  const url = URL.parse(link);
  return (
    !!url &&
    /^https?:$/.test(url.protocol) &&
    !url.username &&
    !url.password &&
    /\.user\.js$/i.test(url.pathname)
  );
}

export function scriptSource(code: unknown): code is string {
  return (
    typeof code === "string" && code.length <= maxScriptLength && code.includes("==UserScript==")
  );
}
