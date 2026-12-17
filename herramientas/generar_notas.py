"""Genera automáticamente las notas del juego de ritmo para un tema.

Escucha el audio, detecta los golpes (ataques) en 4 bandas de frecuencia
y los convierte en notas de 4 carriles, en fácil, normal y difícil.

  carril 0: graves (bombo, bajo)      carril 1: medios-graves (redoblante, guitarra)
  carril 2: medios-agudos (voz)       carril 3: agudos (platillos)

Uso:  python herramientas/generar_notas.py video22 video07 video28
Sale: notas/videoNN.json  y actualiza notas/lista.json
Solo usa numpy, scipy y ffmpeg.
"""
import json
import subprocess
import sys
from pathlib import Path

import numpy as np
from scipy.ndimage import maximum_filter1d, median_filter
from scipy.signal import butter, sosfiltfilt

RAIZ = Path(__file__).resolve().parent.parent
SR = 22050
HOP = 256
NFFT = 1024
CORRECCION = 0.027  # segundos que hay que sumar para que la nota caiga justo con el golpe (medido con clics)
FPS = SR / HOP  # cuadros de análisis por segundo (~86)

BANDAS = [(30, 160), (160, 700), (700, 3500), (3500, 11000)]
# Cuánto pesa cada banda al elegir notas: los graves siempre 'pegan' más fuerte,
# así que se los baja un poco y se les da más lugar a la voz y los agudos
PESOS = [1.0, 0.97, 1.08, 1.03]

# Por dificultad: notas por segundo como máximo, separación mínima entre notas (s),
# separación mínima en el mismo carril (s), cuántas notas simultáneas se permiten
DIFICULTADES = {
    "facil":   {"densidad": 1.3, "gap": 0.36, "gap_carril": 0.50, "acordes": 1},
    "normal":  {"densidad": 2.4, "gap": 0.20, "gap_carril": 0.28, "acordes": 1},
    "dificil": {"densidad": 3.8, "gap": 0.12, "gap_carril": 0.17, "acordes": 2},
}
SIN_NOTAS_ANTES = 2.0   # segundos del principio sin notas
SIN_NOTAS_FINAL = 1.5   # segundos del final sin notas
SILENCIO_DB = -28       # sin notas donde el tema está este volumen por debajo de lo normal (finales que se apagan)
AJUSTE_FINO = 0.04      # cada nota se corre al arranque exacto de su golpe, buscando hasta ±40 ms


def leer_audio(fuente):
    crudo = subprocess.run(
        ["ffmpeg", "-loglevel", "error", "-i", fuente, "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"],
        capture_output=True, check=True).stdout
    return np.frombuffer(crudo, dtype=np.float32)


def espectrograma(x):
    ventana = np.hanning(NFFT).astype(np.float32)
    n = 1 + (len(x) - NFFT) // HOP
    cuadros = np.lib.stride_tricks.as_strided(x, shape=(n, NFFT), strides=(x.strides[0] * HOP, x.strides[0]))
    return np.abs(np.fft.rfft(cuadros * ventana, axis=1))


def flujo(S, lo, hi):
    """Cuánto 'aparece' de golpe en una banda: diferencia positiva del espectro en escala log."""
    f = np.fft.rfftfreq(NFFT, 1 / SR)
    banda = np.log1p(100 * S[:, (f >= lo) & (f < hi)])
    d = np.maximum(0, np.diff(banda, axis=0, prepend=banda[:1])).sum(axis=1)
    d = d - median_filter(d, size=int(FPS * 1.5))     # saca el "piso" de cada parte del tema
    d = np.maximum(d, 0)
    return d / (np.percentile(d, 99.5) + 1e-9)


def picos(env, umbral=0.12, separacion=0.09):
    vecindad = max(1, int(separacion * FPS))
    es_max = env == maximum_filter1d(env, size=2 * vecindad + 1)
    idx = np.where(es_max & (env > umbral))[0]
    return idx


def tempo_y_fase(env):
    """Pulso del tema por autocorrelación (60-180 bpm) y en qué momento cae el primer pulso."""
    e = env - env.mean()
    ac = np.correlate(e, e, mode="full")[len(e) - 1:]
    lags = np.arange(len(ac)) / FPS
    validos = (lags >= 60 / 180) & (lags <= 60 / 60)
    # preferimos tempos cerca de 110 bpm (evita elegir la mitad o el doble)
    peso = np.exp(-0.5 * (np.log2((60 / np.maximum(lags, 1e-6)) / 110) / 0.9) ** 2)
    lag = np.argmax(np.where(validos, ac * peso, -np.inf))
    periodo = lag / FPS
    fases = np.linspace(0, periodo, 64, endpoint=False)
    t = np.arange(len(env)) / FPS
    puntajes = [env[np.clip(np.round((np.arange(fase, t[-1], periodo)) * FPS).astype(int), 0, len(env) - 1)].sum() for fase in fases]
    return periodo, fases[int(np.argmax(puntajes))]


def armar(candidatos, duracion, cfg, periodo, fase):
    """Elige las notas más fuertes respetando densidad y separaciones."""
    # Sin grilla fija: con un tempo apenas mal calculado, la grilla se desfasa a lo largo del tema.
    # Cada nota queda exactamente donde suena el golpe.
    lista = []
    for t, carril, fuerza in candidatos:
        if SIN_NOTAS_ANTES <= t <= duracion - SIN_NOTAS_FINAL:
            lista.append((t, carril, fuerza))
    lista.sort(key=lambda n: -n[2])           # primero las más fuertes
    maximo = int(cfg["densidad"] * (duracion - SIN_NOTAS_ANTES - SIN_NOTAS_FINAL))
    elegidas = []
    tiempos = np.array([])
    for t, carril, fuerza in lista:
        if len(elegidas) >= maximo:
            break
        cerca = [n for n in elegidas if abs(n[0] - t) < cfg["gap_carril"]]
        if any(n[1] == carril for n in cerca):
            continue
        simultaneas = [n for n in elegidas if abs(n[0] - t) < 0.03]
        separadas = [n for n in elegidas if 0.03 <= abs(n[0] - t) < cfg["gap"]]
        if separadas or len(simultaneas) >= cfg["acordes"]:
            continue
        if simultaneas:
            t = simultaneas[0][0]             # acorde: exactamente al mismo tiempo
        elegidas.append((t, carril, fuerza))
    elegidas.sort()
    return [[round(t, 3), c] for t, c, _ in elegidas]


def volumen_db(x):
    """Volumen cada 50 ms, en dB relativos al volumen típico del tema."""
    paso = SR // 20
    n = len(x) // paso
    rms = np.sqrt((x[: n * paso].reshape(n, paso).astype(np.float64) ** 2).mean(axis=1) + 1e-12)
    db = 20 * np.log10(rms)
    return db - np.median(db)


def ajuste_fino(x, candidatos):
    """Corre cada golpe al instante donde más sube la energía de su banda (resolución ~3 ms)."""
    hop = 64
    res = []
    for carril, (lo, hi) in enumerate(BANDAS):
        sos = butter(4, [lo, min(hi, SR / 2 - 100)], btype="band", fs=SR, output="sos")
        y = sosfiltfilt(sos, x.astype(np.float64))
        e = np.sqrt(np.convolve(y ** 2, np.ones(hop * 2) / (hop * 2), mode="same")[::hop] + 1e-12)
        sube = np.diff(20 * np.log10(e), prepend=0)
        r = int(AJUSTE_FINO * SR / hop)
        for t, c, fuerza in candidatos:
            if c != carril:
                continue
            i = int(t * SR / hop)
            i0, i1 = max(0, i - r), min(len(sube), i + r + 1)
            if i1 - i0 > 2:
                k = i0 + int(np.argmax(sube[i0:i1]))
                if sube[k] > 1.0:           # solo si hay un arranque claro (más de 1 dB de subida)
                    t = k * hop / SR
            res.append((t, c, fuerza))
    return res


def variar_carriles(notas):
    """Si un carril se repite mucho seguido, alterna con el vecino para que no sea monótono."""
    racha = 0
    for i in range(1, len(notas)):
        if notas[i][1] == notas[i - 1][1] and notas[i][0] != notas[i - 1][0]:
            racha += 1
            if racha >= 3:
                c = notas[i][1]
                notas[i][1] = c + 1 if c < 3 and (i % 2 or c == 0) else c - 1
                racha = 0
        else:
            racha = 0
    return notas


def procesar(vid):
    datos = json.loads((RAIZ / "videos.json").read_text(encoding="utf-8"))
    tema = next(d for d in datos if d["archivo"].split("/")[-1].startswith(vid + "."))
    archivo = tema["archivo"]
    local = RAIZ / archivo
    fuente = str(local) if local.exists() else archivo   # los del segundo depósito se leen de internet
    print(f"{vid}: {tema['cancion']} — analizando…", flush=True)
    x = leer_audio(fuente)
    duracion = len(x) / SR
    S = espectrograma(x)
    envolventes = [flujo(S, lo, hi) for lo, hi in BANDAS]
    total = np.mean(envolventes, axis=0)
    periodo, fase = tempo_y_fase(total)
    candidatos = []
    for carril, env in enumerate(envolventes):
        idx = picos(env)
        if not len(idx):
            continue
        # Cada banda compite con sus propios golpes, ordenados del más fuerte al más débil (0 a 1):
        # así los graves, que siempre pegan más fuerte, no les sacan el lugar a la voz y los agudos.
        orden = np.argsort(np.argsort(env[idx]))
        puesto = (orden + 1) / len(idx)
        for i, p in zip(idx, puesto):
            candidatos.append((i * HOP / SR + CORRECCION, carril, PESOS[carril] * float(p)))
    # nada de notas donde el tema casi no suena
    vol = volumen_db(x)
    candidatos = [n for n in candidatos if vol[min(len(vol) - 1, int(n[0] * 20))] > SILENCIO_DB]
    candidatos = ajuste_fino(x, candidatos)
    salida = {
        "video": vid, "duracion": round(duracion, 2), "bpm": round(60 / periodo, 1),
        "dificultades": {},
    }
    for nombre, cfg in DIFICULTADES.items():
        salida["dificultades"][nombre] = variar_carriles(armar(candidatos, duracion, cfg, periodo, fase))
    carpeta = RAIZ / "notas"
    carpeta.mkdir(exist_ok=True)
    (carpeta / f"{vid}.json").write_text(json.dumps(salida, separators=(",", ":")), encoding="utf-8")
    cuantas = {k: len(v) for k, v in salida["dificultades"].items()}
    por_carril = np.bincount([c for _, c in salida["dificultades"]["normal"]], minlength=4).tolist()
    print(f"   {salida['bpm']} bpm · notas {cuantas} · normal por carril {por_carril}")


def actualizar_lista():
    carpeta = RAIZ / "notas"
    ids = sorted(p.stem for p in carpeta.glob("video*.json"))
    (carpeta / "lista.json").write_text(json.dumps(ids), encoding="utf-8")


if __name__ == "__main__":
    for v in sys.argv[1:]:
        procesar(v)
    actualizar_lista()
