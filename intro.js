// Вступление проигрывается только при входе на главную.
// Без JavaScript, в режиме экономии трафика и при отключённых анимациях остаётся фото.
(function () {
  const page = document.documentElement;
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  const internal = document.referrer.startsWith(location.origin + "/");
  if (motion.matches || navigator.connection?.saveData || internal || location.hash) return;
  if (!window.IntersectionObserver || !motion.addEventListener) return;

  page.classList.add("intro");
  // Не оставляем текст скрытым, если разбор страницы остановился.
  const rescue = setTimeout(() => page.classList.remove("intro"), 7000);

  document.addEventListener("DOMContentLoaded", function () {
    clearTimeout(rescue);
    if (!page.classList.contains("intro")) return;

    const hero = document.querySelector(".hero");
    const film = hero.querySelector("video");
    const lamps = hero.querySelector(".hero-lamps");
    const skip = hero.querySelector(".skip");
    const inputs = ["wheel", "touchmove", "keydown"];
    let loading = true;
    let active = false;
    let inView = true;
    let timer;
    let stallTimer;

    function finish() {
      clearTimeout(timer);
      page.classList.remove("intro", "intro-run");
      inputs.forEach(name => window.removeEventListener(name, skipIntro));
    }

    // При медленной сети или запрете автовоспроизведения тот же свет
    // загорается поверх снимка с помощью CSS. Видео догружать не нужно.
    function stopFilm() {
      clearTimeout(stallTimer);
      loading = false;
      active = false;
      film.classList.remove("playing");
      film.removeAttribute("src");
      film.load();
    }

    function start(useVideo) {
      if (!loading) return;
      clearTimeout(timer);
      loading = false;
      if (useVideo) {
        active = true;
        film.classList.add("playing");
      } else {
        stopFilm();
        lamps.src = lamps.dataset.src;
      }
      // Отсчёт начинается с первого кадра. Тайминги титров заданы в style.css.
      page.classList.add("intro-run");
      timer = setTimeout(finish, 5200);
    }

    function skipIntro() {
      if (loading) stopFilm();
      if (active && film.currentTime < 4.5) film.currentTime = 4.5;
      finish();
    }

    function fallback() {
      if (loading) start(false);
      else if (active) {
        stopFilm();
        finish();
      }
    }

    function updatePlayback() {
      if (!active) return;
      if (!inView || document.hidden) {
        clearTimeout(stallTimer);
        film.pause();
      } else {
        film.play().catch(function (error) {
          // Быстрая смена вкладки может прервать ещё не завершившийся play().
          if (error.name !== "AbortError") fallback();
        });
      }
    }

    skip.addEventListener("click", skipIntro);
    inputs.forEach(name => window.addEventListener(name, skipIntro, { passive: true }));
    motion.addEventListener("change", function () {
      if (motion.matches) {
        stopFilm();
        finish();
      }
    });
    document.addEventListener("visibilitychange", updatePlayback);
    const observer = new IntersectionObserver(function ([entry]) {
      inView = entry.isIntersecting;
      updatePlayback();
    });
    observer.observe(hero);

    if (motion.matches || location.hash || window.scrollY > 0) return skipIntro();
    if (!film.canPlayType("video/mp4")) return start(false);

    film.addEventListener("playing", function () {
      clearTimeout(stallTimer);
      start(true);
    });
    // Если сеть пропала после первого кадра, не оставляем тёмный стоп-кадр.
    film.addEventListener("waiting", function () {
      if (!active || !inView || document.hidden) return;
      clearTimeout(stallTimer);
      stallTimer = setTimeout(fallback, 2500);
    });
    film.addEventListener("error", fallback);
    film.src = matchMedia("(orientation: portrait)").matches ? "video/hero-mobile.mp4" : "video/hero.mp4";
    film.muted = true;
    timer = setTimeout(() => start(false), 1600);
    film.play().catch(fallback);
  });
})();
