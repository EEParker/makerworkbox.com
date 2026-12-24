# Download pinned, separate engine sources before building a release.
$ErrorActionPreference = 'Stop'
$cache = Join-Path $PSScriptRoot '../artifacts/sources'
New-Item -ItemType Directory -Force $cache | Out-Null
$pins = Get-Content (Join-Path $PSScriptRoot 'source-pins.json') -Raw | ConvertFrom-Json -AsHashtable
foreach ($name in $pins.Keys) {
    if ($name -eq 'SCADLite') { continue } # Link to the upstream package containing prebuilt files.
    $owner, $repo, $rev = $pins[$name].Split('/')
    $file = Join-Path $cache "$name.zip"
    Invoke-WebRequest "https://codeload.github.com/$owner/$repo/zip/$rev" -TimeoutSec 90 -OutFile $file
}
