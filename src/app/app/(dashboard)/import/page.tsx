"use client";

import { useState, useRef } from "react";
import {
  Card, CardContent, CardHeader, CardTitle, CardDescription,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Upload, FileSpreadsheet, CheckCircle, AlertCircle, Loader2 } from "lucide-react";
import { useToast } from "@/components/ui/toast";

interface ImportResult {
  logId: number;
  total: number;
  cree: number;
  maj: number;
  ignore: number;
  clientsCrees: number;
  /** Lignes ignorées faute de nom de client (toute commande a un client). */
  sansClient?: number;
  annee: number;
  message: string;
}

export default function ImportPage() {
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const { toast } = useToast();

  async function handleUpload() {
    if (!file) return;
    setUploading(true);
    setError(null);
    setResult(null);

    const formData = new FormData();
    formData.append("file", file);

    try {
      const res = await fetch("/api/import", {
        method: "POST",
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Erreur lors de l'import");
        toast({ title: "Erreur", description: data.error, variant: "error" });
      } else {
        setResult(data);
        toast({ title: "Import termine", description: data.message, variant: "success" });
      }
    } catch (e: any) {
      setError(e.message || "Erreur reseau");
      toast({ title: "Erreur", description: e.message, variant: "error" });
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Mise a jour (Import)</h1>
        <p className="text-sm text-muted-foreground">
          Import du fichier &quot;Situation&quot; Excel (.xlsx) - Mode UPSERT
        </p>
      </div>

      {/* Instructions */}
      <Card className="cmyk-border-top">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <FileSpreadsheet className="h-5 w-5 text-primary" />
            Format attendu
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm">
          <div className="rounded-md bg-muted p-3 space-y-1">
            <p className="font-medium">Le fichier doit contenir des feuilles nommees par mois:</p>
            <p className="text-muted-foreground">JANVIER, FEVRIER, MARS, AVRIL, MAI, JUIN, JUILLET, AOUT, SEPTEMBRE, OCTOBRE, NOVEMBRE, DECEMBRE</p>
          </div>
          <div className="grid grid-cols-2 gap-2 text-xs">
            <div><span className="text-muted-foreground">Col A:</span> Date</div>
            <div><span className="text-muted-foreground">Col B:</span> Nom client</div>
            <div><span className="text-muted-foreground">Col C:</span> Nom fichier</div>
            <div><span className="text-muted-foreground">Col D:</span> Code fichier</div>
            <div><span className="text-muted-foreground">Col N (14):</span> Prix CHIP7</div>
            <div><span className="text-muted-foreground">Col O (15):</span> Prix public</div>
            <div><span className="text-muted-foreground">Col P (16):</span> Verse</div>
            <div><span className="text-muted-foreground">Col Q (17):</span> Reste / Observation</div>
          </div>
          <div className="rounded-md bg-amber-50 border border-amber-200 p-3">
            <p className="text-xs text-amber-800">
              <strong>UPSERT:</strong> Les commandes existantes (date + nom fichier) sont mises a jour.
              Les nouvelles sont creees avec un numero auto-genere.
              Les versements ne sont jamais ecrases.
            </p>
          </div>
        </CardContent>
      </Card>

      {/* Upload zone */}
      <Card>
        <CardContent className="p-6">
          <div
            className="flex flex-col items-center justify-center border-2 border-dashed border-muted-foreground/30 rounded-lg p-8 text-center hover:border-primary/50 transition-colors cursor-pointer"
            onClick={() => fileRef.current?.click()}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              const f = e.dataTransfer.files[0];
              if (f && f.name.endsWith(".xlsx")) setFile(f);
            }}
          >
            {file ? (
              <div className="flex flex-col items-center gap-2">
                <FileSpreadsheet className="h-12 w-12 text-green-600" />
                <p className="font-medium">{file.name}</p>
                <p className="text-xs text-muted-foreground">{(file.size / 1024).toFixed(0)} KB</p>
              </div>
            ) : (
              <div className="flex flex-col items-center gap-2">
                <Upload className="h-12 w-12 text-muted-foreground/50" />
                <p className="font-medium">Cliquez ou glissez un fichier .xlsx</p>
                <p className="text-xs text-muted-foreground">Fichier Situation mensuel</p>
              </div>
            )}
            <input
              ref={fileRef}
              type="file"
              accept=".xlsx"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) setFile(f);
              }}
            />
          </div>

          <div className="flex justify-center gap-3 mt-4">
            {file && (
              <Button variant="outline" onClick={() => setFile(null)}>
                Changer
              </Button>
            )}
            <Button
              onClick={handleUpload}
              disabled={!file || uploading}
            >
              {uploading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Import en cours...
                </>
              ) : (
                <>
                  <Upload className="h-4 w-4" />
                  Importer
                </>
              )}
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Error */}
      {error && (
        <Card className="border-destructive bg-destructive/5">
          <CardContent className="p-4">
            <div className="flex items-center gap-2 text-destructive">
              <AlertCircle className="h-5 w-5" />
              <p className="font-medium">{error}</p>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Result */}
      {result && (
        <Card className="border-green-500">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-green-700">
              <CheckCircle className="h-5 w-5" />
              Import reussi
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <div className="rounded-md border p-3 text-center">
                <p className="text-xs text-muted-foreground">Total lignes</p>
                <p className="text-2xl font-bold">{result.total}</p>
              </div>
              <div className="rounded-md border p-3 text-center bg-green-50">
                <p className="text-xs text-muted-foreground">Creees</p>
                <p className="text-2xl font-bold text-green-600">{result.cree}</p>
              </div>
              <div className="rounded-md border p-3 text-center bg-blue-50">
                <p className="text-xs text-muted-foreground">Mises a jour</p>
                <p className="text-2xl font-bold text-blue-600">{result.maj}</p>
              </div>
              <div className="rounded-md border p-3 text-center bg-amber-50">
                <p className="text-xs text-muted-foreground">Ignorees</p>
                <p className="text-2xl font-bold text-amber-600">{result.ignore}</p>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <Badge variant="default">Annee: {result.annee}</Badge>
              {result.clientsCrees > 0 && (
                <Badge variant="success">{result.clientsCrees} client(s) cree(s)</Badge>
              )}
              {(result.sansClient ?? 0) > 0 && (
                <Badge variant="warning">{result.sansClient} ligne(s) sans client</Badge>
              )}
              <Badge variant="neutral">Log #{result.logId}</Badge>
            </div>
            <p className="text-sm text-muted-foreground">{result.message}</p>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
