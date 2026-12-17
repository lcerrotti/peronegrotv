/* PeronegroTV · canal sincronizado sin servidor.
   Todos ven lo mismo: la posición en la programación sale de la hora actual. */

const CONFIG = {
  bannerDesde: 1,        // segundo en que aparece el banner
  bannerHasta: 9,        // segundo en que se va
  finalMin: 6,           // el modo "a continuación" dura entre finalMin…
  finalMax: 15,          // …y finalMax segundos, según lo largo del video
  cantidadProximos: 5,   // cuántos temas mostrar en la lista
  duracionEstatica: 700, // ms de estática entre videos
};

const $ = (s) => document.querySelector(s);
const video = $("#video");
const banner = $("#banner");
const lista = $("#lista-proximos");

let programacion = [];   // [{...datos, duracion, inicio}]
let total = 0;
let actual = -1;
let cambiando = false;

/* ---------- Carga de la programación ---------- */

function leerDuracion(src) {
  return new Promise((ok) => {
    const v = document.createElement("video");
    v.preload = "metadata";
    v.muted = true;
    const fin = (d) => { v.removeAttribute("src"); v.load(); ok(d); };
    v.onloadedmetadata = () => fin(isFinite(v.duration) ? v.duration : 0);
    v.onerror = () => fin(0);
    setTimeout(() => fin(0), 20000);
    v.src = src;
  });
}

async function cargar() {
  const estado = $("#estado-carga");
  const datos = await fetch("videos.json", { cache: "no-store" }).then((r) => r.json());
  const duraciones = await Promise.all(
    datos.map((d) => (d.duracion ? Promise.resolve(Number(d.duracion)) : leerDuracion(d.archivo)))
  );
  let inicio = 0;
  datos.forEach((d, i) => {
    if (duraciones[i] > 0) {
      programacion.push({ ...d, duracion: duraciones[i], inicio });
      inicio += duraciones[i];
    } else {
      console.warn("No se pudo leer el video:", d.archivo);
    }
  });
  total = inicio;
  if (!programacion.length) throw new Error("No hay videos que se puedan reproducir");
  estado.textContent = `${programacion.length} videos en la grilla · ${formatoDuracion(total)} de loop`;
}

/* ---------- Dónde estamos según el reloj ---------- */

function posicionAhora() {
  const t = (Date.now() / 1000) % total;
  for (let i = 0; i < programacion.length; i++) {
    const p = programacion[i];
    if (t < p.inicio + p.duracion) return { i, offset: t - p.inicio };
  }
  return { i: 0, offset: 0 };
}

/* ---------- Reproducción ---------- */

async function sintonizar() {
  let { i, offset } = posicionAhora();
  // Si recién terminó este mismo video, pasamos al siguiente
  if (i === actual && programacion[i].duracion - offset < 1.5) {
    i = (i + 1) % programacion.length;
    offset = 0;
  }
  const p = programacion[i];
  if (i !== actual || !video.src) {
    actual = i;
    video.src = p.archivo;
    await new Promise((ok) => {
      if (video.readyState >= 1) return ok();
      video.addEventListener("loadedmetadata", ok, { once: true });
    });
    mostrarCreditos(p);
    pintarLike(p);
    armarProximos(i);
  }
  video.currentTime = Math.max(0, offset);
  try { await video.play(); } catch (e) { console.warn(e); }
}

async function cambiar() {
  if (cambiando) return;
  cambiando = true;
  estatica(true);
  document.body.classList.remove("final");
  banner.classList.remove("on");
  await esperar(CONFIG.duracionEstatica);
  await sintonizar();
  estatica(false);
  cambiando = false;
}

// Corrige si alguien se desfasa (pestaña en segundo plano, buffering, etc.)
function chequearSincro() {
  if (cambiando || video.paused && video.ended) return;
  const { i, offset } = posicionAhora();
  if (i !== actual) {
    if (programacion[actual] && programacion[actual].duracion - video.currentTime > 2) cambiar();
    return;
  }
  if (Math.abs(video.currentTime - offset) > 3) video.currentTime = offset;
}

/* ---------- Banner y "a continuación" ---------- */

function mostrarCreditos(p) {
  banner.querySelector(".b-artista").textContent = p.artista || "";
  banner.querySelector(".b-cancion").textContent = p.cancion || "";
  banner.querySelector(".b-album").textContent = [p.album, p.anio && `(${p.anio})`].filter(Boolean).join(" ");
  banner.querySelector(".b-sello").textContent = p.sello || "";
  banner.querySelector(".b-director").textContent = p.director || "";
  banner.querySelectorAll("div").forEach((d) => (d.style.display = d.textContent ? "" : "none"));
}

function armarProximos(i) {
  lista.innerHTML = "";
  const n = Math.min(CONFIG.cantidadProximos, Math.max(programacion.length - 1, 1));
  const cur = programacion[i];
  const restanteActual = cur.duracion - posicionAhora().offset;
  let falta = Math.max(0, restanteActual);
  for (let k = 1; k <= n; k++) {
    const p = programacion[(i + k) % programacion.length];
    const hora = new Date(Date.now() + falta * 1000);
    const li = document.createElement("li");
    li.style.transitionDelay = `${0.6 + k * 0.1}s`;
    li.innerHTML = `<span class="num">${k}</span>
      <span class="tema"></span>
      <span class="quien"></span>`;
    li.querySelector(".tema").textContent = p.cancion || p.archivo;
    li.querySelector(".quien").innerHTML = "";
    li.querySelector(".quien").append(p.artista || "", " ");
    const cuando = document.createElement("span");
    cuando.className = "cuando";
    cuando.textContent = `· ${hora.toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" })}`;
    li.querySelector(".quien").append(cuando);
    lista.append(li);
    falta += p.duracion;
  }
}

function cuadro() {
  const p = programacion[actual];
  if (p && !cambiando) {
    const t = video.currentTime;
    const resta = p.duracion - t;
    const largoFinal = Math.min(CONFIG.finalMax, Math.max(CONFIG.finalMin, p.duracion * 0.25));
    const enFinal = resta <= largoFinal && p.duracion > largoFinal * 2;
    const enBanner = !enFinal && t >= CONFIG.bannerDesde && t <= CONFIG.bannerHasta;

    if (enFinal && !document.body.classList.contains("final")) armarProximos(actual);
    document.body.classList.toggle("final", enFinal);
    banner.classList.toggle("on", enBanner);
  }
  requestAnimationFrame(cuadro);
}

/* ---------- Me gusta del tema que está sonando ---------- */

const btnLike = $("#megusta");
const modDatos = import("./pntv-datos.js")
  .then((D) => { D.conectarBoton(btnLike); return D; })
  .catch((e) => { console.warn("Sin me gusta:", e); return null; });

async function pintarLike(p) {
  const D = await modDatos;
  if (!D) return;
  btnLike.hidden = false;
  D.pintarBoton(btnLike, D.idDe(p.archivo));
}

/* ---------- Estática de TV ---------- */

const lienzo = $("#estatica");
const ctx = lienzo.getContext("2d");
let ruidoActivo = false;
function estatica(on) {
  ruidoActivo = on;
  lienzo.classList.toggle("on", on);
  if (on) ruido();
}
function ruido() {
  if (!ruidoActivo) return;
  const w = (lienzo.width = 320), h = (lienzo.height = 180);
  const img = ctx.createImageData(w, h);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = Math.random() * 255;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
    img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  requestAnimationFrame(ruido);
}

/* ---------- Reloj ---------- */

function reloj() {
  $("#hora").textContent = new Date().toLocaleTimeString("es-AR", {
    hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
  });
}

/* ---------- Utilidades ---------- */

const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
function formatoDuracion(s) {
  const m = Math.floor(s / 60), r = Math.round(s % 60);
  return `${m}:${String(r).padStart(2, "0")}`;
}

/* ---------- Arranque ---------- */

const boton = $("#sintonizar");
boton.disabled = true;

// Modo para transmitir con OBS: .../peronegrotv/?vivo arranca solo, sin la pantalla de entrada
const MODO_VIVO = new URLSearchParams(location.search).has("vivo");
if (MODO_VIVO) document.body.classList.add("modo-vivo");

// Historial personal para el Wrapped (no cuenta la tele que se transmite por OBS)
if (!MODO_VIVO && window.PNTVHistorial) {
  PNTVHistorial.seguir(video, () => programacion[actual] && programacion[actual].archivo.split("/").pop().replace(/\.mp4$/i, ""));
}

cargar()
  .then(() => { boton.disabled = false; if (MODO_VIVO) boton.click(); })
  .catch((e) => { $("#estado-carga").textContent = "Error: " + e.message; console.error(e); });

boton.addEventListener("click", async () => {
  $("#entrada").hidden = true;
  $("#entrada").style.display = "none";
  $("#tv").hidden = false;
  estatica(true);
  await esperar(500);
  await sintonizar();
  estatica(false);
  requestAnimationFrame(cuadro);
  setInterval(chequearSincro, 5000);
});

video.addEventListener("ended", cambiar);
video.addEventListener("error", () => setTimeout(cambiar, 1000));
document.addEventListener("visibilitychange", () => { if (!document.hidden && actual >= 0) chequearSincro(); });

// F = pantalla completa · M = silenciar · doble clic = pantalla completa
function pantallaCompleta() {
  if (document.fullscreenElement) document.exitFullscreen();
  else document.documentElement.requestFullscreen?.();
}
document.addEventListener("keydown", (e) => {
  if (e.key === "f" || e.key === "F") pantallaCompleta();
  if (e.key === "m" || e.key === "M") video.muted = !video.muted;
});
$("#tv").addEventListener("dblclick", pantallaCompleta);

reloj();
setInterval(reloj, 1000);
