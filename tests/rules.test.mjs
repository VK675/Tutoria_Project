// Проверка firestore.rules в локальном эмуляторе. Живую базу этот файл не трогает.
// Как запустить — в README, раздел «Testing the rules».
import { readFileSync } from "node:fs";

const EMULATOR = "http://127.0.0.1:8787";
const DOCS = "projects/demo-porto/databases/(default)/documents"; // demo- значит «не настоящий проект»

// ================= Помощники =================

// Эмулятор не проверяет подпись токена, поэтому «войти» можно кем угодно
function signIn(uid, provider = "password") {
  const encode = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const token = {
    sub: uid,
    user_id: uid,
    aud: "demo-porto",
    iss: "https://securetoken.google.com/demo-porto",
    iat: 1,
    exp: 9999999999,
    auth_time: 1,
    firebase: { sign_in_provider: provider, identities: {} },
  };
  return encode({ alg: "none", typ: "JWT" }) + "." + encode(token) + ".";
}

const guest = null;
const owner = "owner"; // этот токен обходит правила: им готовим данные для проверок
const alice = signIn("alice");
const bob = signIn("bob");
const admin = signIn("admin1");

function headers(user) {
  return user === null ? {} : { Authorization: "Bearer " + user };
}

async function send(user, method, path, body) {
  const response = await fetch(EMULATOR + "/v1/" + DOCS + path, {
    method: method,
    headers: headers(user),
    body: body && JSON.stringify(body),
  });
  return response.status;
}

// Несколько записей одним запросом, как writeBatch на сайте
function commit(user, ...writes) {
  return send(user, "POST", ":commit", { writes: writes });
}

function read(user, path) {
  return send(user, "GET", path);
}

function list(user, filters, limit) {
  const where = Object.entries(filters).map(function ([field, value]) {
    return { fieldFilter: { field: { fieldPath: field }, op: "EQUAL", value: { stringValue: value } } };
  });
  return send(user, "POST", ":runQuery", {
    structuredQuery: {
      from: [{ collectionId: "photos" }],
      where: { compositeFilter: { op: "AND", filters: where } },
      ...(limit && { limit: limit }),
    },
  });
}

// Подсчёт лайков и комментариев, как getCountFromServer на сайте
function count(user, photoId, collection) {
  return send(user, "POST", "/photos/" + photoId + ":runAggregationQuery", {
    structuredAggregationQuery: {
      structuredQuery: { from: [{ collectionId: collection }] },
      aggregations: [{ alias: "total", count: {} }],
    },
  });
}

function text(values) {
  return Object.fromEntries(
    Object.entries(values).map(function ([key, value]) {
      return [key, { stringValue: value }];
    })
  );
}

const JPEG = "data:image/jpeg;base64,/9j/4AAQSkZJRg";
const NOW = { fieldPath: "createdAt", setToServerValue: "REQUEST_TIME" };

// Те же записи, что делает сайт
const card = (id, uid, extra = {}) => ({
  update: { name: DOCS + "/photos/" + id, fields: text({ userId: uid, status: "pending", ...extra }) },
  updateTransforms: [NOW],
});
const full = (id, image = JPEG) => ({
  update: { name: DOCS + "/photoFull/" + id, fields: text({ image: image }) },
});
const quota = (uid, id, step = 1) => ({
  update: { name: DOCS + "/quota/" + uid, fields: text({ lastPhoto: id }) },
  updateMask: { fieldPaths: ["lastPhoto"] },
  updateTransforms: [{ fieldPath: "count", increment: { integerValue: step } }],
});
const change = (id, fields, mask = Object.keys(fields)) => ({
  update: { name: DOCS + "/photos/" + id, fields: text(fields) },
  updateMask: { fieldPaths: mask },
});
const approve = (id, thumb = JPEG) => change(id, { status: "approved", thumb: thumb });
const remove = (path) => ({ delete: DOCS + path });
const like = (id, uid) => ({
  update: { name: DOCS + "/photos/" + id + "/likes/" + uid, fields: {} },
  updateTransforms: [NOW],
});
const comment = (id, uid, message = "hi") => ({
  update: { name: DOCS + "/photos/" + id + "/comments/by-" + uid, fields: text({ text: message, userId: uid }) },
  updateTransforms: [NOW],
});
const upload = (user, uid, id) => commit(user, card(id, uid), full(id), quota(uid, id));

let failed = 0;

async function check(name, request, expected) {
  const status = await request;
  const ok = expected === "yes" ? status === 200 : status === 403;
  if (!ok) failed += 1;
  console.log((ok ? "ok    " : "FAIL  ") + name + (ok ? "" : " (ждали " + expected + ", ответ " + status + ")"));
}

// ================= Подготовка =================

const rules = readFileSync(new URL("../firestore.rules", import.meta.url), "utf8");
const loaded = await fetch(EMULATOR + "/emulator/v1/projects/demo-porto:securityRules", {
  method: "PUT",
  body: JSON.stringify({ rules: { files: [{ name: "firestore.rules", content: rules }] } }),
});
if (!loaded.ok) throw new Error("Ошибка в firestore.rules: " + (await loaded.text()));
await fetch(EMULATOR + "/emulator/v1/" + DOCS, { method: "DELETE" });
await send(owner, "PATCH", "/admins/admin1", { fields: {} });

// ================= Загрузка =================

console.log("\nЗагрузка");
await check("участник загружает фото", upload(alice, "alice", "a1"), "yes");
await check("и сразу второе", upload(alice, "alice", "a2"), "yes");
await check("гость загружает фото", upload(guest, "x", "g1"), "no");
await check("анонимный вход", upload(signIn("anon", "anonymous"), "anon", "g2"), "no");
await check("вход через Google", upload(signIn("goo", "google.com"), "goo", "g3"), "no");
await check("фото от чужого имени", commit(alice, card("a3", "bob"), full("a3"), quota("alice", "a3")), "no");
await check("сразу одобренное", commit(alice, card("a3", "alice", { status: "approved" }), full("a3"), quota("alice", "a3")), "no");
await check("со своим превью", commit(alice, card("a3", "alice", { thumb: JPEG }), full("a3"), quota("alice", "a3")), "no");
await check("SVG под видом JPEG", commit(alice, card("a3", "alice"), full("a3", "data:image/jpeg;base64,PHN2Zy"), quota("alice", "a3")), "no");
await check("PNG под видом JPEG", commit(alice, card("a3", "alice"), full("a3", "data:image/jpeg;base64,iVBORw"), quota("alice", "a3")), "no");
await check("ссылка вместо картинки", commit(alice, card("a3", "alice"), full("a3", "https://example.com/a.jpg"), quota("alice", "a3")), "no");
await check("кадр больше 1 000 000 символов", commit(alice, card("a3", "alice"), full("a3", JPEG + "A".repeat(1000000)), quota("alice", "a3")), "no");
await check("карточка без полного кадра", commit(alice, card("a3", "alice"), quota("alice", "a3")), "no");
await check("полный кадр без карточки", commit(alice, full("a3")), "no");
await check("подменить кадр после загрузки", commit(alice, full("a1", JPEG + "NEW")), "no");
await check("перезаписать чужое фото", upload(bob, "bob", "a1"), "no");

console.log("\nЛимит 40 фото");
await check("фото без счётчика", commit(alice, card("a3", "alice"), full("a3")), "no");
await check("два фото за одну единицу", commit(alice, card("a3", "alice"), full("a3"), card("a4", "alice"), full("a4"), quota("alice", "a3")), "no");
await check("поднять счётчик без фото", commit(alice, quota("alice", "nothing")), "no");
await check("уменьшить счётчик", commit(alice, quota("alice", "a1", -1)), "no");
await check("удалить свой счётчик", commit(alice, remove("/quota/alice")), "no");
await check("потратить чужой счётчик", commit(bob, card("b0", "bob"), full("b0"), quota("alice", "b0")), "no");
await check("прочитать чужой счётчик", read(bob, "/quota/alice"), "no");
for (let i = 1; i <= 40; i += 1) {
  const status = await upload(signIn("carol"), "carol", "c" + i);
  if (status !== 200) await check("фото номер " + i, status, "yes");
}
await check("фото номер 41", upload(signIn("carol"), "carol", "c41"), "no");
await check("админ обнуляет счётчик", commit(admin, remove("/quota/carol")), "yes");
await check("после этого снова можно", upload(signIn("carol"), "carol", "c41"), "yes");

// ================= Модерация =================

console.log("\nМодерация");
await check("гость видит фото до одобрения", read(guest, "/photos/a1"), "no");
await check("гость видит кадр до одобрения", read(guest, "/photoFull/a1"), "no");
await check("другой участник видит кадр до одобрения", read(bob, "/photoFull/a1"), "no");
await check("автор видит свой кадр", read(alice, "/photoFull/a1"), "yes");
await check("админ видит кадр", read(admin, "/photoFull/a1"), "yes");
await check("автор одобряет сам себя", commit(alice, approve("a1")), "no");
await check("комментарий до одобрения", commit(bob, comment("a1", "bob")), "no");
await check("админ одобряет без превью", commit(admin, change("a1", { status: "approved" })), "no");
await check("админ меняет автора", commit(admin, change("a1", { status: "approved", thumb: JPEG, userId: "bob" })), "no");
await check("админ одобряет и пересохраняет кадр", commit(admin, full("a1", JPEG + "CLEAN"), approve("a1")), "yes");
await check("гость видит фото", read(guest, "/photos/a1"), "yes");
await check("гость видит полный кадр", read(guest, "/photoFull/a1"), "yes");
await check("автор меняет кадр после одобрения", commit(alice, full("a1", JPEG + "SWAP")), "no");
await check("автор меняет превью после одобрения", commit(alice, change("a1", { thumb: JPEG + "SWAP" })), "no");
await check("админ меняет уже опубликованный кадр", commit(admin, full("a1", JPEG + "SWAP")), "no");
await check("админ одобряет второй раз", commit(admin, approve("a1", JPEG + "SWAP")), "no");

console.log("\nСтарые фото, где картинка лежит прямо в карточке");
const old = { fields: { ...text({ image: JPEG, userId: "alice", status: "pending" }), createdAt: { timestampValue: "2026-11-06T12:00:00Z" } } };
await send(owner, "PATCH", "/photos/old", old);
await check("автор добавляет к старому фото полный кадр", commit(alice, full("old")), "no");
await check("админ одобряет старое фото", commit(admin, full("old"), change("old", { status: "approved", thumb: JPEG }, ["status", "thumb", "image"])), "yes");

console.log("\nСписки");
await check("гость листает альбом по 12", list(guest, { status: "approved" }, 12), "yes");
await check("гость просит 500 фото сразу", list(guest, { status: "approved" }, 500), "no");
await check("гость просит весь альбом", list(guest, { status: "approved" }), "no");
await check("гость смотрит очередь админа", list(guest, { status: "pending" }, 12), "no");
await check("участник смотрит очередь админа", list(alice, { status: "pending" }, 12), "no");
await check("автор смотрит свои фото в очереди", list(alice, { userId: "alice", status: "pending" }, 40), "yes");
await check("админ смотрит очередь", list(admin, { status: "pending" }, 12), "yes");

// ================= Лайки, комментарии, удаление =================

console.log("\nЛайки и комментарии");
await check("лайк", commit(bob, like("a1", "bob")), "yes");
await check("лайк от чужого имени", commit(bob, like("a1", "alice")), "no");
await check("лайк от гостя", commit(guest, like("a1", "x")), "no");
await check("комментарий", commit(bob, comment("a1", "bob")), "yes");
await check("комментарий от чужого имени", commit(bob, comment("a1", "alice")), "no");
await check("пустой комментарий", commit(alice, comment("a1", "alice", "   ")), "no");
await check("комментарий на 501 символ", commit(alice, comment("a1", "alice", "a".repeat(501))), "no");
await check("удалить чужой комментарий", commit(signIn("carol"), remove("/photos/a1/comments/by-bob")), "no");
await check("гость видит число лайков", count(guest, "a1", "likes"), "yes");
await check("гость видит число комментариев", count(guest, "a1", "comments"), "yes");

console.log("\nУдаление");
await check("чужое фото снять с показа", commit(bob, change("a1", { status: "removed" })), "no");
await check("чужое фото удалить", commit(bob, remove("/photos/a1"), remove("/photoFull/a1")), "no");
await check("удалить, не сняв с показа", commit(alice, remove("/photos/a1"), remove("/photoFull/a1")), "no");
await check("автор снимает своё фото", commit(alice, change("a1", { status: "removed" })), "yes");
await check("гость больше не видит фото", read(guest, "/photos/a1"), "no");
await check("гость больше не видит кадр", read(guest, "/photoFull/a1"), "no");
await check("новый комментарий к снятому", commit(signIn("carol"), comment("a1", "carol")), "no");
await check("админ возвращает снятое фото", commit(admin, approve("a1")), "no");
await check("автор чистит комментарии и лайки", commit(alice, remove("/photos/a1/comments/by-bob"), remove("/photos/a1/likes/bob")), "yes");
await check("удалить карточку без кадра", commit(alice, remove("/photos/a1")), "no");
await check("удалить кадр без карточки", commit(alice, remove("/photoFull/a1")), "no");
await check("удалить карточку и кадр вместе", commit(alice, remove("/photos/a1"), remove("/photoFull/a1")), "yes");
await send(owner, "PATCH", "/quota/alice?updateMask.fieldPaths=lastPhoto", { fields: text({ lastPhoto: "a1" }) });
await check("вернуть удалённое фото мимо счётчика", commit(alice, card("a1", "alice"), full("a1")), "no");
await check("админ снимает чужое фото", commit(admin, change("a2", { status: "removed" })), "yes");
await check("админ видит снятые фото", list(admin, { status: "removed" }, 12), "yes");
await check("админ удаляет чужое фото", commit(admin, remove("/photos/a2"), remove("/photoFull/a2")), "yes");

// Старое фото, у которого полного кадра никогда не было
await send(owner, "PATCH", "/photos/old2", old);
await check("автор снимает старое фото", commit(alice, change("old2", { status: "removed" })), "yes");
await check("и удаляет его", commit(alice, remove("/photos/old2"), remove("/photoFull/old2")), "yes");

// ================= Профили и админы =================

console.log("\nПрофили и админы");
const profile = (values) => ({ fields: text(values) });
await check("свой профиль", send(alice, "PATCH", "/profiles/alice", profile({ name: "Alice", avatar: JPEG })), "yes");
await check("аватар не JPEG", send(alice, "PATCH", "/profiles/alice", profile({ name: "Alice", avatar: "data:image/jpeg;base64,PHN2Zy" })), "no");
await check("чужой профиль", send(alice, "PATCH", "/profiles/bob", profile({ name: "Bob" })), "no");
await check("пустое имя", send(alice, "PATCH", "/profiles/alice", profile({ name: "  " })), "no");
await check("гость видит один профиль", read(guest, "/profiles/alice"), "yes");
await check("гость выгружает всех участников", read(guest, "/profiles"), "no");
await check("админ сбрасывает профиль", commit(admin, remove("/profiles/alice")), "yes");
await check("участник назначает себя админом", send(alice, "PATCH", "/admins/alice", { fields: {} }), "no");
await check("участник читает чужую запись админа", read(alice, "/admins/admin1"), "no");
await check("случайная коллекция", send(alice, "PATCH", "/anything/x", { fields: {} }), "no");

console.log(failed === 0 ? "\nВсе проверки прошли" : "\nНе прошло: " + failed);
process.exitCode = failed === 0 ? 0 : 1;
