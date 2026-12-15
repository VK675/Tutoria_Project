// Import the functions you need from the SDKs you need
import { initializeApp } from "https://www.gstatic.com/firebasejs/13.2.0/firebase-app.js";
// TODO: Add SDKs for Firebase products that you want to use
// https://firebase.google.com/docs/web/setup#available-libraries
import {
  browserLocalPersistence,
  indexedDBLocalPersistence,
  initializeAuth,
} from "https://www.gstatic.com/firebasejs/13.2.0/firebase-auth.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/13.2.0/firebase-firestore.js";
// Your web app's Firebase configuration
// For Firebase JS SDK v7.20.0 and later, measurementId is optional
const firebaseConfig = {
  apiKey: "AIzaSyBW8YpTvGMg4T_KmWpDrI4wLMKaPYrEbZE",
  authDomain: "porto-trip-2fc73.firebaseapp.com",
  projectId: "porto-trip-2fc73",
  storageBucket: "porto-trip-2fc73.firebasestorage.app",
  messagingSenderId: "453483836837",
  appId: "1:453483836837:web:e5758b40372646f47da44c",
  measurementId: "G-81CT9580VR"
};

// Initialize Firebases
const app = initializeApp(firebaseConfig);

// initializeAuth вместо getAuth: на телефоне getAuth загружает чужие скрипты и скрытое окно
// для входа через Google, а у нас вход только по паролю. persistence — где помнить вошедшего.
export const auth = initializeAuth(app, {
  persistence: [indexedDBLocalPersistence, browserLocalPersistence],
});
export const db = getFirestore(app);
console.log("Firebase OK", app.name);

