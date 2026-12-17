# PeronegroTV

Canal de memes con IA las 24 horas, en loop y **sincronizado para todos**: la página usa la hora actual para saber qué video toca y en qué segundo, así que no necesita servidor.

## Cambiar los títulos

Todo está en `videos.json`. Cada bloque es un video, en el orden en que salen al aire:

```json
{
  "archivo": "videos/video01.mp4",
  "artista": "Nombre del artista",
  "cancion": "Nombre de la canción",
  "album": "Álbum (opcional)",
  "anio": 1987,
  "sello": "Sello (opcional)",
  "director": "Director (opcional)"
}
```

Los campos que dejes vacíos (`""`) no aparecen en el banner. La duración se lee sola del video.
Ojo con las comas: entre bloque y bloque va una coma, y después del último no.

## Agregar más videos

1. Copiá el `.mp4` en `videos/` con un nombre sin espacios, por ejemplo `video14.mp4`.
2. Agregá un bloque en `videos.json` con `"archivo": "videos/video14.mp4"`.
3. Subí los cambios a GitHub (ver más abajo).

Para cambiar el orden, mové los bloques. Para sacar un video, borrá su bloque.

### Comprimir los videos

GitHub no acepta archivos de más de 100 MB. Con esto quedan livianos en 720p:

```powershell
ffmpeg -i original.mp4 -vf "scale=-2:720" -c:v libx264 -crf 26 -preset slow -c:a aac -b:a 128k -movflags +faststart videos/mi-meme.mp4
```

## Probar en tu compu

```powershell
python servidor.py
```

Después abrí http://localhost:8080. Si abrís `index.html` con doble clic no funciona, porque el navegador bloquea la lectura de `videos.json`. Usá `servidor.py` y no `python -m http.server`, porque ese no deja saltar dentro del video y se desincroniza.

## Publicar en GitHub Pages

1. Creá un repo público llamado `peronegrotv` en https://github.com/new (cuenta `lcerrotti`).
2. Subí los archivos:

```powershell
git init
git add .
git commit -m "PeronegroTV al aire"
git branch -M main
git remote add origin https://github.com/lcerrotti/peronegrotv.git
git push -u origin main
```

3. En el repo, andá a **Settings → Pages**, elegí **Deploy from a branch**, branch `main`, carpeta `/ (root)` y guardá.
4. En uno o dos minutos queda en **https://lcerrotti.github.io/peronegrotv/**

Cada vez que cambies títulos o agregues videos:

```powershell
git add .
git commit -m "Nueva programación"
git push
```

En uno o dos minutos se actualiza la página.

## Atajos

- **F** o doble clic: pantalla completa
- **M**: silenciar

## Ajustes

Al principio de `canal.js`, en `CONFIG`, podés cambiar cuándo aparece y se va el banner, cuánto dura la pantalla de "A continuación" y cuántos temas muestra.

## Nuestras canciones

`canciones.html` muestra las dos presentaciones (`videos/promo1.mp4` y `videos/promo2.mp4`) y abajo todos los temas de `videos.json` para reproducirlos uno por uno. Las miniaturas están en `assets/miniaturas/` con el mismo nombre que cada video. Si agregás un tema nuevo, generá su miniatura:

```powershell
ffmpeg -ss 30 -i videos/video16.mp4 -frames:v 1 -vf "scale=480:270:force_original_aspect_ratio=increase,crop=480:270" assets/miniaturas/video16.jpg
```

## Segundo depósito de videos

El sitio principal llegó al límite de 1 GB de GitHub Pages. Desde el tema 26 en adelante, los videos
viven en otro repositorio: **lcerrotti/pntv-videos2** (https://lcerrotti.github.io/pntv-videos2/).
En `videos.json` esos temas usan la dirección completa, por ejemplo
`"archivo": "https://lcerrotti.github.io/pntv-videos2/videos/video26.mp4"`.
Las miniaturas siguen en `assets/miniaturas/` de este repo. Ese segundo depósito también tiene 1 GB.

## Santy Hero (el juego)
`ritmo.html` es el juego de ritmo: se elige tema y dificultad y se juega en pantalla completa
(PC con las teclas D F J K, celular tocando los carriles).

Las notas de cada tema están en `notas/videoNN.json` y se generan solas a partir del audio,
en dos pasos:

```
python herramientas/separar.py video33 video34
python herramientas/generar_notas.py video33 video34
```

1. `separar.py` divide el tema en batería, bajo, voz y resto con Demucs (usa la placa de video,
   unos segundos por tema). Las pistas quedan en `separado/` (no se sube a GitHub).
2. `generar_notas.py` arma las notas: caen en los golpes que más se escuchan en la canción, y el
   carril lo decide el instrumento (1 bombo y bajo, 2 redoblante, 3 voz, 4 guitarra y resto).
   Escribe fácil, normal y difícil, y agrega el tema al menú (`notas/lista.json`).
   Si un tema no está separado, el carril sale de la banda de frecuencia.

Necesita PyTorch con CUDA y Demucs (`pip install demucs`). Con `todos` en vez de los videos
procesa el catálogo entero.
Cada vez que se sube un tema nuevo hay que correrlo. Si se cambia un video ya subido
(recorte, otra compresión), hay que volver a generar sus notas.

En el juego, `-` y `+` corren las notas de a 10 ms por si el sonido llega tarde (auriculares Bluetooth).

## Mi Wrapped
`wrapped.html` arma el resumen del año de cada persona con lo que escuchó en ese navegador
(`historial.js` lo guarda en el navegador; no se sube a ningún lado).
