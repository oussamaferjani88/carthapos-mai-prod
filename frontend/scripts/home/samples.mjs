/** Gets the product photos of the editor's sample shop from Unsplash (free licence: commercial use, no
 *  credit needed) and saves them small. Only the editor uses them, never the till.
 *  Run from frontend/, with ffmpeg installed: node scripts/home/samples.mjs */
import { execFileSync } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
const OUT = "src/assets/samples/", TMP = "scripts/home/build/";
const PHOTOS = {
  pizza: "1513104890138-7c749659a591", burger: "1568901346375-23c9450c58cd", salade: "1512621776951-a57141f2eefd",
  frites: "1573080496219-bb080dd4f877", poulet: "1598515214211-89d3c73ae83b", soupe: "1547592166-23ac45744acd",
  sandwich: "1528735602780-2552fd46c7af", poisson: "1519708227418-c8fd9a32b7a2", jus: "1600271886742-f049cd451bba",
  cafe: "1509042239860-f550ce710b93", capp: "1572442388796-11668a67e53d", croissant: "1555507036-ab1f4038808a",
  gateau: "1578985545062-69928b1d9587", the: "1556679343-c7306c1976bc", donuts: "1551024601-bec78aea704b", tiramisu: "1571877227200-a0d98ea607e9",
  mojito: "1551538827-9c037cb4f32a", glace: "1497034825429-c343d7c6a68f", tee: "1521572163474-6864f9cf17ab", veste: "1551028719-00167b16eac5",
  shoes: "1614252235316-8c857d38b5f4", sac: "1590874103328-eac38a683ce7", lunettes: "1511499767150-a48a237f0083", montre: "1523275335684-37898b6baf30",
  robe: "1595777457583-95e059d581b8", jean: "1542272604-787c3835535d", chapeau: "1521369909029-2afed882baee",
};
mkdirSync(OUT, { recursive: true });
mkdirSync(TMP, { recursive: true });
await Promise.all(Object.entries(PHOTOS).map(async ([name, id]) => {
  const got = await fetch(`https://images.unsplash.com/photo-${id}?w=480&h=360&fit=crop&q=85&fm=jpg`);
  if (!got.ok) throw new Error(`${name} ${got.status}`);
  const raw = `${TMP}sample-${name}.jpg`;
  writeFileSync(raw, Buffer.from(await got.arrayBuffer()));
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", raw, "-c:v", "libwebp", "-quality", "72", `${OUT}${name}.webp`]);
  rmSync(raw);
}));
