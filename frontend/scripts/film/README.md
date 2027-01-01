# The film of the home page

The home page now plays the owner's own film (`src/assets/site/film.mp4`). This one is no longer on the site; its videos are in the git history (commit bdb6857).

`src/assets/site/film-*.mp4` is drawn by these files, not filmed. Run from `frontend/`, on a PC with Edge and ffmpeg:

1. `node scripts/film/screens.mjs`: the screens of the POS seen in the film.
2. `node scripts/film/render.mjs fr` then `en`: 535 pictures each (about 25 minutes a language on a small graphics chip).
   It goes on where it stopped: delete `build/<language>` after a change. `render.mjs fr 480 482` draws two pictures, to check.
3. For each language, the film, its small copy for phones and the picture shown when nothing may move:

```
ffmpeg -y -framerate 30 -i scripts/film/build/fr/%04d.jpg -vf "format=gbrp,drawbox=w=iw/64:h=ih:color=black:t=fill:enable='lt(t,10.98)',drawbox=x=iw-iw/64:w=iw/64:h=ih:color=black:t=fill:enable='lt(t,10.98)',scale=out_color_matrix=bt709:out_range=tv,format=yuv420p" -c:v libx264 -preset slow -crf 23 -colorspace bt709 -color_primaries bt709 -color_trc bt709 -color_range tv -movflags +faststart src/assets/site/film-fr.mp4
ffmpeg -y -i src/assets/site/film-fr.mp4 -vf scale=854:-2 -c:v libx264 -preset slow -crf 24 -movflags +faststart src/assets/site/film-fr-small.mp4
ffmpeg -y -i scripts/film/build/fr/0510.jpg -c:v libwebp -quality 80 src/assets/site/film-fr.webp
```

The words in the picture are `W_` in `film.html` and `FR` in `screens.mjs`. The last message and its button are not in the film:
they are real text, in `src/components/site/Film.tsx` and `src/content/site.ts`.
