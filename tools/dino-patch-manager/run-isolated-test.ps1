#requires -Version 7.0
[CmdletBinding()]
param(
    [ValidateSet('Preflight', 'Manager', 'ApplySelection', 'LilacAnime', 'StopLilacAnime', 'Restore')]
    [string]$Mode = 'Preflight',
    [string]$TestRoot = (Join-Path $PSScriptRoot '..\..\validation-evidence\v0.2.4-lilac-v067-isolated-20261220'),
    [string]$ProfileRoot = '',
    [ValidateSet('01', '02', '01+02')]
    [string]$Selection = '01+02',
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
$managerExe = Join-Path $projectRoot 'tools\dino-patch-manager\native-rust\target\release\dino-native-manager.exe'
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

function Get-TestEnvironment {
    $isolatedUserProfile = Join-Path $profileRoot 'UserProfile'
    $homeDrive = [IO.Path]::GetPathRoot($isolatedUserProfile).TrimEnd('\')
    $homePath = $isolatedUserProfile.Substring($homeDrive.Length)
    $values = @{
        APPDATA = Join-Path $profileRoot 'AppData\Roaming'
        LOCALAPPDATA = Join-Path $profileRoot 'AppData\Local'
        USERPROFILE = $isolatedUserProfile
        HOME = $isolatedUserProfile
        HOMEDRIVE = $homeDrive
        HOMEPATH = $homePath
        TEMP = Join-Path $profileRoot 'Temp'
        TMP = Join-Path $profileRoot 'Tmp'
        DINO_ORIGINAL_ROOT = $appRoot
    }
    foreach ($path in @($values.APPDATA, $values.LOCALAPPDATA, $values.USERPROFILE, $values.HOME, $values.TEMP, $values.TMP)) {
        Assert-UnderRoot -Path $path -Root $profileRoot -Label '프로필 환경 변수'
        if (-not (Test-Path -LiteralPath $path -PathType Container)) {
            New-Item -ItemType Directory -Path $path -Force | Out-Null
        }
        Assert-NoReparsePoints -Path $path -Label '프로필 환경 변수'
    }
    return $values
}

function Invoke-ManagerJson([string[]]$Arguments, [hashtable]$Environment) {
    $stdoutPath = Join-Path (Join-Path $profileRoot 'Temp') ("dino-manager-" + [Guid]::NewGuid().ToString('N') + '.stdout')
    $stderrPath = Join-Path (Join-Path $profileRoot 'Temp') ("dino-manager-" + [Guid]::NewGuid().ToString('N') + '.stderr')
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

    if (-not (Test-Path -LiteralPath $testRoot -PathType Container)) { throw "테스트 환경 폴더가 없습니다: $testRoot" }
    if (-not (Test-Path -LiteralPath $profileRoot -PathType Container)) {
        New-Item -ItemType Directory -Path $profileRoot | Out-Null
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
    $versionMatch = [regex]::Match($provenance, 'Official LilacAnime v([0-9]+\.[0-9]+\.[0-9]+) source archive')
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
    $sourceVersion = $versionMatch.Groups[1].Value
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
                break
            }
            catch {
                if ([DateTime]::UtcNow -ge $deadline) { throw "격리 LilacAnime 프로세스는 실행 중이지만 local CDP가 준비되지 않았습니다: $($_.Exception.Message)" }
                Start-Sleep -Milliseconds 250
            }
        } while ([DateTime]::UtcNow -lt $deadline)
        "[STARTED] isolated LilacAnime PID=$($process.Id), appRoot=$appRoot, userData=$userData, CDP=127.0.0.1:$RemoteDebuggingPort"
        "[PASS] CDP browser=$($cdpVersion.Browser), websocket=$($cdpVersion.webSocketDebuggerUrl)"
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
                $receiptStartedUtc = [DateTime]::Parse($receipt.startedUtc).ToUniversalTime()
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
