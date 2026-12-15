# Esco PortoTrip

A two-day class trip to Porto, told through a short film, a walking route and a shared photo album. The site uses plain HTML, CSS and JavaScript with Firebase and Vercel.

[Visit the published site](https://tutoriaproject.vercel.app) · [Watch the landscape film](video/hero.mp4) · [Watch the portrait film](video/hero-mobile.mp4)

<p>
  <img src="docs/home.jpg" alt="Desktop still cover with the lit Dom Luís I bridge above the Douro" width="72%">
  <img src="docs/mobile.jpg" alt="Portrait still cover with links to the walk and the album" width="24%">
</p>

## The opening

The lights on the Dom Luís I Bridge switch on one by one. The city comes into view, then the film cuts to the riverbank, the train and the old town. Each framing has its own silent, 19-second loop.

- **Skip** goes straight to the title and links. Scrolling and pressing a key also skip the opening.
- Playback pauses when the cover leaves the screen or the tab is hidden.
- If autoplay fails or the first frame takes more than 1.6 seconds, CSS lights up the bridge over a still photo. The screenshots above show the still cover.
- Reduced motion, data saver, links to a section and visits from another page on the site use the still cover without downloading the film.

The title timing lives in `style.css`. The two MP4s, the still cover and the controls are connected by `intro.js`. The video files need `media-src 'self'` in the hosting policy.

## The walk

The names of the five stops are buttons over a full-screen picture. Press one to read about the place and watch its film on repeat. Press it again to close it. The pictures and films melt into one another.

- Each place has its own silent 12-second loop, `video/place-1.mp4` to `place-5.mp4`, with a separate portrait version for phones. Only the films you open are downloaded, or the one under the mouse.
- A film starts from the same frame as the photograph beneath it, so it seems to come alive. It plays only while its place is open and on screen.
- With reduced motion or a blocked video, the name opens the photograph. Without JavaScript the places become a plain list.
- The map below uses Leaflet and Esri satellite imagery. Its pins light up one after another. The pin of the open place glows, and choosing a pin opens its place. If Leaflet is unavailable, a short note takes its place.

Four short entries tell the history of Porto below the map.

Set the departure time in `script.js` to show the countdown. It disappears when the date passes.

## The class album

Visitors can view approved photos without an account. The admin creates accounts and approves new photos. Members can upload several photos at once, remove their own photos, set a display name and avatar, like posts and comment.

The home page requests at most six approved photos after scrolling near the album. The album page asks search engines to leave it out of results with `noindex`. Approved content is public. Only share photos with the consent of the people in them.

## Run locally

From the repository folder, start a local server and open [localhost:8000](http://localhost:8000). No build step is needed. The album uses ES modules and needs an HTTP origin.

```sh
python3 -m http.server 8000 --bind 127.0.0.1
```

By default the album connects to the configured Firebase project. To use a separate project, set the web configuration in `firebase.js`, enable email and password authentication, publish `firestore.rules` to that project and create an `admins/<your UID>` document.

## Test the films

Run the playback and fallback tests of both films with Node. They simulate browser events locally without loading Firebase or downloading video.

```sh
node --test tests/intro.test.mjs tests/walk.test.mjs
```

## Testing the rules

The rules tests use Java, Node and the local Firestore emulator. Download the emulator once.

```sh
npx firebase-tools setup:emulators:firestore
```

Start it and leave it running.

```sh
java -jar ~/.cache/firebase/emulators/cloud-firestore-emulator-*.jar --host 127.0.0.1 --port 8787 --rules firestore.rules
```

Run the checks in another terminal.

```sh
node tests/rules.test.mjs
```

## How the album handles photos

- Firestore rules limit members to 40 uploads each, require new posts to start as pending and reserve approval for admins. Each user has one like per post. Comments have a 500-character limit.
- The browser compresses photos for Firestore. The feed loads thumbnails from `photos` and requests the larger version from `photoFull` when someone opens a photo.
- On approval the admin's browser redraws the image on a canvas and generates a new thumbnail. This removes embedded metadata such as GPS coordinates.
- Names and comments are inserted as text. The [privacy page](privacy.html) describes what is stored and how to request deletion.

## Credits

The opening animates photographs of Porto at night by lumoplank ([CC0](https://creativecommons.org/publicdomain/zero/1.0/)) and Diego Delso ([CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)). The films about the five places also use a photograph of [Clérigos Tower](https://commons.wikimedia.org/wiki/File:Torre_de_los_Cl%C3%A9rigos,_Oporto,_Portugal,_2012-05-09,_DD_01.JPG) by Diego Delso ([CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/)) and photographs by John Samuel ([CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)) and Jakub Hałun ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)), with the daytime shots recoloured as evening. The living picture of the rabelo boat is from a photograph by Jsamwrites ([CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)). All films are shared under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). The [home page](index.html) lists every photograph.

Archivo by Omnibus-Type is served locally under the [SIL Open Font License](fonts/OFL.txt).
