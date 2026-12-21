export function url(s: string) {
  s = s.trim();
  if (!s) throw Error("URL を入力してください");
  const u = new URL(/^[\w+.-]+:\/\//.test(s) ? s : "https://" + s);
  if (!["https:", "http:"].includes(u.protocol) || u.username || u.password)
    throw Error("HTTP(S) のみ対応");
  return u.href;
}

export function shareableURL(value: string) {
  const url = URL.parse(value);
  if (!url || url.username || url.password || !["https:", "http:"].includes(url.protocol)) return;
  return url.href;
}
