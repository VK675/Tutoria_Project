# Porto Class Trip

A one-page pitch for a two-day class trip to Porto, with a shared photo album where classmates post photos and an admin approves them. It is a school project, built in plain HTML, CSS and JavaScript on Firebase and hosted on Vercel.

**Live:** [tutoriaproject.vercel.app](https://tutoriaproject.vercel.app)

<p>
  <img src="docs/home.jpg" alt="The home page: the word Porto in large type above a framed photo of the Douro river at sunset" width="72%">
  <img src="docs/mobile.jpg" alt="The same page on a phone" width="24%">
</p>

## What's inside

**The pitch** is told by scrolling:

- The hero photo grows from a frame to the full screen.
- A satellite map flies from Europe to Portugal to Porto.
- A history timeline appears line by line over the river.
- Monuments slide past sideways while you scroll down.
- A countdown runs to the day of the trip.

<p>
  <img src="docs/map.jpg" alt="Satellite map of Europe with a pin on Porto and the caption Where is it? Europe" width="49%">
  <img src="docs/monuments.jpg" alt="Monument cards: Dom Luís I Bridge, Clérigos Tower and Livraria Lello" width="49%">
</p>

**The album** is for the class only:

- Accounts are made by the admin. Sign-up on the site is switched off.
- Members take or choose several photos at once, see them before sending, and can delete their own photos later. They also set a name and an avatar, like and comment.
- Every new photo waits for the admin. Only approved photos are shown, and anyone can see them without signing in.

## Built with

- **Markup and style:** HTML, CSS (no framework)
- **Scripts:** JavaScript modules (no build step)
- **Accounts and data:** Firebase Authentication and Cloud Firestore
- **Map:** Leaflet with Esri satellite tiles
- **Hosting:** Vercel

## Running locally

1. Clone the repository

   ```sh
   git clone https://github.com/VK675/Tutoria_Project.git
   cd Tutoria_Project
   ```

2. Serve the folder and open [localhost:8000](http://localhost:8000)

   ```sh
   python3 -m http.server
   ```

   The scripts are ES modules, and browsers do not load modules from a file opened straight from the disk.

The site talks to my Firebase project. To run it on your own, create a Firebase project, put its config in `firebase.js`, paste `firestore.rules` into the Firestore console and add a document `admins/<your UID>`.

## Testing the rules

`tests/rules.test.mjs` checks `firestore.rules` in a local emulator and never touches the live database. Run it before pasting new rules into the console. It needs Java and Node.

1. Download the emulator once

   ```sh
   npx firebase-tools setup:emulators:firestore
   ```

2. Start it and leave it running

   ```sh
   java -jar ~/.cache/firebase/emulators/cloud-firestore-emulator-*.jar --host 127.0.0.1 --port 8787
   ```

3. Run the checks in another terminal

   ```sh
   node tests/rules.test.mjs
   ```

## Notes

- **The rules are the real protection.** The buttons on the page only show what a user may do. What they can actually do is checked on the server by `firestore.rules`: members can only post photos as themselves and only as pending, no more than 40 each, only the admin can approve, a like is one document per person so it cannot be doubled, and comments are limited to 500 characters.
- **Photos live in the database.** Firebase Storage needs a paid plan, so the browser shrinks each photo and stores it as text in a Firestore document, under 1 MB. The feed loads small previews from `photos`, and the full photo from `photoFull` only when someone opens it.
- **What the admin sees is what gets published.** On approval the admin's browser redraws the photo on a canvas and makes the preview from it. That removes EXIF data such as the GPS location, even if a photo was sent to the database past the site.
- **Only known addresses.** `vercel.json` sends a Content-Security-Policy that lists every outside address the site may load from. A new library or service has to be added there, or the browser will block it.
- **Found as "Esco PortoTrip", without the class photos.** The home page can appear in Google. The photos, names and comments on it load only after someone scrolls, which search robots do not do, and the album page is hidden with `noindex`.
- **Text from people stays text.** Names and comments are written to the page with `textContent`, never `innerHTML`, so a comment cannot run a script.
- **Privacy.** No analytics and no Google Fonts. A privacy page explains what is stored and promises to delete accounts and photos when the class project ends.
- **Photos.** Credits for the city photos are at the bottom of the home page.
