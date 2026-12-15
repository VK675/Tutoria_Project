// Модерация фото. Этот код только показывает кнопки.
// Настоящую защиту дают правила в firestore.rules: их проверяет сервер.
import { auth, db } from "./firebase.js";
import { loadFull, showPhoto } from "./full.js";
import { makeFull, makeThumb } from "./image.js";
import { displayName, getProfile } from "./people.js";
import { deletePhoto } from "./social.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/13.2.0/firebase-auth.js";
import {
  collection,
  deleteField,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  where,
  writeBatch,
} from "https://www.gstatic.com/firebasejs/13.2.0/firebase-firestore.js";

const adminSection = document.getElementById("admin-section");
const pendingList = document.getElementById("pending-list");
const adminStatus = document.getElementById("admin-status");
const approveAllButton = document.getElementById("approve-all");

let cards = []; // карточки на экране: { element, isReady, approve }
let visit = 0; // номер входа. Админ вышел — начатая работа останавливается

onAuthStateChanged(auth, async function (user) {
  visit += 1;
  const thisVisit = visit;
  adminSection.hidden = true;
  approveAllButton.disabled = false;
  showCards([]); // убираем фото прошлого пользователя

  if (user === null) return;

  try {
    // Админ — это тот, для кого есть документ admins/<его UID>
    const adminDoc = await getDoc(doc(db, "admins", user.uid));
    if (visit !== thisVisit || !adminDoc.exists()) return;

    adminSection.hidden = false;
    await loadPending();
  } catch (error) {
    adminStatus.textContent = "Could not load photos, please refresh the page";
    console.log(error.code, error.message);
  }

  if (visit === thisVisit) finishDeleting();
});

function showCards(newCards) {
  cards = newCards;
  pendingList.replaceChildren(...cards.map((card) => card.element));
  refreshApproveAll();
}

// На кнопке столько фото, сколько уже видно на экране
function refreshApproveAll() {
  const count = cards.filter((card) => card.isReady()).length;
  approveAllButton.hidden = count < 2;
  approveAllButton.textContent = "Approve all " + count;
}

async function loadPending() {
  const thisVisit = visit;
  adminStatus.textContent = "Loading...";

  // По 12 штук, чтобы не тратить лимит трафика Firestore
  const pending = query(collection(db, "photos"), where("status", "==", "pending"), limit(12));
  const snapshot = await getDocs(pending);

  // Пока ждали, админ мог выйти. Неодобренные фото не должны остаться на экране
  if (visit !== thisVisit) return;

  showCards(snapshot.docs.map(createCard));
  adminStatus.textContent = snapshot.empty ? "Nothing to review." : "";
}

function createCard(photoDoc) {
  const image = document.createElement("img");
  image.alt = "Photo waiting for approval";

  // Кадр целиком, без обрезки: человек на краю тоже станет виден всем.
  // По нажатию — на весь экран, чтобы рассмотреть мелкое
  const frame = document.createElement("button");
  frame.type = "button";
  frame.className = "photo photo-whole photo-open";
  frame.setAttribute("aria-label", "Open the photo in full size");
  frame.append(image);
  frame.addEventListener("click", function () {
    if (image.src) showPhoto(image.src);
  });

  const author = document.createElement("p");
  author.className = "pending-author";
  showAuthor(author, photoDoc);

  const error = document.createElement("p");
  error.className = "form-error";
  error.setAttribute("role", "alert");

  const approveButton = createButton("btn", "Approve");
  const rejectButton = createButton("btn btn-quiet", "Reject");

  const actions = document.createElement("div");
  actions.className = "pending-actions";
  actions.append(approveButton, rejectButton);

  const element = document.createElement("div");
  element.className = "pending-card";
  element.append(frame, author, actions, error);

  const card = { element, isReady, approve };
  const thisVisit = visit;
  let opened = false; // кадр уже на экране
  let busy = false; // фото одобряется или удаляется
  refreshButtons();

  showFrame(photoDoc, image)
    .then(function () {
      opened = true;
      refreshButtons();
    })
    .catch(function (problem) {
      logError(problem);
      error.textContent = "Could not open this photo";
    });

  // Нельзя одобрить то, чего не видно
  function isReady() {
    return opened && !busy;
  }

  function refreshButtons() {
    approveButton.disabled = !isReady();
    rejectButton.disabled = busy;
    refreshApproveAll();
  }

  // Выполнить действие и убрать карточку. Возвращает, получилось ли
  async function moderate(action) {
    busy = true;
    refreshButtons();
    error.textContent = "";

    try {
      await action();
      element.remove();
      cards = cards.filter((other) => other !== card);
      return true;
    } catch (problem) {
      logError(problem);
      error.textContent = "Something went wrong, please try again";
      return false;
    } finally {
      busy = false;
      refreshButtons();
    }
  }

  function approve() {
    return moderate(function () {
      return publish(photoDoc, image);
    });
  }

  approveButton.addEventListener("click", async function () {
    if ((await approve()) && visit === thisVisit) await loadNextIfEmpty();
  });

  rejectButton.addEventListener("click", async function () {
    // Удаление нельзя отменить, поэтому спрашиваем
    if (!confirm("Delete this photo for good?")) return;
    const done = await moderate(function () {
      return deletePhoto(photoDoc.ref);
    });
    if (done && visit === thisVisit) await loadNextIfEmpty();
  });

  return card;
}

function createButton(className, label) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = className;
  button.textContent = label;
  return button;
}

async function showAuthor(line, photoDoc) {
  const { userId, createdAt } = photoDoc.data();
  const profile = await getProfile(userId);
  line.textContent = displayName(profile) + " · " + createdAt.toDate().toLocaleString();
}

// Показываем не то, что прислал участник, а заново нарисованный кадр, и публикуем
// именно его. Админ видит ровно то, что увидят все, а EXIF и GPS пропадают,
// даже если фото загрузили в обход сайта.
async function showFrame(photoDoc, image) {
  const original = new Image();
  original.src = await loadFull(photoDoc);
  await original.decode();

  image.src = makeFull(original);
  await image.decode();
}

function publish(photoDoc, image) {
  const batch = writeBatch(db);
  batch.set(doc(db, "photoFull", photoDoc.id), { image: image.src });
  batch.update(photoDoc.ref, {
    status: "approved",
    thumb: makeThumb(image),
    image: deleteField(), // у старых фото кадр лежал прямо в карточке
  });
  return batch.commit();
}

// Разобрали всё на экране — подгружаем следующие фото, если они есть
async function loadNextIfEmpty() {
  if (cards.length > 0) return;

  try {
    await loadPending();
  } catch (error) {
    adminStatus.textContent = "Could not load photos, please refresh the page";
    console.log(error.code, error.message);
  }
}

approveAllButton.addEventListener("click", async function () {
  // Список берём до вопроса: фото, которое откроется позже, админ ещё не видел
  const ready = cards.filter((card) => card.isReady());
  if (!confirm("Approve " + ready.length + " photos? Everyone will see them.")) return;

  const thisVisit = visit;
  approveAllButton.disabled = true;

  for (const card of ready) {
    if (visit !== thisVisit) break; // админ вышел посреди работы
    if (card.isReady()) await card.approve(); // вдруг его уже отклонили кнопкой на карточке
  }

  approveAllButton.disabled = false;
  if (visit === thisVisit) await loadNextIfEmpty();
});

// Если кто-то закрыл страницу посреди удаления, фото уже скрыто, но ещё лежит в базе.
// Мы обещаем удалять данные полностью, поэтому дочищаем при каждом входе админа.
async function finishDeleting() {
  const thisVisit = visit;
  const removed = query(collection(db, "photos"), where("status", "==", "removed"), limit(12));

  try {
    const snapshot = await getDocs(removed);
    for (const photoDoc of snapshot.docs) {
      if (visit !== thisVisit) return;
      // Одно упрямое фото не должно мешать остальным
      await deletePhoto(photoDoc.ref).catch(logError);
    }
  } catch (error) {
    logError(error); // не вышло сейчас — дочистим в следующий раз
  }
}

function logError(error) {
  console.log(error.code, error.message);
}
