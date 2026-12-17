"""Separa cada tema en 4 pistas (batería, bajo, resto y voz) con Demucs, usando la placa de video.

Las pistas se guardan comprimidas en separado/videoNN.npz (mono, 22 050 Hz, 16 bits)
para que generar_notas.py las use. Se hace una sola vez por tema.

Uso:  python herramientas/separar.py video05 video06   (o "todos")
"""
import json
import subprocess
import sys
import time
from pathlib import Path

import numpy as np
from scipy.signal import resample_poly

RAIZ = Path(__file__).resolve().parent.parent
CARPETA = RAIZ / "separado"
SR_SALIDA = 22050
_modelo = None


def modelo():
    global _modelo
    if _modelo is None:
        import torch
        from demucs.pretrained import get_model
        _modelo = get_model("htdemucs")
        _modelo.eval()
        if torch.cuda.is_available():
            _modelo.cuda()
    return _modelo


def fuente_de(vid):
    datos = json.loads((RAIZ / "videos.json").read_text(encoding="utf-8"))
    archivo = next(d["archivo"] for d in datos if d["archivo"].split("/")[-1].startswith(vid + "."))
    local = RAIZ / archivo
    return str(local) if local.exists() else archivo


def separar(vid, rehacer=False):
    destino = CARPETA / f"{vid}.npz"
    if destino.exists() and not rehacer:
        return destino
    import torch
    from demucs.apply import apply_model
    m = modelo()
    sr = m.samplerate  # 44 100
    crudo = subprocess.run(["ffmpeg", "-loglevel", "error", "-i", fuente_de(vid), "-ac", "2", "-ar", str(sr), "-f", "f32le", "-"],
                           capture_output=True, check=True).stdout
    wav = torch.from_numpy(np.frombuffer(crudo, dtype=np.float32).reshape(-1, 2).T.copy())
    ref = wav.mean(0)
    media, desvio = ref.mean(), ref.std() + 1e-8
    t0 = time.time()
    with torch.no_grad():
        disp = "cuda" if torch.cuda.is_available() else "cpu"
        pistas = apply_model(m, ((wav - media) / desvio)[None], device=disp, split=True, overlap=0.25, progress=False)[0]
    pistas = pistas * desvio + media
    salida = {}
    for nombre, p in zip(m.sources, pistas):
        mono = p.mean(0).cpu().numpy()
        mono = resample_poly(mono, 1, 2)  # 44 100 → 22 050
        salida[nombre] = np.clip(mono * 32767, -32768, 32767).astype(np.int16)
    CARPETA.mkdir(exist_ok=True)
    np.savez_compressed(destino, **salida)
    print(f"{vid}: separado en {time.time() - t0:.0f} s ({destino.stat().st_size / 1e6:.0f} MB)", flush=True)
    return destino


def cargar(vid):
    """Devuelve {'drums','bass','other','vocals'} como float32 a 22 050 Hz, o None si no está separado."""
    f = CARPETA / f"{vid}.npz"
    if not f.exists():
        return None
    d = np.load(f)
    return {k: d[k].astype(np.float32) / 32767 for k in d.files}


if __name__ == "__main__":
    ids = sys.argv[1:]
    if ids == ["todos"]:
        datos = json.loads((RAIZ / "videos.json").read_text(encoding="utf-8"))
        ids = [d["archivo"].split("/")[-1][:-4] for d in datos]
    for v in ids:
        separar(v)
