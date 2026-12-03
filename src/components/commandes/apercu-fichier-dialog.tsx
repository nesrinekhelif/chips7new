"use client";

/**
 * Visualiseur de fichiers d'une commande : PDF, AI, EPS/PS, DXF, DWG, DES (PICADOR).
 *  - PDF et AI « compatible PDF » : visionneuse PDF du navigateur
 *  - EPS / PS / AI ancien format : converti en PDF par le serveur (Ghostscript)
 *  - DXF : tracé SVG (zoom molette, déplacement souris, double-clic = tout voir)
 *  - DWG : vignette enregistrée par le logiciel de CAO
 *  - DES : tracé PICADOR (format binaire lu dans le navigateur), même vue que le DXF
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { AlertTriangle, Download, Expand, Info, Loader2, ZoomIn, ZoomOut } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  construireDessin,
  estFichierDes,
  extensionFichier,
  lireDes,
  vignetteDwg,
  type Dessin,
} from "@/lib/apercu-dessin";

/** Fichier à visualiser : déjà déposé sur une commande, ou choisi localement (pas encore envoyé). */
export type FichierApercu = { commandeId: number | string; fichierId: number; nom: string } | { local: File };

/** Extensions ouvertes par le visualiseur. */
export { apercuPossible } from "@/lib/apercu-dessin";

const nomDe = (f: FichierApercu) => ("local" in f ? f.local.name : f.nom);

type Etat =
  | { type: "chargement"; texte: string }
  | { type: "erreur"; titre: string; detail?: string }
  | { type: "pdf"; url: string }
  | { type: "image"; url: string }
  | { type: "dxf"; dessin: Dessin };

async function lireErreur(res: Response): Promise<string> {
  const data = await res.json().catch(() => ({}) as { error?: string });
  return data.error || `Erreur ${res.status}`;
}

export function ApercuFichierDialog({
  fichier,
  onClose,
  onDownload,
}: {
  fichier: FichierApercu | null;
  onClose: () => void;
  onDownload?: (fichierId: number) => void;
}) {
  const [etat, setEtat] = useState<Etat>({ type: "chargement", texte: "Préparation de l'aperçu…" });

  useEffect(() => {
    if (!fichier) return;
    let annule = false;
    const urls: string[] = [];
    const urlBlob = (b: Blob) => {
      const u = URL.createObjectURL(b);
      urls.push(u);
      return u;
    };
    const source = fichier;
    const ext = extensionFichier(nomDe(source));
    const maj = (e: Etat) => {
      if (!annule) setEtat(e);
    };

    async function charger() {
      maj({ type: "chargement", texte: "Préparation de l'aperçu…" });
      const lireBlob = async (): Promise<Blob> => {
        if ("local" in source) return source.local;
        const res = await fetch(`/api/commandes/${source.commandeId}/fichiers/${source.fichierId}/apercu`);
        if (!res.ok) throw new Error(await lireErreur(res));
        return res.blob();
      };
      const convertirPdf = (): Promise<Response> => {
        if (!("local" in source)) {
          return fetch(`/api/commandes/${source.commandeId}/fichiers/${source.fichierId}/apercu?format=pdf`);
        }
        const fd = new FormData();
        fd.append("file", source.local);
        return fetch("/api/apercu/pdf", { method: "POST", body: fd });
      };
      const enPdf = (b: Blob) => (b.type === "application/pdf" ? b : new Blob([b], { type: "application/pdf" }));

      if (ext === "dxf") {
        const [blob, { default: DxfParser }] = await Promise.all([lireBlob(), import("dxf-parser")]);
        const dxf = new DxfParser().parseSync(await blob.text());
        const dessin = construireDessin(dxf);
        if (!dessin.traits.length && !dessin.textes.length) {
          maj({
            type: "erreur",
            titre: "Aucun tracé lisible dans ce DXF",
            detail: "Le fichier est vide ou utilise des entités non prises en charge.",
          });
        } else {
          maj({ type: "dxf", dessin });
        }
        return;
      }
      if (ext === "des") {
        const buffer = await (await lireBlob()).arrayBuffer();
        const dessin = estFichierDes(buffer) ? lireDes(buffer) : null;
        maj(
          dessin && dessin.traits.length
            ? { type: "dxf", dessin }
            : {
                type: "erreur",
                titre: "Fichier DES non reconnu",
                detail:
                  "Seuls les fichiers PICADOR (FicDes) sont pris en charge. Téléchargez le fichier pour l'ouvrir dans votre logiciel de CAO.",
              }
        );
        return;
      }
      if (ext === "dwg") {
        const image = vignetteDwg(await (await lireBlob()).arrayBuffer());
        maj(
          image
            ? { type: "image", url: urlBlob(image) }
            : {
                type: "erreur",
                titre: "Pas de vignette dans ce fichier DWG",
                detail:
                  "Le format DWG n'est pas lisible par le navigateur. Exportez-le en DXF ou PDF pour un aperçu complet, ou téléchargez-le.",
              }
        );
        return;
      }
      if (ext === "pdf") {
        maj({ type: "pdf", url: urlBlob(enPdf(await lireBlob())) });
        return;
      }
      if (ext === "ai") {
        // AI récent = PDF : pas de conversion
        const blob = await lireBlob();
        const debut = new TextDecoder("latin1").decode(await blob.slice(0, 5).arrayBuffer());
        if (debut === "%PDF-") {
          maj({ type: "pdf", url: urlBlob(enPdf(blob)) });
          return;
        }
      }
      maj({ type: "chargement", texte: "Conversion du fichier PostScript…" });
      const res = await convertirPdf();
      if (!res.ok) throw new Error(await lireErreur(res));
      maj({ type: "pdf", url: urlBlob(await res.blob()) });
    }

    charger().catch((e: unknown) =>
      maj({ type: "erreur", titre: "Aperçu impossible", detail: e instanceof Error ? e.message : String(e) })
    );
    return () => {
      annule = true;
      urls.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [fichier]);

  return (
    <Dialog open={!!fichier} onOpenChange={(ouvert) => !ouvert && onClose()}>
      <DialogContent className="max-w-6xl w-[95vw] gap-0 p-0 overflow-hidden">
        <DialogHeader className="flex-row items-center gap-2 border-b px-4 py-3 pr-12">
          <DialogTitle className="truncate text-base">{fichier ? nomDe(fichier) : ""}</DialogTitle>
          <Badge variant="secondary">{extensionFichier(fichier ? nomDe(fichier) : "").toUpperCase()}</Badge>
          {fichier && !("local" in fichier) && onDownload && (
            <Button variant="outline" size="sm" className="ml-auto" onClick={() => onDownload(fichier.fichierId)}>
              <Download className="h-3.5 w-3.5" /> Télécharger
            </Button>
          )}
        </DialogHeader>
        <div className="relative h-[78vh] bg-muted/40">
          {etat.type === "chargement" && (
            <Message icone={<Loader2 className="h-8 w-8 animate-spin" />} titre={etat.texte} />
          )}
          {etat.type === "erreur" && (
            <Message icone={<AlertTriangle className="h-8 w-8" />} titre={etat.titre} detail={etat.detail} />
          )}
          {etat.type === "pdf" && (
            <iframe title="Aperçu PDF" src={`${etat.url}#view=FitH`} className="h-full w-full border-0" />
          )}
          {etat.type === "image" && (
            <div className="flex h-full flex-col items-center justify-center gap-3 p-4">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={etat.url}
                alt="Vignette du dessin DWG"
                className="max-h-[80%] max-w-[90%] bg-white shadow-md [image-rendering:pixelated]"
              />
              <p className="flex items-center gap-1 text-xs text-muted-foreground">
                <Info className="h-3.5 w-3.5" />
                Vignette enregistrée par le logiciel de CAO (basse résolution). Pour le tracé exact, exportez en DXF ou
                PDF.
              </p>
            </div>
          )}
          {etat.type === "dxf" && <VueDxf dessin={etat.dessin} />}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function Message({ icone, titre, detail }: { icone: React.ReactNode; titre: string; detail?: string }) {
  return (
    <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-8 text-center text-muted-foreground">
      {icone}
      <p className="font-medium text-foreground">{titre}</p>
      {detail && <p className="max-w-md text-sm">{detail}</p>}
    </div>
  );
}

const fmt = (v: number) => v.toLocaleString("fr-FR", { maximumFractionDigits: v < 100 ? 2 : 0 });

function VueDxf({ dessin }: { dessin: Dessin }) {
  const { minX, minY, maxX, maxY } = dessin.limites;
  const larg = maxX - minX || 1;
  const haut = maxY - minY || 1;
  const marge = Math.max(larg, haut) * 0.03;
  const initiale = useRef<number[]>([minX - marge, -maxY - marge, larg + 2 * marge, haut + 2 * marge]);
  const [vue, setVue] = useState<number[]>(initiale.current);
  const svgRef = useRef<SVGSVGElement>(null);
  const zoneRef = useRef<HTMLDivElement>(null);
  const depart = useRef<{ x: number; y: number; vue: number[] } | null>(null);

  const zoomer = useCallback((facteur: number, cx?: number, cy?: number) => {
    const svg = svgRef.current;
    if (!svg) return;
    const r = svg.getBoundingClientRect();
    const pt = svg.createSVGPoint();
    pt.x = cx ?? r.left + r.width / 2;
    pt.y = cy ?? r.top + r.height / 2;
    const p = pt.matrixTransform(svg.getScreenCTM()!.inverse());
    setVue((v) => [p.x - (p.x - v[0]) / facteur, p.y - (p.y - v[1]) / facteur, v[2] / facteur, v[3] / facteur]);
  }, []);

  // Molette : écouteur non passif pour empêcher le défilement de la page
  useEffect(() => {
    const zone = zoneRef.current;
    if (!zone) return;
    const molette = (ev: WheelEvent) => {
      ev.preventDefault();
      zoomer(ev.deltaY < 0 ? 1.2 : 1 / 1.2, ev.clientX, ev.clientY);
    };
    zone.addEventListener("wheel", molette, { passive: false });
    return () => zone.removeEventListener("wheel", molette);
  }, [zoomer]);

  return (
    <div className="flex h-full flex-col">
      <div className="relative min-h-0 flex-1">
        <div
          ref={zoneRef}
          className="h-full w-full cursor-grab touch-none overflow-hidden bg-white active:cursor-grabbing"
          onPointerDown={(ev) => {
            depart.current = { x: ev.clientX, y: ev.clientY, vue };
            ev.currentTarget.setPointerCapture(ev.pointerId);
          }}
          onPointerMove={(ev) => {
            const d = depart.current;
            const ctm = svgRef.current?.getScreenCTM();
            if (!d || !ctm) return;
            setVue([d.vue[0] - (ev.clientX - d.x) / ctm.a, d.vue[1] - (ev.clientY - d.y) / ctm.d, d.vue[2], d.vue[3]]);
          }}
          onPointerUp={() => {
            depart.current = null;
          }}
          onPointerCancel={() => {
            depart.current = null;
          }}
          onDoubleClick={() => setVue(initiale.current)}
        >
          <svg ref={svgRef} className="h-full w-full" viewBox={vue.join(" ")} preserveAspectRatio="xMidYMid meet">
            <g fill="none" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round">
              {dessin.traits.map((t, i) => (
                <path
                  key={i}
                  vectorEffect="non-scaling-stroke"
                  stroke={t.couleur}
                  d={"M" + t.pts.map(([x, y]) => `${x.toFixed(3)} ${(-y).toFixed(3)}`).join("L")}
                />
              ))}
            </g>
            <g fontFamily="Arial, sans-serif">
              {dessin.textes.map((t, i) => (
                <text
                  key={i}
                  x={t.x}
                  y={-t.y}
                  fontSize={t.hauteur}
                  fill={t.couleur}
                  transform={`rotate(${-t.rotation} ${t.x} ${-t.y})`}
                >
                  {t.texte}
                </text>
              ))}
            </g>
          </svg>
        </div>

        <div className="absolute bottom-3 left-3 flex gap-1">
          <Button
            variant="outline"
            size="icon"
            className="h-8 w-8 bg-card"
            title="Zoom avant"
            onClick={() => zoomer(1.25)}
          >
            <ZoomIn className="h-4 w-4" />
          </Button>
          <Button
            variant="outline"
            size="icon"
            className="h-8 w-8 bg-card"
            title="Zoom arrière"
            onClick={() => zoomer(0.8)}
          >
            <ZoomOut className="h-4 w-4" />
          </Button>
          <Button
            variant="outline"
            size="icon"
            className="h-8 w-8 bg-card"
            title="Tout afficher (double-clic)"
            onClick={() => setVue(initiale.current)}
          >
            <Expand className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {/* Légende sous le dessin : elle ne masque plus le tracé */}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1 border-t bg-card px-4 py-2 text-xs">
        <span className="font-semibold">
          Encombrement : {fmt(larg)} × {fmt(haut)}
        </span>
        <span className="text-muted-foreground">Longueurs tracées (unités du dessin) :</span>
        {dessin.longueurs.map((g) => (
          <span key={g.couleur + g.calque} className="inline-flex items-center gap-1.5">
            <span className="inline-block h-3 w-3 rounded-sm border" style={{ background: g.couleur }} />
            {g.calque}
            <span className="font-medium tabular-nums">{fmt(g.longueur)}</span>
          </span>
        ))}
        <span className="ml-auto text-muted-foreground">Molette : zoom · glisser : déplacer</span>
      </div>
    </div>
  );
}
