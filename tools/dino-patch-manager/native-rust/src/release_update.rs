//! Fixed-repository GitHub release discovery and digest-checked manager download.
//! GitHub's API digest is compared with HTTPS-downloaded bytes; it is not a
//! release attestation or a signature.

use serde_json::Value;
use semver::Version;
use sha2::{Digest, Sha256};
use std::cmp::Ordering;
use std::fmt;
use std::fs::{self, File, OpenOptions};
use std::io::{Read, Write};
use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering as AtomicOrdering};
use std::time::{SystemTime, UNIX_EPOCH};

// The public source repository also hosts DinoPatch releases.
pub const REPOSITORY: &str = "dinoforge/lilac-dino-patch";
pub const RELEASES_BASE: &str = "https://github.com/dinoforge/lilac-dino-patch";
pub const RELEASES_API_URL: &str = "https://api.github.com/repos/dinoforge/lilac-dino-patch/releases?per_page=100";
/// The updater replaces one fixed PE file, so the release asset must be that
/// raw executable. The legacy ZIP remains a manual download and is never
/// written over the running manager.
pub const WINDOWS_X64_ASSET: &str = "dino-native-manager.exe";
pub const WINDOWS_X64_UPDATER_ASSET: &str = "dino-native-updater.exe";
pub const MAX_MANAGER_DOWNLOAD_BYTES: u64 = 128 * 1024 * 1024;
pub const MAX_UPDATER_DOWNLOAD_BYTES: u64 = 32 * 1024 * 1024;
const MAX_RELEASES_RESPONSE_BYTES: u64 = 4 * 1024 * 1024;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Target {
    WindowsX64,
    Unsupported,
}

pub const fn current_target() -> Target {
    if cfg!(all(target_os = "windows", target_arch = "x86_64")) {
        Target::WindowsX64
    } else {
        Target::Unsupported
    }
}

/// SemVer identity shared by installed markers, release discovery, approval
/// requests, updater migration records, and recovery journals.
#[derive(Clone, Debug)]
pub struct BetaVersion(Version);

impl PartialEq for BetaVersion {
    fn eq(&self, other: &Self) -> bool {
        self.0.to_string() == other.0.to_string()
    }
}

impl Eq for BetaVersion {}

impl fmt::Display for BetaVersion {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        self.0.fmt(f)
    }
}

impl BetaVersion {
    pub fn parse_installed(raw: &str) -> Result<Self, String> {
        Version::parse(raw)
            .map(Self)
            .map_err(|_| "버전 형식이 올바르지 않습니다. SemVer major.minor.patch 형식을 사용하세요.".into())
    }

    pub fn parse_release_tag(tag: &str) -> Result<Self, String> {
        let raw = tag
            .strip_prefix("dino-v")
            .ok_or_else(|| "릴리스 태그 접두사가 올바르지 않습니다.".to_owned())?;
        Self::parse_installed(raw)
    }

    pub fn is_prerelease(&self) -> bool {
        !self.0.pre.is_empty()
    }

    fn same_precedence(&self, other: &Self) -> bool {
        self.0.cmp_precedence(&other.0) == Ordering::Equal
    }

    /// Stable installations stay on the stable channel by default. An
    /// existing prerelease installation may advance through newer prereleases
    /// and then to the corresponding stable release.
    fn is_update_from(&self, installed: &Self) -> bool {
        (installed.is_prerelease() || !self.is_prerelease())
            && self.is_newer_than(installed)
    }

    pub fn is_newer_than(&self, current: &Self) -> bool {
        self.0.cmp_precedence(&current.0) == Ordering::Greater
    }
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct ReleaseCandidate {
    pub tag: String,
    pub version: BetaVersion,
    pub title: String,
    pub changelog: String,
    pub published_at: String,
    pub asset_name: String,
    pub download_url: String,
    pub sha256: String,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct UpdaterCandidate {
    pub tag: String,
    pub version: BetaVersion,
    pub title: String,
    pub changelog: String,
    pub published_at: String,
    pub asset_name: String,
    pub download_url: String,
    pub sha256: String,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct UpdateCandidates {
    pub manager: Option<ReleaseCandidate>,
    /// Updater shipped by the release matching the installed manager version.
    pub updater: Option<UpdaterCandidate>,
}

pub fn inspect_release(
    release: &Value,
    installed_version: &str,
    target: Target,
) -> Result<ReleaseCandidate, String> {
    let candidate = parse_release(release, target)?;
    let installed = BetaVersion::parse_installed(installed_version)?;
    if !candidate.version.is_update_from(&installed) {
        return Err("설치된 관리자에 허용되는 새 버전이 아닙니다. 동일 버전, 다운그레이드 또는 채널 정책을 확인하세요.".into());
    }
    Ok(candidate)
}

fn release_metadata(release: &Value) -> Result<(String, BetaVersion), String> {
    if release.get("draft").and_then(Value::as_bool) != Some(false) {
        return Err("초안이거나 draft 상태를 확인할 수 없는 릴리스입니다.".into());
    }
    let tag = required_text(release, "tag_name")?;
    let expected_page = format!("{RELEASES_BASE}/releases/tag/{tag}");
    if required_text(release, "html_url")? != expected_page {
        return Err("릴리스 페이지가 고정된 저장소와 일치하지 않습니다.".into());
    }
    let version = BetaVersion::parse_release_tag(&tag)?;
    let declared_prerelease = release
        .get("prerelease")
        .and_then(Value::as_bool)
        .ok_or_else(|| "GitHub 릴리스의 prerelease 상태를 확인할 수 없습니다.".to_owned())?;
    if declared_prerelease != version.is_prerelease() {
        return Err("릴리스 태그의 사전 릴리스 여부와 GitHub prerelease 상태가 일치하지 않습니다.".into());
    }
    Ok((tag, version))
}

pub fn parse_release(release: &Value, target: Target) -> Result<ReleaseCandidate, String> {
    if target != Target::WindowsX64 {
        return Err("이 업데이트는 Windows x64에서만 지원됩니다.".into());
    }
    let (tag, version) = release_metadata(release)?;

    let assets = release
        .get("assets")
        .and_then(Value::as_array)
        .ok_or_else(|| "릴리스 자산 목록을 확인할 수 없습니다.".to_owned())?;
    let matching: Vec<&Value> = assets
        .iter()
        .filter(|asset| asset.get("name").and_then(Value::as_str) == Some(WINDOWS_X64_ASSET))
        .collect();
    if matching.len() != 1 {
        return Err("고정된 Windows x64 배포 자산이 정확히 하나가 아닙니다.".into());
    }
    let asset = matching[0];
    let expected_download = format!("{RELEASES_BASE}/releases/download/{tag}/{WINDOWS_X64_ASSET}");
    let download_url = required_text(asset, "browser_download_url")?;
    if download_url != expected_download {
        return Err("다운로드 URL이 고정된 저장소·태그·자산 경로와 일치하지 않습니다.".into());
    }
    let sha256 = parse_digest(required_text(asset, "digest")?)?;

    Ok(ReleaseCandidate {
        tag,
        version,
        title: release
            .get("name")
            .and_then(Value::as_str)
            .filter(|value| !value.trim().is_empty())
            .unwrap_or("DinoPatch 업데이트")
            .chars()
            .take(160)
            .collect(),
        changelog: release
            .get("body")
            .and_then(Value::as_str)
            .unwrap_or("변경 내역이 제공되지 않았습니다.")
            .chars()
            .take(12_000)
            .collect(),
        published_at: release
            .get("published_at")
            .and_then(Value::as_str)
            .unwrap_or("")
            .chars()
            .take(64)
            .collect(),
        asset_name: WINDOWS_X64_ASSET.into(),
        download_url,
        sha256,
    })
}

pub fn parse_current_release_updater(
    release: &Value,
    installed_version: &str,
    target: Target,
) -> Result<UpdaterCandidate, String> {
    if target != Target::WindowsX64 {
        return Err("이 업데이트는 Windows x64에서만 지원됩니다.".into());
    }
    let (tag, version) = release_metadata(release)?;
    if version != BetaVersion::parse_installed(installed_version)? {
        return Err("업데이터 자산은 현재 관리자 버전과 같은 릴리스에서만 사용할 수 있습니다.".into());
    }
    let assets = release
        .get("assets")
        .and_then(Value::as_array)
        .ok_or_else(|| "릴리스 자산 목록을 확인할 수 없습니다.".to_owned())?;
    let matching: Vec<&Value> = assets
        .iter()
        .filter(|asset| asset.get("name").and_then(Value::as_str) == Some(WINDOWS_X64_UPDATER_ASSET))
        .collect();
    if matching.len() != 1 {
        return Err("고정된 Windows x64 업데이터 자산이 정확히 하나가 아닙니다.".into());
    }
    let asset = matching[0];
    let expected_download = format!("{RELEASES_BASE}/releases/download/{tag}/{WINDOWS_X64_UPDATER_ASSET}");
    let download_url = required_text(asset, "browser_download_url")?;
    if download_url != expected_download {
        return Err("업데이터 다운로드 URL이 고정 저장소·태그·자산 경로와 일치하지 않습니다.".into());
    }
    let candidate = UpdaterCandidate {
        tag,
        version,
        title: release.get("name").and_then(Value::as_str).unwrap_or("DinoPatch 업데이터").chars().take(160).collect(),
        changelog: release.get("body").and_then(Value::as_str).unwrap_or("").chars().take(12_000).collect(),
        published_at: release.get("published_at").and_then(Value::as_str).unwrap_or("").chars().take(64).collect(),
        asset_name: WINDOWS_X64_UPDATER_ASSET.into(),
        download_url,
        sha256: parse_digest(required_text(asset, "digest")?)?,
    };
    validate_updater_candidate(&candidate)?;
    Ok(candidate)
}

pub fn validate_updater_candidate(candidate: &UpdaterCandidate) -> Result<(), String> {
    if candidate.asset_name != WINDOWS_X64_UPDATER_ASSET {
        return Err("고정된 DinoPatch Windows x64 업데이터 자산이 아닙니다.".into());
    }
    let parsed = BetaVersion::parse_release_tag(&candidate.tag)?;
    if parsed != candidate.version {
        return Err("업데이터 릴리스 태그와 버전 정보가 일치하지 않습니다.".into());
    }
    let expected_url = format!("{RELEASES_BASE}/releases/download/{}/{WINDOWS_X64_UPDATER_ASSET}", candidate.tag);
    if candidate.download_url != expected_url {
        return Err("업데이터 자산 URL이 고정 GitHub 저장소와 일치하지 않습니다.".into());
    }
    validate_digest(&candidate.sha256)
}

pub fn discover_updates(
    releases: &Value,
    installed_version: &str,
    target: Target,
) -> Result<UpdateCandidates, String> {
    let list = releases.as_array().ok_or_else(|| "GitHub 릴리스 목록이 배열이 아닙니다.".to_owned())?;
    let manager = newest_update(releases, installed_version, target)?;
    let installed = BetaVersion::parse_installed(installed_version)?;
    let matching: Vec<&Value> = list.iter().filter(|release| {
        release_metadata(release).is_ok_and(|(_, version)| version.same_precedence(&installed))
    }).collect();
    if matching.len() > 1 {
        return Err("현재 버전과 일치하는 GitHub 릴리스가 중복되어 업데이터를 확인하지 않았습니다.".into());
    }
    let updater = matching.first().map(|release| parse_current_release_updater(release, installed_version, target)).transpose()?;
    Ok(UpdateCandidates { manager, updater })
}

pub fn select_newest_release(
    releases: &Value,
    installed_version: &str,
    target: Target,
) -> Result<ReleaseCandidate, String> {
    let releases = releases
        .as_array()
        .ok_or_else(|| "GitHub 릴리스 목록이 배열이 아닙니다.".to_owned())?;
    let candidates = releases
        .iter()
        .filter_map(|release| inspect_release(release, installed_version, target).ok())
        .collect::<Vec<_>>();
    take_unique_newest(candidates)?
        .ok_or_else(|| "설치 가능한 Windows x64 DinoPatch 릴리스가 없습니다.".into())
}

/// Returns `Ok(None)` when the accessible release list contains supported
/// releases but none newer than the installed version.
pub fn newest_update(
    releases: &Value,
    installed_version: &str,
    target: Target,
) -> Result<Option<ReleaseCandidate>, String> {
    let releases = releases
        .as_array()
        .ok_or_else(|| "GitHub 릴리스 목록이 배열이 아닙니다.".to_owned())?;
    if target != Target::WindowsX64 {
        return Err("이 업데이트는 Windows x64에서만 지원됩니다.".into());
    }
    let installed = BetaVersion::parse_installed(installed_version)?;
    let mut recognized_release = false;
    let mut newer_release_without_asset = false;
    let mut supported_newer = Vec::new();
    for release in releases {
        let Ok((_, version)) = release_metadata(release) else {
            continue;
        };
        recognized_release = true;
        if !version.is_update_from(&installed) {
            continue;
        }
        match parse_release(release, target) {
            Ok(candidate) => supported_newer.push(candidate),
            Err(_) => newer_release_without_asset = true,
        }
    }
    if newer_release_without_asset {
        return Err("새 릴리스는 있지만 고정된 Windows x64 관리자 자산을 확인할 수 없습니다.".into());
    }
    if !recognized_release {
        return Err("지원되는 Windows x64 DinoPatch 릴리스 실행 파일 자산이 없습니다.".into());
    }
    take_unique_newest(supported_newer)
}

fn compare_versions(left: &BetaVersion, right: &BetaVersion) -> Ordering {
    left.0.cmp_precedence(&right.0)
}

fn take_unique_newest(
    mut candidates: Vec<ReleaseCandidate>,
) -> Result<Option<ReleaseCandidate>, String> {
    candidates.sort_by(|left, right| compare_versions(&left.version, &right.version));
    let Some(newest) = candidates.pop() else {
        return Ok(None);
    };
    if candidates
        .last()
        .is_some_and(|candidate| compare_versions(&candidate.version, &newest.version) == Ordering::Equal)
    {
        return Err("같은 SemVer 우선순위의 업데이트 릴리스가 중복되어 선택을 중단했습니다.".into());
    }
    Ok(Some(newest))
}

fn required_text(value: &Value, key: &str) -> Result<String, String> {
    value
        .get(key)
        .and_then(Value::as_str)
        .filter(|text| !text.trim().is_empty())
        .map(str::to_owned)
        .ok_or_else(|| format!("릴리스 필드 {key}가 없거나 비어 있습니다."))
}

fn parse_digest(raw: String) -> Result<String, String> {
    let digest = raw
        .strip_prefix("sha256:")
        .ok_or_else(|| "GitHub 자산 digest가 sha256 형식이 아닙니다.".to_owned())?;
    if digest.len() != 64 || !digest.bytes().all(|byte| byte.is_ascii_hexdigit()) {
        return Err("GitHub 자산 SHA-256 형식이 올바르지 않습니다.".into());
    }
    Ok(digest.to_ascii_lowercase())
}

pub fn sha256_file(path: &Path) -> Result<String, String> {
    let mut file = File::open(path).map_err(|error| format!("업데이트 파일 열기 실패: {error}"))?;
    let mut digest = Sha256::new();
    let mut buffer = [0_u8; 64 * 1024];
    loop {
        let read = file
            .read(&mut buffer)
            .map_err(|error| format!("업데이트 파일 읽기 실패: {error}"))?;
        if read == 0 {
            break;
        }
        digest.update(&buffer[..read]);
    }
    Ok(format!("{:x}", digest.finalize()))
}

pub fn downloaded_asset_matches(candidate: &ReleaseCandidate, path: &Path) -> Result<bool, String> {
    Ok(sha256_file(path)? == candidate.sha256)
}

/// Revalidates the fixed asset contract at each trust boundary. Candidates are
/// public data structures and must not be assumed to have come from parse_release.
pub fn validate_update_candidate(candidate: &ReleaseCandidate) -> Result<(), String> {
    if candidate.asset_name != WINDOWS_X64_ASSET {
        return Err("고정된 DinoPatch Windows x64 관리자 자산이 아닙니다.".into());
    }
    let parsed = BetaVersion::parse_release_tag(&candidate.tag)?;
    if parsed != candidate.version {
        return Err("업데이트 태그와 버전 정보가 일치하지 않습니다.".into());
    }
    let expected_url = format!(
        "{RELEASES_BASE}/releases/download/{}/{WINDOWS_X64_ASSET}",
        candidate.tag
    );
    if candidate.download_url != expected_url {
        return Err("업데이트 자산 URL이 고정 GitHub 저장소와 일치하지 않습니다.".into());
    }
    validate_digest(&candidate.sha256)
}

pub fn check_latest_release(installed_version: &str) -> Result<Option<ReleaseCandidate>, String> {
    #[cfg(windows)]
    {
        let mut response = winhttp_transport::get(RELEASES_API_URL, true, None)?;
        let bytes = read_limited(&mut response, MAX_RELEASES_RESPONSE_BYTES)?;
        let releases: Value = serde_json::from_slice(&bytes)
            .map_err(|_| "GitHub 릴리스 응답 JSON을 읽을 수 없습니다.".to_owned())?;
        newest_update(&releases, installed_version, current_target())
    }
    #[cfg(not(windows))]
    {
        let _ = installed_version;
        Err("자동 업데이트 확인은 Windows x64에서만 지원됩니다.".into())
    }
}

pub fn check_update_candidates(installed_version: &str) -> Result<UpdateCandidates, String> {
    #[cfg(windows)]
    {
        let mut response = winhttp_transport::get(RELEASES_API_URL, true, None)?;
        let bytes = read_limited(&mut response, MAX_RELEASES_RESPONSE_BYTES)?;
        let releases: Value = serde_json::from_slice(&bytes)
            .map_err(|_| "GitHub 릴리스 응답 JSON을 읽을 수 없습니다.".to_owned())?;
        discover_updates(&releases, installed_version, current_target())
    }
    #[cfg(not(windows))]
    {
        let _ = installed_version;
        Err("자동 업데이트 확인은 Windows x64에서만 지원됩니다.".into())
    }
}

/// Downloads the fixed raw manager asset to a new staging path and only
/// publishes the file after its exact GitHub API SHA-256 has been verified.
pub fn download_asset_to<F>(
    candidate: &ReleaseCandidate,
    destination: &Path,
    progress: F,
) -> Result<String, String>
where
    F: FnMut(u64, Option<u64>),
{
    validate_update_candidate(candidate)?;
    download_asset_to_inner(&candidate.download_url, &candidate.sha256, MAX_MANAGER_DOWNLOAD_BYTES, destination, None, progress)
}

/// Downloads a verified manager asset while allowing the caller to cancel the
/// transfer. The staging file is removed and never published on cancellation.
pub fn download_asset_to_cancellable<F>(
    candidate: &ReleaseCandidate,
    destination: &Path,
    cancel: &AtomicBool,
    progress: F,
) -> Result<String, String>
where
    F: FnMut(u64, Option<u64>),
{
    validate_update_candidate(candidate)?;
    download_asset_to_inner(&candidate.download_url, &candidate.sha256, MAX_MANAGER_DOWNLOAD_BYTES, destination, Some(cancel), progress)
}

pub fn download_updater_asset_to_cancellable<F>(
    candidate: &UpdaterCandidate,
    destination: &Path,
    cancel: &AtomicBool,
    progress: F,
) -> Result<String, String>
where
    F: FnMut(u64, Option<u64>),
{
    validate_updater_candidate(candidate)?;
    download_asset_to_inner(&candidate.download_url, &candidate.sha256, MAX_UPDATER_DOWNLOAD_BYTES, destination, Some(cancel), progress)
}

fn download_asset_to_inner<F>(
    download_url: &str,
    expected_sha256: &str,
    max_bytes: u64,
    destination: &Path,
    cancel: Option<&AtomicBool>,
    mut progress: F,
) -> Result<String, String>
where
    F: FnMut(u64, Option<u64>),
{
    validate_digest(expected_sha256)?;
    ensure_not_cancelled(cancel)?;
    #[cfg(windows)]
    {
        let mut response = winhttp_transport::get(download_url, false, cancel)?;
        let content_length = response.content_length;
        verified_download(expected_sha256, max_bytes, &mut response, content_length, destination, cancel, &mut progress)
    }
    #[cfg(not(windows))]
    {
        let _ = (destination, cancel, &mut progress);
        Err("Windows 다운로드 전송 계층을 사용할 수 없습니다.".into())
    }
}

fn verified_download<R, F>(
    expected_sha256: &str,
    max_bytes: u64,
    reader: &mut R,
    content_length: Option<u64>,
    destination: &Path,
    cancel: Option<&AtomicBool>,
    progress: &mut F,
) -> Result<String, String>
where
    R: Read,
    F: FnMut(u64, Option<u64>),
{
    ensure_not_cancelled(cancel)?;
    if content_length.is_some_and(|length| length == 0 || length > max_bytes) {
        return Err("다운로드 크기가 비어 있거나 허용 한도를 초과했습니다.".into());
    }
    if destination.exists() {
        return Err("업데이트 준비 파일이 이미 존재합니다. 기존 파일을 덮어쓰지 않았습니다.".into());
    }
    let parent = destination
        .parent()
        .ok_or_else(|| "업데이트 준비 경로에 상위 폴더가 없습니다.".to_owned())?;
    if !parent.is_dir() {
        return Err("업데이트 준비 폴더를 확인할 수 없습니다.".into());
    }
    let stamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_nanos();
    let temporary = parent.join(format!(
        ".dino-download-{}-{stamp:032x}.part",
        std::process::id()
    ));
    let result = (|| {
        let mut output = OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&temporary)
            .map_err(|error| format!("업데이트 임시 파일 생성 실패: {error}"))?;
        let mut digest = Sha256::new();
        let mut buffer = [0_u8; 64 * 1024];
        let mut received = 0_u64;
        loop {
            ensure_not_cancelled(cancel)?;
            let read = reader
                .read(&mut buffer)
                .map_err(|error| {
                    if is_cancelled(cancel) {
                        "다운로드가 취소되었습니다.".to_owned()
                    } else {
                        format!("업데이트 다운로드 읽기 실패: {error}")
                    }
                })?;
            ensure_not_cancelled(cancel)?;
            if read == 0 {
                break;
            }
            received = received.saturating_add(read as u64);
            if received > max_bytes
                || content_length.is_some_and(|length| received > length)
            {
                return Err("다운로드가 허용된 크기를 초과했습니다.".into());
            }
            output
                .write_all(&buffer[..read])
                .map_err(|error| format!("업데이트 임시 파일 쓰기 실패: {error}"))?;
            digest.update(&buffer[..read]);
            progress(received, content_length);
        }
        if received == 0 || content_length.is_some_and(|length| length != received) {
            return Err("다운로드 크기가 GitHub 응답과 일치하지 않습니다.".into());
        }
        ensure_not_cancelled(cancel)?;
        output
            .sync_all()
            .map_err(|error| format!("업데이트 임시 파일 동기화 실패: {error}"))?;
        let actual = format!("{:x}", digest.finalize());
        if actual != expected_sha256 {
            return Err("다운로드 파일과 GitHub API SHA-256 digest가 일치하지 않습니다.".into());
        }
        ensure_not_cancelled(cancel)?;
        drop(output);
        if destination.exists() {
            return Err("업데이트 준비 파일이 이미 존재합니다. 기존 파일을 덮어쓰지 않았습니다.".into());
        }
        fs::rename(&temporary, destination)
            .map_err(|error| format!("검증된 업데이트 파일 배치 실패: {error}"))?;
        Ok(actual)
    })();
    if result.is_err() {
        let _ = fs::remove_file(&temporary);
    }
    result
}

fn is_cancelled(cancel: Option<&AtomicBool>) -> bool {
    cancel.is_some_and(|flag| flag.load(AtomicOrdering::Acquire))
}

fn ensure_not_cancelled(cancel: Option<&AtomicBool>) -> Result<(), String> {
    if is_cancelled(cancel) {
        Err("다운로드가 취소되었습니다.".into())
    } else {
        Ok(())
    }
}

fn validate_digest(value: &str) -> Result<(), String> {
    if value.len() == 64 && value.bytes().all(|byte| byte.is_ascii_hexdigit()) {
        Ok(())
    } else {
        Err("GitHub API SHA-256 digest 형식이 올바르지 않습니다.".into())
    }
}

fn read_limited<R: Read>(reader: &mut R, limit: u64) -> Result<Vec<u8>, String> {
    let mut bytes = Vec::new();
    reader
        .take(limit + 1)
        .read_to_end(&mut bytes)
        .map_err(|error| format!("GitHub 응답 읽기 실패: {error}"))?;
    if bytes.len() as u64 > limit {
        return Err("GitHub API 응답이 허용 크기를 초과했습니다.".into());
    }
    Ok(bytes)
}

#[cfg(windows)]
mod winhttp_transport {
    use super::*;
    use std::ffi::c_void;
    use std::io;
    use std::ptr::{null, null_mut};
    use std::sync::atomic::{AtomicBool, Ordering as AtomicOrdering};
    use std::time::{Duration, Instant};
    use windows_sys::Win32::Networking::WinHttp::{
        WinHttpCloseHandle, WinHttpConnect, WinHttpOpen, WinHttpOpenRequest,
        WinHttpQueryHeaders, WinHttpReadData, WinHttpReceiveResponse, WinHttpSendRequest,
        WinHttpSetOption, WinHttpSetTimeouts, WINHTTP_ACCESS_TYPE_DEFAULT_PROXY,
        ERROR_WINHTTP_TIMEOUT, WINHTTP_FLAG_SECURE, WINHTTP_OPTION_RECEIVE_TIMEOUT, WINHTTP_OPTION_REDIRECT_POLICY,
        WINHTTP_OPTION_REDIRECT_POLICY_NEVER, WINHTTP_QUERY_CONTENT_LENGTH,
        WINHTTP_QUERY_FLAG_NUMBER, WINHTTP_QUERY_FLAG_NUMBER64, WINHTTP_QUERY_LOCATION,
        WINHTTP_QUERY_STATUS_CODE,
    };

    const MAX_REDIRECTS: usize = 5;
    const CANCELLABLE_READ_TIMEOUT_MS: u32 = 1_000;
    const MAX_DOWNLOAD_IDLE: Duration = Duration::from_secs(45);
    const API_ALLOWED_HOSTS: &[&str] = &["api.github.com"];
    const DOWNLOAD_ALLOWED_HOSTS: &[&str] = &[
        "github.com",
        "release-assets.githubusercontent.com",
        "objects.githubusercontent.com",
    ];

    struct Handle(*mut c_void);

    impl Handle {
        fn new(raw: *mut c_void, what: &str) -> Result<Self, String> {
            if raw.is_null() {
                Err(format!("{what}: {}", io::Error::last_os_error()))
            } else {
                Ok(Self(raw))
            }
        }
    }

    impl Drop for Handle {
        fn drop(&mut self) {
            unsafe {
                WinHttpCloseHandle(self.0);
            }
        }
    }

    pub(super) struct Response<'a> {
        request: Handle,
        _connection: Handle,
        _session: Handle,
        pub content_length: Option<u64>,
        cancel: Option<&'a AtomicBool>,
        last_activity: Instant,
    }

    impl Read for Response<'_> {
        fn read(&mut self, buffer: &mut [u8]) -> io::Result<usize> {
            if buffer.is_empty() {
                return Ok(0);
            }
            loop {
                if self.cancel.is_some_and(|flag| flag.load(AtomicOrdering::Acquire)) {
                    return Err(io::Error::new(io::ErrorKind::Interrupted, "download cancelled"));
                }
                let request_length = buffer.len().min(u32::MAX as usize) as u32;
                let mut received = 0_u32;
                let ok = unsafe {
                    WinHttpReadData(
                        self.request.0,
                        buffer.as_mut_ptr().cast(),
                        request_length,
                        &mut received,
                    )
                };
                if ok != 0 {
                    self.last_activity = Instant::now();
                    return Ok(received as usize);
                }
                let error = io::Error::last_os_error();
                if error.raw_os_error() == Some(ERROR_WINHTTP_TIMEOUT as i32) && self.cancel.is_some() {
                    if self.cancel.is_some_and(|flag| flag.load(AtomicOrdering::Acquire)) {
                        return Err(io::Error::new(io::ErrorKind::Interrupted, "download cancelled"));
                    }
                    if self.last_activity.elapsed() < MAX_DOWNLOAD_IDLE {
                        continue;
                    }
                    return Err(io::Error::new(io::ErrorKind::TimedOut, error));
                }
                return Err(error);
            }
        }
    }

    pub(super) fn get<'a>(
        url: &str,
        json: bool,
        cancel: Option<&'a AtomicBool>,
    ) -> Result<Response<'a>, String> {
        let allowed = if json { API_ALLOWED_HOSTS } else { DOWNLOAD_ALLOWED_HOSTS };
        let mut current = url.to_owned();
        for redirect_count in 0..=MAX_REDIRECTS {
            if cancel.is_some_and(|flag| flag.load(AtomicOrdering::Acquire)) {
                return Err("다운로드가 취소되었습니다.".into());
            }
            let (host, port, path) = parse_https_url(&current, allowed)?;
            let user_agent = wide(&format!("DinoPatchManager/{}", env!("CARGO_PKG_VERSION")));
            let session = Handle::new(
                unsafe {
                    WinHttpOpen(
                        user_agent.as_ptr(),
                        WINHTTP_ACCESS_TYPE_DEFAULT_PROXY,
                        null(),
                        null(),
                        0,
                    )
                },
                "HTTPS 세션 초기화 실패",
            )?;
            if unsafe { WinHttpSetTimeouts(session.0, 10_000, 15_000, 20_000, 45_000) } == 0 {
                return Err(format!("HTTPS 시간 제한 설정 실패: {}", io::Error::last_os_error()));
            }
            let wide_host = wide(&host);
            let connection = Handle::new(
                unsafe { WinHttpConnect(session.0, wide_host.as_ptr(), port, 0) },
                "GitHub HTTPS 연결 실패",
            )?;
            let verb = wide("GET");
            let path = wide(&path);
            let protocol = wide("HTTP/1.1");
            let request = Handle::new(
                unsafe {
                    WinHttpOpenRequest(
                        connection.0,
                        verb.as_ptr(),
                        path.as_ptr(),
                        protocol.as_ptr(),
                        null(),
                        null(),
                        WINHTTP_FLAG_SECURE,
                    )
                },
                "GitHub HTTPS 요청 생성 실패",
            )?;
            let redirect_policy = WINHTTP_OPTION_REDIRECT_POLICY_NEVER;
            if unsafe {
                WinHttpSetOption(
                    request.0,
                    WINHTTP_OPTION_REDIRECT_POLICY,
                    (&redirect_policy as *const u32).cast(),
                    std::mem::size_of::<u32>() as u32,
                )
            } == 0
            {
                return Err(format!("HTTPS 리디렉션 정책 설정 실패: {}", io::Error::last_os_error()));
            }
            let headers = if json {
                "Accept: application/vnd.github+json\r\nX-GitHub-Api-Version: 2022-11-28\r\n"
            } else {
                "Accept: application/octet-stream\r\n"
            };
            let headers_wide = wide(headers);
            let sent = unsafe {
                WinHttpSendRequest(
                    request.0,
                    headers_wide.as_ptr(),
                    headers.encode_utf16().count() as u32,
                    null(),
                    0,
                    0,
                    0,
                )
            };
            if sent == 0 || unsafe { WinHttpReceiveResponse(request.0, null_mut()) } == 0 {
                return Err(format!("GitHub HTTPS 응답 대기 실패: {}", io::Error::last_os_error()));
            }
            if cancel.is_some_and(|flag| flag.load(AtomicOrdering::Acquire)) {
                return Err("다운로드가 취소되었습니다.".into());
            }
            let status = query_number(request.0, WINHTTP_QUERY_STATUS_CODE)?;
            if (300..400).contains(&status) {
                if redirect_count == MAX_REDIRECTS {
                    return Err("GitHub 다운로드 리디렉션 횟수가 제한을 초과했습니다.".into());
                }
                let location = query_text(request.0, WINHTTP_QUERY_LOCATION)?;
                current = resolve_redirect(&current, &location)?;
                continue;
            }
            if !(200..300).contains(&status) {
                let reason = match status {
                    401 | 404 => "GitHub 저장소에 접근할 수 없습니다. 저장소가 비공개이거나 인증이 필요할 수 있습니다. 앱에는 토큰을 포함하지 않습니다.",
                    403 => "GitHub API가 요청을 제한했습니다. 잠시 후 다시 확인하세요.",
                    429 => "GitHub 요청 한도에 도달했습니다. 잠시 후 다시 확인하세요.",
                    _ => "GitHub 서버가 요청을 거부했습니다.",
                };
                return Err(format!("{reason} (HTTP {status})"));
            }
            if cancel.is_some() {
                let timeout = CANCELLABLE_READ_TIMEOUT_MS;
                if unsafe {
                    WinHttpSetOption(
                        request.0,
                        WINHTTP_OPTION_RECEIVE_TIMEOUT,
                        (&timeout as *const u32).cast(),
                        std::mem::size_of::<u32>() as u32,
                    )
                } == 0
                {
                    return Err(format!("다운로드 취소 대기 설정 실패: {}", io::Error::last_os_error()));
                }
            }
            let content_length = query_u64(request.0, WINHTTP_QUERY_CONTENT_LENGTH);
            return Ok(Response {
                request,
                _connection: connection,
                _session: session,
                content_length,
                cancel,
                last_activity: Instant::now(),
            });
        }
        Err("GitHub HTTPS 요청을 완료하지 못했습니다.".into())
    }

    fn parse_https_url(url: &str, allowed_hosts: &[&str]) -> Result<(String, u16, String), String> {
        let rest = url
            .strip_prefix("https://")
            .ok_or_else(|| "HTTPS가 아닌 GitHub URL을 거부했습니다.".to_owned())?;
        let (authority, path) = rest
            .split_once('/')
            .map(|(host, path)| (host, format!("/{path}")))
            .unwrap_or((rest, "/".to_owned()));
        if authority.contains('@') || authority.contains('#') || authority.contains('?') {
            return Err("GitHub URL authority 형식이 올바르지 않습니다.".into());
        }
        let (host, port) = match authority.rsplit_once(':') {
            Some((host, raw_port)) if raw_port.bytes().all(|byte| byte.is_ascii_digit()) => {
                (host.to_ascii_lowercase(), raw_port.parse::<u16>().unwrap_or(0))
            }
            _ => (authority.to_ascii_lowercase(), 443),
        };
        if port != 443 || !allowed_hosts.contains(&host.as_str()) || path.contains('#') {
            return Err("GitHub URL이 HTTPS 허용 호스트 목록과 일치하지 않습니다.".into());
        }
        Ok((host, port, path))
    }

    fn resolve_redirect(current: &str, location: &str) -> Result<String, String> {
        if location.starts_with("https://") {
            return Ok(location.to_owned());
        }
        if location.starts_with('/') {
            let (host, _, _) = parse_https_url(current, DOWNLOAD_ALLOWED_HOSTS)?;
            return Ok(format!("https://{host}{location}"));
        }
        Err("GitHub가 허용되지 않는 상대 리디렉션을 반환했습니다.".into())
    }

    fn query_number(request: *mut c_void, kind: u32) -> Result<u32, String> {
        let mut value = 0_u32;
        let mut length = std::mem::size_of::<u32>() as u32;
        let ok = unsafe {
            WinHttpQueryHeaders(
                request,
                kind | WINHTTP_QUERY_FLAG_NUMBER,
                null(),
                (&mut value as *mut u32).cast(),
                &mut length,
                null_mut(),
            )
        };
        if ok == 0 {
            Err(format!("GitHub HTTP 상태 확인 실패: {}", std::io::Error::last_os_error()))
        } else {
            Ok(value)
        }
    }

    fn query_u64(request: *mut c_void, kind: u32) -> Option<u64> {
        let mut value = 0_u64;
        let mut length = std::mem::size_of::<u64>() as u32;
        let ok = unsafe {
            WinHttpQueryHeaders(
                request,
                kind | WINHTTP_QUERY_FLAG_NUMBER64,
                null(),
                (&mut value as *mut u64).cast(),
                &mut length,
                null_mut(),
            )
        };
        (ok != 0).then_some(value)
    }

    fn query_text(request: *mut c_void, kind: u32) -> Result<String, String> {
        let mut length = 0_u32;
        unsafe {
            WinHttpQueryHeaders(request, kind, null(), null_mut(), &mut length, null_mut());
        }
        if length == 0 || length > 64 * 1024 {
            return Err("GitHub 리디렉션 위치가 없거나 너무 큽니다.".into());
        }
        let mut buffer = vec![0_u16; length as usize / 2 + 1];
        let ok = unsafe {
            WinHttpQueryHeaders(
                request,
                kind,
                null(),
                buffer.as_mut_ptr().cast(),
                &mut length,
                null_mut(),
            )
        };
        if ok == 0 {
            return Err(format!("GitHub 리디렉션 위치 읽기 실패: {}", std::io::Error::last_os_error()));
        }
        let used = length as usize / 2;
        Ok(String::from_utf16_lossy(&buffer[..used]).trim_end_matches('\0').to_owned())
    }

    fn wide(value: &str) -> Vec<u16> {
        value.encode_utf16().chain(std::iter::once(0)).collect()
    }
}

/// Installation requirements for the deliberately smaller update policy.
/// These checks do not claim that an API digest is a signature.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct InstallEvidence {
    fixed_https_source: bool,
    api_digest_matches_file: Option<bool>,
    user_approved: bool,
    rollback_ready: bool,
}

impl InstallEvidence {
    pub fn new(
        fixed_https_source: bool,
        api_digest_matches_file: Option<bool>,
        user_approved: bool,
        rollback_ready: bool,
    ) -> Self {
        Self {
            fixed_https_source,
            api_digest_matches_file,
            user_approved,
            rollback_ready,
        }
    }

    pub fn may_install(&self) -> bool {
        self.fixed_https_source
            && self.api_digest_matches_file == Some(true)
            && self.user_approved
            && self.rollback_ready
    }

    pub fn blockers(&self) -> Vec<&'static str> {
        let mut blockers = Vec::new();
        if !self.fixed_https_source {
            blockers.push("고정된 HTTPS GitHub 저장소의 릴리스가 아닙니다.");
        }
        match self.api_digest_matches_file {
            Some(true) => {}
            Some(false) => {
                blockers.push("다운로드 파일과 GitHub SHA-256 digest가 일치하지 않습니다.")
            }
            None => blockers.push("다운로드 파일의 GitHub SHA-256 대조를 수행하지 않았습니다."),
        }
        if !self.user_approved {
            blockers.push("사용자 설치 승인이 없습니다.");
        }
        if !self.rollback_ready {
            blockers.push("기존 실행 파일의 복구 준비가 확인되지 않았습니다.");
        }
        blockers
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    const DIGEST: &str = "bf233f66f83ff34cc6322ed3a2a59e39022dc9169b6259cab995d1a828dfa892";

    #[test]
    fn release_feed_is_pinned_to_the_public_source_repository() {
        assert_eq!(REPOSITORY, "dinoforge/lilac-dino-patch");
        assert_eq!(
            RELEASES_BASE,
            "https://github.com/dinoforge/lilac-dino-patch"
        );
        assert_eq!(
            RELEASES_API_URL,
            "https://api.github.com/repos/dinoforge/lilac-dino-patch/releases?per_page=100"
        );
    }

    fn release(tag: &str, immutable: bool) -> Value {
        let prerelease = BetaVersion::parse_release_tag(tag)
            .map(|version| version.is_prerelease())
            .unwrap_or(false);
        json!({
            "tag_name": tag,
            "draft": false,
            "prerelease": prerelease,
            "immutable": immutable,
            "name": format!("DinoPatch {tag}"),
            "body": "- 안정성 수정\n- 업데이트 흐름",
            "published_at": "2026-11-20T00:00:00Z",
            "html_url": format!("{RELEASES_BASE}/releases/tag/{tag}"),
            "assets": [{
                "name": WINDOWS_X64_ASSET,
                "browser_download_url": format!("{RELEASES_BASE}/releases/download/{tag}/{WINDOWS_X64_ASSET}"),
                "digest": format!("sha256:{DIGEST}")
            }]
        })
    }

    fn with_updater_asset(mut release: Value) -> Value {
        let tag = release["tag_name"].as_str().unwrap().to_owned();
        release["assets"].as_array_mut().unwrap().push(json!({
            "name": WINDOWS_X64_UPDATER_ASSET,
            "browser_download_url": format!("{RELEASES_BASE}/releases/download/{tag}/{WINDOWS_X64_UPDATER_ASSET}"),
            "digest": format!("sha256:{DIGEST}")
        }));
        release
    }

    #[test]
    fn updater_candidate_is_selected_only_from_the_installed_manager_release() {
        let beta9 = with_updater_asset(release("dino-v0.2.0-beta.9", false));
        let beta10 = with_updater_asset(release("dino-v0.2.0-beta.10", false));
        let candidates = discover_updates(&json!([beta10, beta9]), "0.2.0-beta.9", Target::WindowsX64).unwrap();
        assert!(candidates.manager.is_some());
        let updater = candidates.updater.unwrap();
        assert_eq!(updater.tag, "dino-v0.2.0-beta.9");
        assert_eq!(updater.asset_name, WINDOWS_X64_UPDATER_ASSET);
        assert_eq!(updater.sha256, DIGEST);
    }

    #[test]
    fn updater_candidate_rejects_manager_newer_release_duplicates_and_unpinned_asset() {
        let mut beta9 = with_updater_asset(release("dino-v0.2.0-beta.9", false));
        let beta10 = release("dino-v0.2.0-beta.10", false);
        beta9["assets"][1]["browser_download_url"] = json!("https://attacker.invalid/updater.exe");
        assert!(discover_updates(&json!([beta9.clone()]), "0.2.0-beta.9", Target::WindowsX64).is_err());
        assert!(discover_updates(&json!([beta9.clone(), beta9]), "0.2.0-beta.9", Target::WindowsX64).is_err());
        let candidates = discover_updates(&json!([beta10]), "0.2.0-beta.9", Target::WindowsX64).unwrap();
        assert!(candidates.updater.is_none());
    }

    #[test]
    fn accepts_newer_beta_with_exact_windows_asset_and_digest_even_without_immutability() {
        let candidate = inspect_release(
            &release("dino-v0.2.0-beta.8", false),
            "0.2.0-beta.7",
            Target::WindowsX64,
        )
        .unwrap();
        assert_eq!(candidate.tag, "dino-v0.2.0-beta.8");
        assert_eq!(candidate.sha256, DIGEST);
        assert_eq!(candidate.asset_name, WINDOWS_X64_ASSET);
        assert_eq!(candidate.changelog, "- 안정성 수정\n- 업데이트 흐름");
    }

    #[test]
    fn recognizes_the_existing_beta7_zip_as_older_than_beta9() {
        let releases = json!([{
            "tag_name": "dino-v0.1.0-beta.7",
            "draft": false,
            "prerelease": true,
            "name": "LilacAnime DinoPatch 0.1.0 Beta 7",
            "html_url": format!("{RELEASES_BASE}/releases/tag/dino-v0.1.0-beta.7"),
            "assets": [
                {
                    "name": "LilacAnime-DinoPatch-Windows-x64.zip",
                    "digest": "sha256:bf233f66f83ff34cc6322ed3a2a59e39022dc9169b6259cab995d1a828dfa892"
                },
                {
                    "name": "SHA256SUMS.txt",
                    "digest": "sha256:7088e593627653d8c1612d976ed861fc4f0d863bcc6fb1bbf38c6358ff1111cb"
                }
            ]
        }]);
        assert!(newest_update(&releases, "0.2.0-beta.9", Target::WindowsX64)
            .unwrap()
            .is_none());
    }

    #[test]
    fn beta10_is_newer_than_beta9_and_same_or_older_versions_are_not_updates() {
        let beta10 = release("dino-v0.2.0-beta.10", false);
        let candidate = newest_update(
            &json!([beta10.clone()]),
            "0.2.0-beta.9",
            Target::WindowsX64,
        )
        .unwrap()
        .expect("Beta 10 is newer than Beta 9");
        assert_eq!(candidate.version.to_string(), "0.2.0-beta.10");
        assert!(newest_update(&json!([beta10]), "0.2.0-beta.10", Target::WindowsX64)
            .unwrap()
            .is_none());
        assert!(newest_update(
            &json!([release("dino-v0.2.0-beta.9", false)]),
            "0.2.0-beta.10",
            Target::WindowsX64,
        )
        .unwrap()
        .is_none());
    }

    #[test]
    fn semver_orders_beta_rc_stable_and_numeric_components() {
        let ordered = [
            "0.2.0-beta.17",
            "0.2.0-rc.1",
            "0.2.0-rc.2",
            "0.2.0",
            "0.2.1",
            "0.2.10",
        ]
        .map(|raw| BetaVersion::parse_installed(raw).unwrap());
        for pair in ordered.windows(2) {
            assert!(pair[1].is_newer_than(&pair[0]), "{} must be newer than {}", pair[1], pair[0]);
        }
        assert!(BetaVersion::parse_installed("0.2.0-rc.10")
            .unwrap()
            .is_newer_than(&BetaVersion::parse_installed("0.2.0-rc.2").unwrap()));
        assert!(BetaVersion::parse_installed("0.2.0-alpha.10")
            .unwrap()
            .is_newer_than(&BetaVersion::parse_installed("0.2.0-alpha.9").unwrap()));

        for invalid in [
            "0.2",
            "v0.2.0",
            "0.02.0",
            "0.2.0-rc.01",
            "0.2.0-rc.",
            "0.2.0-",
            "0.2.0+",
            "0.2.0-rc..1",
        ] {
            assert!(BetaVersion::parse_installed(invalid).is_err(), "accepted invalid version {invalid}");
        }
    }

    #[test]
    fn release_channel_transitions_cover_beta_rc_stable_and_next_patch() {
        let cases = [
            ("0.2.0-beta.9", "dino-v0.2.0-beta.10"),
            ("0.2.0-beta.17", "dino-v0.2.0-rc.1"),
            ("0.2.0-rc.1", "dino-v0.2.0-rc.2"),
            ("0.2.0-rc.2", "dino-v0.2.0"),
            ("0.2.0", "dino-v0.2.1"),
        ];
        for (installed, expected_tag) in cases {
            let installed_tag = format!("dino-v{installed}");
            let releases = json!([release(expected_tag, false), release(&installed_tag, false)]);
            let selected = newest_update(&releases, installed, Target::WindowsX64)
                .unwrap()
                .expect("a newer allowed release should be selected");
            assert_eq!(selected.tag, expected_tag, "installed version {installed}");
        }
    }

    #[test]
    fn stable_channel_skips_prereleases_even_when_their_core_version_is_higher() {
        let releases = json!([
            release("dino-v0.2.1", false),
            release("dino-v0.2.2-rc.1", false),
            release("dino-v0.2.1-rc.3", false),
        ]);
        let selected = newest_update(&releases, "0.2.0", Target::WindowsX64)
            .unwrap()
            .unwrap();
        assert_eq!(selected.tag, "dino-v0.2.1");

        let only_prerelease = json!([release("dino-v0.2.1-rc.1", false)]);
        assert!(newest_update(&only_prerelease, "0.2.0", Target::WindowsX64)
            .unwrap()
            .is_none());
        assert!(inspect_release(
            &release("dino-v0.2.1-rc.1", false),
            "0.2.0",
            Target::WindowsX64,
        )
        .is_err());
    }

    #[test]
    fn prerelease_user_can_take_the_highest_semver_candidate_not_feed_order() {
        let releases = json!([
            release("dino-v0.2.0-rc.2", false),
            release("dino-v0.2.0-rc.10", false),
            release("dino-v0.2.0-rc.3", false),
            release("dino-v0.2.0-beta.17", false),
        ]);
        let selected = newest_update(&releases, "0.2.0-rc.1", Target::WindowsX64)
            .unwrap()
            .unwrap();
        assert_eq!(selected.tag, "dino-v0.2.0-rc.10");
        assert!(newest_update(&releases, "0.2.0-rc.10", Target::WindowsX64)
            .unwrap()
            .is_none());
        assert!(newest_update(&releases, "0.2.0-rc.2", Target::WindowsX64)
            .unwrap()
            .unwrap()
            .version
            .is_newer_than(&BetaVersion::parse_installed("0.2.0-rc.2").unwrap()));
    }

    #[test]
    fn release_metadata_requires_tag_prerelease_flag_and_non_draft_status_to_agree() {
        assert!(inspect_release(
            &release("dino-v0.2.0-rc.1", false),
            "0.2.0-beta.17",
            Target::WindowsX64,
        )
        .is_ok());
        assert!(inspect_release(
            &release("dino-v0.2.0", false),
            "0.2.0-rc.2",
            Target::WindowsX64,
        )
        .is_ok());

        let mut stable_marked_prerelease = release("dino-v0.2.0", false);
        stable_marked_prerelease["prerelease"] = json!(true);
        assert!(parse_release(&stable_marked_prerelease, Target::WindowsX64).is_err());
        let mut rc_marked_stable = release("dino-v0.2.0-rc.1", false);
        rc_marked_stable["prerelease"] = json!(false);
        assert!(parse_release(&rc_marked_stable, Target::WindowsX64).is_err());
        let mut draft = release("dino-v0.2.0", false);
        draft["draft"] = json!(true);
        assert!(parse_release(&draft, Target::WindowsX64).is_err());
        let mut missing_flag = release("dino-v0.2.0-rc.1", false);
        missing_flag.as_object_mut().unwrap().remove("prerelease");
        assert!(parse_release(&missing_flag, Target::WindowsX64).is_err());
        for tag in ["v0.2.0-rc.1", "dino-v0.02.0", "dino-v0.2.0-rc.01"] {
            assert!(BetaVersion::parse_release_tag(tag).is_err(), "accepted malformed tag {tag}");
        }
    }

    #[test]
    fn latest_selection_rejects_same_precedence_duplicate_releases() {
        let duplicate_builds = json!([
            release("dino-v0.2.0-rc.2+one", false),
            release("dino-v0.2.0-rc.2+two", false),
        ]);
        assert!(newest_update(&duplicate_builds, "0.2.0-rc.1", Target::WindowsX64).is_err());
    }

    #[test]
    fn current_release_updater_asset_supports_prerelease_and_stable_metadata() {
        for (tag, installed) in [
            ("dino-v0.2.0-rc.2", "0.2.0-rc.2"),
            ("dino-v0.2.0", "0.2.0"),
        ] {
            let updater = with_updater_asset(release(tag, false));
            let candidate = parse_current_release_updater(&updater, installed, Target::WindowsX64)
                .unwrap();
            assert_eq!(candidate.tag, tag);
        }
    }

    #[test]
    fn newer_beta_without_the_fixed_manager_asset_is_blocked() {
        let releases = json!([{
            "tag_name": "dino-v0.2.0-beta.10",
            "draft": false,
            "prerelease": true,
            "html_url": format!("{RELEASES_BASE}/releases/tag/dino-v0.2.0-beta.10"),
            "assets": [{
                "name": "LilacAnime-DinoPatch-Windows-x64.zip",
                "digest": format!("sha256:{DIGEST}")
            }]
        }]);
        assert!(newest_update(&releases, "0.2.0-beta.9", Target::WindowsX64).is_err());
    }

    #[test]
    fn rejects_draft_or_release_channel_mismatch_but_does_not_require_immutability_field() {
        let mut value = release("dino-v0.2.0-beta.8", true);
        value["draft"] = json!(true);
        assert!(inspect_release(&value, "0.2.0-beta.7", Target::WindowsX64).is_err());
        let mut value = release("dino-v0.2.0-beta.8", true);
        value["prerelease"] = json!(false);
        assert!(inspect_release(&value, "0.2.0-beta.7", Target::WindowsX64).is_err());
        let mut value = release("dino-v0.2.0-beta.8", true);
        value.as_object_mut().unwrap().remove("immutable");
        assert!(inspect_release(&value, "0.2.0-beta.7", Target::WindowsX64).is_ok());
    }

    #[test]
    fn rejects_wrong_repository_urls_and_malformed_version_or_digest() {
        let mut value = release("dino-v0.2.0-beta.8", true);
        value["html_url"] = json!("https://github.com/other/repo/releases/tag/dino-v0.2.0-beta.8");
        assert!(inspect_release(&value, "0.2.0-beta.7", Target::WindowsX64).is_err());
        let mut value = release("dino-v0.2.0-beta.8", true);
        value["tag_name"] = json!("v0.2.0-beta.8");
        assert!(inspect_release(&value, "0.2.0-beta.7", Target::WindowsX64).is_err());
        let mut value = release("dino-v0.2.0-beta.8", true);
        value["assets"][0]["digest"] = json!(format!("sha256:{}", "z".repeat(64)));
        assert!(inspect_release(&value, "0.2.0-beta.7", Target::WindowsX64).is_err());
    }

    #[test]
    fn revalidates_candidate_asset_contract_before_download_or_install() {
        let release = release("dino-v0.2.0-beta.8", false);
        let candidate = parse_release(&release, Target::WindowsX64).unwrap();
        assert!(validate_update_candidate(&candidate).is_ok());

        let mut wrong_asset = candidate.clone();
        wrong_asset.asset_name = "DinoPatch.zip".into();
        assert!(validate_update_candidate(&wrong_asset).is_err());

        let mut wrong_tag = candidate.clone();
        wrong_tag.tag = "dino-v0.2.0-beta.9".into();
        assert!(validate_update_candidate(&wrong_tag).is_err());

        let mut wrong_url = candidate;
        wrong_url.download_url = "https://attacker.invalid/manager.exe".into();
        assert!(validate_update_candidate(&wrong_url).is_err());
    }

    #[test]
    fn rejects_duplicate_or_wrong_architecture_assets() {
        let mut value = release("dino-v0.2.0-beta.8", true);
        let duplicate = value["assets"][0].clone();
        value["assets"].as_array_mut().unwrap().push(duplicate);
        assert!(inspect_release(&value, "0.2.0-beta.7", Target::WindowsX64).is_err());
        assert!(inspect_release(
            &release("dino-v0.2.0-beta.8", true),
            "0.2.0-beta.7",
            Target::Unsupported
        )
        .is_err());
    }

    #[test]
    fn newest_selection_skips_untrusted_and_older_release_metadata() {
        let releases = json!([
            release("dino-v0.2.0-beta.7", true),
            release("dino-v0.2.0-beta.8", false),
            release("dino-v0.2.0-beta.9", true)
        ]);
        let selected =
            select_newest_release(&releases, "0.2.0-beta.7", Target::WindowsX64).unwrap();
        assert_eq!(selected.tag, "dino-v0.2.0-beta.9");
        assert!(select_newest_release(&releases, "0.2.0-beta.9", Target::WindowsX64).is_err());
    }

    #[test]
    fn digest_alone_does_not_authorize_install_without_user_approval_and_rollback() {
        let evidence = InstallEvidence::new(true, Some(true), false, false);
        assert!(!evidence.may_install());
        assert!(evidence
            .blockers()
            .iter()
            .any(|item| item.contains("사용자 설치 승인")));
        assert!(evidence
            .blockers()
            .iter()
            .any(|item| item.contains("복구 준비")));
        assert!(!evidence
            .blockers()
            .iter()
            .any(|item| item.contains("일치하지 않습니다")));
    }

    #[test]
    fn install_gate_requires_fixed_https_digest_consent_and_rollback() {
        assert!(InstallEvidence::new(true, Some(true), true, true).may_install());
        let no_https = InstallEvidence::new(false, Some(true), true, true);
        assert!(!no_https.may_install());
        let no_digest = InstallEvidence::new(true, None, true, true);
        assert!(!no_digest.may_install());
        assert!(no_digest
            .blockers()
            .iter()
            .any(|item| item.contains("수행하지 않았습니다")));
        let bad_digest = InstallEvidence::new(true, Some(false), true, true);
        assert!(!bad_digest.may_install());
        assert!(bad_digest
            .blockers()
            .iter()
            .any(|item| item.contains("일치하지 않습니다")));
        let no_consent = InstallEvidence::new(true, Some(true), false, true);
        assert!(!no_consent.may_install());
        let no_rollback = InstallEvidence::new(true, Some(true), true, false);
        assert!(!no_rollback.may_install());
    }

    #[test]
    fn file_sha256_is_streamed_and_compared_with_release_api_digest() {
        let file = tempfile_path();
        std::fs::write(file.path(), b"abc").unwrap();
        let digest = sha256_file(file.path()).unwrap();
        assert_eq!(
            digest,
            "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
        );
        let candidate = ReleaseCandidate {
            tag: "dino-v0.2.0-beta.8".into(),
            version: BetaVersion::parse_release_tag("dino-v0.2.0-beta.8").unwrap(),
            title: "DinoPatch beta".into(),
            changelog: String::new(),
            published_at: String::new(),
            asset_name: WINDOWS_X64_ASSET.into(),
            download_url: format!("{RELEASES_BASE}/releases/download/dino-v0.2.0-beta.8/{WINDOWS_X64_ASSET}"),
            sha256: digest,
        };
        assert!(downloaded_asset_matches(&candidate, file.path()).unwrap());
    }

    #[test]
    fn verified_download_reports_progress_and_never_publishes_bad_digest() {
        let root = tempfile_dir();
        let destination = root.path().join(WINDOWS_X64_ASSET);
        let candidate = ReleaseCandidate {
            tag: "dino-v0.2.0-beta.8".into(),
            version: BetaVersion::parse_release_tag("dino-v0.2.0-beta.8").unwrap(),
            title: "DinoPatch beta".into(),
            changelog: String::new(),
            published_at: String::new(),
            asset_name: WINDOWS_X64_ASSET.into(),
            download_url: format!("{RELEASES_BASE}/releases/download/dino-v0.2.0-beta.8/{WINDOWS_X64_ASSET}"),
            sha256: "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad".into(),
        };
        let mut bytes = &b"abc"[..];
        let mut progress = Vec::new();
        let digest = verified_download(&candidate.sha256, MAX_MANAGER_DOWNLOAD_BYTES, &mut bytes, Some(3), &destination, None, &mut |done, total| {
            progress.push((done, total));
        }).unwrap();
        assert_eq!(digest, candidate.sha256);
        assert_eq!(fs::read(&destination).unwrap(), b"abc");
        assert_eq!(progress.last(), Some(&(3, Some(3))));

        let bad_destination = root.path().join("bad.exe");
        let mut bytes = &b"bad"[..];
        assert!(verified_download(&candidate.sha256, MAX_MANAGER_DOWNLOAD_BYTES, &mut bytes, Some(3), &bad_destination, None, &mut |_, _| {}).is_err());
        assert!(!bad_destination.exists());
    }

    #[test]
    fn cancelled_download_removes_partial_file_without_publishing_destination() {
        struct CancelAfterFirstRead<'a> {
            cancel: &'a AtomicBool,
            reads: u8,
        }
        impl Read for CancelAfterFirstRead<'_> {
            fn read(&mut self, buffer: &mut [u8]) -> std::io::Result<usize> {
                if self.reads == 0 {
                    self.reads = 1;
                    buffer[..3].copy_from_slice(b"abc");
                    return Ok(3);
                }
                self.cancel.store(true, AtomicOrdering::Release);
                Err(std::io::Error::new(
                    std::io::ErrorKind::Interrupted,
                    "synthetic user cancellation",
                ))
            }
        }

        let root = tempfile_dir();
        let destination = root.path().join(WINDOWS_X64_ASSET);
        let candidate = ReleaseCandidate {
            tag: "dino-v0.2.0-beta.10".into(),
            version: BetaVersion::parse_release_tag("dino-v0.2.0-beta.10").unwrap(),
            title: "DinoPatch beta".into(),
            changelog: String::new(),
            published_at: String::new(),
            asset_name: WINDOWS_X64_ASSET.into(),
            download_url: format!("{RELEASES_BASE}/releases/download/dino-v0.2.0-beta.10/{WINDOWS_X64_ASSET}"),
            sha256: "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad".into(),
        };
        let cancel = AtomicBool::new(false);
        let mut reader = CancelAfterFirstRead { cancel: &cancel, reads: 0 };
        let mut progress = Vec::new();
        let result = verified_download(
            &candidate.sha256,
            MAX_MANAGER_DOWNLOAD_BYTES,
            &mut reader,
            Some(6),
            &destination,
            Some(&cancel),
            &mut |received, total| progress.push((received, total)),
        );

        assert_eq!(result.unwrap_err(), "다운로드가 취소되었습니다.");
        assert_eq!(progress, [(3, Some(6))], "one chunk was written before cancellation");
        assert!(!destination.exists());
        assert_eq!(fs::read_dir(root.path()).unwrap().count(), 0, "partial .part file is removed");
    }

    struct TempFile(std::path::PathBuf);
    impl TempFile {
        fn path(&self) -> &Path {
            &self.0
        }
    }
    impl Drop for TempFile {
        fn drop(&mut self) {
            let _ = std::fs::remove_file(&self.0);
        }
    }
    fn tempfile_path() -> TempFile {
        let path = std::env::temp_dir().join(format!(
            "dino-release-digest-{}-{}.tmp",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        TempFile(path)
    }

    struct TempDir(std::path::PathBuf);
    impl TempDir {
        fn path(&self) -> &Path {
            &self.0
        }
    }
    impl Drop for TempDir {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.0);
        }
    }
    fn tempfile_dir() -> TempDir {
        let path = std::env::temp_dir().join(format!(
            "dino-update-download-{}-{}",
            std::process::id(),
            SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_nanos()
        ));
        std::fs::create_dir(&path).unwrap();
        TempDir(path)
    }
}
