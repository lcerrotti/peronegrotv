"""Genera automáticamente las notas del juego de ritmo (Santy Hero) para un tema.

Las notas caen en los golpes que más se escuchan en la mezcla. Si el tema ya fue separado con
Demucs (herramientas/separar.py), el carril lo decide el instrumento que produjo cada golpe:
  carril 0: bombo y bajo   carril 1: redoblante   carril 2: voz   carril 3: guitarra, teclados y resto
Si no está separado, el carril sale de la banda de frecuencia (graves, medios, voz, agudos).

Uso:  python herramientas/generar_notas.py video22 video07 video28   (o "todos")
Sale: notas/videoNN.json  y actualiza notas/lista.json
"""
import json
import subprocess
import sys
from pathlib import Path

import numpy as np
from scipy.ndimage import maximum_filter1d, median_filter
from scipy.signal import butter, sosfiltfilt

RAIZ = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(Path(__file__).resolve().parent))
import separar  # noqa: E402
SR = 22050
HOP = 256
NFFT = 1024
CORRECCION = 0.027  # segundos que hay que sumar para que la nota caiga justo con el golpe (medido con clics)
FPS = SR / HOP  # cuadros de análisis por segundo (~86)

BANDAS = [(30, 160), (160, 700), (700, 3500), (3500, 11000)]
# Cuánto pesa cada banda al elegir notas: los graves siempre 'pegan' más fuerte,
# así que se los baja un poco y se les da más lugar a la voz y los agudos
PESOS = [1.0, 0.97, 1.08, 1.03]

# Con pistas separadas: (pista, banda baja, banda alta, peso) para cada carril.
# La voz y el redoblante pesan un poco más porque son lo que más se "siente" al tocar.
CARRILES_SEPARADOS = [
    ("drums", 30, 150, 1.0),      # bombo
    ("drums", 180, 2500, 1.06),   # redoblante
    ("vocals", 150, 5000, 1.12),  # voz
    ("other", 120, 8000, 0.94),   # guitarra, teclados, resto
]
# Qué porción de las notas le toca, como objetivo, a cada carril (bombo, redoblante, voz, resto).
# Si un instrumento no suena lo suficiente, su lugar lo ocupan los demás.
CUOTAS = [0.24, 0.24, 0.34, 0.18]
# Si un instrumento casi no está en el tema (temas sin batería, por ejemplo), su carril usa este reemplazo
REEMPLAZOS = [
    ("bass", 30, 300, 1.0),       # sin bombo: el bajo
    ("other", 2000, 8000, 1.0),   # sin redoblante: ataques agudos de guitarra, piano, etc.
    ("other", 300, 2000, 1.0),    # sin voz: la parte media del resto
    ("vocals", 2500, 8000, 1.0),  # sin resto: las consonantes de la voz
]
PISTA_CALLADA_DB = -30

# Modo de armado (se elige con --modo=...; el oficial es "mixta"). Los de prueba van a notas/variantes/<modo>/
#   instrumentos: cada carril sale de los golpes de su instrumento
#   mixta:        los golpes que más se escuchan en la mezcla; el carril lo decide qué instrumento lo produjo
#   bateria:      como instrumentos, pero la mayoría de las notas son bombo y redoblante
MODO = next((a.split("=", 1)[1] for a in sys.argv[1:] if a.startswith("--modo=")), "mixta")
CUOTAS_MODO = {"instrumentos": CUOTAS, "mixta": [0.27, 0.27, 0.28, 0.18], "bateria": [0.36, 0.36, 0.18, 0.10]}   # una pista más baja que esto (respecto de la mezcla) se considera que no suena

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


def armar(candidatos, duracion, cfg, periodo, fase, cuotas=None):
    """Elige las notas más fuertes respetando densidad, separaciones y (si hay) la porción de cada carril."""
    # Sin grilla fija: con un tempo apenas mal calculado, la grilla se desfasa a lo largo del tema.
    # Cada nota queda exactamente donde suena el golpe.
    lista = []
    for t, carril, fuerza in candidatos:
        if SIN_NOTAS_ANTES <= t <= duracion - SIN_NOTAS_FINAL:
            lista.append((t, carril, fuerza))
    lista.sort(key=lambda n: -n[2])           # primero las más fuertes
    maximo = int(cfg["densidad"] * (duracion - SIN_NOTAS_ANTES - SIN_NOTAS_FINAL))
    elegidas = []
    por_carril = [0, 0, 0, 0]
    usadas = set()
    # 1ª pasada respetando la porción de cada carril; 2ª pasada sin porciones para completar
    for tope in ([c * maximo * 1.1 for c in cuotas] if cuotas else None, None):
        for j, (t, carril, fuerza) in enumerate(lista):
            if len(elegidas) >= maximo:
                break
            if j in usadas or (tope and por_carril[carril] >= tope[carril]):
                continue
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
            por_carril[carril] += 1
            usadas.add(j)
        if not cuotas:
            break
    elegidas.sort()
    return [[round(t, 3), c] for t, c, _ in elegidas]


def volumen_db(x):
    """Volumen cada 50 ms, en dB relativos al volumen típico del tema."""
    paso = SR // 20
    n = len(x) // paso
    rms = np.sqrt((x[: n * paso].reshape(n, paso).astype(np.float64) ** 2).mean(axis=1) + 1e-12)
    db = 20 * np.log10(rms)
    return db - np.median(db)


def ajuste_fino(senales, bandas, candidatos):
    """Corre cada golpe al instante donde más sube la energía de su banda (resolución ~3 ms)."""
    hop = 64
    res = []
    for carril, ((lo, hi), x) in enumerate(zip(bandas, senales)):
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


def carril_por_instrumento(pistas, x, candidatos):
    """A cada golpe de la mezcla le asigna el carril del instrumento que más 'aparece' en ese instante."""
    fuentes = [("drums", 30, 150), ("drums", 180, 2500), ("vocals", 150, 5000), ("other", 120, 8000)]
    paso = SR // 20
    def nivel(y):
        n = len(y) // paso
        return np.sqrt((y[: n * paso].reshape(n, paso).astype(np.float64) ** 2).mean(axis=1) + 1e-12)
    mezcla = nivel(x)
    envs, vols = [], []
    for pista, lo, hi in fuentes:
        y = pistas[pista] + (pistas["bass"] if lo == 30 else 0)   # el bajo cuenta como "grave" junto al bombo
        envs.append(flujo(espectrograma(y), lo, hi))
        vols.append(np.clip(nivel(y) / mezcla, 0, 1.5))
    res = []
    for t, _, fuerza in candidatos:
        i = int((t - CORRECCION) * SR / HOP)
        j = min(len(mezcla) - 1, int(t * 20))
        puntaje = [e[max(0, i - 2): i + 3].max(initial=0) * np.sqrt(v[j]) for e, v in zip(envs, vols)]
        res.append((t, int(np.argmax(puntaje)), fuerza))
    return res


def procesar(vid):
    datos = json.loads((RAIZ / "videos.json").read_text(encoding="utf-8"))
    tema = next(d for d in datos if d["archivo"].split("/")[-1].startswith(vid + "."))
    archivo = tema["archivo"]
    local = RAIZ / archivo
    fuente = str(local) if local.exists() else archivo   # los del segundo depósito se leen de internet
    pistas = separar.cargar(vid)
    print(f"{vid}: {tema['cancion']} — analizando {'pistas separadas' if pistas else 'la mezcla'}…", flush=True)
    candidatos = []
    if pistas and MODO == "mixta":
        x = sum(pistas.values())
        duracion = len(x) / SR
        S = espectrograma(x)
        envolventes = [flujo(S, lo, hi) for lo, hi in BANDAS]
        for carril, env in enumerate(envolventes):
            idx = picos(env)
            if len(idx):
                puesto = (np.argsort(np.argsort(env[idx])) + 1) / len(idx)
                for i, p in zip(idx, puesto):
                    candidatos.append((i * HOP / SR + CORRECCION, carril, PESOS[carril] * float(p)))
        senales, bandas = [x] * len(BANDAS), BANDAS
    elif pistas:
        x = sum(pistas.values())
        duracion = len(x) / SR
        nivel_mezcla = np.median(20 * np.log10(np.sqrt(np.convolve(x.astype(np.float64) ** 2, np.ones(SR // 20) / (SR // 20), "valid")[:: SR // 20] + 1e-12)))
        senales, bandas, envolventes = [], [], []

        def del_carril(carril, pista, lo, hi, peso):
            y = pistas[pista]
            env = flujo(espectrograma(y), lo, hi)
            # volumen de la pista respecto de la mezcla: donde casi no suena, no hay notas
            paso = SR // 20
            n = len(y) // paso
            vol = 20 * np.log10(np.sqrt((y[: n * paso].reshape(n, paso).astype(np.float64) ** 2).mean(axis=1) + 1e-12)) - nivel_mezcla
            idx = picos(env)
            res = []
            if len(idx):
                ref = np.percentile(env[idx], 90) + 1e-9
                for i in idx:
                    t = i * HOP / SR + CORRECCION
                    if vol[min(len(vol) - 1, int(t * 20))] > PISTA_CALLADA_DB:
                        res.append((t, carril, peso * min(1.5, float(env[i]) / ref)))
            return y, env, res

        por_carril = []
        for carril, datos_carril in enumerate(CARRILES_SEPARADOS):
            y, env, res = del_carril(carril, *datos_carril)
            por_carril.append([y, (datos_carril[1], datos_carril[2]), env, res])
        # prueba en normal: si a un carril le tocan muy pocas notas, ese instrumento casi no está y se usa el reemplazo
        prueba = armar([n for p in por_carril for n in p[3]], duracion, DIFICULTADES["normal"], 1, 0, CUOTAS)
        cuenta = np.bincount([c for _, c in prueba], minlength=4)
        for carril in range(4):
            if cuenta[carril] < 0.45 * CUOTAS[carril] * len(prueba):
                r = REEMPLAZOS[carril]
                print(f"   carril {carril + 1}: pocas notas de {CARRILES_SEPARADOS[carril][0]} ({cuenta[carril]}), uso {r[0]} {r[1]}-{r[2]} Hz")
                y, env, res = del_carril(carril, *r)
                por_carril[carril] = [y, (r[1], r[2]), env, res]
        for y, banda, env, res in por_carril:
            candidatos += res
            senales.append(y); bandas.append(banda); envolventes.append(env)
    else:
        x = leer_audio(fuente)
        duracion = len(x) / SR
        S = espectrograma(x)
        envolventes = [flujo(S, lo, hi) for lo, hi in BANDAS]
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
        senales, bandas = [x] * len(BANDAS), BANDAS
    total = np.mean(envolventes, axis=0)
    periodo, fase = tempo_y_fase(total)
    # nada de notas donde el tema casi no suena
    vol = volumen_db(x)
    candidatos = [n for n in candidatos if vol[min(len(vol) - 1, int(n[0] * 20))] > SILENCIO_DB]
    candidatos = ajuste_fino(senales, bandas, candidatos)
    if pistas and MODO == "mixta":
        candidatos = carril_por_instrumento(pistas, x, candidatos)
    salida = {
        "video": vid, "duracion": round(duracion, 2), "bpm": round(60 / periodo, 1),
        "separado": bool(pistas), "dificultades": {},
    }
    for nombre, cfg in DIFICULTADES.items():
        notas = armar(candidatos, duracion, cfg, periodo, fase, CUOTAS_MODO[MODO] if pistas else None)
        # con pistas separadas cada carril es un instrumento: no se mezclan para "variar"
        salida["dificultades"][nombre] = notas if pistas else variar_carriles(notas)
    carpeta = RAIZ / "notas" if MODO == "mixta" else RAIZ / "notas" / "variantes" / MODO
    carpeta.mkdir(parents=True, exist_ok=True)
    (carpeta / f"{vid}.json").write_text(json.dumps(salida, separators=(",", ":")), encoding="utf-8")
    cuantas = {k: len(v) for k, v in salida["dificultades"].items()}
    por_carril = np.bincount([c for _, c in salida["dificultades"]["normal"]], minlength=4).tolist()
    print(f"   {salida['bpm']} bpm · notas {cuantas} · normal por carril {por_carril}")


def actualizar_lista():
    carpeta = RAIZ / "notas"
    ids = sorted(p.stem for p in carpeta.glob("video*.json"))
    (carpeta / "lista.json").write_text(json.dumps(ids), encoding="utf-8")


if __name__ == "__main__":
    ids = [a for a in sys.argv[1:] if not a.startswith("--")]
    if ids == ["todos"]:
        ids = [d["archivo"].split("/")[-1][:-4] for d in json.loads((RAIZ / "videos.json").read_text(encoding="utf-8"))]
    for v in ids:
        procesar(v)
    if MODO == "mixta":
        actualizar_lista()
