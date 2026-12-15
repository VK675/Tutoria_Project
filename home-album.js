// Блок альбома на главной: те же карточки, что и на album.html, но только первые
const FIRESTORE = "https://www.gstatic.com/firebasejs/13.2.0/firebase-firestore.js";

const PREVIEW_SIZE = 6;

const section = document.getElementById("album");
const gallery = document.getElementById("home-gallery");
const empty = document.getElementById("home-empty");

async function loadPreview() {
  try {
    // Firebase большой, поэтому скачиваем его только сейчас, а не при открытии страницы
    const [{ auth, db }, { createPost }, { collection, getDocs, limit, query, where }] = await Promise.all([
      import("./firebase.js"),
      import("./post.js"),
      import(FIRESTORE),
    ]);

    // Ждём, пока Firebase вспомнит вошедшего: от этого зависят лайк и форма комментария.
    // Модерация только в альбоме, поэтому здесь админ — обычный участник.
    await auth.authStateReady();
    const user = auth.currentUser;
    const viewer = { uid: user?.uid ?? null, role: user === null ? "guest" : "member" };

    const approved = query(
      collection(db, "photos"),
      where("status", "==", "approved"),
      limit(PREVIEW_SIZE)
    );
    const snapshot = await getDocs(approved);

    snapshot.forEach(function (photoDoc) {
      gallery.append(createPost(photoDoc, viewer));
    });

    empty.hidden = !snapshot.empty;
  } catch (error) {
    empty.textContent = "Could not load photos, please refresh the page";
    empty.hidden = false;
    console.log(error.code, error.message);
  }
}

// Грузим превью один раз после прокрутки к альбому. Это экономит трафик.
// Одобренные фото публичны, отложенная загрузка не ограничивает доступ.
const observer = new IntersectionObserver(function ([entry]) {
  if (!entry.isIntersecting) return;
  observer.disconnect();
  loadPreview();
}, { rootMargin: "600px" });

// Если страница открыта на закладке или браузер восстановил прокрутку,
// нужная позиция уже может быть видна.
function watchAlbum() {
  if (window.scrollY <= 0) return;
  window.removeEventListener("scroll", watchAlbum);
  observer.observe(section);
}

window.addEventListener("scroll", watchAlbum, { passive: true });
watchAlbum();
