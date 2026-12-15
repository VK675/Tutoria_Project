// Проверка вступления без браузера, сети и подключений к Firebase.
// Подставляем события видео и управляем временем вместо ожидания реальных 5 секунд.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const read = file => readFileSync(new URL("../" + file, import.meta.url), "utf8");
const intro = read("intro.js");

function element(properties = {}) {
  const tokens = new Set();
  return Object.assign(new EventTarget(), {
    classList: {
      add: name => tokens.add(name),
      remove: (...names) => names.forEach(name => tokens.delete(name)),
      contains: name => tokens.has(name),
      toggle: (name, state) => state ? tokens.add(name) : tokens.delete(name),
    },
    setAttribute(name, value) { this[name] = value; },
    removeAttribute(name) { delete this[name]; },
    fire(name) { this.dispatchEvent(new Event(name)); },
  }, properties);
}

function open(options = {}) {
  const timers = new Map();
  function advance(ms) {
    const pair = [...timers].find(([, delay]) => delay === ms);
    assert.ok(pair, "Expected timer of " + ms + " ms");
    timers.delete(pair[0]);
    pair[0]();
  }
  const motion = element({ matches: !!options.reduce });
  const window = element({ scrollY: options.scrollY || 0 });
  const page = element();
  const skip = element();
  const lamps = element({ dataset: { src: "img/night-lights.webp" } });
  const video = element({
    currentTime: 0,
    paused: true,
    canPlayType: () => options.unsupported ? "" : "probably",
    play() {
      if (options.block) return Promise.reject(new Error("Blocked"));
      this.paused = false;
      return Promise.resolve();
    },
    pause() { this.paused = true; },
    load() { this.paused = true; },
  });
  const hero = element({
    querySelector: name => ({ video, ".skip": skip, ".hero-lamps": lamps })[name],
  });
  const document = element({
    referrer: options.referrer || "",
    documentElement: page,
    querySelector: name => ({ ".hero": hero })[name],
  });
  let intersect;
  class IntersectionObserver {
    constructor(callback) { intersect = visible => callback([{ isIntersecting: visible }]); }
    observe() {}
    disconnect() {}
  }
  window.IntersectionObserver = IntersectionObserver;
  runInNewContext(intro, {
    document, window, IntersectionObserver,
    location: { origin: "https://example.test", hash: options.hash || "" },
    navigator: { connection: { saveData: !!options.saveData } },
    matchMedia: query => query.includes("portrait") ? { matches: !!options.portrait } : motion,
    setTimeout(fn, delay) { timers.set(fn, delay); return fn; },
    clearTimeout(id) { timers.delete(id); },
  });
  if (!options.hang) document.fire("DOMContentLoaded");
  return { page, window, document, video, lamps, skip, motion, advance, intersect, timers };
}

for (const options of [{ reduce: true }, { saveData: true }, { hash: "#places" },
  { referrer: "https://example.test/album.html" }, { scrollY: 235 }]) {
  test("Static cover " + JSON.stringify(options), () => {
    const { page, video, lamps, timers } = open(options);
    assert.equal(page.classList.contains("intro"), false);
    assert.equal(video.src, undefined);
    assert.equal(lamps.src, undefined);
    assert.equal(timers.size, 0);
  });
}

for (const portrait of [false, true]) {
  test("First frame starts the titles, portrait = " + portrait, () => {
    const { video, page, lamps, advance } = open({ portrait });
    assert.equal(video.src, portrait ? "video/hero-mobile.mp4" : "video/hero.mp4");
    assert.equal(video.muted, true);
    assert.equal(page.classList.contains("intro-run"), false);
    video.fire("playing");
    assert.ok(page.classList.contains("intro-run"));
    assert.ok(video.classList.contains("playing"));
    assert.equal(lamps.src, undefined);
    advance(5200);
    assert.equal(page.classList.contains("intro"), false);
  });
}

test("Skip before first frame cancels the download and ignores late events", () => {
  const { skip, video, page, timers } = open();
  skip.fire("click");
  video.fire("playing");
  video.fire("error");
  assert.equal(page.classList.contains("intro"), false);
  assert.equal(video.src, undefined);
  assert.equal(timers.size, 0);
});

for (const input of ["wheel", "touchmove", "keydown", "click"]) {
  test("Skip during playback with " + input, () => {
    const { window, video, skip, page } = open();
    video.fire("playing");
    (input === "click" ? skip : window).fire(input);
    assert.equal(video.currentTime, 4.5);
    assert.equal(page.classList.contains("intro-run"), false);
    video.currentTime = 0.1;
    window.fire("wheel");
    assert.equal(video.currentTime, 0.1);
  });
}

for (const mode of ["timeout", "unsupported", "block", "error"]) {
  test("Photo animation after " + mode, async () => {
    const { advance, video, page, lamps } = open({ [mode]: true });
    if (mode === "timeout") advance(1600);
    if (mode === "error") video.fire("error");
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(video.src, undefined);
    assert.ok(lamps.src);
    assert.ok(page.classList.contains("intro-run"));
    video.fire("playing");
    advance(5200);
    assert.equal(page.classList.contains("intro"), false);
  });
}

test("The film rests off screen and in a hidden tab", () => {
  const { video, advance, document, intersect } = open();
  video.fire("playing");
  advance(5200);
  intersect(false);
  assert.equal(video.paused, true);
  intersect(true);
  assert.equal(video.paused, false);
  document.hidden = true;
  document.fire("visibilitychange");
  assert.equal(video.paused, true);
  document.hidden = false;
  document.fire("visibilitychange");
  assert.equal(video.paused, false);
});

test("Switching to reduced motion leaves a still cover", () => {
  const { video, page, motion } = open();
  video.fire("playing");
  motion.matches = true;
  motion.fire("change");
  assert.equal(video.src, undefined);
  assert.equal(page.classList.contains("intro"), false);
});

test("A decoding failure restores the still image", () => {
  const { video, page } = open();
  video.fire("playing");
  video.fire("error");
  assert.equal(video.classList.contains("playing"), false);
  assert.equal(page.classList.contains("intro"), false);
});

test("Text becomes visible even when the document stalls", () => {
  const { page, advance, document, video } = open({ hang: true });
  advance(7000);
  document.fire("DOMContentLoaded");
  assert.equal(page.classList.contains("intro"), false);
  assert.equal(video.src, undefined);
});

test("The HTML and hosting policy allow only local background video", () => {
  const html = read("index.html");
  const tag = html.match(/<video[^>]*>/)[0];
  for (const attr of ["muted", "loop", "playsinline", 'preload="none"']) assert.ok(tag.includes(attr));
  assert.doesNotMatch(tag, /\ssrc=/);
  const csp = JSON.parse(read("vercel.json")).headers[0].headers.find(item => item.key === "Content-Security-Policy");
  assert.match(csp.value, /media-src 'self';/);
});

test("A stalled stream falls back to the photo instead of a dark frame", () => {
  const { video, page, advance } = open();
  video.fire("playing");
  video.fire("waiting");
  advance(2500);
  assert.equal(video.src, undefined);
  assert.equal(page.classList.contains("intro"), false);
});

test("Brief buffering does not restart the intro or disable playback", () => {
  const { video, timers, advance } = open();
  video.fire("playing");
  video.fire("waiting");
  video.fire("playing");
  assert.deepEqual([...timers.values()], [5200]);
  advance(5200);
});
