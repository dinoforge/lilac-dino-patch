'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const isolatedRunnerPath = path.join(__dirname, '..', 'tools', 'dino-patch-manager', 'run-isolated-test.ps1');
const copyRunnerPath = path.join(__dirname, '..', 'tools', 'dino-patch-manager', 'run-test-copy.ps1');
const isolatedRunner = readFileSync(isolatedRunnerPath, 'utf8');
const copyRunner = readFileSync(copyRunnerPath, 'utf8');

test('isolated test launch fails on missing app inputs before invoking Cargo or manager CLI', () => {
  const missingInputGuard = isolatedRunner.indexOf('Cargo/관리자 실행 전에 필요한 격리 검증 입력이 없습니다');
  const metadataCall = isolatedRunner.indexOf("Invoke-CargoIncrementalDisabled @(\n        'metadata'");
  const managerCall = isolatedRunner.lastIndexOf('Invoke-ManagerJson -Arguments @');
  assert.ok(missingInputGuard >= 0 && metadataCall > missingInputGuard);
  assert.ok(managerCall > metadataCall);
  assert.match(isolatedRunner, /Assert-UnderRoot -Path \$profileRoot -Root \$testRoot/);
});

test('isolated runner can reconstruct only from the pinned manager-linked v0.5.67 original', () => {
  assert.match(isolatedRunner, /ValidateSet\('Reconstruct', 'OfficialSourceDiagnostic', 'Preflight'/);
  assert.match(isolatedRunner, /function Get-VerifiedOfficialAsarBackup/);
  assert.match(isolatedRunner, /5C48586F0DC7A2F00A099315D8915813590DA25533B0E6861B32A6E139A89786/);
  assert.ok(isolatedRunner.includes("the local installation's current resources/app.asar was not copied or used as the original source."));
  assert.ok(isolatedRunner.includes('$asarSourceForRuntime = if ($backup) { $backup.Path } else { $officialAsarDestination }'));
  assert.ok(isolatedRunner.includes("Trusted original LilacAnime v0.5.67 ASAR backup"));
});

test('official-source CDP diagnostic and graceful-stop mode bypass manager builds without weakening source pins', () => {
  const sourceDiagnosticBranch = isolatedRunner.indexOf("if ($Mode -eq 'OfficialSourceDiagnostic') {");
  const stopBranch = isolatedRunner.indexOf("if ($Mode -eq 'StopLilacAnime') {");
  const cargoMetadata = isolatedRunner.indexOf("Invoke-CargoIncrementalDisabled @(\n        'metadata'");
  assert.ok(sourceDiagnosticBranch >= 0 && sourceDiagnosticBranch < cargoMetadata,
    'the official-source diagnostic can run when the shared Cargo target is unavailable');
  assert.ok(stopBranch >= 0 && stopBranch < cargoMetadata,
    'a previously recorded test process can be gracefully stopped without Cargo');
  assert.match(isolatedRunner, /function Invoke-OfficialSourceDiagnostic/);
  assert.match(isolatedRunner, /5C48586F0DC7A2F00A099315D8915813590DA25533B0E6861B32A6E139A89786/);
  assert.match(isolatedRunner, /function Stop-RecordedLilacProcess/);
  assert.match(isolatedRunner, /CloseMainWindow\(\)/);
  assert.doesNotMatch(isolatedRunner, /\bKill\(/, 'the diagnostic must not force-terminate a process');
  assert.match(isolatedRunner, /if \(\$PlainOfficialSourceLaunch\) \{\s*\$plainDeadline/,
    'plain and CDP/debug startup runs are kept as separate diagnostic conditions');
  assert.match(isolatedRunner, /if \(-not \$PlainOfficialSourceLaunch\) \{\s*\$listener/,
    'the plain run does not reserve or pass a remote debugging port');
});

test('verified original backup lookup rejects the wrong digest and unrelated install identity', t => {
  if (process.platform !== 'win32') {
    t.skip('the backup verifier uses Windows path semantics');
    return;
  }
  const quote = value => `'${String(value).replaceAll("'", "''")}'`;
  const command = [
    '$tokens=$null; $parseErrors=$null;',
    `$ast=[System.Management.Automation.Language.Parser]::ParseFile(${quote(isolatedRunnerPath)},[ref]$tokens,[ref]$parseErrors);`,
    'if($parseErrors.Count){throw ($parseErrors | Out-String)}',
    "foreach($name in @('Assert-NoReparsePoints','Assert-NoReparseTree','Get-VerifiedOfficialAsarBackup')){ $definition=$ast.Find({param($node) $node -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $node.Name -eq $name},$true); if(-not $definition){throw ('missing function '+$name)}; . ([scriptblock]::Create($definition.Extent.Text)) };",
    "function Get-FullHash([string]$Path){$sha=[Security.Cryptography.SHA256]::Create(); try {([BitConverter]::ToString($sha.ComputeHash([IO.File]::ReadAllBytes($Path))).Replace('-',''))} finally {$sha.Dispose()}};",
    "$fixtureRoot=Join-Path ([IO.Path]::GetTempPath()) ('dinopatch-original-source-'+[guid]::NewGuid().ToString('N')); New-Item -ItemType Directory -Path $fixtureRoot | Out-Null;",
    'try {',
    "$asarPath=Join-Path $fixtureRoot 'original-fixture.asar'; [IO.File]::WriteAllBytes($asarPath,[Text.Encoding]::UTF8.GetBytes('verified fixture source')); $sha=Get-FullHash $asarPath;",
    "$record=[ordered]@{version='0.5.67';status='APPLIED';originalSha256=$sha;backupFile='original-fixture.asar';target='\\\\?\\D:\\LilacAnime'}; [IO.File]::WriteAllText((Join-Path $fixtureRoot 'state-current.json'),($record|ConvertTo-Json -Compress));",
    "$verified=Get-VerifiedOfficialAsarBackup -BackupRoot $fixtureRoot -ExpectedSha256 $sha -ExpectedVersion '0.5.67' -ExpectedTargetRoot 'D:\\LilacAnime'; if($verified.Path -ne [IO.Path]::GetFullPath($asarPath)){throw 'valid original backup was not selected'};",
    "$rejectedDigest=$false; try { Get-VerifiedOfficialAsarBackup -BackupRoot $fixtureRoot -ExpectedSha256 ('0'*64) -ExpectedVersion '0.5.67' -ExpectedTargetRoot 'D:\\LilacAnime' | Out-Null } catch { $rejectedDigest=$true }; if(-not $rejectedDigest){throw 'wrong original ASAR digest was accepted'};",
    "$rejectedTarget=$false; try { Get-VerifiedOfficialAsarBackup -BackupRoot $fixtureRoot -ExpectedSha256 $sha -ExpectedVersion '0.5.67' -ExpectedTargetRoot 'D:\\OtherApp' | Out-Null } catch { $rejectedTarget=$true }; if(-not $rejectedTarget){throw 'unrelated installation identity was accepted'}",
    '} finally { if(Test-Path -LiteralPath $fixtureRoot){Remove-Item -LiteralPath $fixtureRoot -Recurse -Force} }'
  ].join(' ');
  const result = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', command], {
    encoding: 'utf8',
    windowsHide: true,
    timeout: 15000
  });
  assert.equal(result.error, undefined, result.error?.message);
  assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
});

test('test child processes receive isolated profile and runtime environment values without parent env mutation', () => {
  for (const source of [isolatedRunner, copyRunner]) {
    assert.doesNotMatch(source, /\$(?:local:|script:|global:)?home\s*=/i,
      'the PowerShell automatic $HOME variable is never assigned');
    assert.match(source, /HOME\s*=\s*\$(?:isolatedUserProfile|userProfile)/);
    assert.match(source, /USERPROFILE\s*=\s*\$(?:isolatedUserProfile|userProfile)/);
    assert.match(source, /APPDATA\s*=/);
    assert.match(source, /LOCALAPPDATA\s*=/);
    assert.match(source, /ELECTRON_RUN_AS_NODE\s*=\s*\$null/,
      'Electron must not inherit Node mode; the string 0 is still a non-empty environment value');
    assert.match(source, /NODE_OPTIONS\s*=\s*''/);
    assert.match(source, /NODE_PATH\s*=\s*''/);
    assert.match(source, /Start-Process[\s\S]{0,180}-Environment/);
  }
  assert.match(isolatedRunner, /XDG_CONFIG_HOME\s*=/);
  assert.match(isolatedRunner, /XDG_CACHE_HOME\s*=/);
  assert.match(isolatedRunner, /XDG_DATA_HOME\s*=/);
  assert.match(isolatedRunner, /Assert-UnderRoot -Path \$actualPath -Root \$profileRoot/);
  assert.match(isolatedRunner, /ELECTRON_RUN_AS_NODE must be removed from the child environment/);
  assert.match(isolatedRunner, /GetEnvironmentVariable\('CARGO_INCREMENTAL', 'Process'\)/);
  assert.match(isolatedRunner, /SetEnvironmentVariable\('CARGO_INCREMENTAL', '0', 'Process'\)/);
  assert.match(isolatedRunner, /Cargo 실행 후 CARGO_INCREMENTAL 프로세스 환경을 원래 값으로 복원하지 못했습니다/);
});

test('PowerShell Start-Process removes inherited Electron Node mode when the child value is null', t => {
  if (process.platform !== 'win32') {
    t.skip('Start-Process environment removal is a Windows runner contract');
    return;
  }
  const command = String.raw`$env:ELECTRON_RUN_AS_NODE='1'; $pwsh=(Get-Command pwsh.exe -CommandType Application).Source; $child=Start-Process -FilePath $pwsh -ArgumentList '-NoLogo -NoProfile -Command "if (Test-Path Env:ELECTRON_RUN_AS_NODE) { exit 23 }; exit 0"' -Environment @{ ELECTRON_RUN_AS_NODE = $null } -Wait -PassThru -WindowStyle Hidden; exit $child.ExitCode`;
  const result = spawnSync('pwsh.exe', ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', command], {
    encoding: 'utf8',
    windowsHide: true,
    timeout: 15000
  });
  if (result.error?.code === 'ENOENT') {
    t.skip('PowerShell 7 is unavailable; the isolated runner requires PowerShell 7.4 or newer');
    return;
  }
  assert.equal(result.error, undefined, result.error?.message);
  assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
});

test('CDP page verification rejects unrelated pages and non-loopback debugger sockets', t => {
  if (process.platform !== 'win32') {
    t.skip('the isolated runner uses Windows PowerShell path semantics');
    return;
  }
  const quote = value => `'${String(value).replaceAll("'", "''")}'`;
  const command = [
    '$tokens=$null; $parseErrors=$null;',
    `$ast=[System.Management.Automation.Language.Parser]::ParseFile(${quote(isolatedRunnerPath)},[ref]$tokens,[ref]$parseErrors);`,
    'if($parseErrors.Count){throw ($parseErrors | Out-String)}',
    "$definition=$ast.Find({param($node) $node -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $node.Name -eq 'Get-VerifiedAppPageTargets'},$true);",
    'if(-not $definition){throw "CDP verifier missing"}',
    '. ([scriptblock]::Create($definition.Extent.Text));',
    "$targets=@([pscustomobject]@{type='page';id='app';title='Lilac test';url='file:///D:/isolated/app/resources/app.asar/index.html';webSocketDebuggerUrl='ws://127.0.0.1:19387/devtools/page/app'},",
    "[pscustomobject]@{type='page';id='other-file';title='Other';url='file:///D:/other/app/index.html';webSocketDebuggerUrl='ws://127.0.0.1:19387/devtools/page/other'},",
    "[pscustomobject]@{type='page';id='external';title='Remote';url='https://example.invalid';webSocketDebuggerUrl='ws://127.0.0.1:19387/devtools/page/remote'},",
    "[pscustomobject]@{type='page';id='remote-socket';title='Remote socket';url='file:///D:/isolated/app/index.html';webSocketDebuggerUrl='ws://0.0.0.0:19387/devtools/page/remote'});",
    "$verified=@(Get-VerifiedAppPageTargets -Targets $targets -ApplicationRoot 'D:\\isolated\\app' -Port 19387);",
    "if($verified.Count -ne 1 -or $verified[0].Id -ne 'app'){throw ('Unexpected verified pages: ' + ($verified | ConvertTo-Json -Compress))}"
  ].join(' ');
  const result = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', command], {
    encoding: 'utf8',
    windowsHide: true,
    timeout: 10000
  });
  assert.equal(result.error, undefined, result.error?.message);
  assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
});

test('Cargo incremental mode is disabled for the child command and restored afterward', t => {
  if (process.platform !== 'win32') {
    t.skip('the isolated runner uses Windows PowerShell environment semantics');
    return;
  }
  const quote = value => `'${String(value).replaceAll("'", "''")}'`;
  const command = [
    '$tokens=$null; $parseErrors=$null;',
    `$ast=[System.Management.Automation.Language.Parser]::ParseFile(${quote(isolatedRunnerPath)},[ref]$tokens,[ref]$parseErrors);`,
    'if($parseErrors.Count){throw ($parseErrors | Out-String)}',
    "$definition=$ast.Find({param($node) $node -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $node.Name -eq 'Invoke-CargoIncrementalDisabled'},$true);",
    'if(-not $definition){throw "Cargo wrapper missing"}',
    '. ([scriptblock]::Create($definition.Extent.Text));',
    "function cargo { $global:incrementalObserved=[Environment]::GetEnvironmentVariable('CARGO_INCREMENTAL','Process'); $global:LASTEXITCODE=17; 'mock cargo output' };",
    "[Environment]::SetEnvironmentVariable('CARGO_INCREMENTAL','7','Process');",
    "$result=Invoke-CargoIncrementalDisabled @('build','--offline');",
    "if($global:incrementalObserved -ne '0' -or $result.ExitCode -ne 17 -or [Environment]::GetEnvironmentVariable('CARGO_INCREMENTAL','Process') -ne '7'){throw 'Cargo incremental environment was not isolated and restored'}"
  ].join(' ');
  const result = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', command], {
    encoding: 'utf8',
    windowsHide: true,
    timeout: 10000
  });
  assert.equal(result.error, undefined, result.error?.message);
  assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
});
