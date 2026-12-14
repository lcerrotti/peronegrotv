"""Servidor local para probar PeronegroTV.

Igual que `python -m http.server`, pero permite saltar a cualquier punto del
video (Range requests), como hace GitHub Pages. Uso:  python servidor.py
"""
import os
import re
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

PUERTO = 8080


class Handler(SimpleHTTPRequestHandler):
    def send_head(self):
        rango = self.headers.get("Range")
        ruta = self.translate_path(self.path)
        if not rango or not os.path.isfile(ruta):
            return super().send_head()
        m = re.match(r"bytes=(\d*)-(\d*)", rango)
        tam = os.path.getsize(ruta)
        if not m:
            return super().send_head()
        ini = int(m.group(1)) if m.group(1) else max(0, tam - int(m.group(2) or 0))
        fin = int(m.group(2)) if m.group(1) and m.group(2) else tam - 1
        fin = min(fin, tam - 1)
        if ini > fin:
            self.send_error(416)
            return None
        f = open(ruta, "rb")
        f.seek(ini)
        self.send_response(206)
        self.send_header("Content-Type", self.guess_type(ruta))
        self.send_header("Content-Range", f"bytes {ini}-{fin}/{tam}")
        self.send_header("Content-Length", str(fin - ini + 1))
        self.send_header("Accept-Ranges", "bytes")
        self.end_headers()
        self._restante = fin - ini + 1
        return f

    def copyfile(self, origen, destino):
        restante = getattr(self, "_restante", None)
        if restante is None:
            return super().copyfile(origen, destino)
        try:
            while restante > 0:
                bloque = origen.read(min(64 * 1024, restante))
                if not bloque:
                    break
                destino.write(bloque)
                restante -= len(bloque)
        except (BrokenPipeError, ConnectionResetError):
            pass


if __name__ == "__main__":
    os.chdir(os.path.dirname(os.path.abspath(__file__)))
    print(f"PeronegroTV en http://localhost:{PUERTO}  (Ctrl+C para cortar)")
    ThreadingHTTPServer(("", PUERTO), Handler).serve_forever()
