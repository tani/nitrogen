import { contextBridge, ipcRenderer } from "electron";
import { pipWorld } from "./pip.ts";

function eligible(video: HTMLVideoElement) {
  return (
    video.isConnected &&
    !video.disablePictureInPicture &&
    video.readyState > 0 &&
    video.videoWidth > 0
  );
}

export function watchVideos() {
  if (!document.pictureInPictureEnabled) return;
  const videos = document.getElementsByTagName("video");
  let target: WeakRef<HTMLVideoElement> | undefined;
  let state: "ready" | "pip" | undefined;

  function available() {
    for (const v of videos) if (eligible(v)) return true;
    return false;
  }
  function update() {
    const next = document.pictureInPictureElement ? "pip" : available() ? "ready" : undefined;
    if (state === next) return;
    state = next;
    ipcRenderer.send("video-state", next);
  }
  // Start watching DOM changes only on pages that have loaded video metadata.
  const observer = new MutationObserver((changes) => {
    if (
      changes.some(
        (c) => c.type === "attributes" || c.removedNodes.length || (c.addedNodes.length && !state),
      )
    )
      update();
  });
  for (const event of [
    "loadedmetadata",
    "resize",
    "playing",
    "emptied",
    "enterpictureinpicture",
    "leavepictureinpicture",
  ]) {
    document.addEventListener(
      event,
      (e) => {
        if (!e.isTrusted || !(e.target instanceof HTMLVideoElement)) return;
        if (event === "loadedmetadata")
          observer.observe(document, {
            childList: true,
            subtree: true,
            attributeFilter: ["disablepictureinpicture"],
          });
        update();
      },
      true,
    );
  }
  window.addEventListener(
    "contextmenu",
    (e) => {
      if (e.isTrusted)
        target = e.target instanceof HTMLVideoElement ? new WeakRef(e.target) : undefined;
    },
    true,
  );

  function preferred() {
    let best: HTMLVideoElement | undefined;
    let area = 0;
    for (const v of videos) {
      if (!eligible(v)) continue;
      const rect = v.getBoundingClientRect();
      const size = rect.width * rect.height;
      if (!best || (best.paused && !v.paused) || (v.paused === best.paused && size > area)) {
        best = v;
        area = size;
      }
    }
    return best;
  }
  contextBridge.exposeInIsolatedWorld(pipWorld, "nitrogenBrowserVideo", {
    async toggle(context: boolean) {
      const current = document.pictureInPictureElement;
      const video = context ? target?.deref() : current || preferred();
      if (current && current === video) await document.exitPictureInPicture();
      else if (video instanceof HTMLVideoElement && eligible(video))
        await video.requestPictureInPicture();
      else return false;
      return true;
    },
  });
}
