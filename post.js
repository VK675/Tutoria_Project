// Карточка фото: автор, снимок, лайки и комментарии.
// Одна и та же карточка показывается в альбоме и на главной.
import { openPhoto } from "./full.js";
import { createAvatar, createResetButton, displayName, getProfile } from "./people.js";
import { createComments, createLikeButton, deletePhoto } from "./social.js";

// viewer: { uid, role }. onDeleted вызывается, когда фото удалили.
export function createPost(photoDoc, viewer, onDeleted) {
  // У старых фото превью нет, картинка лежит в поле image
  const { thumb, image: oldImage, userId } = photoDoc.data();
  const preview = thumb ?? oldImage;

  const author = document.createElement("div");
  author.className = "post-author";
  showAuthor(author, userId, viewer);

  const image = document.createElement("img");
  image.src = preview;
  image.alt = "Trip photo";

  // В ленте фото обрезано до 4:3, а по нажатию открывается целиком
  const frame = document.createElement("button");
  frame.type = "button";
  frame.className = "photo photo-open";
  frame.setAttribute("aria-label", "Open the photo in full size");
  frame.append(image);
  frame.addEventListener("click", function () {
    openPhoto(photoDoc, preview);
  });

  const errorLine = document.createElement("p");
  errorLine.className = "form-error";
  errorLine.setAttribute("role", "alert");

  function showError(message) {
    errorLine.textContent = message;
  }

  const comments = createComments(photoDoc.ref, viewer, showError);

  const actions = document.createElement("div");
  actions.className = "post-actions";
  actions.append(createLikeButton(photoDoc.ref, showError), comments.toggle);

  const post = document.createElement("article");
  post.className = "post";

  // Своё фото может удалить и сам автор
  if (viewer.role === "admin" || viewer.uid === userId) {
    actions.append(createDeleteButton(photoDoc.ref, post, showError, onDeleted));
  }

  post.append(author, frame, actions, errorLine, comments.panel);
  return post;
}

async function showAuthor(author, userId, viewer) {
  const profile = await getProfile(userId);

  const name = document.createElement("strong");
  name.textContent = displayName(profile);

  author.append(createAvatar(profile), name);
  if (viewer.role === "admin") author.append(createResetButton(userId));
}

function createDeleteButton(photoRef, post, showError, onDeleted) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "post-action post-delete";
  button.textContent = "Delete";

  button.addEventListener("click", async function () {
    // Удаление нельзя отменить, поэтому спрашиваем
    if (!confirm("Delete this photo with its likes and comments for good?")) return;

    button.disabled = true;
    showError("");

    try {
      await deletePhoto(photoRef);
      post.remove();
      onDeleted?.(); // на главной ничего обновлять не нужно
    } catch (error) {
      button.disabled = false;
      showError("Could not delete the photo, please try again");
      console.log(error.code, error.message);
    }
  });

  return button;
}
