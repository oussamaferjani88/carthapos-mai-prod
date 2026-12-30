/** Gets the people photos of the home page from Unsplash, puts our screens on four of the devices, and saves them light.
 *  Run from frontend/, after screens.mjs: node scripts/home/photos.mjs */
import { createRequire } from "node:module";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
const { chromium } = createRequire(import.meta.url)("playwright-core");
const OUT = "src/assets/site/home/", TMP = "scripts/home/build/";
mkdirSync(TMP, { recursive: true });
const SCR = { counter: "cafe", boutique: "mode", salon: "salon", menu: "resto" };
const SC = (n) => "data:image/png;base64," + readFileSync(TMP + SCR[n] + ".png", "base64");
// name: [Unsplash photo, width it is saved at]; the four with a screen are in C below
const PHOTOS = { truck: ["1788416299417-3eae8ccb7bc2", 800], cafepos: ["1753351054379-9577966546ba", 900], bag: ["1753161028463-62a316670f2d", 800], rest: ["1777680174389-e98bc55d8265", 1200], fast: ["1619683909167-9a9336b7d86c", 1200], cafe: ["1753351052046-8c6818304a4f", 1200], bakery: ["1778790508237-3c6cb00f152a", 1200], shop: ["1556740767-414a9c4860c1", 1200], pharma: ["1580281657527-47f249e8f4df", 1200], market: ["1753354868616-544973e405c9", 1800] };
const WIDTH = { counter: 1200, boutique: 1000, salon: 1200, menu: 1200 };
const light = (from, name, width) => execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", from, "-vf", "scale=" + width + ":-2", "-c:v", "libwebp", "-quality", "76", OUT + "photo-" + name + ".webp"]);
await Promise.all(Object.entries(PHOTOS).map(async ([name, [id, width]]) => {
  const got = await fetch("https://images.unsplash.com/photo-" + id + "?w=" + width + "&q=90&fm=jpg");
  if (!got.ok) throw new Error(name + " " + got.status);
  writeFileSync(TMP + name + ".jpg", Buffer.from(await got.arrayBuffer()));
  light(TMP + name + ".jpg", name, width);
}));
// photo, height, corners of the screen, blur, what stays in front, extra
const C=[['counter','1778790624232-b10fec62de1b',1200,[[665,783],[990,724],[1100,946],[772,1026]],.6,[]],
['boutique','1787209516537-a8e66a1b4360',1200,[[655,748],[992,746],[1047,997],[700,1019]],.3,[[971,876],[976,870],[1025,855],[1062,846],[1062,940],[1030,922],[985,898],[972,886]]],
['salon','1556740738-b6a63e27c4df',1067,[[462,609],[655,643],[518,878],[339,778]],1.3,[]],
['menu','1778791672994-34708641cb9d',1200,[[660,647],[978,614],[1013,808],[696,867]],.4,[[944,660],[956,659],[987,677],[1025,698],[1100,744],[1100,802],[1049,804],[1010,792],[987,776],[970,744],[956,722],[958,702],[966,696],[945,671]],'<div style="position:absolute;left:836px;top:845px;width:64px;height:21px;background:#0e0e13;transform:rotate(-9deg);filter:blur(1px)"></div>']];
function H(q,w,h){const s=[[0,0],[w,0],[w,h],[0,h]],A=[],b=[];q.forEach(([X,Y],i)=>{const[x,y]=s[i];A.push([x,y,1,0,0,0,-x*X,-y*X],[0,0,0,x,y,1,-x*Y,-y*Y]);b.push(X,Y)});for(let i=0;i<8;i++){let p=i;for(let r=i;r<8;r++)if(Math.abs(A[r][i])>Math.abs(A[p][i]))p=r;[A[i],A[p]]=[A[p],A[i]];[b[i],b[p]]=[b[p],b[i]];for(let r=0;r<8;r++)if(r!==i){const f=A[r][i]/A[i][i];for(let c=i;c<8;c++)A[r][c]-=f*A[i][c];b[r]-=f*b[i]}}const m=b.map((v,i)=>v/A[i][i]);return[m[0],m[3],0,m[6],m[1],m[4],0,m[7],0,0,1,0,m[2],m[5],0,1]}
const br=await chromium.launch({channel:'msedge'});await Promise.all(C.map(async([n,id,h,q,bl,hand,x=''])=>{const p=await br.newPage({viewport:{width:1600,height:h}});const u=`https://images.unsplash.com/photo-${id}?w=1600&q=88`;await p.setContent(`<body style="margin:0;position:relative;overflow:hidden"><img src="${u}" style="position:absolute;width:1600px">${x}<img src="${SC(n)}" style="position:absolute;left:0;top:0;width:1280px;height:800px;transform-origin:0 0;transform:matrix3d(${H(q,1280,800)});filter:blur(${bl*2}px) brightness(.93)">${hand.length?`<img src="${u}" style="position:absolute;width:1600px;clip-path:polygon(${hand.map(a=>a.map(v=>v+'px').join(' ')).join(',')})">`:''}`,{waitUntil:'networkidle',timeout:40000});await p.screenshot({path:TMP+n+'.jpg',type:'jpeg',quality:92});light(TMP+n+'.jpg',n,WIDTH[n])}));await br.close()