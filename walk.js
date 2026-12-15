// Пять мест. Названия — это кнопки: нажал — открылось описание и пошло видео
// этого места, нажал ещё раз — всё закрылось. Открыто может быть только одно.
// Без JavaScript на странице остаётся список мест с фотографиями.
(function () {
  const MELT = 900; // за столько мс один кадр переходит в другой, см. --melt-time в style.css
  const stage = document.querySelector(".stage");
  const scenes = [...stage.querySelectorAll(".scene")];
  const names = [...stage.querySelectorAll(".place-name")];
  const films = [...stage.querySelectorAll(".scene-film")];
  const portrait = matchMedia("(orientation: portrait)");
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  const thrifty = Boolean(navigator.connection?.saveData);

  const resting = []; // таймеры: видео закрытого места останавливается, когда растворится
  let current = -1; // открытое место, -1 — ни одного
  let inView = false;
  let stallTimer;

  stage.classList.add("live");
  names.forEach((name) => name.setAttribute("aria-expanded", "false"));
  show(0); // приглушённый фон, пока ничего не открыто

  // Какое место видно на фоне. Прежнее растворяется, новое проступает
  function show(index) {
    scenes.forEach(function (scene, i) {
      if (i !== index && scene.classList.contains("on")) rest(i);
      scene.classList.toggle("on", i === index);
    });
  }

  function open(index) {
    current = index;
    clearTimeout(resting[index]);
    stage.classList.add("open");
    show(index);
    changed();
    load(index);
    update();
  }

  function close() {
    rest(current);
    current = -1;
    stage.classList.remove("open");
    changed();
  }

  function changed() {
    clearTimeout(stallTimer);
    names.forEach((name, i) => name.setAttribute("aria-expanded", String(i === current)));
    // Карта ниже подсвечивает то же место, см. script.js
    stage.dispatchEvent(new CustomEvent("scene", { detail: current }));
  }

  // Видео возвращается на первый кадр. Он такой же, как фотография места,
  // поэтому в следующий раз фото незаметно превратится в видео
  function rest(index) {
    clearTimeout(resting[index]);
    resting[index] = setTimeout(function () {
      const film = films[index];
      scenes[index].classList.remove("playing");
      film.pause();
      if (film.readyState > 0) film.currentTime = 0;
    }, MELT);
  }

  // Видео для вертикального и горизонтального экрана снято с разной рамкой
  function load(index) {
    const film = films[index];
    if (motion.matches || film.src) return;
    film.preload = "auto";
    film.src = "video/place-" + (index + 1) + (portrait.matches ? "-mobile" : "") + ".mp4";
    film.muted = true;
  }

  function update() {
    if (current < 0) return;
    const film = films[current];
    if (!film.src) return;
    if (inView && !document.hidden) {
      film.play().catch(function () {}); // не запустилось — остаётся фотография
    } else {
      clearTimeout(stallTimer);
      film.pause();
    }
  }

  names.forEach(function (name, i) {
    name.addEventListener("click", () => (i === current ? close() : open(i)));

    // Навёл мышь или дошёл клавишей Tab: фон показывает это место,
    // а видео начинает скачиваться, чтобы по нажатию пойти сразу
    function prepare(event) {
      if (event.pointerType === "touch") return;
      if (current < 0) show(i);
      if (!thrifty) load(i);
    }
    name.addEventListener("pointerenter", prepare);
    name.addEventListener("focus", prepare);
  });
  // Нажали на метку карты
  stage.addEventListener("show", (event) => open(event.detail));

  films.forEach(function (film, i) {
    film.addEventListener("playing", function () {
      if (i !== current) return;
      clearTimeout(stallTimer);
      scenes[i].classList.add("playing");
    });
    // Сеть пропала: вместо застывшего кадра возвращаем фотографию.
    // Когда видео пойдёт снова, событие playing опять его покажет
    film.addEventListener("waiting", function () {
      if (i !== current) return;
      clearTimeout(stallTimer);
      stallTimer = setTimeout(() => scenes[i].classList.remove("playing"), 1500);
    });
    film.addEventListener("error", () => scenes[i].classList.remove("playing"));
  });

  // Забыть все видео: повернули телефон или попросили меньше движения
  function unload() {
    clearTimeout(stallTimer);
    films.forEach(function (film, i) {
      if (!film.src) return;
      scenes[i].classList.remove("playing");
      film.pause();
      film.removeAttribute("src");
      film.load();
    });
  }

  portrait.addEventListener("change", function () {
    unload();
    if (current >= 0) load(current);
    update();
  });
  motion.addEventListener("change", function () {
    if (motion.matches) unload();
  });
  document.addEventListener("visibilitychange", update);

  new IntersectionObserver(function ([entry]) {
    inView = entry.intersectionRatio >= 0.35;
    update();
  }, { threshold: [0, 0.35] }).observe(stage);

  // Фотографии всех мест нужны заранее: через них фон меняется без пустых кадров
  const loader = new IntersectionObserver(function ([entry]) {
    if (!entry.isIntersecting) return;
    loader.disconnect();
    scenes.forEach((scene) => { scene.querySelector("img").loading = "eager"; });
  }, { rootMargin: "500px" });
  loader.observe(stage);
})();
