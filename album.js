import { auth, db } from "./firebase.js";
import { closePhoto } from "./full.js";
import { showMine } from "./mine.js";
import { createPost } from "./post.js";
import { showProfile } from "./profile.js";
import { isUploading, showUpload } from "./upload.js";
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  startAfter,
  where,
} from "https://www.gstatic.com/firebasejs/13.2.0/firebase-firestore.js";
import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut
} from "https://www.gstatic.com/firebasejs/13.2.0/firebase-auth.js";

const form = document.getElementById("login-form");
const errorText = document.getElementById("login-error");
const album = document.getElementById("album-section");
const gallery = document.getElementById("gallery");
const galleryEmpty = document.getElementById("gallery-empty");
const loadMoreButton = document.getElementById("load-more");
const signInLink = document.getElementById("sign-in");
const signOutButton = document.getElementById("sign-out");
const userLine = document.getElementById("album-user");
const guestHint = document.getElementById("guest-hint");

const PAGE_SIZE = 12; // сколько фото грузим за раз: экономим лимит трафика Firestore
let lastPhoto = null; // последнее загруженное фото: следующая порция начнётся после него
let galleryVersion = 0; // лента началась заново — ответы для старой ленты не нужны

// Кто смотрит страницу: uid и роль guest, member или admin
let viewer = { uid: null, role: "guest" };

onAuthStateChanged(auth, async function (user) {
  const uid = user?.uid ?? null;
  viewer = { uid: uid, role: "guest" };

  // Сразу убираем всё личное, не дожидаясь ответа базы: на общем компьютере
  // следующий человек не должен увидеть фото и профиль предыдущего
  closePhoto();
  showProfile(null);
  showMine(null);
  showUpload(null);
  resetGallery();
  const version = galleryVersion;

  const role = await getRole(user);

  // Пока ждали ответ, человек мог выйти и войти снова: тогда этот ответ устарел
  if (version !== galleryVersion) return;
  viewer.role = role;

  if (user !== null) {
    form.reset(); // пароль не должен оставаться в поле
    history.replaceState(null, "", location.pathname);
  }

  signInLink.hidden = user !== null;
  guestHint.hidden = user !== null;
  signOutButton.hidden = user === null;
  userLine.hidden = user === null;
  showProfile(user);
  showMine(user);
  showUpload(user, function () {
    showMine(user); // отправленные фото сразу видны в списке «ждут одобрения»
  });

  showPage();
  loadGallery();
});

// Только для интерфейса: настоящую защиту дают правила в firestore.rules
async function getRole(user) {
  if (user === null) return "guest";

  try {
    const adminDoc = await getDoc(doc(db, "admins", user.uid));
    return adminDoc.exists() ? "admin" : "member";
  } catch (error) {
    console.log(error.code, error.message);
    return "member";
  }
}

// Форму входа показываем только по ссылке Sign in, альбом виден всем
function showPage() {
  const showLogin = location.hash === "#sign-in" && viewer.uid === null;
  form.hidden = !showLogin;
  album.hidden = showLogin;
}

window.addEventListener("hashchange", showPage);

form.addEventListener("submit", async function (event) {
  event.preventDefault();
  errorText.textContent = "";

  const email = document.getElementById("email").value;
  const password = document.getElementById("password").value;

  try {
    await signInWithEmailAndPassword(auth, email, password);
  } catch (error) {
    errorText.textContent = explainSignIn(error.code);
    console.log(error.code);
  }
});

// Есть ли такой email, не говорим: это подсказка тому, кто подбирает чужой пароль
function explainSignIn(code) {
  if (code === "auth/network-request-failed") return "No connection, please try again";
  if (code === "auth/too-many-requests") return "Too many attempts, please wait a few minutes";
  return "Wrong email or password";
}

signOutButton.addEventListener("click", function () {
  if (isUploading() && !confirm("Your photos are still uploading. Sign out anyway?")) return;
  signOut(auth);
});

function resetGallery() {
  galleryVersion += 1;
  gallery.replaceChildren();
  lastPhoto = null;
  loadMoreButton.hidden = true;
  galleryEmpty.textContent = "No photos yet.";
  galleryEmpty.hidden = true; // покажем, только когда база ответит, что фото нет
}

async function loadGallery() {
  const version = galleryVersion;
  loadMoreButton.disabled = true;

  try {
    const filters = [where("status", "==", "approved"), limit(PAGE_SIZE)];
    if (lastPhoto !== null) {
      filters.push(startAfter(lastPhoto));
    }

    const snapshot = await getDocs(query(collection(db, "photos"), ...filters));
    if (version !== galleryVersion) return;

    snapshot.forEach(function (photoDoc) {
      gallery.append(createPost(photoDoc, viewer, showEmptyNote));
    });

    if (!snapshot.empty) {
      lastPhoto = snapshot.docs[snapshot.docs.length - 1];
    }

    // Пришла неполная порция — значит, больше фото нет
    loadMoreButton.hidden = snapshot.size < PAGE_SIZE;
    showEmptyNote();
  } catch (error) {
    if (version !== galleryVersion) return;
    galleryEmpty.textContent = "Could not load photos, please refresh the page";
    galleryEmpty.hidden = false;
    console.log(error.code, error.message);
  }

  loadMoreButton.disabled = false;
}

function showEmptyNote() {
  galleryEmpty.hidden = gallery.children.length > 0;
}

loadMoreButton.addEventListener("click", loadGallery);
