// Draws the film picture by picture: see README.md.
import { chromium } from "playwright-core";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const here = fileURLToPath(new URL(".", import.meta.url));
const FPS = 30;
const [language = "fr", from = "0", to = "535", width = "1600", samples = "24"] = process.argv.slice(2);
const out = `${here}build/${language}`;
mkdirSync(out, { recursive: true });

const browser = await chromium.launch({ channel: "msedge", args: ["--use-angle=d3d11"] });
const page = await browser.newPage({ viewport: { width: +width, height: (+width * 9) / 16 } });
page.on("pageerror", (error) => console.error(error.message));
await page.route("http://film.local/**", (route) => {
  const path = new URL(route.request().url()).pathname;
  const file = path === "/" ? `${here}film.html`
    : path.startsWith("/l/") ? `${here}build/${path.slice(3)}`
    : `${here}../../node_modules/${path.slice(3)}`;
  if (!existsSync(file)) return route.fulfill({ status: 404 });
  const type = file.endsWith(".js") ? "text/javascript" : file.endsWith(".html") ? "text/html" : "image/png";
  return route.fulfill({ body: readFileSync(file), contentType: type });
});
await page.goto(`http://film.local/?ss=1&w=${width}&lang=${language}`);
await page.waitForFunction("window.ready", null, { timeout: 60000 });
for (let i = +from; i < +to; i++) {
  const file = `${out}/${String(i).padStart(4, "0")}.jpg`;
  if (existsSync(file)) continue;
  const picture = await page.evaluate(([t, n, fps]) => {
    window.frame(t, n, fps);
    return document.querySelector("canvas").toDataURL("image/jpeg", 0.93);
  }, [i / FPS, +samples, FPS]);
  writeFileSync(file, Buffer.from(picture.split(",")[1], "base64"));
}
await browser.close();
