// «Твои фото ждут одобрения»: участник видит, что дошло до сервера,
// и может убрать своё фото, пока его ещё никто не увидел.
import { db } from "./firebase.js";
import { loadFull } from "./full.js";
import { deletePhoto } from "./social.js";
import {
  collection,
  getDocs,
  limit,
  query,
  where,
} from "https://www.gstatic.com/firebasejs/13.2.0/firebase-firestore.js";

const PORTION = 6; // столько полных кадров показываем за раз: сорок сразу не выдержит телефон

const section = document.getElementById("mine");
const message = document.getElementById("mine-text");
const showButton = document.getElementById("mine-show");
const list = document.getElementById("mine-list");

let visit = 0; // сменился пользователь — ответы для прошлого уже не нужны
let photos = [];

export async function showMine(user) {
  visit += 1;
  const thisVisit = visit;
  section.hidden = true;
  list.replaceChildren();
  photos = [];

  if (user === null) return;

  try {
    // Карточки без картинок, поэтому запрос почти ничего не весит
    const mine = query(
      collection(db, "photos"),
      where("userId", "==", user.uid),
      where("status", "==", "pending"),
      limit(40)
    );
    const snapshot = await getDocs(mine);
    if (visit !== thisVisit) return;

    photos = snapshot.docs;
    refresh();
  } catch (error) {
    console.log(error.code, error.message);
  }
}

function refresh() {
  section.hidden = photos.length === 0;
  showButton.hidden = list.children.length >= photos.length;
  showButton.textContent = list.children.length === 0 ? "Show" : "Show more";
  message.textContent =
    photos.length === 1
      ? "1 photo of yours is waiting for approval."
      : photos.length + " photos of yours are waiting for approval.";
}

// Сами кадры качаем только по нажатию: они большие, а трафик ограничен
showButton.addEventListener("click", function () {
  const next = photos.slice(list.children.length, list.children.length + PORTION);
  list.append(...next.map(createCard));
  refresh();
});

function createCard(photoDoc) {
  const image = document.createElement("img");
  image.alt = "Your photo waiting for approval";

  const frame = document.createElement("div");
  frame.className = "photo photo-whole";
  frame.append(image);

  const error = document.createElement("p");
  error.className = "form-error";
  error.setAttribute("role", "alert");

  const button = document.createElement("button");
  button.type = "button";
  button.className = "btn btn-quiet";
  button.textContent = "Delete";

  const actions = document.createElement("div");
  actions.className = "pending-actions";
  actions.append(button);

  const card = document.createElement("div");
  card.append(frame, actions, error);

  loadFull(photoDoc)
    .then(function (full) {
      image.src = full;
    })
    .catch(function (problem) {
      console.log(problem.code, problem.message);
      error.textContent = "Could not load this photo";
    });

  button.addEventListener("click", async function () {
    if (!confirm("Delete this photo for good?")) return;
    button.disabled = true;
    error.textContent = "";

    try {
      await deletePhoto(photoDoc.ref);
      card.remove();
      photos = photos.filter((other) => other.id !== photoDoc.id);
      refresh();
    } catch (problem) {
      button.disabled = false;
      error.textContent = "Could not delete the photo, please try again";
      console.log(problem.code, problem.message);
    }
  });

  return card;
}
