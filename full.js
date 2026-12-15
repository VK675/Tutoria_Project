// Полный кадр. Он лежит отдельно от карточки, в photoFull/<номер фото>: лента качает
// маленькие превью, а большой кадр — только когда на фото нажали.
import { db } from "./firebase.js";
import { doc, getDoc } from "https://www.gstatic.com/firebasejs/13.2.0/firebase-firestore.js";

// Уже скачанные кадры. Открыл фото второй раз — трафик не тратим.
// Только опубликованные: неодобренный кадр не должен остаться в памяти, когда
// админ или автор выйдет, а за тот же компьютер сядет другой человек.
const published = new Map();

export async function loadFull(photoDoc) {
  // У старых фото картинка лежит прямо в карточке, отдельного кадра нет
  const { image, status } = photoDoc.data();
  if (image) return image;
  if (published.has(photoDoc.id)) return published.get(photoDoc.id);

  const fullDoc = await getDoc(doc(db, "photoFull", photoDoc.id));
  if (!fullDoc.exists()) throw new Error("No full photo for " + photoDoc.id);

  const full = fullDoc.data().image;
  if (status === "approved") published.set(photoDoc.id, full);
  return full;
}

// ================= Просмотр на весь экран =================

const picture = document.createElement("img");
picture.alt = "Trip photo, full size";

const closeButton = document.createElement("button");
closeButton.type = "button";
closeButton.className = "btn btn-quiet lightbox-close";
closeButton.textContent = "Close";

// <dialog> сам закрывается по Esc и не выпускает фокус на страницу под ним
const dialog = document.createElement("dialog");
dialog.className = "lightbox";
dialog.setAttribute("aria-label", "Photo");
dialog.append(picture, closeButton);
document.body.append(dialog);

let shown = null; // какое фото из ленты открыто сейчас

export function showPhoto(src) {
  if (!dialog.showModal) return; // совсем старый браузер, до 2022 года: остаётся лента
  picture.src = src;
  dialog.showModal();
}

// Картинку стираем сразу: в закрытом окне не должно остаться чужое неодобренное фото
export function closePhoto() {
  shown = null;
  picture.removeAttribute("src");
  if (dialog.open) dialog.close();
}

// Закрываем и по нажатию мимо кнопки: на фото или на фон
dialog.addEventListener("click", closePhoto);

// Закрыли клавишей Esc или кнопкой «Назад»
dialog.addEventListener("close", function () {
  if (!dialog.open) closePhoto();
});

// Фото из ленты: сразу показываем превью, а полный кадр подставляем, когда он скачается
export async function openPhoto(photoDoc, preview) {
  showPhoto(preview);
  shown = photoDoc.id;

  try {
    const full = await loadFull(photoDoc);
    if (shown === photoDoc.id) picture.src = full; // вдруг уже закрыли или открыли другое
  } catch (error) {
    console.log(error.code, error.message); // останется превью
  }
}
