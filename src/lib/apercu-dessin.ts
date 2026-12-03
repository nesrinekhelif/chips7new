/**
 * Rendu côté navigateur pour le visualiseur de fichiers :
 *  - DXF : entités converties en polylignes (coordonnées du dessin) → tracé SVG
 *  - DWG : extraction de la vignette enregistrée par le logiciel de CAO
 */

export const EXTENSIONS_APERCU = ["pdf", "ai", "eps", "ps", "epsf", "epsi", "dxf", "dwg", "des"];

export function extensionFichier(nom: string): string {
  const m = /\.([^.]+)$/.exec(nom || "");
  return m ? m[1].toLowerCase() : "";
}

export const apercuPossible = (nom: string) => EXTENSIONS_APERCU.includes(extensionFichier(nom));

// ---------------------------------------------------------------------------
// DWG : vignette (BMP ou PNG) dans l'en-tête du fichier
// ---------------------------------------------------------------------------
const SENTINELLE_IMAGE = [
  0x1f, 0x25, 0x6d, 0x07, 0xd4, 0x36, 0x28, 0x28, 0x9d, 0x57, 0xca, 0x3f, 0x9d, 0x44, 0x10, 0x2b,
];

export function vignetteDwg(buffer: ArrayBuffer): Blob | null {
  const vue = new DataView(buffer);
  const octets = new Uint8Array(buffer);
  if (buffer.byteLength < 0x20 || octets[0] !== 0x41 || octets[1] !== 0x43) return null; // "AC"
  const sentinelleOk = (a: number) =>
    a > 0 && a + 16 < buffer.byteLength && SENTINELLE_IMAGE.every((b, i) => octets[a + i] === b);

  let adresse = vue.getUint32(0x0d, true);
  if (!sentinelleOk(adresse)) {
    adresse = -1;
    const limite = Math.min(buffer.byteLength - 16, 4 * 1024 * 1024);
    for (let i = 0; i < limite; i++)
      if (sentinelleOk(i)) {
        adresse = i;
        break;
      }
    if (adresse < 0) return null;
  }
  let p = adresse + 16 + 4; // sentinelle + taille totale
  const nombre = octets[p];
  p += 1;
  let png: Uint8Array | null = null;
  let bmp: Uint8Array | null = null;
  for (let i = 0; i < nombre && p + 9 <= buffer.byteLength; i++, p += 9) {
    const code = octets[p];
    const debut = vue.getUint32(p + 1, true);
    const taille = vue.getUint32(p + 5, true);
    if (!taille || debut + taille > buffer.byteLength) continue;
    if (code === 6) png = octets.slice(debut, debut + taille);
    if (code === 2) bmp = octets.slice(debut, debut + taille);
  }
  if (png) return new Blob([png as BlobPart], { type: "image/png" });
  if (bmp) {
    // DIB sans en-tête de fichier : on ajoute le BITMAPFILEHEADER
    const dib = new DataView(bmp.buffer);
    const tailleEntete = dib.getUint32(0, true);
    const bits = dib.getUint16(14, true);
    let couleurs = dib.getUint32(32, true);
    if (!couleurs && bits <= 8) couleurs = 1 << bits;
    const entete = new DataView(new ArrayBuffer(14));
    entete.setUint8(0, 0x42);
    entete.setUint8(1, 0x4d);
    entete.setUint32(2, 14 + bmp.length, true);
    entete.setUint32(10, 14 + tailleEntete + couleurs * 4, true);
    return new Blob([entete.buffer, bmp as BlobPart], { type: "image/bmp" });
  }
  return null;
}

// ---------------------------------------------------------------------------
// DXF : conversion des entités (format dxf-parser) en polylignes
// ---------------------------------------------------------------------------
/* eslint-disable @typescript-eslint/no-explicit-any */
type Point = { x: number; y: number; bulge?: number };
type Matrice = [number, number, number, number, number, number]; // x' = a x + c y + e ; y' = b x + d y + f

export interface Trait {
  pts: [number, number][];
  couleur: string;
  calque: string;
}
export interface Texte {
  x: number;
  y: number;
  texte: string;
  couleur: string;
  hauteur: number;
  rotation: number;
}
export interface Dessin {
  traits: Trait[];
  textes: Texte[];
  limites: { minX: number; minY: number; maxX: number; maxY: number };
  longueurs: { couleur: string; calque: string; longueur: number }[];
}

const IDENTITE: Matrice = [1, 0, 0, 1, 0, 0];
const mul = (m: Matrice, n: Matrice): Matrice => [
  m[0] * n[0] + m[2] * n[1],
  m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3],
  m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4],
  m[1] * n[4] + m[3] * n[5] + m[5],
];
const appliquer = (m: Matrice, p: Point): [number, number] => [
  m[0] * p.x + m[2] * p.y + m[4],
  m[1] * p.x + m[3] * p.y + m[5],
];

const PAS_ANGLE = Math.PI / 48;

function pointsArc(cx: number, cy: number, r: number, a0: number, a1: number): Point[] {
  if (a1 <= a0) a1 += 2 * Math.PI;
  const n = Math.max(8, Math.ceil((a1 - a0) / PAS_ANGLE));
  return Array.from({ length: n + 1 }, (_, i) => {
    const a = a0 + ((a1 - a0) * i) / n;
    return { x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) };
  });
}

function pointsBulge(p1: Point, p2: Point, bulge: number): Point[] {
  const theta = 4 * Math.atan(bulge);
  const d = Math.hypot(p2.x - p1.x, p2.y - p1.y);
  if (!d) return [];
  const r = d / (2 * Math.sin(theta / 2));
  const h = r * Math.cos(theta / 2);
  const cx = (p1.x + p2.x) / 2 - ((p2.y - p1.y) / d) * h;
  const cy = (p1.y + p2.y) / 2 + ((p2.x - p1.x) / d) * h;
  const a0 = Math.atan2(p1.y - cy, p1.x - cx);
  const n = Math.max(4, Math.ceil(Math.abs(theta) / PAS_ANGLE));
  return Array.from({ length: n }, (_, i) => {
    const a = a0 + (theta * (i + 1)) / n;
    return { x: cx + Math.abs(r) * Math.cos(a), y: cy + Math.abs(r) * Math.sin(a) };
  });
}

function pointsPolyligne(sommets: Point[], ferme: boolean): Point[] {
  const liste = ferme && sommets.length ? [...sommets, sommets[0]] : sommets;
  const pts: Point[] = [];
  liste.forEach((v, i) => {
    const prec = liste[i - 1];
    if (prec && prec.bulge) pts.push(...pointsBulge(prec, v, prec.bulge));
    else pts.push({ x: v.x, y: v.y });
  });
  return pts;
}

function pointsSpline(e: any): Point[] {
  const ctrl: Point[] = e.controlPoints || [];
  const noeuds: number[] = e.knotValues || [];
  const deg: number = e.degreeOfSplineCurve || 3;
  if (ctrl.length <= deg || noeuds.length !== ctrl.length + deg + 1) return e.fitPoints || ctrl;
  const t0 = noeuds[deg],
    t1 = noeuds[ctrl.length],
    n = Math.max(32, ctrl.length * 12);
  const pts: Point[] = [];
  for (let i = 0; i <= n; i++) {
    const t = Math.min(t0 + ((t1 - t0) * i) / n, t1 - 1e-10);
    let k = deg;
    while (k < ctrl.length - 1 && t >= noeuds[k + 1]) k++;
    const d = Array.from({ length: deg + 1 }, (_, j) => ({ ...ctrl[k - deg + j] }));
    for (let r = 1; r <= deg; r++) {
      for (let j = deg; j >= r; j--) {
        const idx = k - deg + j;
        const den = noeuds[idx + deg - r + 1] - noeuds[idx];
        const al = den ? (t - noeuds[idx]) / den : 0;
        d[j] = { x: (1 - al) * d[j - 1].x + al * d[j].x, y: (1 - al) * d[j - 1].y + al * d[j].y };
      }
    }
    pts.push(d[deg]);
  }
  return pts;
}

function couleurHex(rgb: number | undefined | null): string | null {
  if (rgb == null) return null;
  const hex = "#" + rgb.toString(16).padStart(6, "0");
  return hex === "#ffffff" ? "#000000" : hex; // couleur 7 (blanc/noir) : noir sur fond blanc
}

const miroirX = (pts: Point[]) => pts.map((p) => ({ x: -p.x, y: p.y }));

export function construireDessin(dxf: any): Dessin {
  const calques: Record<string, any> = dxf?.tables?.layer?.layers || {};
  const blocs: Record<string, any> = dxf?.blocks || {};
  const traits: Trait[] = [];
  const textes: Texte[] = [];

  const couleur = (e: any, couleurBloc: string | null) => {
    if (e.colorIndex === 0 && couleurBloc) return couleurBloc; // DUBLOC
    if (e.color != null && e.colorIndex !== 256) return couleurHex(e.color)!;
    return couleurHex(calques[e.layer]?.color) || "#000000";
  };

  function parcourir(entites: any[], m: Matrice, profondeur: number, couleurBloc: string | null) {
    if (profondeur > 12) return;
    for (const e of entites || []) {
      if (calques[e.layer]?.visible === false) continue;
      const coul = couleur(e, couleurBloc);
      const calque = e.layer || "0";
      const miroir = (e.extrusionDirectionZ ?? e.extrusionDirection?.z ?? 1) < 0;
      const ajouter = (pts: Point[], ferme = false) => {
        if (pts.length < 2) return;
        const tr = (miroir ? miroirX(pts) : pts).map((p) => appliquer(m, p));
        if (ferme) tr.push(tr[0]);
        traits.push({ pts: tr, couleur: coul, calque });
      };
      switch (e.type) {
        case "LINE":
          ajouter(e.vertices || []);
          break;
        case "LWPOLYLINE":
        case "POLYLINE":
          ajouter(
            pointsPolyligne(
              (e.vertices || []).filter((v: any) => !v.faces),
              !!e.shape
            )
          );
          break;
        case "CIRCLE":
          ajouter(pointsArc(e.center.x, e.center.y, e.radius, 0, 2 * Math.PI));
          break;
        case "ARC":
          ajouter(pointsArc(e.center.x, e.center.y, e.radius, e.startAngle, e.endAngle));
          break;
        case "ELLIPSE": {
          const ax = e.majorAxisEndPoint,
            ratio = e.axisRatio || 1;
          const rx = Math.hypot(ax.x, ax.y),
            rot = Math.atan2(ax.y, ax.x);
          const a0 = e.startAngle || 0;
          let a1 = e.endAngle ?? 2 * Math.PI;
          if (a1 <= a0) a1 += 2 * Math.PI;
          const n = Math.max(24, Math.ceil((a1 - a0) / PAS_ANGLE));
          ajouter(
            Array.from({ length: n + 1 }, (_, i) => {
              const t = a0 + ((a1 - a0) * i) / n;
              const x = rx * Math.cos(t),
                y = rx * ratio * Math.sin(t);
              return {
                x: e.center.x + x * Math.cos(rot) - y * Math.sin(rot),
                y: e.center.y + x * Math.sin(rot) + y * Math.cos(rot),
              };
            })
          );
          break;
        }
        case "SPLINE":
          ajouter(pointsSpline(e));
          break;
        case "SOLID":
        case "3DFACE":
          if (e.points || e.vertices) ajouter(e.points || e.vertices, true);
          break;
        case "TEXT":
        case "MTEXT": {
          const pos = e.startPoint || e.position;
          const texte = String(e.text || "")
            .replace(/\\P/g, " ")
            .replace(/\\[A-Za-z][^;]*;/g, "")
            .replace(/[{}]/g, "");
          if (!pos || !texte.trim()) break;
          const [x, y] = appliquer(m, pos);
          textes.push({
            x,
            y,
            texte,
            couleur: coul,
            hauteur: (e.textHeight || e.height || 2.5) * Math.hypot(m[0], m[1]),
            rotation: (e.rotation || 0) + (Math.atan2(m[1], m[0]) * 180) / Math.PI,
          });
          break;
        }
        case "INSERT": {
          const bloc = blocs[e.name];
          if (!bloc) break;
          const sx = e.xScale ?? 1,
            sy = e.yScale ?? 1,
            r = ((e.rotation || 0) * Math.PI) / 180;
          const base = bloc.position || { x: 0, y: 0 };
          for (let c = 0; c < (e.columnCount || 1); c++) {
            for (let l = 0; l < (e.rowCount || 1); l++) {
              let local: Matrice = [1, 0, 0, 1, -base.x, -base.y];
              local = mul([sx, 0, 0, sy, 0, 0], local);
              local = mul([1, 0, 0, 1, c * (e.columnSpacing || 0), l * (e.rowSpacing || 0)], local);
              local = mul([Math.cos(r), Math.sin(r), -Math.sin(r), Math.cos(r), e.position.x, e.position.y], local);
              if (miroir) local = mul([-1, 0, 0, 1, 0, 0], local);
              parcourir(bloc.entities, mul(m, local), profondeur + 1, coul);
            }
          }
          break;
        }
      }
    }
  }
  parcourir(dxf?.entities || [], IDENTITE, 0, null);
  return finaliserDessin(traits, textes);
}

/** Encombrement et longueurs tracées par couleur / calque. */
function finaliserDessin(traits: Trait[], textes: Texte[]): Dessin {
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  const etendre = (x: number, y: number) => {
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
  };
  traits.forEach((t) => t.pts.forEach(([x, y]) => etendre(x, y)));
  if (!traits.length) textes.forEach((t) => etendre(t.x, t.y));

  // Longueur tracée par couleur et calque (indicatif : coupe / rainage selon vos conventions)
  const groupes = new Map<string, number>();
  for (const t of traits) {
    let l = 0;
    for (let i = 1; i < t.pts.length; i++) {
      l += Math.hypot(t.pts[i][0] - t.pts[i - 1][0], t.pts[i][1] - t.pts[i - 1][1]);
    }
    const cle = `${t.couleur}|${t.calque}`;
    groupes.set(cle, (groupes.get(cle) || 0) + l);
  }
  const longueurs = [...groupes.entries()]
    .map(([cle, longueur]) => {
      const [c, calque] = cle.split("|");
      return { couleur: c, calque, longueur };
    })
    .sort((a, b) => b.longueur - a.longueur);

  return { traits, textes, limites: { minX, minY, maxX, maxY }, longueurs };
}

// ---------------------------------------------------------------------------
// DES : fichier PICADOR (« FicDes99 »), logiciel de CAO de formes de découpe
// ---------------------------------------------------------------------------
// Format binaire non documenté, lu par rétro-ingénierie. Chaque entité commence par
// 01 <type:u32> puis une suite de champs <code:u8><valeur> ; flottants 32 bits little-endian :
//   type 1  ligne : 02 x, 03 y (milieu du segment), 04 angle (°), 05 demi-longueur
//   type 5  arc   : 02 cx, 03 cy, 04 angle de départ (°), 05 rayon, 0b ouverture (°)
//   type 34 texte : 02 x, 03 y, 04 angle (°), 05 hauteur, … d8 <u32 n> texte, e1 <u32 n> police
// Vérifié sur un tracé réel : avec cette lecture, 99 % des extrémités se raccordent.

const COULEUR_DES = "#111827";
const RE_ENTITE_DES = (o: Uint8Array, i: number) =>
  o[i] === 0x01 &&
  o[i + 1] > 0 &&
  o[i + 1] <= 0x30 &&
  o[i + 2] === 0 &&
  o[i + 3] === 0 &&
  o[i + 4] === 0 &&
  o[i + 5] === 0x02;

/** Vrai si l'en-tête ressemble à un fichier PICADOR. */
export function estFichierDes(buffer: ArrayBuffer): boolean {
  const debut = new TextDecoder("latin1").decode(new Uint8Array(buffer, 0, Math.min(buffer.byteLength, 1024)));
  return /FicDes|PICADOR/i.test(debut);
}

export function lireDes(buffer: ArrayBuffer): Dessin {
  const o = new Uint8Array(buffer);
  const vue = new DataView(buffer);
  const decodeur = new TextDecoder("latin1");
  const traits: Trait[] = [];
  const textes: Texte[] = [];
  const rad = (a: number) => (a * Math.PI) / 180;

  for (let i = 0; i + 6 < o.length; i++) {
    if (!RE_ENTITE_DES(o, i)) continue;
    const type = o[i + 1];
    const f: Record<number, number> = {};
    let texte = "";
    let p = i + 5;
    // Lecture des champs jusqu'à un code inconnu ou l'entité suivante
    while (p < o.length && !RE_ENTITE_DES(o, p)) {
      const c = o[p];
      if ((c >= 0x02 && c <= 0x05) || c === 0x0b) {
        if (p + 5 > o.length) break;
        f[c] = vue.getFloat32(p + 1, true);
        p += 5;
      } else if (c >= 0x96 && c <= 0x99) p += 2;
      else if (c === 0xaa && o[p + 1] === 0xaa) p += 2;
      else if (c === 0x47 || c === 0x48 || c === 0x12 || c === 0x3d || c === 0x3e) p += 5;
      else if (c === 0x9a) p += 2;
      else if ((c === 0xd8 || c === 0xe1) && p + 5 <= o.length) {
        const n = vue.getUint32(p + 1, true);
        if (n > 4096 || p + 5 + n > o.length) break;
        if (c === 0xd8) texte = decodeur.decode(o.subarray(p + 5, p + 5 + n));
        p += 5 + n;
      } else break;
    }
    const ok = [2, 3, 4, 5].every((c) => Number.isFinite(f[c]));
    if (ok && type === 1) {
      // (x, y) = milieu du segment, f[5] = demi-longueur
      const [x, y, a, demi] = [f[2], f[3], rad(f[4]), f[5]];
      const dx = demi * Math.cos(a);
      const dy = demi * Math.sin(a);
      traits.push({
        pts: [
          [x - dx, y - dy],
          [x + dx, y + dy],
        ],
        couleur: COULEUR_DES,
        calque: "Tracé",
      });
    } else if (ok && type === 5 && Number.isFinite(f[0x0b])) {
      const [cx, cy, a0, r, ouverture] = [f[2], f[3], f[4], f[5], f[0x0b]];
      const n = Math.max(4, Math.ceil(Math.abs(rad(ouverture)) / PAS_ANGLE));
      const pts: [number, number][] = [];
      for (let k = 0; k <= n; k++) {
        const an = rad(a0 + (ouverture * k) / n);
        pts.push([cx + r * Math.cos(an), cy + r * Math.sin(an)]);
      }
      traits.push({ pts, couleur: COULEUR_DES, calque: "Tracé" });
    } else if (ok && type === 0x22 && texte.trim()) {
      textes.push({ x: f[2], y: f[3], texte, couleur: "#000000", hauteur: f[5] || 5, rotation: f[4] || 0 });
    }
    i = p - 1;
  }
  return finaliserDessin(traits, textes);
}
