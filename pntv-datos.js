/* PeronegroTV · me gusta, reproducciones y ranking (Firebase, plan gratis).
   Todos los contadores viven en un solo documento (stats/contadores),
   así cada visita gasta una sola lectura. Si Firebase falla, la web sigue andando. */

import { initializeApp } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js";
import { getAuth, signInAnonymously } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js";
import {
  getFirestore, doc, getDoc, writeBatch, increment,
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";

const app = initializeApp({
  apiKey: "AIzaSyCSiXWVqoUYbcmtW12HyCy99cY59uOLO5c",
  authDomain: "perotv-d20d9.firebaseapp.com",
  projectId: "perotv-d20d9",
  storageBucket: "perotv-d20d9.firebasestorage.app",
  messagingSenderId: "883571889926",
  appId: "1:883571889926:web:78ea800d757390bd01b087",
});
const auth = getAuth(app);
const db = getFirestore(app);
const refContadores = doc(db, "stats", "contadores");

// "videos/video05.mp4" → "video05"
export const idDe = (archivo) => archivo.split("/").pop().replace(/\.mp4$/i, "");

/* ---------- Usuario anónimo (uno por navegador) ---------- */
let usuario = null;
function entrar() {
  if (!usuario) usuario = signInAnonymously(auth).then((c) => c.user);
  return usuario;
}

/* ---------- Contadores ---------- */
let cache = null;
let leidoEn = 0;

// Devuelve { video05: { likes, plays }, ... }. Reusa lo leído por `maxEdad` ms.
export async function contadores(maxEdad = 10 * 60 * 1000) {
  if (cache && Date.now() - leidoEn < maxEdad) return cache;
  const snap = await getDoc(refContadores);
  const d = snap.exists() ? snap.data() : {};
  const res = {};
  for (const [k, v] of Object.entries(d)) {
    const m = k.match(/^([pl])_(video\d+)$/);
    if (!m) continue;
    res[m[2]] ??= { likes: 0, plays: 0 };
    res[m[2]][m[1] === "l" ? "likes" : "plays"] = Number(v) || 0;
  }
  cache = res;
  leidoEn = Date.now();
  return res;
}

export const datosDe = (id) => (cache && cache[id]) || { likes: 0, plays: 0 };

function sumarLocal(id, campo) {
  if (!cache) return;
  cache[id] ??= { likes: 0, plays: 0 };
  cache[id][campo]++;
}

/* ---------- Me gusta: uno por navegador y por tema ---------- */
const CLAVE_LIKES = "pntv-likes";
const misLikes = () => new Set(JSON.parse(localStorage.getItem(CLAVE_LIKES) || "[]"));
export const yaMeGusta = (id) => misLikes().has(id);

export async function meGusta(id) {
  if (yaMeGusta(id)) return false;
  const marcar = () => {
    const s = misLikes(); s.add(id);
    localStorage.setItem(CLAVE_LIKES, JSON.stringify([...s]));
  };
  const u = await entrar();
  const lote = writeBatch(db);
  lote.set(doc(db, "likes", `${u.uid}_${id}`), { video: id });
  lote.set(refContadores, { [`l_${id}`]: increment(1), ultimo: `l_${id}` }, { merge: true });
  try {
    await lote.commit();
  } catch (e) {
    // Si ya lo había likeado antes (por ejemplo, se borró el localStorage), lo damos por hecho
    if (e.code === "permission-denied") { marcar(); return false; }
    throw e;
  }
  marcar();
  sumarLocal(id, "likes");
  return true;
}

/* ---------- Reproducciones ---------- */
export async function reproduccion(id) {
  await entrar();
  const lote = writeBatch(db);
  lote.set(refContadores, { [`p_${id}`]: increment(1), ultimo: `p_${id}` }, { merge: true });
  await lote.commit();
  sumarLocal(id, "plays");
}

/* ---------- Ranking ---------- */
// Puntaje: cada me gusta vale 5 reproducciones
export const puntos = (d) => d.likes * 5 + d.plays;

/* ---------- Botón "❤ ME GUSTA" reutilizable ----------
   Marcado: <button class="megusta"><span class="corazon">❤</span> <span class="txt">ME GUSTA</span> <b class="n"></b></button> */
export async function pintarBoton(btn, id) {
  btn.dataset.id = id;
  const ya = yaMeGusta(id);
  btn.classList.toggle("ya", ya);
  btn.querySelector(".txt").textContent = ya ? "TE GUSTA" : "ME GUSTA";
  try { await contadores(); } catch (e) { console.warn("Contadores:", e); }
  if (btn.dataset.id !== id) return; // cambió de tema mientras leía
  const n = datosDe(id).likes;
  btn.querySelector(".n").textContent = n ? String(n) : "";
}

export function conectarBoton(btn, alGustar) {
  btn.addEventListener("click", async (e) => {
    e.stopPropagation();
    const id = btn.dataset.id;
    if (!id || yaMeGusta(id)) return;
    btn.classList.add("ya");
    btn.classList.remove("latido"); void btn.offsetWidth; btn.classList.add("latido");
    btn.querySelector(".txt").textContent = "TE GUSTA";
    try {
      await meGusta(id);
    } catch (err) {
      console.warn("No se pudo guardar el me gusta:", err);
      btn.classList.remove("ya");
      btn.querySelector(".txt").textContent = "ME GUSTA";
      return;
    }
    await pintarBoton(btn, id);
    alGustar?.(id);
  });
}
