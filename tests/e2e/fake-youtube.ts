import type { BrowserContext, Page } from "@playwright/test";

/**
 * A stand-in for https://www.youtube.com/iframe_api with the same surface the app uses
 * (YT.Player, PlayerState, onYouTubeIframeAPIReady). It records every seek in
 * window.__seeks and advances time while "playing". `readyDelayMs` delays onReady, to test
 * seeks made before the player is ready.
 */
const script = (readyDelayMs: number) => `
window.__seeks = [];
window.__player = null;
window.YT = {
  PlayerState: { PLAYING: 1, PAUSED: 2, ENDED: 0, BUFFERING: 3 },
  Player: function (el, opts) {
    const box = document.createElement('div');
    box.setAttribute('data-testid', 'fake-player');
    box.style.cssText = 'width:100%;height:100%;background:#1c2b33;color:#fff;display:grid;place-items:center;font:14px sans-serif';
    box.textContent = 'test player ' + opts.videoId;
    el.replaceWith(box);
    let t = 0, playing = false;
    const self = {
      seekTo(s) { t = s; window.__seeks.push(s); },
      playVideo() { playing = true; opts.events.onStateChange({ data: 1, target: self }); },
      pauseVideo() { playing = false; opts.events.onStateChange({ data: 2, target: self }); },
      getCurrentTime() { return t; },
      getPlayerState() { return playing ? 1 : 2; },
      destroy() {},
    };
    window.__player = self;
    setInterval(() => { if (playing) t += 0.25; }, 250);
    setTimeout(() => opts.events.onReady({ target: self }), ${readyDelayMs});
    return self;
  },
};
window.onYouTubeIframeAPIReady && window.onYouTubeIframeAPIReady();
`;

export async function fakeYouTube(target: BrowserContext | Page, { readyDelayMs = 50 } = {}) {
  await target.route("**/iframe_api", (route) => route.fulfill({ contentType: "text/javascript", body: script(readyDelayMs) }));
}

/** Seconds of every seek the page made so far. */
export const seeks = (page: Page) => page.evaluate(() => (window as unknown as { __seeks: number[] }).__seeks);
