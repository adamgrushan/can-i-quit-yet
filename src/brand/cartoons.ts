// The header cartoons: the couple on walkers in the waiting room, cheering
// (YES!) or drooping (NOT YET.). Ported from the brand doc (draft 7). Each
// scene is an SVG string with characters and props only, no backdrop: the
// header's own background plays the wall. Animation classes start with "cz-"
// and run when the wrapper has the "play" class (see styles.css).
//
// Calculate plays a transition from the waiting room: they stand up, shuffle
// out to their walkers and take them. For YES! the couch flies off and they
// walk in and cheer, facing front. For NOT YET. the couch slides away left as
// the office slides in, then, at --cut, it cuts to the side view: they sulk.

export type HeaderState = "wait" | "yes" | "no";
/** Who's in the cartoon: one person (no spouse in the plan) or the couple. */
export type Cast = "one" | "two";

const INK = "#1b1b1b";

/** Tennis ball: optic yellow, white seams, thin olive edge, soft shading. */
function ball(x: number, y: number, r: number) {
  const pt = (a: number) =>
    `${(x + r * 0.72 * Math.cos((a * Math.PI) / 180)).toFixed(2)},${(y + r * 0.72 * Math.sin((a * Math.PI) / 180)).toFixed(2)}`;
  return (
    `<circle cx="${x}" cy="${y}" r="${r}" fill="#d4e935" stroke="#7d8c14" stroke-width="${Math.max(0.9, r * 0.1).toFixed(2)}"/>` +
    `<path d="M${pt(10)} A${r * 0.72},${r * 0.72} 0 0 1 ${pt(110)}" fill="none" stroke="#a9bd1c" stroke-width="${(r * 0.38).toFixed(2)}" stroke-linecap="round" opacity=".75"/>` +
    `<circle cx="${x - r * 0.38}" cy="${y - r * 0.42}" r="${r * 0.2}" fill="#fff" opacity=".55"/>` +
    `<path d="M${x - r * 0.62},${y - r * 0.78} Q${x - r * 0.02},${y} ${x - r * 0.62},${y + r * 0.78} M${x + r * 0.62},${y - r * 0.78} Q${x + r * 0.02},${y} ${x + r * 0.62},${y + r * 0.78}" fill="none" stroke="#fff" stroke-width="${(r * 0.17).toFixed(2)}" stroke-linecap="round"/>`
  );
}

/* Drawing kit: each part draws its black outline, then its fill, back to front. */
const O = 2.4;
const CAP = 'stroke-linecap="round" stroke-linejoin="round"';
const L = (d: string, c: string, w: number) =>
  `<path d="${d}" fill="none" stroke="${INK}" stroke-width="${w + 2 * O}" ${CAP}/><path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" ${CAP}/>`;
const S = (d: string, c: string) =>
  `<path d="${d}" fill="${c}" stroke="${INK}" stroke-width="${2 * O}" stroke-linejoin="round"/>`;
const C = (x: number, y: number, r: number, c: string) =>
  `<circle cx="${x}" cy="${y}" r="${r}" fill="${c}" stroke="${INK}" stroke-width="${2 * O}"/>`;
const line = (d: string, c: string, w: number) => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" ${CAP}/>`;

const A = {
  skin: "#ffc9a3",
  nose: "#ffb48a",
  skin2: "#e3a271",
  nose2: "#d8915d",
  hair: "#fff",
  herHair: "#ece6ff",
  hisTop: "#3ba3e0",
  hisTop2: "#2a86c0",
  pants: "#9a7650",
  shoe: "#3a2a20",
  herTop: "#f59ac2",
  herTop2: "#e27aa8",
  dress: "#ef4b3c",
  walker: "#dfe5ea",
  walkerFar: "#aab5c0",
  grip: "#3a3a3a",
  glass: "rgba(255,255,255,.55)",
  blush: "#ff6b6b",
  bag: "#7a4fc0",
  clasp: "#ffd23f",
};

/** How a him-shaped figure is dressed: as him, or as the one person shown alone. */
interface Look {
  top: string;
  top2: string;
  /** His white mustache. */
  mustache: boolean;
  /** Short white tufts on top (he's bald on top). */
  tufts: boolean;
}

const HIM: Look = { top: A.hisTop, top2: A.hisTop2, mustache: true, tufts: false };
/** Shown when there's no spouse: an older person who reads as neither him nor her. */
const SOLO: Look = { top: "#9a7be0", top2: "#7d5cc8", mustache: false, tufts: true };

/* ---- Side view (standing at their walkers) ---- */

function walker(x0: number, x1: number, top: number, dy: number, col: string) {
  const y = (t: number) => t - dy;
  const mid = top * 0.45;
  return (
    L(`M${x0},${y(top)} L${x0 - 4},${y(-12)}`, col, 5) +
    L(`M${x1},${y(top)} L${x1 + 6},${y(-12)}`, col, 5) +
    L(`M${x0 - 1},${y(mid)} L${x1 + 3},${y(mid)}`, col, 4.5) +
    L(`M${x0 - 2},${y(top)} L${x1},${y(top)}`, col, 5) +
    L(`M${x0},${y(top)} L${x0 + 14},${y(top)}`, A.grip, 8) +
    ball(x0 - 4, y(-9.5), 9.5) +
    ball(x1 + 6, y(-9.5), 9.5)
  );
}

function hisHead(look: Look) {
  return (
    C(42, -184, 20, A.skin) + C(24, -192, 6, A.hair) + C(22, -182, 6.5, A.hair) + C(25, -172, 5.5, A.hair) +
    (look.tufts ? C(30, -201, 6, A.hair) + C(39, -205, 6.5, A.hair) + C(48, -204, 5.5, A.hair) : "") +
    C(32, -181, 5, A.skin) +
    L("M47,-198 L58,-200", A.hair, 4) +
    `<circle cx="54" cy="-189" r="7.5" fill="${A.glass}" stroke="${INK}" stroke-width="2.4"/>` +
    line("M46.5,-188 L34,-185", INK, 2) +
    `<circle cx="55.5" cy="-189" r="1.9" fill="${INK}"/>` +
    C(62, -181, 6.5, A.nose) +
    (look.mustache ? L("M50,-172 Q57,-167 65,-172", A.hair, 5) : "") +
    line("M53,-164 Q57,-161 61,-164", INK, 2)
  );
}

function herHead() {
  let s = C(34, -163, 17, A.skin2);
  for (const [x, y, r] of [[20, -172, 8], [28, -180, 8.5], [38, -182, 8], [47, -177, 6.5], [16, -161, 7.5], [20, -150, 6]]) s += C(x, y, r, A.herHair);
  return (
    s +
    C(26, -160, 4.2, A.skin2) +
    `<circle cx="26" cy="-154" r="2.2" fill="#fff" stroke="${INK}" stroke-width="1"/>` +
    `<circle cx="44" cy="-166" r="6.5" fill="${A.glass}" stroke="${INK}" stroke-width="2.2"/>` +
    line("M37.5,-165 L28,-162", INK, 1.8) +
    `<circle cx="45.5" cy="-166" r="1.7" fill="${INK}"/>` +
    C(52, -160, 4.5, A.nose2) +
    `<circle cx="43" cy="-155" r="3.8" fill="${A.blush}" opacity=".6"/>` +
    line("M43,-150 Q47,-147 51,-150", INK, 1.8)
  );
}

/** A side-view figure: walkers (which stay put) and the person (who moves). */
interface Side {
  walkers: string;
  person: string;
}

function him(look: Look = HIM): Side {
  // Walker handles at hip height, as tall as his walker seen from the front.
  const walkers = walker(71, 107, -84, 3, A.walkerFar) + walker(64, 100, -81, 0, A.walker);
  let s = L("M20,-152 L34,-116 L64,-87", look.top2, 13) + C(66, -86, 6, A.skin);
  s += L("M-2,-90 L-8,-48 L-12,-14", A.pants, 19) + L("M-22,-5 L-2,-5", A.shoe, 11);
  s += L("M4,-90 L12,-48 L14,-14", A.pants, 19) + L("M6,-5 L28,-5", A.shoe, 11);
  // Sulking moves the torso and head (.cz-hunch); arms and legs stay, so his
  // hands stay on the walker's handles.
  s += `<g class="cz-hunch cz-hunch-him"><g class="cz-sigh">`;
  s += S("M-14,-86 C-22,-118 -12,-158 12,-168 C30,-174 42,-160 40,-142 C38,-122 30,-102 20,-86 Z", look.top);
  for (const [x, y] of [[34, -140], [32, -124], [27, -108]]) s += `<circle cx="${x}" cy="${y}" r="2.2" fill="${INK}"/>`;
  s += `<g class="cz-head cz-head-him">${L("M28,-164 L36,-174", A.skin, 11) + hisHead(look)}</g></g></g>`;
  return { walkers, person: s + L("M24,-150 L38,-112 L68,-82", look.top, 13) + C(70, -81, 6.5, A.skin) };
}

function her(): Side {
  // Her bag hangs on the walker, so it stays with it.
  const walkers =
    walker(61, 95, -80, 3, A.walkerFar) +
    walker(54, 88, -77, 0, A.walker) +
    L("M69,-67 Q76,-85 83,-67", INK, 2.5) +
    S("M64,-67 H88 L86,-49 Q86,-45 82,-45 H70 Q66,-45 66,-49 Z", A.bag) +
    `<circle cx="76" cy="-64" r="2.2" fill="${A.clasp}"/>`;
  let s = L("M18,-134 L28,-104 L54,-82", A.herTop2, 11) + C(56, -82, 5.5, A.skin2);
  s += L("M-2,-50 L-6,-13", A.skin2, 9) + L("M-15,-4.5 L-1,-4.5", A.shoe, 9) + L("M6,-50 L12,-13", A.skin2, 9) + L("M6,-4.5 L22,-4.5", A.shoe, 9);
  s += S("M-12,-90 L22,-90 L31,-47 Q8,-41 -21,-47 Z", A.dress);
  s += `<g class="cz-hunch cz-hunch-her"><g class="cz-sigh">`;
  s += S("M-13,-86 C-18,-112 -8,-138 12,-146 C26,-151 34,-140 32,-126 C30,-110 26,-98 22,-86 Z", A.herTop);
  s += `<g class="cz-head cz-head-her">${L("M24,-144 L30,-152", A.skin2, 9) + herHead()}</g></g></g>`;
  return { walkers, person: s + L("M20,-132 L30,-100 L58,-77", A.herTop, 11) + C(60, -77, 5.5, A.skin2) };
}

/**
 * He stands at x, she gap units ahead (150 unless given). cls animates each
 * person (never the walkers, which stay on the ground). With arrive, each
 * turns from facing front and walks in from dx (in the couple's units),
 * walkers and all.
 */
function couple(
  x: number,
  y: number,
  sc: number,
  opt: { cls: [string, string]; arrive?: [number, number]; gap?: number; each?: [number, number]; solo?: Look },
) {
  const sh = (cx: number) => `<ellipse cx="${cx}" cy="1" rx="62" ry="5" fill="#000" opacity=".18"/>`;
  const one = (side: Side, shadowX: number, cls: string, dx?: number, f = 1) => {
    const inner =
      `<g transform="scale(${f})">${sh(shadowX)}${side.walkers}` +
      `<g class="cz-fig ${cls}"><g class="cz-body">${side.person}</g></g></g>`;
    return dx === undefined
      ? `<g>${inner}</g>`
      : `<g class="cz-arrive" style="--dx:${dx}px"><g class="cz-turn-in">${inner}</g></g>`;
  };
  return (
    `<g transform="translate(${x} ${y}) scale(${sc})">` +
    one(him(opt.solo), 40, opt.cls[0], opt.arrive?.[0], opt.each?.[0]) +
    (opt.solo
      ? ""
      : `<g transform="translate(${opt.gap ?? 150} 0)">${one(her(), 36, opt.cls[1], opt.arrive?.[1], opt.each?.[1])}</g>`) +
    `</g>`
  );
}

/* ---- Front view (sitting), seat at y=0 ----
   To stand up, everything above the legs (.cz-up) rises 30 and the legs
   (.cz-legs) stretch from the feet by --leg to meet it. */

function himSeated(cheer = false, look: Look = HIM) {
  let s =
    `<g class="cz-legs" style="--leg:1.55">${L("M-11,8 L-12,52", A.pants, 17) + L("M11,8 L12,52", A.pants, 17)}</g>` +
    `<ellipse cx="-14" cy="57" rx="12" ry="6.5" fill="${A.shoe}" stroke="${INK}" stroke-width="4.8"/><ellipse cx="14" cy="57" rx="12" ry="6.5" fill="${A.shoe}" stroke="${INK}" stroke-width="4.8"/>` +
    `<g class="cz-up">` +
    S("M-27,-14 H27 Q31,-14 31,-8 V8 Q31,14 25,14 H-25 Q-31,14 -31,8 V-8 Q-31,-14 -27,-14 Z", A.pants) +
    S("M-28,-12 C-32,-50 -26,-76 0,-80 C26,-76 32,-50 28,-12 Z", look.top) +
    S("M-9,-79 L0,-63 L9,-79 Z", "#fff");
  for (const y of [-56, -42, -28]) s += `<circle cx="0" cy="${y}" r="2.2" fill="${INK}"/>`;
  s +=
    `<g class="cz-arm-down">${L("M-24,-70 L-34,-40 L-19,-4", look.top2, 13) + C(-19, -3, 6.5, A.skin)}</g>` +
    L("M24,-70 L34,-40 L19,-4", look.top2, 13) +
    C(19, -3, 6.5, A.skin) +
    (cheer
      ? `<g class="cz-arm-up cz-arm-him">${L("M-24,-70 L-44,-94 L-42,-124", look.top2, 13) + C(-42, -128, 7, A.skin)}</g>`
      : "");
  const head =
    L("M0,-80 L0,-88", A.skin, 12) +
    C(0, -106, 21, A.skin) +
    C(-20, -114, 6.5, A.hair) + C(-23, -103, 6, A.hair) + C(20, -114, 6.5, A.hair) + C(23, -103, 6, A.hair) +
    (look.tufts ? C(-11, -128, 7, A.hair) + C(1, -131, 7.5, A.hair) + C(12, -128, 7, A.hair) : "") +
    C(-21, -100, 5, A.skin) + C(21, -100, 5, A.skin) +
    L("M-14,-121 L-4,-120", A.hair, 4) + L("M14,-121 L4,-120", A.hair, 4) +
    `<circle cx="-8" cy="-110" r="7.5" fill="${A.glass}" stroke="${INK}" stroke-width="2.4"/><circle cx="8" cy="-110" r="7.5" fill="${A.glass}" stroke="${INK}" stroke-width="2.4"/>` +
    line("M-1,-110 H1", INK, 2.4) +
    `<circle cx="-8" cy="-110" r="1.9" fill="${INK}"/><circle cx="8" cy="-110" r="1.9" fill="${INK}"/>` +
    C(0, -100, 5.5, A.nose) +
    (look.mustache ? S("M-13,-92 Q-6,-98 0,-95 Q6,-98 13,-92 Q6,-88 0,-91 Q-6,-88 -13,-92 Z", A.hair) : "") +
    line("M-4,-85 Q0,-83 4,-85", INK, 2);
  return s + `<g class="cz-peek">${head}</g></g>`;
}

function herSeated(cheer = false) {
  let s =
    `<g class="cz-legs" style="--leg:1.5">${L("M-10,10 L-11,50", A.skin2, 11) + L("M10,10 L11,50", A.skin2, 11)}</g>` +
    `<ellipse cx="-12" cy="55" rx="10" ry="6" fill="${A.shoe}" stroke="${INK}" stroke-width="4.8"/><ellipse cx="12" cy="55" rx="10" ry="6" fill="${A.shoe}" stroke="${INK}" stroke-width="4.8"/>` +
    `<g class="cz-up">` +
    S("M-30,-16 H30 L34,14 Q0,20 -34,14 Z", A.dress) +
    S("M-25,-14 C-28,-46 -23,-68 0,-72 C23,-68 28,-46 25,-14 Z", A.herTop);
  for (let t = -3; t <= 3; t++) s += `<circle cx="${t * 3.6}" cy="${-62 - t * t * 0.9}" r="2" fill="#fff" stroke="${INK}" stroke-width="1"/>`;
  s +=
    L("M-21,-62 L-29,-34 L-12,-7", A.herTop2, 11) +
    `<g class="cz-arm-down">${L("M21,-62 L29,-34 L12,-7", A.herTop2, 11)}</g>` +
    L("M-8,-16 Q0,-30 8,-16", INK, 2.5) +
    S("M-15,-16 H15 L13,2 Q13,6 9,6 H-9 Q-13,6 -13,2 Z", A.bag) +
    `<circle cx="0" cy="-12" r="2.2" fill="${A.clasp}"/>` +
    C(-13, -7, 5.5, A.skin2) +
    `<g class="cz-arm-down">${C(13, -7, 5.5, A.skin2)}</g>` +
    (cheer
      ? `<g class="cz-arm-up cz-arm-her">${L("M21,-62 L40,-84 L41,-114", A.herTop2, 11) + C(41, -118, 6, A.skin2)}</g>`
      : "");
  let head = L("M0,-72 L0,-80", A.skin2, 10) + C(0, -96, 18, A.skin2);
  for (const [x, y, r] of [[-20, -96, 8], [20, -95, 8], [-16, -108, 9], [-6, -116, 9.5], [7, -116, 9.5], [17, -107, 9]]) head += C(x, y, r, A.herHair);
  head +=
    `<circle cx="-18" cy="-88" r="2.4" fill="#fff" stroke="${INK}" stroke-width="1"/><circle cx="18" cy="-88" r="2.4" fill="#fff" stroke="${INK}" stroke-width="1"/>` +
    `<circle cx="-7" cy="-96" r="6.5" fill="${A.glass}" stroke="${INK}" stroke-width="2.2"/><circle cx="7" cy="-96" r="6.5" fill="${A.glass}" stroke="${INK}" stroke-width="2.2"/>` +
    line("M-0.5,-96 H0.5", INK, 2.2) +
    `<circle cx="-7" cy="-96" r="1.7" fill="${INK}"/><circle cx="7" cy="-96" r="1.7" fill="${INK}"/>` +
    `<circle cx="-12" cy="-86" r="3.6" fill="${A.blush}" opacity=".6"/><circle cx="12" cy="-86" r="3.6" fill="${A.blush}" opacity=".6"/>` +
    C(0, -89, 4, A.nose2) +
    line("M-5,-81 Q0,-77 5,-81", INK, 1.8);
  return s + `<g class="cz-peek cz-b">${head}</g></g>`;
}

function walkerFront(x0: number, x1: number, top: number) {
  const fl = 262;
  const mid = top + (fl - top) * 0.5;
  return (
    L(`M${x0 + 3},${top} L${x0},${fl - 12}`, A.walker, 5) +
    L(`M${x1 - 3},${top} L${x1},${fl - 12}`, A.walker, 5) +
    L(`M${x0 + 3},${top} L${x1 - 3},${top}`, A.walker, 5) +
    L(`M${x0 + 1.5},${mid} L${x1 - 1.5},${mid}`, A.walker, 4.5) +
    L(`M${x0 + 3},${top} L${x0 + 3},${top + 12}`, A.grip, 8) +
    L(`M${x1 - 3},${top} L${x1 - 3},${top + 12}`, A.grip, 8) +
    ball(x0, fl - 9.5, 9.5) +
    ball(x1, fl - 9.5, 9.5)
  );
}

/* ---- Scenes ---- */

/** Crop of each scene's drawing, bottom-aligned on the header's edge. */
const CROP: Record<HeaderState, string> = { wait: "10 62 420 201", yes: "18 88 276 181", no: "15 28 425 241" };

/**
 * Every scene shows in the waiting room's crop, so the transition runs in one
 * picture. This places a scene drawn for another crop so it shows where and
 * how big it did in its own crop, in the header's 200 x 110 box.
 */
function reframe(state: HeaderState) {
  const [x, y, w, h] = CROP[state].split(" ").map(Number);
  const [wx, wy, ww, wh] = CROP.wait.split(" ").map(Number);
  const boxW = 200, boxH = 110;
  const s0 = Math.min(boxW / ww, boxH / wh);
  const s1 = Math.min(boxW / w, boxH / h);
  const k = s1 / s0;
  const tx = wx + ((boxW - w * s1) / 2 - (boxW - ww * s0) / 2 - x * s1) / s0;
  const ty = wy + wh - (y + h) * k;
  return `translate(${tx.toFixed(2)} ${ty.toFixed(2)}) scale(${k.toFixed(4)})`;
}

function couch() {
  const c = "#ffd23f";
  return (
    `<rect x="92" y="128" width="256" height="86" rx="18" fill="${c}" stroke="${INK}" stroke-width="3.5"/><path d="M220,138 V204" stroke="${INK}" stroke-width="2.5"/>` +
    `<rect x="88" y="196" width="264" height="38" rx="10" fill="${c}" stroke="${INK}" stroke-width="3.5"/><path d="M100,234 V256 M340,234 V256" stroke="${INK}" stroke-width="6" stroke-linecap="round"/>` +
    `<rect x="70" y="158" width="38" height="84" rx="16" fill="${c}" stroke="${INK}" stroke-width="3.5"/><rect x="332" y="158" width="38" height="84" rx="16" fill="${c}" stroke="${INK}" stroke-width="3.5"/>`
  );
}

/**
 * Waiting room: on the couch, walkers parked at each side; they glance around.
 * Alone, they sit in the middle with one walker parked on the right.
 */
function waitScene(cast: Cast) {
  if (cast === "one") {
    return walkerFront(380, 420, 172) + couch() + `<g transform="translate(220 200)">${himSeated(false, SOLO)}</g>`;
  }
  return (
    walkerFront(20, 60, 172) +
    walkerFront(380, 420, 172) +
    couch() +
    `<g transform="translate(168 200)">${himSeated()}</g><g transform="translate(272 200)">${herSeated()}</g>`
  );
}

/**
 * NOT YET.: the waiting room as Calculate is pressed. They stand up, shuffle
 * out to their walkers and take them, then turn to the side (the side view
 * takes over); the couch slides away left as they walk right.
 */
function leaving(cast: Cast) {
  const people =
    cast === "one"
      ? `<g class="cz-turn-out">${getUp(220, 180, 0, 0, 0, himSeated(false, SOLO), 380)}</g>`
      : `<g class="cz-turn-out">${getUp(168, -128, 0, 0, 0, himSeated(), 20)}</g>` +
        `<g class="cz-turn-out">${getUp(272, 128, 0, 0, 0, herSeated(), 380)}</g>`;
  return `<g class="cz-from"><g class="cz-away">${couch()}</g>${people}</g>`;
}

/**
 * One of them, seated at seatX: stands up, shuffles dx to the walker parked
 * at w0, takes it, then walks on dx2 with it for d2 seconds from t2.
 */
function getUp(
  seatX: number,
  dx: number,
  dx2: number,
  t2: number,
  d2: number,
  figure: string,
  w0: number,
  hop = "",
) {
  return (
    `<g class="cz-in" style="--dx:${dx2}px;--t2:${t2}s;--d2:${d2}s">` +
    `<g transform="translate(${seatX} 200)"><g class="cz-out" style="--dx:${dx}px"><g class="${hop}">${figure}</g></g></g>` +
    `<g class="cz-grab">${walkerFront(w0, w0 + 40, 172)}</g></g>`
  );
}

/**
 * Yes: the couch flies off, they walk in with their walkers, and cheer facing
 * front: a hand on the walker, the other arm up, hopping, as confetti falls.
 */
function yesScene(cast: Cast) {
  let seed = 11;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const x0 = 24, xw = 260, yh = 90, y0 = 90;
  const cols = ["#ef4b3c", "#3ba3e0", "#d4e935", "#f59ac2", "#7a4fc0", "#ffd23f"];
  let cf = "";
  for (let i = 0; i < 26; i++) {
    const x = x0 + rnd() * xw, y = y0 + rnd() * yh, a = rnd() * 180;
    cf += `<rect class="cz-cf" x="${x.toFixed(0)}" y="${y.toFixed(0)}" width="9" height="15" rx="1.5" fill="${cols[i % 6]}" stroke="${INK}" stroke-width="2" transform="rotate(${a.toFixed(0)} ${(x + 4).toFixed(0)} ${(y + 7).toFixed(0)})" style="--d:${(rnd() * 1.1).toFixed(2)}s;--t:${(2 + rnd() * 0.9).toFixed(2)}s;--r:${(300 + rnd() * 500).toFixed(0)}deg"/>`;
  }
  const people =
    cast === "one"
      ? // Alone: to the walker on the right, then back to the middle to cheer.
        getUp(220, 180, -180, 1.9, 0.55, himSeated(true, SOLO), 380, "cz-hop")
      : getUp(168, -128, 100, 1.9, 0.55, himSeated(true), 20, "cz-hop") +
        getUp(272, 128, -125, 1.9, 0.55, herSeated(true), 380, "cz-hop cz-b");
  return `<g class="cz-fly">${couch()}</g>${people}<g transform="${reframe("yes")}">${cf}</g>`;
}

/**
 * Not yet: the couch slides off as the office slides in. Then the monitor's
 * chart keeps going down, and they sulk: hunch over, heads hang, sigh.
 */
function noScene(cast: Cast) {
  // The desk, monitor and plant, drawn at their old size, then made 1.25x
  // bigger from the floor (y 268) and moved 22 closer to the couple.
  const office =
    `<g transform="translate(278 268) scale(1.25) translate(-300 -268)">` +
    `<rect x="300" y="176" width="134" height="14" fill="#c98a4e" stroke="${INK}" stroke-width="3"/><path d="M310,190 V268 M424,190 V268" stroke="${INK}" stroke-width="4"/>` +
    `<rect x="340" y="110" width="80" height="54" rx="4" fill="#3ba3e0" stroke="${INK}" stroke-width="3"/><path d="M380,164 V176" stroke="${INK}" stroke-width="4"/>` +
    `<polyline class="cz-line" pathLength="1" points="350,122 364,128 378,125 392,142 410,154" fill="none" stroke="#ef4b3c" stroke-width="4" stroke-linejoin="round" stroke-linecap="round"/>` +
    `<path d="M308,176 L311,160 H327 L330,176 Z" fill="#ef4b3c" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/><path d="M319,160 C315,146 305,146 302,156 M319,160 C324,146 334,148 336,158" fill="none" stroke="#2e8b57" stroke-width="3.5" stroke-linecap="round"/>` +
    `</g>`;
  const frame = reframe("no");
  return (
    `<g transform="${frame}"><g class="cz-office">${office}</g></g>` +
    leaving(cast) +
    (cast === "one" ? soloAtDesk() :
    // From the side each is drawn exactly as tall as when they stood up from
    // the couch (measured: him 97.1 px facing front vs 100.8 at 1.15x, so
    // 0.963; her 95.4 vs 94.0, so 1.015), on the waiting room's floor (y 262).
    // She walks 84 ahead (single file), leaving a little space before the
    // desk. They turn where they took their walkers (his body at x 40, hers
    // at 400), then walk right.
    couple(23.7, 262, 1.15, {
      gap: 84,
      each: [0.963, 1.015],
      cls: ["cz-droop", "cz-droop cz-b"],
      arrive: [1.7, 233.1],
    }))
  );
}

/**
 * How tall the one person is drawn from the side, to match standing facing
 * front (measured: 102.2 px facing front vs 100.7 at 0.963).
 */
const SOLO_SIDE = 0.977;

/**
 * Alone at the desk: their walker ends where hers does with the couple, a
 * little before the desk. They turn where they took their walker (body at
 * x 400), then walk right.
 */
function soloAtDesk() {
  const sc = 1.15;
  const x = 241 - 113 * sc * SOLO_SIDE; // his walker reaches 113 to the right of his feet
  const dx = (400 - (x + 13 * sc * SOLO_SIDE)) / sc; // his body is 13 right of his feet
  return couple(x, 262, sc, { solo: SOLO, each: [SOLO_SIDE, 1], cls: ["cz-droop", ""], arrive: [dx, 0] });
}

const SCENE: Record<HeaderState, (cast: Cast) => string> = { wait: waitScene, yes: yesScene, no: noScene };
/** When the transition cuts from the waiting room to the answer's cartoon, in ms. */
export const CUT_MS: Record<HeaderState, number> = { wait: 0, yes: 2450, no: 2850 };

/** How big the cartoon is drawn, shrunk toward the middle of the floor (y 262). */
const SIZE = 0.925;

export function sceneSvg(state: HeaderState, cast: Cast = "two") {
  return `<svg viewBox="${CROP.wait}" style="--cut:${CUT_MS[state] / 1000}s" xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="xMidYMax meet" aria-hidden="true" focusable="false"><g transform="translate(220 262) scale(${SIZE}) translate(-220 -262)">${SCENE[state](cast)}</g></svg>`;
}

/** The wordmark's question mark, with a tennis ball for the dot. */
export function questionMarkSvg() {
  const d = "M8,30 C8,9 37,7 37,30 C37,46 22,46 22,62 L22,65";
  return `<svg class="qm" viewBox="0 0 44 100" aria-hidden="true" focusable="false"><path d="${d}" fill="none" stroke="${INK}" stroke-width="20" stroke-linecap="round"/><path d="${d}" fill="none" stroke="#fff" stroke-width="14" stroke-linecap="round"/>${ball(22, 87, 11)}</svg>`;
}
