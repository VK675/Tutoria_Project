// Проверка пяти мест без браузера и сети: подставляем видео и их события.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { runInNewContext } from "node:vm";

const read = file => readFileSync(new URL("../" + file, import.meta.url), "utf8");
const code = read("walk.js");
const html = read("index.html");

function element(extra = {}) {
  const tokens = new Set();
  return Object.assign(new EventTarget(), {
    classList: {
      add: name => tokens.add(name),
      remove: (...names) => names.forEach(name => tokens.delete(name)),
      contains: name => tokens.has(name),
      toggle: (name, on) => (on ? tokens.add(name) : tokens.delete(name)),
    },
    setAttribute(name, value) { this[name] = value; },
    getAttribute(name) { return this[name] ?? null; },
    removeAttribute(name) { delete this[name]; },
    fire(name) { this.dispatchEvent(new Event(name)); },
  }, extra);
}

function open(options = {}) {
  const timers = new Map();
  const observers = [];
  let id = 0;
  const films = Array.from({ length: 5 }, () => element({
    currentTime: 0, paused: true, readyState: 0,
    play() {
      if (options.block) return Promise.reject(new Error("Blocked"));
      this.paused = false;
      return Promise.resolve();
    },
    pause() { this.paused = true; },
    load() {},
  }));
  const scenes = films.map(() => {
    const image = { loading: "lazy" };
    return element({ image, querySelector: () => image });
  });
  const names = films.map(() => element());
  const heard = [];
  const stage = element({
    querySelectorAll: name => ({ ".scene": scenes, ".place-name": names, ".scene-film": films })[name],
  });
  stage.addEventListener("scene", event => heard.push(event.detail));
  const motion = element({ matches: !!options.reduce });
  const portrait = element({ matches: !!options.portrait });
  const document = element({ hidden: false, querySelector: () => stage });
  runInNewContext(code, {
    document, CustomEvent,
    navigator: { connection: { saveData: !!options.saveData } },
    matchMedia: query => (query.includes("reduced") ? motion : portrait),
    setTimeout: (callback, ms) => (timers.set(++id, { callback, ms }), id),
    clearTimeout: key => timers.delete(key),
    IntersectionObserver: class {
      constructor(callback) { this.callback = callback; observers.push(this); }
      observe() {}
      disconnect() {}
    },
  });
  const page = {
    films, scenes, names, stage, heard, motion, portrait, document,
    backdrop: () => scenes.findIndex(scene => scene.classList.contains("on")),
    opened: () => names.findIndex(name => name["aria-expanded"] === "true"),
    playing: i => scenes[i].classList.contains("playing"),
    loaded: () => films.map(film => film.src).filter(Boolean),
    wait(ms) {
      for (const [key, timer] of [...timers]) {
        if (timer.ms !== ms) continue;
        timers.delete(key);
        timer.callback();
      }
    },
    view(ratio) { observers[0].callback([{ intersectionRatio: ratio }]); },
    near() { observers[1].callback([{ isIntersecting: true }]); },
    over(i, pointerType = "mouse") { names[i].dispatchEvent(Object.assign(new Event("pointerenter"), { pointerType })); },
    press(i) {
      names[i].fire("click");
      films[i].readyState = 4;
      if (films[i].src && !films[i].paused) films[i].fire("playing");
    },
  };
  if (!options.away) { page.near(); page.view(1); }
  return page;
}
const MELT = 900;
const settle = () => new Promise(resolve => setImmediate(resolve));

test("Nothing is open, playing or downloading before a name is touched", () => {
  const page = open();
  assert.equal(page.opened(), -1);
  assert.equal(page.backdrop(), 0);
  assert.deepEqual(page.loaded(), []);
  assert.ok(page.scenes.every(scene => scene.image.loading === "eager"));
});

test("A name opens its place and plays only its film", () => {
  const page = open();
  page.press(2);
  assert.equal(page.opened(), 2);
  assert.equal(page.backdrop(), 2);
  assert.deepEqual(page.loaded(), ["video/place-3.mp4"]);
  assert.ok(page.playing(2) && !page.films[2].paused);
});

test("One film melts into the next, then rests on its first frame", () => {
  const page = open();
  page.press(0);
  page.films[0].currentTime = 5;
  page.press(3);
  assert.ok(page.playing(0) && !page.films[0].paused, "Still moving while it fades");
  assert.equal(page.backdrop(), 3);
  page.wait(MELT);
  assert.ok(!page.playing(0) && page.films[0].paused);
  assert.equal(page.films[0].currentTime, 0);
  assert.ok(page.playing(3) && !page.films[3].paused);
});

test("A second press closes the place and stops the film", () => {
  const page = open();
  page.press(4);
  page.names[4].fire("click");
  assert.equal(page.opened(), -1);
  assert.ok(!page.stage.classList.contains("open"));
  page.wait(MELT);
  assert.ok(page.films[4].paused && !page.playing(4));
  assert.deepEqual(page.heard, [4, -1]);
});

test("Coming back before the fade ends keeps the film running", () => {
  const page = open();
  page.press(1);
  page.press(2);
  page.press(1);
  page.wait(MELT);
  assert.ok(page.playing(1) && !page.films[1].paused);
  assert.ok(!page.playing(2) && page.films[2].paused);
});

test("The mouse previews a place and prepares its film, touch does not", () => {
  const page = open();
  page.over(3);
  assert.equal(page.backdrop(), 3);
  assert.equal(page.opened(), -1);
  assert.deepEqual(page.loaded(), ["video/place-4.mp4"]);
  assert.ok(page.films[3].paused);
  page.over(1, "touch");
  assert.equal(page.backdrop(), 3);
  page.press(0);
  page.over(4);
  assert.equal(page.backdrop(), 0, "An open place keeps its picture");
});

test("A map pin opens a place and never closes it", () => {
  const page = open();
  for (let i = 0; i < 2; i++) page.stage.dispatchEvent(new CustomEvent("show", { detail: 3 }));
  assert.equal(page.opened(), 3);
});

test("Data saver downloads only after a press", () => {
  const page = open({ saveData: true, portrait: true });
  page.over(0);
  assert.deepEqual(page.loaded(), []);
  page.press(0);
  assert.deepEqual(page.loaded(), ["video/place-1-mobile.mp4"]);
});

test("Reduced motion opens photographs without films", () => {
  const page = open({ reduce: true });
  page.press(3);
  assert.equal(page.opened(), 3);
  assert.equal(page.backdrop(), 3);
  assert.deepEqual(page.loaded(), []);
});

test("Blocked playback leaves the photograph and the text", async () => {
  const page = open({ block: true });
  page.names[1].fire("click");
  await settle();
  assert.equal(page.opened(), 1);
  assert.ok(!page.playing(1));
});

test("The film stops off screen and in a hidden tab", () => {
  const page = open();
  page.press(0);
  page.view(0.1);
  assert.ok(page.films[0].paused);
  page.view(0.6);
  assert.ok(!page.films[0].paused);
  page.document.hidden = true;
  page.document.fire("visibilitychange");
  assert.ok(page.films[0].paused);
});

test("A lost connection shows the photograph until the film recovers", () => {
  const page = open();
  page.press(2);
  page.films[2].fire("waiting");
  page.wait(1500);
  assert.ok(!page.playing(2));
  page.films[2].fire("playing");
  assert.ok(page.playing(2));
  page.films[2].fire("waiting");
  page.films[2].fire("playing");
  page.wait(1500);
  assert.ok(page.playing(2), "Brief buffering is not a loss");
});

test("Turning the phone loads the other framing of the open place", () => {
  const page = open({ portrait: true });
  page.press(1);
  page.press(2);
  page.portrait.matches = false;
  page.portrait.fire("change");
  assert.deepEqual(page.loaded(), ["video/place-3.mp4"]);
  assert.ok(!page.films[2].paused);
});

test("Switching to reduced motion drops every film", () => {
  const page = open();
  page.press(1);
  page.motion.matches = true;
  page.motion.fire("change");
  assert.deepEqual(page.loaded(), []);
  assert.ok(!page.playing(1));
  assert.equal(page.opened(), 1);
});

test("The fade lasts as long in the script as in the styles", () => {
  assert.match(code, /const MELT = 900;/);
  assert.match(read("style.css"), /--melt-time: 0\.9s;/);
});

test("Markup has five places and every file they need", () => {
  const exists = file => assert.ok(existsSync(new URL("../" + file, import.meta.url)), file);
  assert.equal(html.match(/class="scene"/g).length, 5);
  assert.equal(html.match(/class="scene-film" muted loop playsinline preload="none"/g).length, 5);
  assert.equal(html.match(/data-side="(left|right)" data-name="[^"]+"/g).length, 5);
  for (const i of [1, 2, 3, 4, 5]) {
    assert.ok(html.includes(`aria-controls="place-${i}"`) && html.includes(`id="place-${i}"`));
    for (const end of ["", "-mobile"]) { exists(`img/scene-${i}${end}.webp`); exists(`video/place-${i}${end}.mp4`); }
  }
  exists("img/boat.webp");
  exists("video/boat.mp4");
});
