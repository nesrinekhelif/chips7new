# CHIP7 — Sauvegarde de la base PostgreSQL et des fichiers MinIO (conteneurs Docker).
#
# Usage :
#   powershell -ExecutionPolicy Bypass -File scripts\sauvegarde.ps1
#   powershell -ExecutionPolicy Bypass -File scripts\sauvegarde.ps1 -Destination "D:\Sauvegardes\chip7" -Conserver 30
#
# Produit dans la destination :
#   chip7-base-AAAAMMJJ-HHMMSS.dump      (pg_dump, format custom)
#   chip7-fichiers-AAAAMMJJ-HHMMSS.zip   (copie du dossier /data de MinIO)
# et ne garde que les `Conserver` sauvegardes les plus récentes de chaque type.
#
# Restauration (à faire application arrêtée) :
#   Base :
#     docker cp chip7-base-....dump chip7new-db:/tmp/restauration.dump
#     docker exec chip7new-db pg_restore -U chip7 -d chip7 --clean --if-exists /tmp/restauration.dump
#   Fichiers :
#     docker stop chip7new-minio
#     (décompresser le .zip, puis) docker cp <dossier>\data\. chip7new-minio:/data
#     docker start chip7new-minio
#
# Planification quotidienne (Planificateur de tâches Windows), par exemple à 20 h :
#   schtasks /Create /SC DAILY /ST 20:00 /TN "CHIP7 sauvegarde" /TR "powershell -ExecutionPolicy Bypass -File \"<chemin>\scripts\sauvegarde.ps1\""

param(
  [string]$Destination = (Join-Path $PSScriptRoot "..\sauvegardes"),
  [int]$Conserver = 14,
  [string]$ConteneurBase = "chip7new-db",
  [string]$ConteneurFichiers = "chip7new-minio"
)

$ErrorActionPreference = "Stop"

function Verifier($etape) {
  if ($LASTEXITCODE -ne 0) { throw "Échec : $etape (code $LASTEXITCODE)" }
}

New-Item -ItemType Directory -Force -Path $Destination | Out-Null
$Destination = (Resolve-Path $Destination).Path
$horodatage = Get-Date -Format "yyyyMMdd-HHmmss"

# ── Base de données ──
# Le dump est écrit dans le conteneur puis copié : un pipe PowerShell 5.1 abîmerait le binaire.
$dump = "chip7-base-$horodatage.dump"
docker exec $ConteneurBase pg_dump -U chip7 -d chip7 -Fc -f "/tmp/$dump"; Verifier "pg_dump"
docker cp "${ConteneurBase}:/tmp/$dump" (Join-Path $Destination $dump); Verifier "copie du dump"
docker exec $ConteneurBase rm -f "/tmp/$dump" | Out-Null
Write-Host "Base      : $dump"

# ── Fichiers MinIO ──
$temp = Join-Path $env:TEMP "chip7-fichiers-$horodatage"
try {
  docker cp "${ConteneurFichiers}:/data" $temp; Verifier "copie des fichiers MinIO"
  $zip = "chip7-fichiers-$horodatage.zip"
  Compress-Archive -Path $temp -DestinationPath (Join-Path $Destination $zip)
  Write-Host "Fichiers  : $zip"
} finally {
  if (Test-Path $temp) { Remove-Item -Recurse -Force $temp }
}

# ── Rotation ──
foreach ($motif in "chip7-base-*.dump", "chip7-fichiers-*.zip") {
  Get-ChildItem -Path $Destination -Filter $motif |
    Sort-Object Name -Descending |
    Select-Object -Skip $Conserver |
    Remove-Item -Force
}

Write-Host "Sauvegarde terminée dans $Destination"
