[CmdletBinding()]
param(
    [ValidateSet('Preflight', 'Manager', 'LilacAnime')]
    [string]$Mode = 'Preflight'
)

$ErrorActionPreference = 'Stop'

$projectRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$appRoot = 'D:\Codex-Coding-Folder\LilacAnime-Test'
$dataRoot = 'D:\Codex-Coding-Folder\LilacAnime-Test-Data'
$realRoot = 'D:\LilacAnime'
$managerProfile = Join-Path $dataRoot 'Profiles\DinoPatch-RC2-Manager'
$appProfile = Join-Path $dataRoot 'Profiles\Patch03-Flix-20261202T033258Z-ed908e39'
$officialAsarSha256 = '9A5BBCDDDA592F173D6E1C5BC01AC0BBBEC8D003C40CB3A4113AFB307A08DA12'
$managerSha256 = '97CA2364B0433E7046CFD323859A1F0FA52213C3E8CA84EFC1D09DC6DFF6264E'
$appExeSha256 = 'DFD58A6BB6F3A8895260E767596A4BE00BA3D88CF01BBD4BDC3E94811236FC53'
$applied01Sha256 = 'EC87A846D490946EE7687747D61C0110E8B30C8F7033F5A793AF746A6E577A76'
$applied0102Sha256 = @(
    '57C61703979A30C0CFDD00BCB2C2A68D16EDD5666090229F02197EC222879B51'
    '607C6F7EC65DF21D310CD6989E23B68ABD27D0A98B43A7446AD22843CDFDB338'
)
$backupId = 'bbadc231b7f8f1333f5ea77f'

function Get-Sha256([string]$Path) {
    (Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash.ToUpperInvariant()
}

function Assert-ExistingPath([string]$Path, [string]$Label) {
    if (-not (Test-Path -LiteralPath $Path)) {
        throw "$Label 경로가 없습니다: $Path"
    }
    $item = Get-Item -LiteralPath $Path -Force
    if (($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0) {
        throw "$Label 경로가 reparse point입니다: $Path"
    }
}

function Assert-InRoot([string]$Path, [string]$Root, [string]$Label) {
    $fullPath = [IO.Path]::GetFullPath($Path).TrimEnd('\')
    $fullRoot = [IO.Path]::GetFullPath($Root).TrimEnd('\')
    if (-not $fullPath.StartsWith($fullRoot + '\', [StringComparison]::OrdinalIgnoreCase)) {
        throw "$Label 경로가 테스트 데이터 루트 밖입니다."
    }
}

function Get-ProcessEnvironment([string]$ProfileRoot, [bool]$Manager) {
    if ($Manager) {
        $userProfile = $ProfileRoot
    }
    else {
        $userProfile = Join-Path $ProfileRoot 'USERPROFILE'
    }
    $isolatedHomeDrive = [IO.Path]::GetPathRoot($userProfile).TrimEnd('\')
    $isolatedHomePath = $userProfile.Substring($isolatedHomeDrive.Length)

    $values = @{
        APPDATA = Join-Path $ProfileRoot 'APPDATA'
        LOCALAPPDATA = Join-Path $ProfileRoot 'LOCALAPPDATA'
        USERPROFILE = $userProfile
        # Set the child-process HOME key without assigning PowerShell's automatic $HOME variable.
        HOME = $userProfile
        HOMEDRIVE = $isolatedHomeDrive
        HOMEPATH = $isolatedHomePath
        TEMP = Join-Path $ProfileRoot 'TEMP'
        TMP = Join-Path $ProfileRoot 'TMP'
        XDG_CONFIG_HOME = Join-Path $ProfileRoot 'APPDATA'
        XDG_CACHE_HOME = Join-Path $ProfileRoot 'TEMP'
        XDG_DATA_HOME = Join-Path $ProfileRoot 'LOCALAPPDATA'
        # Remove it from both the manager and Electron child environments.
        # Electron enters Node mode whenever this variable is enabled; '0' is
        # still a non-empty value and makes Chromium switches invalid.
        ELECTRON_RUN_AS_NODE = $null
        NODE_OPTIONS = ''
        NODE_PATH = ''
    }

    foreach ($key in @('APPDATA', 'LOCALAPPDATA', 'USERPROFILE', 'HOME', 'TEMP', 'TMP', 'XDG_CONFIG_HOME', 'XDG_CACHE_HOME', 'XDG_DATA_HOME')) {
        Assert-InRoot -Path $values[$key] -Root $dataRoot -Label $key
        Assert-ExistingPath -Path $values[$key] -Label $key
    }
    if (-not $values.HOMEDRIVE.Equals($isolatedHomeDrive, [StringComparison]::OrdinalIgnoreCase) -or
        -not $values.HOMEPATH.Equals($isolatedHomePath, [StringComparison]::OrdinalIgnoreCase)) {
        throw 'HOMEDRIVE/HOMEPATH가 격리 USERPROFILE과 일치하지 않습니다.'
    }
    return $values
}

try {
    Assert-ExistingPath -Path $appRoot -Label '테스트 앱'
    Assert-ExistingPath -Path $dataRoot -Label '테스트 데이터'
    Assert-ExistingPath -Path (Join-Path $appRoot 'LilacAnime.exe') -Label 'LilacAnime.exe'
    Assert-ExistingPath -Path (Join-Path $appRoot 'resources\app.asar') -Label 'app.asar'
    Assert-ExistingPath -Path $managerProfile -Label 'RC2 관리자 테스트 프로필'
    Assert-ExistingPath -Path $appProfile -Label 'LilacAnime 테스트 프로필'

    $resolvedApp = [IO.Path]::GetFullPath((Resolve-Path $appRoot).Path).TrimEnd('\')
    $resolvedReal = [IO.Path]::GetFullPath((Resolve-Path $realRoot).Path).TrimEnd('\')
    if ($resolvedApp.Equals($resolvedReal, [StringComparison]::OrdinalIgnoreCase)) {
        throw '테스트 앱 경로가 실제 설치 경로와 같습니다.'
    }

    $managerExe = Join-Path $managerProfile 'dino-native-manager.exe'
    $appExe = Join-Path $appRoot 'LilacAnime.exe'
    if ((Get-Sha256 $managerExe) -ne $managerSha256) {
        throw 'RC2 관리자 SHA-256이 검증값과 다릅니다.'
    }
    if ((Get-Sha256 $appExe) -ne $appExeSha256) {
        throw '테스트 LilacAnime.exe SHA-256이 공식값과 다릅니다.'
    }

    $managerEnv = Get-ProcessEnvironment -ProfileRoot $managerProfile -Manager $true
    $appEnv = Get-ProcessEnvironment -ProfileRoot $appProfile -Manager $false
    $appUserData = Join-Path $appProfile 'UserData'
    Assert-ExistingPath -Path $appUserData -Label 'Electron userData'
    Assert-InRoot -Path $appUserData -Root $dataRoot -Label 'Electron userData'

    $stateAppData = if ($Mode -eq 'LilacAnime') { $appEnv.APPDATA } else { $managerEnv.APPDATA }
    $stateDir = Join-Path $stateAppData "DinoPatchManager\installed-asar\$backupId"
    $statePath = Join-Path $stateDir 'state.json'
    $originalAsar = Join-Path $stateDir 'original-app.asar'
    Assert-ExistingPath -Path $statePath -Label '기존 설치 상태 기록'
    Assert-ExistingPath -Path $originalAsar -Label '기존 공식 원본 백업'
    $state = Get-Content -LiteralPath $statePath -Raw | ConvertFrom-Json
    if (-not $state.target.Contains($appRoot) -or $state.version -ne '0.5.65' -or
        $state.originalSha256 -ne $officialAsarSha256 -or $state.backupFile -ne $null) {
        throw '기존 상태 기록이 테스트 복사본 또는 공식 원본과 일치하지 않습니다.'
    }
    if ((Get-Sha256 $originalAsar) -ne $officialAsarSha256) {
        throw '기존 공식 원본 백업 SHA-256이 일치하지 않습니다.'
    }

    $asarPath = Join-Path $appRoot 'resources\app.asar'
    $asarSha256 = Get-Sha256 $asarPath
    if ($Mode -eq 'LilacAnime') {
        $recordedComposition = [string]$state.compositionId
        $applied01 = $asarSha256 -eq $applied01Sha256 -and $state.status -eq 'APPLIED' -and
            ($recordedComposition -eq '' -or $recordedComposition -eq '01') -and
            $state.patchedSha256 -eq $applied01Sha256
        $applied0102 = $applied0102Sha256 -contains $asarSha256 -and $state.status -eq 'APPLIED' -and
            $state.compositionId -eq '01+02' -and $state.patchedSha256 -eq $asarSha256
        if (-not ($applied01 -or $applied0102)) {
            throw '등록된 01 r5 또는 01+02 r11/r12 적용 상태가 확인되지 않아 LilacAnime 실행을 차단했습니다.'
        }
    }
    elseif ($Mode -eq 'Manager') {
        if ($asarSha256 -ne $officialAsarSha256 -or $state.status -ne 'UNPATCHED') {
            throw '관리자 실행 전 테스트 앱이 공식 원본 상태가 아닙니다.'
        }
    }

    $pathsToCheck = @($appRoot, $dataRoot, $managerProfile, $appProfile, $appUserData) +
        @($managerEnv.Values) + @($appEnv.Values)
    foreach ($path in $pathsToCheck) {
        Assert-ExistingPath -Path $path -Label '격리 경로'
    }

    '[PASS] 테스트 앱과 데이터 경로 분리'
    '[PASS] APPDATA, LOCALAPPDATA, USERPROFILE, TEMP, TMP 테스트 경로 존재'
    '[PASS] Electron userData 테스트 경로 존재'
    '[PASS] 테스트 실행 파일 SHA-256'
    '[PASS] 기존 원본 백업 및 설치 상태 일치'
    '[PASS] 실제 설치 경로와 테스트 앱 경로 구분'
    '[INFO] Windows Known Folder API는 환경변수만으로 분리되지 않을 수 있습니다.'
    '[INFO] 다운로드, 폴더 선택, 글꼴 설치 기능은 사용하지 마세요.'

    if ($Mode -eq 'Preflight') {
        '[PASS] 읽기 전용 사전검사 완료; 프로세스를 실행하지 않았습니다.'
        exit 0
    }

    $running = Get-CimInstance Win32_Process -Filter "Name = 'LilacAnime.exe'" -ErrorAction SilentlyContinue
    if ($running) {
        throw 'LilacAnime.exe 프로세스가 이미 실행 중입니다. 테스트를 중단합니다.'
    }

    if ($Mode -eq 'Manager') {
        $process = Start-Process -FilePath $managerExe -WorkingDirectory $managerProfile `
            -Environment $managerEnv -PassThru
        "[STARTED] RC2 관리자 PID=$($process.Id)"
    }
    else {
        $arguments = @("--user-data-dir=`"$appUserData`"", '--no-first-run')
        $process = Start-Process -FilePath $appExe -ArgumentList $arguments `
            -WorkingDirectory $appRoot -Environment $appEnv -PassThru
        $compositionLabel = if ($state.compositionId) { [string]$state.compositionId } else { 'legacy 01' }
        "[PASS] 적용 상태: $($state.status) / $compositionLabel / $asarSha256"
        "[STARTED] 테스트 LilacAnime PID=$($process.Id)"
    }
}
catch {
    Write-Error $_.Exception.Message
    exit 1
}
