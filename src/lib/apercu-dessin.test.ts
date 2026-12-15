import DxfParser from "dxf-parser";
import { describe, expect, it } from "vitest";
import {
  apercuPossible,
  construireDessin,
  estFichierDes,
  extensionFichier,
  lireDes,
  vignetteDwg,
} from "./apercu-dessin";

// Forme de test : rectangle 200 × 100 (calque COUPE, rouge) dont le côté droit est un arc (bulge),
// un rainage vertical (calque RAINAGE, bleu), un demi-cercle et un bloc « TROU » inséré à l'échelle 2.
const DXF = [
  "0",
  "SECTION",
  "2",
  "TABLES",
  "0",
  "TABLE",
  "2",
  "LAYER",
  "70",
  "2",
  "0",
  "LAYER",
  "2",
  "COUPE",
  "70",
  "0",
  "62",
  "1",
  "6",
  "CONTINUOUS",
  "0",
  "LAYER",
  "2",
  "RAINAGE",
  "70",
  "0",
  "62",
  "5",
  "6",
  "CONTINUOUS",
  "0",
  "ENDTAB",
  "0",
  "ENDSEC",
  "0",
  "SECTION",
  "2",
  "BLOCKS",
  "0",
  "BLOCK",
  "8",
  "0",
  "2",
  "TROU",
  "70",
  "0",
  "10",
  "0",
  "20",
  "0",
  "30",
  "0",
  "0",
  "CIRCLE",
  "8",
  "COUPE",
  "10",
  "0",
  "20",
  "0",
  "30",
  "0",
  "40",
  "5",
  "0",
  "ENDBLK",
  "0",
  "ENDSEC",
  "0",
  "SECTION",
  "2",
  "ENTITIES",
  "0",
  "LWPOLYLINE",
  "8",
  "COUPE",
  "90",
  "4",
  "70",
  "1",
  "10",
  "0",
  "20",
  "0",
  "42",
  "0",
  "10",
  "200",
  "20",
  "0",
  "42",
  "0.4142",
  "10",
  "200",
  "20",
  "100",
  "10",
  "0",
  "20",
  "100",
  "0",
  "LINE",
  "8",
  "RAINAGE",
  "10",
  "50",
  "20",
  "0",
  "30",
  "0",
  "11",
  "50",
  "21",
  "100",
  "31",
  "0",
  "0",
  "ARC",
  "8",
  "COUPE",
  "10",
  "100",
  "20",
  "100",
  "30",
  "0",
  "40",
  "30",
  "50",
  "0",
  "51",
  "180",
  "0",
  "INSERT",
  "8",
  "COUPE",
  "2",
  "TROU",
  "10",
  "25",
  "20",
  "50",
  "30",
  "0",
  "41",
  "2",
  "42",
  "2",
  "50",
  "0",
  "0",
  "ENDSEC",
  "0",
  "EOF",
].join("\n");

describe("construireDessin (DXF)", () => {
  const dessin = construireDessin(new DxfParser().parseSync(DXF));

  it("convertit toutes les entités, blocs compris", () => {
    expect(dessin.traits).toHaveLength(4);
  });

  it("calcule l'encombrement (arc du bulge et demi-cercle inclus)", () => {
    expect(dessin.limites.minX).toBeCloseTo(0);
    expect(dessin.limites.maxX).toBeCloseTo(220.7, 0);
    expect(dessin.limites.minY).toBeCloseTo(0);
    expect(dessin.limites.maxY).toBeCloseTo(130, 0);
  });

  it("totalise les longueurs par calque avec la couleur du calque", () => {
    const parCalque = Object.fromEntries(dessin.longueurs.map((g) => [g.calque, g]));
    expect(parCalque.RAINAGE).toMatchObject({ couleur: "#0000ff" });
    expect(parCalque.RAINAGE.longueur).toBeCloseTo(100);
    expect(parCalque.COUPE.couleur).toBe("#ff0000");
    // 3 côtés droits (500) + arc 90° r 70,7 (111) + demi-cercle r 30 (94) + cercle r 10 (63)
    expect(parCalque.COUPE.longueur).toBeCloseTo(768, -1);
  });
});

describe("vignetteDwg", () => {
  function dwgAvecBmp(): ArrayBuffer {
    const dib = new Uint8Array(56);
    const dv = new DataView(dib.buffer);
    dv.setUint32(0, 40, true);
    dv.setInt32(4, 2, true);
    dv.setInt32(8, 2, true);
    dv.setUint16(12, 1, true);
    dv.setUint16(14, 24, true);
    const sentinelle = [0x1f, 0x25, 0x6d, 0x07, 0xd4, 0x36, 0x28, 0x28, 0x9d, 0x57, 0xca, 0x3f, 0x9d, 0x44, 0x10, 0x2b];
    const adresse = 0x40;
    const debut = adresse + 30;
    const octets = new Uint8Array(debut + dib.length);
    const vue = new DataView(octets.buffer);
    octets.set([...Buffer.from("AC1018")]);
    vue.setUint32(0x0d, adresse, true);
    octets.set(sentinelle, adresse);
    octets[adresse + 20] = 1; // une image
    octets[adresse + 21] = 2; // code 2 = BMP
    vue.setUint32(adresse + 22, debut, true);
    vue.setUint32(adresse + 26, dib.length, true);
    octets.set(dib, debut);
    return octets.buffer;
  }

  it("extrait la vignette BMP en ajoutant l'en-tête de fichier", async () => {
    const image = vignetteDwg(dwgAvecBmp());
    expect(image?.type).toBe("image/bmp");
    const octets = new Uint8Array(await image!.arrayBuffer());
    expect(String.fromCharCode(octets[0], octets[1])).toBe("BM");
    expect(image!.size).toBe(14 + 56);
  });

  it("renvoie null pour un fichier qui n'est pas un DWG ou sans vignette", () => {
    expect(vignetteDwg(new TextEncoder().encode("pas un dwg du tout, vraiment").buffer)).toBeNull();
    expect(vignetteDwg(new Uint8Array(64).fill(0x41).buffer)).toBeNull();
  });
});

describe("extensions", () => {
  it("reconnaît les formats du visualiseur, sans tenir compte de la casse", () => {
    expect(extensionFichier("Forme.Boite.DXF")).toBe("dxf");
    for (const nom of ["a.pdf", "b.AI", "c.eps", "d.dxf", "e.dwg", "f.des"]) expect(apercuPossible(nom)).toBe(true);
    expect(apercuPossible("photo.png")).toBe(false);
    expect(apercuPossible("sans-extension")).toBe(false);
  });
});

describe("lireDes (PICADOR)", () => {
  // Fichier synthétique au format observé : en-tête FicDes99, une ligne, un arc, un texte
  function des(): ArrayBuffer {
    const octets: number[] = [];
    const f32 = (code: number, v: number) => {
      const b = new DataView(new ArrayBuffer(4));
      b.setFloat32(0, v, true);
      octets.push(code, ...new Uint8Array(b.buffer));
    };
    const u32 = (v: number) => octets.push(v & 0xff, (v >> 8) & 0xff, (v >> 16) & 0xff, v >>> 24);
    const attributs = () => octets.push(0x96, 1, 0x97, 1, 0x98, 1, 0x99, 0);
    octets.push(...Buffer.from("FicDes99, PICADOR est une marque deposee."));
    // Ligne verticale de (10, 20) à (10, 70) : milieu (10, 45), angle 90°, demi-longueur 25
    octets.push(0x01, 1, 0, 0, 0);
    f32(0x02, 10);
    f32(0x03, 45);
    f32(0x04, 90);
    f32(0x05, 25);
    attributs();
    // Arc : centre (100, 100), départ 0°, rayon 10, ouverture 180°
    octets.push(0x01, 5, 0, 0, 0);
    f32(0x02, 100);
    f32(0x03, 100);
    f32(0x04, 0);
    f32(0x05, 10);
    attributs();
    octets.push(0xaa, 0xaa, 0x47);
    u32(3);
    octets.push(0x48);
    u32(3);
    f32(0x0b, 180);
    // Texte « REF 1 », hauteur 8
    octets.push(0x01, 0x22, 0, 0, 0);
    f32(0x02, 5);
    f32(0x03, 5);
    f32(0x04, 0);
    f32(0x05, 8);
    attributs();
    octets.push(0x12);
    u32(0);
    octets.push(0x9a, 1, 0xd8);
    u32(5);
    octets.push(...Buffer.from("REF 1"));
    octets.push(0xe1);
    u32(5);
    octets.push(...Buffer.from("Arial"));
    return new Uint8Array(octets).buffer;
  }

  it("reconnaît l'en-tête PICADOR", () => {
    expect(estFichierDes(des())).toBe(true);
    expect(estFichierDes(new TextEncoder().encode("0 SECTION").buffer)).toBe(false);
  });

  it("lit lignes (milieu + demi-longueur), arcs et textes", () => {
    const d = lireDes(des());
    expect(d.traits).toHaveLength(2);
    const [ligne, arc] = d.traits;
    expect(ligne.pts[0][0]).toBeCloseTo(10);
    expect(ligne.pts[0][1]).toBeCloseTo(20);
    expect(ligne.pts[1][0]).toBeCloseTo(10);
    expect(ligne.pts[1][1]).toBeCloseTo(70);
    expect(arc.pts[0][0]).toBeCloseTo(110);
    expect(arc.pts.at(-1)![0]).toBeCloseTo(90);
    expect(d.textes).toEqual([expect.objectContaining({ texte: "REF 1", hauteur: 8 })]);
    // Ligne 50 + demi-cercle de rayon 10
    expect(d.longueurs[0].longueur).toBeCloseTo(50 + Math.PI * 10, 1);
  });
});

describe("construireDessin (entités directes)", () => {
  const calques = { tables: { layer: { layers: { CACHE: { visible: false, color: 0xff0000 }, BLANC: { color: 0xffffff } } } } };
  const dessiner = (entities: unknown[], blocks = {}) => construireDessin({ ...calques, entities, blocks });

  it("ellipse, spline (calculée ou par ses points), solide, entité inconnue ou trop courte", () => {
    const d = dessiner([
      { type: "ELLIPSE", layer: "E", center: { x: 0, y: 0 }, majorAxisEndPoint: { x: 10, y: 0 }, axisRatio: 0.5 },
      { type: "ELLIPSE", layer: "E", center: { x: 0, y: 0 }, majorAxisEndPoint: { x: 0, y: 10 }, startAngle: 1, endAngle: 0.5 },
      {
        type: "SPLINE",
        controlPoints: [{ x: 0, y: 0 }, { x: 10, y: 10 }, { x: 20, y: 0 }, { x: 30, y: 10 }],
        knotValues: [0, 0, 0, 0, 1, 1, 1, 1],
        degreeOfSplineCurve: 3,
      },
      { type: "SPLINE", controlPoints: [{ x: 0, y: 0 }, { x: 5, y: 5 }], fitPoints: [{ x: 0, y: 0 }, { x: 1, y: 1 }] },
      { type: "SPLINE" },
      { type: "SOLID", points: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }] },
      { type: "3DFACE" },
      { type: "LINE", vertices: [{ x: 0, y: 0 }] },
      { type: "POLYLINE", vertices: [{ x: 0, y: 0 }, { x: 0, y: 0, bulge: 1 }, { x: 0, y: 0 }, { x: 1, y: 1, faces: [1] }] },
      { type: "HATCH" },
    ]);
    // 2 ellipses + spline calculée + spline par points + solide fermé + polyligne (arc de longueur nulle ignoré)
    expect(d.traits).toHaveLength(6);
    expect(d.traits[5].pts).toHaveLength(2);
    expect(d.traits[0].pts.length).toBeGreaterThan(24);
    expect(d.traits[4].pts).toHaveLength(4);
    expect(d.limites.maxX).toBeCloseTo(30, 0);
  });

  it("calque masqué ignoré ; couleur propre, du bloc (DUBLOC) ou blanc rendu en noir", () => {
    const blocs = { B: { entities: [{ type: "LINE", layer: "X", colorIndex: 0, vertices: [{ x: 0, y: 0 }, { x: 1, y: 0 }] }] } };
    const d = dessiner(
      [
        { type: "LINE", layer: "CACHE", vertices: [{ x: 0, y: 0 }, { x: 9, y: 9 }] },
        { type: "LINE", layer: "BLANC", vertices: [{ x: 0, y: 0 }, { x: 1, y: 0 }] },
        { type: "LINE", color: 0x00ff00, colorIndex: 3, vertices: [{ x: 0, y: 0 }, { x: 1, y: 0 }] },
        { type: "INSERT", name: "B", color: 0x0000ff, colorIndex: 5, position: { x: 0, y: 0 } },
        { type: "INSERT", name: "ABSENT", position: { x: 0, y: 0 } },
      ],
      blocs
    );
    expect(d.traits.map((t) => [t.couleur, t.calque])).toEqual([
      ["#000000", "BLANC"],
      ["#00ff00", "0"],
      ["#0000ff", "X"],
    ]);
  });

  it("bloc en grille, avec miroir (extrusion négative) et rotation", () => {
    const blocs = { P: { position: { x: 0, y: 0 }, entities: [{ type: "LINE", vertices: [{ x: 0, y: 0 }, { x: 1, y: 0 }] }] } };
    const d = dessiner(
      [
        { type: "INSERT", name: "P", position: { x: 0, y: 0 }, columnCount: 2, rowCount: 2, columnSpacing: 10, rowSpacing: 20, extrusionDirectionZ: -1 },
        { type: "INSERT", name: "P", position: { x: 100, y: 0 }, rotation: 90, extrusionDirection: { z: 1 } },
      ],
      blocs
    );
    expect(d.traits).toHaveLength(5);
    expect(d.limites.minX).toBeCloseTo(-11);
    expect(d.traits[4].pts[1][1]).toBeCloseTo(1);
  });

  it("textes : codes MTEXT retirés, textes vides ignorés ; encombrement des textes seuls", () => {
    const d = dessiner([
      { type: "MTEXT", position: { x: 5, y: 7 }, text: "{\\fArial;REF}\\PA", height: 4, rotation: 30 },
      { type: "TEXT", startPoint: { x: 50, y: 70 }, text: "B" },
      { type: "TEXT", startPoint: { x: 0, y: 0 }, text: "   " },
      { type: "TEXT", text: "sans position" },
    ]);
    expect(d.traits).toHaveLength(0);
    expect(d.textes.map((t) => [t.texte, t.hauteur, t.rotation])).toEqual([
      ["REF A", 4, 30],
      ["B", 2.5, 0],
    ]);
    expect(d.limites.maxX).toBeCloseTo(50);
  });

  it("dessin vide", () => {
    expect(construireDessin(null).traits).toEqual([]);
  });
});

describe("vignetteDwg (PNG et recherche de la sentinelle)", () => {
  const sentinelle = [0x1f, 0x25, 0x6d, 0x07, 0xd4, 0x36, 0x28, 0x28, 0x9d, 0x57, 0xca, 0x3f, 0x9d, 0x44, 0x10, 0x2b];
  function dwg(images: [code: number, contenu: Uint8Array][], adresseEnTete: number): ArrayBuffer {
    const adresse = 0x40;
    let debut = adresse + 21 + 9 * images.length;
    const octets = new Uint8Array(debut + images.reduce((s, [, c]) => s + c.length, 0));
    const vue = new DataView(octets.buffer);
    octets.set([...Buffer.from("AC1018")]);
    vue.setUint32(0x0d, adresseEnTete, true);
    octets.set(sentinelle, adresse);
    octets[adresse + 20] = images.length;
    images.forEach(([code, contenu], i) => {
      const p = adresse + 21 + 9 * i;
      octets[p] = code;
      vue.setUint32(p + 1, debut, true);
      vue.setUint32(p + 5, contenu.length, true);
      octets.set(contenu, debut);
      debut += contenu.length;
    });
    return octets.buffer;
  }

  it("préfère le PNG et retrouve la sentinelle si l'adresse de l'en-tête est fausse", () => {
    const image = vignetteDwg(dwg([[2, new Uint8Array(40)], [6, new Uint8Array([0x89, 0x50, 0x4e, 0x47])]], 0));
    expect(image?.type).toBe("image/png");
    expect(image?.size).toBe(4);
  });

  it("BMP 8 bits sans nombre de couleurs : palette de 256 dans le décalage des pixels", async () => {
    const dib = new Uint8Array(40);
    new DataView(dib.buffer).setUint32(0, 40, true);
    new DataView(dib.buffer).setUint16(14, 8, true);
    const image = vignetteDwg(dwg([[2, dib], [3, new Uint8Array(0)]], 0x40));
    const entete = new DataView(await image!.arrayBuffer());
    expect(entete.getUint32(10, true)).toBe(14 + 40 + 256 * 4);
  });

  it("aucune image exploitable : null", () => {
    expect(vignetteDwg(dwg([[9, new Uint8Array(4)]], 0x40))).toBeNull();
  });
});
