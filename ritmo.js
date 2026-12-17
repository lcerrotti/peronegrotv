/* PeronegroTV · Santy Hero (juego de ritmo)
   Las notas de cada tema salen de notas/videoNN.json (las arma herramientas/generar_notas.py).
   El reloj del juego es el propio video, así las notas siempre van en sincronía con el sonido. */

const $ = (s) => document.querySelector(s);
const juego = $("#juego"), vid = $("#vid"), lienzo = $("#pista"), ctx = lienzo.getContext("2d");

const CARRILES = 4;
const TECLAS = { d: 0, f: 1, j: 2, k: 3 };
const COLORES = ["#ffb21c", "#ff3fd2", "#0091d5", "#5bdc3c"];
const LLEGADA = { facil: 2.0, normal: 1.6, dificil: 1.25 }; // segundos que tarda una nota en bajar
const VENTANAS = [  // [margen en s, texto, puntos, color]
  [0.06, "¡PERFECTO!", 300, "#ffb21c"],
  [0.11, "¡PIOLA!", 200, "#5bdc3c"],
  [0.165, "BIEN", 100, "#ffffff"],
];
const NOTAS_FINALES = [ // [mínimo %, nota, frase]
  [95, "S", "¡SUPERAVITARIO DEL RITMO!"],
  [85, "A", "¡PIOLADOR PROFESIONAL!"],
  [70, "B", "VAS BIEN, SEGUÍ PIOLANDO"],
  [50, "C", "TE FALTA AJUSTE"],
  [0, "D", "KUKA DEL RITMO"],
];
const NOMBRE_DIF = { facil: "FÁCIL", normal: "NORMAL", dificil: "DIFÍCIL" };

const mmss = (s) => (isFinite(s) ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}` : "0:00");
const idDe = (archivo) => archivo.split("/").pop().replace(/\.mp4$/i, "");
const miniatura = (archivo) => "assets/miniaturas/" + idDe(archivo) + ".jpg";

/* ---------- Estado ---------- */
let catalogo = [], disponibles = [];
let dificultad = localStorage.getItem("pntv-ritmo-dif") || "normal";
let ajuste = Number(localStorage.getItem("pntv-ritmo-ajuste") || 0); // ms, por si el audio llega tarde
let partida = null;   // { tema, notas:[{t,c,estado}], ... }
let jugando = false, pausado = false;
const apretado = [false, false, false, false];
const efectos = [];   // destellos y palabras

const records = () => JSON.parse(localStorage.getItem("pntv-ritmo-records") || "{}");

/* ---------- Menú ---------- */
function pintarDificultad() {
  document.querySelectorAll("#dificultad button").forEach((b) => b.classList.toggle("on", b.dataset.dif === dificultad));
  document.querySelectorAll(".tema").forEach((b) => {
    const r = records()[`${b.dataset.id}_${dificultad}`];
    const el = b.querySelector(".record");
    el.textContent = r ? `RÉCORD ${r.toLocaleString("es-AR")}` : "SIN RÉCORD";
  });
}
document.querySelectorAll("#dificultad button").forEach((b) =>
  b.addEventListener("click", () => {
    dificultad = b.dataset.dif;
    localStorage.setItem("pntv-ritmo-dif", dificultad);
    pintarDificultad();
  }));

async function armarMenu() {
  const [cat, lista] = await Promise.all([
    fetch("videos.json", { cache: "no-store" }).then((r) => r.json()),
    fetch("notas/lista.json", { cache: "no-store" }).then((r) => r.json()),
  ]);
  catalogo = cat;
  disponibles = lista.map((id) => catalogo.find((c) => idDe(c.archivo) === id)).filter(Boolean);
  const ol = $("#temas");
  disponibles.forEach((c) => {
    const li = document.createElement("li");
    li.innerHTML = `<button class="tema"><img alt=""><span class="jugar">▶ JUGAR</span>
      <div class="info"><div class="cancion"></div><div class="artista"></div>
      <div class="datos"><span class="bpm"></span><span class="record"></span></div></div></button>`;
    const b = li.querySelector("button");
    b.dataset.id = idDe(c.archivo);
    li.querySelector("img").src = miniatura(c.archivo);
    li.querySelector(".cancion").textContent = c.cancion;
    li.querySelector(".artista").textContent = c.artista;
    b.addEventListener("click", () => empezar(c));
    ol.append(li);
  });
  pintarDificultad();
}

/* ---------- Pantalla completa ---------- */
async function pantallaCompleta() {
  try {
    if (juego.requestFullscreen) await juego.requestFullscreen({ navigationUI: "hide" });
    else if (juego.webkitRequestFullscreen) juego.webkitRequestFullscreen();
  } catch (e) { /* iPhone no deja: igual ocupa toda la pantalla */ }
}
function salirPantallaCompleta() {
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  else if (document.webkitFullscreenElement) document.webkitExitFullscreen?.();
}
const enPantallaCompleta = () => !!(document.fullscreenElement || document.webkitFullscreenElement);

/* ---------- Partida ---------- */
async function empezar(tema) {
  const id = idDe(tema.archivo);
  document.body.classList.add("jugando");
  juego.hidden = false;
  pantallaCompleta();               // tiene que ir pegado al toque del usuario
  ocultarCapas();
  cartel("CARGANDO…", true);
  const datos = await fetch(`notas/${id}.json`, { cache: "no-cache" }).then((r) => r.json());
  partida = {
    tema, id,
    llegada: LLEGADA[dificultad],
    notas: datos.dificultades[dificultad].map(([t, c]) => ({ t, c, estado: 0 })), // 0 pendiente, 1 acertada, 2 errada
    puntos: 0, combo: 0, comboMax: 0, conteo: [0, 0, 0, 0], // perfecto, piola, bien, errada
  };
  medir();
  if (vid.dataset.src !== tema.archivo) {
    vid.src = tema.archivo;
    vid.dataset.src = tema.archivo;
  }
  vid.currentTime = 0;
  vid.pause();
  await new Promise((ok) => {
    if (vid.readyState >= 3) return ok();
    vid.addEventListener("canplay", ok, { once: true });
  });
  await cuentaRegresiva();
  jugando = true; pausado = false;
  reloj.reiniciar();
  try { await vid.play(); } catch (e) { console.warn(e); }
}

async function cuentaRegresiva() {
  for (const n of ["3", "2", "1", "¡DALE!"]) {
    cartel(n, n.length > 1);
    await new Promise((r) => setTimeout(r, 650));
  }
  cartel(null);
}

function cartel(txt, chico = false) {
  const c = $("#cartel");
  if (!txt) { c.hidden = true; return; }
  c.textContent = txt;
  c.classList.toggle("chico", chico);
  c.hidden = true; void c.offsetWidth; c.hidden = false;
}

// Reloj suave: sigue al video pero interpola entre sus actualizaciones
const reloj = {
  base: 0, desde: 0,
  reiniciar() { this.base = vid.currentTime; this.desde = performance.now(); },
  ahora() {
    if (vid.paused) return vid.currentTime;
    const est = this.base + ((performance.now() - this.desde) / 1000) * vid.playbackRate;
    if (Math.abs(est - vid.currentTime) > 0.06) { this.reiniciar(); return vid.currentTime; }
    return est;
  },
};
const tiempoJuego = () => reloj.ahora() - ajuste / 1000;

function pausar() {
  if (!jugando || pausado) return;
  pausado = true;
  vid.pause();
  $("#pausa").hidden = false;
}
async function seguir() {
  $("#pausa").hidden = true;
  if (!enPantallaCompleta()) pantallaCompleta();
  await cuentaRegresiva();
  pausado = false;
  reloj.reiniciar();
  vid.play().catch(() => {});
}
function salir() {
  jugando = false; pausado = false;
  vid.pause();
  ocultarCapas();
  juego.hidden = true;
  document.body.classList.remove("jugando");
  salirPantallaCompleta();
  pintarDificultad();
}
function ocultarCapas() { $("#pausa").hidden = true; $("#resultado").hidden = true; cartel(null); }

$("#btn-pausa").addEventListener("click", pausar);
$("#seguir").addEventListener("click", seguir);
$("#reiniciar").addEventListener("click", () => { jugando = false; empezar(partida.tema); });
$("#salir").addEventListener("click", salir);
$("#r-otra").addEventListener("click", () => empezar(partida.tema));
$("#r-menu").addEventListener("click", salir);
$("#r-x").addEventListener("click", () => {
  const r = partida.resultado;
  const txt = `Saqué ${r.nota} con ${partida.puntos.toLocaleString("es-AR")} puntos en "${partida.tema.cancion}" (${NOMBRE_DIF[dificultad]}) en el Santy Hero de PNTV 🎸\n${r.frase} ¿Me superás?\n#GVP2027`;
  const url = location.origin + location.pathname;
  window.open("https://x.com/intent/post?text=" + encodeURIComponent(txt) + "&url=" + encodeURIComponent(url), "_blank", "noopener");
});

document.addEventListener("fullscreenchange", () => { if (!enPantallaCompleta()) pausar(); });
document.addEventListener("visibilitychange", () => { if (document.hidden) pausar(); });
vid.addEventListener("ended", terminar);

function terminar() {
  if (!jugando) return;
  jugando = false;
  const p = partida;
  p.notas.forEach((n) => { if (!n.estado) { n.estado = 2; p.conteo[3]++; } });
  const max = p.notas.length * 300 || 1;
  const sumado = p.conteo[0] * 300 + p.conteo[1] * 200 + p.conteo[2] * 100;
  const pct = Math.round((sumado / max) * 100);
  const [, nota, frase] = NOTAS_FINALES.find(([min]) => pct >= min);
  p.resultado = { nota, frase, pct };
  const clave = `${p.id}_${dificultad}`, recs = records();
  const nuevo = p.puntos > (recs[clave] || 0);
  if (nuevo) { recs[clave] = p.puntos; localStorage.setItem("pntv-ritmo-records", JSON.stringify(recs)); }
  $("#r-nota").textContent = nota;
  $("#r-frase").textContent = frase;
  $("#r-record").hidden = !nuevo || p.puntos === 0;
  $("#r-puntos").textContent = p.puntos.toLocaleString("es-AR") + " PTS";
  $("#r-detalle").innerHTML = "";
  [["PRECISIÓN", pct + "%"], ["COMBO MÁX", p.comboMax], ["PERFECTO", p.conteo[0]], ["PIOLA", p.conteo[1]], ["BIEN", p.conteo[2]], ["ERRADAS", p.conteo[3]]]
    .forEach(([k, v]) => { const li = document.createElement("li"); li.innerHTML = `${k} <b></b>`; li.querySelector("b").textContent = v; $("#r-detalle").append(li); });
  $("#resultado").hidden = false;
}

/* ---------- Entrada: teclado y toques ---------- */
function tocar(c) {
  apretado[c] = true;
  if (!jugando || pausado) return;
  const t = tiempoJuego(), p = partida;
  let mejor = null, dmin = Infinity;
  for (const n of p.notas) {
    if (n.t - t > 0.2) break;
    if (n.estado || n.c !== c) continue;
    const d = Math.abs(n.t - t);
    if (d < dmin) { dmin = d; mejor = n; }
  }
  const v = mejor && VENTANAS.find(([m]) => dmin <= m);
  if (!v) return; // tocar de más no castiga
  mejor.estado = 1;
  p.combo++;
  p.comboMax = Math.max(p.comboMax, p.combo);
  p.puntos += v[2] * multiplicador();
  p.conteo[VENTANAS.indexOf(v)]++;
  efectos.push({ tipo: "golpe", c, t0: performance.now(), color: COLORES[c] });
  efectos.push({ tipo: "palabra", c, t0: performance.now(), txt: v[1], color: v[3] });
}
function soltar(c) { apretado[c] = false; }
const multiplicador = () => Math.min(4, 1 + Math.floor((partida?.combo || 0) / 10));

document.addEventListener("keydown", (e) => {
  if (juego.hidden) return;
  const k = e.key.toLowerCase();
  if (k in TECLAS) { e.preventDefault(); if (!e.repeat) tocar(TECLAS[k]); }
  else if (k === "escape" || k === "p") { e.preventDefault(); pausado ? seguir() : pausar(); }
  else if (k === "+" || k === "=" || k === "-") {
    ajuste += k === "-" ? -10 : 10;
    localStorage.setItem("pntv-ritmo-ajuste", ajuste);
    efectos.push({ tipo: "aviso", t0: performance.now(), txt: `AJUSTE ${ajuste > 0 ? "+" : ""}${ajuste} ms` });
  }
});
document.addEventListener("keyup", (e) => { const k = e.key.toLowerCase(); if (k in TECLAS) soltar(TECLAS[k]); });

const dedos = new Map();
lienzo.addEventListener("pointerdown", (e) => {
  const c = carrilEn(e.clientX);
  if (c < 0) return;
  e.preventDefault();
  dedos.set(e.pointerId, c);
  tocar(c);
});
const levantar = (e) => { const c = dedos.get(e.pointerId); if (c !== undefined) { soltar(c); dedos.delete(e.pointerId); } };
lienzo.addEventListener("pointerup", levantar);
lienzo.addEventListener("pointercancel", levantar);

/* ---------- Geometría de la pista ---------- */
let G = {};
function medir() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = juego.clientWidth, h = juego.clientHeight;
  lienzo.width = Math.round(w * dpr); lienzo.height = Math.round(h * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const vertical = h > w;
  const ancho = vertical ? w * 0.98 : Math.min(620, w * 0.5);
  G = {
    w, h, vertical,
    cx: w / 2,
    abajo: ancho,                       // ancho de la pista en la línea de golpe
    arriba: ancho * (vertical ? 0.42 : 0.36),
    yArriba: h * 0.04,
    yGolpe: h * (vertical ? 0.84 : 0.85),
  };
}
addEventListener("resize", medir);

// p: 0 = arriba de todo, 1 = en la línea de golpe (puede pasarse)
function yDe(p) {
  const k = 1.6; // perspectiva: lejos se mueven lento, cerca rápido
  if (p > 1) return G.yGolpe + (p - 1) * (1 + k) * (G.yGolpe - G.yArriba); // ya pasó: sigue derecho
  const q = p / (1 + k * (1 - p));
  return G.yArriba + (G.yGolpe - G.yArriba) * q;
}
function anchoEn(y) {
  const f = (y - G.yArriba) / (G.yGolpe - G.yArriba);
  return G.arriba + (G.abajo - G.arriba) * f;
}
const xCarril = (c, y) => G.cx + (c + 0.5 - CARRILES / 2) * (anchoEn(y) / CARRILES);
function carrilEn(x) {
  const ancho = G.vertical ? G.w : G.abajo * 1.15; // en celular vale tocar en toda la columna
  const izq = G.cx - ancho / 2;
  const c = Math.floor(((x - izq) / ancho) * CARRILES);
  return c >= 0 && c < CARRILES ? c : -1;
}

/* ---------- Dibujo ---------- */
function dibujar() {
  requestAnimationFrame(dibujar);
  if (juego.hidden) return;
  const { w, h } = G;
  ctx.clearRect(0, 0, w, h);
  const t = partida ? tiempoJuego() : 0;

  // Pista
  const yFin = h * 1.02;
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(G.cx - G.arriba / 2, G.yArriba);
  ctx.lineTo(G.cx + G.arriba / 2, G.yArriba);
  ctx.lineTo(G.cx + anchoEn(yFin) / 2, yFin);
  ctx.lineTo(G.cx - anchoEn(yFin) / 2, yFin);
  ctx.closePath();
  ctx.fillStyle = "rgba(10, 0, 20, .5)";
  ctx.fill();
  ctx.lineWidth = 5; ctx.strokeStyle = "#111"; ctx.stroke();
  // separadores de carril
  for (let i = 1; i < CARRILES; i++) {
    const f = i / CARRILES - 0.5;
    ctx.beginPath();
    ctx.moveTo(G.cx + f * G.arriba, G.yArriba);
    ctx.lineTo(G.cx + f * anchoEn(yFin), yFin);
    ctx.lineWidth = 2; ctx.strokeStyle = "rgba(255,255,255,.18)"; ctx.stroke();
  }
  // carril iluminado mientras se aprieta
  for (let c = 0; c < CARRILES; c++) {
    if (!apretado[c]) continue;
    const g = ctx.createLinearGradient(0, G.yGolpe, 0, G.yArriba + (G.yGolpe - G.yArriba) * 0.35);
    g.addColorStop(0, COLORES[c] + "88"); g.addColorStop(1, COLORES[c] + "00");
    ctx.fillStyle = g;
    const a = anchoEn(G.yGolpe) / CARRILES, y2 = G.yArriba + (G.yGolpe - G.yArriba) * 0.35, a2 = anchoEn(y2) / CARRILES;
    ctx.beginPath();
    ctx.moveTo(xCarril(c, G.yGolpe) - a / 2, G.yGolpe); ctx.lineTo(xCarril(c, G.yGolpe) + a / 2, G.yGolpe);
    ctx.lineTo(xCarril(c, y2) + a2 / 2, y2); ctx.lineTo(xCarril(c, y2) - a2 / 2, y2);
    ctx.fill();
  }
  ctx.restore();

  // Línea de golpe y aros
  const rGolpe = (G.abajo / CARRILES) * 0.36;
  ctx.fillStyle = "#111"; ctx.fillRect(G.cx - G.abajo / 2, G.yGolpe - 4, G.abajo, 8);
  for (let c = 0; c < CARRILES; c++) {
    const x = xCarril(c, G.yGolpe);
    ctx.beginPath(); ctx.arc(x, G.yGolpe, rGolpe, 0, Math.PI * 2);
    ctx.fillStyle = apretado[c] ? COLORES[c] : "rgba(0,0,0,.55)"; ctx.fill();
    ctx.lineWidth = 6; ctx.strokeStyle = "#111"; ctx.stroke();
    ctx.lineWidth = 4; ctx.strokeStyle = COLORES[c];
    ctx.beginPath(); ctx.arc(x, G.yGolpe, rGolpe - 7, 0, Math.PI * 2); ctx.stroke();
    {
      ctx.font = `900 ${Math.round(rGolpe * 0.55)}px "Arial Black", Arial, sans-serif`;
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillStyle = apretado[c] ? "#111" : "rgba(255,255,255,.75)";
      if (matchMedia("(hover: hover)").matches) ctx.fillText("DFJK"[c], x, G.yGolpe + 1);
    }
  }

  // Notas
  if (partida) {
    const p = partida;
    for (const n of p.notas) {
      if (!n.estado && t - n.t > VENTANAS[2][0]) { // se pasó: errada
        n.estado = 2; p.combo = 0; p.conteo[3]++;
        efectos.push({ tipo: "palabra", c: n.c, t0: performance.now(), txt: "¡KUKA!", color: "#ff3b3b" });
      }
      if (n.estado === 1) continue;
      const falta = n.t - t;
      if (falta > p.llegada) break;
      const prog = 1 - falta / p.llegada;
      const y = yDe(prog);
      if (y > h + 60 || y < 0) continue;
      const r = Math.max(0.5, (anchoEn(y) / CARRILES) * 0.34); // nunca negativo (bordes de la pista)
      const x = xCarril(n.c, y);
      ctx.globalAlpha = n.estado === 2 ? 0.35 : 1;
      ctx.beginPath(); ctx.arc(x + r * 0.12, y + r * 0.16, r, 0, Math.PI * 2); ctx.fillStyle = "#111"; ctx.fill();
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fillStyle = COLORES[n.c]; ctx.fill();
      ctx.lineWidth = Math.max(2, r * 0.18); ctx.strokeStyle = "#111"; ctx.stroke();
      ctx.beginPath(); ctx.arc(x - r * 0.3, y - r * 0.32, r * 0.28, 0, Math.PI * 2); ctx.fillStyle = "rgba(255,255,255,.75)"; ctx.fill();
      ctx.globalAlpha = 1;
    }
    // Si el tema sigue un rato sin notas (finales largos), los resultados aparecen igual
    const ultima = p.notas[p.notas.length - 1];
    if (jugando && !pausado && ultima && t > ultima.t + 2.5 && vid.duration - vid.currentTime > 3) {
      vid.pause();
      terminar();
    }
    // Combo y multiplicador
    if (jugando && p.combo >= 5) {
      const m = multiplicador();
      texto(`${p.combo} COMBO`, G.cx, G.yGolpe - (G.yGolpe - G.yArriba) * 0.62, G.vertical ? 34 : 40, "#fff");
      if (m > 1) texto(`x${m}`, G.cx, G.yGolpe - (G.yGolpe - G.yArriba) * 0.62 + (G.vertical ? 46 : 54), G.vertical ? 44 : 52, COLORES[(m - 1) % 4]);
    }
    $("#puntos").textContent = p.puntos.toLocaleString("es-AR");
    $("#barra i").style.width = `${Math.min(100, (vid.currentTime / (vid.duration || 1)) * 100)}%`;
    $("#tiempo").textContent = `${mmss(vid.currentTime)} / ${mmss(vid.duration)}`;
  }

  // Efectos
  const ahora = performance.now();
  for (let i = efectos.length - 1; i >= 0; i--) {
    const e = efectos[i], edad = (ahora - e.t0) / 1000;
    if (e.tipo === "golpe") {
      if (edad > 0.35) { efectos.splice(i, 1); continue; }
      const x = xCarril(e.c, G.yGolpe), k = edad / 0.35;
      ctx.globalAlpha = 1 - k;
      ctx.lineWidth = 8 * (1 - k) + 2; ctx.strokeStyle = e.color;
      ctx.beginPath(); ctx.arc(x, G.yGolpe, rGolpe * (1 + k * 1.3), 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = e.color;
      for (let j = 0; j < 8; j++) {
        const a = (j / 8) * Math.PI * 2 + e.c, d = rGolpe * (1 + k * 2.2);
        ctx.beginPath(); ctx.arc(x + Math.cos(a) * d, G.yGolpe + Math.sin(a) * d * 0.7, 5 * (1 - k) + 1, 0, Math.PI * 2); ctx.fill();
      }
      ctx.globalAlpha = 1;
    } else if (e.tipo === "palabra") {
      if (edad > 0.55) { efectos.splice(i, 1); continue; }
      const k = edad / 0.55, esc = edad < 0.12 ? 0.5 + (edad / 0.12) * 0.7 : 1.2 - (edad - 0.12) * 0.4;
      ctx.globalAlpha = 1 - Math.max(0, k - 0.6) / 0.4;
      texto(e.txt, xCarril(e.c, G.yGolpe), G.yGolpe - rGolpe * 1.8 - k * 30, (G.vertical ? 22 : 28) * esc, e.color, -0.08);
      ctx.globalAlpha = 1;
    } else if (e.tipo === "aviso") {
      if (edad > 1.2) { efectos.splice(i, 1); continue; }
      texto(e.txt, G.cx, G.h * 0.12, 26, "#fff");
    }
  }
}

function texto(s, x, y, tam, color, rot = 0) {
  ctx.save();
  ctx.translate(x, y); ctx.rotate(rot);
  ctx.font = `400 ${tam}px Impact, "Arial Black", sans-serif`;
  ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.lineJoin = "round";
  ctx.lineWidth = tam * 0.2; ctx.strokeStyle = "#111";
  ctx.strokeText(s, tam * 0.07, tam * 0.07); ctx.fillStyle = "#111"; ctx.fillText(s, tam * 0.07, tam * 0.07);
  ctx.strokeText(s, 0, 0); ctx.fillStyle = color; ctx.fillText(s, 0, 0);
  ctx.restore();
}

/* ---------- Arranque ---------- */
medir();
requestAnimationFrame(dibujar);
armarMenu().catch((e) => { console.error(e); $("#temas").textContent = "No se pudieron cargar los temas."; });
