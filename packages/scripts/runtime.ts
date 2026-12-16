interface RequestMessage {
  id: string;
  url: string;
  method: string;
  headers: Record<string, string>;
  data?: string;
  timeout?: number;
}

interface ResponseMessage {
  status: number;
  statusText: string;
  finalUrl: string;
  type: string | null;
  responseHeaders: string;
  body: string;
}

type Reply = ResponseMessage | { error: string; name: string };
type Sender = { url: string };
type FailureHandler = (failure: { status: 0; error: string; readyState: 4 }) => void;

interface RequestOptions {
  url: string;
  method?: string;
  headers?: Record<string, string>;
  data?: string;
  timeout?: number;
  responseType?: "text" | "json" | "arraybuffer" | "blob";
  onload?: (
    result: Omit<ResponseMessage, "body"> & {
      responseText: string;
      response: unknown;
      readyState: number;
    },
  ) => void;
  onerror?: FailureHandler;
  ontimeout?: FailureHandler;
  onabort?: FailureHandler;
}

declare const chrome: {
  storage: {
    local: {
      get(keys: null): Promise<Record<string, unknown>>;
      set(items: Record<string, unknown>): Promise<void>;
      remove(key: string): Promise<void>;
    };
    onChanged: {
      addListener(
        listener: (changes: Record<string, { newValue?: unknown }>, area: string) => void,
      ): void;
    };
  };
  runtime: {
    sendMessage(message: RequestMessage): Promise<Reply>;
    sendMessage(message: { abort: string }): Promise<true>;
    onMessage: {
      addListener(
        listener: (
          message: RequestMessage | { abort: string },
          sender: Sender,
          send: (response: Reply | true) => void,
        ) => true | void,
      ): void;
    };
  };
};

// Serialized into the isolated content script. Keep this function self-contained.
export function runtime(resources: Record<string, string>, storage: boolean) {
  async function initStorage() {
    const local = chrome.storage.local;
    const values = await local.get(null);
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== "local") return;
      for (const [key, change] of Object.entries(changes)) {
        if ("newValue" in change) values[key] = change.newValue;
        else delete values[key];
      }
    });
    const key = (name: string) => "value:" + name;
    return {
      getResourceURL,
      getResourceUrl: getResourceURL,
      getResourceText,
      xmlHttpRequest,
      getValue(name: string, fallback?: unknown) {
        return Object.hasOwn(values, key(name)) ? values[key(name)] : fallback;
      },
      setValue(name: string, value: unknown) {
        values[key(name)] = value;
        return local.set({ [key(name)]: value });
      },
      deleteValue(name: string) {
        delete values[key(name)];
        return local.remove(key(name));
      },
      listValues() {
        return Object.keys(values)
          .filter((k) => k.startsWith("value:"))
          .map((k) => k.slice(6));
      },
    };
  }
  function getResourceURL(name: string) {
    return Object.hasOwn(resources, name) ? resources[name] : undefined;
  }
  function getResourceText(name: string) {
    const url = getResourceURL(name);
    if (url)
      return new TextDecoder().decode(
        Uint8Array.from(atob(url.split(",")[1]), (c) => c.charCodeAt(0)),
      );
  }
  function xmlHttpRequest(options: RequestOptions) {
    const id = crypto.getRandomValues(new Uint32Array(4)).join("-");
    const { url, method = "GET", headers = {}, data, timeout } = options;
    const message = { id, url: new URL(url, location.href).href, method, headers, data, timeout };
    const result = chrome.runtime.sendMessage(message).then((reply) => {
      if ("error" in reply) throw new DOMException(reply.error, reply.name);
      const { body, ...details } = reply;
      const bytes = Uint8Array.from(atob(body), (c) => c.charCodeAt(0));
      const responseText = new TextDecoder().decode(bytes);
      const response: unknown =
        options.responseType === "json"
          ? JSON.parse(responseText)
          : options.responseType === "arraybuffer"
            ? bytes.buffer
            : options.responseType === "blob"
              ? new Blob([bytes], { type: details.type ?? "" })
              : responseText;
      const loaded = Object.assign(details, { responseText, response, readyState: 4 });
      options.onload?.(loaded);
      return loaded;
    });
    result.catch((error) => {
      const callback =
        error.name === "TimeoutError"
          ? options.ontimeout
          : error.name === "AbortError"
            ? options.onabort
            : options.onerror;
      callback?.({ status: 0, error: String(error), readyState: 4 });
    });
    return Object.assign(result, { abort: () => chrome.runtime.sendMessage({ abort: id }) });
  }
  return storage
    ? initStorage()
    : { getResourceURL, getResourceUrl: getResourceURL, getResourceText, xmlHttpRequest };
}

// Only extension contexts can make privileged requests. Never follow a redirect outside @connect.
export function background(connect: string[]) {
  const requests = new Map<string, AbortController>();
  async function request(msg: RequestMessage, sender: Sender): Promise<ResponseMessage> {
    const url = new URL(msg.url);
    if (
      !["http:", "https:"].includes(url.protocol) ||
      !connect.some(
        (host) =>
          host === "*" ||
          (host === "self"
            ? url.hostname === new URL(sender.url).hostname
            : url.hostname === host || url.hostname.endsWith("." + host)),
      )
    )
      throw Error("Not permitted by @connect");
    const controller = new AbortController();
    requests.set(msg.id, controller);
    const timer = setTimeout(
      () => controller.abort(new DOMException("Timeout", "TimeoutError")),
      Math.min(msg.timeout || 60000, 60000),
    );
    try {
      const response = await fetch(url, {
        method: msg.method,
        headers: msg.headers,
        body: msg.data,
        credentials: "omit",
        redirect: "error",
        signal: controller.signal,
      });
      const bytes = new Uint8Array(await response.arrayBuffer());
      let text = "";
      for (let i = 0; i < bytes.length; i += 8192)
        text += String.fromCharCode(...bytes.subarray(i, i + 8192));
      return {
        status: response.status,
        statusText: response.statusText,
        finalUrl: response.url,
        type: response.headers.get("content-type"),
        responseHeaders: Array.from(response.headers, ([k, v]) => k + ": " + v).join("\r\n"),
        body: btoa(text),
      };
    } finally {
      clearTimeout(timer);
      requests.delete(msg.id);
    }
  }
  chrome.runtime.onMessage.addListener((msg, sender, send) => {
    if ("abort" in msg) {
      requests.get(msg.abort)?.abort();
      send(true);
      return;
    }
    request(msg, sender).then(send, (e) => send({ error: e.message, name: e.name }));
    return true;
  });
}
