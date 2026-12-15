// Форма загрузки на album.html: снять или выбрать фото, посмотреть на них и отправить.
import { db } from "./firebase.js";
import { ImageError, preparePhoto } from "./image.js";
import {
  collection,
  doc,
  getDoc,
  getDocFromServer,
  increment,
  serverTimestamp,
  writeBatch,
} from "https://www.gstatic.com/firebasejs/13.2.0/firebase-firestore.js";

const PHOTO_LIMIT = 40; // фото на человека, тот же предел стоит в firestore.rules
const LIMIT_TEXT = "You have used all " + PHOTO_LIMIT + " of your photos";
const SLOW_AFTER = 8000; // через 8 секунд без ответа пишем, что ждём сеть

const form = document.getElementById("upload-form");
const cameraInput = document.getElementById("camera-input");
const photoInput = document.getElementById("photo-input");
const list = document.getElementById("upload-list");
const sendButton = document.getElementById("upload-send");
const progress = document.getElementById("upload-progress");
const statusLine = document.getElementById("upload-status");

let uid = null; // кто загружает
let visit = 0; // номер входа. Сменился человек — сменился номер, и старая работа бросается
let used = 0; // сколько фото из лимита уже потрачено
let items = []; // фото в форме
let sending = false;
let whenSent = null; // что сделать после отправки
let pickingSince = null; // при каком входе открыли выбор файлов
let preparing = Promise.resolve(); // очередь подготовки: два больших кадра сразу не влезут в память телефона

// Вызывается при каждой смене пользователя: форма начинается с чистого листа.
// Иначе фото одного человека ушло бы от имени другого, кто вошёл после него.
export async function showUpload(user, onSent) {
  visit += 1;
  const thisVisit = visit;

  uid = user?.uid ?? null;
  used = 0;
  items = [];
  sending = false;
  whenSent = onSent;
  list.replaceChildren();
  statusLine.textContent = "";
  form.hidden = user === null;
  refresh();

  if (user === null) return;

  await refreshUsed(thisVisit);
  if (visit === thisVisit && used > 0 && items.length === 0) {
    statusLine.textContent = used + " of your " + PHOTO_LIMIT + " photos used.";
  }
}

export function isUploading() {
  return sending;
}

// Узнаём, сколько фото человек уже загрузил, в том числе с другого телефона
async function refreshUsed(thisVisit) {
  try {
    const quota = await getDoc(doc(db, "quota", uid));
    if (visit === thisVisit) used = quota.data()?.count ?? 0;
  } catch (error) {
    console.log(error.code, error.message); // не узнали — не страшно, лимит всё равно проверит сервер
  }
}

// ================= Выбор фото =================

for (const input of [cameraInput, photoInput]) {
  input.addEventListener("click", function () {
    pickingSince = visit;
  });

  input.addEventListener("change", function () {
    const files = [...input.files];
    input.value = ""; // чтобы то же фото можно было выбрать ещё раз

    // Пока была открыта камера, в соседней вкладке мог войти другой человек.
    // Чужой снимок в его форму не кладём. null — файл перетащили мышью, без нажатия
    const isStale = pickingSince !== null && pickingSince !== visit;
    pickingSince = null;
    if (!isStale) addFiles(files);
  });
}

function addFiles(files) {
  // Отправленные и испорченные плитки больше не нужны, начинаем новую пачку
  for (const item of items.filter((item) => item.state === "sent" || item.state === "broken")) {
    removeItem(item);
  }
  statusLine.textContent = "";

  for (const file of files) {
    if (items.some((item) => isSameFile(item.file, file))) continue;

    if (used + items.length >= PHOTO_LIMIT) {
      statusLine.textContent = "The limit is " + PHOTO_LIMIT + " photos per person, the rest were not added.";
      break;
    }

    const item = createItem(file);
    items.push(item);
    list.append(item.tile);

    const thisVisit = visit;
    preparing = preparing.then(() => prepare(item, thisVisit));
  }
  refresh();
}

function isSameFile(a, b) {
  return a.name === b.name && a.size === b.size && a.lastModified === b.lastModified;
}

async function prepare(item, thisVisit) {
  if (visit !== thisVisit || !items.includes(item)) return; // плитку уже убрали

  try {
    const { image, preview } = await preparePhoto(item.file);
    item.image = image;
    item.picture.src = preview;
    item.picture.hidden = false;
    setState(item, "ready", "");
  } catch (error) {
    console.log(error.message);
    setState(item, "broken", error instanceof ImageError ? error.message : "Could not open this photo");
  }
  refresh();
}

// ================= Плитка =================

// state: preparing → ready → sending → sent. failed — не отправилось, можно повторить,
// broken — файл не открылся, повторять нет смысла.
function createItem(file) {
  const picture = document.createElement("img");
  picture.alt = file.name;
  picture.hidden = true;

  const frame = document.createElement("div");
  frame.className = "photo";
  frame.append(picture);

  const label = document.createElement("p");
  label.className = "upload-label";

  const remove = document.createElement("button");
  remove.type = "button";
  remove.className = "upload-remove";
  remove.textContent = "×";
  remove.setAttribute("aria-label", "Remove " + file.name);

  const tile = document.createElement("li");
  tile.className = "upload-item";
  tile.append(frame, remove, label);

  const item = { file, tile, picture, label, remove, image: null, id: null };
  setState(item, "preparing", "Preparing…");

  remove.addEventListener("click", function () {
    removeItem(item);
    refresh();
  });

  return item;
}

function setState(item, state, message) {
  item.state = state;
  item.tile.dataset.state = state; // по нему CSS красит подпись
  item.label.textContent = message;
  item.remove.hidden = state === "sending" || state === "sent";
}

function removeItem(item) {
  items = items.filter((other) => other !== item);
  item.tile.remove();
}

function refresh() {
  const count = items.filter((item) => item.state !== "sent" && item.state !== "broken").length;
  sendButton.hidden = count === 0;
  sendButton.disabled = sending;
  sendButton.textContent = sending ? "Uploading…" : "Upload " + countPhotos(count);
  progress.hidden = !sending;
}

function countPhotos(count) {
  return count + (count === 1 ? " photo" : " photos");
}

// ================= Отправка =================

form.addEventListener("submit", async function (event) {
  event.preventDefault();
  if (sending) return; // второе нажатие не отправит те же фото ещё раз

  const thisVisit = visit;
  const owner = uid; // чьи это фото, решает момент нажатия, а не то, кто вошёл потом
  sending = true;
  progress.removeAttribute("value"); // пока фото готовятся, полоска просто бежит
  refresh();

  await preparing;
  if (visit !== thisVisit) return;

  const queue = items.filter((item) => item.state === "ready" || item.state === "failed");
  progress.max = queue.length;
  let sent = 0;
  let failed = 0;

  // По одному: на слабой сети десять фото сразу мешали бы друг другу
  for (const [index, item] of queue.entries()) {
    if (!items.includes(item)) continue; // убрали крестиком, пока отправлялись другие

    progress.value = index;
    statusLine.textContent = "Uploading " + (index + 1) + " of " + queue.length;
    const ok = await sendItem(item, owner, thisVisit);
    if (visit !== thisVisit) return; // вошёл другой человек, форма уже не наша

    if (ok) {
      sent += 1;
      used += 1;
    } else {
      failed += 1;
    }
  }

  sending = false;
  refresh();
  showResult(sent, failed);
  if (sent > 0) whenSent();
});

function showResult(sent, failed) {
  const parts = [];
  if (sent > 0) parts.push(countPhotos(sent) + " uploaded. Everyone will see them after approval.");
  if (failed > 0) parts.push(countPhotos(failed) + " not uploaded, you can try again.");
  statusLine.textContent = parts.join(" ");
}

async function sendItem(item, owner, thisVisit) {
  if (used >= PHOTO_LIMIT) await refreshUsed(thisVisit); // вдруг админ обнулил счётчик
  if (visit !== thisVisit) return false;
  if (used >= PHOTO_LIMIT) {
    setState(item, "failed", LIMIT_TEXT);
    return false;
  }
  setState(item, "sending", "Uploading…");

  // Без сети Firebase не выдаёт ошибку: он ждёт и сам досылает фото, когда сеть вернётся.
  // Поэтому второй раз ничего не отправляем, а только объясняем, почему так долго.
  const slow = setTimeout(
    function () {
      setState(item, "sending", "Waiting for the network…");
    },
    navigator.onLine ? SLOW_AFTER : 0
  );

  try {
    await savePhoto(item, owner);
  } catch (error) {
    console.log(error.code, error.message);

    // Бывает, что фото сохранилось, а ответ потерялся по дороге. Firebase шлёт его снова,
    // и правила отказывают: такое фото уже есть. Поэтому проверяем, что на самом деле в базе.
    if (!(await isSaved(item))) {
      await refreshUsed(thisVisit); // вдруг лимит уже выбран с другого телефона
      setState(item, "failed", used >= PHOTO_LIMIT ? LIMIT_TEXT : explainError(error));
      return false;
    }
  } finally {
    clearTimeout(slow);
  }

  setState(item, "sent", "Uploaded");
  item.image = null; // полный кадр больше не нужен, освобождаем память
  return true;
}

function savePhoto(item, owner) {
  // Номер фото выбираем один раз. Повтор запишет то же самое фото, а не второе такое же
  item.id ??= doc(collection(db, "photos")).id;

  // Карточка, полный кадр и счётчик уходят одним запросом: или сохранится всё, или ничего
  const batch = writeBatch(db);
  batch.set(doc(db, "photos", item.id), {
    userId: owner,
    status: "pending",
    createdAt: serverTimestamp(),
  });
  batch.set(doc(db, "photoFull", item.id), { image: item.image });
  batch.set(doc(db, "quota", owner), { count: increment(1), lastPhoto: item.id }, { merge: true });
  return batch.commit();
}

async function isSaved(item) {
  try {
    const photoDoc = await getDocFromServer(doc(db, "photos", item.id));
    return photoDoc.exists();
  } catch {
    return false; // правила не дают прочитать фото, которого нет
  }
}

function explainError(error) {
  if (error.code === "resource-exhausted") {
    return "The album has reached its free limit for today, try again tomorrow";
  }
  if (error.code === "permission-denied") {
    return "The album did not accept this photo. Reload the page and try again";
  }
  return "Could not upload, please try again";
}

// Закрыть вкладку посреди отправки — потерять фото, поэтому браузер переспросит
window.addEventListener("beforeunload", function (event) {
  if (sending) event.preventDefault();
});
