/* PeronegroTV · Los 40 de PNTV */

const $ = (s) => document.querySelector(s);
const TOPE = 40;
const CLAVE_PREVIO = "pntv-ranking-previo";
const miniatura = (archivo) => "assets/miniaturas/" + archivo.split("/").pop().replace(/\.mp4$/i, ".jpg");

function aviso(texto) {
  $("#aviso").textContent = texto;
  $("#aviso").hidden = !texto;
}

async function armar() {
  const canciones = await fetch("videos.json", { cache: "no-store" }).then((r) => r.json());
  let D = null;
  try {
    D = await import("./pntv-datos.js");
    // Si Firebase tarda demasiado, mostramos el ranking igual
    await Promise.race([
      D.contadores(0),
      new Promise((_, no) => setTimeout(() => no(new Error("Firebase tarda demasiado")), 6000)),
    ]);
  } catch (e) {
    console.warn(e);
    aviso("No se pudo cargar el ranking. Probá de nuevo en un rato.");
    if (!D) return;
  }

  const filas = canciones.map((c, orden) => {
    const id = D.idDe(c.archivo);
    const d = D.datosDe(id);
    return { c, id, orden, ...d, pts: D.puntos(d) };
  });
  filas.sort((a, b) => b.pts - a.pts || b.likes - a.likes || a.orden - b.orden);

  if (!filas.some((f) => f.pts > 0)) aviso("¡Todavía no hay votos! Dale ❤ a tus temas favoritos.");

  const previo = JSON.parse(localStorage.getItem(CLAVE_PREVIO) || "null");
  const ahora = {};
  const ol = $("#ranking");
  ol.innerHTML = "";

  filas.slice(0, TOPE).forEach((f, k) => {
    const pos = k + 1;
    ahora[f.id] = pos;
    let mov = "", clase = "igual";
    if (previo) {
      const antes = previo[f.id];
      if (!antes) { mov = "NUEVO"; clase = "nuevo"; }
      else if (antes > pos) { mov = `▲${antes - pos}`; clase = "sube"; }
      else if (antes < pos) { mov = `▼${pos - antes}`; clase = "baja"; }
      else mov = "=";
    }

    const li = document.createElement("li");
    li.className = pos === 1 ? "fila uno" : "fila";
    li.dataset.id = f.id;
    li.style.animationDelay = `${Math.min(k, 20) * 0.04}s`;
    li.innerHTML = `
      <span class="pos">${pos}</span>
      <span class="mov ${clase}">${mov}</span>
      <a class="mini" title="Escuchar"><img loading="lazy" alt=""><span class="play">▶</span></a>
      <div class="datos">
        <div class="cancion"></div>
        <div class="artista"></div>
      </div>
      <div class="numeros">
        <button class="megusta"><span class="corazon">❤</span> <span class="txt">ME GUSTA</span> <b class="n"></b></button>
        <span class="plays">▶ ${f.plays}</span>
        <span class="pts">${f.pts} PTS</span>
      </div>`;
    li.querySelector(".mini").href = `canciones.html#${f.id}`;
    prepararHover(li.querySelector(".mini"), f, pos);
    li.querySelector("img").src = miniatura(f.c.archivo);
    li.querySelector(".cancion").textContent = f.c.cancion;
    li.querySelector(".artista").textContent = f.c.artista;
    const btn = li.querySelector(".megusta");
    D.pintarBoton(btn, f.id);
    D.conectarBoton(btn, (id) => {
      const d = D.datosDe(id);
      li.querySelector(".pts").textContent = `${D.puntos(d)} PTS`;
    });
    ol.append(li);
  });

  localStorage.setItem(CLAVE_PREVIO, JSON.stringify(ahora));
}

/* ---------- Popup al dejar el mouse 2 s sobre un video (solo PC) ---------- */
const ES_PC = matchMedia("(hover: hover) and (pointer: fine)").matches;
const ESPERA_HOVER = 2000;
const tema = $("#tema");
const banner = $("#banner");
let D = null, abierto = null, timerBanner = null;
let escuchado = 0, contado = false, ultimoT = 0;
window.PNTVHistorial?.seguir(tema, () => abierto && abierto.id);

function prepararHover(mini, f, pos) {
  if (!ES_PC) return;
  let timer = null;
  mini.addEventListener("mouseenter", () => {
    mini.classList.add("cargando");
    timer = setTimeout(() => { mini.classList.remove("cargando"); abrir(f, pos); }, ESPERA_HOVER);
  });
  mini.addEventListener("mouseleave", () => {
    clearTimeout(timer);
    mini.classList.remove("cargando");
  });
}

async function abrir(f, pos) {
  D ??= await import("./pntv-datos.js");
  abierto = f;
  const c = f.c;
  banner.querySelector(".b-artista").textContent = c.artista || "";
  banner.querySelector(".b-cancion").textContent = c.cancion || "";
  banner.querySelector(".b-album").textContent = [c.album, c.anio && `(${c.anio})`].filter(Boolean).join(" ");
  banner.querySelector(".b-sello").textContent = c.sello || "";
  banner.querySelector(".b-director").textContent = c.director || "";
  banner.querySelectorAll("div").forEach((d) => (d.style.display = d.textContent ? "" : "none"));
  $("#rep-pos").textContent = `#${pos} EN LOS 40 DE PNTV`;
  D.pintarBoton($("#rep-like"), f.id);
  escuchado = 0; contado = false; ultimoT = 0;

  tema.src = c.archivo;
  tema.muted = false;
  $("#sonido").hidden = true;
  $("#reproductor").hidden = false;
  document.title = `${c.cancion} · PeronegroTV`;
  try {
    await tema.play();
  } catch {
    // El navegador no deja sonar sin un clic previo: arranca muteado y ofrecemos el sonido
    tema.muted = true;
    tema.play().catch(() => {});
    $("#sonido").hidden = false;
  }
  clearTimeout(timerBanner);
  banner.classList.remove("on");
  setTimeout(() => banner.classList.add("on"), 150);
  timerBanner = setTimeout(() => banner.classList.remove("on"), 8000);
}

function cerrar() {
  tema.pause();
  tema.removeAttribute("src"); tema.load();
  banner.classList.remove("on");
  $("#reproductor").hidden = true;
  abierto = null;
  document.title = "Los 40 de PNTV · PeronegroTV";
}

$("#sonido").addEventListener("click", () => { tema.muted = false; $("#sonido").hidden = true; });
tema.addEventListener("volumechange", () => { if (!tema.muted) $("#sonido").hidden = true; });
document.querySelectorAll("[data-cerrar]").forEach((el) => el.addEventListener("click", cerrar));
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && abierto) cerrar(); });
tema.addEventListener("ended", cerrar);

// Me gusta desde el popup: actualiza también la fila del ranking
import("./pntv-datos.js").then((mod) => {
  D = mod;
  D.conectarBoton($("#rep-like"), (id) => {
    const li = document.querySelector(`.fila[data-id="${id}"]`);
    if (!li) return;
    D.pintarBoton(li.querySelector(".megusta"), id);
    li.querySelector(".pts").textContent = `${D.puntos(D.datosDe(id))} PTS`;
  });
});

// Igual que en Nuestras canciones: 30 s escuchados (con sonido) suman una reproducción
tema.addEventListener("timeupdate", () => {
  const t = tema.currentTime, dt = t - ultimoT;
  ultimoT = t;
  if (contado || !abierto || tema.paused || tema.muted || dt <= 0 || dt > 1.5) return;
  escuchado += dt;
  if (escuchado >= 30) {
    contado = true;
    const f = abierto;
    D.reproduccion(f.id).then(() => {
      const li = document.querySelector(`.fila[data-id="${f.id}"]`);
      if (!li) return;
      const d = D.datosDe(f.id);
      li.querySelector(".plays").textContent = `▶ ${d.plays}`;
      li.querySelector(".pts").textContent = `${D.puntos(d)} PTS`;
    }).catch((e) => console.warn("No se pudo contar:", e));
  }
});

armar();
