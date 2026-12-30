# Pictures of the home page

- `screens.mjs` draws nine POS screens. They are invented designs for the page, not captures of the till, and show only what the product does.
  The five shown large are saved in French and English (`screen-*-fr.webp`, `screen-*-en.webp`); the others go on the devices in the photos.
- `photos.mjs` gets the people photos from Unsplash (free licence: commercial use, no credit needed; the photo ids are in the file), puts our
  screens on the devices of four of them and saves everything in `src/assets/site/home`.

From `frontend/`, with ffmpeg and Microsoft Edge installed:

    node scripts/home/screens.mjs
    node scripts/home/photos.mjs

`build/` is a working folder and is not committed. No photo appears twice on the page.

`samples.mjs` gets the product photos of the editor's sample shop (`src/assets/samples`, used by `pos-builder/demo/samplePhotos.ts`).
