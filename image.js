// Подготовка картинок в браузере. Firebase Storage платный, поэтому фото лежат
// прямо в документах Firestore текстом (base64), и размер здесь важен.
// Заодно canvas переносит только пиксели, поэтому EXIF и GPS из файла пропадают.

const MAX_FILE_SIZE = 40 * 1024 * 1024; // исходник больше 40 МБ может уронить вкладку на телефоне

// side — длинная сторона в пикселях, maxLength — предел длины текста.
// Пределы FULL и THUMB те же, что в firestore.rules.
const FULL = { side: 1600, maxLength: 1000000 };
const THUMB = { side: 640, maxLength: 120000 };
const PREVIEW = { side: 240, maxLength: 60000 }; // плитка в форме, на сервер не уходит
const AVATAR = { side: 200, maxLength: 60000 };

// Ошибка с текстом, который можно показать человеку
export class ImageError extends Error {}

// Фото из формы: полный кадр для сервера и маленькая картинка для плитки
export async function preparePhoto(file) {
  const picture = await openPicture(file);
  try {
    return { image: makeFull(picture), preview: encode(drawWhole, picture, PREVIEW) };
  } finally {
    picture.close?.(); // сразу отдаём память: один кадр с телефона занимает около 50 МБ
  }
}

// Аватар: вырезаем квадрат из середины картинки и уменьшаем до 200×200
export async function cropAvatar(file) {
  const picture = await openPicture(file);
  try {
    return encode(drawSquare, picture, AVATAR);
  } finally {
    picture.close?.();
  }
}

// Эти две нужны админу: при одобрении он пересохраняет кадр и делает превью для ленты
export function makeFull(picture) {
  return encode(drawWhole, picture, FULL);
}

export function makeThumb(picture) {
  return encode(drawWhole, picture, THUMB);
}

// Открывает файл как картинку. Возвращает ImageBitmap или <img>: рисовать можно оба.
async function openPicture(file) {
  if (file.size > MAX_FILE_SIZE) {
    throw new ImageError("This file is over 40 MB, please choose a smaller photo");
  }

  try {
    // from-image — повернуть кадр так, как его снимали: телефон пишет поворот в EXIF
    return await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    // Старые iPhone так не умеют. Пробуем второй способ, через обычный <img>
  }

  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    return image;
  } catch {
    throw new ImageError(await explainFile(file));
  } finally {
    URL.revokeObjectURL(url);
  }
}

// Браузер не смог открыть файл. По первым байтам узнаём, что это было, и подсказываем
async function explainFile(file) {
  const bytes = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const start = String.fromCharCode(...bytes);

  if (/^.{4}ftyp(hei|hev|mif1|msf1)/s.test(start)) {
    return "This browser cannot open HEIC photos. Switch your camera to JPEG, or save the photo as JPEG first";
  }
  if (file.type.startsWith("video/")) {
    return "This is a video, only photos can be added";
  }
  if (start.startsWith("II*\0") || start.startsWith("MM\0*")) {
    return "This is a RAW photo. Take it in the normal camera mode or save it as JPEG";
  }
  return "This file is not a photo that this browser can open";
}

// Превращает картинку в текст JPEG. Не влезает в предел — сначала снижаем
// качество, потом размер: лучше чуть хуже фото, чем отказ.
function encode(draw, picture, { side, maxLength }) {
  for (const scale of [1, 0.75, 0.5]) {
    const canvas = draw(picture, Math.round(side * scale));

    try {
      for (const quality of [0.82, 0.72, 0.62]) {
        const data = canvas.toDataURL("image/jpeg", quality);

        // Если телефону не хватило памяти, вместо картинки приходит пустая строка "data:,"
        if (!data.startsWith("data:image/jpeg;base64,")) {
          throw new ImageError("This device could not process the photo, try a smaller one");
        }
        if (data.length <= maxLength) return data;
      }
    } finally {
      // iPhone освобождает память canvas не сразу, и на двадцатом фото она бы кончилась.
      // Нулевой размер отдаёт её немедленно
      canvas.width = 0;
      canvas.height = 0;
    }
  }
  throw new ImageError("This photo is too large, try another one");
}

// Размер картинки: у <img> настоящий размер лежит в naturalWidth, у ImageBitmap — в width
function sizeOf(picture) {
  return {
    width: picture.naturalWidth ?? picture.width,
    height: picture.naturalHeight ?? picture.height,
  };
}

// Картинка целиком: длинная сторона не больше maxSide, пропорции сохраняются
function drawWhole(picture, maxSide) {
  const { width, height } = sizeOf(picture);
  const scale = Math.min(1, maxSide / Math.max(width, height));

  // Не меньше 1 px: у очень узкой картинки после округления вышел бы 0
  const canvas = createCanvas(Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale)));
  canvas.getContext("2d").drawImage(picture, 0, 0, canvas.width, canvas.height);
  return canvas;
}

function drawSquare(picture, side) {
  const { width, height } = sizeOf(picture);
  const crop = Math.min(width, height);

  const canvas = createCanvas(side, side);
  canvas
    .getContext("2d")
    .drawImage(picture, (width - crop) / 2, (height - crop) / 2, crop, crop, 0, 0, side, side);
  return canvas;
}

function createCanvas(width, height) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;

  const context = canvas.getContext("2d");
  context.imageSmoothingQuality = "high";
  context.fillStyle = "#fff"; // в JPEG нет прозрачности: без фона прозрачный PNG стал бы чёрным
  context.fillRect(0, 0, width, height);
  return canvas;
}
