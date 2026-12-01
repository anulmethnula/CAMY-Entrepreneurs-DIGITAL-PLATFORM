$ErrorActionPreference = 'Stop'
$releaseRoot = Split-Path $PSScriptRoot -Parent
Push-Location $releaseRoot
try {
    npm.cmd run build
    if ($LASTEXITCODE -ne 0) { throw 'Production build failed' }
    node scripts/prepare-new-hosting.mjs
    if ($LASTEXITCODE -ne 0) { throw 'Package preparation failed' }
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    $output = Join-Path $releaseRoot 'production-package'
    $fresh = Join-Path $output 'new-hosting-v9'
    $update = Join-Path $output 'update-v9'
    New-Item -ItemType Directory -Path $update | Out-Null
    Get-ChildItem -LiteralPath (Join-Path $fresh 'public_html') -Force | Copy-Item -Destination $update -Recurse
    @'
CAMY HOSTING UPDATE V9 - 2026-12-01
For an EXISTING installation only. Back up the database, public_html and all
private files. Extract this ZIP into public_html. Preserve private/camy.env,
private/schema.sql, catalogue and uploads. Do not reset or import clean SQL.
Confirm the cPanel PHP handler in .htaccess matches your host's PHP selection.
Check /api/health, login, registration, orders, finance and upload permissions.
The public/sw.js cache version was advanced for this release.
For fresh hosting use CAMY-NEW-HOSTING-2026-12-01-v9.zip and START-HERE.txt.
Build and JavaScript model checks passed; PHP/MySQL/live-host checks remain.
'@ | Set-Content -LiteralPath (Join-Path $update 'UPDATE-INSTRUCTIONS.txt') -Encoding UTF8
    foreach ($item in @(
        @{ Folder=$fresh; Name='CAMY-NEW-HOSTING-2026-12-01-v9.zip' },
        @{ Folder=$update; Name='CAMY-HOSTING-UPDATE-2026-12-01-v9.zip' }
    )) {
        $zipPath = Join-Path $output $item.Name
        [IO.Compression.ZipFile]::CreateFromDirectory($item.Folder, $zipPath)
        $zip = [IO.Compression.ZipFile]::OpenRead($zipPath)
        try {
            foreach ($entry in $zip.Entries) {
                if ($entry.FullName -match '(^|[/\\])\.\.([/\\]|$)') { throw 'Unsafe ZIP entry' }
                $stream = $entry.Open()
                try { $stream.CopyTo([IO.Stream]::Null) } finally { $stream.Dispose() }
            }
        } finally { $zip.Dispose() }
        $hash = (Get-FileHash -LiteralPath $zipPath -Algorithm SHA256).Hash
        [IO.File]::WriteAllText($zipPath+'.sha256', $hash+'  '+$item.Name+"`n")
        Write-Output $zipPath
    }
} finally { Pop-Location }
