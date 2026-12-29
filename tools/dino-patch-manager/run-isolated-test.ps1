#requires -Version 7.0
[CmdletBinding()]
param(
    [ValidateSet('Reconstruct', 'OfficialSourceDiagnostic', 'Preflight', 'Manager', 'ApplySelection', 'LilacAnime', 'StopLilacAnime', 'Restore')]
    [string]$Mode = 'Preflight',
    [string]$TestRoot = (Join-Path $PSScriptRoot '..\..\validation-evidence\v0.2.4-lilac-v067-isolated-20261220'),
    [string]$ProfileRoot = '',
    [ValidateSet('01', '02', '01+02')]
    [string]$Selection = '01+02',
    [ValidateSet('gui', 'gui,isolated-validation-candidates')]
    [string]$ManagerFeatures = 'gui',
    [int]$RemoteDebuggingPort = 19387,
    [switch]$StartupDiagnostics,
    [switch]$OfficialSourceStartupDiagnostic,
    [switch]$PlainOfficialSourceLaunch
)

$ErrorActionPreference = 'Stop'

$projectRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\..'))
$evidenceRoot = [IO.Path]::GetFullPath((Join-Path $projectRoot 'validation-evidence')).TrimEnd('\')
$testRoot = [IO.Path]::GetFullPath($TestRoot).TrimEnd('\')
$appRoot = [IO.Path]::GetFullPath((Join-Path $testRoot 'app')).TrimEnd('\')
$profileRoot = if ([string]::IsNullOrWhiteSpace($ProfileRoot)) {
    [IO.Path]::GetFullPath((Join-Path $testRoot 'profile-v0.2.4-current')).TrimEnd('\')
} else {
    [IO.Path]::GetFullPath($ProfileRoot).TrimEnd('\')
}
$appExe = Join-Path $appRoot 'LilacAnime.exe'
$asarPath = Join-Path $appRoot 'resources\app.asar'
$processReceiptPath = Join-Path $profileRoot 'LilacAnime-test-process.json'
$officialAsar = Join-Path $projectRoot 'validation-evidence\lilacanime-v0.5.67-official-source\app.asar'
$provenancePath = Join-Path $projectRoot 'validation-evidence\lilacanime-v0.5.67-official-source\SOURCE_PROVENANCE.txt'
$managerManifest = Join-Path $projectRoot 'tools\dino-patch-manager\native-rust\Cargo.toml'
$managerTargetDirectory = ''
$managerExe = ''
$realInstallRoot = [IO.Path]::GetFullPath('D:\LilacAnime').TrimEnd('\')

function Get-FullHash([string]$Path) {
    (Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash.ToUpperInvariant()
}

function Assert-UnderRoot([string]$Path, [string]$Root, [string]$Label) {
    $fullPath = [IO.Path]::GetFullPath($Path).TrimEnd('\')
    $fullRoot = [IO.Path]::GetFullPath($Root).TrimEnd('\')
    if (-not $fullPath.StartsWith($fullRoot + '\', [StringComparison]::OrdinalIgnoreCase)) {
        throw "$Label 경로가 허용된 격리 루트 밖입니다: $fullPath"
    }
}

function Assert-NoReparsePoints([string]$Path, [string]$Label) {
    $cursor = [IO.Path]::GetFullPath($Path)
    while ($cursor) {
        if (Test-Path -LiteralPath $cursor) {
            $item = Get-Item -LiteralPath $cursor -Force
            if (($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0) {
                throw "$Label 경로에 reparse point가 있습니다: $cursor"
            }
        }
        $parent = Split-Path -Path $cursor -Parent
        if ([string]::IsNullOrWhiteSpace($parent) -or $parent -eq $cursor) { break }
        $cursor = $parent
    }
}

function Assert-NoReparseTree([string]$Path, [string]$Label) {
    $root = [IO.Path]::GetFullPath($Path)
    $pending = [Collections.Generic.Stack[string]]::new()
    $pending.Push($root)
    while ($pending.Count) {
        $current = $pending.Pop()
        $item = Get-Item -LiteralPath $current -Force -ErrorAction Stop
        if (($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0) {
            throw "$Label 트리에 reparse point가 있습니다: $current"
        }
        if (-not $item.PSIsContainer) { continue }
        foreach ($child in @(Get-ChildItem -LiteralPath $current -Force -ErrorAction Stop)) {
            if (($child.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0) {
                throw "$Label 트리에 reparse point가 있습니다: $($child.FullName)"
            }
            if ($child.PSIsContainer) { $pending.Push($child.FullName) }
        }
    }
}

function Get-VerifiedOfficialAsarBackup(
    [string]$BackupRoot,
    [string]$ExpectedSha256,
    [string]$ExpectedVersion,
    [string]$ExpectedTargetRoot
) {
    if (-not (Test-Path -LiteralPath $BackupRoot -PathType Container)) {
        throw "공식 원본 백업 폴더가 없습니다: $BackupRoot"
    }
    Assert-NoReparsePoints -Path $BackupRoot -Label '공식 원본 백업 루트'
    Assert-NoReparseTree -Path $BackupRoot -Label '공식 원본 백업 루트'
    $expectedTarget = [IO.Path]::GetFullPath($ExpectedTargetRoot).TrimEnd('\')
    $verified = @()
    $stateFiles = @(Get-ChildItem -LiteralPath $BackupRoot -Filter 'state-*.json' -File -Recurse |
        Where-Object { $_.Name -notlike 'state-history-*' })
    foreach ($stateFile in $stateFiles) {
        Assert-NoReparsePoints -Path $stateFile.FullName -Label '공식 원본 관리자 상태'
        try {
            $state = Get-Content -LiteralPath $stateFile.FullName -Raw | ConvertFrom-Json -ErrorAction Stop
        }
        catch {
            continue
        }
        if ([string]$state.version -ne $ExpectedVersion -or
            -not ([string]$state.originalSha256).Equals($ExpectedSha256, [StringComparison]::OrdinalIgnoreCase) -or
            [string]::IsNullOrWhiteSpace([string]$state.backupFile)) {
            continue
        }
        $backupName = [string]$state.backupFile
        if (-not $backupName.Equals([IO.Path]::GetFileName($backupName), [StringComparison]::Ordinal) -or
            -not $backupName.EndsWith('.asar', [StringComparison]::OrdinalIgnoreCase)) {
            continue
        }
        $stateTarget = [string]$state.target
        if ($stateTarget.StartsWith('\\?\', [StringComparison]::Ordinal)) {
            $stateTarget = $stateTarget.Substring(4)
        }
        try {
            $normalizedStateTarget = [IO.Path]::GetFullPath($stateTarget).TrimEnd('\')
        }
        catch {
            continue
        }
        if (-not $normalizedStateTarget.Equals($expectedTarget, [StringComparison]::OrdinalIgnoreCase)) {
            continue
        }
        $backupPath = Join-Path (Split-Path -Path $stateFile.FullName -Parent) $backupName
        if (-not (Test-Path -LiteralPath $backupPath -PathType Leaf)) { continue }
        Assert-NoReparsePoints -Path $backupPath -Label '공식 원본 ASAR 백업'
        $actualSha256 = Get-FullHash $backupPath
        if (-not $actualSha256.Equals($ExpectedSha256, [StringComparison]::OrdinalIgnoreCase)) { continue }
        $verified += [pscustomobject]@{
            Path = [IO.Path]::GetFullPath($backupPath)
            Sha256 = $actualSha256
            Version = [string]$state.version
            Status = [string]$state.status
            Target = $normalizedStateTarget
            StateFileName = $stateFile.Name
            BackupFileName = $backupName
        }
    }
    $uniquePaths = @($verified | Select-Object -ExpandProperty Path -Unique)
    if ($uniquePaths.Count -ne 1) {
        throw "고정 SHA-256과 v$ExpectedVersion 설치 신원이 확인되는 원본 백업이 하나가 아닙니다(count=$($uniquePaths.Count))."
    }
    return $verified | Where-Object { $_.Path -eq $uniquePaths[0] } | Select-Object -First 1
}

function Get-VerifiedRuntimeInventory([string]$RuntimeRoot) {
    if (-not (Test-Path -LiteralPath $RuntimeRoot -PathType Container)) {
        throw "버전이 확인된 LilacAnime 런타임 폴더가 없습니다: $RuntimeRoot"
    }
    $fullRuntimeRoot = [IO.Path]::GetFullPath($RuntimeRoot).TrimEnd('\')
    Assert-NoReparsePoints -Path $fullRuntimeRoot -Label '런타임 복사 원본'
    $runtimeExe = Join-Path $fullRuntimeRoot 'LilacAnime.exe'
    $sourceResources = Join-Path $fullRuntimeRoot 'resources'
    $sourceUnpacked = Join-Path $sourceResources 'app.asar.unpacked'
    $sourceLocales = Join-Path $fullRuntimeRoot 'locales'
    foreach ($path in @($runtimeExe, $sourceResources, $sourceUnpacked, $sourceLocales)) {
        if (-not (Test-Path -LiteralPath $path)) { throw "v0.5.67 런타임 구성 요소가 없습니다: $path" }
        Assert-NoReparsePoints -Path $path -Label '런타임 구성 요소'
    }
    Assert-NoReparseTree -Path $sourceUnpacked -Label 'app.asar.unpacked'
    Assert-NoReparseTree -Path $sourceLocales -Label 'locales'
    $versionInfo = (Get-Item -LiteralPath $runtimeExe).VersionInfo
    $normalizedVersion = $versionInfo.ProductVersion.Trim() -replace '\.0$', ''
    if ($versionInfo.ProductName -ne 'LilacAnime' -or $normalizedVersion -ne '0.5.67') {
        throw "런타임 실행 파일 제품/버전이 기대와 다릅니다: $($versionInfo.ProductName) $($versionInfo.ProductVersion)"
    }
    $expectedRootFiles = @(
        'chrome_100_percent.pak', 'chrome_200_percent.pak', 'd3dcompiler_47.dll', 'dxcompiler.dll', 'dxil.dll',
        'ffmpeg.dll', 'icudtl.dat', 'libEGL.dll', 'libGLESv2.dll', 'LICENSE.electron.txt',
        'LICENSES.chromium.html', 'LilacAnime.exe', 'resources.pak', 'snapshot_blob.bin', 'v8_context_snapshot.bin',
        'vk_swiftshader_icd.json', 'vk_swiftshader.dll', 'vulkan-1.dll'
    )
    $excludedRootFiles = @('debug.log', 'Uninstall LilacAnime.exe', 'uninstallerIcon.ico')
    $rootFiles = @(Get-ChildItem -LiteralPath $fullRuntimeRoot -File -Force)
    $unknownRootFiles = @($rootFiles | Where-Object { $_.Name -notin $expectedRootFiles -and $_.Name -notin $excludedRootFiles })
    if ($unknownRootFiles.Count) {
        throw "런타임 루트에 확인되지 않은 파일이 있어 복사를 보류합니다: $($unknownRootFiles.Name -join ', ')"
    }
    foreach ($file in $rootFiles) { Assert-NoReparsePoints -Path $file.FullName -Label '런타임 파일' }
    $resourceItems = @(Get-ChildItem -LiteralPath $sourceResources -Force)
    $expectedResourceNames = @('app.asar', 'app.asar.unpacked', 'app-update.yml', 'elevate.exe')
    $unknownResources = @($resourceItems | Where-Object { $_.Name -notin $expectedResourceNames })
    if ($unknownResources.Count) {
        throw "resources 안에 확인되지 않은 구성 요소가 있어 복사를 보류합니다: $($unknownResources.Name -join ', ')"
    }
    foreach ($item in $resourceItems) { Assert-NoReparsePoints -Path $item.FullName -Label 'resources 구성 요소' }
    $copyRootFiles = @($rootFiles | Where-Object { $_.Name -notin $excludedRootFiles })
    $copyResourceFiles = @($resourceItems | Where-Object { $_.Name -in @('app-update.yml', 'elevate.exe') })
    $totalBytes = [long](($copyRootFiles | Measure-Object -Property Length -Sum).Sum)
    $totalBytes += [long]((Get-ChildItem -LiteralPath $sourceUnpacked -File -Recurse -Force | Measure-Object -Property Length -Sum).Sum)
    $totalBytes += [long]((Get-ChildItem -LiteralPath $sourceLocales -File -Recurse -Force | Measure-Object -Property Length -Sum).Sum)
    $totalBytes += [long](($copyResourceFiles | Measure-Object -Property Length -Sum).Sum)
    return [pscustomobject]@{
        Root = $fullRuntimeRoot
        Executable = $runtimeExe
        ProductName = $versionInfo.ProductName
        ProductVersion = $normalizedVersion
        ExecutableSha256 = Get-FullHash $runtimeExe
        RootFiles = $copyRootFiles
        Locales = $sourceLocales
        Resources = $sourceResources
        RequiredBytes = $totalBytes
    }
}

function Invoke-Reconstruction {
    $expectedSourceSha256 = '5C48586F0DC7A2F00A099315D8915813590DA25533B0E6861B32A6E139A89786'
    $expectedSourceVersion = '0.5.67'
    $officialSourceRoot = Join-Path $projectRoot 'validation-evidence\lilacanime-v0.5.67-official-source'
    $officialAsarDestination = Join-Path $officialSourceRoot 'app.asar'
    $sourceProvenanceDestination = Join-Path $officialSourceRoot 'SOURCE_PROVENANCE.txt'
    Assert-UnderRoot -Path $officialSourceRoot -Root $evidenceRoot -Label '공식 원본 근거'
    if (-not (Test-Path -LiteralPath $evidenceRoot -PathType Container)) {
        Assert-NoReparsePoints -Path $projectRoot -Label '프로젝트 루트'
        New-Item -ItemType Directory -Path $evidenceRoot | Out-Null
    }
    Assert-NoReparsePoints -Path $evidenceRoot -Label '격리 증거 루트'
    if ($testRoot.Equals($realInstallRoot, [StringComparison]::OrdinalIgnoreCase) -or
        $realInstallRoot.StartsWith($testRoot + '\', [StringComparison]::OrdinalIgnoreCase) -or
        $testRoot.StartsWith($realInstallRoot + '\', [StringComparison]::OrdinalIgnoreCase)) {
        throw '실제 LilacAnime 설치 경로와 격리 테스트 경로가 겹칩니다.'
    }
    if (Get-Process -Name 'LilacAnime' -ErrorAction SilentlyContinue) {
        throw 'LilacAnime 프로세스가 실행 중입니다. 설치 파일을 격리 런타임으로 복사하지 않았습니다.'
    }

    $existingSourceValid = $false
    if (Test-Path -LiteralPath $officialSourceRoot) {
        Assert-NoReparsePoints -Path $officialSourceRoot -Label '기존 공식 원본 근거'
        if (-not (Test-Path -LiteralPath $officialAsarDestination -PathType Leaf) -or
            -not (Test-Path -LiteralPath $sourceProvenanceDestination -PathType Leaf) -or
            (Get-FullHash $officialAsarDestination) -ne $expectedSourceSha256) {
            throw '기존 공식 원본 근거가 불완전하거나 고정 SHA-256과 다릅니다. 기존 자료는 덮어쓰지 않았습니다.'
        }
        $existingProvenance = Get-Content -LiteralPath $sourceProvenanceDestination -Raw
        if ($existingProvenance -notmatch 'Extracted resources/app\.asar SHA-256:\s*5C48586F0DC7A2F00A099315D8915813590DA25533B0E6861B32A6E139A89786' -or
            $existingProvenance -notmatch '(?:Official LilacAnime v0\.5\.67 source archive|Trusted original LilacAnime v0\.5\.67 ASAR backup)') {
            throw '기존 공식 원본 출처 기록에서 v0.5.67 및 고정 SHA-256을 확인하지 못했습니다.'
        }
        $existingSourceValid = $true
    }

    $existingTestValid = $false
    if (Test-Path -LiteralPath $testRoot) {
        Assert-NoReparsePoints -Path $testRoot -Label '기존 격리 앱 루트'
        if (-not (Test-Path -LiteralPath $appExe -PathType Leaf) -or
            -not (Test-Path -LiteralPath $asarPath -PathType Leaf)) {
            throw '기존 격리 앱이 불완전합니다. 기존 자료는 덮어쓰거나 지우지 않았습니다.'
        }
        $existingRuntimeInfo = (Get-Item -LiteralPath $appExe).VersionInfo
        $existingRuntimeVersion = $existingRuntimeInfo.ProductVersion.Trim() -replace '\.0$', ''
        if ($existingRuntimeInfo.ProductName -ne 'LilacAnime' -or $existingRuntimeVersion -ne $expectedSourceVersion) {
            throw '기존 격리 앱 실행 파일의 제품/버전이 일치하지 않습니다. 기존 자료는 보존했습니다.'
        }
        $existingTestValid = $true
    }

    $backup = $null
    $backupRoot = Join-Path $env:APPDATA 'DinoPatchManager\installed-asar'
    if (-not $existingSourceValid) {
        $backup = Get-VerifiedOfficialAsarBackup -BackupRoot $backupRoot -ExpectedSha256 $expectedSourceSha256 `
            -ExpectedVersion $expectedSourceVersion -ExpectedTargetRoot $realInstallRoot
    }
    $runtime = $null
    if (-not $existingTestValid) {
        $runtime = Get-VerifiedRuntimeInventory -RuntimeRoot $realInstallRoot
    }

    if ($existingSourceValid -and $existingTestValid) {
        "[REUSED] verified v0.5.67 source and isolated app are already present; officialAsarSha256=$(Get-FullHash $officialAsarDestination); testAsarSha256=$(Get-FullHash $asarPath)"
        return
    }

    $sourceBytes = if ($backup) { (Get-Item -LiteralPath $backup.Path).Length } else { 0 }
    $neededBytes = [long]$sourceBytes + [long]$(if ($runtime) { $runtime.RequiredBytes } else { 0 })
    $driveName = [IO.Path]::GetPathRoot($evidenceRoot)
    $drive = [IO.DriveInfo]::new($driveName)
    if ($drive.AvailableFreeSpace -lt ($neededBytes + 104857600)) {
        throw "격리 복사 공간이 부족합니다. estimateBytes=$neededBytes, availableBytes=$($drive.AvailableFreeSpace); 기존 파일은 변경하지 않았습니다."
    }

    $stageRoot = Join-Path $evidenceRoot ('.v067-rebuild-' + [Guid]::NewGuid().ToString('N'))
    Assert-UnderRoot -Path $stageRoot -Root $evidenceRoot -Label '재구성 임시 경로'
    Assert-NoReparsePoints -Path $stageRoot -Label '재구성 임시 경로'
    New-Item -ItemType Directory -Path $stageRoot | Out-Null
    $stagedSourceRoot = Join-Path $stageRoot 'official-source'
    $stagedTestRoot = Join-Path $stageRoot 'isolated-test'
    try {
        if (-not $existingSourceValid) {
            New-Item -ItemType Directory -Path $stagedSourceRoot | Out-Null
            Copy-Item -LiteralPath $backup.Path -Destination (Join-Path $stagedSourceRoot 'app.asar')
            if ((Get-FullHash (Join-Path $stagedSourceRoot 'app.asar')) -ne $expectedSourceSha256) {
                throw '격리 원본 ASAR 복사 후 SHA-256이 달라졌습니다.'
            }
            $provenance = @"
Trusted original LilacAnime v0.5.67 ASAR backup
Source type: manager-captured pre-patch original ASAR backup
Source manager state: $($backup.StateFileName)
Source backup file: $($backup.BackupFileName)
Source manager state status: $($backup.Status)
Source target: $($backup.Target)
Extracted resources/app.asar SHA-256: $expectedSourceSha256
Runtime files: copied read-only from the version-checked local v0.5.67 installation at $realInstallRoot
Runtime executable ProductName: $($runtime.ProductName)
Runtime executable ProductVersion: $($runtime.ProductVersion)
Runtime executable SHA-256: $($runtime.ExecutableSha256)
Important: the local installation's current resources/app.asar was not copied or used as the original source.
Upstream installer payload equivalence for the executable was not independently established.
"@
            Set-Content -LiteralPath (Join-Path $stagedSourceRoot 'SOURCE_PROVENANCE.txt') -Value $provenance -Encoding utf8
        }
        if (-not $existingTestValid) {
            $stagedAppRoot = Join-Path $stagedTestRoot 'app'
            $stagedResourcesRoot = Join-Path $stagedAppRoot 'resources'
            New-Item -ItemType Directory -Path $stagedResourcesRoot -Force | Out-Null
            foreach ($file in $runtime.RootFiles) {
                Copy-Item -LiteralPath $file.FullName -Destination $stagedAppRoot
            }
            Copy-Item -LiteralPath $runtime.Locales -Destination $stagedAppRoot -Recurse
            $sourceUnpacked = Join-Path $runtime.Resources 'app.asar.unpacked'
            Copy-Item -LiteralPath $sourceUnpacked -Destination $stagedResourcesRoot -Recurse
            foreach ($resourceName in @('app-update.yml', 'elevate.exe')) {
                Copy-Item -LiteralPath (Join-Path $runtime.Resources $resourceName) -Destination $stagedResourcesRoot
            }
            $asarSourceForRuntime = if ($backup) { $backup.Path } else { $officialAsarDestination }
            Copy-Item -LiteralPath $asarSourceForRuntime -Destination (Join-Path $stagedResourcesRoot 'app.asar')
            $stagedExe = Join-Path $stagedAppRoot 'LilacAnime.exe'
            $stagedAsar = Join-Path $stagedResourcesRoot 'app.asar'
            if ((Get-FullHash $stagedExe) -ne $runtime.ExecutableSha256 -or
                (Get-FullHash $stagedAsar) -ne $expectedSourceSha256) {
                throw '격리 런타임 복사 후 실행 파일 또는 공식 원본 ASAR 지문이 일치하지 않습니다.'
            }
        }
        if (-not $existingSourceValid) {
            if (Test-Path -LiteralPath $officialSourceRoot) { throw '공식 원본 목적지가 재구성 중 생겼습니다. 덮어쓰지 않았습니다.' }
            Move-Item -LiteralPath $stagedSourceRoot -Destination $officialSourceRoot
        }
        if (-not $existingTestValid) {
            if (Test-Path -LiteralPath $testRoot) { throw '격리 앱 목적지가 재구성 중 생겼습니다. 덮어쓰지 않았습니다.' }
            Move-Item -LiteralPath $stagedTestRoot -Destination $testRoot
        }
    }
    catch {
        throw "격리 환경 재구성에 실패했습니다. 기존 원본은 건드리지 않았고, 확인을 위해 임시 자료를 보존했습니다: $stageRoot. $($_.Exception.Message)"
    }
    $finalSourceSha = Get-FullHash $officialAsarDestination
    $finalTestSha = Get-FullHash $asarPath
    if ($finalSourceSha -ne $expectedSourceSha256 -or $finalTestSha -ne $expectedSourceSha256) {
        throw '게시 후 원본 또는 격리 app.asar 지문이 고정 공식 원본과 다릅니다.'
    }
    "[RECONSTRUCTED] originalAsarSha256=$finalSourceSha; testAsarSha256=$finalTestSha; appExeSha256=$(Get-FullHash $appExe); runtimeVersion=$expectedSourceVersion"
    '[PASS] the test copy resources/app.asar came from the SHA-verified original backup; the patched installation ASAR was not used.'
    if ($existingSourceValid) { '[REUSED] previously verified official-source copy' }
    if ($existingTestValid) { '[REUSED] pre-existing isolated v0.5.67 app copy' }
    if (Test-Path -LiteralPath $stageRoot -PathType Container) {
        $stageItems = @(Get-ChildItem -LiteralPath $stageRoot -Force)
        if ($stageItems.Count -eq 0) { Remove-Item -LiteralPath $stageRoot -Force }
    }
}

function Invoke-CargoIncrementalDisabled([string[]]$Arguments) {
    $previous = [Environment]::GetEnvironmentVariable('CARGO_INCREMENTAL', 'Process')
    $output = @()
    $exitCode = $null
    try {
        [Environment]::SetEnvironmentVariable('CARGO_INCREMENTAL', '0', 'Process')
        $output = & cargo @Arguments 2>&1
        $exitCode = $LASTEXITCODE
    }
    finally {
        if ($null -eq $previous) {
            [Environment]::SetEnvironmentVariable('CARGO_INCREMENTAL', $null, 'Process')
        }
        else {
            [Environment]::SetEnvironmentVariable('CARGO_INCREMENTAL', $previous, 'Process')
        }
    }
    $restored = [Environment]::GetEnvironmentVariable('CARGO_INCREMENTAL', 'Process')
    if ($restored -cne $previous) {
        throw 'Cargo 실행 후 CARGO_INCREMENTAL 프로세스 환경을 원래 값으로 복원하지 못했습니다.'
    }
    return [pscustomobject]@{ Output = $output; ExitCode = $exitCode }
}

function Get-TestEnvironment {
    $isolatedUserProfile = Join-Path $profileRoot 'UserProfile'
    $isolatedHomeDrive = [IO.Path]::GetPathRoot($isolatedUserProfile).TrimEnd('\')
    $isolatedHomePath = $isolatedUserProfile.Substring($isolatedHomeDrive.Length)
    $values = @{
        APPDATA = Join-Path $profileRoot 'AppData\Roaming'
        LOCALAPPDATA = Join-Path $profileRoot 'AppData\Local'
        USERPROFILE = $isolatedUserProfile
        # HOME is an environment key only. Keep the PowerShell automatic $HOME variable untouched.
        HOME = $isolatedUserProfile
        HOMEDRIVE = $isolatedHomeDrive
        HOMEPATH = $isolatedHomePath
        TEMP = Join-Path $profileRoot 'Temp'
        TMP = Join-Path $profileRoot 'Tmp'
        XDG_CONFIG_HOME = Join-Path $profileRoot 'Xdg\Config'
        XDG_CACHE_HOME = Join-Path $profileRoot 'Xdg\Cache'
        XDG_DATA_HOME = Join-Path $profileRoot 'Xdg\Data'
        ELECTRON_USER_DATA_DIR = Join-Path $profileRoot 'ElectronUserData'
        # Start-Process -Environment uses $null to remove this variable from
        # the child. Any non-empty value (including '0') starts Electron as Node.
        ELECTRON_RUN_AS_NODE = $null
        NODE_OPTIONS = ''
        NODE_PATH = ''
        DINO_ORIGINAL_ROOT = $appRoot
    }
    foreach ($path in @($values.APPDATA, $values.LOCALAPPDATA, $values.USERPROFILE, $values.HOME,
            $values.TEMP, $values.TMP, $values.XDG_CONFIG_HOME, $values.XDG_CACHE_HOME, $values.XDG_DATA_HOME,
            $values.ELECTRON_USER_DATA_DIR)) {
        Assert-UnderRoot -Path $path -Root $profileRoot -Label '프로필 환경 변수'
        if (-not (Test-Path -LiteralPath $path -PathType Container)) {
            New-Item -ItemType Directory -Path $path -Force | Out-Null
        }
        Assert-NoReparsePoints -Path $path -Label '프로필 환경 변수'
    }
    Assert-TestEnvironment -Environment $values -Context '환경 구성'
    return $values
}

function Assert-TestEnvironment([hashtable]$Environment, [string]$Context) {
    if (-not $Environment) { throw "${Context}: 격리 프로세스 환경이 없습니다." }
    $expectedHome = [IO.Path]::GetFullPath((Join-Path $profileRoot 'UserProfile')).TrimEnd('\')
    $expectedValues = @{
        APPDATA = [IO.Path]::GetFullPath((Join-Path $profileRoot 'AppData\Roaming')).TrimEnd('\')
        LOCALAPPDATA = [IO.Path]::GetFullPath((Join-Path $profileRoot 'AppData\Local')).TrimEnd('\')
        USERPROFILE = $expectedHome
        HOME = $expectedHome
        TEMP = [IO.Path]::GetFullPath((Join-Path $profileRoot 'Temp')).TrimEnd('\')
        TMP = [IO.Path]::GetFullPath((Join-Path $profileRoot 'Tmp')).TrimEnd('\')
        XDG_CONFIG_HOME = [IO.Path]::GetFullPath((Join-Path $profileRoot 'Xdg\Config')).TrimEnd('\')
        XDG_CACHE_HOME = [IO.Path]::GetFullPath((Join-Path $profileRoot 'Xdg\Cache')).TrimEnd('\')
        XDG_DATA_HOME = [IO.Path]::GetFullPath((Join-Path $profileRoot 'Xdg\Data')).TrimEnd('\')
        ELECTRON_USER_DATA_DIR = [IO.Path]::GetFullPath((Join-Path $profileRoot 'ElectronUserData')).TrimEnd('\')
        DINO_ORIGINAL_ROOT = [IO.Path]::GetFullPath($appRoot).TrimEnd('\')
    }
    foreach ($entry in $expectedValues.GetEnumerator()) {
        $actual = [string]$Environment[$entry.Key]
        if ([string]::IsNullOrWhiteSpace($actual)) {
            throw "${Context}: $($entry.Key)가 비어 있어 manager/app 실행을 중단했습니다."
        }
        $actualPath = [IO.Path]::GetFullPath($actual).TrimEnd('\')
        if (-not $actualPath.Equals([string]$entry.Value, [StringComparison]::OrdinalIgnoreCase)) {
            throw "${Context}: $($entry.Key)가 승인된 격리 경로와 다릅니다."
        }
        if ($entry.Key -ne 'DINO_ORIGINAL_ROOT') {
            Assert-UnderRoot -Path $actualPath -Root $profileRoot -Label "$Context $($entry.Key)"
        }
        Assert-NoReparsePoints -Path $actualPath -Label "$Context $($entry.Key)"
    }
    $expectedHomeDrive = [IO.Path]::GetPathRoot($expectedHome).TrimEnd('\')
    $expectedHomePath = $expectedHome.Substring($expectedHomeDrive.Length)
    if (-not ([string]$Environment.HOMEDRIVE).Equals($expectedHomeDrive, [StringComparison]::OrdinalIgnoreCase) -or
        -not ([string]$Environment.HOMEPATH).Equals($expectedHomePath, [StringComparison]::OrdinalIgnoreCase)) {
        throw "${Context}: HOMEDRIVE/HOMEPATH가 격리 USERPROFILE과 일치하지 않습니다."
    }
    if (-not $Environment.ContainsKey('ELECTRON_RUN_AS_NODE') -or $null -ne $Environment.ELECTRON_RUN_AS_NODE) {
        throw "${Context}: ELECTRON_RUN_AS_NODE must be removed from the child environment."
    }
    foreach ($entry in @(@('NODE_OPTIONS', ''), @('NODE_PATH', ''))) {
        if (-not $Environment.ContainsKey($entry[0]) -or [string]$Environment[$entry[0]] -cne $entry[1]) {
            throw "${Context}: $($entry[0])가 승인된 격리 값과 다릅니다."
        }
    }
}

function Get-VerifiedAppPageTargets([object[]]$Targets, [string]$ApplicationRoot, [int]$Port) {
    $root = [IO.Path]::GetFullPath($ApplicationRoot).TrimEnd('\')
    $webSocketPrefix = "ws://127.0.0.1:$Port/"
    $verified = @()
    foreach ($target in @($Targets)) {
        if ([string]$target.type -ne 'page' -or [string]::IsNullOrWhiteSpace([string]$target.url)) { continue }
        if ([string]::IsNullOrWhiteSpace([string]$target.webSocketDebuggerUrl) -or
            -not ([string]$target.webSocketDebuggerUrl).StartsWith($webSocketPrefix, [StringComparison]::OrdinalIgnoreCase)) { continue }
        try {
            $uri = [Uri]::new([string]$target.url, [UriKind]::Absolute)
            if (-not $uri.IsFile) { continue }
            $pagePath = [IO.Path]::GetFullPath($uri.LocalPath).TrimEnd('\')
        }
        catch { continue }
        if (-not $pagePath.StartsWith($root + '\', [StringComparison]::OrdinalIgnoreCase)) { continue }
        $verified += [pscustomobject]@{
            Id = [string]$target.id
            Title = [string]$target.title
            Url = [string]$target.url
            WebSocketDebuggerUrl = [string]$target.webSocketDebuggerUrl
        }
    }
    return $verified
}

function Invoke-CdpCommand([string]$WebSocketUrl, [int]$Id, [string]$Method, [hashtable]$Parameters = @{}) {
    if (-not $WebSocketUrl.StartsWith('ws://127.0.0.1:', [StringComparison]::OrdinalIgnoreCase)) {
        throw 'CDP 명령은 검증된 loopback WebSocket에만 보낼 수 있습니다.'
    }
    $client = [System.Net.WebSockets.ClientWebSocket]::new()
    $timeout = [Threading.CancellationTokenSource]::new(5000)
    $stream = [IO.MemoryStream]::new()
    try {
        $client.ConnectAsync([Uri]::new($WebSocketUrl), $timeout.Token).GetAwaiter().GetResult()
        $payload = [ordered]@{ id = $Id; method = $Method; params = $Parameters } | ConvertTo-Json -Depth 8 -Compress
        $bytes = [Text.Encoding]::UTF8.GetBytes($payload)
        $segment = [ArraySegment[byte]]::new($bytes)
        $client.SendAsync($segment, [System.Net.WebSockets.WebSocketMessageType]::Text, $true, $timeout.Token).GetAwaiter().GetResult()
        $buffer = [byte[]]::new(65536)
        while ($true) {
            $receiveSegment = [ArraySegment[byte]]::new($buffer)
            $received = $client.ReceiveAsync($receiveSegment, $timeout.Token).GetAwaiter().GetResult()
            if ($received.MessageType -eq [System.Net.WebSockets.WebSocketMessageType]::Close) {
                throw "CDP socket closed before $Method completed."
            }
            $stream.Write($buffer, 0, $received.Count)
            if (-not $received.EndOfMessage) { continue }
            $message = [Text.Encoding]::UTF8.GetString($stream.ToArray())
            $stream.SetLength(0)
            $response = $message | ConvertFrom-Json -ErrorAction Stop
            if ([int]$response.id -ne $Id) { continue }
            if ($response.error) { throw "CDP $Method failed: $($response.error.message)" }
            return $response.result
        }
    }
    finally {
        $stream.Dispose()
        $timeout.Dispose()
        $client.Dispose()
    }
}

function Invoke-OfficialSourceDiagnostic {
    $expectedSha256 = '5C48586F0DC7A2F00A099315D8915813590DA25533B0E6861B32A6E139A89786'
    if ((Get-FullHash $officialAsar) -ne $expectedSha256 -or (Get-FullHash $asarPath) -ne $expectedSha256) {
        throw '공식 원본 시작 진단은 원본 근거 및 격리 app.asar가 고정 SHA-256과 일치할 때만 실행합니다.'
    }
    $provenance = Get-Content -LiteralPath $provenancePath -Raw
    if ($provenance -notmatch 'Extracted resources/app\.asar SHA-256:\s*5C48586F0DC7A2F00A099315D8915813590DA25533B0E6861B32A6E139A89786' -or
        $provenance -notmatch '(?:Official LilacAnime v0\.5\.67 source archive|Trusted original LilacAnime v0\.5\.67 ASAR backup)') {
        throw '공식 원본 시작 진단의 출처 기록이 원본 ASAR/버전과 일치하지 않습니다.'
    }
    $versionInfo = (Get-Item -LiteralPath $appExe).VersionInfo
    $normalizedVersion = $versionInfo.ProductVersion.Trim() -replace '\.0$', ''
    if ($versionInfo.ProductName -ne 'LilacAnime' -or $normalizedVersion -ne '0.5.67') {
        throw "공식 원본 진단 실행 파일의 제품/버전을 확인하지 못했습니다: $($versionInfo.ProductName) $normalizedVersion"
    }
    if (Get-Process -Name 'LilacAnime' -ErrorAction SilentlyContinue) {
        throw 'LilacAnime 프로세스가 이미 실행 중입니다. 격리 원본 진단을 시작하지 않았습니다.'
    }
    $testEnvironment = Get-TestEnvironment
    $userData = [IO.Path]::GetFullPath((Join-Path $profileRoot 'ElectronUserData')).TrimEnd('\')
    Assert-UnderRoot -Path $userData -Root $profileRoot -Label '공식 원본 userData'
    if (-not (Test-Path -LiteralPath $profileRoot -PathType Container)) {
        New-Item -ItemType Directory -Path $profileRoot | Out-Null
    }
    if (-not (Test-Path -LiteralPath $userData -PathType Container)) {
        New-Item -ItemType Directory -Path $userData | Out-Null
    }
    Assert-NoReparsePoints -Path $userData -Label '공식 원본 userData'
    $listener = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback, $RemoteDebuggingPort)
    try { $listener.Start() } catch { throw "CDP 포트 $RemoteDebuggingPort를 로컬에서 예약할 수 없습니다: $($_.Exception.Message)" }
    finally { $listener.Stop() }

    $startupLogPath = Join-Path $userData ("lilac-official-source-{0}.log" -f [Guid]::NewGuid().ToString('N'))
    $stdoutLogPath = "$startupLogPath.stdout"
    $stderrLogPath = "$startupLogPath.stderr"
    foreach ($path in @($startupLogPath, $stdoutLogPath, $stderrLogPath)) {
        Assert-UnderRoot -Path $path -Root $profileRoot -Label '공식 원본 시작 진단 로그'
    }
    $arguments = @("--user-data-dir=`"$userData`"")
    if (-not $PlainOfficialSourceLaunch) {
        $listener = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback, $RemoteDebuggingPort)
        try { $listener.Start() } catch { throw "CDP 포트 $RemoteDebuggingPort를 로컬에서 예약할 수 없습니다: $($_.Exception.Message)" }
        finally { $listener.Stop() }
        $arguments += @(
            '--no-first-run', '--no-default-browser-check',
            '--remote-debugging-address=127.0.0.1', "--remote-debugging-port=$RemoteDebuggingPort",
            '--enable-logging=file', "--log-file=`"$startupLogPath`"", '--v=1'
        )
    }
    Assert-TestEnvironment -Environment $testEnvironment -Context '공식 원본 CDP 진단'
    $process = Start-Process -FilePath $appExe -ArgumentList $arguments -WorkingDirectory $appRoot `
        -Environment $testEnvironment -PassThru -RedirectStandardOutput $stdoutLogPath -RedirectStandardError $stderrLogPath
    $processReceipt = [ordered]@{
        schemaVersion = 1
        processId = $process.Id
        executablePath = [IO.Path]::GetFullPath($appExe)
        executableSha256 = Get-FullHash $appExe
        userDataPath = $userData
        remoteDebuggingPort = $RemoteDebuggingPort
        startupLogPath = $startupLogPath
        startedUtc = [DateTime]::UtcNow.ToString('O')
    } | ConvertTo-Json -Compress
    [IO.File]::WriteAllText($processReceiptPath, $processReceipt, [Text.UTF8Encoding]::new($false))
    Assert-UnderRoot -Path $processReceiptPath -Root $profileRoot -Label '진단 프로세스 영수증'
    Assert-NoReparsePoints -Path $processReceiptPath -Label '진단 프로세스 영수증'
    $processStopped = $false
    try {
        if ($PlainOfficialSourceLaunch) {
            $plainDeadline = [DateTime]::UtcNow.AddSeconds(15)
            do {
                $process.Refresh()
                if ($process.HasExited) {
                    $stdoutTail = if (Test-Path -LiteralPath $stdoutLogPath -PathType Leaf) { (Get-Content -LiteralPath $stdoutLogPath -Tail 20) -join ' | ' } else { '' }
                    $stderrTail = if (Test-Path -LiteralPath $stderrLogPath -PathType Leaf) { (Get-Content -LiteralPath $stderrLogPath -Tail 20) -join ' | ' } else { '' }
                    throw "고정 원본이 CDP/debug 인수를 제외한 실행에서도 종료됐습니다(exit $($process.ExitCode)); asarSha256=$expectedSha256; stdout=$stdoutTail; stderr=$stderrTail; userData=$userData"
                }
                if ($process.MainWindowHandle -ne [IntPtr]::Zero) { break }
                Start-Sleep -Milliseconds 250
            } while ([DateTime]::UtcNow -lt $plainDeadline)
            $process.Refresh()
            if ($process.MainWindowHandle -eq [IntPtr]::Zero) {
                throw "고정 원본 프로세스는 살아 있지만 CDP를 사용하지 않은 실행에서 15초 안에 GUI 창을 확인하지 못했습니다(PID=$($process.Id))."
            }
            "[PASS] official-source v0.5.67 stayed open without CDP/debug arguments; PID=$($process.Id); windowTitle=$($process.MainWindowTitle); appExeSha256=$(Get-FullHash $appExe); appAsarSha256=$expectedSha256"
            return
        }
        $deadline = [DateTime]::UtcNow.AddSeconds(15)
        $cdpVersion = $null
        $verifiedPages = @()
        do {
            $process.Refresh()
            if ($process.HasExited) {
                $logTail = if (Test-Path -LiteralPath $startupLogPath -PathType Leaf) { (Get-Content -LiteralPath $startupLogPath -Tail 40) -join ' | ' } else { 'Electron startup log was not created.' }
                $stdoutTail = if (Test-Path -LiteralPath $stdoutLogPath -PathType Leaf) { (Get-Content -LiteralPath $stdoutLogPath -Tail 20) -join ' | ' } else { '' }
                $stderrTail = if (Test-Path -LiteralPath $stderrLogPath -PathType Leaf) { (Get-Content -LiteralPath $stderrLogPath -Tail 20) -join ' | ' } else { '' }
                throw "공식 원본 격리 앱이 CDP 준비 전에 종료됐습니다(exit $($process.ExitCode)); asarSha256=$expectedSha256; log=$logTail; stdout=$stdoutTail; stderr=$stderrTail; userData=$userData"
            }
            try {
                $cdpVersion = Invoke-RestMethod -Uri "http://127.0.0.1:$RemoteDebuggingPort/json/version" -TimeoutSec 1
                if ($cdpVersion.webSocketDebuggerUrl -notlike "ws://127.0.0.1:$RemoteDebuggingPort/*") {
                    throw 'CDP가 loopback이 아닌 WebSocket을 반환했습니다.'
                }
                $targets = Invoke-RestMethod -Uri "http://127.0.0.1:$RemoteDebuggingPort/json/list" -TimeoutSec 1
                $verifiedPages = @(Get-VerifiedAppPageTargets -Targets @($targets) -ApplicationRoot $appRoot -Port $RemoteDebuggingPort)
                if (-not $verifiedPages.Count) { throw 'CDP renderer target이 격리 appRoot 아래에 없습니다.' }
                break
            }
            catch {
                if ([DateTime]::UtcNow -ge $deadline) { throw }
                Start-Sleep -Milliseconds 250
            }
        } while ([DateTime]::UtcNow -lt $deadline)

        $page = $verifiedPages[0]
        $document = Invoke-CdpCommand -WebSocketUrl $page.WebSocketDebuggerUrl -Id 1 -Method 'Runtime.evaluate' `
            -Parameters @{ expression = 'JSON.stringify({url:location.href,title:document.title,readyState:document.readyState,bodyTextLength:(document.body?.innerText||"").length})'; returnByValue = $true }
        $documentSnapshot = [string]$document.result.value | ConvertFrom-Json -ErrorAction Stop
        if ($documentSnapshot.readyState -notin @('interactive', 'complete')) {
            throw "격리 renderer 문서가 준비되지 않았습니다: $($documentSnapshot.readyState)"
        }
        $screenshot = Invoke-CdpCommand -WebSocketUrl $page.WebSocketDebuggerUrl -Id 2 -Method 'Page.captureScreenshot' `
            -Parameters @{ format = 'png'; fromSurface = $true; captureBeyondViewport = $false }
        $captureRoot = Join-Path $testRoot 'captures'
        if (-not (Test-Path -LiteralPath $captureRoot -PathType Container)) { New-Item -ItemType Directory -Path $captureRoot | Out-Null }
        Assert-UnderRoot -Path $captureRoot -Root $testRoot -Label '실제 원본 화면 캡처'
        Assert-NoReparsePoints -Path $captureRoot -Label '실제 원본 화면 캡처'
        $capturePath = Join-Path $captureRoot ("official-source-{0}.png" -f [Guid]::NewGuid().ToString('N'))
        Assert-UnderRoot -Path $capturePath -Root $testRoot -Label '실제 원본 화면 캡처'
        [IO.File]::WriteAllBytes($capturePath, [Convert]::FromBase64String([string]$screenshot.data))
        Assert-NoReparsePoints -Path $capturePath -Label '실제 원본 화면 캡처'
        "[PASS] official-source v0.5.67 launched from isolated copy; appExeSha256=$(Get-FullHash $appExe); appAsarSha256=$expectedSha256"
        "[PASS] CDP connected only to verified target=$($page.Id), title=$($page.Title), readyState=$($documentSnapshot.readyState), bodyTextLength=$($documentSnapshot.bodyTextLength)"
        "[CAPTURE] $capturePath"
    }
    finally {
        $process.Refresh()
        $exitedBeforeClose = $process.HasExited
        if (-not $exitedBeforeClose) {
            if (-not $process.CloseMainWindow() -or -not $process.WaitForExit(15000)) {
                throw "격리 원본 GUI에 정상 종료 요청이 완료되지 않았습니다(PID=$($process.Id)). 강제 종료하지 않았고 영수증을 보존했습니다."
            }
        }
        $processStopped = $true
        if ($processStopped -and (Test-Path -LiteralPath $processReceiptPath -PathType Leaf)) {
            Remove-Item -LiteralPath $processReceiptPath -Force
        }
        if ($exitedBeforeClose) {
            '[STOPPED] the isolated official-source process had already exited; the stale receipt was removed without force termination.'
        } else {
            '[STOPPED] the isolated official-source process exited after graceful window close; no force termination was used.'
        }
    }
}

function Stop-RecordedLilacProcess {
    if (-not (Test-Path -LiteralPath $processReceiptPath -PathType Leaf)) {
        '[STOPPED] no launch receipt exists for this test profile; no process was touched.'
        return
    }
    Assert-UnderRoot -Path $processReceiptPath -Root $profileRoot -Label '테스트 프로세스 영수증'
    Assert-NoReparsePoints -Path $processReceiptPath -Label '테스트 프로세스 영수증'
    try {
        $receipt = Get-Content -LiteralPath $processReceiptPath -Raw | ConvertFrom-Json -ErrorAction Stop
        $receiptStartedUtc = if ($receipt.startedUtc -is [DateTime]) {
            $receipt.startedUtc.ToUniversalTime()
        } else {
            [DateTimeOffset]::Parse([string]$receipt.startedUtc).UtcDateTime
        }
    }
    catch {
        throw '테스트 프로세스 영수증이 손상되어 어떤 프로세스에도 종료 요청을 보내지 않았습니다.'
    }
    $expectedExe = [IO.Path]::GetFullPath($appExe)
    $expectedUserData = [IO.Path]::GetFullPath((Join-Path $profileRoot 'ElectronUserData'))
    if ($receipt.schemaVersion -ne 1 -or
        -not [IO.Path]::GetFullPath([string]$receipt.executablePath).Equals($expectedExe, [StringComparison]::OrdinalIgnoreCase) -or
        -not [IO.Path]::GetFullPath([string]$receipt.userDataPath).Equals($expectedUserData, [StringComparison]::OrdinalIgnoreCase) -or
        [int]$receipt.processId -le 0 -or
        [int]$receipt.remoteDebuggingPort -ne $RemoteDebuggingPort -or
        (Get-FullHash $expectedExe) -ne [string]$receipt.executableSha256) {
        throw '테스트 영수증의 앱 경로, 프로필, 포트 또는 EXE SHA가 현재 격리 환경과 다릅니다. 프로세스는 건드리지 않았습니다.'
    }
    try {
        $process = Get-Process -Id ([int]$receipt.processId) -ErrorAction Stop
    }
    catch {
        Remove-Item -LiteralPath $processReceiptPath -Force
        '[STOPPED] the recorded process has already exited; stale launch receipt removed.'
        return
    }
    if (-not $process.Path -or
        -not [IO.Path]::GetFullPath($process.Path).Equals($expectedExe, [StringComparison]::OrdinalIgnoreCase) -or
        [Math]::Abs(($process.StartTime.ToUniversalTime() - $receiptStartedUtc).TotalSeconds) -gt 30) {
        throw '기록된 PID의 실행 파일 또는 시작 시각이 테스트 앱 영수증과 일치하지 않습니다. 프로세스는 건드리지 않았습니다.'
    }
    if (-not $process.CloseMainWindow()) {
        throw "격리 LilacAnime 창에 정상 종료 요청을 보낼 수 없습니다(PID=$($receipt.processId)). 강제 종료하지 않았습니다."
    }
    if (-not $process.WaitForExit(15000)) {
        throw "격리 LilacAnime가 정상 종료 요청에 15초 안에 응답하지 않았습니다(PID=$($receipt.processId)). 강제 종료하지 않았습니다."
    }
    Remove-Item -LiteralPath $processReceiptPath -Force
    "[STOPPED] graceful close PID=$($receipt.processId), executable=$expectedExe, userData=$expectedUserData"
}

function Invoke-ManagerJson([string[]]$Arguments, [hashtable]$Environment) {
    Assert-TestEnvironment -Environment $Environment -Context 'manager CLI'
    $stdoutPath = Join-Path (Join-Path $profileRoot 'Temp') ("dino-manager-" + [Guid]::NewGuid().ToString('N') + '.stdout')
    $stderrPath = Join-Path (Join-Path $profileRoot 'Temp') ("dino-manager-" + [Guid]::NewGuid().ToString('N') + '.stderr')
    Assert-UnderRoot -Path $stdoutPath -Root $profileRoot -Label 'manager stdout'
    Assert-UnderRoot -Path $stderrPath -Root $profileRoot -Label 'manager stderr'
    try {
        $process = Start-Process -FilePath $managerExe -ArgumentList $Arguments `
            -WorkingDirectory (Split-Path $managerExe -Parent) -Environment $Environment `
            -WindowStyle Hidden -Wait -PassThru -RedirectStandardOutput $stdoutPath -RedirectStandardError $stderrPath
        $stdout = if (Test-Path -LiteralPath $stdoutPath) { Get-Content -LiteralPath $stdoutPath -Raw } else { '' }
        $stderr = if (Test-Path -LiteralPath $stderrPath) { Get-Content -LiteralPath $stderrPath -Raw } else { '' }
    }
    finally {
        foreach ($path in @($stdoutPath, $stderrPath)) {
            if (Test-Path -LiteralPath $path) { Remove-Item -LiteralPath $path -Force }
        }
    }
    if ($process.ExitCode -ne 0) {
        throw "개발 관리자 CLI가 실패했습니다(exit $($process.ExitCode)): $stderr $stdout"
    }
    try {
        return ($stdout | ConvertFrom-Json -ErrorAction Stop)
    }
    catch {
        throw "관리자 CLI 응답을 JSON으로 확인하지 못했습니다: $stderr $stdout"
    }
}

try {
    Assert-UnderRoot -Path $testRoot -Root $evidenceRoot -Label '테스트 환경'
    Assert-UnderRoot -Path $profileRoot -Root $testRoot -Label '테스트 프로필'
    if ($appRoot.Equals($realInstallRoot, [StringComparison]::OrdinalIgnoreCase) -or
        $realInstallRoot.StartsWith($appRoot + '\', [StringComparison]::OrdinalIgnoreCase)) {
        throw '실제 LilacAnime 설치 경로 또는 그 상위 경로는 테스트 대상으로 허용하지 않습니다.'
    }

    if ($Mode -eq 'Reconstruct') {
        Invoke-Reconstruction
        return
    }

    if (-not (Test-Path -LiteralPath $testRoot -PathType Container)) { throw "테스트 환경 폴더가 없습니다: $testRoot" }
    if ($Mode -eq 'StopLilacAnime') {
        Stop-RecordedLilacProcess
        return
    }
    if ($Mode -eq 'OfficialSourceDiagnostic') {
        foreach ($path in @($appRoot, $appExe, $asarPath, $officialAsar, $provenancePath)) {
            if (-not (Test-Path -LiteralPath $path)) { throw "공식 원본 CDP 진단 입력이 없습니다: $path" }
            Assert-NoReparsePoints -Path $path -Label '공식 원본 CDP 진단 입력'
        }
        Invoke-OfficialSourceDiagnostic
        return
    }
    foreach ($path in @($appRoot, $appExe, $asarPath, $officialAsar, $provenancePath, $managerManifest)) {
        if (-not (Test-Path -LiteralPath $path)) { throw "Cargo/관리자 실행 전에 필요한 격리 검증 입력이 없습니다: $path" }
        Assert-NoReparsePoints -Path $path -Label '격리 검증 입력 사전검사'
    }
    if (Test-Path -LiteralPath $profileRoot) {
        Assert-NoReparsePoints -Path $profileRoot -Label '테스트 프로필 사전검사'
    }
    if (-not (Test-Path -LiteralPath $profileRoot -PathType Container)) {
        New-Item -ItemType Directory -Path $profileRoot | Out-Null
    }

    $managerMetadataResult = Invoke-CargoIncrementalDisabled @(
        'metadata', '--manifest-path', $managerManifest, '--format-version', '1', '--no-deps', '--locked', '--offline'
    )
    if ($managerMetadataResult.ExitCode -ne 0) {
        throw "Cargo metadata failed while resolving the current shared manager output (exit $($managerMetadataResult.ExitCode))."
    }
    $managerMetadata = ($managerMetadataResult.Output | Out-String) | ConvertFrom-Json
    if ([string]::IsNullOrWhiteSpace([string]$managerMetadata.target_directory)) {
        throw 'Cargo metadata did not report a target directory; refusing to use a legacy manager executable.'
    }
    $managerTargetDirectory = [IO.Path]::GetFullPath([string]$managerMetadata.target_directory)
    $managerExe = Join-Path $managerTargetDirectory 'release\dino-native-manager.exe'

    $managerBuildArgs = @(
        'build',
        '--manifest-path', $managerManifest,
        '--release',
        '--locked',
        '--offline',
        '--features', $ManagerFeatures,
        '--bin', 'dino-native-manager'
    )
    $managerBuildResult = Invoke-CargoIncrementalDisabled $managerBuildArgs
    if ($managerBuildResult.ExitCode -ne 0) {
        throw "Current-source manager build failed; refusing any cached or legacy executable. $($managerBuildResult.Output | Out-String)"
    }
    if (-not (Test-Path -LiteralPath $managerExe -PathType Leaf)) {
        throw "Current-source manager build completed without the expected shared-target executable: $managerExe"
    }

    foreach ($path in @($testRoot, $appRoot, $profileRoot, $officialAsar, $provenancePath, $managerExe)) {
        if (-not (Test-Path -LiteralPath $path)) { throw "필수 격리 검증 경로가 없습니다: $path" }
        Assert-NoReparsePoints -Path $path -Label '격리 검증'
    }
    foreach ($path in @($appExe, $asarPath)) {
        if (-not (Test-Path -LiteralPath $path -PathType Leaf)) { throw "격리 앱 파일이 없습니다: $path" }
        Assert-NoReparsePoints -Path $path -Label '격리 앱 파일'
    }

    $provenance = Get-Content -LiteralPath $provenancePath -Raw
    $asarMatch = [regex]::Match($provenance, 'Extracted resources/app\.asar SHA-256:\s*([A-Fa-f0-9]{64})')
    $versionMatch = [regex]::Match($provenance, '(?:Official LilacAnime v([0-9]+\.[0-9]+\.[0-9]+) source archive|Trusted original LilacAnime v([0-9]+\.[0-9]+\.[0-9]+) ASAR backup)')
    if (-not $asarMatch.Success -or -not $versionMatch.Success) {
        throw '공식 원본 출처 기록에서 버전 및 ASAR SHA-256을 확인하지 못했습니다.'
    }
    $officialSha256 = $asarMatch.Groups[1].Value.ToUpperInvariant()
    $sourceAsarSha256 = Get-FullHash $officialAsar
    if ($sourceAsarSha256 -ne $officialSha256) { throw '공식 원본 ASAR와 출처 기록의 SHA-256이 다릅니다.' }

    $exeInfo = (Get-Item -LiteralPath $appExe).VersionInfo
    $exeVersion = $exeInfo.ProductVersion.Trim()
    if ($exeInfo.ProductName -ne 'LilacAnime' -or $exeVersion -notmatch '^\d+\.\d+\.\d+(?:\.0)?$') {
        throw "LilacAnime 실행 파일 제품/버전 정보를 확인할 수 없습니다: $($exeInfo.ProductName) $exeVersion"
    }
    $normalizedExeVersion = $exeVersion -replace '\.0$', ''
    $sourceVersion = if ($versionMatch.Groups[1].Success) { $versionMatch.Groups[1].Value } else { $versionMatch.Groups[2].Value }
    if ($normalizedExeVersion -ne $sourceVersion) {
        throw "실행 파일 버전($normalizedExeVersion)과 공식 ASAR 출처 버전($sourceVersion)이 일치하지 않습니다."
    }

    $testEnvironment = Get-TestEnvironment
    $info = Invoke-ManagerJson -Arguments @('info') -Environment $testEnvironment
    if ($info.engine -ne 'RUST_NATIVE' -or $info.compatibility -ne 'structural-anchors-and-generated-output-sha256') {
        throw '예상한 구조 기반 개발 관리자 빌드가 아닙니다.'
    }
    $inspection = Invoke-ManagerJson -Arguments @('inspect', $appRoot) -Environment $testEnvironment
    if ($inspection.version -ne $sourceVersion) {
        throw "관리자 구조 검사 버전($($inspection.version))과 공식 실행 파일 버전($sourceVersion)이 일치하지 않습니다."
    }
    $currentAsarSha256 = Get-FullHash $asarPath
    if ($inspection.status -in @('PARTIAL_OR_UNKNOWN', 'RECOVERY_REQUIRED', 'CORRUPT')) {
        throw "현재 격리 앱이 복구 또는 수동 검토 상태입니다: $($inspection.status) · $($inspection.reason)"
    }
    if ($inspection.status -eq 'UNPATCHED' -and $currentAsarSha256 -ne $officialSha256) {
        throw '관리자는 UNPATCHED로 판정했지만 현재 app.asar가 공식 원본 SHA-256과 다릅니다.'
    }
    if ($inspection.status -eq 'APPLIED' -and $currentAsarSha256 -eq $officialSha256) {
        throw '관리자는 APPLIED로 판정했지만 현재 app.asar는 공식 원본 SHA-256입니다.'
    }

    $userData = Join-Path $profileRoot 'ElectronUserData'
    if (-not (Test-Path -LiteralPath $userData -PathType Container)) {
        New-Item -ItemType Directory -Path $userData | Out-Null
    }
    Assert-NoReparsePoints -Path $userData -Label 'Electron userData'
    Assert-UnderRoot -Path $userData -Root $profileRoot -Label 'Electron userData'

    "[PASS] test root is isolated: $testRoot"
    "[PASS] LilacAnime executable: $exeVersion / SHA-256 $(Get-FullHash $appExe)"
    "[PASS] official ASAR source: $sourceVersion / SHA-256 $officialSha256"
    "[PASS] test app ASAR: $currentAsarSha256 / manager state $($inspection.status)"
    "[PASS] dev manager version: $($info.managerVersion); Patch 03 new install: $($info.patch03NewInstall)"
    "[PASS] APPDATA, LOCALAPPDATA, USERPROFILE, HOME, HOMEDRIVE/HOMEPATH, TEMP, TMP and Electron userData are under the test profile"

    if ($Mode -eq 'Manager') {
        Assert-TestEnvironment -Environment $testEnvironment -Context 'manager GUI'
        if (Get-Process -Name 'dino-native-manager' -ErrorAction SilentlyContinue) {
            throw '기존 dino-native-manager 프로세스가 실행 중입니다. 중복 실행을 막았습니다.'
        }
        $process = Start-Process -FilePath $managerExe -ArgumentList '--gui' -WorkingDirectory (Split-Path $managerExe -Parent) -Environment $testEnvironment -PassThru
        Start-Sleep -Milliseconds 1500
        $process.Refresh()
        if ($process.HasExited) {
            $logPath = Join-Path $testEnvironment.APPDATA 'DinoPatchManager\native-manager.log'
            $logTail = if (Test-Path -LiteralPath $logPath) { (Get-Content -LiteralPath $logPath -Tail 12) -join ' | ' } else { '격리 관리자 로그가 생성되지 않았습니다.' }
            throw "개발 관리자 GUI가 즉시 종료됐습니다(exit $($process.ExitCode)): $logTail"
        }
        "[STARTED] isolated dev manager PID=$($process.Id), root=$appRoot"
    }
    elseif ($Mode -eq 'ApplySelection') {
        if (Get-Process -Name 'LilacAnime' -ErrorAction SilentlyContinue) {
            throw 'LilacAnime.exe 프로세스가 실행 중입니다. 실행 중인 ASAR는 교체하지 않습니다.'
        }
        if ($inspection.status -in @('PARTIAL_OR_UNKNOWN', 'RECOVERY_REQUIRED', 'CORRUPT')) {
            throw "설치 상태가 안전한 적용 상태가 아닙니다: $($inspection.status) · $($inspection.reason)"
        }
        $result = Invoke-ManagerJson -Arguments @('apply-selection', $appRoot, $Selection) -Environment $testEnvironment
        $appliedSha256 = Get-FullHash $asarPath
        if ($result.status -notin @('APPLIED', 'ALREADY_APPLIED') -or
            $result.compositionId -ne $Selection -or
            $appliedSha256 -eq $officialSha256) {
            throw "공통 적용 트랜잭션 결과와 실제 app.asar가 맞지 않습니다: status=$($result.status), composition=$($result.compositionId), sha256=$appliedSha256"
        }
        "[TRANSACTION] selection=$Selection / status=$($result.status) / asarSha256=$appliedSha256"
    }
    elseif ($Mode -eq 'Restore') {
        if (Get-Process -Name 'LilacAnime' -ErrorAction SilentlyContinue) {
            throw 'LilacAnime.exe 프로세스가 실행 중입니다. 실행 중인 ASAR는 교체하지 않습니다.'
        }
        $result = Invoke-ManagerJson -Arguments @('uninstall', $appRoot) -Environment $testEnvironment
        $restoredSha256 = Get-FullHash $asarPath
        if ($result.status -notin @('UNPATCHED', 'ALREADY_UNPATCHED') -or $restoredSha256 -ne $officialSha256) {
            throw "공식 원본 복원 결과 확인 실패: status=$($result.status), sha256=$restoredSha256"
        }
        "[RESTORED] status=$($result.status) / officialAsarSha256=$restoredSha256"
    }
    elseif ($Mode -eq 'LilacAnime') {
        $verifiedOfficialSource = $inspection.status -eq 'UNPATCHED' -and $currentAsarSha256 -eq $officialSha256
        if ($inspection.status -ne 'APPLIED' -and
            -not ($OfficialSourceStartupDiagnostic -and $StartupDiagnostics -and $verifiedOfficialSource)) {
            throw "최신 등록 개발 후보가 정상 적용된 상태가 아닙니다: $($inspection.status). 공식 원본 비교 진단은 명시적 옵션과 정확한 원본 SHA가 필요합니다."
        }
        if ($OfficialSourceStartupDiagnostic -and -not $verifiedOfficialSource) {
            throw '공식 원본 비교 진단은 관리자 상태 UNPATCHED와 등록된 원본 SHA-256이 모두 확인된 경우에만 허용됩니다.'
        }
        if ($PlainOfficialSourceLaunch -and -not ($OfficialSourceStartupDiagnostic -and $verifiedOfficialSource)) {
            throw '일반 인수를 생략한 원본 실행은 검증된 공식 원본 비교 진단에서만 허용됩니다.'
        }
        if (Get-Process -Name 'LilacAnime' -ErrorAction SilentlyContinue) {
            throw 'LilacAnime.exe 프로세스가 이미 실행 중입니다. 실제 설치와 격리 실행을 혼동하지 않도록 중단했습니다.'
        }
        $arguments = @("--user-data-dir=`"$userData`"")
        if (-not $PlainOfficialSourceLaunch) {
            $listener = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback, $RemoteDebuggingPort)
            try { $listener.Start() } catch { throw "CDP 포트 $RemoteDebuggingPort를 로컬에서 예약할 수 없습니다: $($_.Exception.Message)" }
            finally { $listener.Stop() }
            $arguments += @(
                '--no-first-run',
                '--no-default-browser-check',
                '--remote-debugging-address=127.0.0.1',
                "--remote-debugging-port=$RemoteDebuggingPort"
            )
        }
        $startupLogPath = ''
        $stdoutLogPath = ''
        $stderrLogPath = ''
        if ($StartupDiagnostics) {
            $startupLogPath = Join-Path $userData ("lilac-startup-{0}.log" -f [Guid]::NewGuid().ToString('N'))
            $stdoutLogPath = "$startupLogPath.stdout"
            $stderrLogPath = "$startupLogPath.stderr"
            Assert-UnderRoot -Path $startupLogPath -Root $profileRoot -Label '시작 진단 로그'
            Assert-UnderRoot -Path $stdoutLogPath -Root $profileRoot -Label '시작 표준 출력'
            Assert-UnderRoot -Path $stderrLogPath -Root $profileRoot -Label '시작 오류 출력'
            if (-not $PlainOfficialSourceLaunch) {
                $arguments += @('--enable-logging=file', "--log-file=`"$startupLogPath`"", '--v=1')
            }
        }
        $startArguments = @{
            FilePath = $appExe
            ArgumentList = $arguments
            WorkingDirectory = $appRoot
            Environment = $testEnvironment
            PassThru = $true
        }
        if ($StartupDiagnostics) {
            $startArguments.RedirectStandardOutput = $stdoutLogPath
            $startArguments.RedirectStandardError = $stderrLogPath
        }
        Assert-TestEnvironment -Environment $testEnvironment -Context 'LilacAnime'
        Assert-UnderRoot -Path $userData -Root $profileRoot -Label 'Electron userData before launch'
        Assert-NoReparsePoints -Path $userData -Label 'Electron userData before launch'
        $process = Start-Process @startArguments
        $processReceipt = [ordered]@{
            schemaVersion = 1
            processId = $process.Id
            executablePath = [IO.Path]::GetFullPath($appExe)
            executableSha256 = Get-FullHash $appExe
            userDataPath = [IO.Path]::GetFullPath($userData)
            remoteDebuggingPort = $RemoteDebuggingPort
            startupLogPath = $startupLogPath
            startedUtc = [DateTime]::UtcNow.ToString('O')
        } | ConvertTo-Json -Compress
        [IO.File]::WriteAllText($processReceiptPath, $processReceipt, [Text.UTF8Encoding]::new($false))
        Assert-UnderRoot -Path $processReceiptPath -Root $profileRoot -Label '테스트 프로세스 영수증'
        Assert-NoReparsePoints -Path $processReceiptPath -Label '테스트 프로세스 영수증'
        if ($PlainOfficialSourceLaunch) {
            Start-Sleep -Seconds 3
            $process.Refresh()
            if ($process.HasExited) {
                $stdoutTail = if (Test-Path -LiteralPath $stdoutLogPath -PathType Leaf) { (Get-Content -LiteralPath $stdoutLogPath -Tail 20) -join ' | ' } else { '' }
                $stderrTail = if (Test-Path -LiteralPath $stderrLogPath -PathType Leaf) { (Get-Content -LiteralPath $stderrLogPath -Tail 20) -join ' | ' } else { '' }
                Remove-Item -LiteralPath $processReceiptPath -Force
                throw "공식 원본 앱이 격리 userData만 지정한 실행에서도 종료됐습니다(exit $($process.ExitCode)); stdout=$stdoutTail; stderr=$stderrTail; userData=$userData"
            }
            "[STARTED] plain official source in isolated userData; PID=$($process.Id); appRoot=$appRoot; userData=$userData; windowTitle=$($process.MainWindowTitle)"
            return
        }
        $deadline = [DateTime]::UtcNow.AddSeconds(15)
        $cdpVersion = $null
        do {
            $process.Refresh()
            if ($process.HasExited) {
                $logTail = if ($startupLogPath -and (Test-Path -LiteralPath $startupLogPath -PathType Leaf)) {
                    (Get-Content -LiteralPath $startupLogPath -Tail 40 -ErrorAction SilentlyContinue) -join ' | '
                } else { 'Electron startup log was not created.' }
                $stdoutTail = if ($stdoutLogPath -and (Test-Path -LiteralPath $stdoutLogPath -PathType Leaf)) {
                    (Get-Content -LiteralPath $stdoutLogPath -Tail 20 -ErrorAction SilentlyContinue) -join ' | '
                } else { 'stdout was not captured.' }
                $stderrTail = if ($stderrLogPath -and (Test-Path -LiteralPath $stderrLogPath -PathType Leaf)) {
                    (Get-Content -LiteralPath $stderrLogPath -Tail 20 -ErrorAction SilentlyContinue) -join ' | '
                } else { 'stderr was not captured.' }
                Remove-Item -LiteralPath $processReceiptPath -Force
                $argumentSummary = ($arguments -join ' ')
                throw "격리 LilacAnime가 CDP 준비 전에 종료됐습니다(exit $($process.ExitCode)). verifiedAsarSha256=$currentAsarSha256; startupLog=$startupLogPath; tail=$logTail; stdout=$stdoutLogPath; stdoutTail=$stdoutTail; stderr=$stderrLogPath; stderrTail=$stderrTail; args=$argumentSummary"
            }
            try {
                $cdpVersion = Invoke-RestMethod -Uri "http://127.0.0.1:$RemoteDebuggingPort/json/version" -TimeoutSec 1
                if ($cdpVersion.webSocketDebuggerUrl -notlike "ws://127.0.0.1:$RemoteDebuggingPort/*") {
                    throw 'CDP가 loopback으로 제한되지 않은 주소를 반환했습니다.'
                }
                $cdpTargets = Invoke-RestMethod -Uri "http://127.0.0.1:$RemoteDebuggingPort/json/list" -TimeoutSec 1
                $verifiedPages = @(Get-VerifiedAppPageTargets -Targets @($cdpTargets) -ApplicationRoot $appRoot -Port $RemoteDebuggingPort)
                if (-not $verifiedPages.Count) {
                    throw 'CDP가 격리 appRoot 아래의 file:// renderer 페이지를 반환하지 않았습니다. 페이지에 연결하거나 조작하지 않았습니다.'
                }
                break
            }
            catch {
                if ([DateTime]::UtcNow -ge $deadline) { throw "격리 LilacAnime 프로세스는 실행 중이지만 local CDP가 준비되지 않았습니다: $($_.Exception.Message)" }
                Start-Sleep -Milliseconds 250
            }
        } while ([DateTime]::UtcNow -lt $deadline)
        "[STARTED] isolated LilacAnime PID=$($process.Id), appRoot=$appRoot, userData=$userData, CDP=127.0.0.1:$RemoteDebuggingPort"
        "[PASS] CDP browser=$($cdpVersion.Browser), websocket=$($cdpVersion.webSocketDebuggerUrl)"
        foreach ($page in $verifiedPages) { "[PASS] verified isolated renderer target=$($page.Id), title=$($page.Title), url=$($page.Url)" }
    }
    elseif ($Mode -eq 'StopLilacAnime') {
        $expectedExe = [IO.Path]::GetFullPath($appExe)
        $expectedUserData = [IO.Path]::GetFullPath($userData)
        if (-not (Test-Path -LiteralPath $processReceiptPath -PathType Leaf)) {
            '[STOPPED] no launch receipt exists for this test profile; no process was touched.'
        }
        else {
            Assert-UnderRoot -Path $processReceiptPath -Root $profileRoot -Label '테스트 프로세스 영수증'
            Assert-NoReparsePoints -Path $processReceiptPath -Label '테스트 프로세스 영수증'
            try {
                $receipt = Get-Content -LiteralPath $processReceiptPath -Raw | ConvertFrom-Json -ErrorAction Stop
                # ConvertFrom-Json converts ISO-8601 timestamps into DateTime
                # values on supported PowerShell versions. Parsing that
                # DateTime again drops its UTC kind before ToUniversalTime(),
                # shifting the receipt by the local timezone a second time.
                $receiptStartedUtc = if ($receipt.startedUtc -is [DateTime]) {
                    $receipt.startedUtc.ToUniversalTime()
                } else {
                    [DateTimeOffset]::Parse([string]$receipt.startedUtc).UtcDateTime
                }
            }
            catch {
                throw '테스트 프로세스 영수증이 손상되어 어떤 프로세스에도 종료 요청을 보내지 않았습니다.'
            }
            if ($receipt.schemaVersion -ne 1 -or
                [IO.Path]::GetFullPath([string]$receipt.executablePath) -ne $expectedExe -or
                [IO.Path]::GetFullPath([string]$receipt.userDataPath) -ne $expectedUserData -or
                [int]$receipt.processId -le 0 -or
                [int]$receipt.remoteDebuggingPort -ne $RemoteDebuggingPort -or
                (Get-FullHash $expectedExe) -ne [string]$receipt.executableSha256) {
                throw '테스트 영수증의 앱 경로, 프로필, 포트 또는 EXE SHA가 현재 격리 환경과 다릅니다. 프로세스는 건드리지 않았습니다.'
            }
            try {
                $process = Get-Process -Id ([int]$receipt.processId) -ErrorAction Stop
            }
            catch {
                Remove-Item -LiteralPath $processReceiptPath -Force
                '[STOPPED] the recorded process has already exited; stale launch receipt removed.'
                return
            }
            if (-not $process.Path -or
                -not [IO.Path]::GetFullPath($process.Path).Equals($expectedExe, [StringComparison]::OrdinalIgnoreCase) -or
                [Math]::Abs(($process.StartTime.ToUniversalTime() - $receiptStartedUtc).TotalSeconds) -gt 30) {
                throw '기록된 PID의 실행 파일 또는 시작 시각이 테스트 앱 영수증과 일치하지 않습니다. 프로세스는 건드리지 않았습니다.'
            }
            if (-not $process.CloseMainWindow()) {
                throw "격리 LilacAnime 창에 정상 종료 요청을 보낼 수 없습니다(PID=$($receipt.processId)). 강제 종료하지 않았습니다."
            }
            if (-not $process.WaitForExit(15000)) {
                throw "격리 LilacAnime가 정상 종료 요청에 15초 안에 응답하지 않았습니다(PID=$($receipt.processId)). 강제 종료하지 않았습니다."
            }
            Remove-Item -LiteralPath $processReceiptPath -Force
            "[STOPPED] graceful close PID=$($receipt.processId), executable=$expectedExe, userData=$expectedUserData"
        }
    }
    else {
        "[PREFLIGHT] no app process was started. Current inspector result: $($inspection | ConvertTo-Json -Compress -Depth 5)"
    }
}
catch {
    Write-Error $_.Exception.Message
    exit 1
}
