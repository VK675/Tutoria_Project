// Форма профиля на album.html: участник задаёт себе имя и аватар
import { db } from "./firebase.js";
import { cropAvatar, ImageError } from "./image.js";
import { createAvatar, getProfile, rememberProfile } from "./people.js";
import { doc, setDoc } from "https://www.gstatic.com/firebasejs/13.2.0/firebase-firestore.js";

const editButton = document.getElementById("edit-profile");
const profileForm = document.getElementById("profile-form");
const nameInput = document.getElementById("profile-name");
const photoInput = document.getElementById("profile-photo");
const preview = document.getElementById("profile-preview");
const profileStatus = document.getElementById("profile-status");
const saveButton = profileForm.querySelector("button[type=submit]");
const userName = document.getElementById("user-name");

let currentAccount = null;

// Вызывается при каждой смене пользователя: настраивает шапку и форму профиля
export async function showProfile(account) {
  currentAccount = account;
  editButton.hidden = true; // покажем, когда профиль загрузится: иначе он затёр бы то, что уже набрали
  profileForm.hidden = true;
  profileForm.reset();
  profileStatus.textContent = "";
  preview.replaceChildren();
  userName.textContent = "";
  saveButton.disabled = false;

  if (account === null) return;
  userName.textContent = account.email; // это видит только сам пользователь

  const profile = await getProfile(account.uid);
  if (currentAccount !== account) return; // пока ждали, вошёл другой человек
  fillForm(profile);
  editButton.hidden = false;
}

function fillForm(profile) {
  if (profile.name) {
    userName.textContent = profile.name;
  }
  nameInput.value = profile.name ?? "";
  preview.replaceChildren(createAvatar(profile));
}

editButton.addEventListener("click", function () {
  profileForm.hidden = !profileForm.hidden;
  photoInput.value = ""; // каждый раз выбираем фото заново
});

profileForm.addEventListener("submit", async function (event) {
  event.preventDefault();
  const account = currentAccount;
  if (account === null) return;

  const changes = { name: nameInput.value.trim() };
  if (changes.name === "") {
    profileStatus.textContent = "Please enter a name";
    return;
  }

  profileStatus.textContent = "Saving...";
  saveButton.disabled = true;

  try {
    const file = photoInput.files[0];
    if (file) {
      changes.avatar = await cropAvatar(file);
    }

    // merge меняет только то, что в changes. Без него смена имени стирала бы аватар,
    // если старый профиль не успел загрузиться
    await setDoc(doc(db, "profiles", account.uid), changes, { merge: true });

    const newProfile = { ...(await getProfile(account.uid)), ...changes };
    rememberProfile(account.uid, newProfile);

    if (currentAccount !== account) return; // пока сохраняли, вошёл другой человек
    fillForm(newProfile);
    photoInput.value = "";
    profileStatus.textContent = "Saved";
  } catch (error) {
    console.log(error.code, error.message);
    if (currentAccount !== account) return;
    profileStatus.textContent = error instanceof ImageError ? error.message : "Could not save, please try again";
  } finally {
    if (currentAccount === account) saveButton.disabled = false;
  }
});
