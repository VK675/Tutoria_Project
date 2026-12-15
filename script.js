// Дата поездки. Если она прошла или не задана, отсчёт не запускается.
const tripDate = new Date("2026-12-06T08:00:00");
function updateCountdown() {
  const totalSeconds = Math.ceil((tripDate - Date.now()) / 1000);
  const starts = document.getElementById("starts");
  starts.hidden = !(totalSeconds > 0);
  if (starts.hidden) return;

  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  document.getElementById("countdown").textContent = days + "d " + hours + "h " + minutes + "m " + seconds + "s";
  setTimeout(updateCountdown, 1000);
}
updateCountdown();

// ================= Карта и места =================

// Каждое место — сцена фильма в index.html, её координаты лежат в data-lat и data-lng.
// Нажал на метку — место открылось на экране выше (walk.js).
const places = document.querySelectorAll(".scene");
const stage = document.querySelector(".stage");
const mapBox = document.getElementById("map-box");

const motion = matchMedia("(prefers-reduced-motion: reduce)");

// Загружаем Leaflet отдельно от вступления. Недоступная карта не задержит
// первый кадр и не помешает смотреть фильм о местах.
const mapLoader = new IntersectionObserver(function ([entry]) {
  if (!entry.isIntersecting) return;
  mapLoader.disconnect();
  loadMap();
}, { rootMargin: "0px 0px 400px" });
mapLoader.observe(mapBox);

// Место под карту занимаем сразу, иначе страница дёрнется, когда карта загрузится
mapBox.hidden = false;

function loadMap() {
  const css = document.createElement("link");
  css.rel = "stylesheet";
  css.href = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css";
  css.integrity = "sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY=";
  const js = document.createElement("script");
  js.src = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js";
  js.integrity = "sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo=";

  let loaded = 0;
  for (const file of [css, js]) {
    file.crossOrigin = "anonymous";
    file.onload = function () {
      loaded++;
      if (loaded === 2 && window.L) startMap();
    };
    file.onerror = function () {
      // Высоту блока не меняем, иначе страница прыгнет под читателем
      mapBox.querySelector(".map-failed").hidden = false;
    };
    document.head.append(file);
  }
}

function startMap() {
  const map = L.map("leaflet-map", {
    zoomControl: false,
    scrollWheelZoom: false, // колесо мыши должно прокручивать страницу, а не карту
    dragging: !L.Browser.mobile, // на телефоне палец тоже прокручивает страницу
  });

  // Масштаб подбираем так, чтобы все пять меток с названиями поместились на любом экране
  const all = L.latLngBounds([...places].map((place) => [place.dataset.lat, place.dataset.lng].map(Number)));
  // Верх и низ карты растворяются в темноте, метки держим в светлой середине
  function fit() {
    const height = mapBox.clientHeight;
    return { paddingTopLeft: [90, height * 0.27], paddingBottomRight: [90, height * 0.18], maxZoom: 16 };
  }

  // Начинаем высоко над устьем Дору и спускаемся в город. Без анимаций открываем его сразу
  if (motion.matches) map.fitBounds(all, { ...fit(), animate: false });
  else map.setView([41.15, -8.64], 12);

  L.control.zoom({ position: "bottomright" }).addTo(map);

  // Карта состоит из квадратных картинок — «тайлов». Берём спутниковые снимки Esri...
  L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", {
    attribution: "Tiles &copy; Esri, Maxar, Earthstar Geographics",
    maxZoom: 18,
  }).addTo(map);

  // ...и поверх них прозрачный слой с границами стран и названиями
  L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}", {
    maxZoom: 18,
  }).addTo(map);

  // Метка места: маленький фонарь с названием. Горит у того места, которое сейчас открыто
  const pins = [];
  places.forEach(function (place, index) {
    const position = [Number(place.dataset.lat), Number(place.dataset.lng)];
    const name = place.querySelector(".place-name").textContent;
    const icon = L.divIcon({ className: "", html: '<div class="pin"></div>', iconSize: [20, 20] });

    const marker = L.marker(position, { icon: icon })
      .addTo(map)
      .bindTooltip(place.dataset.name, {
        permanent: true,
        direction: place.dataset.side,
        offset: [place.dataset.side === "left" ? -10 : 10, 0],
        className: "pin-name",
      })
      .on("click", openPlace);

    function openPlace() {
      stage.dispatchEvent(new CustomEvent("show", { detail: index }));
      stage.scrollIntoView({ behavior: motion.matches ? "auto" : "smooth" });
    }

    // Leaflet сам не даёт метке имя для диктора и не слушает Enter и пробел
    const button = marker.getElement();
    button.setAttribute("aria-label", name);
    button.addEventListener("keydown", function (event) {
      if (event.key !== "Enter" && event.key !== " ") return;
      event.preventDefault();
      openPlace();
      place.querySelector(".place-name").focus({ preventScroll: true });
    });

    const pin = button.querySelector(".pin");
    pin.classList.toggle("pin-on", place.matches(".open .on"));
    pins.push(pin);
  });

  stage.addEventListener("scene", function (event) {
    pins.forEach((pin, index) => pin.classList.toggle("pin-on", index === event.detail));
  });

  // Один раз, когда карта впервые показалась, спускаемся к пяти местам
  const observer = new IntersectionObserver(
    function (entries) {
      if (entries[0].intersectionRatio < 0.4) return;
      observer.disconnect();
      if (motion.matches) {
        mapBox.classList.add("landed");
      } else {
        map.once("moveend", () => mapBox.classList.add("landed"));
        map.flyToBounds(all, { ...fit(), duration: 2.8, easeLinearity: 0.15 });
      }
      map.on("resize", () => map.fitBounds(all, { ...fit(), animate: false }));
    },
    { threshold: 0.4 }
  );
  observer.observe(mapBox);
}

// ================= Проявление и живые кадры =================

// Заголовки и подписи один раз мягко проступают, когда до них дошли.
// Прокрутка при этом обычная, и ничего не прячется повторно
if (!motion.matches) {
  const rising = new IntersectionObserver(function (entries) {
    for (const { isIntersecting, target } of entries) {
      if (!isIntersecting) continue;
      rising.unobserve(target);
      target.classList.remove("wait");
      setTimeout(() => target.classList.remove("rise"), 2000);
    }
  }, { threshold: 0.2 });

  // Соседи проступают по очереди: номер --i задаёт задержку в style.css
  document.querySelectorAll(".section-head, .facts, .stage").forEach(function (group) {
    [...group.children].forEach((child, i) => child.style.setProperty("--i", i));
  });
  document.querySelectorAll(".section-head > *, .stage, .map-note, .history-shot h2, .facts > div, .final h2")
    .forEach(function (element) {
      element.classList.add("wait", "rise");
      rising.observe(element);
    });
}

// Видео поверх такой же фотографии: скачивается рядом с экраном, идёт только на экране
document.querySelectorAll(".living").forEach(function (film) {
  if (motion.matches || navigator.connection?.saveData) return;
  film.addEventListener("playing", () => film.classList.add("playing"));
  film.addEventListener("error", () => film.classList.remove("playing"));

  let inView = false;
  function update() {
    if (inView && !document.hidden && !motion.matches) {
      if (!film.src) film.src = film.dataset.src;
      film.play().catch(function () {}); // не запустилось — остаётся фотография
    } else {
      film.pause();
      if (motion.matches) film.classList.remove("playing");
    }
  }
  new IntersectionObserver(function ([entry]) {
    inView = entry.isIntersecting;
    update();
  }, { rootMargin: "200px" }).observe(film);
  document.addEventListener("visibilitychange", update);
  motion.addEventListener("change", update);
});
