/* PeronegroTV · Nuestras canciones */

// Presentaciones principales (videos promocionales)
const PROMOS = [
  { titulo: "PRESENTACIÓN 1", archivo: "videos/promo1.mp4", poster: "assets/miniaturas/promo1.jpg" },
  { titulo: "PRESENTACIÓN 2", archivo: "videos/promo2.mp4", poster: "assets/miniaturas/promo2.jpg" },
  { titulo: "PRESENTACIÓN 3", archivo: "videos/promo3.mp4", poster: "assets/miniaturas/promo3.jpg" },
  { titulo: "LOS 40 DE PNTV", archivo: "videos/promo4.mp4", poster: "assets/miniaturas/promo4.jpg" },
];

const $ = (s) => document.querySelector(s);
const promo = $("#promo");
const tema = $("#tema");
const banner = $("#banner");
let canciones = [];
let actual = -1;
let timerBanner = null;

/* ---------- Promos ---------- */
function elegirPromo(i, reproducir = false) {
  const p = PROMOS[i];
  promo.src = p.archivo;
  promo.poster = p.poster;
  document.querySelectorAll("#pestanas button").forEach((b, k) => b.classList.toggle("on", k === i));
  if (reproducir) promo.play().catch(() => {});
}
PROMOS.forEach((p, i) => {
  const b = document.createElement("button");
  b.className = "sticker";
  b.textContent = `▶ ${p.titulo}`;
  b.addEventListener("click", () => elegirPromo(i, true));
  $("#pestanas").append(b);
});
elegirPromo(0);
// Al terminar una promo pasa a la otra
promo.addEventListener("ended", () => {
  const i = PROMOS.findIndex((p) => promo.src.endsWith(p.archivo));
  if (i < PROMOS.length - 1) elegirPromo(i + 1, true);
});

/* ---------- Grilla ---------- */
const miniatura = (archivo) => "assets/miniaturas/" + archivo.split("/").pop().replace(/\.mp4$/, ".jpg");
const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;

function armarGrilla() {
  const ol = $("#grilla");
  canciones.forEach((c, i) => {
    const li = document.createElement("li");
    li.innerHTML = `
      <button class="tarjeta">
        <img loading="lazy" alt="">
        <span class="num">${String(i + 1).padStart(2, "0")}</span>
        <span class="dur" hidden></span>
        <span class="play">▶</span>
        <span class="stats" hidden></span>
        <div class="info">
          <div class="cancion"></div>
          <div class="artista"></div>
          <div class="album"></div>
        </div>
      </button>
      <button class="corazon" aria-label="Me gusta" hidden>
        <svg viewBox="0 0 100 92" aria-hidden="true"><path d="M50 88C22 68 5 52 5 30 5 14 17 4 31 4c9 0 15 5 19 12 4-7 10-12 19-12 14 0 26 10 26 26 0 22-17 38-45 58z"/></svg>
        <span class="cor-txt">ME<br>GUSTA</span>
      </button>`;
    li.querySelector("img").src = miniatura(c.archivo);
    li.querySelector(".cancion").textContent = c.cancion;
    li.querySelector(".artista").textContent = c.artista;
    li.querySelector(".album").textContent = [c.album, c.anio && `(${c.anio})`].filter(Boolean).join(" ");
    li.querySelector("button").addEventListener("click", () => abrir(i));
    li.dataset.id = idDe(c.archivo);
    ol.append(li);
    // Duración, sin bajar el video entero
    const v = document.createElement("video");
    v.preload = "metadata";
    v.onloadedmetadata = () => {
      const d = li.querySelector(".dur");
      d.textContent = mmss(v.duration); d.hidden = false;
      v.removeAttribute("src"); v.load();
    };
    v.src = c.archivo;
  });
}

/* ---------- Reproductor ---------- */
function creditos(c) {
  banner.querySelector(".b-artista").textContent = c.artista || "";
  banner.querySelector(".b-cancion").textContent = c.cancion || "";
  banner.querySelector(".b-album").textContent = [c.album, c.anio && `(${c.anio})`].filter(Boolean).join(" ");
  banner.querySelector(".b-sello").textContent = c.sello || "";
  banner.querySelector(".b-director").textContent = c.director || "";
  banner.querySelectorAll("div").forEach((d) => (d.style.display = d.textContent ? "" : "none"));
}

function lanzarBanner() {
  clearTimeout(timerBanner);
  banner.classList.remove("on");
  void banner.offsetWidth;
  setTimeout(() => banner.classList.add("on"), 150);
  timerBanner = setTimeout(() => banner.classList.remove("on"), 8000);
}

function abrir(i) {
  actual = (i + canciones.length) % canciones.length;
  const c = canciones[actual];
  promo.pause();
  creditos(c);
  tema.src = c.archivo;
  $("#rep-num").textContent = `${actual + 1} / ${canciones.length}`;
  $("#reproductor").hidden = false;
  document.title = `${c.cancion} · PeronegroTV`;
  tema.play().catch(() => {});
  lanzarBanner();
  escuchado = 0; contado = false; ultimoT = 0;
  modDatos.then((D) => D && D.pintarBoton($("#rep-like"), idDe(c.archivo)));
  history.replaceState(null, "", "#" + idDe(c.archivo));
}

function cerrar() {
  tema.pause();
  tema.removeAttribute("src"); tema.load();
  banner.classList.remove("on");
  $("#reproductor").hidden = true;
  document.title = "Nuestras canciones · PeronegroTV";
  history.replaceState(null, "", location.pathname);
}

document.querySelectorAll("[data-cerrar]").forEach((el) => el.addEventListener("click", cerrar));
$("#anterior").addEventListener("click", () => abrir(actual - 1));
$("#siguiente").addEventListener("click", () => abrir(actual + 1));
tema.addEventListener("ended", () => abrir(actual + 1));
document.addEventListener("keydown", (e) => {
  if ($("#reproductor").hidden) return;
  if (e.key === "Escape") cerrar();
  if (e.key === "ArrowRight" && e.shiftKey) abrir(actual + 1);
  if (e.key === "ArrowLeft" && e.shiftKey) abrir(actual - 1);
});

/* ---------- Me gusta y reproducciones ---------- */
window.PNTVHistorial?.seguir(tema, () => canciones[actual] && idDe(canciones[actual].archivo));
const idDe = (archivo) => archivo.split("/").pop().replace(/\.mp4$/i, "");
const modDatos = import("./pntv-datos.js")
  .then((D) => { D.conectarBoton($("#rep-like"), alGustar); return D; })
  .catch((e) => { console.warn("Sin me gusta:", e); $("#rep-like").hidden = true; return null; });

// Cuenta una reproducción cuando el tema suma 30 s escuchados (no vale adelantar)
const SEGUNDOS_PARA_CONTAR = 30;
let escuchado = 0, contado = false, ultimoT = 0;
tema.addEventListener("timeupdate", () => {
  const t = tema.currentTime, dt = t - ultimoT;
  ultimoT = t;
  if (contado || tema.paused || dt <= 0 || dt > 1.5) return;
  escuchado += dt;
  if (escuchado >= SEGUNDOS_PARA_CONTAR) {
    contado = true;
    const c = canciones[actual];
    modDatos.then((D) => D && D.reproduccion(idDe(c.archivo)).then(() => pintarStats(idDe(c.archivo))))
      .catch((e) => console.warn("No se pudo contar:", e));
  }
});

// Corazón grande de cada tarjeta
async function prepararCorazones() {
  const D = await modDatos;
  if (!D) return;
  document.querySelectorAll("#grilla li").forEach((li) => {
    const cor = li.querySelector(".corazon");
    const id = li.dataset.id;
    const pintar = () => {
      const ya = D.yaMeGusta(id);
      cor.classList.toggle("ya", ya);
      cor.querySelector(".cor-txt").innerHTML = ya ? "TE<br>GUSTA" : "ME<br>GUSTA";
      cor.setAttribute("aria-label", ya ? "Te gusta" : "Me gusta");
    };
    pintar();
    cor.hidden = false;
    cor.addEventListener("click", async (e) => {
      e.stopPropagation();
      if (D.yaMeGusta(id)) return;
      cor.classList.add("ya", "pum");
      cor.addEventListener("animationend", () => cor.classList.remove("pum"), { once: true });
      try { await D.meGusta(id); } catch (err) { console.warn(err); }
      pintar();
      alGustar(id);
    });
  });
}

// Mantiene sincronizados el corazón de la tarjeta, el botón del reproductor y los números
function alGustar(id) {
  pintarStats(id);
  const li = document.querySelector(`#grilla li[data-id="${id}"]`);
  modDatos.then((D) => {
    if (!D) return;
    if (li) {
      const cor = li.querySelector(".corazon");
      cor.classList.toggle("ya", D.yaMeGusta(id));
      cor.querySelector(".cor-txt").innerHTML = D.yaMeGusta(id) ? "TE<br>GUSTA" : "ME<br>GUSTA";
    }
    const rep = $("#rep-like");
    if (rep.dataset.id === id) D.pintarBoton(rep, id);
  });
}

// "❤ 12 · ▶ 340" en cada tarjeta
async function pintarStats(soloId) {
  const D = await modDatos;
  if (!D) return;
  try { await D.contadores(); } catch (e) { return console.warn(e); }
  document.querySelectorAll("#grilla li").forEach((li) => {
    if (soloId && li.dataset.id !== soloId) return;
    const d = D.datosDe(li.dataset.id), s = li.querySelector(".stats");
    s.textContent = `❤ ${d.likes} · ▶ ${d.plays}`;
    s.hidden = false;
  });
}

fetch("videos.json", { cache: "no-store" })
  .then((r) => r.json())
  .then((datos) => {
    canciones = datos;
    armarGrilla();
    prepararCorazones();
    pintarStats();
    // canciones.html#video05 abre ese tema directamente (lo usa el ranking)
    const i = canciones.findIndex((c) => "#" + idDe(c.archivo) === location.hash);
    if (i >= 0) abrir(i);
  });
