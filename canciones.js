/* PeronegroTV · Nuestras canciones */

// Presentaciones principales (videos promocionales)
const PROMOS = [
  { titulo: "PRESENTACIÓN 1", archivo: "videos/promo1.mp4", poster: "assets/miniaturas/promo1.jpg" },
  { titulo: "PRESENTACIÓN 2", archivo: "videos/promo2.mp4", poster: "assets/miniaturas/promo2.jpg" },
  { titulo: "PRESENTACIÓN 3", archivo: "videos/promo3.mp4", poster: "assets/miniaturas/promo3.jpg" },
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
        <div class="info">
          <div class="cancion"></div>
          <div class="artista"></div>
          <div class="album"></div>
        </div>
      </button>`;
    li.querySelector("img").src = miniatura(c.archivo);
    li.querySelector(".cancion").textContent = c.cancion;
    li.querySelector(".artista").textContent = c.artista;
    li.querySelector(".album").textContent = [c.album, c.anio && `(${c.anio})`].filter(Boolean).join(" ");
    li.querySelector("button").addEventListener("click", () => abrir(i));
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
}

function cerrar() {
  tema.pause();
  tema.removeAttribute("src"); tema.load();
  banner.classList.remove("on");
  $("#reproductor").hidden = true;
  document.title = "Nuestras canciones · PeronegroTV";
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

fetch("videos.json", { cache: "no-store" })
  .then((r) => r.json())
  .then((datos) => { canciones = datos; armarGrilla(); });
