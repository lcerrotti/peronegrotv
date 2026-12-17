/* PeronegroTV · Wrapped
   Todo se dibuja en un lienzo de 720×1280, así la misma animación sirve para
   verla en la página (con el tema #1 de fondo) y bajar la tarjeta final como imagen.
   El link para compartir lleva los números en la dirección: wrapped.html?w=... */

const $ = (s) => document.querySelector(s);
const lienzo = $("#lienzo");
const ctx = lienzo.getContext("2d");
const W = 720, H = 1280;
const ANIO = new Date().getFullYear();

const C = { mag: "#c210c8", rosa: "#ff3fd2", ama: "#ffb21c", azul: "#0091d5", neg: "#111", bla: "#fff", vio: "#5b00c9" };
const IMPACT = 'Impact, "Arial Black", "Arial Narrow Bold", sans-serif';
const COMIC = '"Comic Sans MS", "Comic Neue", "Chalkboard SE", cursive';

const PERSONALIDADES = [
  ["PIOLADOR SERIAL", "Le das play a todo lo que piole. Un peligro para el déficit."],
  ["SUPERAVITARIO DE FIERRO", "Más horas de PNTV que de sueño. El ajuste te queda chico."],
  ["COLECCIONISTA DE PIOLAS", "Escuchaste casi todo el catálogo. Sos el Archivo General de la Nación."],
  ["MONOTEMÁTICO DEL AJUSTE", "Un tema, una vida. Lo tenés en loop más que el cepo."],
  ["REPARTIDOR DE CORAZONES", "Likes para todos. Si fueran pesos, sería superávit."],
  ["KUKA EN REHABILITACIÓN", "Recién arrancás, pero vas por buen camino. Un tema por día y salís."],
];
const FRANJAS = ["LA TRASNOCHE", "LA MAÑANA", "LA SIESTA", "LA TARDE", "LA NOCHE"];
const franjaDe = (hora) => (hora < 6 ? 0 : hora < 12 ? 1 : hora < 16 ? 2 : hora < 20 ? 3 : 4);

const idDe = (archivo) => archivo.split("/").pop().replace(/\.mp4$/i, "");
const numDe = (id) => parseInt(id.replace(/\D/g, ""), 10);
const miniatura = (archivo) => "assets/miniaturas/" + idDe(archivo) + ".jpg";

/* ---------- Datos ---------- */

let catalogo = [];
let W_ = null; // el wrapped que se está mostrando

function calcularMio() {
  const h = window.PNTVHistorial ? PNTVHistorial.datos() : { t: {}, n: {}, h: [], d: [] };
  let likes = [];
  try { likes = JSON.parse(localStorage.getItem("pntv-likes") || "[]"); } catch (e) { /* nada */ }
  const conocidos = new Set(catalogo.map((c) => idDe(c.archivo)));
  const puntaje = {};
  for (const [id, s] of Object.entries(h.t)) if (conocidos.has(id)) puntaje[id] = (puntaje[id] || 0) + s;
  for (const id of likes) if (conocidos.has(id)) puntaje[id] = (puntaje[id] || 0) + 60; // un like pesa como un minuto
  const top = Object.keys(puntaje).filter((id) => puntaje[id] > 0).sort((a, b) => puntaje[b] - puntaje[a]).slice(0, 5);

  const segundos = Object.values(h.t).reduce((a, b) => a + b, 0);
  const minutos = Math.round(segundos / 60);
  const distintos = Object.values(h.t).filter((s) => s >= 30).length;
  const horas = h.h || [];
  const franjas = [0, 0, 0, 0, 0];
  horas.forEach((s, hora) => (franjas[franjaDe(hora)] += s || 0));
  const franja = franjas.indexOf(Math.max(...franjas));
  const topSeg = top[0] ? h.t[top[0]] || 0 : 0;

  let p = 0;
  if (minutos < 5) p = 5;
  else if (distintos >= Math.ceil(catalogo.length * 0.6)) p = 2;
  else if (segundos && topSeg / segundos > 0.5 && minutos >= 10) p = 3;
  else if (minutos >= 90) p = 1;
  else if (likes.length >= 10) p = 4;

  return {
    m: minutos, s: distintos, l: likes.length, d: (h.d || []).length || (minutos ? 1 : 0),
    f: franja, p, v: top[0] ? h.n[top[0]] || 0 : 0, vm: Math.round(topSeg / 60),
    top, mio: true,
  };
}

// ?w=minutos.distintos.likes.dias.franja.personalidad.veces.minTop.t1-t2-t3-t4-t5
function codificar(w) {
  return [w.m, w.s, w.l, w.d, w.f, w.p, w.v, w.vm, w.top.map(numDe).join("-")].join(".");
}
function decodificar(txt) {
  const partes = String(txt).split(".");
  if (partes.length !== 9) return null;
  const n = partes.slice(0, 8).map((x) => Math.max(0, Math.min(99999, parseInt(x, 10) || 0)));
  const ids = new Set(catalogo.map((c) => idDe(c.archivo)));
  const top = partes[8].split("-").slice(0, 5)
    .map((x) => "video" + String(parseInt(x, 10) || 0).padStart(2, "0"))
    .filter((id) => ids.has(id));
  if (!top.length) return null;
  return {
    m: n[0], s: n[1], l: n[2], d: n[3], f: Math.min(n[4], 4), p: Math.min(n[5], PERSONALIDADES.length - 1),
    v: n[6], vm: n[7], top, mio: false,
  };
}

const tema = (id) => catalogo.find((c) => idDe(c.archivo) === id);

/* ---------- Imágenes ---------- */

const imgs = {};
function cargarImg(src) {
  if (imgs[src]) return imgs[src].lista;
  const im = new Image();
  im.crossOrigin = "anonymous";
  const lista = new Promise((ok) => { im.onload = () => ok(im); im.onerror = () => ok(null); });
  im.src = src;
  imgs[src] = { im, lista };
  return lista;
}
const img = (src) => (imgs[src] && imgs[src].im.complete && imgs[src].im.naturalWidth ? imgs[src].im : null);

/* ---------- Ayudas de dibujo ---------- */

const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const easeOut = (x) => 1 - Math.pow(1 - clamp(x), 3);
const easeBack = (x) => { x = clamp(x); const c = 1.9; return 1 + (c + 1) * Math.pow(x - 1, 3) + c * Math.pow(x - 1, 2); };

function fondo(t, a = C.mag, b = C.rosa, cx = W / 2, cy = H * 0.42) {
  ctx.fillStyle = a;
  ctx.fillRect(0, 0, W, H);
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(t * 0.12);
  ctx.fillStyle = b;
  const n = 20, r = 1600;
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * Math.PI * 2, a1 = a0 + Math.PI / n;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(Math.cos(a0) * r, Math.sin(a0) * r);
    ctx.lineTo(Math.cos(a1) * r, Math.sin(a1) * r);
    ctx.fill();
  }
  ctx.restore();
  ctx.drawImage(puntitos, 0, 0);
}

// Puntitos de historieta en los bordes (se dibujan una sola vez)
const puntitos = document.createElement("canvas");
puntitos.width = W; puntitos.height = H;
(() => {
  const p = puntitos.getContext("2d");
  for (let y = 0; y < H; y += 18) {
    for (let x = (y / 18) % 2 ? 9 : 0; x < W; x += 18) {
      const dx = (x - W / 2) / (W / 2), dy = (y - H / 2) / (H / 2);
      const r = clamp(Math.hypot(dx, dy) - 0.55, 0, 1) * 4.2;
      if (r < 0.4) continue;
      p.fillStyle = "rgba(255,178,28,.6)";
      p.beginPath(); p.arc(x, y, r, 0, Math.PI * 2); p.fill();
    }
  }
})();

// Texto estilo sticker: relleno, borde negro grueso y sombra dura
function texto(s, x, y, tam, o = {}) {
  const { color = C.bla, borde = C.neg, grosor = tam * 0.14, sombra = tam * 0.07, alinear = "center",
    fuente = IMPACT, rot = 0, escala = 1, alfa = 1, peso = "400", base = "middle" } = o;
  if (alfa <= 0 || escala <= 0) return;
  ctx.save();
  ctx.globalAlpha = alfa;
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.scale(escala, escala);
  ctx.font = `${peso} ${tam}px ${fuente}`;
  ctx.textAlign = alinear;
  ctx.textBaseline = base;
  ctx.lineJoin = "round";
  if (sombra) {
    ctx.fillStyle = borde;
    ctx.strokeStyle = borde;
    ctx.lineWidth = grosor;
    ctx.strokeText(s, sombra, sombra);
    ctx.fillText(s, sombra, sombra);
  }
  if (grosor) { ctx.strokeStyle = borde; ctx.lineWidth = grosor; ctx.strokeText(s, 0, 0); }
  ctx.fillStyle = color;
  ctx.fillText(s, 0, 0);
  ctx.restore();
}

// Achica la letra hasta que entre en el ancho, y corta en hasta `lineas` renglones
function partir(s, ancho, tam, lineas = 2, fuente = IMPACT, peso = "400") {
  for (let t = tam; t >= tam * 0.45; t -= 2) {
    ctx.font = `${peso} ${t}px ${fuente}`;
    const palabras = s.split(/\s+/);
    const res = [];
    let linea = "";
    for (const p of palabras) {
      const prueba = linea ? linea + " " + p : p;
      if (ctx.measureText(prueba).width <= ancho) linea = prueba;
      else { if (linea) res.push(linea); linea = p; }
    }
    if (linea) res.push(linea);
    if (res.length <= lineas && res.every((l) => ctx.measureText(l).width <= ancho)) return { lineas: res, tam: t };
  }
  ctx.font = `${peso} ${tam * 0.45}px ${fuente}`;
  return { lineas: [recortar(s, ancho)], tam: tam * 0.45 };
}
function recortar(s, ancho) {
  if (ctx.measureText(s).width <= ancho) return s;
  while (s.length > 1 && ctx.measureText(s + "…").width > ancho) s = s.slice(0, -1);
  return s + "…";
}

function caja(x, y, w, h, color, o = {}) {
  const { borde = 6, sombra = 12, rot = 0, radio = 0 } = o;
  ctx.save();
  ctx.translate(x + w / 2, y + h / 2);
  ctx.rotate(rot);
  ctx.fillStyle = C.neg;
  redondo(-w / 2 + sombra, -h / 2 + sombra, w, h, radio); ctx.fill();
  redondo(-w / 2, -h / 2, w, h, radio); ctx.fill();
  ctx.fillStyle = color;
  redondo(-w / 2 + borde, -h / 2 + borde, w - borde * 2, h - borde * 2, Math.max(0, radio - borde)); ctx.fill();
  ctx.restore();
}
function redondo(x, y, w, h, r) {
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x, y, w, h, r);
  else ctx.rect(x, y, w, h);
}

function foto(src, x, y, w, h, o = {}) {
  const { rot = 0, escala = 1, borde = 6, sombra = 12 } = o;
  if (escala <= 0) return;
  ctx.save();
  ctx.translate(x + w / 2, y + h / 2);
  ctx.rotate(rot);
  ctx.scale(escala, escala);
  ctx.fillStyle = C.neg;
  ctx.fillRect(-w / 2 - borde + sombra, -h / 2 - borde + sombra, w + borde * 2, h + borde * 2);
  ctx.fillRect(-w / 2 - borde, -h / 2 - borde, w + borde * 2, h + borde * 2);
  const im = img(src);
  if (im) {
    // recorte "cover"
    const r = Math.max(w / im.naturalWidth, h / im.naturalHeight);
    const sw = w / r, sh = h / r;
    ctx.drawImage(im, (im.naturalWidth - sw) / 2, (im.naturalHeight - sh) / 2, sw, sh, -w / 2, -h / 2, w, h);
  } else {
    ctx.fillStyle = C.vio; ctx.fillRect(-w / 2, -h / 2, w, h);
  }
  ctx.restore();
}

// Globito de historieta con texto (Comic Sans)
function globo(s, cx, y, ancho, o = {}) {
  const { alfa = 1, escala = 1, tam = 30, rot = -0.02 } = o;
  if (alfa <= 0) return;
  const { lineas, tam: t } = partir(s, ancho - 60, tam, 4, COMIC, "700");
  const alto = lineas.length * t * 1.25 + 46;
  ctx.save();
  ctx.globalAlpha = alfa;
  ctx.translate(cx, y + alto / 2);
  ctx.rotate(rot);
  ctx.scale(escala, escala);
  ctx.fillStyle = C.neg;
  redondo(-ancho / 2 + 8, -alto / 2 + 8, ancho, alto, 34); ctx.fill();
  ctx.beginPath(); ctx.moveTo(-60, -alto / 2 + 4); ctx.lineTo(-90, -alto / 2 - 40); ctx.lineTo(-20, -alto / 2 + 4); ctx.fill();
  ctx.fillStyle = C.bla;
  redondo(-ancho / 2 + 4, -alto / 2 + 4, ancho - 8, alto - 8, 30); ctx.fill();
  ctx.beginPath(); ctx.moveTo(-58, -alto / 2 + 8); ctx.lineTo(-84, -alto / 2 - 30); ctx.lineTo(-26, -alto / 2 + 8); ctx.fill();
  ctx.fillStyle = C.neg;
  ctx.font = `700 ${t}px ${COMIC}`;
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  lineas.forEach((l, i) => ctx.fillText(l, 0, -alto / 2 + 23 + t * 0.62 + i * t * 1.25));
  ctx.restore();
}

function estrella(cx, cy, r, color, rot = 0, puntas = 12) {
  ctx.save();
  ctx.translate(cx, cy); ctx.rotate(rot);
  ctx.beginPath();
  for (let i = 0; i < puntas * 2; i++) {
    const a = (i / (puntas * 2)) * Math.PI * 2, rr = i % 2 ? r * 0.62 : r;
    ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  ctx.closePath();
  ctx.fillStyle = C.neg; ctx.save(); ctx.translate(8, 8); ctx.fill(); ctx.restore();
  ctx.fillStyle = color; ctx.lineWidth = 6; ctx.strokeStyle = C.neg; ctx.fill(); ctx.stroke();
  ctx.restore();
}

// Estática de tele entre escenas (cuatro cuadros pregenerados)
const ruidos = [0, 1, 2, 3].map(() => {
  const c = document.createElement("canvas");
  c.width = 180; c.height = 320;
  const x = c.getContext("2d"), d = x.createImageData(180, 320);
  for (let i = 0; i < d.data.length; i += 4) {
    const v = Math.random() * 255;
    d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 255;
  }
  x.putImageData(d, 0, 0);
  return c;
});
function estatica(alfa) {
  if (alfa <= 0) return;
  ctx.save();
  ctx.globalAlpha = alfa;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(ruidos[Math.floor(performance.now() / 40) % 4], 0, 0, W, H);
  ctx.restore();
}

function pie(alfa = 1) {
  texto("#GVP2027", W / 2, H - 92, 46, { color: C.ama, alfa });
  texto("lcerrotti.github.io/peronegrotv", W / 2, H - 44, 26, { fuente: '"Arial Black", Arial, sans-serif', peso: "900", grosor: 5, sombra: 3, alfa });
}

/* ---------- Escenas ---------- */

const ESCENAS = [
  { dur: 3.6, dibujar: escIntro },
  { dur: 4.6, dibujar: escMinutos },
  { dur: 5.0, dibujar: escTop1 },
  { dur: 5.2, dibujar: escTop5 },
  { dur: 4.4, dibujar: escPersonalidad },
  { dur: 4.4, dibujar: escResumen },
];
const DURACION = ESCENAS.reduce((a, e) => a + e.dur, 0);

function escIntro(t) {
  fondo(t);
  const logo = img("assets/logo.png");
  if (logo) {
    const k = easeBack(t / 0.8), h = 380, w = (logo.naturalWidth / logo.naturalHeight) * h;
    ctx.save();
    ctx.translate(W / 2, 330 + Math.sin(t * 2.5) * 8);
    ctx.rotate((1 - k) * -0.4);
    ctx.scale(k, k);
    ctx.drawImage(logo, -w / 2, -h / 2, w, h);
    ctx.restore();
  }
  texto("TU", W / 2 - 220 + (1 - easeOut((t - 0.6) / 0.4)) * -500, 650, 110, { color: C.bla, rot: -0.08 });
  texto("WRAPPED", W / 2 + (1 - easeOut((t - 0.8) / 0.45)) * 900, 770, 190, { color: C.ama, rot: -0.06, grosor: 26, sombra: 14 });
  texto(`PNTV ${ANIO}`, W / 2, 935, 120, { color: C.bla, escala: easeBack((t - 1.3) / 0.5), rot: 0.04 });
  globo("¡Mirá todo lo que escuchaste!", W / 2 + 40, 1040, 520, { escala: easeBack((t - 1.9) / 0.5), alfa: clamp((t - 1.9) * 4) });
}

function escMinutos(t) {
  fondo(t, C.azul, "#22a9ea", W / 2, H * 0.4);
  estrella(W / 2, 470, 260 * easeBack((t - 0.2) / 0.5), C.ama, t * 0.3, 16);
  texto("ESCUCHASTE", W / 2, 230, 92, { color: C.bla, escala: easeBack(t / 0.5), rot: -0.04 });
  const valor = Math.round(W_.m * easeOut((t - 0.3) / 1.6));
  texto(valor.toLocaleString("es-AR"), W / 2, 478, valor >= 1000 ? 170 : 220, { color: C.bla, grosor: 28, sombra: 12, escala: easeBack((t - 0.3) / 0.5) });
  texto("MINUTOS", W / 2, 790, 130, { color: C.ama, rot: 0.03, escala: easeBack((t - 0.8) / 0.4) });
  texto("DE PIOLADA", W / 2, 910, 100, { color: C.bla, rot: -0.03, escala: easeBack((t - 1.0) / 0.4) });
  const chiste = W_.m < 10 ? "Recién empezás, pero se nota el talento."
    : W_.m < 60 ? "Más piolador que la media."
    : W_.m < 180 ? "Más tiempo al pedo que un munipa."
    : "Ya podés tramitar la AFJP PNTV.";
  globo(chiste, W / 2, 1010, 600, { escala: easeBack((t - 1.8) / 0.5), alfa: clamp((t - 1.8) * 4), rot: 0.02 });
  const extra = `${W_.s} ${W_.s === 1 ? "TEMA" : "TEMAS"} · ${W_.d} ${W_.d === 1 ? "DÍA" : "DÍAS"} SINTONIZANDO`;
  texto(extra, W / 2, 1200, 40, { color: C.bla, alfa: clamp((t - 2.4) * 3) });
}

function escTop1(t) {
  fondo(t, C.vio, "#7a1fe0", W / 2, 520);
  const c = tema(W_.top[0]);
  texto("TU TEMA", W / 2 - 60, 150, 96, { color: C.bla, rot: -0.05, escala: easeBack(t / 0.45) });
  texto("#1", W / 2 + 205, 150, 150, { color: C.ama, rot: 0.1, grosor: 22, escala: easeBack((t - 0.25) / 0.45) });
  const k = easeBack((t - 0.4) / 0.6);
  foto(miniatura(c.archivo), 60, 300, 600, 338, { rot: -0.035 + Math.sin(t * 2) * 0.01, escala: k });
  texto("★", 600, 300, 120, { color: C.ama, escala: easeBack((t - 0.9) / 0.4), rot: 0.3 });
  const { lineas, tam } = partir(c.cancion.toUpperCase(), 640, 92, 2);
  lineas.forEach((l, i) => texto(l, W / 2, 750 + i * tam * 1.05, tam, { color: C.bla, alfa: clamp((t - 1.0) * 4), escala: easeBack((t - 1.0) / 0.4) }));
  const yArt = 750 + lineas.length * tam * 1.05 + 20;
  const art = partir(c.artista.toUpperCase(), 620, 60, 1);
  texto(art.lineas[0], W / 2, yArt, art.tam, { color: C.ama, alfa: clamp((t - 1.3) * 4) });
  const veces = W_.v > 1 ? `LO ESCUCHASTE ${W_.v} VECES`
    : W_.vm >= 1 ? `${W_.vm} ${W_.vm === 1 ? "MINUTO" : "MINUTOS"} ESCUCHÁNDOLO`
    : "TU FAVORITO DE TODOS";
  caja(90, yArt + 70, 540, 96, C.ama, { rot: 0.025, sombra: 10 });
  texto(veces, W / 2, yArt + 118, partir(veces, 480, 46, 1).tam, { color: C.neg, borde: C.neg, grosor: 0, sombra: 0, rot: 0.025, alfa: clamp((t - 1.8) * 4) });
}

function escTop5(t) {
  fondo(t, C.ama, "#ffc84d", W / 2, 140);
  texto("TU TOP", W / 2 - 50, 140, 120, { color: C.bla, rot: -0.04, escala: easeBack(t / 0.45) });
  texto(String(W_.top.length), W / 2 + 200, 140, 150, { color: C.mag, rot: 0.1, grosor: 22, escala: easeBack((t - 0.2) / 0.45) });
  W_.top.forEach((id, i) => {
    const c = tema(id), y = 270 + i * 186;
    const k = easeOut((t - 0.5 - i * 0.28) / 0.45);
    const x = 40 + (1 - k) * (i % 2 ? 800 : -800);
    caja(x, y, 640, 160, i === 0 ? C.mag : C.bla, { rot: i % 2 ? 0.012 : -0.012, sombra: 10 });
    texto(String(i + 1), x + 62, y + 82, 96, { color: i === 0 ? C.ama : C.mag, grosor: 14, sombra: 5 });
    foto(miniatura(c.archivo), x + 118, y + 28, 172, 104, { borde: 4, sombra: 0 });
    ctx.save();
    ctx.textAlign = "left"; ctx.textBaseline = "middle";
    const ancho = 310;
    const nom = partir(c.cancion.toUpperCase(), ancho, 40, 2);
    ctx.font = `400 ${nom.tam}px ${IMPACT}`;
    ctx.fillStyle = i === 0 ? C.bla : C.neg;
    const y0 = y + 80 - (nom.lineas.length - 1) * nom.tam * 0.55 - 16;
    nom.lineas.forEach((l, j) => ctx.fillText(l, x + 310, y0 + j * nom.tam * 1.08));
    ctx.font = `900 22px "Arial Black", Arial, sans-serif`;
    ctx.fillStyle = i === 0 ? C.ama : C.mag;
    ctx.fillText(recortar(c.artista, ancho), x + 310, y0 + nom.lineas.length * nom.tam * 1.08 + 4);
    ctx.restore();
  });
  if (W_.top.length < 5) globo("¡Escuchá más temas para llenar tu Top 5!", W / 2, 270 + W_.top.length * 186 + 30, 560, { alfa: clamp((t - 1.5) * 3) });
}

function escPersonalidad(t) {
  fondo(t, C.mag, C.rosa, W / 2, 560);
  const [nombre, desc] = PERSONALIDADES[W_.p];
  estrella(W / 2, 560, 300 * easeBack((t - 0.5) / 0.5), C.ama, -t * 0.25, 18);
  texto("TU PERSONALIDAD", W / 2, 190, 84, { color: C.bla, escala: easeBack(t / 0.45), rot: -0.03 });
  texto("PNTV", W / 2, 290, 100, { color: C.ama, escala: easeBack((t - 0.2) / 0.45), rot: 0.03 });
  const { lineas, tam } = partir(nombre, 470, 110, 3);
  const y0 = 560 - ((lineas.length - 1) * tam * 1.02) / 2;
  lineas.forEach((l, i) => texto(l, W / 2, y0 + i * tam * 1.02, tam, { color: C.bla, escala: easeBack((t - 0.8 - i * 0.12) / 0.4), rot: -0.04 }));
  globo(desc, W / 2, 900, 620, { escala: easeBack((t - 1.6) / 0.5), alfa: clamp((t - 1.6) * 4) });
  caja(110, 1130, 500, 84, C.azul, { rot: -0.02, sombra: 8 });
  texto(`TU HORARIO: ${FRANJAS[W_.f]}`, W / 2, 1173, 40, { color: C.bla, rot: -0.02, alfa: clamp((t - 2.2) * 4) });
}

function escResumen(t) {
  fondo(t * 0.5);
  const a = clamp(t * 3);
  texto(W_.mio ? "MI WRAPPED" : "WRAPPED", W / 2, 110, 110, { color: C.ama, rot: -0.03, escala: easeBack(t / 0.45), grosor: 18 });
  texto(`PNTV ${ANIO}`, W / 2, 210, 70, { color: C.bla, rot: 0.02, alfa: a });
  // Tarjeta
  caja(48, 270, 624, 860, C.bla, { sombra: 14 });
  const datos = [
    [W_.m.toLocaleString("es-AR"), "MINUTOS"], [String(W_.s), "TEMAS"],
    [String(W_.l), "ME GUSTA"], [String(W_.d), W_.d === 1 ? "DÍA" : "DÍAS"],
  ];
  datos.forEach(([n, et], i) => {
    const cx = 200 + (i % 2) * 320, cy = 360 + Math.floor(i / 2) * 150;
    const k = easeBack((t - 0.2 - i * 0.1) / 0.4);
    texto(n, cx, cy, 86, { color: [C.mag, C.azul, C.mag, C.azul][i], grosor: 12, sombra: 5, escala: k });
    texto(et, cx, cy + 62, 30, { color: C.neg, grosor: 0, sombra: 0, alfa: a });
  });
  ctx.fillStyle = C.neg; ctx.fillRect(80, 590, 560, 5);
  texto("TOP 3", 110, 640, 48, { color: C.ama, alinear: "left", grosor: 9, sombra: 4, alfa: a });
  W_.top.slice(0, 3).forEach((id, i) => {
    const c = tema(id), y = 700 + i * 92;
    const k = easeOut((t - 0.5 - i * 0.12) / 0.35);
    ctx.save();
    ctx.globalAlpha = k;
    ctx.textAlign = "left"; ctx.textBaseline = "middle";
    ctx.font = `400 50px ${IMPACT}`; ctx.fillStyle = C.mag;
    ctx.fillText(String(i + 1), 100, y);
    ctx.font = `400 38px ${IMPACT}`; ctx.fillStyle = C.neg;
    ctx.fillText(recortar(c.cancion.toUpperCase(), 500), 150, y - 14);
    ctx.font = `900 21px "Arial Black", Arial, sans-serif`; ctx.fillStyle = "#666";
    ctx.fillText(recortar(c.artista, 500), 150, y + 22);
    ctx.restore();
  });
  ctx.fillStyle = C.neg; ctx.fillRect(80, 970, 560, 5);
  texto("PERSONALIDAD", W / 2, 1015, 30, { color: C.neg, grosor: 0, sombra: 0, alfa: a });
  const pers = partir(PERSONALIDADES[W_.p][0], 540, 62, 1);
  texto(pers.lineas[0], W / 2, 1072, pers.tam, { color: C.mag, grosor: 10, sombra: 5, escala: easeBack((t - 0.9) / 0.4) });
  const logo = img("assets/logo-marca.png");
  if (logo) {
    const k = easeBack((t - 1.1) / 0.5), h = 120, w = (logo.naturalWidth / logo.naturalHeight) * h;
    ctx.save(); ctx.translate(640, 270); ctx.rotate(0.2); ctx.scale(k, k);
    ctx.drawImage(logo, -w / 2, -h / 2, w, h); ctx.restore();
  }
  pie(clamp((t - 1.2) * 3));
}

/* ---------- Reproducción ---------- */

function dibujarEn(t) {
  let acc = 0;
  for (let i = 0; i < ESCENAS.length; i++) {
    const e = ESCENAS[i];
    if (t < acc + e.dur || i === ESCENAS.length - 1) {
      const local = Math.min(t - acc, e.dur + 10);
      e.dibujar(local);
      // estática corta al entrar a cada escena (menos la primera)
      if (i > 0) estatica(1 - local / 0.18);
      return;
    }
    acc += e.dur;
  }
}

let animando = null;
function reproducir({ alTerminar, conAudio = true } = {}) {
  cancelAnimationFrame(animando);
  const t0 = performance.now();
  if (conAudio) audioArrancar();
  const paso = () => {
    const t = (performance.now() - t0) / 1000;
    dibujarEn(Math.min(t, DURACION));
    if (t < DURACION) animando = requestAnimationFrame(paso);
    else { audioParar(); alTerminar && alTerminar(); }
  };
  paso();
}

/* ---------- Audio: el tema #1 de fondo ---------- */

let actx = null, audio = null, ganancia = null;
function prepararAudio() {
  if (actx) return;
  const c = tema(W_.top[0]);
  audio = new Audio();
  audio.crossOrigin = "anonymous";
  audio.preload = "auto";
  audio.src = c.archivo;
  try {
    actx = new (window.AudioContext || window.webkitAudioContext)();
    const fuente = actx.createMediaElementSource(audio);
    ganancia = actx.createGain();
    ganancia.gain.value = 0;
    fuente.connect(ganancia);
    ganancia.connect(actx.destination);
  } catch (e) {
    console.warn("Sin audio para el video:", e);
    actx = null;
  }
}
function audioArrancar() {
  prepararAudio();
  if (!audio) return;
  actx?.resume();
  const ir = () => {
    const d = isFinite(audio.duration) ? audio.duration : 60;
    audio.currentTime = Math.max(0, Math.min(d * 0.3, d - DURACION - 1));
    audio.play().catch(() => {});
  };
  if (audio.readyState >= 1) ir(); else audio.addEventListener("loadedmetadata", ir, { once: true });
  if (ganancia) {
    const g = ganancia.gain, ahora = actx.currentTime;
    g.cancelScheduledValues(ahora);
    g.setValueAtTime(0, ahora);
    g.linearRampToValueAtTime(0.9, ahora + 0.8);
    g.setValueAtTime(0.9, ahora + DURACION - 1.5);
    g.linearRampToValueAtTime(0, ahora + DURACION);
  }
}
function audioParar() { audio?.pause(); }

/* ---------- Imagen, link y compartir ---------- */

function imagen() {
  return new Promise((ok) => {
    dibujarEn(DURACION);
    lienzo.toBlob(ok, "image/png");
  });
}
async function bajarImagen() {
  const b = await imagen();
  bajar(b, "mi-wrapped-pntv.png");
}
function bajar(blob, nombre) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = nombre;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}

const linkPropio = () => `${location.origin}${location.pathname}?w=${codificar(W_)}`;

function textoTweet() {
  const c = tema(W_.top[0]);
  return `Mi Wrapped de PNTV ${ANIO}: ${W_.m} minutos de piolada y mi tema #1 es "${c.cancion}" de ${c.artista} 🔥\n` +
    `Soy ${PERSONALIDADES[W_.p][0]}. ¿Y vos?\n#GVP2027`;
}

async function compartir() {
  const archivo = new File([await imagen()], "mi-wrapped-pntv.png", { type: "image/png" });
  try {
    await navigator.share({ files: [archivo], text: textoTweet() + "\n" + linkPropio() });
  } catch (e) { /* canceló */ }
}

function bloquear(on) {
  document.querySelectorAll("#acciones button").forEach((b) => (b.disabled = on));
  $("#play").hidden = true;
}

/* ---------- Arranque ---------- */

async function iniciar() {
  catalogo = await fetch("videos.json", { cache: "no-store" }).then((r) => r.json());
  const param = new URLSearchParams(location.search).get("w");
  W_ = param ? decodificar(param) : null;
  if (W_) { $("#amigo").hidden = false; $("#play").textContent = "▶ VER SU WRAPPED"; }
  else W_ = calcularMio();

  if (!W_.top.length) {
    $("#vacio").hidden = false;
    $("#play").hidden = true;
    await cargarImg("assets/logo.png");
    dibujarEn(1.4);
    return;
  }

  await Promise.all([
    cargarImg("assets/logo.png"), cargarImg("assets/logo-marca.png"),
    ...W_.top.map((id) => cargarImg(miniatura(tema(id).archivo))),
  ]);
  dibujarEn(DURACION); // de entrada se ve la tarjeta final
  $("#acciones").hidden = false;
  if (!W_.mio) { $("#compartir-x").hidden = true; $("#copiar").hidden = true; }
  else if (navigator.canShare && navigator.canShare({ files: [new File([""], "x.png", { type: "image/png" })] })) $("#compartir").hidden = false;

  $("#play").addEventListener("click", () => { $("#play").hidden = true; reproducir(); });
  $("#otra-vez").addEventListener("click", () => { $("#play").hidden = true; reproducir(); });
  $("#bajar-imagen").addEventListener("click", bajarImagen);
  $("#compartir").addEventListener("click", compartir);
  $("#copiar").addEventListener("click", async () => {
    try { await navigator.clipboard.writeText(linkPropio()); $("#copiar").textContent = "✔ ¡LINK COPIADO!"; }
    catch (e) { prompt("Copiá tu link:", linkPropio()); }
    setTimeout(() => ($("#copiar").textContent = "🔗 COPIAR LINK"), 2500);
  });
  $("#compartir-x").addEventListener("click", () => {
    const url = "https://x.com/intent/post?text=" + encodeURIComponent(textoTweet()) + "&url=" + encodeURIComponent(linkPropio());
    window.open(url, "_blank", "noopener");
  });
}

iniciar().catch((e) => { console.error(e); $("#vacio").hidden = false; });
