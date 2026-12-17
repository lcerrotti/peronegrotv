/* PeronegroTV · historial personal para el Wrapped.
   Se guarda solo en este navegador (localStorage): nada viaja a ningún servidor.
   Uso: PNTVHistorial.seguir(elementoVideo, () => "video05") */

(function () {
  const CLAVE = "pntv-historial";
  const PARA_CONTAR = 30; // segundos escuchados para sumar una "vez"

  function leer() {
    try {
      const h = JSON.parse(localStorage.getItem(CLAVE) || "null");
      if (h && h.t) return h;
    } catch (e) { /* datos rotos: arrancamos de cero */ }
    return { desde: Date.now(), t: {}, n: {}, h: new Array(24).fill(0), d: [] };
  }

  let datos = leer();
  let sucio = false;
  function guardar() {
    if (!sucio) return;
    sucio = false;
    try { localStorage.setItem(CLAVE, JSON.stringify(datos)); } catch (e) { /* sin espacio o modo privado */ }
  }
  setInterval(guardar, 5000);
  addEventListener("pagehide", guardar);
  document.addEventListener("visibilitychange", () => { if (document.hidden) guardar(); });

  function sumar(id, dt) {
    datos.t[id] = (datos.t[id] || 0) + dt;
    const ahora = new Date();
    datos.h[ahora.getHours()] = (datos.h[ahora.getHours()] || 0) + dt;
    const dia = `${ahora.getFullYear()}-${String(ahora.getMonth() + 1).padStart(2, "0")}-${String(ahora.getDate()).padStart(2, "0")}`;
    if (datos.d[datos.d.length - 1] !== dia && !datos.d.includes(dia)) {
      datos.d.push(dia);
      if (datos.d.length > 400) datos.d.shift();
    }
    sucio = true;
  }

  function seguir(video, idActual) {
    let ultimoT = 0, escuchado = 0, contado = false, id = null;
    const reiniciar = () => { ultimoT = 0; escuchado = 0; contado = false; id = null; };
    video.addEventListener("loadstart", reiniciar);
    video.addEventListener("seeking", () => { ultimoT = video.currentTime; });
    video.addEventListener("timeupdate", () => {
      const t = video.currentTime, dt = t - ultimoT;
      ultimoT = t;
      if (video.paused || dt <= 0 || dt > 1.5) return;
      const ahora = idActual();
      if (!ahora) return;
      if (ahora !== id) { id = ahora; escuchado = 0; contado = false; }
      sumar(id, dt);
      escuchado += dt;
      if (!contado && escuchado >= PARA_CONTAR) {
        contado = true;
        datos.n[id] = (datos.n[id] || 0) + 1;
      }
    });
  }

  window.PNTVHistorial = {
    seguir,
    datos: () => { guardar(); return (datos = leer()); },
  };
})();
