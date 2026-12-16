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

armar();
