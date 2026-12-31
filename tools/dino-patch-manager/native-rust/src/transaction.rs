//! Native Rust installed-ASAR patch transaction.
//! This module is deliberately fail-closed. All changes target only an
//! explicitly selected local LilacAnime installation and its manager backup.

use crate::asar::{self, Archive};
use crate::patch_set::{self, PatchId, PatchRevision, PatchSelection, PatchSet};
use crate::patch03_registry::{
    self, ExternalResourceAction, ExternalResourceMutation, ModuleArtifact, ModuleEvidence,
    ModuleLedger, ModuleRegistry,
};
use crate::{fail, Result};
use chrono::Utc;
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::collections::{BTreeMap, BTreeSet};
use std::env;
use std::fs::{self, File, OpenOptions};
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
#[cfg(test)]
use std::sync::atomic::{AtomicBool, Ordering};

const MANIFEST: &str = include_str!("../../../../patches/patch03/manifest.json");
const INTEGRATED_JS: &[u8] = include_bytes!("../../../../src/integrated-search.js");
const KOREAN_SEARCH: &[u8] = include_bytes!("../../../../electron/dino-korean-search.cjs");
const PROVIDER_CATALOG_JOBS: &[u8] = include_bytes!("../../../../electron/provider-catalog-jobs.cjs");
const INTEGRATED_CSS: &[u8] = include_bytes!("../../../../src/integrated-search.css");
const PATCH_BRIDGE: &[u8] = include_bytes!("../../../../patches/patch03/patch03-bridge.js");
const SQLITE_SYNC: &[u8] = include_bytes!("../../../../src/dino-sqlite-sync.js");
const SQLITE_MAIN: &[u8] = include_bytes!("../../../../patches/patch03/dino-work-db.cjs");
const PATCH_VERSION: &str = "1.0.0";
#[cfg(test)]
static FAIL_NEXT_AFTER_ASAR_SWAP: AtomicBool = AtomicBool::new(false);
#[cfg(test)]
static FAIL_NEXT_AFTER_EXTERNAL_RECONCILE: AtomicBool = AtomicBool::new(false);
#[cfg(test)]
static FAIL_NEXT_AFTER_EXTERNAL_FILE_MUTATION: AtomicBool = AtomicBool::new(false);

#[cfg(test)]
fn inject_failure_after_next_asar_swap() {
    FAIL_NEXT_AFTER_ASAR_SWAP.store(true, Ordering::SeqCst);
}

#[cfg(test)]
fn inject_failure_after_next_external_reconcile() {
    FAIL_NEXT_AFTER_EXTERNAL_RECONCILE.store(true, Ordering::SeqCst);
}

#[cfg(test)]
fn inject_failure_after_next_external_file_mutation() {
    FAIL_NEXT_AFTER_EXTERNAL_FILE_MUTATION.store(true, Ordering::SeqCst);
}

#[cfg(test)]
fn fail_after_external_file_mutation_if_requested() -> Result<()> {
    if FAIL_NEXT_AFTER_EXTERNAL_FILE_MUTATION.swap(false, Ordering::SeqCst) {
        return Err(fail("검사 전용 외부 파일 부분 변경 직후 작업 중단 주입"));
    }
    Ok(())
}

#[derive(Clone, Debug)]
pub struct Status {
    pub status: String,
    pub version: String,
    pub reason: String,
    pub composition_id: Option<String>,
    pub revision_id: Option<String>,
    pub recovery_available: bool,
    pub manually_uninstalled: bool,
    pub compatibility: Vec<PatchCompatibility>,
    pub request_modules: Vec<RequestModuleStatus>,
    pub request_module_composition: bool,
    pub requested_module_ids: BTreeSet<String>,
}

#[derive(Clone, Debug)]
pub struct RequestModuleStatus {
    pub id: String,
    pub title: String,
    pub revision: u32,
    pub status: &'static str,
    pub reason: String,
    pub target: String,
    pub purpose: String,
    pub discovery_reference: String,
    pub changed_files: Vec<String>,
    pub dependencies: Vec<String>,
    pub conflicts: Vec<String>,
    pub official_resolution_criteria: Vec<String>,
    pub applied_in_ledger: bool,
}

#[derive(Clone, Debug)]
pub struct PatchCompatibility {
    pub composition_id: String,
    pub state: String,
    pub reason: String,
    pub changed_files: Vec<String>,
}

#[derive(Clone, Debug)]
struct GeneratedPatchPlan {
    version: String,
    original_sha256: String,
    revision_id: String,
    changes: BTreeMap<String, Vec<u8>>,
    removals: BTreeSet<String>,
    changed_file_hashes: BTreeMap<String, String>,
    module_ledger: Option<Value>,
    source_module_ledger: Option<Value>,
    module_file_paths: BTreeSet<String>,
    excluded_module_ids: Vec<String>,
    external_mutations: Vec<ExternalResourceMutation>,
    /// Planned unpacked resources remain separate from the installed-ASAR
    /// ledger until the mixed-file journal and recovery path can commit them
    /// atomically. Normal installed transactions leave this empty.
    external_resources: ExternalResourcePlan,
}

/// In-memory plan for a noninstallable developer ASAR preview composed through
/// the same registered-module transaction path used by the manager.
pub(crate) struct RegisteredPreviewPlan {
    pub(crate) version: String,
    pub(crate) original_sha256: String,
    pub(crate) revision_id: String,
    pub(crate) module_manifest_sha256: String,
    pub(crate) changes: BTreeMap<String, Vec<u8>>,
    pub(crate) removals: BTreeSet<String>,
    pub(crate) changed_file_hashes: BTreeMap<String, String>,
    pub(crate) excluded_module_ids: Vec<String>,
}

const EXTERNAL_RESOURCE_ROOT: &str = "resources/app.asar.unpacked";
const MAX_EXTERNAL_RESOURCE_BYTES: usize = 24 * 1024 * 1024;

impl ExternalResourceAction {
    fn code(self) -> &'static str {
        match self {
            Self::Add => "ADD",
            Self::Replace => "REPLACE",
            Self::Remove => "REMOVE",
        }
    }
}

/// A request is relative to app.asar.unpacked. Add requires an absent target;
/// replace/remove require an exact source SHA so a changed upstream file is
/// rejected before any transaction can stage it.
/// Persistable per-file facts. This is intentionally a sibling of the legacy
/// Patch 03 ASAR module ledger: it does not reinterpret or rewrite that schema.
#[derive(Clone, Debug, PartialEq, Eq)]
struct ExternalResourceLedgerEntry {
    relative_path: String,
    action: ExternalResourceAction,
    original_sha256: Option<String>,
    result_sha256: Option<String>,
    backup_relative_path: Option<String>,
}

#[derive(Clone, Debug, Default, PartialEq, Eq)]
struct ExternalResourcePlan {
    root_relative_path: String,
    entries: Vec<ExternalResourceLedgerEntry>,
    /// Replacement bytes are held only in the generated plan and are not
    /// written until a future mixed ASAR/resource journal owns the commit.
    replacements: BTreeMap<String, Vec<u8>>,
    plan_sha256: String,
}

impl ExternalResourcePlan {
    fn ledger_json(&self) -> Value {
        json!({
            "namespace": "dino-patch03-external-resources-v1",
            "schemaVersion": 1,
            "rootRelativePath": self.root_relative_path,
            "planSha256": self.plan_sha256,
            "files": self.entries.iter().map(|entry| json!({
                "path": entry.relative_path,
                "action": entry.action.code(),
                "originalSha256": entry.original_sha256,
                "resultSha256": entry.result_sha256,
                "backupRelativePath": entry.backup_relative_path,
            })).collect::<Vec<_>>(),
        })
    }
}

const DYNAMIC_STATE_SCHEMA: u64 = 2;
const STRUCTURAL_ENGINE: &str = "structural-anchors-v1";
const PATCH_RUNTIME_MARKERS: &[&str] = &[
    "src/integrated-search.js", "src/integrated-search.css", "src/patch03-bridge.js",
    "src/dino-sqlite-sync.js", "electron/dino-work-db.cjs", "electron/dino-korean-search.cjs",
    "electron/provider-catalog-jobs.cjs",
    "electron/adult-catalog-metadata.cjs", "src/adult-catalog.css", "src/dino-settings.js",
];

fn has_patch_runtime_markers(archive: &Archive) -> bool {
    PATCH_RUNTIME_MARKERS.iter().any(|path| archive.contains(path))
}

impl Status {
    pub fn new(status: &str, version: &str, reason: impl Into<String>) -> Self {
        Self {
            status: status.into(),
            version: version.into(),
            reason: reason.into(),
            composition_id: None,
            revision_id: None,
            recovery_available: false,
            manually_uninstalled: false,
            compatibility: Vec::new(),
            request_modules: Vec::new(),
            request_module_composition: false,
            requested_module_ids: BTreeSet::new(),
        }
    }

    fn with_composition(mut self, set: PatchSet) -> Self {
        self.composition_id = Some(set.id());
        self
    }

    fn with_revision(mut self, revision: PatchRevision) -> Self {
        self.revision_id = Some(revision.id.to_owned());
        self
    }

    fn with_revision_id(mut self, revision_id: String) -> Self {
        self.revision_id = Some(revision_id);
        self
    }

    fn with_compatibility(mut self, compatibility: Vec<PatchCompatibility>) -> Self {
        self.compatibility = compatibility;
        self
    }

    fn with_request_modules(
        mut self,
        modules: Vec<RequestModuleStatus>,
        active: bool,
        selected_ids: BTreeSet<String>,
    ) -> Self {
        self.request_modules = modules;
        self.request_module_composition = active;
        self.requested_module_ids = selected_ids;
        self
    }
}

// Compatibility is evaluated from the actual ASAR structure and exact,
// unique insertion anchors. No registration of a release version is needed.
// The package identity and every original required module must be readable.
pub fn installed_root(input: &Path) -> Result<PathBuf> {
    asar::dir_only(input)?;
    let root = fs::canonicalize(input)?;
    asar::dir_only(&root)?;
    asar::file_only(&root.join("LilacAnime.exe"))?;
    asar::dir_only(&root.join("resources"))?;
    asar::file_only(&root.join("resources").join("app.asar"))?;
    #[cfg(windows)]
    {
        // No UNC/network-path or redirected installations.
        let normalized=root.to_string_lossy();
        if normalized.starts_with(r"\\?\UNC\") ||
            (normalized.starts_with(r"\\") && !normalized.starts_with(r"\\?\")) {
            return Err(fail("네트워크 설치 경로는 지원하지 않습니다."));
        }
    }
    Ok(root)
}

#[cfg(feature = "isolated-validation-candidates")]
fn candidate_root_is_within_evidence(root: &Path, evidence_root: &Path) -> bool {
    root != evidence_root && root.starts_with(evidence_root)
}

#[cfg(feature = "isolated-validation-candidates")]
fn assert_isolated_candidate_write_root(root: &Path) -> Result<()> {
    let evidence_path = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../validation-evidence");
    // Reject a redirected evidence directory before resolving the selected app path.
    asar::dir_only(&evidence_path)?;
    let evidence_root = fs::canonicalize(evidence_path)?;
    let root = fs::canonicalize(root)?;
    if !candidate_root_is_within_evidence(&root, &evidence_root) {
        return Err(fail(
            "격리 검증 후보는 저장소 validation-evidence 아래의 테스트 설치본에만 적용할 수 있습니다.",
        ));
    }
    Ok(())
}

#[cfg(feature = "isolated-validation-candidates")]
fn assert_isolated_candidate_profile() -> Result<()> {
    let evidence_path = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../validation-evidence");
    asar::dir_only(&evidence_path)?;
    let evidence_root = fs::canonicalize(evidence_path)?;
    let appdata = env::var_os("APPDATA")
        .map(PathBuf::from)
        .ok_or_else(|| fail("격리 Patch 03 검증에는 APPDATA 테스트 프로필이 필요합니다."))?;
    asar::dir_only(&appdata)?;
    let appdata = fs::canonicalize(appdata)?;
    if !candidate_root_is_within_evidence(&appdata, &evidence_root) {
        return Err(fail(
            "격리 Patch 03 검증 프로필은 저장소 validation-evidence 아래에 있어야 합니다.",
        ));
    }
    Ok(())
}

fn appdata() -> Result<PathBuf> {
    let base = env::var_os("APPDATA").ok_or_else(||fail("APPDATA 사용자 데이터 경로가 없습니다."))?;
    let p=PathBuf::from(base);
    asar::dir_only(&p)?;
    Ok(fs::canonicalize(p)?)
}

pub fn state_root(root: &Path) -> Result<PathBuf> {
    let mut normalized = root.to_string_lossy().into_owned();
    #[cfg(windows)]
    { normalized=normalized.to_lowercase().replace('/', "\\"); }
    #[cfg(not(windows))]
    { let _=&mut normalized; }
    let hash=format!("{:x}", Sha256::digest(normalized.as_bytes()));
    Ok(appdata()?.join("DinoPatchManager").join("installed-asar").join(&hash[..24]))
}

pub fn sha(path: &Path) -> Result<String> {
    let meta=asar::file_only(path)?;
    if meta.len()>asar::MAX_ASAR_BYTES { return Err(fail("SHA-256 검사 파일이 제한 크기를 초과했습니다.")); }
    let mut input=File::open(path)?;
    let mut hash=Sha256::new();
    let mut buffer=[0u8;1024*1024];
    let mut count=0u64;
    loop {
        let n=input.read(&mut buffer)?;
        if n==0 { break; }
        count+=n as u64;
        if count>asar::MAX_ASAR_BYTES {return Err(fail("SHA 검증 중 파일 크기가 초과됐습니다."));}
        hash.update(&buffer[..n]);
    }
    let after=asar::file_only(path)?;
    if count!=meta.len() || count!=after.len() || meta.modified().ok()!=after.modified().ok() {
        return Err(fail("검사 중 파일이 변경되었습니다."));
    }
    Ok(format!("{:X}",hash.finalize()))
}

pub fn verify_identity(archive:&Archive,version:&str)->Result<()> {
    if archive.version()?!=version { return Err(fail("검사 중 설치본 버전이 바뀌었습니다.")); }
    for filename in ["src/app.js","src/index.html","electron/main.cjs",
                     "electron/preload.cjs","src/player.js"] {
        let content=archive.read(filename)?;
        if content.is_empty() || content.len()>24*1024*1024 {
            return Err(fail(format!("필수 원본 파일 크기가 비정상적입니다: {filename}")));
        }
        // Refuse mixed newline source. Exact anchors are separately checked
        // before writing, even when the upstream version is not registered.
        let crlf=content.windows(2).filter(|w|*w==b"\r\n").count();
        let lf=content.iter().filter(|&&b|b==b'\n').count();
        if crlf!=0 && crlf!=lf {
            return Err(fail(format!("원본 파일에 혼합된 줄바꿈이 있습니다: {filename}")));
        }
    }
    Ok(())
}

fn base_manifest()->Result<Value>{
    let manifest:Value=serde_json::from_str(MANIFEST)?;
    if manifest.get("patchVersion").and_then(Value::as_str)!=Some(PATCH_VERSION){
        return Err(fail("패치 manifest 버전이 Rust 엔진과 다릅니다."));
    }
    Ok(manifest)
}

fn profile_compatible(archive:&Archive,entries:&[Value])->Result<bool>{
    for item in entries {
        let filename=item["file"].as_str().ok_or_else(||fail("연결 프로필 파일명 누락"))?;
        if !matches!(filename,"src/app.js"|"src/index.html") {
            return Err(fail("허가되지 않은 연결 프로필 파일명입니다."));
        }
        let before=item["before"].as_str().ok_or_else(||fail("연결 프로필 기준 누락"))?;
        if before.is_empty(){return Ok(false);}
        let original=archive.read(filename)?;
        let crlf=original.windows(2).filter(|w|*w==b"\r\n").count();
        let lf=original.iter().filter(|&&v|v==b'\n').count();
        let pattern=if crlf!=0 && crlf==lf {before.replace('\n',"\r\n")}else{before.to_string()};
        if original.windows(pattern.len()).filter(|v|*v==pattern.as_bytes()).count()!=1 {
            return Ok(false);
        }
    }
    Ok(true)
}

fn select_unique_profile<'a>(archive:&Archive,profiles:&'a [Vec<Value>])->Result<&'a Vec<Value>>{
    let mut selected:Option<&Vec<Value>>=None;
    for profile in profiles {
        if !profile_compatible(archive,profile)? { continue; }
        if let Some(previous)=selected {
            if previous!=profile {
                return Err(fail("여러 구조 연결 프로필이 동시에 일치합니다. 모호한 설치본은 적용하지 않습니다."));
            }
        } else {
            selected=Some(profile);
        }
    }
    selected.ok_or_else(||fail("현재 설치본에 맞는 패치 연결 프로필이 없습니다."))
}

fn select_manifest(archive:&Archive)->Result<Value>{
    let mut manifest=base_manifest()?;
    let base=manifest["connections"].as_array()
        .ok_or_else(||fail("기본 연결 프로필을 찾지 못했습니다."))?;
    if base.len()!=5 {return Err(fail("기본 연결 프로필 수가 잘못됐습니다."));}
    let mut profiles=vec![base.clone()];
    let candidates=manifest["additionalOfficialSources"].as_array()
        .ok_or_else(||fail("추가 연결 프로필을 찾지 못했습니다."))?.clone();
    for item in candidates {
        let Some(entries)=item["connections"].as_array() else {continue;};
        if entries.len()==5 { profiles.push(entries.clone()); }
    }
    manifest["connections"]=Value::Array(select_unique_profile(archive,&profiles)?.clone());
    Ok(manifest)
}

fn replace_one(input:Vec<u8>,before:&[u8],after:&[u8],name:&str)->Result<Vec<u8>> {
    if before.is_empty() {return Err(fail("빈 패치 연결 기준은 허용하지 않습니다."));}
    let hits=input.windows(before.len()).filter(|window| *window==before).count();
    if hits!=1 {return Err(fail(format!("공식 연결 지점이 정확히 하나가 아닙니다 ({name}, {hits}개).")));}
    let at=input.windows(before.len()).position(|window| window==before).unwrap();
    let mut out=Vec::with_capacity(input.len()-before.len()+after.len());
    out.extend_from_slice(&input[..at]);
    out.extend_from_slice(after);
    out.extend_from_slice(&input[at+before.len()..]);
    Ok(out)
}

pub fn replacements(archive:&Archive, version:&str)->Result<BTreeMap<String,Vec<u8>>> {
    verify_identity(archive,version)?;
    let manifest=select_manifest(archive)?;
    let connections=manifest["connections"].as_array()
        .ok_or_else(||fail("manifest 연결 목록이 없습니다."))?;
    if connections.len()!=5 { return Err(fail("manifest의 기존 연결 수가 5개가 아닙니다.")); }
    // Additive bridges are generated from a structural connection profile.
    // Every source anchor must match exactly once before any ASAR write.
    let optional=manifest["optionalConnections"].as_array()
        .ok_or_else(||fail("SQLite 연결 목록이 없습니다."))?;
    if optional.len()!=2{return Err(fail("SQLite 연결 수가 2개가 아닙니다."));}
    let mut changes=BTreeMap::new();
    for path in ["src/app.js","src/index.html","electron/main.cjs","electron/preload.cjs"] {
        changes.insert(path.into(),archive.read(path)?);
    }
    let mut connection_count=BTreeMap::new();
    for item in connections.iter().chain(optional.iter()) {
        let path=item["file"].as_str().ok_or_else(||fail("manifest 연결 경로가 없습니다."))?;
        if !matches!(path,"src/app.js"|"src/index.html"|"electron/main.cjs"|"electron/preload.cjs") {
            return Err(fail("허가되지 않은 원본 파일 변경입니다."));
        }
        *connection_count.entry(path).or_insert(0usize)+=1;
        let before=item["before"].as_str().ok_or_else(||fail("manifest before 정보가 없습니다."))?;
        let after=item["after"].as_str().ok_or_else(||fail("manifest after 정보가 없습니다."))?;
        let current=changes.remove(path).ok_or_else(||fail("원본 연결 대상이 없습니다."))?;
        let crlf=current.windows(2).filter(|w|*w==b"\r\n").count();
        let lf=current.iter().filter(|&&x|x==b'\n').count();
        let (before,after) = if crlf>0 && crlf==lf {
            (before.replace('\n',"\r\n"),after.replace('\n',"\r\n"))
        } else {(before.to_owned(),after.to_owned())};
        let modified=replace_one(current,before.as_bytes(),after.as_bytes(),
            item["description"].as_str().unwrap_or("connection"))?;
        changes.insert(path.into(),modified);
    }
    if connection_count.get("src/app.js")!=Some(&1)
        || connection_count.get("src/index.html")!=Some(&4)
        || connection_count.get("electron/main.cjs")!=Some(&1)
        || connection_count.get("electron/preload.cjs")!=Some(&1)
        || connection_count.len()!=4 {
        return Err(fail("manifest의 공식 연결 대상 개수가 잘못됐습니다."));
    }
    for (path,data) in [
        ("src/integrated-search.js",INTEGRATED_JS),
        ("electron/dino-korean-search.cjs",KOREAN_SEARCH),
        ("electron/provider-catalog-jobs.cjs",PROVIDER_CATALOG_JOBS),
        ("src/integrated-search.css",INTEGRATED_CSS),
        ("src/patch03-bridge.js",PATCH_BRIDGE),
        ("src/dino-sqlite-sync.js",SQLITE_SYNC),
        ("electron/dino-work-db.cjs",SQLITE_MAIN),
    ] {
        if archive.contains(path) {return Err(fail(format!("이미 ASAR에 패치 파일이 있습니다: {path}")));}
        let entry=manifest["runtimeModules"].as_array().ok_or_else(||fail("패치 파일 목록이 없습니다."))?
            .iter().find(|x|x["destination"]==path).ok_or_else(||fail(format!("패치 모듈 manifest 누락: {path}")))?;
        let expected=entry["sha256"].as_str().ok_or_else(||fail("패치 모듈 SHA-256이 없습니다."))?;
        let got=format!("{:X}",Sha256::digest(data));
        if got!=expected.to_uppercase(){return Err(fail(format!("패치 모듈 SHA-256 불일치: {path}")));}
        changes.insert(path.into(),data.to_vec());
    }
    for p in ["src/app.js","src/index.html","electron/main.cjs","electron/preload.cjs"] {
        if changes[p]==archive.read(p)? { return Err(fail("원본 연결 파일이 수정되지 않았습니다.")); }
    }
    Ok(changes)
}

fn version_slot(version:&str)->String{
    format!("{:x}",Sha256::digest(version.as_bytes()))[..24].to_owned()
}
fn state_filename(version:&str)->String{
    format!("state-{}.json",version_slot(version))
}
fn backup_filename(version:&str)->String{
    format!("original-{}.asar",version_slot(version))
}
fn generation_slot(version: &str, original_sha256: &str) -> String {
    let mut hasher = Sha256::new();
    hasher.update(version.as_bytes());
    hasher.update(b"\0");
    hasher.update(original_sha256.to_ascii_uppercase().as_bytes());
    format!("{:x}", hasher.finalize())[..24].to_owned()
}
fn generation_state_filename(version: &str, original_sha256: &str) -> String {
    format!("state-{}-{}.json", version_slot(version), &generation_slot(version, original_sha256)[..16])
}
fn generation_backup_filename(version: &str, original_sha256: &str) -> String {
    format!("original-{}-{}.asar", version_slot(version), &generation_slot(version, original_sha256)[..16])
}

fn is_dynamic_record(state: &Value) -> bool {
    state["schemaVersion"].as_u64() == Some(DYNAMIC_STATE_SCHEMA)
        && state["compatibilityEngine"].as_str() == Some(STRUCTURAL_ENGINE)
}

fn dynamic_record_composition(state: &Value) -> Result<PatchSet> {
    if !is_dynamic_record(state) || state["patchVersion"] != PATCH_VERSION {
        return Err(fail("구조 검증 상태 기록의 엔진 버전을 확인할 수 없습니다."));
    }
    if state["version"].as_str().is_none_or(|value| value.is_empty() || value.len() > 48) {
        return Err(fail("구조 검증 상태 기록의 앱 버전이 올바르지 않습니다."));
    }
    let set = PatchSet::parse_id(state["compositionId"].as_str()
        .ok_or_else(|| fail("구조 검증 상태 기록의 조합이 없습니다."))?).map_err(fail)?;
    let original = state["originalSha256"].as_str().ok_or_else(|| fail("구조 검증 원본 SHA-256이 없습니다."))?;
    let patched = state["patchedSha256"].as_str().ok_or_else(|| fail("구조 검증 결과 SHA-256이 없습니다."))?;
    let source_generation = state["sourceGenerationSha256"].as_str().ok_or_else(|| fail("원본 세대 지문이 없습니다."))?;
    if !valid_sha256(original) || !valid_sha256(patched) || !valid_sha256(source_generation)
        || !original.eq_ignore_ascii_case(source_generation)
        || original.eq_ignore_ascii_case(patched)
        || !matches!(state["status"].as_str(), Some("APPLIED" | "UNPATCHED")) {
        return Err(fail("구조 검증 상태 기록의 상태 또는 SHA-256이 올바르지 않습니다."));
    }
    let files = dynamic_changed_file_hashes(state)?;
    let module_paths = dynamic_module_file_paths(state)?;
    let mut allowed = [
        "src/app.js", "src/index.html", "electron/main.cjs", "electron/preload.cjs",
        "electron/anilist-client.cjs", "electron/adult-catalog-metadata.cjs",
        "electron/dino-korean-search.cjs", "electron/provider-catalog-jobs.cjs",
        "src/integrated-search.js", "src/integrated-search.css",
        "src/adult-catalog.css", "src/patch03-bridge.js", "src/dino-sqlite-sync.js",
        "src/dino-settings.js",
        "electron/dino-work-db.cjs",
    ].into_iter().collect::<BTreeSet<_>>();
    if set.contains(PatchId::IntegratedSearchProviderSwitch) {
        allowed.insert("src/detail-playback-info.js");
    }
    if files.keys().any(|path| !allowed.contains(path.as_str()) && !module_paths.contains(path)) {
        return Err(fail("구조 검증 기록에 패치 허용 범위 밖의 파일이 있습니다."));
    }
    let module_ledger = module_ledger_from_state(state)?;
    let removed = dynamic_removed_files(state)?;
    let officially_solved = dynamic_officially_solved_modules(state)?;
    if set.contains(PatchId::DoubleSpeedBuffering)
        && module_ledger.is_none()
        && officially_solved.is_empty()
    {
        return Err(fail("새 Patch 03 구조 기록에 모듈 ledger 또는 공식 해결 제외 기록이 없습니다."));
    }
    if removed.iter().any(|path| !files.contains_key(path)) {
        return Err(fail("구조 검증 삭제 파일과 변경 지문 목록이 일치하지 않습니다."));
    }
    if module_ledger.as_ref().is_some_and(|ledger|
        officially_solved.iter().any(|id| ledger.records.contains_key(id))) {
        return Err(fail("실행 중인 요청 모듈과 공식 해결 모듈 기록이 겹칩니다."));
    }
    let expected_id = dynamic_revision_id_from_state(state)?;
    if state["revisionId"].as_str() != Some(expected_id.as_str()) {
        return Err(fail("구조 검증 개정판 ID와 원본·변경 파일 지문이 일치하지 않습니다."));
    }
    Ok(set)
}

fn dynamic_revision_id_from_state(state: &Value) -> Result<String> {
    let version = state["version"].as_str().ok_or_else(|| fail("구조 검증 상태 기록의 앱 버전이 없습니다."))?;
    let original = state["originalSha256"].as_str().ok_or_else(|| fail("구조 검증 원본 SHA-256이 없습니다."))?;
    let set = PatchSet::parse_id(state["compositionId"].as_str()
        .ok_or_else(|| fail("구조 검증 상태 기록의 조합이 없습니다."))?).map_err(fail)?;
    let files = dynamic_changed_file_hashes(state)?;
    let modules = module_ledger_from_state(state)?;
    let source_modules = source_module_ledger_from_state(state)?;
    let solved = dynamic_officially_solved_modules(state)?;
    let base = structural_revision_id(
        set, version, original, &files, modules.as_ref(), source_modules.as_ref(), &solved,
    );
    let external = external_plan_from_state(Some(state))?;
    Ok(if external.entries.is_empty() { base } else { mixed_plan_revision_id(&base, &external) })
}

fn refresh_dynamic_revision_id(state: &mut Value) -> Result<()> {
    if is_dynamic_record(state) {
        state["revisionId"] = json!(dynamic_revision_id_from_state(state)?);
    }
    Ok(())
}

fn recorded_composition(state: &Value) -> Result<Option<PatchSet>> {
    let Some(value) = state.get("compositionId") else {
        if state.get("revisionId").is_some() || state.get("revisionNumber").is_some() {
            return Err(fail("개정판 기록에 패치 조합 ID가 없습니다."));
        }
        return Ok(None);
    };
    let id = value.as_str().ok_or_else(|| fail("패치 조합 ID 형식이 올바르지 않습니다."))?;
    let set = PatchSet::parse_id(id).map_err(fail)?;
    if state["patchVersion"] != PATCH_VERSION {
        return Err(fail("기록된 패치 조합의 패치 버전이 현재 관리자와 다릅니다."));
    }
    if is_dynamic_record(state) {
        let dynamic = dynamic_record_composition(state)?;
        if dynamic != set { return Err(fail("구조 검증 기록의 조합 ID가 일치하지 않습니다.")); }
        return Ok(Some(set));
    }
    recorded_revision(state, set)?;
    Ok(Some(set))
}

fn recorded_revision(state: &Value, set: PatchSet) -> Result<PatchRevision> {
    let revision_id = match state.get("revisionId") {
        Some(Value::String(id)) => Some(id.as_str()),
        None => None,
        Some(_) => return Err(fail("패치 개정판 ID 형식이 올바르지 않습니다.")),
    };
    let app_version = state["version"]
        .as_str()
        .ok_or_else(|| fail("패치 기록의 LilacAnime 버전이 없습니다."))?;
    let original_sha = state["originalSha256"]
        .as_str()
        .ok_or_else(|| fail("패치 기록의 원본 지문이 없습니다."))?;
    let result_sha = state["patchedSha256"]
        .as_str()
        .ok_or_else(|| fail("패치 기록의 결과 지문이 없습니다."))?;
    let revision = patch_set::resolve_registered_revision(
        set,
        revision_id,
        app_version,
        original_sha,
        result_sha,
    )
    .ok_or_else(|| fail("패치 기록의 개정판 또는 결과 지문이 등록된 결과와 일치하지 않습니다."))?;
    match state.get("revisionNumber") {
        Some(Value::Number(number))
            if revision_id.is_some()
                && number.as_u64() == Some(u64::from(revision.number)) => {}
        Some(_) => return Err(fail("패치 기록의 개정판 번호와 ID가 일치하지 않습니다.")),
        None if revision_id.is_some() => {
            return Err(fail("새 개정판 기록에 개정판 번호가 없습니다."))
        }
        None => {}
    }
    Ok(revision)
}

fn state_composition(state: &Value) -> Result<PatchSet> {
    Ok(recorded_composition(state)?.unwrap_or(PatchSet::parse_id("01").map_err(fail)?))
}

fn valid_sha256(value: &str) -> bool {
    value.len() == 64 && value.bytes().all(|byte| byte.is_ascii_hexdigit())
}

fn validate_external_relative_path(relative_path: &str) -> Result<Vec<&str>> {
    if relative_path.is_empty() || relative_path.len() > 1024
        || relative_path.contains(['\\', ':', '\0'])
        || relative_path.chars().any(char::is_control)
    {
        return Err(fail("외부 리소스 경로가 허용 형식이 아닙니다."));
    }
    let components = relative_path.split('/').collect::<Vec<_>>();
    if components.is_empty() || components.iter().any(|component| {
        component.is_empty() || *component == "." || *component == ".."
            || component.ends_with(['.', ' '])
            || component.contains(['<', '>', '"', '|', '?', '*'])
            || component.len() > 240
    }) {
        return Err(fail("외부 리소스 경로에 비어 있거나 안전하지 않은 구성 요소가 있습니다."));
    }
    for component in &components {
        let device_base = component.split('.').next().unwrap_or_default().to_ascii_uppercase();
        if matches!(device_base.as_str(), "CON" | "PRN" | "AUX" | "NUL")
            || ["COM", "LPT"].iter().any(|prefix| {
                device_base.strip_prefix(*prefix).is_some_and(|suffix| {
                    suffix.len() == 1 && matches!(suffix.as_bytes()[0], b'1'..=b'9')
                })
            })
        {
            return Err(fail("외부 리소스 경로에 Windows 예약 이름이 있습니다."));
        }
    }
    Ok(components)
}

fn metadata_is_reparse(metadata: &fs::Metadata) -> bool {
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        metadata.file_type().is_symlink() || (metadata.file_attributes() & 0x400) != 0
    }
    #[cfg(not(windows))]
    {
        metadata.file_type().is_symlink()
    }
}

fn external_resource_target(root: &Path, relative_path: &str) -> Result<(PathBuf, bool)> {
    let components = validate_external_relative_path(relative_path)?;
    asar::dir_only(root)?;
    let canonical_install = fs::canonicalize(root)?;
    let resources = canonical_install.join("resources");
    asar::dir_only(&resources)?;
    let unpacked = resources.join("app.asar.unpacked");
    asar::dir_only(&unpacked)?;
    let canonical_unpacked = fs::canonicalize(&unpacked)?;
    if !canonical_unpacked.starts_with(&canonical_install) {
        return Err(fail("app.asar.unpacked 경로가 설치 폴더 밖을 가리킵니다."));
    }

    let mut target = canonical_unpacked.clone();
    let mut exists = false;
    for (index, component) in components.iter().enumerate() {
        target.push(*component);
        let final_component = index + 1 == components.len();
        match fs::symlink_metadata(&target) {
            Ok(metadata) => {
                if metadata_is_reparse(&metadata) {
                    return Err(fail(format!("외부 리소스 경로에 링크 또는 reparse point가 있습니다: {relative_path}")));
                }
                if final_component {
                    if !metadata.is_file() {
                        return Err(fail(format!("외부 리소스 대상이 일반 파일이 아닙니다: {relative_path}")));
                    }
                    exists = true;
                } else if !metadata.is_dir() {
                    return Err(fail(format!("외부 리소스의 부모 경로가 폴더가 아닙니다: {relative_path}")));
                }
            }
            Err(error) if error.kind() == std::io::ErrorKind::NotFound && final_component => {}
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
                return Err(fail(format!("외부 리소스의 부모 폴더가 없습니다: {relative_path}")));
            }
            Err(error) => return Err(fail(format!("외부 리소스 경로를 확인하지 못했습니다: {error}"))),
        }
    }

    let parent = target.parent().ok_or_else(|| fail("외부 리소스 부모 경로가 없습니다."))?;
    let canonical_parent = fs::canonicalize(parent)?;
    if !canonical_parent.starts_with(&canonical_unpacked) {
        return Err(fail("외부 리소스 대상이 허용된 unpacked 폴더 밖을 가리킵니다."));
    }
    if exists {
        let canonical_target = fs::canonicalize(&target)?;
        if !canonical_target.starts_with(&canonical_unpacked) {
            return Err(fail("외부 리소스 파일이 허용된 unpacked 폴더 밖을 가리킵니다."));
        }
        target = canonical_target;
    }
    Ok((target, exists))
}

fn external_resource_sha256(path: &Path) -> Result<String> {
    let metadata = asar::file_only(path)?;
    if metadata.len() > MAX_EXTERNAL_RESOURCE_BYTES as u64 {
        return Err(fail("외부 리소스가 파일 크기 제한을 초과했습니다."));
    }
    sha(path)
}

fn external_backup_relative_path(relative_path: &str, original_sha256: &str) -> String {
    let path_hash = format!("{:X}", Sha256::digest(relative_path.as_bytes()));
    format!("external-files/{}-{}.bak", &path_hash[..24], original_sha256)
}

fn prepare_external_resource_plan(
    root: &Path,
    mutations: &[ExternalResourceMutation],
) -> Result<ExternalResourcePlan> {
    prepare_external_resource_plan_with_previous(root, mutations, None)
}

fn prepare_external_resource_plan_with_previous(
    root: &Path,
    mutations: &[ExternalResourceMutation],
    previous_state: Option<&Value>,
) -> Result<ExternalResourcePlan> {
    let mut plan = ExternalResourcePlan {
        root_relative_path: EXTERNAL_RESOURCE_ROOT.into(),
        ..ExternalResourcePlan::default()
    };
    let previous = external_plan_from_state(previous_state)?;
    let previous_by_path = previous.entries.iter()
        .map(|entry| (entry.relative_path.as_str(), entry))
        .collect::<BTreeMap<_, _>>();
    let mut seen_paths = BTreeSet::new();
    for mutation in mutations {
        let components = validate_external_relative_path(&mutation.relative_path)?;
        let relative_path = components.join("/");
        let collision_key = relative_path.to_lowercase();
        if !seen_paths.insert(collision_key) {
            return Err(fail(format!("외부 리소스 대상이 중복되거나 대소문자만 다릅니다: {relative_path}")));
        }
        let (target, exists) = external_resource_target(root, &relative_path)?;
        let current_sha256 = if exists {
            let metadata = asar::file_only(&target)?;
            if metadata.len() > MAX_EXTERNAL_RESOURCE_BYTES as u64 {
                return Err(fail(format!("외부 리소스가 계획 크기 제한을 초과했습니다: {relative_path}")));
            }
            Some(external_resource_sha256(&target)?)
        } else {
            None
        };
        let previous_entry = previous_by_path.get(relative_path.as_str()).copied();
        if let Some(previous_entry) = previous_entry {
            if current_sha256.as_deref() != previous_entry.result_sha256.as_deref() {
                return Err(fail(format!("외부 리소스가 이전 적용 ledger와 달라 모듈 전환을 거부했습니다: {relative_path}")));
            }
        }
        let original_sha256 = previous_entry
            .map(|entry| entry.original_sha256.clone())
            .unwrap_or(current_sha256);
        match mutation.action {
            ExternalResourceAction::Add => {
                if mutation.expected_original_sha256.is_some() || original_sha256.is_some() || mutation.replacement.is_none() {
                    return Err(fail(format!("새 외부 리소스의 원본 상태가 추가 조건과 다릅니다: {relative_path}")));
                }
            }
            ExternalResourceAction::Replace | ExternalResourceAction::Remove => {
                let expected = mutation.expected_original_sha256.as_deref()
                    .filter(|value| valid_sha256(value))
                    .ok_or_else(|| fail(format!("외부 리소스 원본 SHA-256이 없거나 잘못됐습니다: {relative_path}")))?;
                if original_sha256.as_deref().is_none_or(|actual| !actual.eq_ignore_ascii_case(expected)) {
                    return Err(fail(format!("외부 리소스 원본이 예상 SHA-256과 다릅니다: {relative_path}")));
                }
                if (mutation.action == ExternalResourceAction::Replace) != mutation.replacement.is_some() {
                    return Err(fail(format!("외부 리소스 변경 내용과 작업 유형이 맞지 않습니다: {relative_path}")));
                }
            }
        }
        if mutation.replacement.as_ref().is_some_and(|bytes| bytes.len() > MAX_EXTERNAL_RESOURCE_BYTES) {
            return Err(fail(format!("외부 리소스 변경 내용이 계획 크기 제한을 초과했습니다: {relative_path}")));
        }
        let result_sha256 = mutation.replacement.as_ref()
            .map(|bytes| format!("{:X}", Sha256::digest(bytes)));
        let backup_relative_path = original_sha256.as_deref()
            .map(|digest| external_backup_relative_path(&relative_path, digest));
        if let Some(bytes) = &mutation.replacement {
            plan.replacements.insert(relative_path.clone(), bytes.clone());
        }
        plan.entries.push(ExternalResourceLedgerEntry {
            relative_path,
            action: mutation.action,
            original_sha256,
            result_sha256,
            backup_relative_path,
        });
    }
    plan.entries.sort_by(|left, right| left.relative_path.cmp(&right.relative_path));
    let mut digest = Sha256::new();
    digest.update(b"dino-patch03-external-resource-plan-v1\0");
    digest.update(EXTERNAL_RESOURCE_ROOT.as_bytes());
    for entry in &plan.entries {
        digest.update(entry.relative_path.as_bytes());
        digest.update([0]);
        digest.update(entry.action.code().as_bytes());
        digest.update([0]);
        digest.update(entry.original_sha256.as_deref().unwrap_or("-").as_bytes());
        digest.update([0]);
        digest.update(entry.result_sha256.as_deref().unwrap_or("-").as_bytes());
        digest.update([0xFF]);
    }
    plan.plan_sha256 = format!("{:X}", digest.finalize());
    Ok(plan)
}

fn attach_external_resource_plan(
    plan: &mut GeneratedPatchPlan,
    resources: ExternalResourcePlan,
) -> Result<()> {
    if !plan.external_resources.entries.is_empty() {
        return Err(fail("ASAR 패치 계획에 외부 리소스 계획이 이미 연결돼 있습니다."));
    }
    if resources.entries.is_empty() {
        return Ok(());
    }
    plan.revision_id = mixed_plan_revision_id(&plan.revision_id, &resources);
    plan.external_resources = resources;
    Ok(())
}

fn attach_registered_external_resources(
    root: &Path,
    previous_state: Option<&Value>,
    plan: &mut GeneratedPatchPlan,
) -> Result<()> {
    let resources = prepare_external_resource_plan_with_previous(
        root,
        &plan.external_mutations,
        previous_state,
    )?;
    attach_external_resource_plan(plan, resources)
}

fn mixed_plan_revision_id(base_revision_id: &str, resources: &ExternalResourcePlan) -> String {
    let mut revision = Sha256::new();
    revision.update(b"dino-patch03-mixed-plan-v1\0");
    revision.update(base_revision_id.as_bytes());
    revision.update(resources.plan_sha256.as_bytes());
    format!("{:X}", revision.finalize())
}

fn attach_state_external_resources(plan: &mut GeneratedPatchPlan, state: &Value) -> Result<()> {
    let resources = external_plan_from_state(Some(state))?;
    if !resources.entries.is_empty() { attach_external_resource_plan(plan, resources)?; }
    Ok(())
}

const EXTERNAL_TRANSACTION_NAMESPACE: &str = "dino-patch03-external-transaction-v1";
const MAX_EXTERNAL_TRANSACTION_FILES: usize = 128;
const MAX_EXTERNAL_TRANSACTION_BYTES: u64 = 64 * 1024 * 1024;

#[derive(Clone, Debug, PartialEq, Eq)]
struct ExternalTransactionFile {
    relative_path: String,
    before_sha256: Option<String>,
    after_sha256: Option<String>,
    before_stage: Option<String>,
    after_stage: Option<String>,
}

#[derive(Clone, Debug, PartialEq, Eq)]
struct ExternalTransactionJournal {
    transaction_id: String,
    before_plan: ExternalResourcePlan,
    after_plan: ExternalResourcePlan,
    files: Vec<ExternalTransactionFile>,
}

#[derive(Clone, Debug)]
enum ExternalStageSource {
    File(PathBuf),
    Bytes(Vec<u8>),
}

#[derive(Clone, Debug)]
struct PreparedExternalTransaction {
    journal: ExternalTransactionJournal,
    before_sources: BTreeMap<String, PathBuf>,
    after_sources: BTreeMap<String, ExternalStageSource>,
    backup_sources: BTreeMap<String, (PathBuf, String)>,
}

impl ExternalTransactionJournal {
    fn to_json(&self) -> Value {
        json!({
            "namespace": EXTERNAL_TRANSACTION_NAMESPACE,
            "schemaVersion": 1,
            "transactionId": self.transaction_id,
            "rootRelativePath": EXTERNAL_RESOURCE_ROOT,
            "beforePlan": self.before_plan.ledger_json(),
            "afterPlan": self.after_plan.ledger_json(),
            "files": self.files.iter().map(|file| json!({
                "path": file.relative_path,
                "beforeSha256": file.before_sha256,
                "afterSha256": file.after_sha256,
                "beforeStage": file.before_stage,
                "afterStage": file.after_stage,
            })).collect::<Vec<_>>(),
        })
    }

    fn from_json(value: &Value) -> Result<Self> {
        if value["namespace"].as_str() != Some(EXTERNAL_TRANSACTION_NAMESPACE)
            || value["schemaVersion"].as_u64() != Some(1)
            || value["rootRelativePath"].as_str() != Some(EXTERNAL_RESOURCE_ROOT)
        {
            return Err(fail("외부 리소스 저널 표식이나 버전이 올바르지 않습니다."));
        }
        let transaction_id = value["transactionId"].as_str().unwrap_or_default();
        if transaction_id.len() != 24
            || !transaction_id.bytes().all(|byte| byte.is_ascii_hexdigit() && !byte.is_ascii_lowercase())
        {
            return Err(fail("외부 리소스 거래 ID 형식이 올바르지 않습니다."));
        }
        let before_plan = external_plan_from_ledger(value.get("beforePlan"))?;
        let after_plan = external_plan_from_ledger(value.get("afterPlan"))?;
        let rows = value["files"].as_array().ok_or_else(|| fail("외부 리소스 저널 파일 목록이 없습니다."))?;
        if rows.len() > MAX_EXTERNAL_TRANSACTION_FILES {
            return Err(fail("외부 리소스 저널 파일 수가 제한을 초과했습니다."));
        }
        let mut files = Vec::with_capacity(rows.len());
        let mut seen = BTreeSet::new();
        for row in rows {
            let path = row["path"].as_str().ok_or_else(|| fail("외부 리소스 저널 경로가 없습니다."))?;
            if validate_external_relative_path(path)?.join("/") != path || !seen.insert(path.to_lowercase()) {
                return Err(fail("외부 리소스 저널 경로가 중복되거나 정규화되지 않았습니다."));
            }
            let before = optional_external_sha(&row["beforeSha256"])?;
            let after = optional_external_sha(&row["afterSha256"])?;
            if before.is_none() && after.is_none() {
                return Err(fail("변경 전후 모두 없는 외부 파일 항목입니다."));
            }
            let before_stage = external_journal_stage(&row["beforeStage"], before.is_some(), transaction_id, path, "before")?;
            let after_stage = external_journal_stage(&row["afterStage"], after.is_some(), transaction_id, path, "after")?;
            files.push(ExternalTransactionFile {
                relative_path: path.into(),
                before_sha256: before,
                after_sha256: after,
                before_stage,
                after_stage,
            });
        }
        files.sort_by(|left, right| left.relative_path.cmp(&right.relative_path));
        let journal = Self { transaction_id: transaction_id.into(), before_plan, after_plan, files };
        journal.validate_consistency()?;
        Ok(journal)
    }

    fn validate_consistency(&self) -> Result<()> {
        if self.files.len() > MAX_EXTERNAL_TRANSACTION_FILES {
            return Err(fail("외부 리소스 저널 파일 수가 제한을 초과했습니다."));
        }
        let before = self.before_plan.entries.iter().map(|entry| (entry.relative_path.as_str(), entry)).collect::<BTreeMap<_, _>>();
        let after = self.after_plan.entries.iter().map(|entry| (entry.relative_path.as_str(), entry)).collect::<BTreeMap<_, _>>();
        let expected_paths = before.keys().chain(after.keys()).map(|path| (*path).to_owned()).collect::<BTreeSet<_>>();
        let actual_paths = self.files.iter().map(|file| file.relative_path.clone()).collect::<BTreeSet<_>>();
        if expected_paths != actual_paths { return Err(fail("외부 리소스 저널 파일 범위가 이전·대상 ledger와 다릅니다.")); }
        for file in &self.files {
            let old = before.get(file.relative_path.as_str()).copied();
            let new = after.get(file.relative_path.as_str()).copied();
            let expected_before = match old {
                Some(entry) => entry.result_sha256.as_deref(),
                None => new.and_then(|entry| entry.original_sha256.as_deref()),
            };
            let expected_after = match new {
                Some(entry) => entry.result_sha256.as_deref(),
                None => old.and_then(|entry| entry.original_sha256.as_deref()),
            };
            if file.before_sha256.as_deref() != expected_before || file.after_sha256.as_deref() != expected_after {
                return Err(fail("외부 리소스 저널 해시가 이전·대상 ledger와 다릅니다."));
            }
            if let (Some(old), Some(new)) = (old, new) {
                if old.original_sha256 != new.original_sha256 {
                    return Err(fail("외부 리소스 전환에서 원본 기준 SHA-256이 달라졌습니다."));
                }
            }
        }
        Ok(())
    }
}

fn optional_external_sha(value: &Value) -> Result<Option<String>> {
    match value {
        Value::Null => Ok(None),
        Value::String(text) if valid_sha256(text.as_str()) && text.as_str() == text.to_ascii_uppercase() => Ok(Some(text.clone())),
        _ => Err(fail("외부 리소스 SHA-256 형식이 올바르지 않습니다.")),
    }
}

fn external_plan_digest(entries: &[ExternalResourceLedgerEntry]) -> String {
    let mut digest = Sha256::new();
    digest.update(b"dino-patch03-external-resource-plan-v1\0");
    digest.update(EXTERNAL_RESOURCE_ROOT.as_bytes());
    for entry in entries {
        digest.update(entry.relative_path.as_bytes());
        digest.update([0]);
        digest.update(entry.action.code().as_bytes());
        digest.update([0]);
        digest.update(entry.original_sha256.as_deref().unwrap_or("-").as_bytes());
        digest.update([0]);
        digest.update(entry.result_sha256.as_deref().unwrap_or("-").as_bytes());
        digest.update([0xFF]);
    }
    format!("{:X}", digest.finalize())
}

fn empty_external_plan() -> ExternalResourcePlan {
    ExternalResourcePlan {
        root_relative_path: EXTERNAL_RESOURCE_ROOT.into(),
        entries: Vec::new(),
        replacements: BTreeMap::new(),
        plan_sha256: external_plan_digest(&[]),
    }
}

fn external_plan_from_ledger(value: Option<&Value>) -> Result<ExternalResourcePlan> {
    let Some(value) = value else { return Ok(empty_external_plan()); };
    if value.is_null() { return Ok(empty_external_plan()); }
    if value["namespace"].as_str() != Some("dino-patch03-external-resources-v1")
        || value["schemaVersion"].as_u64() != Some(1)
        || value["rootRelativePath"].as_str() != Some(EXTERNAL_RESOURCE_ROOT)
    {
        return Err(fail("저장된 외부 리소스 ledger 표식이 올바르지 않습니다."));
    }
    let rows = value["files"].as_array().ok_or_else(|| fail("외부 리소스 ledger 파일 목록이 없습니다."))?;
    if rows.len() > MAX_EXTERNAL_TRANSACTION_FILES { return Err(fail("외부 리소스 ledger 파일 수가 제한을 초과했습니다.")); }
    let mut plan = empty_external_plan();
    let mut seen = BTreeSet::new();
    for row in rows {
        let path = row["path"].as_str().ok_or_else(|| fail("외부 리소스 ledger 경로가 없습니다."))?;
        if validate_external_relative_path(path)?.join("/") != path || !seen.insert(path.to_lowercase()) {
            return Err(fail("외부 리소스 ledger 경로가 중복되거나 정규화되지 않았습니다."));
        }
        let action = match row["action"].as_str() {
            Some("ADD") => ExternalResourceAction::Add,
            Some("REPLACE") => ExternalResourceAction::Replace,
            Some("REMOVE") => ExternalResourceAction::Remove,
            _ => return Err(fail("외부 리소스 ledger 작업 형식이 올바르지 않습니다.")),
        };
        let original = optional_external_sha(&row["originalSha256"])?;
        let result = optional_external_sha(&row["resultSha256"])?;
        let backup = row["backupRelativePath"].as_str().map(str::to_owned);
        match action {
            ExternalResourceAction::Add if original.is_none() && result.is_some() && backup.is_none() => {}
            ExternalResourceAction::Replace if original.is_some() && result.is_some() => {}
            ExternalResourceAction::Remove if original.is_some() && result.is_none() => {}
            _ => return Err(fail("외부 리소스 ledger 작업과 해시 상태가 맞지 않습니다.")),
        }
        if let Some(original_sha) = original.as_deref() {
            if backup.as_deref() != Some(external_backup_relative_path(path, original_sha).as_str()) {
                return Err(fail("외부 리소스 ledger 백업 경로가 원본 해시와 다릅니다."));
            }
        }
        plan.entries.push(ExternalResourceLedgerEntry {
            relative_path: path.into(), action, original_sha256: original,
            result_sha256: result, backup_relative_path: backup,
        });
    }
    plan.entries.sort_by(|left, right| left.relative_path.cmp(&right.relative_path));
    plan.plan_sha256 = external_plan_digest(&plan.entries);
    if value["planSha256"].as_str() != Some(plan.plan_sha256.as_str()) {
        return Err(fail("외부 리소스 ledger 계획 지문이 일치하지 않습니다."));
    }
    Ok(plan)
}

fn external_plan_from_state(state: Option<&Value>) -> Result<ExternalResourcePlan> {
    external_plan_from_ledger(state.and_then(|value| value.get("externalResources")))
}

fn external_stage_relative_path(transaction_id: &str, relative_path: &str, side: &str) -> String {
    let path_hash = format!("{:X}", Sha256::digest(relative_path.as_bytes()));
    format!("external-stages/{transaction_id}-{}-{side}.stage", &path_hash[..24])
}

fn external_journal_stage(value: &Value, required: bool, transaction_id: &str, relative_path: &str, side: &str) -> Result<Option<String>> {
    let expected = required.then(|| external_stage_relative_path(transaction_id, relative_path, side));
    let actual = match value {
        Value::Null => None,
        Value::String(text) => Some(text.as_str()),
        _ => return Err(fail("외부 리소스 journal stage 경로 형식이 올바르지 않습니다.")),
    };
    if actual != expected.as_deref() {
        return Err(fail("외부 리소스 journal stage 경로가 transaction ID와 다릅니다."));
    }
    Ok(expected)
}

fn external_state_file(data_root: &Path, relative_path: &str, create_parent: bool) -> Result<PathBuf> {
    let components = validate_external_relative_path(relative_path)?;
    let canonical_root = fs::canonicalize(data_root)?;
    let mut target = canonical_root.clone();
    for (index, component) in components.iter().enumerate() {
        target.push(*component);
        let final_component = index + 1 == components.len();
        match fs::symlink_metadata(&target) {
            Ok(metadata) if metadata_is_reparse(&metadata) => return Err(fail("외부 리소스 상태 경로에 링크 또는 reparse point가 있습니다.")),
            Ok(metadata) if final_component && metadata.is_file() => {}
            Ok(metadata) if !final_component && metadata.is_dir() => {}
            Ok(_) => return Err(fail("외부 리소스 상태 경로의 파일 유형이 올바르지 않습니다.")),
            Err(error) if error.kind() == std::io::ErrorKind::NotFound && final_component => {}
            Err(error) if error.kind() == std::io::ErrorKind::NotFound && create_parent => {
                fs::create_dir(&target)?;
                asar::dir_only(&target)?;
            }
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Err(fail("외부 리소스 상태 부모 폴더가 없습니다.")),
            Err(error) => return Err(error.into()),
        }
    }
    let parent = target.parent().ok_or_else(|| fail("외부 리소스 상태 파일 부모가 없습니다."))?;
    if !fs::canonicalize(parent)?.starts_with(&canonical_root) {
        return Err(fail("외부 리소스 상태 경로가 관리 폴더 밖을 가리킵니다."));
    }
    Ok(target)
}

fn existing_external_state_file(data_root: &Path, relative_path: &str) -> Result<Option<PathBuf>> {
    let components = validate_external_relative_path(relative_path)?;
    let canonical_root = fs::canonicalize(data_root)?;
    let mut target = canonical_root.clone();
    for (index, component) in components.iter().enumerate() {
        target.push(*component);
        let final_component = index + 1 == components.len();
        match fs::symlink_metadata(&target) {
            Ok(metadata) if metadata_is_reparse(&metadata) => return Err(fail("외부 리소스 상태 경로에 링크 또는 reparse point가 있습니다.")),
            Ok(metadata) if final_component && metadata.is_file() => {}
            Ok(metadata) if !final_component && metadata.is_dir() => {}
            Ok(_) => return Err(fail("외부 리소스 상태 경로의 파일 유형이 올바르지 않습니다.")),
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(None),
            Err(error) => return Err(error.into()),
        }
    }
    let parent = target.parent().ok_or_else(|| fail("외부 리소스 상태 파일 부모가 없습니다."))?;
    if !fs::canonicalize(parent)?.starts_with(&canonical_root) {
        return Err(fail("외부 리소스 상태 경로가 관리 폴더 밖을 가리킵니다."));
    }
    Ok(Some(target))
}

fn prepare_external_transaction(
    root: &Path,
    data_root: &Path,
    previous_state: Option<&Value>,
    target_plan: &ExternalResourcePlan,
) -> Result<PreparedExternalTransaction> {
    let before_plan = external_plan_from_state(previous_state)?;
    let after_plan = if target_plan.entries.is_empty() { empty_external_plan() } else { target_plan.clone() };
    if !after_plan.entries.is_empty() && (after_plan.root_relative_path != EXTERNAL_RESOURCE_ROOT
        || external_plan_digest(&after_plan.entries) != after_plan.plan_sha256) {
        return Err(fail("대상 외부 리소스 계획이 검증된 root 또는 지문과 다릅니다."));
    }
    let old = before_plan.entries.iter().map(|entry| (entry.relative_path.as_str(), entry)).collect::<BTreeMap<_, _>>();
    let new = after_plan.entries.iter().map(|entry| (entry.relative_path.as_str(), entry)).collect::<BTreeMap<_, _>>();
    let paths = old.keys().chain(new.keys()).map(|path| (*path).to_owned()).collect::<BTreeSet<_>>();
    if paths.len() > MAX_EXTERNAL_TRANSACTION_FILES { return Err(fail("외부 리소스 거래 파일 수가 제한을 초과했습니다.")); }
    let now = Utc::now().timestamp_nanos_opt().unwrap_or_default().to_string();
    let seed = format!("{now}:{}:{}", before_plan.plan_sha256, after_plan.plan_sha256);
    let transaction_id = format!("{:X}", Sha256::digest(seed.as_bytes()))[..24].to_owned();
    let mut files = Vec::with_capacity(paths.len());
    let mut before_sources = BTreeMap::new();
    let mut after_sources = BTreeMap::new();
    let mut backup_sources = BTreeMap::new();
    let mut total_bytes = 0u64;
    for path in paths {
        let (target, exists) = external_resource_target(root, &path)?;
        let current_sha = if exists { Some(external_resource_sha256(&target)?) } else { None };
        let old_entry = old.get(path.as_str()).copied();
        let new_entry = new.get(path.as_str()).copied();
        let expected_before = match old_entry {
            Some(entry) => entry.result_sha256.as_deref(),
            None => new_entry.and_then(|entry| entry.original_sha256.as_deref()),
        };
        let expected_after = match new_entry {
            Some(entry) => entry.result_sha256.as_deref(),
            None => old_entry.and_then(|entry| entry.original_sha256.as_deref()),
        };
        if current_sha.as_deref() != expected_before {
            return Err(fail(format!("외부 리소스가 현재 ledger 또는 새 계획과 달라 전환을 거부했습니다: {path}")));
        }
        if let (Some(old_entry), Some(new_entry)) = (old_entry, new_entry) {
            if old_entry.original_sha256 != new_entry.original_sha256 {
                return Err(fail(format!("외부 리소스 전환의 원본 기준이 달라졌습니다: {path}")));
            }
        }

        let mut after_source = None;
        if let Some(entry) = new_entry {
            if let Some(original_sha) = entry.original_sha256.as_deref() {
                let backup_relative = entry.backup_relative_path.as_deref()
                    .ok_or_else(|| fail(format!("외부 리소스 원본 백업 경로가 없습니다: {path}")))?;
                let backup = external_state_file(data_root, backup_relative, true)?;
                if old_entry.is_some() {
                    if !entry_exists(&backup)? || external_resource_sha256(&backup)? != original_sha {
                        return Err(fail(format!("기존 외부 리소스 원본 백업을 검증하지 못했습니다: {path}")));
                    }
                } else {
                    backup_sources.insert(backup_relative.into(), (target.clone(), original_sha.into()));
                }
            }
            if let Some(result_sha) = entry.result_sha256.as_deref() {
                let bytes = after_plan.replacements.get(&path)
                    .ok_or_else(|| fail(format!("새 외부 리소스 결과 바이트가 계획에 없습니다: {path}")))?;
                if format!("{:X}", Sha256::digest(bytes)) != result_sha {
                    return Err(fail(format!("외부 리소스 결과 SHA-256이 계획과 다릅니다: {path}")));
                }
                total_bytes = total_bytes.saturating_add(bytes.len() as u64);
                after_source = Some(ExternalStageSource::Bytes(bytes.clone()));
            }
        } else if let Some(entry) = old_entry {
            if let (Some(original_sha), Some(backup_relative)) = (entry.original_sha256.as_deref(), entry.backup_relative_path.as_deref()) {
                let backup = existing_external_state_file(data_root, backup_relative)?
                    .ok_or_else(|| fail(format!("외부 리소스 원본 백업이 없습니다: {path}")))?;
                if external_resource_sha256(&backup)? != original_sha {
                    return Err(fail(format!("외부 리소스 이전 원본 백업 SHA-256이 다릅니다: {path}")));
                }
                total_bytes = total_bytes.saturating_add(fs::metadata(&backup)?.len());
                after_source = Some(ExternalStageSource::File(backup));
            }
        }
        if exists {
            total_bytes = total_bytes.saturating_add(fs::metadata(&target)?.len());
            before_sources.insert(path.clone(), target);
        }
        if total_bytes > MAX_EXTERNAL_TRANSACTION_BYTES {
            return Err(fail("외부 리소스 거래 전체 크기가 제한을 초과했습니다."));
        }
        if let Some(source) = after_source { after_sources.insert(path.clone(), source); }
        files.push(ExternalTransactionFile {
            relative_path: path.clone(),
            before_sha256: current_sha,
            after_sha256: expected_after.map(str::to_owned),
            before_stage: expected_before.map(|_| external_stage_relative_path(&transaction_id, &path, "before")),
            after_stage: expected_after.map(|_| external_stage_relative_path(&transaction_id, &path, "after")),
        });
    }
    let journal = ExternalTransactionJournal { transaction_id, before_plan, after_plan, files };
    journal.validate_consistency()?;
    Ok(PreparedExternalTransaction { journal, before_sources, after_sources, backup_sources })
}

fn materialize_external_transaction(root: &Path, data_root: &Path, prepared: &PreparedExternalTransaction) -> Result<()> {
    for (relative, (source, expected)) in &prepared.backup_sources {
        let backup = external_state_file(data_root, relative, true)?;
        if entry_exists(&backup)? {
            if external_resource_sha256(&backup)? != *expected { return Err(fail("기존 외부 파일 백업이 다른 SHA-256을 가집니다.")); }
        } else {
            if external_resource_sha256(source)? != *expected { return Err(fail("외부 파일 백업 직전 원본 SHA-256이 바뀌었습니다.")); }
            copy_new(source, &backup)?;
            if external_resource_sha256(&backup)? != *expected { return Err(fail("외부 파일 백업 직후 SHA-256이 다릅니다.")); }
        }
    }
    for file in &prepared.journal.files {
        let (target, exists) = external_resource_target(root, &file.relative_path)?;
        let current_sha = if exists { Some(external_resource_sha256(&target)?) } else { None };
        if current_sha != file.before_sha256 { return Err(fail(format!("외부 파일 stage 준비 직전 원본이 바뀌었습니다: {}", file.relative_path))); }
        if let (Some(stage), Some(expected)) = (file.before_stage.as_deref(), file.before_sha256.as_deref()) {
            let source = prepared.before_sources.get(&file.relative_path).ok_or_else(|| fail("외부 파일 변경 전 snapshot source가 없습니다."))?;
            let destination = external_state_file(data_root, stage, true)?;
            if entry_exists(&destination)? {
                if external_resource_sha256(&destination)? != expected { return Err(fail("외부 파일 변경 전 stage SHA-256 충돌입니다.")); }
            } else {
                if external_resource_sha256(source)? != expected { return Err(fail("외부 파일 변경 전 source SHA-256이 바뀌었습니다.")); }
                copy_new(source, &destination)?;
            }
        }
        if let (Some(stage), Some(expected)) = (file.after_stage.as_deref(), file.after_sha256.as_deref()) {
            let destination = external_state_file(data_root, stage, true)?;
            if entry_exists(&destination)? {
                if external_resource_sha256(&destination)? != expected { return Err(fail("외부 파일 변경 후 stage SHA-256 충돌입니다.")); }
                continue;
            }
            match prepared.after_sources.get(&file.relative_path).ok_or_else(|| fail("외부 파일 변경 후 snapshot source가 없습니다."))? {
                ExternalStageSource::File(source) => copy_new(source, &destination)?,
                ExternalStageSource::Bytes(bytes) => {
                    if bytes.len() > MAX_EXTERNAL_RESOURCE_BYTES { return Err(fail("외부 파일 stage가 파일 크기 제한을 초과했습니다.")); }
                    let mut output = OpenOptions::new().write(true).create_new(true).open(&destination)
                        .map_err(|error| fail(format!("외부 파일 stage를 새 파일로 만들지 못했습니다: {error}")))?;
                    output.write_all(bytes)?;
                    output.sync_all()?;
                    drop(output);
                }
            }
            if external_resource_sha256(&destination)? != expected { return Err(fail("외부 파일 변경 후 stage SHA-256 검증에 실패했습니다.")); }
        }
    }
    Ok(())
}

fn external_local_stage_path(root: &Path, relative_path: &str, transaction_id: &str, side: &str) -> Result<PathBuf> {
    let (target, _) = external_resource_target(root, relative_path)?;
    let path_hash = format!("{:X}", Sha256::digest(relative_path.as_bytes()));
    let stage = target.with_file_name(format!(".dino-patch03-{transaction_id}-{}-{side}", &path_hash[..16]));
    let parent = stage.parent().ok_or_else(|| fail("외부 리소스 임시 파일 부모가 없습니다."))?;
    let canonical_unpacked = fs::canonicalize(root.join("resources").join("app.asar.unpacked"))?;
    if !fs::canonicalize(parent)?.starts_with(canonical_unpacked) {
        return Err(fail("외부 리소스 임시 파일이 app.asar.unpacked 밖으로 나갑니다."));
    }
    if let Ok(metadata) = fs::symlink_metadata(&stage) {
        if metadata_is_reparse(&metadata) || !metadata.is_file() {
            return Err(fail("외부 리소스 임시 경로가 일반 파일이 아닙니다."));
        }
    }
    Ok(stage)
}

fn validate_external_transaction(root: &Path, data_root: &Path, journal: &ExternalTransactionJournal) -> Result<()> {
    journal.validate_consistency()?;
    for file in &journal.files {
        let (target, exists) = external_resource_target(root, &file.relative_path)?;
        let current_sha = if exists { Some(external_resource_sha256(&target)?) } else { None };
        if current_sha != file.before_sha256 && current_sha != file.after_sha256 {
            return Err(fail(format!("외부 파일이 pending 저널의 전·후 SHA와 다릅니다: {}", file.relative_path)));
        }
        for (relative, expected) in [
            (file.before_stage.as_deref(), file.before_sha256.as_deref()),
            (file.after_stage.as_deref(), file.after_sha256.as_deref()),
        ] {
            if let (Some(relative), Some(expected)) = (relative, expected) {
                if let Some(stage) = existing_external_state_file(data_root, relative)? {
                    if external_resource_sha256(&stage)? != expected { return Err(fail(format!("외부 파일 journal stage 지문이 다릅니다: {}", file.relative_path))); }
                }
            }
        }
        let local_old = external_local_stage_path(root, &file.relative_path, &journal.transaction_id, "old")?;
        let local_new = external_local_stage_path(root, &file.relative_path, &journal.transaction_id, "new")?;
        let old_sha = if entry_exists(&local_old)? { Some(external_resource_sha256(&local_old)?) } else { None };
        let new_sha = if entry_exists(&local_new)? { Some(external_resource_sha256(&local_new)?) } else { None };
        for digest in [old_sha.as_deref(), new_sha.as_deref()].into_iter().flatten() {
            if Some(digest) != file.before_sha256.as_deref() && Some(digest) != file.after_sha256.as_deref() {
                return Err(fail(format!("외부 파일의 로컬 복구 stage가 저널 지문과 다릅니다: {}", file.relative_path)));
            }
        }
        if current_sha.is_none() && file.before_sha256.is_some() && file.after_sha256.is_some()
            && old_sha.is_none() && new_sha.is_none() {
            return Err(fail(format!("교체 중 사라진 외부 파일의 복구 stage가 없습니다: {}", file.relative_path)));
        }
    }
    Ok(())
}

fn reconcile_external_transaction(root: &Path, data_root: &Path, journal: &ExternalTransactionJournal, want_after: bool) -> Result<()> {
    validate_external_transaction(root, data_root, journal)?;
    // Resolve every required source before changing any target so an incomplete
    // journal cannot leave a second partial state during recovery.
    let mut desired_sources = BTreeMap::<String, Option<PathBuf>>::new();
    for file in &journal.files {
        let desired = if want_after { file.after_sha256.as_deref() } else { file.before_sha256.as_deref() };
        let alternate = if want_after { file.before_sha256.as_deref() } else { file.after_sha256.as_deref() };
        let (target, exists) = external_resource_target(root, &file.relative_path)?;
        let current = if exists { Some(external_resource_sha256(&target)?) } else { None };
        if current.as_deref() == desired { desired_sources.insert(file.relative_path.clone(), None); continue; }
        if current.as_deref().is_some_and(|value| Some(value) != alternate) {
            return Err(fail(format!("복구 중 외부 파일이 저널 값과 달라졌습니다: {}", file.relative_path)));
        }
        if desired.is_none() { desired_sources.insert(file.relative_path.clone(), None); continue; }
        let wanted = desired.unwrap_or_default();
        let local_old = external_local_stage_path(root, &file.relative_path, &journal.transaction_id, "old")?;
        if entry_exists(&local_old)? && external_resource_sha256(&local_old)? == wanted {
            desired_sources.insert(file.relative_path.clone(), Some(local_old));
            continue;
        }
        let local_new = external_local_stage_path(root, &file.relative_path, &journal.transaction_id, "new")?;
        if entry_exists(&local_new)? && external_resource_sha256(&local_new)? == wanted {
            desired_sources.insert(file.relative_path.clone(), Some(local_new));
            continue;
        }
        let stage_relative = if want_after { file.after_stage.as_deref() } else { file.before_stage.as_deref() }
            .ok_or_else(|| fail("외부 파일 복구 stage가 저널에 없습니다."))?;
        let stage = existing_external_state_file(data_root, stage_relative)?
            .ok_or_else(|| fail(format!("외부 파일 복구 stage가 없습니다: {}", file.relative_path)))?;
        if external_resource_sha256(&stage)? != wanted { return Err(fail(format!("외부 파일 복구 stage SHA-256이 다릅니다: {}", file.relative_path))); }
        desired_sources.insert(file.relative_path.clone(), Some(stage));
    }

    for file in &journal.files {
        let desired = if want_after { file.after_sha256.as_deref() } else { file.before_sha256.as_deref() };
        let alternate = if want_after { file.before_sha256.as_deref() } else { file.after_sha256.as_deref() };
        let (target, exists) = external_resource_target(root, &file.relative_path)?;
        let current = if exists { Some(external_resource_sha256(&target)?) } else { None };
        if current.as_deref() == desired { continue; }
        if current.as_deref().is_some_and(|value| Some(value) != alternate) {
            return Err(fail(format!("외부 파일이 적용 직전에 변경됐습니다: {}", file.relative_path)));
        }
        let local_old = external_local_stage_path(root, &file.relative_path, &journal.transaction_id, "old")?;
        let local_new = external_local_stage_path(root, &file.relative_path, &journal.transaction_id, "new")?;
        if exists {
            if entry_exists(&local_old)? {
                let old_sha = external_resource_sha256(&local_old)?;
                if Some(old_sha.as_str()) != current.as_deref() && Some(old_sha.as_str()) != desired {
                    return Err(fail("외부 파일 기존 복구 stage가 전·후 상태와 다릅니다."));
                }
                fs::remove_file(&target)?;
            } else {
                fs::hard_link(&target, &local_old)
                    .map_err(|error| fail(format!("외부 파일의 복구용 no-clobber snapshot을 만들지 못했습니다: {error}")))?;
                if external_resource_sha256(&local_old)? != current.as_deref().unwrap_or_default() {
                    return Err(fail("외부 파일을 이동한 뒤 SHA-256이 달라졌습니다."));
                }
                if external_resource_sha256(&target)? != current.as_deref().unwrap_or_default() {
                    return Err(fail("외부 파일을 snapshot한 뒤 원본 SHA-256이 바뀌었습니다."));
                }
                fs::remove_file(&target)?;
            }
        }
        if desired.is_none() {
            #[cfg(test)]
            fail_after_external_file_mutation_if_requested()?;
            continue;
        }
        let source = desired_sources.get(&file.relative_path).and_then(Option::as_ref)
            .ok_or_else(|| fail("외부 파일 복구 source가 준비되지 않았습니다."))?;
        let publish_source = if source == &local_old {
            local_old.clone()
        } else {
            if entry_exists(&local_new)? {
                if external_resource_sha256(&local_new)? != desired.unwrap_or_default() { return Err(fail("외부 파일 새 임시 stage가 다른 SHA-256을 가집니다.")); }
            } else {
                copy_new(source, &local_new)?;
            }
            local_new.clone()
        };
        let (_, target_exists) = external_resource_target(root, &file.relative_path)?;
        if target_exists { return Err(fail(format!("외부 파일 게시 직전에 대상이 다시 나타났습니다: {}", file.relative_path))); }
        fs::hard_link(&publish_source, &target)
            .map_err(|error| fail(format!("검증된 외부 파일을 대상에 게시하지 못했습니다: {error}")))?;
        if external_resource_sha256(&target)? != desired.unwrap_or_default() { return Err(fail("외부 파일 게시 후 SHA-256 검증에 실패했습니다.")); }
        if publish_source == local_new { fs::remove_file(&local_new)?; }
        #[cfg(test)]
        fail_after_external_file_mutation_if_requested()?;
    }
    Ok(())
}

fn cleanup_external_transaction(root: &Path, data_root: &Path, journal: &ExternalTransactionJournal, committed_after: bool) -> Result<()> {
    validate_external_transaction(root, data_root, journal)?;
    for file in &journal.files {
        let expected = if committed_after { file.after_sha256.as_deref() } else { file.before_sha256.as_deref() };
        let (target, exists) = external_resource_target(root, &file.relative_path)?;
        let actual = if exists { Some(external_resource_sha256(&target)?) } else { None };
        if actual.as_deref() != expected { return Err(fail("외부 리소스 정리 전에 대상 결과를 검증하지 못했습니다.")); }
    }
    for file in &journal.files {
        for (relative, expected) in [
            (file.before_stage.as_deref(), file.before_sha256.as_deref()),
            (file.after_stage.as_deref(), file.after_sha256.as_deref()),
        ] {
            if let (Some(relative), Some(expected)) = (relative, expected) {
                if let Some(path) = existing_external_state_file(data_root, relative)? {
                    if external_resource_sha256(&path)? != expected { return Err(fail("외부 리소스 stage 정리 중 SHA-256이 다릅니다.")); }
                    fs::remove_file(path)?;
                }
            }
        }
        for side in ["old", "new"] {
            let path = external_local_stage_path(root, &file.relative_path, &journal.transaction_id, side)?;
            if entry_exists(&path)? {
                let digest = external_resource_sha256(&path)?;
                if Some(digest.as_str()) != file.before_sha256.as_deref() && Some(digest.as_str()) != file.after_sha256.as_deref() {
                    return Err(fail("외부 리소스 임시 파일 정리 중 미확인 변경이 발견됐습니다."));
                }
                fs::remove_file(path)?;
            }
        }
    }
    let _ = committed_after;
    Ok(())
}

fn structural_revision_id(
    set: PatchSet,
    version: &str,
    original_sha256: &str,
    changed_file_hashes: &BTreeMap<String, String>,
    module_ledger: Option<&ModuleLedger>,
    source_module_ledger: Option<&ModuleLedger>,
    officially_solved_modules: &[String],
) -> String {
    let mut hasher = Sha256::new();
    hasher.update(b"dinopatch-structural-revision-v1\n");
    hasher.update(format!("composition={}\nversion={}\nsource={}\n", set.id(), version, original_sha256));
    for (path, digest) in changed_file_hashes {
        hasher.update(path.as_bytes());
        hasher.update(b"\0");
        hasher.update(digest.as_bytes());
        hasher.update(b"\n");
    }
    for (label, ledger) in [
        (b"request-modules\0".as_slice(), module_ledger),
        (b"source-request-modules\0".as_slice(), source_module_ledger),
    ] {
        if let Some(ledger) = ledger.and_then(ModuleLedger::to_json) {
            hasher.update(label);
            hasher.update(serde_json::to_vec(&ledger).unwrap_or_default());
            hasher.update(b"\n");
        }
    }
    // Preserve earlier no-module revision IDs while binding explicit official
    // solution exclusions into new module transactions.
    if !officially_solved_modules.is_empty() {
        hasher.update(b"officially-solved-request-modules-v1\n");
        for id in officially_solved_modules {
            hasher.update(id.as_bytes());
            hasher.update(b"\n");
        }
    }
    format!("structural-v1:{:X}", hasher.finalize())
}

fn module_ledger_from_state(state: &Value) -> Result<Option<ModuleLedger>> {
    match state.get("moduleLedger") {
        None | Some(Value::Null) => Ok(None),
        Some(value) => ModuleLedger::from_json(value).map(Some).map_err(|error| fail(error.to_string())),
    }
}

fn source_module_ledger_from_state(state: &Value) -> Result<Option<ModuleLedger>> {
    match state.get("sourceModuleLedger") {
        None | Some(Value::Null) => Ok(None),
        Some(value) => ModuleLedger::from_json(value).map(Some).map_err(|error| fail(error.to_string())),
    }
}

fn dynamic_module_file_paths(state: &Value) -> Result<BTreeSet<String>> {
    let Some(value) = state.get("moduleFilePaths") else { return Ok(BTreeSet::new()); };
    let paths = value.as_array().ok_or_else(|| fail("요청 모듈 파일 범위 기록이 잘못됐습니다."))?;
    if paths.len() > 128 { return Err(fail("요청 모듈 파일 범위가 안전 한도를 초과했습니다.")); }
    let mut output = BTreeSet::new();
    for entry in paths {
        let path = entry.as_str().ok_or_else(|| fail("요청 모듈 파일 경로가 문자열이 아닙니다."))?;
        if path.is_empty() || path.len() > 512 || path.starts_with('/') || path.contains('\\')
            || path == "package.json"
            || path.split('/').any(|part| part.is_empty() || part == "." || part == ".."
                || !part.bytes().all(|byte| byte.is_ascii_alphanumeric() || b"._-@".contains(&byte)))
            || !output.insert(path.to_owned()) {
            return Err(fail("요청 모듈 파일 범위에 중복되거나 안전하지 않은 경로가 있습니다."));
        }
    }
    if let Some(ledger) = module_ledger_from_state(state)? {
        if ledger.records.values().any(|record| record.file_paths.iter().any(|path| !output.contains(path))) {
            return Err(fail("요청 모듈 ledger와 파일 범위 기록이 일치하지 않습니다."));
        }
    }
    if let Some(ledger) = source_module_ledger_from_state(state)? {
        if ledger.records.values().any(|record| record.file_paths.iter().any(|path| !output.contains(path))) {
            return Err(fail("이전 요청 모듈 ledger와 파일 범위 기록이 일치하지 않습니다."));
        }
    }
    Ok(output)
}

fn dynamic_removed_files(state: &Value) -> Result<BTreeSet<String>> {
    let Some(value) = state.get("removedFiles") else { return Ok(BTreeSet::new()); };
    let paths = value.as_array().ok_or_else(|| fail("구조 검증 삭제 파일 목록이 잘못됐습니다."))?;
    let mut output = BTreeSet::new();
    for entry in paths {
        let path = entry.as_str().ok_or_else(|| fail("구조 검증 삭제 파일 경로가 잘못됐습니다."))?;
        if path.is_empty() || path == "package.json" || path.contains('\\')
            || path.split('/').any(|part| part.is_empty() || part == "." || part == "..")
            || !output.insert(path.to_owned()) {
            return Err(fail("구조 검증 삭제 파일 목록에 중복되거나 안전하지 않은 경로가 있습니다."));
        }
    }
    Ok(output)
}

fn dynamic_officially_solved_modules(state: &Value) -> Result<Vec<String>> {
    let Some(value) = state.get("officiallySolvedModules") else { return Ok(Vec::new()); };
    let entries = value.as_array().ok_or_else(|| fail("공식 해결 요청 모듈 목록이 잘못됐습니다."))?;
    if entries.len() > 128 { return Err(fail("공식 해결 요청 모듈 수가 안전 한도를 초과했습니다.")); }
    let mut ids = Vec::with_capacity(entries.len());
    for entry in entries {
        let id = entry.as_str().ok_or_else(|| fail("공식 해결 요청 모듈 ID가 문자열이 아닙니다."))?;
        if !patch03_registry::valid_module_id(id) || ids.last().is_some_and(|previous: &String| previous.as_str() >= id) {
            return Err(fail("공식 해결 요청 모듈 목록이 잘못되었거나 정렬되지 않았습니다."));
        }
        ids.push(id.to_owned());
    }
    Ok(ids)
}

fn dynamic_changed_file_hashes(value: &Value) -> Result<BTreeMap<String, String>> {
    let entries = value["changedFileHashes"].as_array()
        .ok_or_else(|| fail("구조 검증 기록의 변경 파일 지문이 없습니다."))?;
    if entries.is_empty() || entries.len() > 128 {
        return Err(fail("구조 검증 기록의 변경 파일 수가 제한을 벗어났습니다."));
    }
    let mut hashes = BTreeMap::new();
    let mut previous: Option<&str> = None;
    for entry in entries {
        let path = entry["path"].as_str().ok_or_else(|| fail("구조 검증 파일 경로가 잘못됐습니다."))?;
        let digest = entry["sha256"].as_str().ok_or_else(|| fail("구조 검증 파일 SHA-256이 없습니다."))?;
        if path.is_empty() || path.contains('\\')
            || path.split('/').any(|part| part.is_empty() || part == "." || part == "..")
            || !valid_sha256(digest) || previous.is_some_and(|item| item >= path) {
            return Err(fail("구조 검증 기록에 잘못되거나 중복된 파일 경로가 있습니다."));
        }
        previous = Some(path);
        hashes.insert(path.to_owned(), digest.to_ascii_uppercase());
    }
    Ok(hashes)
}

fn compatibility_for(archive: &Archive, set: PatchSet) -> PatchCompatibility {
    let composition_id = set.id();
    if !patch_set::new_install_allowed(set) {
        return PatchCompatibility { composition_id, state: "PAUSED".into(),
            reason: "03 신규 적용은 보류 중입니다.".into(), changed_files: Vec::new() };
    }
    let version = match archive.version() {
        Ok(version) => version,
        Err(error) => return PatchCompatibility { composition_id, state: "INCOMPATIBLE".into(),
            reason: error.to_string(), changed_files: Vec::new() },
    };
    if let Err(error) = verify_identity(archive, &version) {
        return PatchCompatibility { composition_id, state: "INCOMPATIBLE".into(),
            reason: error.to_string(), changed_files: Vec::new() };
    }
    match crate::bundle_preview::compose_selection(archive, set) {
        Ok(changes) => PatchCompatibility { composition_id, state: "APPLICABLE".into(),
            reason: "앱 식별, ASAR 구조, 선택 패치의 고유 연결 지점과 생성 파일 검사를 통과했습니다.".into(),
            changed_files: changes.keys().cloned().collect() },
        Err(error) => PatchCompatibility { composition_id, state: "INCOMPATIBLE".into(),
            reason: error.to_string(), changed_files: Vec::new() },
    }
}

pub fn compatibility_report(archive: &Archive) -> Vec<PatchCompatibility> {
    compatibility_report_with_registry(archive, &patch03_registry::production_registry())
}

fn request_module_source_artifact(
    archive: &Archive,
    request_set: PatchSet,
    base_set: Option<PatchSet>,
    registry: &ModuleRegistry<'_>,
    previous_ledger: Option<&ModuleLedger>,
) -> Result<ModuleArtifact> {
    let ids = registry.registered_ids();
    if ids.is_empty() {
        return Ok(ModuleArtifact { files: BTreeMap::new() });
    }
    let scaffold = crate::bundle_preview::compose_request_selection(archive, request_set, base_set)?;
    let scope = registry.file_scope_for(&ids, previous_ledger)
        .map_err(|error| fail(error.to_string()))?;
    let mut files = BTreeMap::new();
    for path in scope {
        if let Some(contents) = scaffold.get(&path) {
            files.insert(path, contents.clone());
        } else if archive.contains(&path) {
            files.insert(path.clone(), archive.read(&path)?);
        }
    }
    Ok(ModuleArtifact { files })
}

fn request_module_statuses_for_source(
    archive: &Archive,
    request_set: PatchSet,
    base_set: Option<PatchSet>,
    registry: &ModuleRegistry<'_>,
    previous_ledger: Option<&ModuleLedger>,
) -> Result<(Vec<RequestModuleStatus>, BTreeMap<String, ModuleEvidence>)> {
    if registry.module_count() == 0 {
        return Ok((Vec::new(), BTreeMap::new()));
    }
    let source = request_module_source_artifact(
        archive, request_set, base_set, registry, previous_ledger,
    )?;
    let evidence = registry.evidence_for_source(&source, previous_ledger);
    let inspections = registry.inspect(&evidence);
    let mut views = Vec::new();
    for manifest in registry.registered_modules() {
        let inspected = inspections.iter().find(|item| item.module_id == manifest.id)
            .ok_or_else(|| fail("등록 모듈의 호환 검사 결과가 없습니다."))?;
        let applied_in_ledger = previous_ledger
            .is_some_and(|ledger| ledger.records.contains_key(&manifest.id));
        views.push(RequestModuleStatus {
            id: manifest.id,
            title: manifest.title,
            revision: manifest.revision,
            status: inspected.status.code(),
            reason: inspected.reason.clone(),
            target: manifest.review.target,
            purpose: manifest.review.purpose,
            discovery_reference: manifest.review.discovery_reference,
            changed_files: manifest.review.changed_files,
            dependencies: manifest.dependencies,
            conflicts: manifest.conflicts,
            official_resolution_criteria: manifest.review.official_resolution_criteria,
            applied_in_ledger,
        });
    }
    Ok((views, evidence))
}

fn default_request_module_ids(views: &[RequestModuleStatus]) -> BTreeSet<String> {
    views.iter().filter(|item| {
        matches!(item.status, "NEEDED" | "APPLIED" | "UPDATE_AVAILABLE")
            || (item.status == "OFFICIAL_SOLVED" && item.applied_in_ledger)
    }).map(|item| item.id.clone()).collect()
}

fn request_compatibility_for(
    archive: &Archive,
    set: PatchSet,
    registry: &ModuleRegistry<'_>,
) -> PatchCompatibility {
    let composition_id = set.id();
    let base_set = PatchSelection::parse_id(&composition_id).ok().and_then(PatchSelection::base_patch_set);
    if let Some(base) = base_set {
        let base_report = compatibility_for(archive, base);
        if base_report.state != "APPLICABLE" {
            return PatchCompatibility {
                composition_id,
                state: base_report.state,
                reason: format!("기본 조합 {}: {}", base.id(), base_report.reason),
                changed_files: Vec::new(),
            };
        }
    }
    let request_set = set;
    let (views, evidence) = match request_module_statuses_for_source(
        archive, request_set, base_set, registry, None,
    ) {
        Ok(value) => value,
        Err(error) => return PatchCompatibility {
            composition_id, state: "INCOMPATIBLE".into(), reason: error.to_string(), changed_files: Vec::new(),
        },
    };
    let selected = default_request_module_ids(&views);
    if selected.is_empty() {
        let all_solved = !views.is_empty() && views.iter().all(|item| item.status == "OFFICIAL_SOLVED");
        return PatchCompatibility {
            composition_id,
            state: if all_solved { "OFFICIAL_SOLVED" } else { "INCOMPATIBLE" }.into(),
            reason: if all_solved {
                "모든 등록 모듈이 공식 앱에서 해결된 것으로 확인되어 적용 대상이 없습니다.".into()
            } else if views.is_empty() {
                "등록된 Patch 03 수정 모듈이 없습니다.".into()
            } else {
                views.iter().map(|item| format!("{}: {}", item.title, item.reason)).collect::<Vec<_>>().join(" · ")
            },
            changed_files: Vec::new(),
        };
    }
    match compose_verified_selection_with_modules(
        archive, &archive.path, set, registry, &selected, &evidence, None,
    ) {
        Ok(plan) => PatchCompatibility {
            composition_id,
            state: "APPLICABLE".into(),
            reason: format!("기본 조합과 {}개 적용 가능 Patch 03 모듈의 연결·의존성·생성 결과를 검사했습니다.", selected.len()),
            changed_files: plan.changes.keys().cloned().chain(plan.removals.iter().cloned()).collect(),
        },
        Err(error) => PatchCompatibility {
            composition_id, state: "INCOMPATIBLE".into(), reason: error.to_string(), changed_files: Vec::new(),
        },
    }
}

fn compatibility_report_with_registry(
    archive: &Archive,
    registry: &ModuleRegistry<'_>,
) -> Vec<PatchCompatibility> {
    let mut reports = Vec::new();
    for id in ["01", "02", "01+02"] {
        if let Ok(set) = PatchSet::parse_id(id) { reports.push(compatibility_for(archive, set)); }
    }
    if registry.module_count() > 0 {
        for id in ["03", "01+03", "02+03", "01+02+03"] {
            if let Ok(set) = PatchSet::parse_id(id) {
                reports.push(request_compatibility_for(archive, set, registry));
            }
        }
    }
    reports
}

fn structurally_refreshable(set: PatchSet, compatibility: &[PatchCompatibility]) -> bool {
    compatibility.iter().any(|item| {
        item.composition_id == set.id() && item.state == "APPLICABLE"
    })
}

fn compose_verified_selection(archive: &Archive, archive_path: &Path, set: PatchSet) -> Result<GeneratedPatchPlan> {
    compose_verified_selection_with_modules(
        archive, archive_path, set, &patch03_registry::production_registry(),
        &BTreeSet::new(), &BTreeMap::new(), None,
    )
}

fn compose_verified_selection_with_modules(
    archive: &Archive,
    archive_path: &Path,
    set: PatchSet,
    registry: &ModuleRegistry<'_>,
    module_selection: &BTreeSet<String>,
    evidence: &BTreeMap<String, ModuleEvidence>,
    previous_ledger: Option<&ModuleLedger>,
) -> Result<GeneratedPatchPlan> {
    if set.contains(PatchId::DoubleSpeedBuffering) && module_selection.is_empty() {
        return Err(fail("Patch 03을 선택했지만 적용할 수정 모듈이 선택되지 않았습니다."));
    }
    let version = archive.version()?;
    verify_identity(archive, &version)?;
    let original_sha256 = sha(archive_path)?;
    let base_set = PatchSelection::parse_id(&set.id()).map_err(fail)?.base_patch_set();
    if base_set.is_none() && !set.contains(PatchId::DoubleSpeedBuffering) {
        return Err(fail("기본 패치 또는 Patch 03 요청 모듈이 선택되지 않았습니다."));
    }
    let mut changes = crate::bundle_preview::compose_request_selection(archive, set, base_set)?;
    let scope = registry.file_scope_for(module_selection, previous_ledger)
        .map_err(|error| fail(error.to_string()))?;
    let mut module_ledger = None;
    let source_module_ledger = previous_ledger.and_then(ModuleLedger::to_json);
    let mut excluded_module_ids = Vec::new();
    let mut external_mutations = Vec::new();
    let mut removals = BTreeSet::new();
    if !scope.is_empty() {
        let mut files = BTreeMap::new();
        for path in &scope {
            if let Some(bytes) = changes.get(path) {
                files.insert(path.clone(), bytes.clone());
            } else if archive.contains(path) {
                files.insert(path.clone(), archive.read(path)?);
            }
        }
        let source_artifact = ModuleArtifact { files };
        let prepared = registry.prepare(
            &source_artifact, module_selection, evidence, previous_ledger,
        ).map_err(|error| fail(error.to_string()))?;
        external_mutations = registry.external_resource_mutations_for(&prepared.ordered_ids)
            .map_err(|error| fail(error.to_string()))?;
        excluded_module_ids = prepared.excluded_ids;
        let touched: BTreeSet<String> = scope.iter().cloned().collect();
        for path in touched {
            match prepared.artifact.files.get(&path) {
                Some(bytes) => {
                    let base = if let Some(bytes) = changes.get(&path) {
                        Some(bytes.clone())
                    } else if archive.contains(&path) {
                        Some(archive.read(&path)?)
                    } else {
                        None
                    };
                    if base.as_deref() != Some(bytes.as_slice()) {
                        changes.insert(path.clone(), bytes.clone());
                    }
                    removals.remove(&path);
                }
                None => {
                    changes.remove(&path);
                    if archive.contains(&path) { removals.insert(path); }
                }
            }
        }
        module_ledger = prepared.ledger.to_json();
    }
    if changes.is_empty() && removals.is_empty() { return Err(fail("구조 검사가 통과했지만 변경 파일이 생성되지 않았습니다.")); }
    let changed_file_hashes = changes.iter()
        .map(|(path, bytes)| (path.clone(), format!("{:X}", Sha256::digest(bytes))))
        .chain(removals.iter().map(|path| {
            (path.clone(), format!("{:X}", Sha256::digest(format!("dino-patch03-removed-v1\0{path}").as_bytes())))
        }))
        .collect::<BTreeMap<_, _>>();
    // Every new transaction records the generated result for this exact source
    // generation. Historical full-archive and result fingerprints are not an
    // installation gate; they remain available to legacy-record and regression tests.
    let ledger_value = module_ledger.as_ref()
        .map(ModuleLedger::from_json).transpose().map_err(|error| fail(error.to_string()))?;
    let source_ledger_value = source_module_ledger.as_ref()
        .map(ModuleLedger::from_json).transpose().map_err(|error| fail(error.to_string()))?;
    let revision_id = structural_revision_id(
        set, &version, &original_sha256, &changed_file_hashes,
        ledger_value.as_ref(), source_ledger_value.as_ref(),
        &excluded_module_ids,
    );
    Ok(GeneratedPatchPlan {
        version, original_sha256, revision_id, changes, removals,
        changed_file_hashes, module_ledger, source_module_ledger,
        module_file_paths: scope, excluded_module_ids,
        external_mutations,
        external_resources: ExternalResourcePlan::default(),
    })
}

pub(crate) fn compose_registered_preview_plan(
    archive: &Archive,
    archive_path: &Path,
    set: PatchSet,
    module_selection: &BTreeSet<String>,
) -> Result<RegisteredPreviewPlan> {
    if !set.contains(PatchId::DoubleSpeedBuffering) {
        return Err(fail("등록 모듈 프리뷰에는 Patch 03 선택이 필요합니다."));
    }
    let version = archive.version()?;
    let original_sha256 = sha(archive_path)?;
    if version != "0.5.68"
        || !original_sha256.eq_ignore_ascii_case(crate::bundle_preview::OFFICIAL_V068_SOURCE_SHA256)
    {
        return Err(fail(
            "등록 모듈 프리뷰는 지문이 고정된 공식 v0.5.68 ASAR만 허용합니다.",
        ));
    }
    let registry = patch03_registry::production_registry();
    let plan = compose_verified_selection_with_modules(
        archive,
        archive_path,
        set,
        &registry,
        module_selection,
        &BTreeMap::new(),
        None,
    )?;
    if !plan.external_mutations.is_empty() {
        return Err(fail(
            "선택한 Patch 03 모듈에 ASAR 외부 리소스가 포함되어 단독 ASAR 프리뷰를 만들 수 없습니다.",
        ));
    }
    let module_ledger = plan
        .module_ledger
        .as_ref()
        .ok_or_else(|| fail("등록 모듈 프리뷰 manifest 기록이 없습니다."))?;
    let module_manifest_sha256 = format!(
        "{:X}",
        Sha256::digest(serde_json::to_vec(module_ledger)?)
    );
    Ok(RegisteredPreviewPlan {
        version: plan.version,
        original_sha256: plan.original_sha256,
        revision_id: plan.revision_id,
        module_manifest_sha256,
        changes: plan.changes,
        removals: plan.removals,
        changed_file_hashes: plan.changed_file_hashes,
        excluded_module_ids: plan.excluded_module_ids,
    })
}

pub(crate) fn validate_registered_preview_output(
    original: &Archive,
    staged_path: &Path,
    preview: &RegisteredPreviewPlan,
) -> Result<String> {
    let generated = GeneratedPatchPlan {
        version: preview.version.clone(),
        original_sha256: preview.original_sha256.clone(),
        revision_id: preview.revision_id.clone(),
        changes: preview.changes.clone(),
        removals: preview.removals.clone(),
        changed_file_hashes: preview.changed_file_hashes.clone(),
        module_ledger: None,
        source_module_ledger: None,
        module_file_paths: preview.changes.keys().cloned().collect(),
        excluded_module_ids: preview.excluded_module_ids.clone(),
        external_mutations: Vec::new(),
        external_resources: ExternalResourcePlan::default(),
    };
    validate_generated_output(original, staged_path, &generated)
}

fn compose_plan_from_state(
    archive: &Archive,
    archive_path: &Path,
    set: PatchSet,
    state: &Value,
    registry: &ModuleRegistry<'_>,
) -> Result<GeneratedPatchPlan> {
    let ledger = module_ledger_from_state(state)?;
    let previous_ledger = source_module_ledger_from_state(state)?;
    let excluded = dynamic_officially_solved_modules(state)?;
    let mut selection = ledger.as_ref().map(|ledger| ledger.records.keys().cloned().collect::<BTreeSet<_>>())
        .unwrap_or_default();
    selection.extend(excluded.iter().cloned());
    let mut evidence = ledger.as_ref().map(|ledger| ledger.records.iter().map(|(id, record)| {
        (id.clone(), ModuleEvidence { applied_revision: Some(record.revision), ..ModuleEvidence::default() })
    }).collect::<BTreeMap<_, _>>()).unwrap_or_default();
    for id in excluded {
        evidence.insert(id, ModuleEvidence {
            official_solution_structure_matches: true,
            official_solution_acceptance_passed: true,
            ..ModuleEvidence::default()
        });
    }
    let mut plan = compose_verified_selection_with_modules(
        archive, archive_path, set, registry, &selection, &evidence, previous_ledger.as_ref(),
    )?;
    attach_state_external_resources(&mut plan, state)?;
    Ok(plan)
}

fn validate_generated_output(original: &Archive, staged_path: &Path, plan: &GeneratedPatchPlan) -> Result<String> {
    let staged = Archive::open(staged_path)?;
    if staged.version()? != plan.version { return Err(fail("생성 ASAR의 앱 식별 또는 버전이 원본과 다릅니다.")); }
    let mut expected_entries = original.files().into_iter().map(str::to_owned).collect::<BTreeSet<_>>();
    expected_entries.extend(plan.changes.keys().cloned());
    for path in &plan.removals { expected_entries.remove(path); }
    let actual_entries = staged.files().into_iter().map(str::to_owned).collect::<BTreeSet<_>>();
    if actual_entries != expected_entries { return Err(fail("생성 ASAR 내부 파일 구성이 구조 검사 결과와 다릅니다.")); }
    for (path, expected) in &plan.changes {
        if staged.read(path)? != *expected { return Err(fail(format!("생성 ASAR 변경 파일 검증 실패: {path}"))); }
    }
    let modified = plan.changes.keys().cloned().chain(plan.removals.iter().cloned()).collect::<BTreeSet<_>>();
    original.verify_unchanged_entries(&staged, &modified)?;
    let digest = sha(staged_path)?;
    Ok(digest)
}

fn validate_dynamic_generated_output(source_path: &Path, candidate_path: &Path, state: &Value) -> Result<()> {
    let set = dynamic_record_composition(state)?;
    let original_sha = state["originalSha256"].as_str()
        .ok_or_else(|| fail("구조 검증 원본 SHA-256이 없습니다."))?;
    let patched_sha = state["patchedSha256"].as_str()
        .ok_or_else(|| fail("구조 검증 결과 SHA-256이 없습니다."))?;
    if sha(source_path)? != original_sha {
        return Err(fail("구조 검증 결과를 재생성할 원본 백업이 변경됐습니다."));
    }
    let source = Archive::open(source_path)?;
    let module_ledger = module_ledger_from_state(state)?;
    let source_module_ledger = source_module_ledger_from_state(state)?;
    if module_ledger.is_some() || source_module_ledger.is_some()
        || !dynamic_module_file_paths(state)?.is_empty()
        || !dynamic_removed_files(state)?.is_empty()
        || !dynamic_officially_solved_modules(state)?.is_empty() {
        return validate_dynamic_module_output(&source, candidate_path, state, set);
    }
    let mut plan = compose_verified_selection(&source, source_path, set)?;
    attach_state_external_resources(&mut plan, state)?;
    let expected_revision_id = plan.revision_id.clone();
    if plan.version != state["version"]
        || plan.original_sha256 != original_sha
        || expected_revision_id != state["revisionId"].as_str().unwrap_or("")
        || plan.changed_file_hashes != dynamic_changed_file_hashes(state)? {
        return Err(fail("구조 검증 기록이 현재 패치 생성 결과와 일치하지 않습니다."));
    }
    let actual_sha = validate_generated_output(&source, candidate_path, &plan)?;
    if !actual_sha.eq_ignore_ascii_case(patched_sha) {
        return Err(fail("구조 검증 ASAR가 원본에서 재생성한 결과와 다릅니다."));
    }
    Ok(())
}

fn artifact_slice(archive: &Archive, base_changes: &BTreeMap<String, Vec<u8>>, paths: &[String]) -> Result<ModuleArtifact> {
    let mut files = BTreeMap::new();
    for path in paths {
        if let Some(bytes) = base_changes.get(path) {
            files.insert(path.clone(), bytes.clone());
        } else if archive.contains(path) {
            files.insert(path.clone(), archive.read(path)?);
        }
    }
    Ok(ModuleArtifact { files })
}

fn candidate_artifact_slice(archive: &Archive, paths: &[String]) -> Result<ModuleArtifact> {
    let mut files = BTreeMap::new();
    for path in paths {
        if archive.contains(path) { files.insert(path.clone(), archive.read(path)?); }
    }
    Ok(ModuleArtifact { files })
}

fn validate_dynamic_module_output(
    source: &Archive,
    candidate_path: &Path,
    state: &Value,
    set: PatchSet,
) -> Result<()> {
    let candidate = Archive::open(candidate_path)?;
    let version = state["version"].as_str().ok_or_else(|| fail("요청 모듈 상태의 앱 버전이 없습니다."))?;
    let patched_sha = state["patchedSha256"].as_str().ok_or_else(|| fail("요청 모듈 상태의 결과 지문이 없습니다."))?;
    if candidate.version()? != version || source.version()? != version {
        return Err(fail("요청 모듈 ASAR의 앱 버전이 원본과 다릅니다."));
    }
    // Patch 03 is a request-module layer, not a legacy static PatchSet. Build
    // the shared settings/base composition without forwarding the legacy 03
    // bit into the static installer; the module ledger is verified below.
    let selection = PatchSelection::parse_id(&set.id()).map_err(fail)?;
    let base_changes = crate::bundle_preview::compose_request_selection(
        source,
        set,
        selection.base_patch_set(),
    )?;
    let base_changed_file_hashes = base_changes
        .iter()
        .map(|(path, bytes)| (path.clone(), format!("{:X}", Sha256::digest(bytes))))
        .collect::<BTreeMap<_, _>>();
    let hashes = dynamic_changed_file_hashes(state)?;
    let module_paths = dynamic_module_file_paths(state)?;
    let removed = dynamic_removed_files(state)?;
    let ledger = module_ledger_from_state(state)?;
    if ledger.is_none() && !removed.is_empty() {
        return Err(fail("요청 모듈 ledger 없이 파일 삭제 기록이 있습니다."));
    }
    for record in ledger.iter().flat_map(|ledger| ledger.records.values()) {
        if record.file_paths.is_empty() || record.file_paths.iter().any(|path| !module_paths.contains(path)) {
            return Err(fail("요청 모듈 ledger에 유효한 파일 범위가 없습니다."));
        }
        let source_slice = artifact_slice(source, &base_changes, &record.file_paths)?;
        let result_slice = candidate_artifact_slice(&candidate, &record.file_paths)?;
        if source_slice.sha256() != record.source_sha256 || result_slice.sha256() != record.result_sha256 {
            return Err(fail(format!("요청 모듈 {}의 원본 또는 결과 파일 지문이 일치하지 않습니다.", record.id)));
        }
    }
    let removal_hash = |path: &str| format!("{:X}", Sha256::digest(format!("dino-patch03-removed-v1\0{path}").as_bytes()));
    for (path, expected_hash) in &hashes {
        if removed.contains(path) {
            if candidate.contains(path) || removal_hash(path) != *expected_hash {
                return Err(fail(format!("요청 모듈 삭제 파일 검증 실패: {path}")));
            }
            continue;
        }
        if module_paths.contains(path) {
            if !candidate.contains(path) || format!("{:X}", Sha256::digest(candidate.read(path)?)) != *expected_hash {
                return Err(fail(format!("요청 모듈 변경 파일 검증 실패: {path}")));
            }
            if ledger.is_none() && base_changed_file_hashes.get(path) != Some(expected_hash) {
                return Err(fail(format!("모듈 원장이 없는 파일 변경은 기본 패치 결과와 일치하지 않습니다: {path}")));
            }
        } else if base_changed_file_hashes.get(path) != Some(expected_hash)
            || !candidate.contains(path)
            || format!("{:X}", Sha256::digest(candidate.read(path)?)) != *expected_hash {
            return Err(fail(format!("기본 패치 변경 파일 지문이 일치하지 않습니다: {path}")));
        }
    }
    for (path, digest) in &base_changed_file_hashes {
        if !module_paths.contains(path) && hashes.get(path) != Some(digest) {
            return Err(fail(format!("기본 패치 파일이 요청 모듈 기록에서 누락됐습니다: {path}")));
        }
    }
    let expected_entries = source.files().into_iter().map(str::to_owned)
        .chain(hashes.keys().filter(|path| !removed.contains(*path)).cloned())
        .filter(|path| !removed.contains(path))
        .collect::<BTreeSet<_>>();
    let actual_entries = candidate.files().into_iter().map(str::to_owned).collect::<BTreeSet<_>>();
    if expected_entries != actual_entries {
        return Err(fail("요청 모듈 최종 ASAR 파일 구성이 변경 계획과 다릅니다."));
    }
    let modified = hashes.keys().cloned().collect::<BTreeSet<_>>();
    source.verify_unchanged_entries(&candidate, &modified)?;
    if !sha(candidate_path)?.eq_ignore_ascii_case(patched_sha) {
        return Err(fail("요청 모듈 최종 ASAR SHA-256이 설치 기록과 다릅니다."));
    }
    Ok(())
}

fn composition_state(
    root: &Path,
    set: PatchSet,
    revision: PatchRevision,
    original_sha: &str,
    patched_sha: &str,
    backup_file: Option<&str>,
) -> Value {
    let now = Utc::now();
    json!({
        "schemaVersion": 1,
        "target": root.to_string_lossy(),
        "version": revision.fingerprint.app_version,
        "patchVersion": PATCH_VERSION,
        "status": "APPLIED",
        "compositionId": set.id(),
        "revisionId": revision.id,
        "revisionNumber": revision.number,
        "originalSha256": original_sha,
        "patchedSha256": patched_sha,
        "backupId": now.format("%Y%m%dT%H%M%SZ").to_string(),
        "createdAt": now.to_rfc3339(),
        "backupFile": backup_file.map(Value::from).unwrap_or(Value::Null)
    })
}

fn validate_persisted_state(root: &Path, state: &Value) -> Result<PatchSet> {
    if state["target"] != root.to_string_lossy().as_ref()
        || state["patchVersion"] != PATCH_VERSION
        || !matches!(state["status"].as_str(), Some("APPLIED" | "UNPATCHED")) {
        return Err(fail("저장된 설치 상태의 대상·버전 또는 적용 상태를 확인할 수 없습니다."));
    }
    let set = state_composition(state)?;
    let version = state["version"].as_str().ok_or_else(|| fail("저장된 설치 버전이 없습니다."))?;
    let original = state["originalSha256"].as_str().ok_or_else(|| fail("저장된 원본 SHA-256이 없습니다."))?;
    let patched = state["patchedSha256"].as_str().ok_or_else(|| fail("저장된 결과 SHA-256이 없습니다."))?;
    if !valid_sha256(original) || !valid_sha256(patched) || original.eq_ignore_ascii_case(patched) {
        return Err(fail("저장된 원본 또는 결과 SHA-256 형식이 잘못됐습니다."));
    }
    if is_dynamic_record(state) {
        dynamic_record_composition(state)?;
    } else {
        let revision = recorded_revision(state, set)?;
        if revision.fingerprint.app_version != version
            || !original.eq_ignore_ascii_case(revision.fingerprint.original_sha256)
            || !patched.eq_ignore_ascii_case(revision.fingerprint.result_sha256) {
            return Err(fail("기존 등록 개정판 기록이 원본·결과 지문과 일치하지 않습니다."));
        }
    }
    let backup = backup_for_state(root, state)?;
    if sha(&backup)? != original {
        return Err(fail("저장된 원본 백업의 SHA-256이 일치하지 않습니다."));
    }
    Ok(set)
}

fn compatibility_for_record(root: &Path, state: &Value, current: &Archive) -> Result<Vec<PatchCompatibility>> {
    let source = if state["status"] == "APPLIED" {
        let backup = backup_for_state(root, state)?;
        Archive::open(&backup)?
    } else {
        current.clone()
    };
    Ok(compatibility_report(&source))
}

fn state_from_plan(
    root: &Path,
    set: PatchSet,
    plan: &GeneratedPatchPlan,
    patched_sha: &str,
    backup_file: Option<&str>,
) -> Value {
    let now = Utc::now();
    let changed_files = plan.changed_file_hashes.iter().map(|(path, digest)| json!({
        "path": path,
        "sha256": digest,
    })).collect::<Vec<_>>();
    let module_paths = plan.module_file_paths.iter().collect::<Vec<_>>();
    let removed_files = plan.removals.iter().collect::<Vec<_>>();
    let mut state = json!({
        "schemaVersion": DYNAMIC_STATE_SCHEMA,
        "compatibilityEngine": STRUCTURAL_ENGINE,
        "target": root.to_string_lossy(),
        "version": plan.version,
        "patchVersion": PATCH_VERSION,
        "status": "APPLIED",
        "compositionId": set.id(),
        "revisionId": plan.revision_id,
        "sourceGenerationSha256": plan.original_sha256,
        "originalSha256": plan.original_sha256,
        "patchedSha256": patched_sha,
        "changedFileHashes": changed_files,
        "moduleLedger": plan.module_ledger.clone(),
        "sourceModuleLedger": plan.source_module_ledger.clone(),
        "moduleFilePaths": module_paths,
        "removedFiles": removed_files,
        "officiallySolvedModules": plan.excluded_module_ids.clone(),
        "backupId": now.format("%Y%m%dT%H%M%SZ").to_string(),
        "createdAt": now.to_rfc3339(),
        "backupFile": backup_file,
    });
    if !plan.external_resources.entries.is_empty() {
        state["externalResources"] = plan.external_resources.ledger_json();
    }
    state
}

fn validate_dynamic_active_state(root: &Path, state: &Value) -> Result<(PatchSet, String)> {
    let set = dynamic_record_composition(state)?;
    if state["target"] != root.to_string_lossy().as_ref() {
        return Err(fail("구조 검증 기록이 다른 설치 경로를 가리킵니다."));
    }
    let version = state["version"].as_str().ok_or_else(|| fail("구조 검증 버전이 없습니다."))?;
    let original = state["originalSha256"].as_str().ok_or_else(|| fail("구조 검증 원본 지문이 없습니다."))?;
    let patched = state["patchedSha256"].as_str().ok_or_else(|| fail("구조 검증 결과 지문이 없습니다."))?;
    let backup_name = generation_backup_filename(version, original);
    if state["backupFile"].as_str() != Some(backup_name.as_str()) {
        return Err(fail("구조 검증 백업 파일이 원본 버전·세대와 일치하지 않습니다."));
    }
    let backup = backup_for_state(root, state)?;
    if sha(&backup)? != original {
        return Err(fail("구조 검증 원본 백업의 SHA-256이 일치하지 않습니다."));
    }
    let archive_path = archive_path(root);
    let archive = Archive::open(&archive_path)?;
    if archive.version()? != version {
        return Err(fail("구조 검증 기록과 현재 LilacAnime 버전이 다릅니다."));
    }
    let current_sha = sha(&archive_path)?;
    if state["status"] == "APPLIED" {
        validate_dynamic_generated_output(&backup, &archive_path, state)?;
    }
    match state["status"].as_str() {
        Some("APPLIED") if current_sha == patched => {}
        Some("UNPATCHED") if current_sha == original => {}
        _ => return Err(fail("현재 ASAR가 구조 검증 설치 기록의 원본 또는 결과 SHA-256과 다릅니다.")),
    }
    if state["status"] == "APPLIED" { validate_active_external_resources(root, state)?; }
    Ok((set, current_sha))
}

fn validate_active_external_resources(root: &Path, state: &Value) -> Result<()> {
    let plan = external_plan_from_state(Some(state))?;
    let data_root = state_root(root)?;
    for entry in &plan.entries {
        let (target, exists) = external_resource_target(root, &entry.relative_path)?;
        let actual = if exists { Some(external_resource_sha256(&target)?) } else { None };
        if actual != entry.result_sha256 {
            return Err(fail(format!("적용된 외부 리소스가 ledger 결과와 다릅니다: {}", entry.relative_path)));
        }
        if let (Some(original), Some(relative)) = (entry.original_sha256.as_deref(), entry.backup_relative_path.as_deref()) {
            let backup = existing_external_state_file(&data_root, relative)?
                .ok_or_else(|| fail(format!("외부 리소스 원본 백업이 없습니다: {}", entry.relative_path)))?;
            if external_resource_sha256(&backup)? != original {
                return Err(fail(format!("외부 리소스 원본 백업 SHA-256이 다릅니다: {}", entry.relative_path)));
            }
        }
    }
    Ok(())
}

fn transition_record_for_plan(
    root: &Path,
    previous: &Value,
    set: PatchSet,
    plan: &GeneratedPatchPlan,
    patched_sha: &str,
    backup_file: Option<&str>,
) -> Result<Value> {
    let (_, previous_patched_sha) = validate_transition_source(root, previous)
        .map(|set| (set, previous["patchedSha256"].as_str().unwrap_or_default().to_owned()))?;
    let mut next = state_from_plan(root, set, plan, patched_sha, backup_file);
    next["transactionType"] = json!("COMPOSITION_TRANSITION");
    next["previousState"] = previous.clone();
    next["previousPatchedSha256"] = json!(previous_patched_sha);
    Ok(next)
}

fn validate_transition_source_revision(root: &Path, state: &Value) -> Result<(PatchSet, PatchRevision)> {
    if state["schemaVersion"] != 1
        || state["target"] != root.to_string_lossy().as_ref()
        || state["patchVersion"] != PATCH_VERSION
        || state["status"] != "APPLIED"
    {
        return Err(fail("조합 전환의 기존 적용 기록을 검증할 수 없습니다."));
    }
    let set = state_composition(state)?;
    let revision = recorded_revision(state, set)?;
    let fingerprint = revision.fingerprint;
    if state["version"] != fingerprint.app_version {
        return Err(fail("조합 전환 기록의 LilacAnime 버전이 등록 개정판과 다릅니다."));
    }
    let backup = backup_for_state(root, state)?;
    if sha(&backup)? != fingerprint.original_sha256 {
        return Err(fail("기존 조합의 원본 백업이 검증되지 않았습니다."));
    }
    Ok((set, revision))
}

fn validate_transition_source(root: &Path, state: &Value) -> Result<PatchSet> {
    if is_dynamic_record(state) {
        if state["status"] != "APPLIED" {
            return Err(fail("조합 전환의 기존 구조 검증 상태가 적용 상태가 아닙니다."));
        }
        return validate_dynamic_active_state(root, state).map(|(set, _)| set);
    }
    validate_transition_source_revision(root, state).map(|(set, _)| set)
}

fn clean_transition_record(mut state: Value) -> Value {
    if let Some(object) = state.as_object_mut() {
        object.remove("transactionType");
        object.remove("previousState");
        object.remove("previousPatchedSha256");
    }
    state
}

fn clean_external_transaction_record(mut state: Value) -> Value {
    if let Some(object) = state.as_object_mut() { object.remove("externalTransaction"); }
    state
}

fn composition_transition_record(
    root: &Path,
    previous: &Value,
    set: PatchSet,
    revision: PatchRevision,
    original_sha: &str,
    patched_sha: &str,
    backup_file: Option<&str>,
) -> Result<Value> {
    let (_, old_revision) = validate_transition_source_revision(root, previous)?;
    let old_fingerprint = old_revision.fingerprint;
    let mut next = composition_state(root, set, revision, original_sha, patched_sha, backup_file);
    next["transactionType"] = json!("COMPOSITION_TRANSITION");
    next["previousState"] = previous.clone();
    next["previousPatchedSha256"] = json!(old_fingerprint.result_sha256);
    Ok(next)
}

fn install_verified_selection(root: &Path, set: PatchSet, manual: bool) -> Result<Status> {
    install_verified_selection_with_modules(
        root, set, manual, &patch03_registry::production_registry(),
        &BTreeSet::new(), &BTreeMap::new(),
    )
}

fn install_verified_selection_with_modules(
    root: &Path,
    set: PatchSet,
    manual: bool,
    registry: &ModuleRegistry<'_>,
    module_selection: &BTreeSet<String>,
    evidence: &BTreeMap<String, ModuleEvidence>,
) -> Result<Status> {
    #[cfg(feature = "isolated-validation-candidates")]
    assert_isolated_candidate_write_root(root)?;
    let current = inspect_with_registry(root, registry);
    if matches!(current.status.as_str(), "APPLIED" | "REVISION_UPDATE_AVAILABLE")
        && current.composition_id.as_deref() == Some(set.id().as_str())
    {
        let state = read_state(root)?.ok_or_else(|| fail("기존 적용 기록이 없습니다."))?;
        if is_dynamic_record(&state) {
            let (recorded_set, installed_sha) = validate_dynamic_active_state(root, &state)?;
            if recorded_set != set { return Err(fail("기존 구조 검증 조합이 선택 조합과 다릅니다.")); }
            let source = backup_for_state(root, &state)?;
            let previous_ledger = module_ledger_from_state(&state)?;
            let mut plan = compose_verified_selection_with_modules(
                &Archive::open(&source)?, &source, set, registry, module_selection,
                evidence, previous_ledger.as_ref(),
            )?;
            attach_registered_external_resources(root, Some(&state), &mut plan)?;
            if plan.revision_id == state["revisionId"].as_str().unwrap_or("")
                && installed_sha == state["patchedSha256"].as_str().unwrap_or("") {
                return Ok(Status::new("ALREADY_APPLIED", &current.version, "선택 조합과 구조 검증 개정 상태가 이미 적용돼 있습니다.")
                    .with_composition(set).with_revision_id(plan.revision_id));
            }
            if !manual {
                return Ok(Status::new("REVISION_UPDATE_AVAILABLE", &current.version,
                    "선택 조합의 구조 생성 결과가 변경됐습니다. 수동 확인 후 새 원본 기준으로 전환할 수 있습니다.")
                    .with_composition(set).with_revision_id(plan.revision_id));
            }
        } else {
            let installed_revision = recorded_revision(&state, set)?;
            let original_sha = state["originalSha256"].as_str().unwrap_or("");
            let structural_refresh_available = structurally_refreshable(set, &current.compatibility);
            if structural_refresh_available {
                if !manual {
                    return Ok(Status::new(
                        "REVISION_UPDATE_AVAILABLE",
                        &current.version,
                        format!("기존 {} 등록 결과를 현재 구조 기반 생성 결과와 대조할 수 있습니다. 갱신하려면 수동 적용을 선택하세요.", set.id()),
                    ).with_composition(set).with_revision(installed_revision));
                }
            } else {
                let latest = patch_set::latest_installable_revision_for(set, &current.version, original_sha)
                    .ok_or_else(|| fail("선택한 조합에 설치 가능한 개정판이 없습니다."))?;
                if installed_revision.id == latest.id {
                    return Ok(Status::new("ALREADY_APPLIED", &current.version, "선택한 조합과 개정판이 이미 적용돼 있습니다.")
                        .with_composition(set).with_revision(installed_revision));
                }
                if !manual {
                    return Ok(Status::new(
                        "REVISION_UPDATE_AVAILABLE",
                        &current.version,
                        format!("{} 조합의 {} 개정판이 적용돼 있습니다. 검증된 {} 개정판으로 바꾸려면 수동 적용을 선택하세요.", set.id(), installed_revision.id, latest.id),
                    ).with_composition(set).with_revision(installed_revision));
                }
            }
        }
    } else if !matches!(current.status.as_str(), "UNPATCHED" | "APPLIED" | "REVISION_UPDATE_AVAILABLE") {
        return Ok(current);
    }
    if current.manually_uninstalled && !manual {
        return Ok(current);
    }

    let root = installed_root(root)?;
    assert_not_running(&root)?;
    let archive_file = archive_path(&root);
    let installed_sha = sha(&archive_file)?;
    let previous = read_state(&root)?;
    let transitioning = matches!(current.status.as_str(), "APPLIED" | "REVISION_UPDATE_AVAILABLE");
    let same_version_previous = previous
        .as_ref()
        .filter(|state| state["version"].as_str() == Some(current.version.as_str())
            && state["originalSha256"].as_str() == Some(installed_sha.as_str()));
    let (source_file, previous_set) = if transitioning {
        let previous = previous.as_ref().ok_or_else(|| fail("기존 적용 기록이 없습니다."))?;
        let old_set = validate_transition_source(&root, previous)?;
        if installed_sha != previous["patchedSha256"].as_str().unwrap_or("") {
            return Err(fail("조합 전환 직전에 현재 ASAR가 기존 적용 기록과 달라졌습니다."));
        }
        (backup_for_state(&root, previous)?, Some(old_set))
    } else {
        if let Some(previous) = previous.as_ref() {
            let current_source_reassessed = current.status == "UNPATCHED"
                && current.compatibility.iter().any(|item| {
                    item.composition_id == set.id() && item.state == "APPLICABLE"
                });
            if same_version_previous.is_none() && !current_source_reassessed {
                validate_persisted_state(&root, previous).map_err(|error| {
                    fail(format!("이전 원본 세대 상태 또는 백업 검증 실패: {error}"))
                })?;
            }
        }
        (archive_file.clone(), None)
    };

    let previous_module_ledger = previous.as_ref()
        .map(module_ledger_from_state).transpose()?.flatten();
    let mut plan = compose_verified_selection_with_modules(
        &Archive::open(&source_file)?, &source_file, set, registry, module_selection,
        evidence, previous_module_ledger.as_ref(),
    )?;
    attach_registered_external_resources(&root, previous.as_ref(), &mut plan)?;

    let data_root = ensure_state_dir(&root)?;
    let original_sha = plan.original_sha256.as_str();
    let (backup, backup_file) = if let Some(previous) = same_version_previous {
        let previous_path = backup_for_state(&root, previous)?;
        if sha(&previous_path)? != original_sha {
            return Err(fail("기존 원본 백업이 선택 조합의 공식 원본 지문과 다릅니다."));
        }
        let filename = generation_backup_filename(&plan.version, original_sha);
        let path = data_root.join(&filename);
        if path != previous_path {
            if entry_exists(&path)? {
                if sha(&path)? != original_sha {
                    return Err(fail("현재 원본 세대 백업이 다른 파일과 충돌합니다. 기존 백업을 덮어쓰지 않습니다."));
                }
            } else {
                copy_new(&previous_path, &path)?;
            }
        }
        (path, Some(filename))
    } else {
        let filename = generation_backup_filename(&plan.version, original_sha);
        let path = data_root.join(&filename);
        if entry_exists(&path)? {
            if sha(&path)? != original_sha {
                return Err(fail("같은 버전의 다른 원본 세대 백업과 충돌합니다. 기존 파일을 덮어쓰지 않습니다."));
            }
        } else {
            copy_new(&source_file, &path)?;
        }
        (path, Some(filename))
    };
    if sha(&backup)? != original_sha {
        return Err(fail("선택 조합 설치 전 원본 백업 SHA-256 검증에 실패했습니다."));
    }

    let temp = root.join("resources").join("app.asar.dino-writing");
    if entry_exists(&temp)? {
        return Err(fail("이전 패치 임시 파일이 있어 중단합니다."));
    }
    let source_archive = Archive::open(&source_file)?;
    source_archive
        .write_modified_with_removals(&temp, &plan.changes, &plan.removals)
        .map_err(|error| fail(format!("패치 ASAR 임시 파일 생성 또는 검증에 실패했습니다: {error}")))?;
    let expected_sha = validate_generated_output(&source_archive, &temp, &plan)?;
    if sha(&source_file)? != original_sha { return Err(fail("선택 조합 생성 중 원본 SHA-256이 바뀌었습니다.")); }
    if sha(&archive_file)? != installed_sha {
        return Err(fail("조합 준비 중 설치된 ASAR가 변경됐습니다."));
    }

    let pending_path = data_root.join("pending.json");
    if entry_exists(&pending_path)? {
        return Err(fail("이전 패치 복구 기록이 남아 있습니다."));
    }
    if let Some(previous) = previous.as_ref() {
        archive_transition_state(&root, previous)?;
    }
    let mut next = if transitioning {
        let previous = previous.as_ref().ok_or_else(|| fail("조합 전환의 기존 상태가 없습니다."))?;
        if previous_set.is_none() {
            return Err(fail("조합 전환의 기존 조합이 없습니다."));
        }
        transition_record_for_plan(&root, previous, set, &plan, &expected_sha, backup_file.as_deref())?
    } else {
        state_from_plan(&root, set, &plan, &expected_sha, backup_file.as_deref())
    };
    let prepared_external = prepare_external_transaction(&root, &data_root, previous.as_ref(), &plan.external_resources)?;
    if !prepared_external.journal.files.is_empty() {
        next["externalTransaction"] = prepared_external.journal.to_json();
    }
    write_json_atomic(&pending_path, &next)?;
    if !prepared_external.journal.files.is_empty() {
        materialize_external_transaction(&root, &data_root, &prepared_external)?;
        reconcile_external_transaction(&root, &data_root, &prepared_external.journal, true)?;
    }
    #[cfg(test)]
    if !prepared_external.journal.files.is_empty()
        && FAIL_NEXT_AFTER_EXTERNAL_RECONCILE.swap(false, Ordering::SeqCst) {
        return Err(fail("검사 전용 외부 리소스 적용 직후 작업 중단 주입"));
    }
    fs::rename(&temp, &archive_file)
        .map_err(|error| fail(format!("패치 ASAR 교체에 실패했습니다: {error}")))?;
    if sha(&archive_file)? != expected_sha {
        return Err(fail("조합 전환 후 결과 SHA-256 검증에 실패했습니다. 복구 기록을 보존합니다."));
    }
    #[cfg(test)]
    if FAIL_NEXT_AFTER_ASAR_SWAP.swap(false, Ordering::SeqCst) {
        return Err(fail("검사 전용 ASAR 교체 직후 작업 중단 주입"));
    }
    let committed = clean_external_transaction_record(clean_transition_record(next));
    write_state(&root, &committed)?;
    if !prepared_external.journal.files.is_empty() {
        cleanup_external_transaction(&root, &data_root, &prepared_external.journal, true)?;
    }
    fs::remove_file(&pending_path)?;
    let after = inspect_with_registry(&root, registry);
    if after.status != "APPLIED" || after.composition_id.as_deref() != Some(set.id().as_str()) {
        return Err(fail(format!("선택 조합 적용 후 상태 재검사 실패: {}", after.reason)));
    }
    Ok(after)
}

fn read_state_file(root:&Path,path:&Path)->Result<Value>{
    asar::file_only(path)?;
    let metadata=fs::metadata(path)?;
    if metadata.len()>1024*1024 {return Err(fail("상태 기록이 너무 큽니다."));}
    let state:Value=serde_json::from_slice(&fs::read(path)?)?;
    if state["target"]!=root.to_string_lossy().as_ref(){
        return Err(fail("상태 기록이 다른 설치 폴더를 가리킵니다."));
    }
    match state["schemaVersion"].as_u64() {
        Some(1) => {}
        Some(DYNAMIC_STATE_SCHEMA) if is_dynamic_record(&state) => { dynamic_record_composition(&state)?; }
        _ => return Err(fail("지원하지 않는 상태 기록 버전입니다.")),
    }
    Ok(state)
}
fn backup_for_state(root:&Path,state:&Value)->Result<PathBuf>{
    let base=state_root(root)?;
    if let Some(filename)=state["backupFile"].as_str(){
        let version=state["version"].as_str().ok_or_else(||fail("백업 버전 기록이 없습니다."))?;
        let expected = if is_dynamic_record(state) {
            let original = state["originalSha256"].as_str().ok_or_else(|| fail("구조 검증 원본 SHA-256이 없습니다."))?;
            vec![generation_backup_filename(version, original)]
        } else {
            let mut expected = vec![backup_filename(version)];
            if let Some(original) = state["originalSha256"].as_str().filter(|value| valid_sha256(value)) {
                expected.push(generation_backup_filename(version, original));
            }
            expected
        };
        if !expected.iter().any(|candidate| filename == candidate) {
            return Err(fail("백업 파일명이 상태 기록과 일치하지 않습니다."));
        }
        Ok(base.join(filename))
    }else{
        Ok(base.join("original-app.asar"))
    }
}
fn write_state(root:&Path,state:&Value)->Result<()>{
    let version=state["version"].as_str().ok_or_else(||fail("상태 버전 기록이 없습니다."))?;
    let filename=if is_dynamic_record(state) {
        let original = state["originalSha256"].as_str().ok_or_else(|| fail("구조 검증 원본 SHA-256이 없습니다."))?;
        generation_state_filename(version, original)
    } else if state["backupFile"].is_string(){
        state_filename(version)
    }else {"state.json".into()};
    write_json_atomic(&state_root(root)?.join(filename),state)
}

fn archive_transition_state(root: &Path, state: &Value) -> Result<PathBuf> {
    let data = state_root(root)?;
    asar::dir_only(&data)?;
    let serialized = serde_json::to_vec_pretty(state)?;
    let digest = format!("{:X}", Sha256::digest(&serialized));
    let archived = data.join(format!("state-history-{}.json", &digest[..32]));
    if entry_exists(&archived)? {
        asar::file_only(&archived)?;
        if fs::read(&archived)? != serialized {
            return Err(fail("조합 전환 이력 파일이 기존 기록과 충돌합니다."));
        }
        return Ok(archived);
    }
    write_json_atomic(&archived, state)?;
    if fs::read(&archived)? != serialized {
        return Err(fail("조합 전환 이력 기록 검증에 실패했습니다."));
    }
    Ok(archived)
}
fn read_state(root:&Path)->Result<Option<Value>>{
    let directory=state_root(root)?;
    if !directory.exists(){return Ok(None);}
    asar::dir_only(&directory)?;
    // A new official update has a fresh state + original backup, while every
    // older version's state/backup remains untouched for forensics or rollback.
    let archive_path = archive_path(root);
    let version=Archive::open(&archive_path)?.version()?;
    let actual_sha=sha(&archive_path)?;
    let legacy=directory.join("state.json");
    let mut same_version=Vec::<(String,Value)>::new();
    let mut other_versions=Vec::<(String,Value)>::new();
    let mut slots=0usize;
    for entry in fs::read_dir(&directory)?{
        let entry=entry?;
        let name=entry.file_name().to_string_lossy().into_owned();
        let is_static = name.starts_with("state-") && name.ends_with(".json") && name.len()==35;
        let is_generation = name.starts_with("state-") && name.ends_with(".json") && name.len()==52;
        if !is_static && !is_generation {continue;}
        slots+=1;
        if slots>256{return Err(fail("상태 기록이 너무 많아 자동 판별을 중단했습니다."));}
        let candidate=read_state_file(root,&entry.path())?;
        let recorded_version=candidate["version"].as_str().ok_or_else(||fail("상태 버전이 없습니다."))?;
        let expected_name=if is_dynamic_record(&candidate) {
            generation_state_filename(recorded_version,
                candidate["originalSha256"].as_str().ok_or_else(||fail("원본 SHA-256이 없습니다."))?)
        } else {
            state_filename(recorded_version)
        };
        if name!=expected_name {return Err(fail("상태 기록 파일명과 기록된 원본 세대가 일치하지 않습니다."));}
        let created=candidate["createdAt"].as_str().unwrap_or("").to_owned();
        if recorded_version==version {
            same_version.push((created,candidate));
        } else {
            other_versions.push((created,candidate));
        }
    }
    if legacy.exists(){
        let previous=read_state_file(root,&legacy)?;
        if previous["version"].as_str()==Some(version.as_str()) {
            same_version.push((previous["createdAt"].as_str().unwrap_or("").to_owned(),previous));
        } else {
            other_versions.push((previous["createdAt"].as_str().unwrap_or("").to_owned(),previous));
        }
    }
    let matches_active = |state: &Value| match state["status"].as_str() {
        Some("APPLIED") => state["patchedSha256"].as_str()==Some(actual_sha.as_str()),
        Some("UNPATCHED") => state["originalSha256"].as_str()==Some(actual_sha.as_str()),
        _ => false,
    };
    let active = same_version.iter().filter(|(_,state)| matches_active(state)).collect::<Vec<_>>();
    if active.len()>1 {return Err(fail("현재 ASAR와 일치하는 상태 기록이 여러 개여서 자동 판별을 중단했습니다."));}
    if let Some((_,state))=active.first() {return Ok(Some((*state).clone()));}
    same_version.sort_by(|left,right| right.0.cmp(&left.0));
    if let Some((_,value))=same_version.into_iter().next() {return Ok(Some(value));}
    other_versions.sort_by(|left,right| right.0.cmp(&left.0));
    Ok(other_versions.into_iter().next().map(|(_,value)|value))
}

fn check_pending(root:&Path)->Result<bool>{
    let marker=state_root(root)?.join("pending.json");
    if !marker.exists(){return Ok(false);}
    asar::file_only(&marker)?;
    Ok(true)
}

fn archive_path(root:&Path)->PathBuf{root.join("resources").join("app.asar")}

fn entry_exists(path:&Path)->Result<bool>{
    match fs::symlink_metadata(path){
        Ok(_)=>Ok(true),
        Err(error) if error.kind()==std::io::ErrorKind::NotFound=>Ok(false),
        Err(error)=>Err(error.into()),
    }
}

fn copying_stage_path(destination:&Path)->Result<PathBuf>{
    let name=destination.file_name().and_then(|value|value.to_str())
        .ok_or_else(||fail("임시 복사 파일명을 확인할 수 없습니다."))?;
    Ok(destination.with_file_name(format!(".{name}.dino-copying")))
}

fn orphan_transaction_stage(root:&Path)->Result<Option<String>>{
    let resources=root.join("resources");
    for name in [
        "app.asar.dino-writing",
        "app.asar.dino-restore",
        ".app.asar.dino-restore.dino-copying",
    ]{
        let path=resources.join(name);
        if entry_exists(&path)?{
            asar::file_only(&path)?;
            return Ok(Some(name.to_owned()));
        }
    }

    let data=state_root(root)?;
    if !entry_exists(&data)?{return Ok(None);}
    asar::dir_only(&data)?;
    for entry in fs::read_dir(&data)?{
        let entry=entry?;
        let name=entry.file_name().to_string_lossy().into_owned();
        let backup_copy=name.starts_with(".original-") && name.ends_with(".asar.dino-copying");
        let json_copy=name=="pending.json.writing" || name=="state.json.writing"
            || (name.starts_with("state-") && name.ends_with(".json.writing"));
        if backup_copy || json_copy{
            asar::file_only(&entry.path())?;
            return Ok(Some(name));
        }
    }
    Ok(None)
}

fn recovery_stage(
    root:&Path,
    pending:&Value,
    current_sha:&str,
    original_sha:&str,
    patched_sha:&str,
)->Result<Option<PathBuf>>{
    let resources=root.join("resources");
    let writing=resources.join("app.asar.dino-writing");
    let restoring=resources.join("app.asar.dino-restore");
    let restore_copying=copying_stage_path(&restoring)?;
    if entry_exists(&restore_copying)?{
        asar::file_only(&restore_copying)?;
        return Err(fail("복원 임시 파일을 만드는 중단 흔적이 있어 복구 기록을 보존합니다."));
    }

    let data=state_root(root)?;
    if entry_exists(&data)?{
        asar::dir_only(&data)?;
        for entry in fs::read_dir(&data)?{
            let entry=entry?;
            let name=entry.file_name().to_string_lossy().into_owned();
            let backup_copy=name.starts_with(".original-") && name.ends_with(".asar.dino-copying");
            let json_copy=name=="pending.json.writing" || name=="state.json.writing"
                || (name.starts_with("state-") && name.ends_with(".json.writing"));
            if backup_copy || json_copy{
                asar::file_only(&entry.path())?;
                return Err(fail(format!("상태 임시 파일 {name}이 남아 있어 복구 기록을 보존합니다.")));
            }
        }
    }

    let writing_exists=entry_exists(&writing)?;
    let restoring_exists=entry_exists(&restoring)?;
    if writing_exists{asar::file_only(&writing)?;}
    if restoring_exists{asar::file_only(&restoring)?;}
    match (pending["status"].as_str(),current_sha){
        (Some("APPLIED"),current) if current==original_sha=>{
            if restoring_exists{return Err(fail("적용 전 복구 상태와 원본 복원 임시 파일이 충돌합니다."));}
            if writing_exists{
                if sha(&writing)?!=patched_sha{return Err(fail("패치 적용 임시 파일이 복구 기록과 다릅니다."));}
                Ok(Some(writing))
            }else{Ok(None)}
        }
        (Some("APPLIED"),current) if current==patched_sha=>{
            if writing_exists || restoring_exists{return Err(fail("적용 후 예상하지 않은 ASAR 임시 파일이 남아 있습니다."));}
            Ok(None)
        }
        (Some("UNPATCHED"),current) if current==patched_sha=>{
            if writing_exists{return Err(fail("해제 전 복구 상태와 패치 적용 임시 파일이 충돌합니다."));}
            if restoring_exists{
                if sha(&restoring)?!=original_sha{return Err(fail("원본 복원 임시 파일이 백업과 다릅니다."));}
                Ok(Some(restoring))
            }else{Ok(None)}
        }
        (Some("UNPATCHED"),current) if current==original_sha=>{
            if writing_exists || restoring_exists{return Err(fail("복원 후 예상하지 않은 ASAR 임시 파일이 남아 있습니다."));}
            Ok(None)
        }
        _=>Err(fail("복구 상태와 현재 원본 파일이 일치하지 않습니다.")),
    }
}

pub fn inspect(root: &Path) -> Status {
    inspect_with_registry(root, &patch03_registry::production_registry())
}

fn inspect_with_registry(root:&Path, registry: &ModuleRegistry<'_>)->Status {
    let result=(||->Result<Status>{
        let root=installed_root(root)?;
        let archive=Archive::open(&archive_path(&root))?;
        let version=archive.version()?;
        if check_pending(&root)? {
            return Ok(Status::new("PARTIAL_OR_UNKNOWN",&version,
                "이전 패치 작업 기록 pending.json이 남아 있습니다. 수동 복구 검증 전에는 원본을 변경하지 않습니다."));
        }
        if let Some(name)=orphan_transaction_stage(&root)?{
            return Ok(Status::new("PARTIAL_OR_UNKNOWN",&version,format!(
                "미완료 임시 파일 {name}이 남아 있습니다. 원본을 변경하지 않고 임시 파일과 실제 상태를 확인해야 합니다.")));
        }
        let actual=sha(&archive_path(&root))?;
        if let Some(state)=read_state(&root)? {
            if state["patchVersion"]!=PATCH_VERSION {
                return Ok(Status::new("PARTIAL_OR_UNKNOWN",&version,
                    "설치 기록의 DinoPatch 버전이 현재 관리자와 다릅니다. 이전 기록과 백업은 보존합니다."));
            }
            if state["version"]!=version {
                let still_recorded_patch = state["status"] == "APPLIED"
                    && state["patchedSha256"].as_str() == Some(actual.as_str());
                if !still_recorded_patch && !has_patch_runtime_markers(&archive) {
                    let compatibility=compatibility_report_with_registry(&archive, registry);
                    if compatibility.iter().any(|item| item.state=="APPLICABLE") {
                        let mut updated=Status::new("UNPATCHED",&version,
                            format!("현재 ASAR가 이전 v{} 기록과 다른 원본 세대입니다. 현재 구조 검사를 다시 수행했고 이전 상태와 백업은 별도로 보존합니다.",
                                state["version"].as_str().unwrap_or("?")))
                            .with_compatibility(compatibility);
                        updated.manually_uninstalled=state["status"]=="UNPATCHED";
                        return Ok(updated);
                    }
                }
                return Ok(Status::new("PARTIAL_OR_UNKNOWN",&version,
                    format!("설치 기록은 v{} 원본 세대에 속하고 현재 앱 버전은 v{version}입니다. 새 구조가 호환되지 않거나 이전 기록 검증에 실패했습니다. 기존 백업은 보존합니다.",
                        state["version"].as_str().unwrap_or("?"))));
            }
            let original=state["originalSha256"].as_str().unwrap_or("");
            let patched=state["patchedSha256"].as_str().unwrap_or("");
            let composition = match state_composition(&state) {
                Ok(set) => set,
                Err(error) => {
                    return Ok(Status::new(
                        "PARTIAL_OR_UNKNOWN",
                        &version,
                        format!("패치 조합 기록을 검증할 수 없습니다: {error}"),
                    ));
                }
            };
            if state["status"]=="APPLIED"{
                if actual!=patched {
                    if !has_patch_runtime_markers(&archive) {
                        let compatibility=compatibility_report_with_registry(&archive, registry);
                        if compatibility.iter().any(|item| item.state=="APPLICABLE") {
                            let mut updated=Status::new("UNPATCHED",&version,
                                "현재 ASAR가 기록된 원본·패치본과 달라 새 원본 세대로 구조를 다시 검사했습니다. 새 세대는 자동 적용하지 않습니다.")
                                .with_compatibility(compatibility);
                            updated.manually_uninstalled=false;
                            return Ok(updated);
                        }
                    }
                    return Ok(Status::new("CONFLICT",&version,"현재 ASAR가 기록된 패치본과 다르고 구조 재검사도 통과하지 못했습니다."));
                }
                let backup=backup_for_state(&root,&state)?;
                if sha(&backup)?!=original {return Ok(Status::new("PARTIAL_OR_UNKNOWN",&version,"원본 ASAR 백업을 검증할 수 없습니다."));}
                if state["compositionId"].is_string() {
                    if is_dynamic_record(&state) {
                        let (recorded_set, _) = validate_dynamic_active_state(&root, &state)?;
                        let source = Archive::open(&backup)?;
                        let plan = compose_plan_from_state(&source, &backup, recorded_set, &state, registry)?;
                        let update_available = plan.revision_id != state["revisionId"].as_str().unwrap_or("");
                        let status = if update_available { "REVISION_UPDATE_AVAILABLE" } else { "APPLIED" };
                        let reason = if update_available {
                            "현재 원본에 대한 구조 패치 생성 결과가 기존 적용 기록과 달라졌습니다. 수동 전환으로 갱신할 수 있습니다.".to_owned()
                        } else {
                            format!("선택 조합 {}의 구조 연결, 결과 파일, 원본 세대 백업을 확인했습니다.", recorded_set.id())
                        };
                        return Ok(Status::new(status, &version, reason)
                            .with_composition(recorded_set)
                            .with_revision_id(plan.revision_id)
                            .with_compatibility(compatibility_report_with_registry(&source, registry)));
                    }
                    let revision = recorded_revision(&state, composition)?;
                    let latest = patch_set::latest_installable_revision_for(
                        composition,
                        &version,
                        original,
                    );
                    let compatibility = compatibility_report_with_registry(&Archive::open(&backup)?, registry);
                    let structural_refresh_available = structurally_refreshable(composition, &compatibility);
                    let update_available = structural_refresh_available
                        || (patch_set::new_install_allowed(composition)
                            && latest.is_some_and(|item| item.number > revision.number));
                    let status = if update_available {
                        "REVISION_UPDATE_AVAILABLE"
                    } else {
                        "APPLIED"
                    };
                    let reason = if update_available {
                        if structural_refresh_available {
                            format!("기존 {} 등록 기록을 현재 구조 기반 생성 결과와 대조할 수 있습니다. 수동 적용으로 안전하게 갱신하세요.", composition.id())
                        } else {
                            let latest = latest.expect("checked as present");
                            format!("선택 조합 {}의 {} 개정판과 원본 백업을 확인했습니다. 검증된 {} 개정판으로 전환할 수 있습니다.", composition.id(), revision.id, latest.id)
                        }
                    } else {
                        format!("선택 조합 {} {} 적용 및 원본 백업 무결성 확인 완료", composition.id(), revision.id)
                    };
                    return Ok(Status::new(status, &version, reason)
                        .with_composition(composition)
                        .with_revision(revision)
                        .with_compatibility(compatibility));
                }
                // A user's older verified patch is still safe to uninstall.
                // Never silently replace it, but make the newly embedded
                // integrated/quality runtime available as an explicit choice.
                let bridge_current=archive.read("src/patch03-bridge.js").ok()
                    .as_deref()==Some(PATCH_BRIDGE);
                let css_current=archive.read("src/integrated-search.css").ok()
                    .as_deref()==Some(INTEGRATED_CSS);
                if !bridge_current || !css_current {
                    return Ok(Status::new("APPLIED",&version,
                        "검증된 기존 디노 패치가 적용돼 있습니다. 새 전역 통합 기능을 사용하려면 [디노 패치 해제] 후 [디노 패치 수동 적용]을 누르세요.")
                        .with_composition(composition));
                }
                return Ok(Status::new("APPLIED",&version,"최신 디노 패치 및 원본 백업 무결성 확인 완료")
                    .with_composition(composition));
            }
            if state["status"]=="UNPATCHED" {
                if actual!=original {
                    if !has_patch_runtime_markers(&archive) {
                        let compatibility=compatibility_report_with_registry(&archive, registry);
                        if compatibility.iter().any(|item| item.state=="APPLICABLE") {
                            let mut updated=Status::new("UNPATCHED",&version,
                                "수동 해제 기록 뒤 새 원본 SHA-256 세대를 감지했습니다. 저장된 설정에 따라 자동 재적용하지 않고 현재 구조만 판정했습니다.")
                                .with_compatibility(compatibility);
                            updated.manually_uninstalled=true;
                            return Ok(updated);
                        }
                    }
                    return Ok(Status::new("CONFLICT",&version,"수동 해제 후 현재 ASAR가 원본 기록과 다르고 새 구조 검사도 통과하지 못했습니다."));
                }
                if state["compositionId"].is_string() {
                    let backup = backup_for_state(&root, &state)?;
                    if sha(&backup)? != original {
                        return Ok(Status::new(
                            "PARTIAL_OR_UNKNOWN",
                            &version,
                            "선택 조합의 원본 백업을 검증할 수 없습니다.",
                        ));
                    }
                }
                let mut item=Status::new("UNPATCHED",&version,"수동 해제 상태를 보존합니다.");
                item.manually_uninstalled=true;
                item.composition_id = Some(composition.id());
                if state["revisionId"].is_string() {
                    item.revision_id = state["revisionId"].as_str().map(str::to_owned);
                }
                if is_dynamic_record(&state) {
                    item.revision_id = state["revisionId"].as_str().map(str::to_owned);
                }
                item.compatibility=compatibility_report_with_registry(&archive, registry);
                return Ok(item);
            }
            return Ok(Status::new("PARTIAL_OR_UNKNOWN",&version,"패치 기록 상태 값이 올바르지 않습니다."));
        }
        if has_patch_runtime_markers(&archive) {
            return Ok(Status::new("PARTIAL_OR_UNKNOWN",&version,"기존 패치 모듈은 있으나 검증된 패치 기록이 없습니다."));
        }
        let compatibility=compatibility_report_with_registry(&archive, registry);
        if compatibility.iter().any(|item| item.state=="APPLICABLE") {
            Ok(Status::new("UNPATCHED",&version,
                "앱 식별과 ASAR 구조를 확인했습니다. 각 조합의 패치 연결 호환 상태를 검사했습니다.")
                .with_compatibility(compatibility))
        } else {
            let reason=compatibility.iter().find(|item| item.state=="INCOMPATIBLE")
                .map(|item| item.reason.clone())
                .unwrap_or_else(|| "적용 가능한 패치 조합이 없습니다.".into());
            Ok(Status::new("UNSUPPORTED",&version,reason).with_compatibility(compatibility))
        }
    })();
    let mut status = match result {
        Ok(value)=>value,
        Err(err)=>Status::new("PARTIAL_OR_UNKNOWN","",err.to_string()),
    };
    if let Ok(root) = installed_root(root) {
        let state = read_state(&root).ok().flatten();
        let ledger = state.as_ref().and_then(|record| module_ledger_from_state(record).ok().flatten());
        let active_request_modules = state.as_ref().is_some_and(|record| {
            is_dynamic_record(record)
                && (record["moduleLedger"].is_object()
                    || record["officiallySolvedModules"].as_array().is_some_and(|ids| !ids.is_empty()))
        });
        let archive_path = state.as_ref().and_then(|record| {
            (record["status"] == "APPLIED"
                && record["patchedSha256"].as_str().is_some_and(|digest| {
                    sha(&archive_path(&root)).ok().as_deref() == Some(digest)
                }))
                .then(|| backup_for_state(&root, record).ok())
                .flatten()
        }).unwrap_or_else(|| archive_path(&root));
        if let Ok(archive) = Archive::open(&archive_path) {
            let module_request_set = PatchSet::parse_id("03").expect("static request-set id");
            let base = None;
            if let Ok((modules, _)) = request_module_statuses_for_source(
                &archive, module_request_set, base, registry, ledger.as_ref(),
            ) {
                let requested_module_ids = state.as_ref().and_then(|record| {
                    let mut ids = module_ledger_from_state(record).ok().flatten()
                        .map(|ledger| ledger.records.keys().cloned().collect::<BTreeSet<_>>())
                        .unwrap_or_default();
                    if let Ok(excluded) = dynamic_officially_solved_modules(record) {
                        ids.extend(excluded);
                    }
                    Some(ids)
                }).unwrap_or_default();
                status = status.with_request_modules(modules, active_request_modules, requested_module_ids);
            }
        }
    }
    status
}

fn ensure_state_dir(root:&Path)->Result<PathBuf>{
    let data=state_root(root)?;
    let appdata=appdata()?;
    let parent=appdata.join("DinoPatchManager");
    let installed=parent.join("installed-asar");
    for folder in [&parent,&installed,&data] {
        if folder.exists(){asar::dir_only(folder)?;}
        else {fs::create_dir(folder)?; asar::dir_only(folder)?;}
    }
    Ok(data)
}

fn write_json_atomic(path:&Path, data:&Value)->Result<()> {
    if path.exists(){asar::file_only(path)?;}
    let stage=path.with_extension("json.writing");
    let mut out=OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(&stage)
        .map_err(|error| fail(format!("설치 상태 임시 기록을 만들지 못했습니다: {error}")))?;
    let bytes=serde_json::to_vec_pretty(data)?;
    let outcome=(||->Result<()>{
        out.write_all(&bytes)?;
        out.sync_all()?;
        drop(out);
        fs::rename(&stage,path)
            .map_err(|error| fail(format!("설치 상태 기록을 확정하지 못했습니다: {error}")))?;
        Ok(())
    })();
    if outcome.is_err(){let _=fs::remove_file(stage);}
    outcome
}

fn copy_new(source:&Path,destination:&Path)->Result<()> {
    copy_new_with(source,destination,|input,output|std::io::copy(input,output))
}

fn copy_new_with(
    source:&Path,
    destination:&Path,
    copy:impl FnOnce(&mut File,&mut File)->std::io::Result<u64>,
)->Result<()> {
    asar::file_only(source)?;
    let expected=sha(source)?;
    if entry_exists(destination)?{
        return Err(fail("복사 대상 파일이 이미 있어 덮어쓰지 않습니다."));
    }
    let stage=copying_stage_path(destination)?;
    let stage_file=OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(&stage)
        .map_err(|error| fail(format!("원본 백업 임시 파일을 만들지 못했습니다: {error}")))?;
    let stage_for_copy=stage.clone();
    let result=(move ||->Result<()>{
        let mut input=File::open(source)?;
        let mut output=stage_file;
        copy(&mut input,&mut output)?;
        output.sync_all()?;
        drop(output);
        if sha(&stage_for_copy)?!=expected || sha(source)?!=expected{
            return Err(fail("복사 중 원본 또는 임시 파일의 SHA-256이 달라졌습니다."));
        }
        // A same-directory hard link publishes the fully written file without
        // replacing a destination that appeared after the initial check.
        fs::hard_link(&stage_for_copy,destination)
            .map_err(|error| fail(format!("검증된 원본 백업을 확정하지 못했습니다: {error}")))?;
        fs::remove_file(&stage_for_copy)?;
        Ok(())
    })();
    if result.is_err(){let _=fs::remove_file(&stage);}
    result
}

#[cfg(windows)]
fn normalize_process_path(path: &Path) -> Option<String> {
    let canonical = fs::canonicalize(path).ok()?;
    Some(
        canonical
            .to_string_lossy()
            .replace('/', "\\")
            .trim_end_matches('\\')
            .to_lowercase(),
    )
}

#[cfg(windows)]
fn process_image_belongs_to_install(root: &Path, image: &Path) -> bool {
    let Some(name) = image.file_name().and_then(|value| value.to_str()) else {
        return false;
    };
    if !name.eq_ignore_ascii_case("LilacAnime.exe")
        && !name.eq_ignore_ascii_case("electron.exe")
    {
        return false;
    }
    let Some(root_path) = normalize_process_path(root) else {
        return false;
    };
    let Some(image_parent) = image.parent().and_then(normalize_process_path) else {
        return false;
    };
    root_path == image_parent
}

#[cfg(windows)]
fn assert_not_running(root: &Path) -> Result<()> {
    use std::os::windows::ffi::OsStringExt;
    use windows_sys::Win32::Foundation::{CloseHandle, INVALID_HANDLE_VALUE};
    use windows_sys::Win32::System::Diagnostics::ToolHelp::{
        CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W, TH32CS_SNAPPROCESS,
    };
    use windows_sys::Win32::System::Threading::{
        OpenProcess, QueryFullProcessImageNameW, PROCESS_NAME_WIN32,
        PROCESS_QUERY_LIMITED_INFORMATION,
    };
    unsafe{
        let handle=CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS,0);
        if handle==INVALID_HANDLE_VALUE{return Err(fail("Windows 앱 실행 상태를 검사할 수 없습니다."));}
        let mut process=std::mem::zeroed::<PROCESSENTRY32W>();
        process.dwSize=std::mem::size_of::<PROCESSENTRY32W>() as u32;
        let mut result=Process32FirstW(handle,&mut process);
        if result==0{
            CloseHandle(handle);
            return Err(fail("Windows 프로세스 조회가 실패했습니다."));
        }
        while result!=0{
            let length=process.szExeFile.iter().position(|&x|x==0).unwrap_or(process.szExeFile.len());
            let name=String::from_utf16_lossy(&process.szExeFile[..length]);
            if name.eq_ignore_ascii_case("LilacAnime.exe") || name.eq_ignore_ascii_case("electron.exe") {
                let process_handle = OpenProcess(
                    PROCESS_QUERY_LIMITED_INFORMATION,
                    0,
                    process.th32ProcessID,
                );
                if process_handle.is_null() {
                    // A generic Electron process may belong to an unrelated
                    // application. Only the product-specific name is fail-closed.
                    if name.eq_ignore_ascii_case("LilacAnime.exe") {
                        CloseHandle(handle);
                        return Err(fail("LilacAnime가 실행 중인지 확인할 수 없습니다. 앱을 종료한 뒤 다시 시도하세요."));
                    }
                    result=Process32NextW(handle,&mut process);
                    continue;
                }
                let mut buffer=vec![0u16;32768];
                let mut size=buffer.len() as u32;
                let ok=QueryFullProcessImageNameW(
                    process_handle,
                    PROCESS_NAME_WIN32,
                    buffer.as_mut_ptr(),
                    &mut size,
                );
                CloseHandle(process_handle);
                if ok != 0 {
                    let image=PathBuf::from(std::ffi::OsString::from_wide(&buffer[..size as usize]));
                    if process_image_belongs_to_install(root,&image) {
                        CloseHandle(handle);
                        return Err(fail("선택한 LilacAnime 설치본이 실행 중입니다. 먼저 앱을 종료하세요."));
                    }
                } else if name.eq_ignore_ascii_case("LilacAnime.exe") {
                    CloseHandle(handle);
                    return Err(fail("LilacAnime 실행 경로를 확인할 수 없습니다. 앱을 종료한 뒤 다시 시도하세요."));
                }
            }
            result=Process32NextW(handle,&mut process);
        }
        CloseHandle(handle);
    }
    Ok(())
}
#[cfg(not(windows))]
fn assert_not_running(_root:&Path)->Result<()>{
    Err(fail("실제 설치본 패치 쓰기는 Windows 빌드에서만 지원합니다."))
}

pub fn apply(root:&Path,manual:bool)->Result<Status>{
    let root=installed_root(root)?;
    let current=inspect(&root);
    if current.status=="APPLIED" {return Ok(Status::new("ALREADY_APPLIED",&current.version,"이미 패치되어 있습니다."));}
    if current.status!="UNPATCHED" {return Ok(current);}
    if current.manually_uninstalled && !manual {return Ok(current);}
    apply_selection(
        &root,
        PatchSet::parse_id("01").map_err(fail)?,
        manual,
    )
}

pub fn apply_selection(root: &Path, set: PatchSet, manual: bool) -> Result<Status> {
    apply_selection_with_request_modules(
        root, set, manual, &patch03_registry::production_registry(),
        &BTreeSet::new(), &BTreeMap::new(),
    )
}

/// Apply the manager's user selection. Selection bit 03 means verified
/// Patch03 request modules; it is never forwarded to the legacy static Flix
/// installer. `None` chooses every currently applicable registered module.
pub fn apply_patch_selection(
    root: &Path,
    selection: PatchSelection,
    manual: bool,
    selected_modules: Option<&BTreeSet<String>>,
) -> Result<Status> {
    apply_patch_selection_with_registry(
        root,
        selection,
        manual,
        selected_modules,
        &patch03_registry::production_registry(),
    )
}

fn apply_patch_selection_with_registry(
    root: &Path,
    selection: PatchSelection,
    manual: bool,
    selected_modules: Option<&BTreeSet<String>>,
    registry: &ModuleRegistry<'_>,
) -> Result<Status> {
    let set = selection.as_patch_set()
        .ok_or_else(|| fail("적용할 패치 구성이 선택되지 않았습니다."))?;
    let module_ids = if selection.contains(PatchId::DoubleSpeedBuffering) {
        let ids = if let Some(selected) = selected_modules {
            selected.clone()
        } else {
            let status = inspect_with_registry(root, registry);
            default_request_module_ids(&status.request_modules)
        };
        if ids.is_empty() {
            return Err(fail("현재 원본에서 선택 가능한 Patch 03 수정 모듈이 없습니다."));
        }
        ids
    } else {
        if selected_modules.is_some_and(|selected| !selected.is_empty()) {
            return Err(fail("Patch 03을 선택하지 않은 구성에는 수정 모듈을 포함할 수 없습니다."));
        }
        BTreeSet::new()
    };
    apply_selection_with_request_modules(
        root, set, manual, registry, &module_ids, &BTreeMap::new(),
    )
}

#[cfg(feature = "isolated-validation-candidates")]
pub fn inspect_isolated_validation_candidates(root: &Path) -> Result<Status> {
    let root = installed_root(root)?;
    assert_isolated_candidate_write_root(&root)?;
    assert_isolated_candidate_profile()?;
    let registry = patch03_registry::isolated_validation_candidate_registry();
    Ok(inspect_with_registry(&root, &registry))
}

#[cfg(feature = "isolated-validation-candidates")]
pub fn apply_isolated_validation_candidates(
    root: &Path,
    selection: PatchSelection,
    selected_modules: &BTreeSet<String>,
) -> Result<Status> {
    if !selection.contains(PatchId::DoubleSpeedBuffering) {
        return Err(fail(
            "격리 Patch 03 후보 적용에는 03 모듈 구성이 포함되어야 합니다.",
        ));
    }
    if selected_modules.is_empty() {
        return Err(fail(
            "격리 Patch 03 후보 적용에는 하나 이상의 검증 후보 모듈이 필요합니다.",
        ));
    }
    let root = installed_root(root)?;
    assert_isolated_candidate_write_root(&root)?;
    assert_isolated_candidate_profile()?;
    let registry = patch03_registry::isolated_validation_candidate_registry();
    apply_patch_selection_with_registry(&root, selection, true, Some(selected_modules), &registry)
}

#[cfg(feature = "isolated-validation-candidates")]
pub fn uninstall_isolated_validation_candidates(root: &Path) -> Result<Status> {
    let root = installed_root(root)?;
    assert_isolated_candidate_write_root(&root)?;
    assert_isolated_candidate_profile()?;
    let registry = patch03_registry::isolated_validation_candidate_registry();
    uninstall_with_registry(&root, &registry)
}

#[cfg(feature = "isolated-validation-candidates")]
pub fn review_isolated_validation_candidate_recovery(root: &Path) -> Result<Status> {
    let root = installed_root(root)?;
    assert_isolated_candidate_write_root(&root)?;
    assert_isolated_candidate_profile()?;
    let registry = patch03_registry::isolated_validation_candidate_registry();
    review_recovery_with_registry(&root, &registry)
}

#[cfg(feature = "isolated-validation-candidates")]
pub fn recover_isolated_validation_candidates(root: &Path) -> Result<Status> {
    let root = installed_root(root)?;
    assert_isolated_candidate_write_root(&root)?;
    assert_isolated_candidate_profile()?;
    let registry = patch03_registry::isolated_validation_candidate_registry();
    recover_with_registry(&root, &registry)
}

/// Apply Patch 01/02 and verified Patch 03 modules as one generated ASAR
/// through the same pending journal, original-generation backup and atomic
/// rename. The legacy PatchSet 03 remains independent from module selection.
pub fn apply_selection_with_request_modules(
    root: &Path,
    set: PatchSet,
    manual: bool,
    registry: &ModuleRegistry<'_>,
    module_selection: &BTreeSet<String>,
    evidence: &BTreeMap<String, ModuleEvidence>,
) -> Result<Status> {
    let root = installed_root(root)?;
    if set.contains(PatchId::DoubleSpeedBuffering) && module_selection.is_empty() {
        return Err(fail(
            "Patch 03을 선택했지만 적용할 수정 모듈이 선택되지 않았습니다.",
        ));
    }
    let current = inspect_with_registry(&root, registry);
    if !matches!(current.status.as_str(), "UNPATCHED" | "APPLIED" | "REVISION_UPDATE_AVAILABLE") {
        return Ok(current);
    }
    let archive_file = archive_path(&root);
    let installed_sha = sha(&archive_file)?;
    if matches!(current.status.as_str(), "APPLIED" | "REVISION_UPDATE_AVAILABLE") {
        let state = read_state(&root)?.ok_or_else(|| fail("기존 적용 기록이 없습니다."))?;
        if state["target"] != root.to_string_lossy().as_ref()
            || state["version"] != current.version
            || state["status"] != "APPLIED"
            || state["patchedSha256"].as_str() != Some(installed_sha.as_str())
        {
            return Err(fail("현재 설치 ASAR가 기존 적용 기록과 다릅니다. 조합 전환을 중단했습니다."));
        }
    }
    // Compatibility rows shown by inspect describe the default set of modules.
    // A user may choose a valid subset in the manager, so validate that exact
    // selection against the same verified source the transaction will use.
    let state = read_state(&root)?;
    let source_file = if matches!(current.status.as_str(), "APPLIED" | "REVISION_UPDATE_AVAILABLE") {
        let state = state.as_ref().ok_or_else(|| fail("기존 적용 기록이 없습니다."))?;
        let source = backup_for_state(&root, state)?;
        if sha(&source)? != state["originalSha256"].as_str().unwrap_or("") {
            return Err(fail("선택 조합의 원본 백업 SHA-256 검증에 실패했습니다."));
        }
        source
    } else {
        archive_file
    };
    let previous_ledger = state.as_ref().map(module_ledger_from_state).transpose()?.flatten();
    let source = Archive::open(&source_file)?;
    compose_verified_selection_with_modules(
        &source,
        &source_file,
        set,
        registry,
        module_selection,
        evidence,
        previous_ledger.as_ref(),
    )?;
    // The generation identity is recalculated from the actual source and the
    // selected modules; registration history is not an install authorization.
    let _ = installed_sha;
    install_verified_selection_with_modules(&root, set, manual, registry, module_selection, evidence)
}

pub fn uninstall(root: &Path) -> Result<Status> {
    uninstall_with_registry(root, &patch03_registry::production_registry())
}

pub fn uninstall_with_registry(root: &Path, registry: &ModuleRegistry<'_>) -> Result<Status> {
    let root=installed_root(root)?;
    #[cfg(feature = "isolated-validation-candidates")]
    assert_isolated_candidate_write_root(&root)?;
    let checked=inspect_with_registry(&root, registry);
    if checked.status=="UNPATCHED" {return Ok(Status::new("ALREADY_UNPATCHED",&checked.version,"이미 패치 해제 상태입니다."));}
    if !matches!(checked.status.as_str(), "APPLIED" | "REVISION_UPDATE_AVAILABLE") {
        return Err(fail(format!("원복 전 상태 확인 실패: {}",checked.reason)));
    }
    assert_not_running(&root)?;
    let state=read_state(&root)?.ok_or_else(||fail("설치본 패치 상태 기록이 없습니다."))?;
    let source=backup_for_state(&root,&state)?;
    let archive=archive_path(&root);
    if sha(&source)?!=state["originalSha256"].as_str().unwrap_or("")
        || sha(&archive)?!=state["patchedSha256"].as_str().unwrap_or("") {
        return Err(fail("원본 백업 또는 패치 상태 해시가 달라 복원을 차단했습니다."));
    }
    let temp=root.join("resources").join("app.asar.dino-restore");
    if temp.exists(){return Err(fail("이전 복원 임시 파일이 남아 있습니다."));}
    copy_new(&source,&temp)?;
    if sha(&temp)?!=state["originalSha256"].as_str().unwrap_or("") {
        return Err(fail("임시 복원 ASAR 검증 실패"));
    }
    // Record the intended uninstall BEFORE mutating app.asar. A power loss
    // between the atomic swap and state write is now recoverable through the
    // same verified pending record used for patch application.
    let data=state_root(&root)?;
    let pending=data.join("pending.json");
    if pending.exists(){return Err(fail("이전 미완료 패치 기록이 있습니다. 복구 검증이 필요합니다."));}
    let mut new=state.clone();
    new["status"]=json!("UNPATCHED");
    if let Some(object) = new.as_object_mut() { object.remove("externalResources"); }
    refresh_dynamic_revision_id(&mut new)?;
    let prepared_external = prepare_external_transaction(&root, &data, Some(&state), &empty_external_plan())?;
    if !prepared_external.journal.files.is_empty() {
        new["externalTransaction"] = prepared_external.journal.to_json();
    }
    write_json_atomic(&pending, &new)?;
    if !prepared_external.journal.files.is_empty() {
        materialize_external_transaction(&root, &data, &prepared_external)?;
        reconcile_external_transaction(&root, &data, &prepared_external.journal, true)?;
    }
    fs::rename(&temp,&archive)?;
    if sha(&archive)?!=state["originalSha256"].as_str().unwrap_or("") {
        return Err(fail("복원 파일 교체 후 SHA-256 검증 실패. 복구 기록을 보존합니다."));
    }
    let committed = clean_external_transaction_record(new);
    write_state(&root,&committed)?;
    if !prepared_external.journal.files.is_empty() {
        cleanup_external_transaction(&root, &data, &prepared_external.journal, true)?;
    }
    fs::remove_file(&pending)?;
    let done=inspect_with_registry(&root, registry);
    if done.status!="UNPATCHED" {return Err(fail("패치 해제 후 검사 실패"));}
    Ok(done)
}

pub fn review_recovery(root: &Path) -> Result<Status> {
    review_recovery_with_registry(root, &patch03_registry::production_registry())
}

pub fn review_recovery_with_registry(root: &Path, registry: &ModuleRegistry<'_>) -> Result<Status> {
    let root=installed_root(root)?;
    let version=Archive::open(&archive_path(&root))?.version()?;
    let data_root=state_root(&root)?;
    asar::dir_only(&data_root)?;
    let marker=data_root.join("pending.json");
    asar::file_only(&marker)?;
    let pending:Value=serde_json::from_slice(&fs::read(&marker)?)?;
    if !(pending["schemaVersion"]==1 || is_dynamic_record(&pending))
        || pending["target"]!=root.to_string_lossy().as_ref()
        || pending["version"]!=version || pending["patchVersion"]!=PATCH_VERSION
        || !matches!(pending["status"].as_str(), Some("APPLIED"|"UNPATCHED")) {
        return Err(fail("복구 기록의 설치 대상·버전·상태가 현재와 다릅니다."));
    }
    let original=pending["originalSha256"].as_str().ok_or_else(||fail("원본 SHA-256 기록 없음"))?;
    let patched=pending["patchedSha256"].as_str().ok_or_else(||fail("패치 SHA-256 기록 없음"))?;
    let valid_sha=|x:&str| x.len()==64 && x.bytes().all(|b|b.is_ascii_hexdigit() && !b.is_ascii_lowercase());
    if !valid_sha(original)||!valid_sha(patched)||original==patched {return Err(fail("복구 SHA-256 형식이 올바르지 않습니다."));}
    if pending["transactionType"] != "COMPOSITION_TRANSITION" {
        if pending["compositionId"].is_string() {
            let composition = recorded_composition(&pending)?
                .ok_or_else(|| fail("복구 기록의 패치 조합을 확인할 수 없습니다."))?;
            if is_dynamic_record(&pending) {
                dynamic_record_composition(&pending)?;
                if pending["sourceGenerationSha256"] != original {
                    return Err(fail("구조 검증 복구 기록의 원본 세대 지문이 다릅니다."));
                }
            } else {
                let revision = recorded_revision(&pending, composition)?;
                let fingerprint = revision.fingerprint;
                if pending["version"] != fingerprint.app_version
                    || original != fingerprint.original_sha256
                    || patched != fingerprint.result_sha256 {
                    return Err(fail("복구 기록의 버전·원본·결과 지문이 등록 개정판과 다릅니다."));
                }
            }
        } else if pending.get("revisionId").is_some() || pending.get("revisionNumber").is_some() {
            return Err(fail("복구 기록에 조합 ID가 없는 개정판 정보가 있습니다."));
        }
    }
    let backup=backup_for_state(&root,&pending)?;
    if sha(&backup)?!=original {return Err(fail("백업 SHA-256이 복구 기록과 다릅니다."));}
    let current_sha=sha(&archive_path(&root))?;
    if let Some(value) = pending.get("externalTransaction").filter(|value| !value.is_null()) {
        let journal = ExternalTransactionJournal::from_json(value)?;
        validate_external_transaction(&root, &data_root, &journal)?;
    }
    if pending["transactionType"] == "COMPOSITION_TRANSITION" {
        let (source_set, target_set) = review_composition_transition(&root, &pending, &current_sha, registry)?;
        let active_set = if current_sha == pending["patchedSha256"].as_str().unwrap_or("") {
            target_set
        } else {
            source_set
        };
        return Ok(Status {
            status: "PARTIAL_OR_UNKNOWN".into(),
            version,
            reason: format!(
                "패치 조합 전환 복구 기록이 검증됐습니다. 현재 확인된 조합은 {}입니다.",
                active_set.id()
            ),
            composition_id: Some(active_set.id()),
            revision_id: None,
            recovery_available: true,
            manually_uninstalled: false,
            compatibility: Vec::new(),
            request_modules: Vec::new(),
            request_module_composition: false,
            requested_module_ids: BTreeSet::new(),
        });
    }
    let mode=if current_sha==patched {"APPLIED"} else if current_sha==original {"UNPATCHED"} else {
        return Err(fail("현재 ASAR가 복구 기록의 원본·패치본과 다릅니다."));
    };
    let staged = recovery_stage(&root,&pending,&current_sha,original,patched)?;
    if is_dynamic_record(&pending) {
        if current_sha == patched {
            validate_dynamic_generated_output(&backup, &archive_path(&root), &pending)?;
        }
        if let Some(stage) = staged.as_deref() {
            if sha(stage)? == patched {
                validate_dynamic_generated_output(&backup, stage, &pending)?;
            }
        }
    }
    if let Some(state)=read_state(&root)?{
        if state["version"]!=version {
            // The pending record is a new official generation. The previous
            // UNPATCHED state and its backup must remain valid and untouched.
            let old_backup=backup_for_state(&root,&state)?;
            if !matches!(state["status"].as_str(),Some("UNPATCHED"|"APPLIED"))
                || state["patchVersion"]!=PATCH_VERSION
                || sha(&old_backup)?!=state["originalSha256"].as_str().unwrap_or("") {
                return Err(fail("새 버전 복구 기록과 이전 상태가 충돌합니다."));
            }
        }else{
            if state["patchVersion"]!=PATCH_VERSION || state["originalSha256"]!=original {
                return Err(fail("기존 상태 기록이 pending과 충돌합니다."));
            }
            if state["status"]=="APPLIED" && state["patchedSha256"]!=current_sha
                && !(pending["status"]=="UNPATCHED" && current_sha==original) {
                return Err(fail("기록된 적용 파일 SHA-256과 실제 파일이 다릅니다."));
            }
        }
    }
    Ok(Status { status:"PARTIAL_OR_UNKNOWN".into(), version,
        reason:format!("검증된 복구 기록입니다. 현재 ASAR는 {mode} 상태입니다. 확인된 임시 파일이 있으면 해당 작업의 해시 검증 후에만 정리합니다."),
        composition_id: recorded_composition(&pending)?.map(|set| set.id()),
        revision_id: None,
        recovery_available:true, manually_uninstalled:mode=="UNPATCHED", compatibility:Vec::new(),
        request_modules:Vec::new(), request_module_composition:false, requested_module_ids:BTreeSet::new() })
}

pub fn recover(root: &Path) -> Result<Status> {
    recover_with_registry(root, &patch03_registry::production_registry())
}

pub fn recover_with_registry(root: &Path, registry: &ModuleRegistry<'_>) -> Result<Status> {
    let root=installed_root(root)?;
    #[cfg(feature = "isolated-validation-candidates")]
    assert_isolated_candidate_write_root(&root)?;
    assert_not_running(&root)?;
    let verified=review_recovery_with_registry(&root, registry)?;
    if !verified.recovery_available {return Err(fail("복구 가능성이 검증되지 않았습니다."));}
    let data=state_root(&root)?;
    let marker=data.join("pending.json");
    let original_sha=sha(&marker)?;
    let mut state:Value=serde_json::from_slice(&fs::read(&marker)?)?;
    if state["transactionType"] == "COMPOSITION_TRANSITION" {
        let current_sha = sha(&archive_path(&root))?;
        let (source_set, target_set) = review_composition_transition(&root, &state, &current_sha, registry)?;
        let source_sha = state["previousPatchedSha256"]
            .as_str()
            .ok_or_else(|| fail("전환 이전 결과 지문이 없습니다."))?
            .to_owned();
        let target_sha = state["patchedSha256"]
            .as_str()
            .ok_or_else(|| fail("전환 대상 결과 지문이 없습니다."))?
            .to_owned();
        let external_journal = state.get("externalTransaction").filter(|value| !value.is_null())
            .map(ExternalTransactionJournal::from_json).transpose()?;
        let target_committed = current_sha == target_sha;
        if let Some(journal) = external_journal.as_ref() {
            validate_external_transaction(&root, &data, journal)?;
            reconcile_external_transaction(&root, &data, journal, target_committed)?;
        }
        let stage = root.join("resources").join("app.asar.dino-writing");
        if target_committed {
            state = clean_transition_record(state);
        } else {
            state = state["previousState"].clone();
            if entry_exists(&stage)? {
                if sha(&stage)? != target_sha || sha(&archive_path(&root))? != source_sha {
                    return Err(fail("전환 임시 파일 또는 기존 조합이 복구 직전에 변경됐습니다."));
                }
                fs::remove_file(&stage)?;
            }
        }
        refresh_dynamic_revision_id(&mut state)?;
        if sha(&marker)? != original_sha
            || sha(&archive_path(&root))? != current_sha
            || sha(&backup_for_state(&root, &state)?)?
                != state["originalSha256"].as_str().unwrap_or("")
        {
            return Err(fail("조합 전환 복구 중 저널·설치 파일·백업이 변경됐습니다."));
        }
        if target_committed
            && (state_composition(&state)? != target_set || state["patchedSha256"] != target_sha)
        {
            return Err(fail("전환 대상 상태 기록을 검증할 수 없습니다."));
        }
        if current_sha == source_sha
            && (state_composition(&state)? != source_set || state["patchedSha256"] != source_sha)
        {
            return Err(fail("전환 이전 상태 기록을 복원할 수 없습니다."));
        }
        let archived = data.join(format!(
            "pending.reconciled-{}.json",
            Utc::now().format("%Y%m%dT%H%M%S%6fZ")
        ));
        if entry_exists(&archived)? {
            return Err(fail("복구 기록 보관 파일이 이미 존재합니다."));
        }
        state = clean_external_transaction_record(state);
        write_state(&root, &state)?;
        if let Some(journal) = external_journal.as_ref() {
            cleanup_external_transaction(&root, &data, journal, target_committed)?;
        }
        fs::rename(&marker, archived)?;
        return Ok(inspect_with_registry(&root, registry));
    }
    let pending_record=state.clone();
    let current_sha=sha(&archive_path(&root))?;
    let original=state["originalSha256"].as_str().ok_or_else(||fail("원본 SHA-256 기록 없음"))?.to_owned();
    let patched=state["patchedSha256"].as_str().ok_or_else(||fail("패치 SHA-256 기록 없음"))?.to_owned();
    let target_mode=if current_sha==patched {"APPLIED"} else if current_sha==original {"UNPATCHED"} else {
        return Err(fail("복구 중 원본 파일이 기록된 해시와 달라졌습니다."));
    };
    let external_journal = state.get("externalTransaction").filter(|value| !value.is_null())
        .map(ExternalTransactionJournal::from_json).transpose()?;
    let target_committed = match state["status"].as_str() {
        Some("APPLIED") => current_sha == patched,
        Some("UNPATCHED") => current_sha == original,
        _ => return Err(fail("복구 기록의 목표 상태가 올바르지 않습니다.")),
    };
    if let Some(journal) = external_journal.as_ref() {
        validate_external_transaction(&root, &data, journal)?;
        reconcile_external_transaction(&root, &data, journal, target_committed)?;
    }
    let staged=recovery_stage(&root,&state,&current_sha,&original,&patched)?;
    if is_dynamic_record(&state) {
        let backup = backup_for_state(&root, &state)?;
        if current_sha == patched {
            validate_dynamic_generated_output(&backup, &archive_path(&root), &state)?;
        }
        if let Some(stage) = staged.as_deref() {
            if sha(stage)? == patched {
                validate_dynamic_generated_output(&backup, stage, &state)?;
            }
        }
    }
    if sha(&marker)?!=original_sha || sha(&backup_for_state(&root,&state)?)?!=original {
        return Err(fail("복구 검증 직후 기록 또는 원본 백업이 바뀌었습니다."));
    }
    if let Some(journal) = external_journal.as_ref() {
        if !target_committed {
            if journal.before_plan.entries.is_empty() {
                if let Some(object) = state.as_object_mut() { object.remove("externalResources"); }
            } else {
                state["externalResources"] = journal.before_plan.ledger_json();
            }
        }
    }
    state["status"]=json!(target_mode);
    refresh_dynamic_revision_id(&mut state)?;
    state = clean_external_transaction_record(state);
    let archived=data.join(format!("pending.reconciled-{}.json",Utc::now().format("%Y%m%dT%H%M%S%6fZ")));
    if archived.exists() {return Err(fail("복구 기록 보관 파일이 이미 존재합니다."));}
    write_state(&root,&state)?;
    if let Some(stage)=staged{
        if sha(&marker)?!=original_sha || sha(&archive_path(&root))?!=current_sha
            || sha(&backup_for_state(&root,&state)?)?!=original {
            return Err(fail("복구 정리 중 원본 또는 기록이 바뀌어 임시 파일을 보존했습니다."));
        }
        let rechecked=recovery_stage(&root,&pending_record,&current_sha,&original,&patched)?;
        if rechecked.as_deref()!=Some(stage.as_path()){
            return Err(fail("복구 임시 파일이 재검사 중 달라져 보존했습니다."));
        }
        fs::remove_file(&stage)?;
    }
    if let Some(journal) = external_journal.as_ref() {
        cleanup_external_transaction(&root, &data, journal, target_committed)?;
    }
    fs::rename(&marker,archived)?;
    Ok(inspect_with_registry(&root, registry))
}

pub fn backups(root:&Path)->Result<Value>{
    let root=installed_root(root)?;
    let state=read_state(&root)?;
    if let Some(state)=state {
        if state["version"]!=Archive::open(&archive_path(&root))?.version()? {
            return Ok(json!({"items":[]}));
        }
        let backup=backup_for_state(&root,&state)?;
        if backup.exists() {
            let verified=sha(&backup).ok().as_deref()==state["originalSha256"].as_str();
            return Ok(json!({"items":[{
                "id":state["backupId"],"version":state["version"],"createdAt":state["createdAt"],
                "restorable":state["status"]=="APPLIED" && verified
            }]}));
        }
    }
    Ok(json!({"items":[]}))
}

pub fn restore(root:&Path,backup_id:&str)->Result<Status>{
    let root=installed_root(root)?;
    let state=read_state(&root)?.ok_or_else(||fail("기록된 백업이 없습니다."))?;
    if state["version"]!=Archive::open(&archive_path(&root))?.version()? {
        return Err(fail("백업은 이전 공식 앱 버전에 해당합니다. 현재 버전에 복원하지 않습니다."));
    }
    if state["backupId"].as_str()!=Some(backup_id){
        return Err(fail("선택한 백업 ID가 기록과 다릅니다."));
    }
    uninstall(&root)
}

fn review_composition_transition(
    root: &Path,
    pending: &Value,
    current_sha: &str,
    registry: &ModuleRegistry<'_>,
) -> Result<(PatchSet, PatchSet)> {
    if pending["transactionType"] != "COMPOSITION_TRANSITION"
        || pending["status"] != "APPLIED"
    {
        return Err(fail("패치 조합 전환 저널의 형식이 올바르지 않습니다."));
    }
    let target_set = recorded_composition(pending)?
        .ok_or_else(|| fail("전환 대상 패치 조합이 기록되지 않았습니다."))?;
    validate_persisted_state(root, pending)?;
    let target_version = pending["version"].as_str().ok_or_else(|| fail("전환 대상 버전이 없습니다."))?;
    let target_original = pending["originalSha256"].as_str().ok_or_else(|| fail("전환 대상 원본 SHA-256이 없습니다."))?;
    let target_sha = pending["patchedSha256"].as_str().ok_or_else(|| fail("전환 대상 결과 SHA-256이 없습니다."))?;
    let previous = pending["previousState"]
        .as_object()
        .map(|_| &pending["previousState"])
        .ok_or_else(|| fail("전환 저널에 기존 적용 기록이 없습니다."))?;
    let source_set = validate_persisted_state(root, previous)?;
    if previous["status"] != "APPLIED" { return Err(fail("전환 이전 기록이 적용 상태가 아닙니다.")); }
    let source_sha = previous["patchedSha256"]
        .as_str()
        .ok_or_else(|| fail("전환 이전 결과 지문이 없습니다."))?;
    let source_original = previous["originalSha256"].as_str().unwrap_or("");
    if pending["previousPatchedSha256"] != source_sha
        || target_original != source_original
        || target_version != previous["version"].as_str().unwrap_or("")
        || target_sha == source_sha {
        return Err(fail("전환 저널의 원본·이전·대상 지문이 서로 일치하지 않습니다."));
    }
    if current_sha != source_sha && current_sha != target_sha {
        return Err(fail("현재 ASAR가 전환 저널의 기존·대상 SHA-256과 다릅니다."));
    }
    let backup = backup_for_state(root, pending)?;
    let previous_backup = backup_for_state(root, previous)?;
    if sha(&backup)? != target_original || sha(&previous_backup)? != target_original {
        return Err(fail("전환 저널의 원본 백업이 검증되지 않았습니다."));
    }
    if is_dynamic_record(pending) {
        let generated = compose_plan_from_state(&Archive::open(&backup)?, &backup, target_set, pending, registry)?;
        if generated.version != target_version || generated.original_sha256 != target_original
            || generated.revision_id != pending["revisionId"].as_str().unwrap_or("")
            || generated.changed_file_hashes != dynamic_changed_file_hashes(pending)? {
            return Err(fail("전환 대상의 구조 기반 생성 ID가 저널과 다릅니다."));
        }
        let candidate = if current_sha == target_sha {
            archive_path(root)
        } else {
            root.join("resources").join("app.asar.dino-writing")
        };
        validate_dynamic_generated_output(&backup, &candidate, pending)?;
    } else {
        let revision = recorded_revision(pending, target_set)?;
        if revision.fingerprint.app_version != target_version
            || revision.fingerprint.original_sha256 != target_original
            || revision.fingerprint.result_sha256 != target_sha {
            return Err(fail("등록 전환 대상의 버전·원본·결과 지문이 다릅니다."));
        }
    }
    if is_dynamic_record(previous) {
        let source = Archive::open(&previous_backup)?;
        if current_sha == source_sha {
            validate_dynamic_generated_output(&previous_backup, &archive_path(root), previous)?;
        }
        let source_plan = compose_plan_from_state(&source, &previous_backup, source_set, previous, registry)?;
        if source_plan.revision_id != previous["revisionId"].as_str().unwrap_or("")
            || source_plan.changed_file_hashes != dynamic_changed_file_hashes(previous)? {
            return Err(fail("전환 이전 구조 생성 ID가 상태 기록과 다릅니다."));
        }
    }

    let resources = root.join("resources");
    let stage = resources.join("app.asar.dino-writing");
    let restore_stage = resources.join("app.asar.dino-restore");
    let restore_copy = copying_stage_path(&restore_stage)?;
    if entry_exists(&restore_stage)? || entry_exists(&restore_copy)? {
        return Err(fail("전환 저널과 별도의 복원 임시 파일이 충돌합니다."));
    }
    if entry_exists(&stage)? {
        asar::file_only(&stage)?;
        if current_sha != source_sha || sha(&stage)? != target_sha {
            return Err(fail("전환 임시 ASAR가 현재 상태 또는 대상 지문과 다릅니다."));
        }
    } else if current_sha == source_sha {
        return Err(fail("전환 이전 ASAR가 남아 있지만 검증된 생성 임시 ASAR가 없습니다."));
    }

    let data = state_root(root)?;
    asar::dir_only(&data)?;
    for entry in fs::read_dir(&data)? {
        let entry = entry?;
        let name = entry.file_name().to_string_lossy().into_owned();
        let backup_copy = name.starts_with(".original-") && name.ends_with(".asar.dino-copying");
        let json_copy = name == "pending.json.writing"
            || name == "state.json.writing"
            || (name.starts_with("state-") && name.ends_with(".json.writing"));
        if backup_copy || json_copy {
            asar::file_only(&entry.path())?;
            return Err(fail(format!("상태 임시 파일 {name}이 남아 있어 전환 복구를 보류합니다.")));
        }
    }

    let active = read_state(root)?
        .ok_or_else(|| fail("전환 중 활성 패치 상태 기록이 없습니다."))?;
    let active_set = validate_persisted_state(root, &active)?;
    let is_source = active_set == source_set && active["patchedSha256"] == source_sha;
    let is_target = active_set == target_set && active["patchedSha256"] == target_sha;
    if !is_source && !(current_sha == target_sha && is_target) {
        return Err(fail("활성 상태 기록이 전환 저널의 기존·대상 조합과 일치하지 않습니다."));
    }
    Ok((source_set, target_set))
}

#[cfg(test)]
mod versionless_tests {
    use super::*;
    use crate::patch03_registry::{
        ModuleDiscoverySource, ModuleManifest, ModuleReview, PatchModule,
    };
    use std::sync::Mutex;

    static APPDATA_LOCK: Mutex<()> = Mutex::new(());

    struct RemoveTestDirectory(PathBuf);

    impl RemoveTestDirectory {
        fn new(label: &str) -> Result<Self> {
            let path = env::temp_dir().join(format!(
                "dino-patch03-{label}-{}-{}",
                std::process::id(),
                Utc::now().timestamp_nanos_opt().unwrap_or_default()
            ));
            fs::create_dir_all(&path)?;
            Ok(Self(path))
        }
    }

    impl Drop for RemoveTestDirectory {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    #[test]
    #[ignore = "requires a locally obtained official v0.5.68 ASAR supplied through DINO_PATCH03_V0568_OFFICIAL_ASAR"]
    fn requested_patch03_modules_apply_and_restore_on_pinned_v0568_through_shared_transaction() -> Result<()> {
        let _guard = APPDATA_LOCK.lock().map_err(|_| fail("APPDATA test lock poisoned"))?;
        let source_path = env::var_os("DINO_PATCH03_V0568_OFFICIAL_ASAR")
            .map(PathBuf::from)
            .ok_or_else(|| fail("DINO_PATCH03_V0568_OFFICIAL_ASAR must point to a local official v0.5.68 ASAR"))?;
        const EXPECTED_ORIGINAL_SHA256: &str =
            "863C005D760F3EFBB7FFF48DCEA493D62844D360063CA0EA9AFE20D197E975A2";
        assert_eq!(sha(&source_path)?, EXPECTED_ORIGINAL_SHA256, "the supplied ASAR is not the pinned official v0.5.68 source");
        let source = Archive::open(&source_path)?;
        assert_eq!(source.version()?, "0.5.68");

        let test_root = RemoveTestDirectory::new("production-label-shared-transaction")?;
        let install = test_root.0.join("install-copy");
        let resources = install.join("resources");
        let isolated_appdata = test_root.0.join("isolated-appdata");
        fs::create_dir_all(&resources)?;
        fs::create_dir_all(&isolated_appdata)?;
        fs::write(install.join("LilacAnime.exe"), b"isolated transaction fixture only")?;
        fs::copy(&source_path, resources.join("app.asar"))?;
        let install = installed_root(&install)?;
        let installed_archive = archive_path(&install);
        let original_sha = sha(&installed_archive)?;
        let previous_appdata = RestoreAppData(env::var_os("APPDATA"));
        env::set_var("APPDATA", &isolated_appdata);

        let result = (|| -> Result<()> {
            let registry = patch03_registry::production_registry();
            let selected_modules = registry.registered_ids();
            assert_eq!(selected_modules, BTreeSet::from([
                "dino.patch03.module.korean-catalog-tags".to_owned(),
                "dino.patch03.module.korean-genre-labels".to_owned(),
                "dino.patch03.module.home-rail-drag-hover-scope".to_owned(),
                "dino.patch03.module.history-group-by-work".to_owned(),
                "dino.patch03.module.continue-resume-position-details".to_owned(),
                "dino.patch03.module.related-works-navigation".to_owned(),
                "dino.patch03.module.weekly-schedule-sort".to_owned(),
                "dino.patch03.module.episode-korean-subtitle-availability".to_owned(),
            ]));
            let set = PatchSet::parse_id("03").map_err(fail)?;
            let initial = inspect_with_registry(&install, &registry);
            assert_eq!(initial.status, "UNPATCHED", "{}", initial.reason);
            assert_eq!(
                initial.request_modules.iter().map(|module| module.status).collect::<BTreeSet<_>>(),
                BTreeSet::from(["NEEDED"]),
                "all registered modules must be individually structure-compatible before apply"
            );

            for id in &selected_modules {
                let single_selection = BTreeSet::from([id.clone()]);
                let single_plan = compose_verified_selection_with_modules(
                    &source,
                    &source_path,
                    set,
                    &registry,
                    &single_selection,
                    &BTreeMap::new(),
                    None,
                )?;
                let ledger = single_plan.module_ledger.as_ref()
                    .ok_or_else(|| fail(format!("single-module plan has no ledger: {id}")))?;
                assert_eq!(
                    ModuleLedger::from_json(ledger).map_err(|error| fail(error.to_string()))?
                        .records.keys().cloned().collect::<BTreeSet<_>>(),
                    single_selection,
                    "each registered module must be independently selectable"
                );
            }
            for composition in ["01+03", "02+03", "01+02+03"] {
                let combined_set = PatchSet::parse_id(composition).map_err(fail)?;
                let combined_plan = compose_verified_selection_with_modules(
                    &source,
                    &source_path,
                    combined_set,
                    &registry,
                    &selected_modules,
                    &BTreeMap::new(),
                    None,
                )?;
                assert!(combined_plan.changes.contains_key("src/dino-patch03-korean-genre.js"), "{composition} omitted the genre runtime");
                assert!(combined_plan.changes.contains_key("electron/dino-patch03-korean-tags.cjs"), "{composition} omitted the catalog tag runtime");
                assert!(combined_plan.changes.contains_key("src/dino-patch03-related-works.js"), "{composition} omitted the related-work runtime");
                assert!(combined_plan.changes.contains_key("src/dino-patch03-weekly-sort.js"), "{composition} omitted the weekly schedule runtime");
                assert!(combined_plan.changes.contains_key("src/dino-patch03-episode-subtitle-availability-core.js"), "{composition} omitted the subtitle availability core");
                let ledger = combined_plan.module_ledger.as_ref()
                    .ok_or_else(|| fail(format!("{composition} has no Patch 03 ledger")))?;
                assert_eq!(
                    ModuleLedger::from_json(ledger).map_err(|error| fail(error.to_string()))?
                        .records.keys().cloned().collect::<BTreeSet<_>>(),
                    selected_modules,
                    "{composition} did not keep both selected module records"
                );
            }

            let applied = install_verified_selection_with_modules(
                &install,
                set,
                true,
                &registry,
                &selected_modules,
                &BTreeMap::new(),
            )?;
            assert_eq!(applied.status, "APPLIED", "{}", applied.reason);
            let applied_state = read_state(&install)?.ok_or_else(|| fail("Patch 03 apply did not write a transaction state"))?;
            let applied_ledger = module_ledger_from_state(&applied_state)?
                .ok_or_else(|| fail("Patch 03 apply did not persist its module ledger"))?;
            assert_eq!(applied_ledger.records.keys().cloned().collect::<BTreeSet<_>>(), selected_modules);

            let patched = Archive::open(&installed_archive)?;
            assert!(patched.read("src/app.js")?.windows(b"__dinoPatch03GenreLabel".len()).any(|part| part == b"__dinoPatch03GenreLabel"));
            assert!(patched.read("src/weekly-schedule.js")?.windows(b"__dinoPatch03GenreLabel".len()).any(|part| part == b"__dinoPatch03GenreLabel"));
            assert!(patched.read("electron/catalog-browser.cjs")?.windows(b"dinoPatch03TagLabel".len()).any(|part| part == b"dinoPatch03TagLabel"));
            assert!(patched.read("src/app.js")?.windows(b"window.__dinoPatch03HomeRailDrag".len()).any(|part| part == b"window.__dinoPatch03HomeRailDrag"));
            assert!(patched.contains("src/dino-patch03-korean-genre.js"));
            assert!(patched.contains("electron/dino-patch03-korean-tags.cjs"));
            assert!(patched.contains("src/dino-patch03-home-rail-drag.js"));
            assert!(patched.contains("src/dino-patch03-related-works.js"));
            assert!(patched.contains("src/dino-patch03-related-works.css"));
            assert!(patched.contains("src/dino-patch03-weekly-sort.js"));
            assert!(patched.contains("src/dino-patch03-weekly-sort.css"));
            assert!(patched.contains("src/dino-patch03-episode-subtitle-availability-core.js"));
            assert!(patched.contains("src/dino-patch03-episode-subtitle-availability.js"));
            assert!(patched.contains("src/dino-patch03-episode-subtitle-availability.css"));
            let patched_main = patched.read("electron/main.cjs")?;
            assert!(patched_main.windows(b"dino-patch03:subtitle-availability".len())
                .any(|part| part == b"dino-patch03:subtitle-availability"));
            assert_eq!(inspect_with_registry(&install, &registry).status, "APPLIED");

            let restored = uninstall_with_registry(&install, &registry)?;
            assert_eq!(restored.status, "UNPATCHED", "{}", restored.reason);
            assert_eq!(sha(&installed_archive)?, original_sha, "shared removal did not restore the exact pinned original ASAR");
            let restored_state = read_state(&install)?.ok_or_else(|| fail("the verified uninstall record should remain available"))?;
            assert_eq!(restored_state["status"], "UNPATCHED");
            Ok(())
        })();
        drop(previous_appdata);
        result
    }

    fn external_fixture(label: &str) -> Result<(PathBuf, PathBuf)> {
        let root = std::env::temp_dir().join(format!(
            "dino-external-resource-plan-{label}-{}-{}",
            std::process::id(), Utc::now().timestamp_nanos_opt().unwrap_or_default()
        ));
        let unpacked = root.join("resources").join("app.asar.unpacked");
        fs::create_dir_all(&unpacked)?;
        Ok((root, unpacked))
    }

    #[test]
    fn external_resource_plan_hashes_add_replace_remove_and_preserves_asar_ledger_scope() -> Result<()> {
        let (root, unpacked) = external_fixture("three-ops")?;
        let replace_path = unpacked.join("theme.css");
        let remove_path = unpacked.join("old-font.woff2");
        fs::write(&replace_path, b"official theme")?;
        fs::write(&remove_path, b"official font")?;
        let replace_sha = format!("{:X}", Sha256::digest(b"official theme"));
        let remove_sha = format!("{:X}", Sha256::digest(b"official font"));
        let mutations = vec![
            ExternalResourceMutation {
                relative_path: "fonts/custom.woff2".into(),
                action: ExternalResourceAction::Add,
                expected_original_sha256: None,
                replacement: Some(b"new font bytes".to_vec()),
            },
            ExternalResourceMutation {
                relative_path: "theme.css".into(),
                action: ExternalResourceAction::Replace,
                expected_original_sha256: Some(replace_sha.clone()),
                replacement: Some(b"patched theme".to_vec()),
            },
            ExternalResourceMutation {
                relative_path: "old-font.woff2".into(),
                action: ExternalResourceAction::Remove,
                expected_original_sha256: Some(remove_sha.clone()),
                replacement: None,
            },
        ];
        fs::create_dir(unpacked.join("fonts"))?;
        let resources = prepare_external_resource_plan(&root, &mutations)?;
        assert_eq!(resources.root_relative_path, EXTERNAL_RESOURCE_ROOT);
        assert_eq!(resources.entries.len(), 3);
        let added = resources.entries.iter().find(|entry| entry.action == ExternalResourceAction::Add).unwrap();
        assert_eq!(added.relative_path, "fonts/custom.woff2");
        assert_eq!(added.original_sha256, None);
        assert_eq!(added.backup_relative_path, None);
        let replaced = resources.entries.iter().find(|entry| entry.action == ExternalResourceAction::Replace).unwrap();
        assert_eq!(replaced.original_sha256.as_deref(), Some(replace_sha.as_str()));
        assert_eq!(replaced.result_sha256.as_deref(), Some(format!("{:X}", Sha256::digest(b"patched theme")).as_str()));
        assert!(replaced.backup_relative_path.as_deref().unwrap().starts_with("external-files/"));
        let removed = resources.entries.iter().find(|entry| entry.action == ExternalResourceAction::Remove).unwrap();
        assert_eq!(removed.original_sha256.as_deref(), Some(remove_sha.as_str()));
        assert_eq!(removed.result_sha256, None);
        assert!(resources.plan_sha256.len() == 64);

        let mut generated = GeneratedPatchPlan {
            version: "0.5.68".into(), original_sha256: "A".repeat(64), revision_id: "before".into(),
            changes: BTreeMap::new(), removals: BTreeSet::new(), changed_file_hashes: BTreeMap::new(),
            module_ledger: None, source_module_ledger: None, module_file_paths: BTreeSet::new(),
            excluded_module_ids: Vec::new(), external_mutations: Vec::new(),
            external_resources: ExternalResourcePlan::default(),
        };
        attach_external_resource_plan(&mut generated, resources)?;
        assert_ne!(generated.revision_id, "before", "the mixed plan identity includes resource hashes");
        assert_eq!(generated.external_resources.entries.len(), 3);
        let external_ledger = generated.external_resources.ledger_json();
        assert_eq!(external_ledger["namespace"], "dino-patch03-external-resources-v1");
        assert_eq!(external_ledger["files"].as_array().map(Vec::len), Some(3));
        assert!(generated.module_ledger.is_none(), "the existing ASAR module ledger remains unchanged");
        assert_eq!(fs::read(replace_path)?, b"official theme", "planning never writes external files");
        assert_eq!(fs::read(remove_path)?, b"official font", "planning never removes external files");
        assert!(!unpacked.join("fonts/custom.woff2").exists(), "planning never adds external files");
        let _ = fs::remove_dir_all(root);
        Ok(())
    }

    #[test]
    fn external_resource_plan_rejects_traversal_aliases_collisions_and_stale_sources() -> Result<()> {
        for path in ["", "../outside.dll", "fonts/../../outside", "/rooted.css", "C:/absolute.dll", "fonts\\escape.css", "NUL.txt", "fonts/trailing. "] {
            assert!(validate_external_relative_path(path).is_err(), "unsafe path was accepted: {path:?}");
        }
        let (root, unpacked) = external_fixture("reject")?;
        fs::create_dir(unpacked.join("fonts"))?;
        let collision = vec![
            ExternalResourceMutation { relative_path: "fonts/Theme.css".into(), action: ExternalResourceAction::Add,
                expected_original_sha256: None, replacement: Some(b"one".to_vec()) },
            ExternalResourceMutation { relative_path: "fonts/theme.css".into(), action: ExternalResourceAction::Add,
                expected_original_sha256: None, replacement: Some(b"two".to_vec()) },
        ];
        assert!(prepare_external_resource_plan(&root, &collision).is_err(), "case-only target aliases must not race on Windows");
        let stale = ExternalResourceMutation { relative_path: "fonts/source.css".into(), action: ExternalResourceAction::Replace,
            expected_original_sha256: Some("0".repeat(64)), replacement: Some(b"replacement".to_vec()) };
        fs::write(unpacked.join("fonts/source.css"), b"current source")?;
        assert!(prepare_external_resource_plan(&root, &[stale]).is_err(), "stale source hashes fail closed");
        assert_eq!(fs::read(unpacked.join("fonts/source.css"))?, b"current source");
        let _ = fs::remove_dir_all(root);
        Ok(())
    }

    #[test]
    fn mixed_asar_external_resources_recover_apply_and_restore_without_overwriting_user_edits() -> Result<()> {
        let _guard = APPDATA_LOCK.lock().map_err(|_| fail("APPDATA test lock poisoned"))?;
        let base = env::temp_dir().join(format!(
            "dino-mixed-external-transaction-{}-{}",
            std::process::id(), Utc::now().timestamp_nanos_opt().unwrap_or_default()
        ));
        let install = base.join("install-copy");
        let resources = install.join("resources");
        let unpacked = resources.join("app.asar.unpacked");
        let profile = base.join("isolated-appdata");
        fs::create_dir_all(unpacked.join("fonts"))?;
        fs::create_dir_all(&profile)?;
        fs::write(install.join("LilacAnime.exe"), b"isolated transaction fixture only")?;
        fs::write(unpacked.join("theme.css"), b"official external theme")?;
        fs::write(unpacked.join("old.css"), b"official removable resource")?;
        let archive = resources.join("app.asar");
        let raw = base.join("official-base.asar");
        fixture(&raw, "0.5.999", false)?;
        let mut setup_files = BTreeMap::new();
        let mut transaction_app = Archive::open(&raw)?.read("src/app.js")?;
        transaction_app.extend_from_slice(b"\n// transaction-module\n");
        setup_files.insert("src/app.js".into(), transaction_app);
        setup_files.insert("src/theme.css".into(), b".theme{color:white}\n".to_vec());
        setup_files.insert("resources/dino-module/remove.txt".into(), b"official resource".to_vec());
        setup_files.insert("resources/dino-module/replace.txt".into(), b"original resource".to_vec());
        Archive::open(&raw)?.write_modified(&archive, &setup_files)?;
        let original_asar_sha = sha(&archive)?;
        let sentinel = profile.join("profile-sentinel.json");
        let sentinel_bytes = br#"{"keep":"external-transaction"}"#;
        fs::write(&sentinel, sentinel_bytes)?;
        let previous_appdata = RestoreAppData(env::var_os("APPDATA"));
        env::set_var("APPDATA", &profile);
        let outcome = (|| -> Result<()> {
            let install = installed_root(&install)?;
            let module = TransactionModule::new();
            let registry = ModuleRegistry::new(vec![&module]).map_err(|error| fail(error.to_string()))?;
            let selection = BTreeSet::from([module.manifest.id.clone()]);
            let evidence = BTreeMap::from([(module.manifest.id.clone(), ModuleEvidence {
                issue_reproduced: true,
                anchor_occurrences: BTreeMap::from([("src/app.js:transaction-module".into(), 1)]),
                ..ModuleEvidence::default()
            })]);
            let set = PatchSet::parse_id("03").map_err(fail)?;
            inject_failure_after_next_external_file_mutation();
            let partial_interruption = match install_verified_selection_with_modules(
                &install, set, true, &registry, &selection, &evidence,
            ) {
                Err(error) => error.to_string(),
                Ok(status) => return Err(fail(format!("부분 변경 중단 주입이 발생하지 않았습니다: {}", status.status))),
            };
            let pending = state_root(&install)?.join("pending.json");
            assert!(pending.exists(), "the interrupted partial external write remains recoverable: {partial_interruption}");
            assert_eq!(fs::read(unpacked.join("theme.css"))?, b"official external theme");
            assert_eq!(fs::read(unpacked.join("old.css"))?, b"official removable resource");
            assert_eq!(fs::read(unpacked.join("fonts/patch-font.bin"))?, b"isolated font resource", "only the first sorted external item was changed before interruption");
            assert!(review_recovery_with_registry(&install, &registry)?.recovery_available);
            let partial_rollback = recover_with_registry(&install, &registry)?;
            assert_eq!(partial_rollback.status, "UNPATCHED", "{}", partial_rollback.reason);
            assert_eq!(fs::read(unpacked.join("old.css"))?, b"official removable resource");

            inject_failure_after_next_external_reconcile();
            let interruption = match install_verified_selection_with_modules(
                &install, set, true, &registry, &selection, &evidence,
            ) {
                Err(error) => error.to_string(),
                Ok(status) => return Err(fail(format!("검사 중단 주입이 발생하지 않았습니다: {}", status.status))),
            };
            let pending = state_root(&install)?.join("pending.json");
            assert!(pending.exists(), "a mixed transaction remains recoverable after external writes: {interruption}");
            assert_eq!(sha(&archive)?, original_asar_sha, "the injected stop occurred before the ASAR swap");
            assert_eq!(fs::read(unpacked.join("theme.css"))?, b"patched external theme");
            assert_eq!(fs::read(unpacked.join("fonts/patch-font.bin"))?, b"isolated font resource");
            assert!(!unpacked.join("old.css").exists());
            assert!(review_recovery_with_registry(&install, &registry)?.recovery_available);
            let rolled_back = recover_with_registry(&install, &registry)?;
            assert_eq!(rolled_back.status, "UNPATCHED", "{}", rolled_back.reason);
            assert_eq!(sha(&archive)?, original_asar_sha);
            assert_eq!(fs::read(unpacked.join("theme.css"))?, b"official external theme");
            assert_eq!(fs::read(unpacked.join("old.css"))?, b"official removable resource");
            assert!(!unpacked.join("fonts/patch-font.bin").exists());
            assert!(!read_state(&install)?.as_ref().is_some_and(|state| state.get("externalResources").is_some()));

            inject_failure_after_next_asar_swap();
            assert!(install_verified_selection_with_modules(
                &install, set, true, &registry, &selection, &evidence,
            ).is_err());
            assert_ne!(sha(&archive)?, original_asar_sha, "the injected stop occurred after the ASAR swap");
            assert!(review_recovery_with_registry(&install, &registry)?.recovery_available);
            assert_eq!(recover_with_registry(&install, &registry)?.status, "APPLIED");
            assert_eq!(inspect_with_registry(&install, &registry).status, "APPLIED");
            assert_eq!(fs::read(unpacked.join("theme.css"))?, b"patched external theme");
            let patched_asar = Archive::open(&archive)?;
            assert!(patched_asar.read("src/app.js")?.windows(b"transaction-module-marker".len()).any(|part| part == b"transaction-module-marker"));
            assert_eq!(patched_asar.read("resources/dino-module/add.txt")?, b"module resource");
            assert!(!patched_asar.contains("resources/dino-module/remove.txt"));
            let applied_state = read_state(&install)?.ok_or_else(|| fail("혼합 적용 상태 기록이 없습니다."))?;
            let external_ledger = external_plan_from_state(Some(&applied_state))?;
            for relative_path in ["theme.css", "old.css"] {
                let entry = external_ledger.entries.iter().find(|entry| entry.relative_path == relative_path)
                    .ok_or_else(|| fail(format!("외부 파일 ledger 항목이 없습니다: {relative_path}")))?;
                let backup_relative = entry.backup_relative_path.as_deref()
                    .ok_or_else(|| fail(format!("외부 파일 백업 경로가 없습니다: {relative_path}")))?;
                let backup = external_state_file(&state_root(&install)?, backup_relative, false)?;
                assert_eq!(sha(&backup)?, entry.original_sha256.as_deref().unwrap_or_default());
            }

            fs::write(unpacked.join("theme.css"), b"user changed this resource")?;
            assert_ne!(inspect_with_registry(&install, &registry).status, "APPLIED");
            assert!(uninstall_with_registry(&install, &registry).is_err());
            assert_eq!(fs::read(unpacked.join("theme.css"))?, b"user changed this resource");
            fs::write(unpacked.join("theme.css"), b"patched external theme")?;
            let alternate = AlternateTransactionModule::new();
            let registry = ModuleRegistry::new(vec![&module, &alternate]).map_err(|error| fail(error.to_string()))?;
            let alternate_selection = BTreeSet::from([alternate.manifest.id.clone()]);
            let alternate_evidence = BTreeMap::from([(alternate.manifest.id.clone(), ModuleEvidence {
                issue_reproduced: true,
                anchor_occurrences: BTreeMap::from([("src/app.js:transaction-module".into(), 1)]),
                ..ModuleEvidence::default()
            })]);
            let switched = install_verified_selection_with_modules(
                &install, set, true, &registry, &alternate_selection, &alternate_evidence,
            )?;
            assert_eq!(switched.status, "APPLIED", "{}", switched.reason);
            assert_eq!(switched.composition_id.as_deref(), Some("03"));
            assert_eq!(fs::read(unpacked.join("theme.css"))?, b"alternate external theme");
            assert_eq!(fs::read(unpacked.join("old.css"))?, b"official removable resource");
            assert!(!unpacked.join("fonts/patch-font.bin").exists());
            let switched_state = read_state(&install)?.ok_or_else(|| fail("모듈 전환 후 상태 기록이 없습니다."))?;
            let switched_ledger = module_ledger_from_state(&switched_state)?.ok_or_else(|| fail("모듈 전환 ledger가 없습니다."))?;
            assert_eq!(switched_ledger.records.keys().cloned().collect::<BTreeSet<_>>(), alternate_selection);
            let alternate_plan = external_plan_from_state(Some(&switched_state))?;
            assert_eq!(alternate_plan.entries.len(), 1, "unselected module external resources are restored during transition");
            assert_eq!(alternate_plan.entries[0].relative_path, "theme.css");

            assert_eq!(uninstall_with_registry(&install, &registry)?.status, "UNPATCHED");
            assert_eq!(sha(&archive)?, original_asar_sha);
            let restored_asar = Archive::open(&archive)?;
            assert_eq!(restored_asar.read("src/app.js")?, setup_files["src/app.js"]);
            assert_eq!(restored_asar.read("resources/dino-module/remove.txt")?, b"official resource");
            assert!(!restored_asar.contains("resources/dino-module/add.txt"));
            assert_eq!(fs::read(unpacked.join("theme.css"))?, b"official external theme");
            assert_eq!(fs::read(unpacked.join("old.css"))?, b"official removable resource");
            assert!(!unpacked.join("fonts/patch-font.bin").exists());
            assert_eq!(fs::read(&sentinel)?, sentinel_bytes, "the isolated user profile sentinel is preserved");
            Ok(())
        })();
        drop(previous_appdata);
        let _ = fs::remove_dir_all(&base);
        outcome
    }

    #[test]
    fn external_resource_plan_rejects_directory_links_before_following_them() -> Result<()> {
        let (root, unpacked) = external_fixture("link")?;
        let outside = root.join("outside");
        fs::create_dir(&outside)?;
        fs::write(outside.join("sentinel.css"), b"outside remains unchanged")?;
        let link = unpacked.join("linked");
        #[cfg(windows)]
        let link_result = std::os::windows::fs::symlink_dir(&outside, &link);
        #[cfg(unix)]
        let link_result = std::os::unix::fs::symlink(&outside, &link);
        if let Err(error) = link_result {
            let _ = fs::remove_dir_all(root);
            return Err(fail(format!("격리 링크 보호 검사를 위한 임시 디렉터리 링크를 만들지 못했습니다: {error}")));
        }
        let mutation = ExternalResourceMutation { relative_path: "linked/sentinel.css".into(),
            action: ExternalResourceAction::Remove,
            expected_original_sha256: Some(format!("{:X}", Sha256::digest(b"outside remains unchanged"))),
            replacement: None };
        assert!(prepare_external_resource_plan(&root, &[mutation]).is_err());
        assert_eq!(fs::read(outside.join("sentinel.css"))?, b"outside remains unchanged");
        let _ = fs::remove_dir_all(root);
        Ok(())
    }

    #[cfg(feature = "isolated-validation-candidates")]
    #[test]
    fn isolated_candidate_write_roots_must_be_strict_children_of_evidence() {
        let evidence = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../validation-evidence");
        assert!(candidate_root_is_within_evidence(
            &evidence.join("candidate-install"),
            &evidence,
        ));
        assert!(!candidate_root_is_within_evidence(&evidence, &evidence));
        assert!(!candidate_root_is_within_evidence(
            &evidence.with_file_name("validation-evidence-copy").join("candidate-install"),
            &evidence,
        ));
        assert!(!candidate_root_is_within_evidence(
            Path::new(r"D:\LilacAnime"),
            &evidence,
        ));
    }

    const TX_MODULE_ID: &str = "dino.patch03.module.transaction-fixture";
    const TX_ALTERNATE_MODULE_ID: &str = "dino.patch03.module.transaction-alternate-fixture";
    const TX_DEPENDENT_MODULE_ID: &str = "dino.patch03.module.transaction-dependent-fixture";

    fn transaction_review(changed_files: Vec<String>) -> ModuleReview {
        ModuleReview {
            discovery_sources: vec![ModuleDiscoverySource::RegressionTest],
            discovery_reference: "native-rust/src/transaction.rs::request_modules_use_shared_apply_recovery_transition_and_restore_transaction".into(),
            target: "격리 transaction fixture의 app 및 resource 파일".into(),
            purpose: "공통 적용, 전환, 복구 및 원본 복원을 검증합니다.".into(),
            reproduction_conditions: vec!["공식 원본을 복제한 격리 fixture에서 module transaction을 실행합니다.".into()],
            changed_files,
            applicability_conditions: vec!["등록된 구조 anchor가 원본에서 정확히 한 번 일치합니다.".into()],
            performance_evidence: Vec::new(),
            pre_verification: vec!["공식 원본 fixture와 격리 프로필 sentinel을 기록합니다.".into()],
            post_verification: vec!["생성 결과, ledger, 복구와 원본 복원을 검사합니다.".into()],
            official_resolution_criteria: vec!["실제 대상 anchor와 acceptance 검사가 모두 통과하면 제외합니다.".into()],
            removal_restore_conditions: vec!["기존 ledger와 공통 transaction으로 제거하고 원본 SHA를 확인합니다.".into()],
        }
    }

    fn transaction_module_file_scope() -> Vec<String> {
        [
            "src/app.js",
            "src/theme.css",
            "resources/dino-module/add.txt",
            "resources/dino-module/replace.txt",
            "resources/dino-module/remove.txt",
        ]
        .into_iter()
        .map(str::to_owned)
        .collect()
    }

    struct TransactionModule {
        manifest: ModuleManifest,
        fail_preview: bool,
        fail_verify: bool,
    }

    impl TransactionModule {
        fn new() -> Self {
            let changed_files = transaction_module_file_scope();
            Self {
                manifest: ModuleManifest {
                    id: TX_MODULE_ID.into(),
                    title: "격리 공통 트랜잭션 검사".into(),
                    revision: 1,
                    order: 1,
                    dependencies: Vec::new(),
                    conflicts: Vec::new(),
                    required_anchors: vec!["src/app.js:transaction-module".into()],
                    review: transaction_review(changed_files),
                },
                fail_preview: false,
                fail_verify: false,
            }
        }
    }

    impl PatchModule for TransactionModule {
        fn manifest(&self) -> &ModuleManifest { &self.manifest }
        fn file_scope(&self) -> Vec<String> {
            transaction_module_file_scope()
        }
        fn external_resource_mutations(&self) -> Vec<ExternalResourceMutation> {
            vec![
                ExternalResourceMutation {
                    relative_path: "fonts/patch-font.bin".into(),
                    action: ExternalResourceAction::Add,
                    expected_original_sha256: None,
                    replacement: Some(b"isolated font resource".to_vec()),
                },
                ExternalResourceMutation {
                    relative_path: "theme.css".into(),
                    action: ExternalResourceAction::Replace,
                    expected_original_sha256: Some(format!("{:X}", Sha256::digest(b"official external theme"))),
                    replacement: Some(b"patched external theme".to_vec()),
                },
                ExternalResourceMutation {
                    relative_path: "old.css".into(),
                    action: ExternalResourceAction::Remove,
                    expected_original_sha256: Some(format!("{:X}", Sha256::digest(b"official removable resource"))),
                    replacement: None,
                },
            ]
        }
        fn inspect_source(&self, source: &ModuleArtifact) -> ModuleEvidence {
            let occurrences = source.files.get("src/app.js")
                .and_then(|bytes| std::str::from_utf8(bytes).ok())
                .map_or(0, |text| text.matches("transaction-module\n").count());
            ModuleEvidence {
                issue_reproduced: occurrences == 1,
                source_structure_inspected: true,
                anchor_occurrences: BTreeMap::from([("src/app.js:transaction-module".into(), occurrences)]),
                ..ModuleEvidence::default()
            }
        }
        fn preview(&self, source: &ModuleArtifact) -> std::result::Result<ModuleArtifact, String> {
            if self.fail_preview { return Err("test preview failure".into()); }
            let mut candidate = source.clone();
            let app = candidate.files.get("src/app.js").ok_or("app.js missing")?;
            let app = std::str::from_utf8(app).map_err(|_| "app.js utf8")?;
            candidate.files.insert("src/app.js".into(), format!("{app}\n// transaction-module-marker\n").into_bytes());
            let css = candidate.files.get("src/theme.css").ok_or("theme.css missing")?;
            let css = std::str::from_utf8(css).map_err(|_| "theme.css utf8")?;
            candidate.files.insert("src/theme.css".into(), format!("{css}\n/* transaction-module-style */\n").into_bytes());
            candidate.files.insert("resources/dino-module/add.txt".into(), b"module resource".to_vec());
            candidate.files.insert("resources/dino-module/replace.txt".into(), b"updated module resource".to_vec());
            if candidate.files.remove("resources/dino-module/remove.txt").is_none() {
                return Err("removal fixture missing".into());
            }
            Ok(candidate)
        }
        fn verify(&self, candidate: &ModuleArtifact) -> std::result::Result<(), String> {
            let app_has_marker = candidate.files.get("src/app.js")
                .and_then(|bytes| std::str::from_utf8(bytes).ok())
                .is_some_and(|text| text.contains("transaction-module-marker"));
            let css_has_marker = candidate.files.get("src/theme.css")
                .and_then(|bytes| std::str::from_utf8(bytes).ok())
                .is_some_and(|text| text.contains("transaction-module-style"));
            if self.fail_verify || !app_has_marker || !css_has_marker
                || candidate.files.get("resources/dino-module/add.txt").map(Vec::as_slice) != Some(b"module resource")
                || candidate.files.get("resources/dino-module/replace.txt").map(Vec::as_slice) != Some(b"updated module resource")
                || candidate.files.contains_key("resources/dino-module/remove.txt") {
                return Err("module output verification failed".into());
            }
            Ok(())
        }
    }

    struct AlternateTransactionModule {
        manifest: ModuleManifest,
    }

    impl AlternateTransactionModule {
        fn new() -> Self {
            let changed_files = vec!["resources/dino-module/alternate.txt".into()];
            Self {
                manifest: ModuleManifest {
                    id: TX_ALTERNATE_MODULE_ID.into(),
                    title: "격리 외부 리소스 전환 검사".into(),
                    revision: 1,
                    order: 2,
                    dependencies: Vec::new(),
                    conflicts: Vec::new(),
                    required_anchors: vec!["src/app.js:transaction-module".into()],
                    review: transaction_review(changed_files),
                },
            }
        }
    }

    impl PatchModule for AlternateTransactionModule {
        fn manifest(&self) -> &ModuleManifest { &self.manifest }
        fn file_scope(&self) -> Vec<String> {
            vec!["resources/dino-module/alternate.txt".into()]
        }
        fn external_resource_mutations(&self) -> Vec<ExternalResourceMutation> {
            vec![ExternalResourceMutation {
                relative_path: "theme.css".into(),
                action: ExternalResourceAction::Replace,
                expected_original_sha256: Some(format!("{:X}", Sha256::digest(b"official external theme"))),
                replacement: Some(b"alternate external theme".to_vec()),
            }]
        }
        fn inspect_source(&self, source: &ModuleArtifact) -> ModuleEvidence {
            let occurrences = source.files.get("src/app.js")
                .and_then(|bytes| std::str::from_utf8(bytes).ok())
                .map_or(0, |text| text.matches("transaction-module\n").count());
            ModuleEvidence {
                issue_reproduced: occurrences == 1,
                source_structure_inspected: true,
                anchor_occurrences: BTreeMap::from([("src/app.js:transaction-module".into(), occurrences)]),
                ..ModuleEvidence::default()
            }
        }
        fn preview(&self, source: &ModuleArtifact) -> std::result::Result<ModuleArtifact, String> {
            let mut candidate = source.clone();
            candidate.files.insert("resources/dino-module/alternate.txt".into(), b"alternate module resource".to_vec());
            Ok(candidate)
        }
        fn verify(&self, candidate: &ModuleArtifact) -> std::result::Result<(), String> {
            if candidate.files.get("resources/dino-module/alternate.txt").map(Vec::as_slice)
                != Some(b"alternate module resource") {
                return Err("alternate module output verification failed".into());
            }
            Ok(())
        }
    }

    struct DependentTransactionModule {
        manifest: ModuleManifest,
        fail_preview: bool,
    }

    impl DependentTransactionModule {
        fn new() -> Self {
            let changed_files = vec!["resources/dino-module/dependent.txt".into()];
            Self {
                manifest: ModuleManifest {
                    id: TX_DEPENDENT_MODULE_ID.into(),
                    title: "격리 의존 모듈 트랜잭션 검사".into(),
                    revision: 1,
                    order: 2,
                    dependencies: vec![TX_MODULE_ID.into()],
                    conflicts: Vec::new(),
                    required_anchors: vec!["src/app.js:transaction-module".into()],
                    review: transaction_review(changed_files),
                },
                fail_preview: false,
            }
        }
    }

    impl PatchModule for DependentTransactionModule {
        fn manifest(&self) -> &ModuleManifest { &self.manifest }
        fn file_scope(&self) -> Vec<String> {
            vec!["resources/dino-module/dependent.txt".into()]
        }
        fn inspect_source(&self, source: &ModuleArtifact) -> ModuleEvidence {
            let occurrences = source.files.get("src/app.js")
                .and_then(|bytes| std::str::from_utf8(bytes).ok())
                .map_or(0, |text| text.matches("transaction-module\n").count());
            ModuleEvidence {
                issue_reproduced: occurrences == 1,
                source_structure_inspected: true,
                anchor_occurrences: BTreeMap::from([("src/app.js:transaction-module".into(), occurrences)]),
                ..ModuleEvidence::default()
            }
        }
        fn preview(&self, source: &ModuleArtifact) -> std::result::Result<ModuleArtifact, String> {
            if self.fail_preview { return Err("dependent module preview failure".into()); }
            let mut candidate = source.clone();
            candidate.files.insert("resources/dino-module/dependent.txt".into(), b"dependent module resource".to_vec());
            Ok(candidate)
        }
        fn verify(&self, candidate: &ModuleArtifact) -> std::result::Result<(), String> {
            if candidate.files.get("resources/dino-module/dependent.txt").map(Vec::as_slice)
                != Some(b"dependent module resource") {
                return Err("dependent module output verification failed".into());
            }
            Ok(())
        }
    }

    struct RestoreAppData(Option<std::ffi::OsString>);
    impl Drop for RestoreAppData {
        fn drop(&mut self) {
            if let Some(value) = self.0.take() {
                env::set_var("APPDATA", value);
            } else {
                env::remove_var("APPDATA");
            }
        }
    }

    // A synthetic official-layout ASAR carries the exact current insertion
    // anchors. It exercises structural selection without bundling user data.
    fn fixture(path:&Path, version:&str, broken:bool)->Result<()> {
        fixture_with_player_marker(path, version, broken, "fixture-player-v1")
    }

    #[test]
    fn request_modules_use_shared_apply_recovery_transition_and_restore_transaction() -> Result<()> {
        let _guard = APPDATA_LOCK.lock().map_err(|_| fail("APPDATA test lock poisoned"))?;
        let base = env::temp_dir().join(format!("dino-patch03-shared-tx-{}-{}", std::process::id(), Utc::now().timestamp_nanos_opt().unwrap_or_default()));
        let root = base.join("install-copy");
        let resources = root.join("resources");
        let profile = base.join("isolated-appdata");
        fs::create_dir_all(&resources)?;
        fs::create_dir_all(&profile)?;
        fs::write(root.join("LilacAnime.exe"), b"isolated transaction fixture only")?;
        let raw = base.join("official-base.asar");
        let source = base.join("official-with-module-fixtures.asar");
        let result = (|| -> Result<()> {
            fixture(&raw, "0.5.999", false)?;
            let mut setup_files = BTreeMap::new();
            let mut transaction_app = Archive::open(&raw)?.read("src/app.js")?;
            transaction_app.extend_from_slice(b"\n// transaction-module\n");
            setup_files.insert("src/app.js".into(), transaction_app);
            setup_files.insert("src/theme.css".into(), b".theme{color:white}\n".to_vec());
            setup_files.insert("resources/dino-module/remove.txt".into(), b"official resource".to_vec());
            setup_files.insert("resources/dino-module/replace.txt".into(), b"original resource".to_vec());
            Archive::open(&raw)?.write_modified(&source, &setup_files)?;
            fs::copy(&source, resources.join("app.asar"))?;
            let original_sha = sha(&resources.join("app.asar"))?;
            let previous_appdata = RestoreAppData(env::var_os("APPDATA"));
            env::set_var("APPDATA", &profile);
            let outcome = (|| -> Result<()> {
                let install = installed_root(&root)?;
                let module = TransactionModule::new();
                let dependent = DependentTransactionModule::new();
                let registry = ModuleRegistry::new(vec![&module, &dependent]).map_err(|error| fail(error.to_string()))?;
                let module_id = module.manifest.id.clone();
                let dependent_id = dependent.manifest.id.clone();
                let selection = BTreeSet::from([module_id.clone(), dependent_id.clone()]);
                let evidence = BTreeMap::from([(module_id.clone(), ModuleEvidence {
                    issue_reproduced: true,
                    anchor_occurrences: BTreeMap::from([("src/app.js:transaction-module".into(), 1)]),
                    ..ModuleEvidence::default()
                }), (dependent_id.clone(), ModuleEvidence {
                    issue_reproduced: true,
                    anchor_occurrences: BTreeMap::from([("src/app.js:transaction-module".into(), 1)]),
                    ..ModuleEvidence::default()
                })]);
                let set = PatchSet::parse_id("01+02+03").map_err(fail)?;
                let rejected_module = TransactionModule::new();
                let rejected_dependent = DependentTransactionModule { fail_preview: true, ..DependentTransactionModule::new() };
                let rejected_registry = ModuleRegistry::new(vec![&rejected_module, &rejected_dependent]).map_err(|error| fail(error.to_string()))?;
                let rejected = apply_selection_with_request_modules(
                    &install, set, true, &rejected_registry, &selection, &evidence,
                );
                assert!(
                    rejected.is_err(),
                    "the rejected dependent module unexpectedly returned success: {:?}",
                    rejected.map(|status| (status.status, status.reason)),
                );
                assert_eq!(sha(&archive_path(&install))?, original_sha);
                assert!(!state_root(&install)?.exists());
                inject_failure_after_next_asar_swap();
                let interruption = apply_selection_with_request_modules(&install, set, true, &registry, &selection, &evidence)
                    .expect_err("the test-only post-swap interruption should leave a recoverable journal");
                assert!(interruption.to_string().contains("검사 전용 ASAR 교체 직후"), "unexpected interruption: {interruption}");
                let pending_path = state_root(&install)?.join("pending.json");
                let state: Value = serde_json::from_slice(&fs::read(&pending_path)?)?;
                assert_ne!(sha(&archive_path(&install))?, original_sha);
                assert!(read_state(&install)?.is_none());
                assert_eq!(state["status"], "APPLIED");
                assert_eq!(state["originalSha256"], original_sha);
                assert_eq!(state["patchedSha256"], sha(&archive_path(&install))?);
                let ledger = ModuleLedger::from_json(&state["moduleLedger"]).map_err(|error| fail(error.to_string()))?;
                assert_eq!(ledger.records[&module_id].revision, 1);
                assert_eq!(ledger.records[&dependent_id].revision, 1);
                assert_eq!(ledger.records.len(), 2);
                let patched_archive = Archive::open(&archive_path(&install))?;
                assert!(patched_archive.read("src/app.js")?.windows(b"transaction-module-marker".len()).any(|part| part == b"transaction-module-marker"));
                assert!(patched_archive.read("src/theme.css")?.windows(b"transaction-module-style".len()).any(|part| part == b"transaction-module-style"));
                assert_eq!(patched_archive.read("resources/dino-module/add.txt")?, b"module resource");
                assert_eq!(patched_archive.read("resources/dino-module/replace.txt")?, b"updated module resource");
                assert_eq!(patched_archive.read("resources/dino-module/dependent.txt")?, b"dependent module resource");
                assert!(!patched_archive.contains("resources/dino-module/remove.txt"));
                // The real pending record is reconciled after the simulated crash.
                assert!(review_recovery_with_registry(&install, &registry)?.recovery_available);
                let recovered = recover_with_registry(&install, &registry)?;
                assert_eq!(recovered.status, "APPLIED", "{}", recovered.reason);
                assert_eq!(inspect_with_registry(&install, &registry).status, "APPLIED");
                assert_eq!(sha(&archive_path(&install))?, state["patchedSha256"]);

                // Omitting the request module recomposes the same source through
                // the existing composition-transition journal and drops its asset.
                let base_only = apply_selection_with_request_modules(
                    &install, PatchSet::parse_id("01").map_err(fail)?, true,
                    &registry, &BTreeSet::new(), &BTreeMap::new(),
                )?;
                assert_eq!(base_only.status, "APPLIED", "{}", base_only.reason);
                let transitioned = Archive::open(&archive_path(&install))?;
                assert!(!transitioned.contains("resources/dino-module/add.txt"));
                assert_eq!(transitioned.read("resources/dino-module/replace.txt")?, b"original resource");
                assert!(!transitioned.contains("resources/dino-module/dependent.txt"));
                assert_eq!(transitioned.read("resources/dino-module/remove.txt")?, b"official resource");
                assert!(!transitioned.read("src/app.js")?.windows(b"transaction-module-marker".len()).any(|part| part == b"transaction-module-marker"));
                let transition_state = read_state(&install)?.ok_or_else(|| fail("transition state missing"))?;
                assert!(transition_state["moduleLedger"].is_null());
                assert_eq!(transition_state["sourceModuleLedger"]["namespace"], patch03_registry::STORAGE_NAMESPACE);
                assert_eq!(inspect_with_registry(&install, &registry).status, "APPLIED");

                assert_eq!(uninstall_with_registry(&install, &registry)?.status, "UNPATCHED");
                assert_eq!(sha(&archive_path(&install))?, original_sha);
                assert_eq!(fs::read(&backup_for_state(&install, &transition_state)?)?, fs::read(&source)?);
                Ok(())
            })();
            drop(previous_appdata);
            outcome
        })();
        let _ = fs::remove_dir_all(&base);
        result
    }

    #[test]
    fn patch03_module_only_and_all_supported_combinations_share_one_transaction() -> Result<()> {
        let _guard = APPDATA_LOCK.lock().map_err(|_| fail("APPDATA test lock poisoned"))?;
        let base = env::temp_dir().join(format!(
            "dino-patch03-seven-combinations-{}-{}",
            std::process::id(),
            Utc::now().timestamp_nanos_opt().unwrap_or_default()
        ));
        let install = base.join("install-copy");
        let resources = install.join("resources");
        let profile = base.join("isolated-appdata");
        fs::create_dir_all(&resources)?;
        fs::create_dir_all(&profile)?;
        fs::write(install.join("LilacAnime.exe"), b"isolated transaction fixture only")?;
        let archive = resources.join("app.asar");
        let sentinel = profile.join("profile-sentinel.json");
        let sentinel_bytes = br#"{"keep":"patch03-seven-combinations"}"#;
        fs::write(&sentinel, sentinel_bytes)?;
        let result = (|| -> Result<()> {
            let raw = base.join("official-base.asar");
            let source = base.join("official-with-module-anchor.asar");
            fixture(&raw, "0.5.999", false)?;
            let mut setup_files = BTreeMap::from([
                ("src/theme.css".into(), b".theme{color:white}\n".to_vec()),
                ("resources/dino-module/remove.txt".into(), b"official resource".to_vec()),
                ("resources/dino-module/replace.txt".into(), b"original resource".to_vec()),
            ]);
            let mut app = String::from_utf8(Archive::open(&raw)?.read("src/app.js")?)
                .map_err(|error| fail(error.to_string()))?;
            app.push_str("\n// transaction-module\n");
            setup_files.insert("src/app.js".into(), app.into_bytes());
            Archive::open(&raw)?.write_modified(&source, &setup_files)?;
            fs::copy(&source, &archive)?;
            let original = sha(&archive)?;
            let previous_appdata = RestoreAppData(env::var_os("APPDATA"));
            env::set_var("APPDATA", &profile);
            let outcome = (|| -> Result<()> {
                let install = installed_root(&install)?;
                let primary = TransactionModule::new();
                let dependent = DependentTransactionModule::new();
                let registry = ModuleRegistry::new(vec![&primary, &dependent])
                    .map_err(|error| fail(error.to_string()))?;
                let selected_modules = BTreeSet::from([
                    primary.manifest.id.clone(),
                    dependent.manifest.id.clone(),
                ]);
                let evidence = selected_modules.iter().map(|id| {
                    (id.clone(), ModuleEvidence {
                        issue_reproduced: true,
                        anchor_occurrences: BTreeMap::from([("src/app.js:transaction-module".into(), 1)]),
                        ..ModuleEvidence::default()
                    })
                }).collect::<BTreeMap<_, _>>();

                for (id, feature_flags) in [
                    ("03", [false, false, true]),
                    ("01+03", [true, false, true]),
                    ("01+02+03", [true, true, true]),
                    ("02+03", [false, true, true]),
                ] {
                    let set = PatchSet::parse_id(id).map_err(fail)?;
                    let installed = apply_selection_with_request_modules(
                        &install, set, true, &registry, &selected_modules, &evidence,
                    )?;
                    assert_eq!(installed.status, "APPLIED", "{id}: {}", installed.reason);
                    let patched = Archive::open(&archive)?;
                    let html = String::from_utf8(patched.read("src/index.html")?)
                        .map_err(|error| fail(error.to_string()))?;
                    for (feature, expected) in ["01", "02", "03"].into_iter().zip(feature_flags) {
                        assert_eq!(html.contains(&format!("data-patch{feature}=\"true\"")), expected,
                            "Patch {feature} feature marker for {id}");
                    }
                    assert!(html.contains(&format!("data-dino-composition=\"{id}\"")));
                    assert!(html.contains("data-dino-legacy-double-speed=\"false\""));
                    let state = read_state(&install)?.ok_or_else(|| fail("dynamic state missing"))?;
                    assert_eq!(dynamic_record_composition(&state)?.id(), id);
                    let ledger = ModuleLedger::from_json(&state["moduleLedger"])
                        .map_err(|error| fail(error.to_string()))?;
                    assert_eq!(ledger.records.len(), 2);
                    assert_eq!(fs::read(&sentinel)?, sentinel_bytes);
                }

                for id in ["01+02", "01", "02"] {
                    let set = PatchSet::parse_id(id).map_err(fail)?;
                    let installed = apply_selection_with_request_modules(
                        &install, set, true, &registry, &BTreeSet::new(), &BTreeMap::new(),
                    )?;
                    assert_eq!(installed.status, "APPLIED", "{id}: {}", installed.reason);
                    let patched = Archive::open(&archive)?;
                    let html = String::from_utf8(patched.read("src/index.html")?)
                        .map_err(|error| fail(error.to_string()))?;
                    assert!(html.contains(&format!("data-dino-composition=\"{id}\"")));
                    assert!(html.contains("data-patch03=\"false\""));
                    let state = read_state(&install)?.ok_or_else(|| fail("static composition state missing"))?;
                    assert!(state["moduleLedger"].is_null(), "{id} must remove active request modules");
                    assert_eq!(fs::read(&sentinel)?, sentinel_bytes);
                }

                let same = apply_selection_with_request_modules(
                    &install,
                    PatchSet::parse_id("02").map_err(fail)?,
                    true,
                    &registry,
                    &BTreeSet::new(),
                    &BTreeMap::new(),
                )?;
                assert_eq!(same.status, "ALREADY_APPLIED");
                assert_eq!(uninstall_with_registry(&install, &registry)?.status, "UNPATCHED");
                assert_eq!(sha(&archive)?, original);
                assert_eq!(fs::read(&sentinel)?, sentinel_bytes);
                Ok(())
            })();
            drop(previous_appdata);
            outcome
        })();
        let _ = fs::remove_dir_all(&base);
        result
    }

    #[test]
    fn patch03_selected_subset_is_preflighted_instead_of_requiring_default_all_modules() -> Result<()> {
        let _guard = APPDATA_LOCK.lock().map_err(|_| fail("APPDATA test lock poisoned"))?;
        let base = env::temp_dir().join(format!(
            "dino-patch03-selected-subset-{}-{}",
            std::process::id(),
            Utc::now().timestamp_nanos_opt().unwrap_or_default()
        ));
        let install = base.join("install-copy");
        let resources = install.join("resources");
        let profile = base.join("isolated-appdata");
        fs::create_dir_all(&resources)?;
        fs::create_dir_all(&profile)?;
        fs::write(install.join("LilacAnime.exe"), b"isolated transaction fixture only")?;
        let archive = resources.join("app.asar");
        let result = (|| -> Result<()> {
            let raw = base.join("official-base.asar");
            let source = base.join("official-with-module-anchor.asar");
            fixture(&raw, "0.5.999", false)?;
            let mut app = String::from_utf8(Archive::open(&raw)?.read("src/app.js")?)
                .map_err(|error| fail(error.to_string()))?;
            app.push_str("\n// transaction-module\n");
            Archive::open(&raw)?.write_modified(&source, &BTreeMap::from([
                ("src/app.js".into(), app.into_bytes()),
                ("src/theme.css".into(), b".theme{color:white}\n".to_vec()),
                ("resources/dino-module/remove.txt".into(), b"official resource".to_vec()),
                ("resources/dino-module/replace.txt".into(), b"original resource".to_vec()),
            ]))?;
            fs::copy(&source, &archive)?;
            let original_sha = sha(&archive)?;
            let previous_appdata = RestoreAppData(env::var_os("APPDATA"));
            env::set_var("APPDATA", &profile);
            let outcome = (|| -> Result<()> {
                let install = installed_root(&install)?;
                let primary = TransactionModule::new();
                let mut conflicting = TransactionModule::new();
                conflicting.manifest.id = "dino.patch03.module.transaction-conflict-fixture".into();
                conflicting.manifest.title = "격리 충돌 모듈 검사".into();
                conflicting.manifest.order = 2;
                conflicting.manifest.conflicts = vec![primary.manifest.id.clone()];
                let registry = ModuleRegistry::new(vec![&primary, &conflicting])
                    .map_err(|error| fail(error.to_string()))?;
                let checked = inspect_with_registry(&install, &registry);
                let default_patch03 = checked.compatibility.iter()
                    .find(|item| item.composition_id == "03")
                    .ok_or_else(|| fail("Patch 03 기본 모듈 호환 검사가 없습니다."))?;
                assert_eq!(default_patch03.state, "INCOMPATIBLE");
                let selected = BTreeSet::from([primary.manifest.id.clone()]);
                let applied = apply_selection_with_request_modules(
                    &install,
                    PatchSet::parse_id("03").map_err(fail)?,
                    true,
                    &registry,
                    &selected,
                    &BTreeMap::new(),
                )?;
                assert_eq!(applied.status, "APPLIED", "{}", applied.reason);
                let state = read_state(&install)?.ok_or_else(|| fail("selected module state missing"))?;
                let ledger = ModuleLedger::from_json(&state["moduleLedger"])
                    .map_err(|error| fail(error.to_string()))?;
                assert_eq!(ledger.records.keys().cloned().collect::<BTreeSet<_>>(), selected);
                assert_eq!(uninstall_with_registry(&install, &registry)?.status, "UNPATCHED");
                assert_eq!(sha(&archive)?, original_sha);
                Ok(())
            })();
            drop(previous_appdata);
            outcome
        })();
        let _ = fs::remove_dir_all(&base);
        result
    }

    #[test]
    fn requested_history_and_continue_modules_apply_transition_and_restore_from_pinned_v0568() -> Result<()> {
        const HISTORY_ID: &str = "dino.patch03.module.history-group-by-work";
        const CONTINUE_ID: &str = "dino.patch03.module.continue-resume-position-details";
        const OFFICIAL_V0568_SHA256: &str =
            "863C005D760F3EFBB7FFF48DCEA493D62844D360063CA0EA9AFE20D197E975A2";

        let _guard = APPDATA_LOCK.lock().map_err(|_| fail("APPDATA test lock poisoned"))?;
        let official = std::env::var_os("DINO_PATCH03_OFFICIAL_ASAR")
            .map(PathBuf::from)
            .ok_or_else(|| fail("격리 Patch 03 기록·이어보기 검증에는 고정된 공식 v0.5.68 ASAR가 필요합니다."))?;
        if !official.is_file() {
            return Err(fail(format!("공식 v0.5.68 검증 ASAR를 찾지 못했습니다: {}", official.display())));
        }

        let base = env::temp_dir().join(format!(
            "dino-patch03-history-resume-{}-{}",
            std::process::id(),
            Utc::now().timestamp_nanos_opt().unwrap_or_default()
        ));
        let root = base.join("isolated-install-copy");
        let resources = root.join("resources");
        let profile = base.join("isolated-appdata");
        fs::create_dir_all(&resources)?;
        fs::create_dir_all(&profile)?;
        fs::write(root.join("LilacAnime.exe"), b"isolated transaction fixture only")?;
        let archive = resources.join("app.asar");
        let sentinel = profile.join("profile-sentinel.json");
        fs::write(&sentinel, br#"{"keep":"history-grouping-test"}"#)?;

        let result = (|| -> Result<()> {
            fs::copy(&official, &archive)?;
            let original_sha = sha(&archive)?;
            if original_sha != OFFICIAL_V0568_SHA256 {
                return Err(fail("공식 v0.5.68 입력 ASAR SHA-256이 기준값과 다릅니다."));
            }

            let previous_appdata = RestoreAppData(env::var_os("APPDATA"));
            env::set_var("APPDATA", &profile);
            let outcome = (|| -> Result<()> {
                let install = installed_root(&root)?;
                let registry = patch03_registry::production_registry();
                let selected = BTreeSet::from([CONTINUE_ID.to_owned()]);
                let applied = apply_selection_with_request_modules(
                    &install,
                    PatchSet::parse_id("03").map_err(fail)?,
                    true,
                    &registry,
                    &selected,
                    &BTreeMap::new(),
                )?;
                assert_eq!(applied.status, "APPLIED", "{}", applied.reason);

                let patched = Archive::open(&archive)?;
                let html = String::from_utf8(patched.read("src/index.html")?)
                    .map_err(|error| fail(error.to_string()))?;
                let app = String::from_utf8(patched.read("src/app.js")?)
                    .map_err(|error| fail(error.to_string()))?;
                assert!(!html.contains("id=\"dinoHistoryGroupToggle\""));
                assert!(!patched.contains("src/dino-patch03-history-groups.js"));
                let continue_index = html.find("dino-patch03-continue-resume-details.js")
                    .ok_or_else(|| fail("이어보기 helper script가 없습니다."))?;
                let app_index = html.find("<script src=\"app.js\"></script>")
                    .ok_or_else(|| fail("공식 앱 script 연결점이 없습니다."))?;
                assert!(continue_index < app_index, "continue helper must load before app.js");
                assert!(app.contains("__dinoPatch03ContinueDetails?.update"));
                assert!(app.contains("__dinoPatch03ContinueDetails?.resumeTarget"));
                assert!(patched.contains("src/dino-patch03-continue-resume-details.js"));
                assert!(patched.contains("src/dino-patch03-continue-resume-details.css"));

                let applied_sha = sha(&archive)?;
                let state = read_state(&install)?.ok_or_else(|| fail("이어보기 모듈 적용 기록이 없습니다."))?;
                assert_eq!(state["originalSha256"].as_str(), Some(original_sha.as_str()));
                assert_eq!(state["patchedSha256"].as_str(), Some(applied_sha.as_str()));
                let ledger = ModuleLedger::from_json(&state["moduleLedger"])
                    .map_err(|error| fail(error.to_string()))?;
                assert_eq!(ledger.records.keys().cloned().collect::<BTreeSet<_>>(), selected);
                assert_eq!(ledger.records[CONTINUE_ID].file_paths.len(), 4);
                assert_eq!(fs::read(&sentinel)?, br#"{"keep":"history-grouping-test"}"#);

                let combined_selection = BTreeSet::from([HISTORY_ID.to_owned(), CONTINUE_ID.to_owned()]);
                let combined = apply_selection_with_request_modules(
                    &install,
                    PatchSet::parse_id("03").map_err(fail)?,
                    true,
                    &registry,
                    &combined_selection,
                    &BTreeMap::new(),
                )?;
                assert_eq!(combined.status, "APPLIED", "{}", combined.reason);
                let combined_archive = Archive::open(&archive)?;
                let combined_html = String::from_utf8(combined_archive.read("src/index.html")?)
                    .map_err(|error| fail(error.to_string()))?;
                let combined_app = String::from_utf8(combined_archive.read("src/app.js")?)
                    .map_err(|error| fail(error.to_string()))?;
                let history_index = combined_html.find("dino-patch03-history-groups.js")
                    .ok_or_else(|| fail("기록 그룹화 helper script가 없습니다."))?;
                let continue_index = combined_html.find("dino-patch03-continue-resume-details.js")
                    .ok_or_else(|| fail("이어보기 helper script가 없습니다."))?;
                let app_index = combined_html.find("<script src=\"app.js\"></script>")
                    .ok_or_else(|| fail("공식 앱 script 연결점이 없습니다."))?;
                assert!(history_index < app_index && continue_index < app_index);
                assert!(combined_html.contains("id=\"dinoHistoryGroupToggle\""));
                assert!(combined_app.contains("__dinoPatch03HistoryGroups?.render"));
                assert!(combined_app.contains("__dinoPatch03HistoryGroups?.setRerender"));
                assert!(combined_app.contains("__dinoPatch03ContinueDetails?.update"));
                assert!(combined_app.contains("__dinoPatch03ContinueDetails?.resumeTarget"));
                assert!(combined_archive.contains("src/dino-patch03-history-groups.js"));
                assert!(combined_archive.contains("src/dino-patch03-history-groups.css"));
                assert!(combined_archive.contains("src/dino-patch03-continue-resume-details.js"));
                assert!(combined_archive.contains("src/dino-patch03-continue-resume-details.css"));
                let combined_state = read_state(&install)?.ok_or_else(|| fail("두 모듈 조합 기록이 없습니다."))?;
                let combined_ledger = ModuleLedger::from_json(&combined_state["moduleLedger"])
                    .map_err(|error| fail(error.to_string()))?;
                assert_eq!(combined_ledger.records.keys().cloned().collect::<BTreeSet<_>>(), combined_selection);
                assert_eq!(combined_ledger.records[HISTORY_ID].file_paths.len(), 4);
                assert_eq!(combined_ledger.records[CONTINUE_ID].file_paths.len(), 4);
                assert_eq!(fs::read(&sentinel)?, br#"{"keep":"history-grouping-test"}"#);

                let history_only_selection = BTreeSet::from([HISTORY_ID.to_owned()]);
                let history_only = apply_selection_with_request_modules(
                    &install,
                    PatchSet::parse_id("03").map_err(fail)?,
                    true,
                    &registry,
                    &history_only_selection,
                    &BTreeMap::new(),
                )?;
                assert_eq!(history_only.status, "APPLIED", "{}", history_only.reason);
                let history_only_archive = Archive::open(&archive)?;
                let history_only_html = String::from_utf8(history_only_archive.read("src/index.html")?)
                    .map_err(|error| fail(error.to_string()))?;
                assert!(history_only_html.contains("dino-patch03-history-groups.js"));
                assert!(!history_only_archive.contains("src/dino-patch03-continue-resume-details.js"));
                let history_only_state =
                    read_state(&install)?.ok_or_else(|| fail("이어보기 선택 해제 기록이 없습니다."))?;
                let history_only_ledger = ModuleLedger::from_json(&history_only_state["moduleLedger"])
                    .map_err(|error| fail(error.to_string()))?;
                assert_eq!(
                    history_only_ledger.records.keys().cloned().collect::<BTreeSet<_>>(),
                    history_only_selection
                );
                assert_eq!(fs::read(&sentinel)?, br#"{"keep":"history-grouping-test"}"#);

                let transitioned = apply_selection_with_request_modules(
                    &install,
                    PatchSet::parse_id("02").map_err(fail)?,
                    true,
                    &registry,
                    &BTreeSet::new(),
                    &BTreeMap::new(),
                )?;
                assert_eq!(transitioned.status, "APPLIED", "{}", transitioned.reason);
                let after_transition = Archive::open(&archive)?;
                let transitioned_html = String::from_utf8(after_transition.read("src/index.html")?)
                    .map_err(|error| fail(error.to_string()))?;
                assert!(transitioned_html.contains("data-patch02=\"true\""));
                assert!(transitioned_html.contains("data-patch03=\"false\""));
                assert!(!after_transition.contains("src/dino-patch03-history-groups.js"));
                assert!(!after_transition.contains("src/dino-patch03-continue-resume-details.js"));
                assert_eq!(fs::read(&sentinel)?, br#"{"keep":"history-grouping-test"}"#);

                assert_eq!(uninstall_with_registry(&install, &registry)?.status, "UNPATCHED");
                assert_eq!(sha(&archive)?, original_sha);
                assert_eq!(fs::read(&sentinel)?, br#"{"keep":"history-grouping-test"}"#);
                Ok(())
            })();
            drop(previous_appdata);
            outcome
        })();

        let _ = fs::remove_dir_all(&base);
        result
    }

    #[test]
    #[ignore = "requires the locally preserved official v0.5.67 ASAR; run explicitly for the test-only Patch 03 module smoke"]
    fn test_only_remote_focus_module_applies_and_restores_through_shared_transaction_on_official_copy() -> Result<()> {
        let _guard = APPDATA_LOCK.lock().map_err(|_| fail("APPDATA test lock poisoned"))?;
        let official = std::env::var_os("DINO_PATCH03_OFFICIAL_ASAR")
            .map(PathBuf::from)
            .unwrap_or_else(|| {
                Path::new(env!("CARGO_MANIFEST_DIR"))
                    .join("../../../validation-evidence/lilacanime-v0.5.67-official-source/app.asar")
            });
        if !official.is_file() {
            return Err(fail(format!("공식 v0.5.67 검증 ASAR를 찾지 못했습니다: {}", official.display())));
        }

        let base = env::temp_dir().join(format!(
            "dino-patch03-test-module-{}-{}",
            std::process::id(),
            Utc::now().timestamp_nanos_opt().unwrap_or_default()
        ));
        let root = base.join("isolated-install-copy");
        let resources = root.join("resources");
        let profile = base.join("isolated-appdata");
        fs::create_dir_all(&resources)?;
        fs::create_dir_all(&profile)?;
        fs::write(root.join("LilacAnime.exe"), b"isolated transaction fixture only")?;
        let archive = resources.join("app.asar");
        let sentinel = profile.join("profile-sentinel.json");
        fs::write(&sentinel, br#"{"keep":"patch03-test-module-test"}"#)?;
        let result = (|| -> Result<()> {
            fs::copy(&official, &archive)?;
            let original_sha = sha(&archive)?;
            if original_sha != crate::patch_set::OFFICIAL_V067_SHA256 {
                return Err(fail("공식 v0.5.67 입력 ASAR SHA-256이 기준값과 다릅니다."));
            }
            let previous_appdata = RestoreAppData(env::var_os("APPDATA"));
            env::set_var("APPDATA", &profile);
            let outcome = (|| -> Result<()> {
                let install = installed_root(&root)?;
                let registry = patch03_registry::test_remote_focus_registry();
                let module_id = registry.status_json()["registeredModules"][0]["id"]
                    .as_str()
                    .ok_or_else(|| fail("운영 모듈 ID가 없습니다."))?
                    .to_owned();
                for (set_id, expect_patch01, expect_patch02) in [
                    ("03", false, false),
                    ("01+03", true, false),
                    ("01+02+03", true, true),
                    ("02+03", false, true),
                ] {
                    let applied = apply_selection_with_request_modules(
                        &install,
                        PatchSet::parse_id(set_id).map_err(fail)?,
                        true,
                        &registry,
                        &BTreeSet::from([module_id.clone()]),
                        &BTreeMap::new(),
                    )?;
                    assert_eq!(applied.status, "APPLIED", "{set_id}: {}", applied.reason);
                    let patched = Archive::open(&archive)?;
                    let html = String::from_utf8(patched.read("src/index.html")?)
                        .map_err(|error| fail(error.to_string()))?;
                    assert_eq!(html.contains("data-patch01=\"true\""), expect_patch01, "{set_id} Patch 01 marker");
                    assert_eq!(html.contains("data-patch02=\"true\""), expect_patch02, "{set_id} Patch 02 marker");
                    assert!(html.contains("data-patch03=\"true\""), "{set_id} Patch 03 marker");
                    assert!(html.contains(&format!("data-dino-composition=\"{set_id}\"")));
                    let player = String::from_utf8(patched.read("src/player.js")?)
                        .map_err(|error| fail(error.to_string()))?;
                    assert!(player.contains("if (root.nodeType === 1 && root.matches(selector)) mark(root);"));
                    assert!(player.contains("makeRemoteFocusable(node);"));
                    assert!(!player.contains("makeRemoteFocusable(node.parentElement || node)"));
                    assert_eq!(patched.contains("electron/adult-catalog-metadata.cjs"), expect_patch02);
                    assert_eq!(patched.contains("src/integrated-search.js"), expect_patch01);
                    let installed_sha = sha(&archive)?;
                    assert_ne!(installed_sha, original_sha);
                    let settings = String::from_utf8(patched.read("src/dino-settings.js")?)
                        .map_err(|error| fail(error.to_string()))?;
                    assert_eq!(settings.matches(&module_id).count(), 1);
                    assert!(settings.contains("performanceEvidence: '합성 DOM에서 전체 형제 후보 방문"));

                    let state = read_state(&install)?.ok_or_else(|| fail("적용 상태 기록이 없습니다."))?;
                    assert_eq!(state["originalSha256"].as_str(), Some(original_sha.as_str()));
                    assert_eq!(state["patchedSha256"].as_str(), Some(installed_sha.as_str()));
                    assert_eq!(dynamic_record_composition(&state)?.id(), set_id);
                    let ledger = ModuleLedger::from_json(&state["moduleLedger"])
                        .map_err(|error| fail(error.to_string()))?;
                    assert_eq!(ledger.records.len(), 1);
                    assert_eq!(ledger.records[&module_id].revision, 1);
                    assert_eq!(ledger.records[&module_id].file_paths.len(), 2);
                    assert_eq!(fs::read(&sentinel)?, br#"{"keep":"patch03-test-module-test"}"#);
                    println!("Patch 03 official-copy {set_id} ASAR SHA-256: {installed_sha}");
                }

                let static_only = apply_selection_with_request_modules(
                    &install,
                    PatchSet::parse_id("02").map_err(fail)?,
                    true,
                    &registry,
                    &BTreeSet::new(),
                    &BTreeMap::new(),
                )?;
                assert_eq!(static_only.status, "APPLIED", "{}", static_only.reason);
                let patched = Archive::open(&archive)?;
                let html = String::from_utf8(patched.read("src/index.html")?)
                    .map_err(|error| fail(error.to_string()))?;
                assert!(html.contains("data-patch02=\"true\""));
                assert!(html.contains("data-patch03=\"false\""));
                assert!(patched.contains("electron/adult-catalog-metadata.cjs"));
                assert!(!patched.contains("src/integrated-search.js"));
                let state = read_state(&install)?.ok_or_else(|| fail("static-only state missing"))?;
                assert!(state["moduleLedger"].is_null());
                assert_eq!(fs::read(&sentinel)?, br#"{"keep":"patch03-production-module-test"}"#);

                assert_eq!(uninstall_with_registry(&install, &registry)?.status, "UNPATCHED");
                assert_eq!(sha(&archive)?, original_sha);
                assert_eq!(fs::read(&sentinel)?, br#"{"keep":"patch03-production-module-test"}"#);
                assert!(!read_state(&install)?.is_some_and(|state| state["status"] == "APPLIED"));
                Ok(())
            })();
            drop(previous_appdata);
            outcome
        })();
        let _ = fs::remove_dir_all(&base);
        result
    }

    #[test]
    fn officially_solved_request_module_is_recorded_as_excluded_not_executed() -> Result<()> {
        let _guard = APPDATA_LOCK.lock().map_err(|_| fail("APPDATA test lock poisoned"))?;
        let base = env::temp_dir().join(format!("dino-patch03-solved-{}-{}", std::process::id(), Utc::now().timestamp_nanos_opt().unwrap_or_default()));
        let root = base.join("install-copy");
        let resources = root.join("resources");
        let profile = base.join("isolated-appdata");
        fs::create_dir_all(&resources)?;
        fs::create_dir_all(&profile)?;
        fs::write(root.join("LilacAnime.exe"), b"isolated solved-module fixture only")?;
        let archive = resources.join("app.asar");
        let result = (|| -> Result<()> {
            fixture(&archive, "0.5.999", false)?;
            let previous_appdata = RestoreAppData(env::var_os("APPDATA"));
            env::set_var("APPDATA", &profile);
            let outcome = (|| -> Result<()> {
                let install = installed_root(&root)?;
                let original_sha = sha(&archive)?;
                let module = TransactionModule::new();
                let registry = ModuleRegistry::new(vec![&module]).map_err(|error| fail(error.to_string()))?;
                let module_id = module.manifest.id.clone();
                let applied = apply_selection_with_request_modules(
                    &install, PatchSet::parse_id("01").map_err(fail)?, true, &registry,
                    &BTreeSet::from([module_id.clone()]),
                    &BTreeMap::from([(module_id.clone(), ModuleEvidence {
                        official_solution_structure_matches: true,
                        official_solution_acceptance_passed: true,
                        ..ModuleEvidence::default()
                    })]),
                )?;
                assert_eq!(applied.status, "APPLIED", "{}", applied.reason);
                let state = read_state(&install)?.ok_or_else(|| fail("officially solved module state missing"))?;
                assert_eq!(state["moduleLedger"], Value::Null);
                assert_eq!(state["officiallySolvedModules"][0], module_id);
                assert_eq!(inspect_with_registry(&install, &registry).status, "APPLIED");
                let mut altered = state.clone();
                altered["officiallySolvedModules"] = json!([]);
                assert!(dynamic_record_composition(&altered).is_err(), "exclusion list must be bound to the transaction revision");
                let candidate = Archive::open(&archive_path(&install))?;
                assert!(!candidate.contains("resources/dino-module/add.txt"));
                assert!(!candidate.read("src/app.js")?.windows(b"transaction-module-marker".len()).any(|part| part == b"transaction-module-marker"));
                let source = Archive::open(&backup_for_state(&install, &state)?)?;
                let base_plan = compose_verified_selection(&source, &source.path, PatchSet::parse_id("01").map_err(fail)?)?;
                let expected = base.join("base-only.asar");
                source.write_modified(&expected, &base_plan.changes)?;
                assert_eq!(sha(&archive_path(&install))?, sha(&expected)?);
                assert_eq!(uninstall_with_registry(&install, &registry)?.status, "UNPATCHED");
                assert_eq!(sha(&archive_path(&install))?, original_sha);
                Ok(())
            })();
            drop(previous_appdata);
            outcome
        })();
        let _ = fs::remove_dir_all(&base);
        result
    }

    #[test]
    fn structurally_matching_distinct_profiles_are_rejected_as_ambiguous() -> Result<()> {
        let base=std::env::temp_dir().join(format!("dinopatch-profile-ambiguity-{}",std::process::id()));
        fs::create_dir_all(&base)?;
        let archive_path=base.join("app.asar");
        let result=(||->Result<()> {
            fixture(&archive_path,"0.5.64",false)?;
            let archive=Archive::open(&archive_path)?;
            let manifest=base_manifest()?;
            let profile=manifest["connections"].as_array().cloned()
                .ok_or_else(||fail("test structural profile is missing"))?;
            let mut distinct=profile.clone();
            distinct[0]["after"]=json!("different-generated-connection");
            assert!(select_unique_profile(&archive,&[profile.clone(),distinct]).is_err());
            assert!(select_unique_profile(&archive,&[profile.clone(),profile]).is_ok());
            Ok(())
        })();
        let _=fs::remove_dir_all(&base);
        result
    }

    #[test]
    fn structural_refresh_is_available_for_same_registered_revision() {
        let set = PatchSet::parse_id("01").expect("known patch set");
        let compatibility = vec![PatchCompatibility {
            composition_id: "01".into(),
            state: "APPLICABLE".into(),
            reason: "test structural anchors".into(),
            changed_files: vec!["src/app.js".into()],
        }];
        assert!(structurally_refreshable(set, &compatibility));

        let incompatible = vec![PatchCompatibility {
            composition_id: "01".into(),
            state: "INCOMPATIBLE".into(),
            reason: "missing unique anchor".into(),
            changed_files: Vec::new(),
        }];
        assert!(!structurally_refreshable(set, &incompatible));

        let request_modules = PatchSet::parse_id("03").expect("known request-module selection");
        assert!(!structurally_refreshable(request_modules, &compatibility));
    }

    #[test]
    fn unrelated_legacy_record_does_not_block_applicable_new_source_generation() -> Result<()> {
        let _guard = APPDATA_LOCK.lock().map_err(|_| fail("APPDATA test lock poisoned"))?;
        let base = env::temp_dir().join(format!(
            "dinopatch-legacy-generation-{}-{}",
            std::process::id(),
            Utc::now().timestamp_nanos_opt().unwrap_or_default()
        ));
        let install = base.join("install-copy");
        let resources = install.join("resources");
        let profile = base.join("isolated-appdata");
        fs::create_dir_all(&resources)?;
        fs::create_dir_all(&profile)?;
        fs::write(install.join("LilacAnime.exe"), b"isolated test fixture only")?;
        let archive_file = resources.join("app.asar");
        let legacy_backup = base.join("legacy-v0.5.65-original.asar");
        fixture(&legacy_backup, "0.5.65", false)?;
        fixture(&archive_file, "0.5.999", false)?;

        let previous_appdata = RestoreAppData(env::var_os("APPDATA"));
        env::set_var("APPDATA", &profile);
        let outcome = (|| -> Result<()> {
            let root = installed_root(&install)?;
            let data = ensure_state_dir(&root)?;
            let legacy_original_sha = sha(&legacy_backup)?;
            let current_original_sha = sha(&archive_file)?;
            let legacy_backup_path = data.join("original-app.asar");
            copy_new(&legacy_backup, &legacy_backup_path)?;
            let legacy_state = json!({
                "schemaVersion": 1,
                "target": root.to_string_lossy(),
                "version": "0.5.65",
                "patchVersion": PATCH_VERSION,
                "status": "APPLIED",
                "originalSha256": legacy_original_sha,
                // This old result was not registered by the current manager.
                "patchedSha256": "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
                "createdAt": "2026-11-13T14:16:33Z"
            });
            let legacy_state_path = data.join(state_filename("0.5.65"));
            write_json_atomic(&legacy_state_path, &legacy_state)?;
            let legacy_state_bytes = fs::read(&legacy_state_path)?;
            let legacy_backup_sha = sha(&legacy_backup_path)?;

            let checked = inspect(&root);
            assert_eq!(checked.status, "UNPATCHED", "{}", checked.reason);
            assert_eq!(checked.version, "0.5.999");
            for id in ["01", "02", "01+02"] {
                assert_eq!(
                    checked.compatibility.iter()
                        .find(|item| item.composition_id == id)
                        .map(|item| item.state.as_str()),
                    Some("APPLICABLE"),
                    "{id}"
                );
            }

            let set = PatchSet::parse_id("01+02").map_err(fail)?;
            let applied = apply_selection(&root, set, true)?;
            assert_eq!(applied.status, "APPLIED", "{}", applied.reason);
            let active = read_state(&root)?.ok_or_else(|| fail("new structural state is missing"))?;
            assert!(is_dynamic_record(&active));
            assert_eq!(active["version"], "0.5.999");
            assert_eq!(active["sourceGenerationSha256"], current_original_sha);
            assert_eq!(sha(&backup_for_state(&root, &active)?)?, current_original_sha);
            assert_eq!(fs::read(&legacy_state_path)?, legacy_state_bytes);
            assert_eq!(sha(&legacy_backup_path)?, legacy_backup_sha);
            assert!(fs::read_dir(&data)?.filter_map(|entry| entry.ok()).any(|entry| {
                entry.file_name().to_string_lossy().starts_with("state-history-")
            }));

            assert_eq!(uninstall(&root)?.status, "UNPATCHED");
            assert_eq!(sha(&archive_file)?, current_original_sha);
            assert_eq!(fs::read(&legacy_state_path)?, legacy_state_bytes);
            assert_eq!(sha(&legacy_backup_path)?, legacy_backup_sha);
            Ok(())
        })();
        drop(previous_appdata);
        let _ = fs::remove_dir_all(&base);
        outcome
    }

    #[cfg(windows)]
    #[test]
    fn process_guard_matches_only_electron_processes_under_selected_install() -> Result<()> {
        let base = env::temp_dir().join(format!(
            "dinopatch-process-path-{}-{}",
            std::process::id(),
            Utc::now().timestamp_nanos_opt().unwrap_or_default()
        ));
        let target = base.join("LilacAnime");
        let unrelated = base.join("OtherElectronApp");
        fs::create_dir_all(&target)?;
        fs::create_dir_all(&unrelated)?;
        let target_electron = target.join("electron.exe");
        let unrelated_electron = unrelated.join("electron.exe");
        let unrelated_lilac = unrelated.join("LilacAnime.exe");
        let unrelated_manager = target.join("other.exe");
        for path in [
            &target_electron,
            &unrelated_electron,
            &unrelated_lilac,
            &unrelated_manager,
        ] {
            fs::write(path, b"test process image")?;
        }
        assert!(process_image_belongs_to_install(&target, &target_electron));
        assert!(!process_image_belongs_to_install(&target, &unrelated_electron));
        assert!(!process_image_belongs_to_install(&target, &unrelated_lilac));
        assert!(!process_image_belongs_to_install(&target, &unrelated_manager));
        let _ = fs::remove_dir_all(&base);
        Ok(())
    }

    fn append_missing(source: &mut String, anchors: &[&str]) {
        for anchor in anchors {
            if !source.contains(anchor) {
                source.push('\n');
                source.push_str(anchor);
            }
        }
    }

    fn fixture_with_player_marker(path:&Path, version:&str, broken:bool, player_marker:&str)->Result<()>{
        let manifest:Value=serde_json::from_str(MANIFEST)?;
        let mut anchors=BTreeMap::<String,Vec<String>>::new();
        for item in manifest["connections"].as_array().unwrap().iter()
            .chain(manifest["optionalConnections"].as_array().unwrap().iter()){
            let filename=item["file"].as_str().unwrap().to_owned();
            let before=item["before"].as_str().unwrap().to_owned();
            anchors.entry(filename).or_default().push(before);
        }
        let pkg=serde_json::to_vec(&json!({"name":"lilacanime-desktop","version":version}))?;
        let mut app=anchors["src/app.js"].join("\n\n");
        append_missing(&mut app, &[
            // The provider-resume patch needs the same concrete renderer
            // anchors as a structurally compatible official app. Keep the
            // synthetic source representative so transaction tests exercise
            // the production composition path instead of an obsolete app.js.
            "let pendingResumeSeconds = null;",
            "function play(src,name='직접 재생',context={}) {\n  pendingResumeSeconds=Number.isFinite(context.resumeSeconds)?Math.max(0,context.resumeSeconds):null;",
            "function applyPendingResume(){",
            "function refreshTitleElements(keys=null){\n  if(!keys||(currentPlaybackContext?.anime&&keys.includes(animeTitleKey(currentPlaybackContext.anime))))updatePlayerTitle();\n}",
            "function switchView(name) {",
            "  const current=$('.view.active')?.id?.replace(/View$/,''),main=document.querySelector('main');",
            "function showHomeList(list,label){switchView('search');",
            "  query=query.trim(); if(!query)return; switchView('search'); $('#pageSearch').value=query;",
            "  const search=text=>PROVIDER_SOURCES.includes(state.source)?window.lilac.providerCatalog(state.source,text):state.source==='linkkf'?window.lilac.linkkfSearch(text):window.lilac.search(text);",
            "const localPromise=['reanime','animenosub'].includes(state.source)&&/[가-힣]/.test(query)?window.lilac.catalogKoreanSearch(state.source,query).catch(()=>[]):Promise.resolve([]);",
            "const serverSearch=text=>['animenosub','miruro'].includes(state.source)&&/[가-힣]/.test(text)?Promise.resolve({data:[]}):search(text);",
            "const token=doSearch.token=searchToken,variantsPromise=window.lilac.titleVariants(query).catch(()=>[]),[result,local]=await Promise.all([serverSearch(query),localPromise]);",
            "  catch(e){if(doSearch.token===searchToken)$('#searchStatus').textContent=`검색 실패: ${String(e.message||e).replace(/^Error invoking remote method '[^']+': (?:Error: )?/,'')}`;}\n}",
            "if(name==='player'&&current&&current!=='player'){viewBeforePlayer=current;scrollBeforePlayer=main.scrollTop}",
            "if(current==='player'&&name===viewBeforePlayer)main.scrollTop=scrollBeforePlayer;else main.scrollTo({top:0,behavior:'smooth'})",
            "if (name === 'history') renderHistory();\nelse main.scrollTo({top:0,behavior:'smooth'})",
            "function toggleLibrary(",
            "    $('#detailContent').innerHTML=`<div class=\"detail-hero\"",
            "<p class=\"detail-synopsis\"", "    if(art?.banner)applyDetailArtwork(",
            "  if(name==='player'&&current&&current!=='player')",
            "  if (name === 'history') renderHistory();",
        ]);
        if broken {
            // Keep the Adult Catalog's toggleLibrary anchor intact while
            // invalidating the distinct source-settings connection used by
            // Patch 01's shared compatibility path.
            app=app.replace(
                "const state = { season: [], top: [], library: store.get('library'), history: store.get('history'), downloads:[], source: localStorage.getItem('contentSource') || 'reanime',",
                "const state = { season: [], top: [], library: store.get('library'), history: store.get('history'), downloads:[], source: 'reanime',",
            );
        }
        let app=app.into_bytes();
        let mut html=anchors["src/index.html"].join("\n\n");
        append_missing(&mut html, &[
            "</head>", "        <button class=\"nav\" data-view=\"search\"",
            "      <section id=\"historyView\"",
            "<button type=\"button\" role=\"tab\" data-settings-tab=\"about\"",
            "<section class=\"settings-group update-group\" data-settings-pane=\"about\"",
            "<script src=\"app.js\"></script>",
        ]);
        let html=html.into_bytes();
        let player=format!("// official player entry\n{player_marker}\n").into_bytes();
        let mut main=anchors["electron/main.cjs"].join("\n\n");
        append_missing(&mut main, &[
            "async function searchCatalogIndex(provider,query){",
            "const indexKorean=(provider,item)=>withSeason(displayTitleStore()[`${provider}:${item.id}`]?.ko||'',item.title,item.type);",
            "function catalogIndexState(){return {tmdb:Boolean(tmdbKey()),sources:Object.entries(CATALOGS).filter(([provider])=>provider===activeCatalogSource).map(([provider,{label,korean}])=>{const index=catalogIndex(provider);return {provider,label,status:index.status,error:index.tmdbError||null,retryAt:index.tmdbRetryAt||0,total:index.items.length,korean:korean===false?null:index.items.filter(item=>indexKorean(provider,item)).length}})}}",
            "const items=catalogIndex(provider).items,korean=items.filter(item=>{const ko=indexKorean(provider,item);return ko&&titleCompareKey(ko).includes(key)});",
            "const english=CATALOGS[provider].wikidata?[]:(await titleSearchVariants(query).catch(()=>[])).filter(value=>!hasHangul(value)).map(titleCompareKey).filter(value=>value.length>=6);",
            "const seen=new Set(korean),byEnglish=english.length?items.filter(item=>!seen.has(item)&&english.some(value=>titleCompareKey(item.title).includes(value))):[];",
            "return [...korean,...byEnglish].slice(0,60).map(({slugTitle,popularity,...item})=>item);",
            "async function anilistMedia(title,anime){",
            "  // Without an ID, prefer an exact title match, then a TV series: the top hit can be a spin-off",
            "  // (\"Frieren\" returns the mini anime first).",
            "const query=`query($id:Int,$search:String){Page(perPage:5){media(id:$id,search:$search,type:ANIME,sort:SEARCH_MATCH){id idMal format synonyms title{romaji english}}}}`;",
            "const list=(await anilist(query,id?{id}:{search:String(title||'').replace(/…/g,'...')}))?.Page?.media||[],same=value=>titleCompareKey(value||'')===titleCompareKey(title);",
            "return list.find(item=>same(item.title?.english)||same(item.title?.romaji))||list.find(item=>item.format==='TV')||list[0]||null;",
            "if(media?.title?.english)variants.add(media.title.english);",
            "function titleSearchVariants(query){",
            "if(!text)return Promise.resolve([]);",
            "const promise=lookupTitleVariants(text);titleVariantCache.set(text,{time:Date.now(),promise});promise.catch(()=>titleVariantCache.delete(text));",
            "async function lookupTitleVariants(text){",
            "const korean=hasHangul(text),variants=new Set(),key=titleCompareKey(text);",
            "for(const entry of Object.values(displayTitleStore())){",
            "if(from&&to&&titleCompareKey(from).includes(key))variants.add(to);",
            "return [...variants].filter(value=>titleCompareKey(value)!==key).slice(0,30);",
            "ipcMain.handle('titles:variants',(_,query)=>titleSearchVariants(query).catch(()=>[]));",
            "createAnilistClient", "const anilist =", "let mainWindow = null;", "mainWindow",
            "ipcMain.handle('provider:catalog'",
            "async function send(body, limit) {",
            "if (root.data && typeof root.data === 'object') return root.data;",
            "if (errors.some(error => Number(error?.status) === 404)) return {};",
            "if (status === 404) { try { await response.body?.cancel?.(); } catch {} return {}; }",
            "if (!transient || attempt >= 2) throw failure;",
            "function request(query, variables = {}, { cache: keep = true, maxWait: limit = maxWait } = {}) {",
            "const promise = send(body, limit).then(value => {",
        ]);
        let main=main.into_bytes();
        let mut preload=anchors["electron/preload.cjs"].join("\n\n");
        append_missing(&mut preload, &[
            "  titleVariants: query => ipcRenderer.invoke('titles:variants', query),",
            "  titleVariantEvidence: query => ipcRenderer.invoke('titles:variant-evidence', query),",
            "  providerCatalog: (provider, query = '', offset = 0, sort = '') => ipcRenderer.invoke('provider:catalog', provider, query, offset, sort),",
            "  providerCatalog:",
        ]);
        let preload=preload.into_bytes();
        let anilist_client=[
            "async function send(body, limit) {",
            "if (root.data && typeof root.data === 'object') return root.data;",
            "if (errors.some(error => Number(error?.status) === 404)) return {};",
            "if (status === 404) { try { await response.body?.cancel?.(); } catch {} return {}; }",
            "if (!transient || attempt >= 2) throw failure;",
            "function request(query, variables = {}, { cache: keep = true, maxWait: limit = maxWait } = {}) {",
            "const promise = send(body, limit).then(value => {",
        ].join("\n").into_bytes();
        let payloads=vec![
            ("package.json",pkg),
            ("src/app.js",app),
            ("src/index.html",html),
            ("src/player.js",player),
            ("electron/main.cjs",main),
            ("electron/preload.cjs",preload),
            ("electron/anilist-client.cjs",anilist_client),
        ];
        let mut offset=0usize;
        let mut positions=BTreeMap::<String,Value>::new();
        for (name,bytes) in &payloads {
            positions.insert((*name).to_owned(),json!({"offset":offset.to_string(),"size":bytes.len()}));
            offset+=bytes.len();
        }
        let header=json!({"files":{
            "package.json":positions["package.json"],
            "src":{"files":{
                "app.js":positions["src/app.js"],"index.html":positions["src/index.html"],"player.js":positions["src/player.js"]
            }},
            "electron":{"files":{
                "main.cjs":positions["electron/main.cjs"],
                "preload.cjs":positions["electron/preload.cjs"],
                "anilist-client.cjs":positions["electron/anilist-client.cjs"]
            }}
        }});
        let serial=serde_json::to_vec(&header)?;
        let padding=(4-serial.len()%4)%4;
        let pickle=8+serial.len()+padding;
        let mut out=File::create(path)?;
        out.write_all(&4u32.to_le_bytes())?;
        out.write_all(&(pickle as u32).to_le_bytes())?;
        out.write_all(&((pickle-4) as u32).to_le_bytes())?;
        out.write_all(&(serial.len() as u32).to_le_bytes())?;
        out.write_all(&serial)?;
        out.write_all(&vec![0u8;padding])?;
        for (_,bytes) in &payloads {out.write_all(bytes)?;}
        out.sync_all()?;
        Ok(())
    }

    fn transaction_record(root:&Path,version:&str,status:&str,original:&str,patched:&str)->Value{
        let at=Utc::now();
        json!({
            "schemaVersion":1,
            "target":root.to_string_lossy(),
            "version":version,
            "patchVersion":PATCH_VERSION,
            "status":status,
            "originalSha256":original,
            "patchedSha256":patched,
            "backupId":at.format("%Y%m%dT%H%M%SZ").to_string(),
            "createdAt":at.to_rfc3339(),
            "backupFile":Value::Null
        })
    }

    #[test]
    fn failed_copy_does_not_publish_or_overwrite_a_backup() -> Result<()> {
        let base=std::env::temp_dir().join(format!(
            "dino-copy-stage-test-{}-{}",
            std::process::id(),Utc::now().timestamp_nanos_opt().unwrap_or_default()));
        fs::create_dir_all(&base)?;
        let source=base.join("source.asar");
        let destination=base.join("backup.asar");
        fs::write(&source,b"original backup bytes")?;
        let stage=copying_stage_path(&destination)?;
        let failed=copy_new_with(&source,&destination,|input,output|{
            let mut bytes=[0u8;8];
            let length=input.read(&mut bytes)?;
            output.write_all(&bytes[..length])?;
            Err(std::io::Error::other("injected mid-copy failure"))
        });
        assert!(failed.is_err());
        assert!(!destination.exists());
        assert!(!stage.exists());
        assert_eq!(fs::read(&source)?,b"original backup bytes");

        fs::write(&destination,b"pre-existing verified backup")?;
        let before=fs::read(&destination)?;
        let refused=copy_new(&source,&destination);
        assert!(refused.is_err());
        assert_eq!(fs::read(&destination)?,before);
        assert!(!stage.exists());
        let _=fs::remove_dir_all(&base);
        Ok(())
    }

    #[test]
    fn orphaned_transaction_staging_files_fail_closed_without_touching_asar() -> Result<()> {
        let _guard=APPDATA_LOCK.lock().map_err(|_|fail("APPDATA test lock poisoned"))?;
        let base=std::env::temp_dir().join(format!(
            "dino-orphaned-stage-test-{}-{}",
            std::process::id(),Utc::now().timestamp_nanos_opt().unwrap_or_default()));
        fs::create_dir_all(&base)?;
        let previous=env::var_os("APPDATA");
        let profile=base.join("isolated-appdata");
        fs::create_dir_all(&profile)?;
        env::set_var("APPDATA",&profile);
        let result=(|| ->Result<()> {
            for (index,name) in [
                "app.asar.dino-writing",
                "app.asar.dino-restore",
                ".original-app.asar.dino-copying",
            ].into_iter().enumerate() {
                let root=base.join(format!("install-{index}"));
                let resources=root.join("resources");
                fs::create_dir_all(&resources)?;
                fs::write(root.join("LilacAnime.exe"),b"DinoPatch test fixture only")?;
                let archive=resources.join("app.asar");
                fixture(&archive,"0.5.65",false)?;
                let canonical_root=installed_root(&root)?;
                let original_sha=sha(&archive)?;
                let temporary=if name.starts_with('.') {
                    let data=state_root(&canonical_root)?;
                    fs::create_dir_all(&data)?;
                    data.join(name)
                } else {resources.join(name)};
                fs::write(&temporary,b"partial transaction data")?;
                let expected_stage=fs::read(&temporary)?;

                let status=inspect(&root);
                assert_eq!(status.status,"PARTIAL_OR_UNKNOWN","{name}: {}",status.reason);
                assert!(status.reason.contains(name),"{name}: {}",status.reason);
                let apply_status=apply(&root,true)?;
                assert_eq!(apply_status.status,"PARTIAL_OR_UNKNOWN","{name}: {}",apply_status.reason);
                assert_eq!(sha(&archive)?,original_sha);
                assert_eq!(fs::read(&temporary)?,expected_stage);
                assert!(!state_root(&canonical_root)?.join("pending.json").exists());
            }
            Ok(())
        })();
        if let Some(value)=previous {env::set_var("APPDATA",value);}
        else {env::remove_var("APPDATA");}
        let _=fs::remove_dir_all(&base);
        result
    }

    #[cfg(windows)]
    #[test]
    fn pending_pre_swap_transactions_reconcile_without_changing_the_known_asar() -> Result<()> {
        let _guard=APPDATA_LOCK.lock().map_err(|_|fail("APPDATA test lock poisoned"))?;
        let base=std::env::temp_dir().join(format!(
            "dino-pre-swap-recovery-test-{}-{}",
            std::process::id(),Utc::now().timestamp_nanos_opt().unwrap_or_default()));
        fs::create_dir_all(&base)?;
        let previous=env::var_os("APPDATA");
        let profile=base.join("isolated-appdata");
        fs::create_dir_all(&profile)?;
        env::set_var("APPDATA",&profile);
        let result=(|| ->Result<()> {
            // Apply crash window: journal is durable, patched ASAR is staged,
            // but the atomic replacement has not yet happened.
            let apply_root=base.join("apply-install");
            let apply_resources=apply_root.join("resources");
            fs::create_dir_all(&apply_resources)?;
            fs::write(apply_root.join("LilacAnime.exe"),b"DinoPatch test fixture only")?;
            let apply_asar=apply_resources.join("app.asar");
            fixture(&apply_asar,"0.5.65",false)?;
            let apply_root=installed_root(&apply_root)?;
            let original_sha=sha(&apply_asar)?;
            let apply_archive=Archive::open(&apply_asar)?;
            let apply_changes=replacements(&apply_archive,"0.5.65")?;
            let apply_stage=apply_resources.join("app.asar.dino-writing");
            apply_archive.write_modified(&apply_stage,&apply_changes)?;
            let patched_sha=sha(&apply_stage)?;
            let apply_data=state_root(&apply_root)?;
            fs::create_dir_all(&apply_data)?;
            fs::copy(&apply_asar,apply_data.join("original-app.asar"))?;
            let apply_pending=transaction_record(&apply_root,"0.5.65","APPLIED",&original_sha,&patched_sha);
            write_json_atomic(&apply_data.join("pending.json"),&apply_pending)?;

            let before_recovery=review_recovery(&apply_root)?;
            assert!(before_recovery.recovery_available,"{}",before_recovery.reason);
            let recovered= recover(&apply_root)?;
            assert_eq!(recovered.status,"UNPATCHED","{}",recovered.reason);
            assert_eq!(sha(&apply_asar)?,original_sha);
            assert!(!apply_stage.exists());
            assert!(!apply_data.join("pending.json").exists());
            assert!(read_state(&apply_root)?.is_some());

            // Apply post-swap crash window: the new ASAR is installed, while
            // the pending journal still needs to be reconciled into state.
            let post_swap_patch=apply_resources.join("post-swap-patched.asar");
            Archive::open(&apply_asar)?.write_modified(&post_swap_patch,&apply_changes)?;
            let post_swap_sha=sha(&post_swap_patch)?;
            fs::rename(&post_swap_patch,&apply_asar)?;
            let applied_pending=transaction_record(&apply_root,"0.5.65","APPLIED",&original_sha,&post_swap_sha);
            write_json_atomic(&apply_data.join("pending.json"),&applied_pending)?;
            let recovered=recover(&apply_root)?;
            assert_eq!(recovered.status,"APPLIED","{}",recovered.reason);
            assert_eq!(sha(&apply_asar)?,post_swap_sha);
            assert!(!apply_data.join("pending.json").exists());

            // Uninstall post-swap crash window: original ASAR is already
            // restored, so recovery records UNPATCHED without another copy.
            let post_swap_restore=apply_resources.join("post-swap-restored.asar");
            fs::copy(apply_data.join("original-app.asar"),&post_swap_restore)?;
            fs::rename(&post_swap_restore,&apply_asar)?;
            let unpatched_pending=transaction_record(&apply_root,"0.5.65","UNPATCHED",&original_sha,&post_swap_sha);
            write_json_atomic(&apply_data.join("pending.json"),&unpatched_pending)?;
            let recovered=recover(&apply_root)?;
            assert_eq!(recovered.status,"UNPATCHED","{}",recovered.reason);
            assert_eq!(sha(&apply_asar)?,original_sha);
            assert!(!apply_data.join("pending.json").exists());

            // Uninstall crash window: journal is durable, verified original
            // ASAR is staged, while the patched archive remains installed.
            let uninstall_root=base.join("uninstall-install");
            let uninstall_resources=uninstall_root.join("resources");
            fs::create_dir_all(&uninstall_resources)?;
            fs::write(uninstall_root.join("LilacAnime.exe"),b"DinoPatch test fixture only")?;
            let uninstall_asar=uninstall_resources.join("app.asar");
            fixture(&uninstall_asar,"0.5.65",false)?;
            let uninstall_root=installed_root(&uninstall_root)?;
            let uninstall_original_sha=sha(&uninstall_asar)?;
            let uninstall_data=state_root(&uninstall_root)?;
            fs::create_dir_all(&uninstall_data)?;
            fs::copy(&uninstall_asar,uninstall_data.join("original-app.asar"))?;
            let uninstall_archive=Archive::open(&uninstall_asar)?;
            let uninstall_changes=replacements(&uninstall_archive,"0.5.65")?;
            let patched_stage=uninstall_resources.join("patched.asar");
            uninstall_archive.write_modified(&patched_stage,&uninstall_changes)?;
            let uninstall_patched_sha=sha(&patched_stage)?;
            fs::rename(&patched_stage,&uninstall_asar)?;
            assert_eq!(sha(&uninstall_data.join("original-app.asar"))?,uninstall_original_sha);
            let applied=transaction_record(&uninstall_root,"0.5.65","APPLIED",&uninstall_original_sha,&uninstall_patched_sha);
            write_json_atomic(&uninstall_data.join("state.json"),&applied)?;
            let restore_stage=uninstall_resources.join("app.asar.dino-restore");
            fs::copy(&uninstall_data.join("original-app.asar"),&restore_stage)?;
            let pending=transaction_record(&uninstall_root,"0.5.65","UNPATCHED",&uninstall_original_sha,&uninstall_patched_sha);
            write_json_atomic(&uninstall_data.join("pending.json"),&pending)?;

            let before_uninstall_recovery=review_recovery(&uninstall_root)?;
            assert!(before_uninstall_recovery.recovery_available,"{}",before_uninstall_recovery.reason);
            let recovered= recover(&uninstall_root)?;
            assert_eq!(recovered.status,"APPLIED","{}",recovered.reason);
            assert_eq!(sha(&uninstall_asar)?,uninstall_patched_sha);
            assert!(!restore_stage.exists());
            assert!(!uninstall_data.join("pending.json").exists());
            assert_eq!(sha(&uninstall_data.join("original-app.asar"))?,uninstall_original_sha);
            Ok(())
        })();
        if let Some(value)=previous {env::set_var("APPDATA",value);}
        else {env::remove_var("APPDATA");}
        let _=fs::remove_dir_all(&base);
        result
    }

    #[cfg(windows)]
    #[test]
    fn corrupt_pre_swap_stage_keeps_pending_backup_and_official_asar() -> Result<()> {
        let _guard=APPDATA_LOCK.lock().map_err(|_|fail("APPDATA test lock poisoned"))?;
        let base=std::env::temp_dir().join(format!(
            "dino-corrupt-stage-recovery-test-{}-{}",
            std::process::id(),Utc::now().timestamp_nanos_opt().unwrap_or_default()));
        fs::create_dir_all(&base)?;
        let previous=env::var_os("APPDATA");
        let profile=base.join("isolated-appdata");
        fs::create_dir_all(&profile)?;
        env::set_var("APPDATA",&profile);
        let result=(|| ->Result<()> {
            let raw_root=base.join("install");
            let resources=raw_root.join("resources");
            fs::create_dir_all(&resources)?;
            fs::write(raw_root.join("LilacAnime.exe"),b"DinoPatch test fixture only")?;
            let archive=resources.join("app.asar");
            fixture(&archive,"0.5.65",false)?;
            let root=installed_root(&raw_root)?;
            let original_sha=sha(&archive)?;
            let original=Archive::open(&archive)?;
            let changes=replacements(&original,"0.5.65")?;
            let expected=resources.join("expected-patched.asar");
            original.write_modified(&expected,&changes)?;
            let patched_sha=sha(&expected)?;
            let data=state_root(&root)?;
            fs::create_dir_all(&data)?;
            fs::copy(&archive,data.join("original-app.asar"))?;
            let stage=resources.join("app.asar.dino-writing");
            fs::write(&stage,b"corrupt partial ASAR")?;
            let pending=transaction_record(&root,"0.5.65","APPLIED",&original_sha,&patched_sha);
            let marker=data.join("pending.json");
            write_json_atomic(&marker,&pending)?;
            let marker_before=fs::read(&marker)?;
            let backup_before=sha(&data.join("original-app.asar"))?;
            let stage_before=fs::read(&stage)?;

            assert!(review_recovery(&root).is_err());
            assert_eq!(fs::read(&marker)?,marker_before);
            assert_eq!(sha(&data.join("original-app.asar"))?,backup_before);
            assert_eq!(fs::read(&stage)?,stage_before);
            assert_eq!(sha(&archive)?,original_sha);

            // A valid staged ASAR cannot compensate for a missing or corrupt
            // original backup; both cases must keep the pending journal.
            fs::copy(&expected,&stage)?;
            fs::write(data.join("original-app.asar"),b"corrupt backup")?;
            assert!(review_recovery(&root).is_err());
            assert!(marker.exists());
            assert_eq!(sha(&archive)?,original_sha);
            fs::remove_file(data.join("original-app.asar"))?;
            assert!(review_recovery(&root).is_err());
            assert!(marker.exists());
            assert_eq!(sha(&archive)?,original_sha);
            Ok(())
        })();
        if let Some(value)=previous {env::set_var("APPDATA",value);}
        else {env::remove_var("APPDATA");}
        let _=fs::remove_dir_all(&base);
        result
    }

    #[test]
    fn apply_selection_rejects_new_patch03_before_any_file_or_profile_write() -> Result<()> {
        let base = std::env::temp_dir().join(format!(
            "dino-paused-patch03-apply-{}-{}",
            std::process::id(),
            Utc::now().timestamp_nanos_opt().unwrap_or_default()
        ));
        let resources = base.join("resources");
        fs::create_dir_all(&resources)?;
        fs::write(base.join("LilacAnime.exe"), b"test fixture only")?;
        let archive = resources.join("app.asar");
        fs::write(&archive, b"unchanged source marker")?;
        let archive_before = fs::read(&archive)?;

        let unsupported = ["03", "01+03", "02+03", "01+02+03"];
        for id in unsupported {
            let set = PatchSet::parse_id(id).map_err(fail)?;
            let error = apply_selection(&base, set, true).expect_err("new Patch 03 install must be blocked");
            assert!(error.to_string().contains("적용할 수정 모듈이 선택되지 않았습니다"), "{id}: {error}");
            assert_eq!(fs::read(&archive)?, archive_before, "{id} must not change app.asar");
            assert_eq!(
                fs::read_dir(&resources)?.count(),
                1,
                "{id} must not create transaction staging files"
            );
        }

        let _ = fs::remove_dir_all(&base);
        Ok(())
    }

    #[test]
    fn unregistered_version_installs_transitions_restores_and_separates_source_generations() -> Result<()> {
        let _guard=APPDATA_LOCK.lock().map_err(|_|fail("APPDATA test lock poisoned"))?;
        let evidence_path=Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../validation-evidence");
        asar::dir_only(&evidence_path)?;
        let evidence_root=fs::canonicalize(evidence_path)?;
        let base=evidence_root.join(format!(
            "dino-versionless-test-{}-{}",
            std::process::id(),Utc::now().timestamp_nanos_opt().unwrap_or_default()));
        let raw_root=base.join("LilacAnime");
        let resources=raw_root.join("resources");
        let profile=base.join("isolated-appdata");
        fs::create_dir(&base)?;
        fs::create_dir_all(&resources)?;
        fs::create_dir_all(&profile)?;
        fs::write(raw_root.join("LilacAnime.exe"),b"DinoPatch synthetic compatibility fixture only")?;
        let valid=resources.join("app.asar");
        let invalid=base.join("incompatible.asar");
        let previous=env::var_os("APPDATA");
        env::set_var("APPDATA",&profile);
        let result=(|| ->Result<()>{
            fixture(&valid,"0.5.999",false)?;
            fixture(&invalid,"0.6.1",true)?;
            let root=installed_root(&raw_root)?;
            let accepted=Archive::open(&valid)?;
            let changes=crate::bundle_preview::compose_selection(
                &accepted,PatchSet::parse_id("01+02").map_err(fail)?)?;
            assert!(changes.contains_key("electron/dino-korean-search.cjs"));
            assert!(changes.contains_key("electron/adult-catalog-metadata.cjs"));
            assert_eq!(accepted.version()?,"0.5.999");
            let original_sha=sha(&valid)?;
            let first_status=inspect(&root);
            assert_eq!(first_status.status,"UNPATCHED","{}",first_status.reason);
            assert_eq!(first_status.compatibility.iter().find(|item|item.composition_id=="01").map(|item|item.state.as_str()),Some("APPLICABLE"));
            assert_eq!(first_status.compatibility.iter().find(|item|item.composition_id=="02").map(|item|item.state.as_str()),Some("APPLICABLE"));
            assert_eq!(first_status.compatibility.iter().find(|item|item.composition_id=="01+02").map(|item|item.state.as_str()),Some("APPLICABLE"));
            let set=PatchSet::parse_id("01+02").map_err(fail)?;
            let applied=apply_selection(&root,set,true)?;
            assert_eq!(applied.status,"APPLIED","{}",applied.reason);
            let first_state=read_state(&root)?;
            let state_files=fs::read_dir(state_root(&root)?)?.filter_map(|entry|entry.ok())
                .map(|entry|entry.file_name().to_string_lossy().into_owned()).collect::<Vec<_>>();
            let first_state=first_state.ok_or_else(||fail(format!("dynamic state not written; files={state_files:?}")))?;
            assert!(is_dynamic_record(&first_state));
            assert_eq!(first_state["schemaVersion"],DYNAMIC_STATE_SCHEMA);
            assert_eq!(first_state["sourceGenerationSha256"],original_sha);
            assert_eq!(first_state["backupFile"],generation_backup_filename("0.5.999",&original_sha));
            let first_state_path=state_root(&root)?.join(generation_state_filename("0.5.999",&original_sha));
            let first_backup=backup_for_state(&root,&first_state)?;
            let first_backup_before=fs::read(&first_backup)?;
            assert_eq!(sha(&first_backup)?,original_sha);
            assert_eq!(apply_selection(&root,set,true)?.status,"ALREADY_APPLIED");
            assert_eq!(inspect(&root).status,"APPLIED");
            assert_eq!(apply_selection(&root,PatchSet::parse_id("01").map_err(fail)?,true)?.status,"APPLIED");
            assert_eq!(apply_selection(&root,PatchSet::parse_id("02").map_err(fail)?,true)?.status,"APPLIED");
            assert_eq!(apply_selection(&root,set,true)?.status,"APPLIED");
            assert_eq!(sha(&first_backup)?,original_sha);
            assert_eq!(uninstall(&root)?.status,"UNPATCHED");
            assert_eq!(sha(&valid)?,original_sha);
            let first_generation_state_before=fs::read(&first_state_path)?;

            // Same package version, different original bytes must get a new
            // state/backup generation and must not overwrite the first one.
            fixture_with_player_marker(&valid,"0.5.999",false,"fixture-player-v2")?;
            let second_original_sha=sha(&valid)?;
            assert_ne!(second_original_sha,original_sha);
            assert_eq!(inspect(&root).status,"UNPATCHED");
            let applied=apply_selection(&root,set,true)?;
            assert_eq!(applied.status,"APPLIED","{}",applied.reason);
            let second_state=read_state(&root)?.ok_or_else(||fail("second generation state missing"))?;
            let second_backup=backup_for_state(&root,&second_state)?;
            assert_ne!(second_backup,first_backup);
            assert_eq!(sha(&second_backup)?,second_original_sha);
            assert_eq!(sha(&first_backup)?,original_sha);
            assert_eq!(fs::read(&first_state_path)?,first_generation_state_before);
            assert_eq!(uninstall(&root)?.status,"UNPATCHED");
            assert_eq!(sha(&valid)?,second_original_sha);
            assert_eq!(fs::read(&first_backup)?,first_backup_before);
            assert_eq!(fs::read(&first_state_path)?,first_generation_state_before);

            let rejected=Archive::open(&invalid)?;
            assert!(replacements(&rejected,"0.6.1").is_err());
            let reports=compatibility_report(&rejected);
            assert_eq!(reports.iter().find(|item|item.composition_id=="01").map(|item|item.state.as_str()),Some("INCOMPATIBLE"));
            let patch02 = reports.iter().find(|item|item.composition_id=="02").expect("Patch 02 compatibility result");
            assert_eq!(patch02.state,"APPLICABLE","Patch 02 should remain independently applicable: {}",patch02.reason);
            assert_eq!(reports.iter().find(|item|item.composition_id=="01+02").map(|item|item.state.as_str()),Some("INCOMPATIBLE"));

            let partial_root=base.join("patch02-only");
            let partial_resources=partial_root.join("resources");
            fs::create_dir_all(&partial_resources)?;
            fs::write(partial_root.join("LilacAnime.exe"),b"DinoPatch synthetic compatibility fixture only")?;
            let partial_asar=partial_resources.join("app.asar");
            fs::copy(&invalid,&partial_asar)?;
            let partial_root=installed_root(&partial_root)?;
            let partial_before=sha(&partial_asar)?;
            assert_eq!(inspect(&partial_root).status,"UNPATCHED");
            assert!(apply_selection(&partial_root,PatchSet::parse_id("01").map_err(fail)?,true).is_err());
            assert_eq!(sha(&partial_asar)?,partial_before);
            assert!(!state_root(&partial_root)?.exists());
            assert_eq!(apply_selection(&partial_root,PatchSet::parse_id("02").map_err(fail)?,true)?.status,"APPLIED");
            assert_eq!(uninstall(&partial_root)?.status,"UNPATCHED");
            assert_eq!(sha(&partial_asar)?,partial_before);
            Ok(())
        })();
        if let Some(value)=previous {env::set_var("APPDATA",value);} else {env::remove_var("APPDATA");}
        let _=fs::remove_dir_all(base);
        result
    }

    #[test]
    fn dynamic_pending_recovery_recreates_and_validates_the_staged_result() -> Result<()> {
        let _guard = APPDATA_LOCK.lock().map_err(|_| fail("APPDATA test lock poisoned"))?;
        let base = std::env::temp_dir().join(format!(
            "dino-dynamic-pending-recovery-{}-{}",
            std::process::id(),
            Utc::now().timestamp_nanos_opt().unwrap_or_default()
        ));
        let profile = base.join("isolated-appdata");
        fs::create_dir_all(&profile)?;
        let previous = env::var_os("APPDATA");
        env::set_var("APPDATA", &profile);
        let result = (|| -> Result<()> {
            let set = PatchSet::parse_id("01+02").map_err(fail)?;
            for (case, corrupt_unmodified_file) in [("valid", false), ("tampered", true)] {
                let raw_root = base.join(case).join("install");
                let resources = raw_root.join("resources");
                fs::create_dir_all(&resources)?;
                fs::write(raw_root.join("LilacAnime.exe"), b"DinoPatch synthetic fixture only")?;
                let installed_archive = resources.join("app.asar");
                fixture(&installed_archive, "0.5.999", false)?;
                let root = installed_root(&raw_root)?;
                let original_sha = sha(&installed_archive)?;
                let source_path = installed_archive.clone();
                let source = Archive::open(&source_path)?;
                let plan = compose_verified_selection(&source, &source_path, set)?;
                let data = ensure_state_dir(&root)?;
                let backup_name = generation_backup_filename(&plan.version, &plan.original_sha256);
                let backup = data.join(&backup_name);
                copy_new(&source_path, &backup)?;

                let stage = resources.join("app.asar.dino-writing");
                let mut changes = plan.changes.clone();
                if corrupt_unmodified_file {
                    let mut untouched = source.read("src/player.js")?;
                    untouched.extend_from_slice(b"\n// unexpected unpatched change\n");
                    changes.insert("src/player.js".into(), untouched);
                }
                source.write_modified(&stage, &changes)?;
                let staged_sha = sha(&stage)?;
                let pending = state_from_plan(
                    &root,
                    set,
                    &plan,
                    &staged_sha,
                    Some(&backup_name),
                );
                let marker = data.join("pending.json");
                write_json_atomic(&marker, &pending)?;

                if corrupt_unmodified_file {
                    let marker_before = fs::read(&marker)?;
                    let backup_before = sha(&backup)?;
                    let stage_before = fs::read(&stage)?;
                    if let Ok(status) = review_recovery(&root) {
                        return Err(fail(format!(
                            "tampered staged output was accepted: {} ({:?})",
                            status.reason,
                            status.compatibility
                        )));
                    }
                    assert_eq!(fs::read(&marker)?, marker_before);
                    assert_eq!(sha(&backup)?, backup_before);
                    assert_eq!(fs::read(&stage)?, stage_before);
                    assert_eq!(sha(&installed_archive)?, original_sha);
                } else {
                    assert!(review_recovery(&root)?.recovery_available);
                    let recovered = recover(&root)?;
                    assert_eq!(recovered.status, "UNPATCHED", "{}", recovered.reason);
                    assert_eq!(sha(&installed_archive)?, original_sha);
                    assert!(!stage.exists());
                    assert!(!marker.exists());
                    let active = read_state(&root)?.ok_or_else(|| fail("recovery did not publish state"))?;
                    assert!(is_dynamic_record(&active));
                    assert_eq!(active["status"], "UNPATCHED");
                    assert_eq!(apply_selection(&root, set, true)?.status, "APPLIED");
                    assert_eq!(sha(&installed_archive)?, staged_sha);
                    assert_eq!(validate_dynamic_active_state(&root, &read_state(&root)?.unwrap())?.0, set);
                }
            }
            Ok(())
        })();
        if let Some(value) = previous { env::set_var("APPDATA", value); }
        else { env::remove_var("APPDATA"); }
        let _ = fs::remove_dir_all(&base);
        result
    }

    #[test]
    fn known_version_with_a_new_source_hash_uses_structural_install_and_restore() -> Result<()> {
        let _guard = APPDATA_LOCK.lock().map_err(|_| fail("APPDATA test lock poisoned"))?;
        let base = std::env::temp_dir().join(format!(
            "dino-known-version-new-source-{}-{}",
            std::process::id(),
            Utc::now().timestamp_nanos_opt().unwrap_or_default()
        ));
        let profile = base.join("isolated-appdata");
        fs::create_dir_all(&profile)?;
        let previous = env::var_os("APPDATA");
        env::set_var("APPDATA", &profile);
        let result = (|| -> Result<()> {
            let raw_root = base.join("install");
            let resources = raw_root.join("resources");
            fs::create_dir_all(&resources)?;
            fs::write(raw_root.join("LilacAnime.exe"), b"DinoPatch synthetic fixture only")?;
            let archive = resources.join("app.asar");
            fixture_with_player_marker(&archive, "0.5.65", false, "registered-version-new-source")?;
            let root = installed_root(&raw_root)?;
            let source_sha = sha(&archive)?;
            assert_ne!(source_sha, patch_set::OFFICIAL_V065_SHA256);
            let set = PatchSet::parse_id("01+02").map_err(fail)?;
            let status = inspect(&root);
            assert_eq!(status.status, "UNPATCHED", "{}", status.reason);
            assert_eq!(
                status.compatibility.iter().find(|item| item.composition_id == "01+02").map(|item| item.state.as_str()),
                Some("APPLICABLE")
            );

            let installed = apply_selection(&root, set, true)?;
            assert_eq!(installed.status, "APPLIED", "{}", installed.reason);
            let state = read_state(&root)?.ok_or_else(|| fail("dynamic state is missing"))?;
            assert!(is_dynamic_record(&state));
            assert!(state["revisionId"].as_str().unwrap_or("").starts_with("structural-v1:"));
            assert_eq!(state["sourceGenerationSha256"], source_sha);
            assert_eq!(state["backupFile"], generation_backup_filename("0.5.65", &source_sha));
            assert_eq!(sha(&backup_for_state(&root, &state)?)?, source_sha);

            let restored = uninstall(&root)?;
            assert_eq!(restored.status, "UNPATCHED", "{}", restored.reason);
            assert_eq!(sha(&archive)?, source_sha);
            Ok(())
        })();
        if let Some(value) = previous { env::set_var("APPDATA", value); }
        else { env::remove_var("APPDATA"); }
        let _ = fs::remove_dir_all(&base);
        result
    }

    #[cfg(windows)]
    #[test]
    #[ignore = "requires the preserved official v0.5.65 and v0.5.67 ASAR regression fixtures"]
    fn official_release_asars_use_structural_apply_and_restore_without_allowlist() -> Result<()> {
        let _guard = APPDATA_LOCK.lock().map_err(|_| fail("APPDATA test lock poisoned"))?;
        let manifest_dir = Path::new(env!("CARGO_MANIFEST_DIR"));
        let evidence_root = manifest_dir.join("../../../validation-evidence").canonicalize()?;
        let fixtures = [
            (
                "0.5.65",
                evidence_root.join("current/02/original.asar"),
                patch_set::OFFICIAL_V065_SHA256,
            ),
            (
                "0.5.67",
                evidence_root.join("lilacanime-v0.5.67-official-source/app.asar"),
                patch_set::OFFICIAL_V067_SHA256,
            ),
        ];
        let base = env::temp_dir().join(format!(
            "dinopatch-official-structural-e2e-{}-{}",
            std::process::id(),
            Utc::now().timestamp_nanos_opt().unwrap_or_default()
        ));
        fs::create_dir(&base)?;
        let profile = base.join("isolated-appdata");
        fs::create_dir(&profile)?;
        let unrelated = profile.join("settings-sentinel.json");
        fs::write(&unrelated, br#"{"keep":true}"#)?;
        let unrelated_sha = sha(&unrelated)?;
        let previous = env::var_os("APPDATA");
        env::set_var("APPDATA", &profile);

        let result = (|| -> Result<()> {
            for (version, source, expected_source_sha) in fixtures {
                asar::file_only(&source)?;
                let source_sha = sha(&source)?;
                if !source_sha.eq_ignore_ascii_case(expected_source_sha) {
                    return Err(fail(format!("공식 {version} 회귀 ASAR SHA-256이 변경됐습니다.")));
                }
                let raw_root = base.join(format!("install-{version}"));
                let resources = raw_root.join("resources");
                fs::create_dir_all(&resources)?;
                fs::write(raw_root.join("LilacAnime.exe"), b"DinoPatch isolated test marker only")?;
                let installed_asar = resources.join("app.asar");
                fs::copy(&source, &installed_asar)?;
                let root = installed_root(&raw_root)?;
                let original_sha = sha(&installed_asar)?;
                assert_eq!(original_sha, source_sha);

                let before = inspect(&root);
                assert_eq!(before.status, "UNPATCHED", "{version}: {}", before.reason);
                assert_eq!(before.version, version);
                for composition in ["01", "02", "01+02"] {
                    assert_eq!(
                        before.compatibility.iter()
                            .find(|report| report.composition_id == composition)
                            .map(|report| report.state.as_str()),
                        Some("APPLICABLE"),
                        "{version} composition {composition} must be decided structurally"
                    );
                }
                assert_eq!(
                    before.compatibility.iter()
                        .find(|report| report.composition_id == "03")
                        .map(|report| report.state.as_str()),
                    Some("PAUSED")
                );

                let combined = PatchSet::parse_id("01+02").map_err(fail)?;
                let applied = apply_selection(&root, combined, true)?;
                assert_eq!(applied.status, "APPLIED", "{version}: {}", applied.reason);
                assert_eq!(applied.version, version);
                let combined_state = read_state(&root)?.ok_or_else(|| fail("구조 적용 기록이 없습니다."))?;
                assert!(is_dynamic_record(&combined_state));
                assert!(combined_state["revisionId"].as_str().unwrap_or("").starts_with("structural-v1:"));
                assert_eq!(combined_state["sourceGenerationSha256"], original_sha);
                assert_eq!(sha(&backup_for_state(&root, &combined_state)?)?, original_sha);
                assert_ne!(sha(&installed_asar)?, original_sha);

                let restored = uninstall(&root)?;
                assert_eq!(restored.status, "UNPATCHED", "{version}: {}", restored.reason);
                assert_eq!(sha(&installed_asar)?, original_sha);
                assert_eq!(sha(&unrelated)?, unrelated_sha);
            }
            Ok(())
        })();

        if let Some(value) = previous { env::set_var("APPDATA", value); }
        else { env::remove_var("APPDATA"); }
        let _ = fs::remove_dir_all(&base);
        result
    }

    #[test]
    fn composition_state_reads_legacy_r1_and_requires_exact_revision_identity() -> Result<()> {
        let set = PatchSet::parse_id("01+02+03").map_err(fail)?;
        let revision = patch_set::registered_revisions(set)
            .into_iter()
            .find(|revision| revision.id == "r1")
            .ok_or_else(|| fail("registered r1 revision is missing"))?;
        let fingerprint = revision.fingerprint;
        let legacy = json!({
            "schemaVersion": 1,
            "patchVersion": PATCH_VERSION,
            "version": fingerprint.app_version,
            "compositionId": set.id(),
            "originalSha256": fingerprint.original_sha256,
            "patchedSha256": fingerprint.result_sha256
        });
        assert_eq!(recorded_composition(&legacy)?, Some(set));
        assert_eq!(recorded_revision(&legacy, set)?.id, "r1");

        let current = composition_state(
            Path::new("isolated-fixture"),
            set,
            revision,
            fingerprint.original_sha256,
            fingerprint.result_sha256,
            None,
        );
        assert_eq!(current["revisionId"], "r1");
        assert_eq!(current["revisionNumber"], 1);
        assert_eq!(recorded_composition(&current)?, Some(set));

        let mut unknown = current.clone();
        unknown["revisionId"] = json!("r2");
        assert!(recorded_composition(&unknown).is_err());

        let mut mismatched_hash = current.clone();
        mismatched_hash["patchedSha256"] = json!("1111111111111111111111111111111111111111111111111111111111111111");
        assert!(recorded_composition(&mismatched_hash).is_err());

        let mut mismatched_number = current.clone();
        mismatched_number["revisionNumber"] = json!(2);
        assert!(recorded_composition(&mismatched_number).is_err());

        let mut missing_number = current;
        missing_number.as_object_mut().unwrap().remove("revisionNumber");
        assert!(recorded_composition(&missing_number).is_err());
        Ok(())
    }
    #[cfg(windows)]
    #[test]
    fn official_updates_keep_historical_backups_and_uninstall_current_version() -> Result<()> {
        let _guard=APPDATA_LOCK.lock().map_err(|_|fail("APPDATA test lock poisoned"))?;
        let dir=std::env::temp_dir().join(format!(
            "dino-version-upgrade-{}-{}",
            std::process::id(),Utc::now().timestamp_nanos_opt().unwrap_or_default()));
        fs::create_dir(&dir)?;
        let profile=dir.join("AppData");
        let root=dir.join("LilacAnime");
        fs::create_dir(&profile)?;
        fs::create_dir(&root)?;
        fs::create_dir(root.join("resources"))?;
        fs::write(root.join("LilacAnime.exe"),b"DinoPatch test fixture only")?;
        let previous=std::env::var_os("APPDATA");
        std::env::set_var("APPDATA",&profile);
        let result=(||->Result<()>{
            let asar_path=root.join("resources").join("app.asar");
            fixture(&asar_path,"0.5.64",false)?;
            let canonical_root=installed_root(&root)?;
            let ready=inspect(&root);
            assert_eq!(ready.status,"UNPATCHED","{}",ready.reason);
            let first=apply(&root,true)?;
            assert_eq!(first.status,"APPLIED","{}",first.reason);
            assert_eq!(uninstall(&root)?.status,"UNPATCHED");
            let data=state_root(&canonical_root)?;
            let first_state=read_state(&canonical_root)?.ok_or_else(||fail("first source generation state missing"))?;
            let archived_backup=backup_for_state(&canonical_root,&first_state)?;
            let first_state_file=data.join(generation_state_filename("0.5.64",
                first_state["originalSha256"].as_str().ok_or_else(||fail("first source hash missing"))?));
            let original_hash=sha(&archived_backup)?;
            let original_state=fs::read(&first_state_file)?;

            // Simulate a newer official installer replacing app.asar with
            // a compatible but previously unregistered release.
            fixture(&asar_path,"0.5.65",false)?;
            let review=inspect(&root);
            assert_eq!(review.status,"UNPATCHED", "{}",review.reason);
            assert!(review.manually_uninstalled);
            let result=apply(&root,true)?;
            assert_eq!(result.status,"APPLIED","{}",result.reason);
            let active=read_state(&canonical_root)?.unwrap();
            assert_eq!(active["version"],"0.5.65");
            assert_eq!(active["backupFile"],generation_backup_filename("0.5.65",
                active["originalSha256"].as_str().ok_or_else(||fail("second source hash missing"))?));
            assert_eq!(sha(&archived_backup)?,original_hash);
            assert_eq!(fs::read(&first_state_file)?,original_state);
            assert_eq!(sha(&backup_for_state(&canonical_root,&active)?)?,
                active["originalSha256"].as_str().unwrap());
            assert_eq!(uninstall(&root)?.status,"UNPATCHED");
            assert_eq!(sha(&asar_path)?,active["originalSha256"].as_str().unwrap());
            assert!(!data.join("pending.json").exists());
            assert_eq!(sha(&archived_backup)?,original_hash);

            // A third official version must inherit the latest generation,
            // rather than mistakenly trying to restore the 0.5.64 original.
            fixture(&asar_path,"0.5.66",false)?;
            let future=inspect(&root);
            assert_eq!(future.status,"UNPATCHED", "{}",future.reason);
            let result=apply(&root,true)?;
            assert_eq!(result.status,"APPLIED","{}",result.reason);
            let latest=read_state(&canonical_root)?.unwrap();
            assert_eq!(latest["version"],"0.5.66");
            assert_eq!(uninstall(&root)?.status,"UNPATCHED");
            assert_eq!(sha(&archived_backup)?,original_hash);
            assert_eq!(fs::read(&first_state_file)?,original_state);
            Ok(())
        })();
        if let Some(value)=previous {std::env::set_var("APPDATA",value);}
        else {std::env::remove_var("APPDATA");}
        let _=fs::remove_dir_all(dir);
        result
    }

    #[cfg(windows)]
    #[test]
    #[ignore = "isolated official v0.5.65 to v0.5.67 patch transition and restore verification"]
    fn isolated_official_v065_to_v067_install_transition_and_restore_keeps_versioned_backups() -> Result<()> {
        use std::ffi::OsString;

        struct RestoreEnv(Option<OsString>);
        impl Drop for RestoreEnv {
            fn drop(&mut self) {
                if let Some(value) = self.0.take() {
                    env::set_var("APPDATA", value);
                } else {
                    env::remove_var("APPDATA");
                }
            }
        }

        let _guard = APPDATA_LOCK.lock().map_err(|_| fail("APPDATA test lock poisoned"))?;
        let evidence_root = Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("../../../validation-evidence")
            .canonicalize()?;
        let run_root = env::var_os("DINO_V067_COMPAT_E2E_ROOT")
            .map(PathBuf::from)
            .ok_or_else(|| fail("isolated v0.5.67 E2E evidence directory was not provided"))?;
        let run_parent = run_root
            .parent()
            .ok_or_else(|| fail("isolated E2E root must be directly under validation-evidence"))?
            .canonicalize()?;
        if run_parent != evidence_root || run_root.file_name().is_none() || entry_exists(&run_root)? {
            return Err(fail("isolated E2E root must be a new direct child of validation-evidence"));
        }
        fs::create_dir(&run_root)?;
        let run_root = run_root.canonicalize()?;
        if !run_root.starts_with(&evidence_root) {
            return Err(fail("isolated E2E root escaped the repository evidence directory"));
        }

        let official_v065 = evidence_root.join("current/02/original.asar");
        let official_v067 = evidence_root.join("lilacanime-v0.5.67-official-source/app.asar");
        asar::file_only(&official_v065)?;
        asar::file_only(&official_v067)?;
        if sha(&official_v065)? != patch_set::OFFICIAL_V065_SHA256
            || sha(&official_v067)? != patch_set::OFFICIAL_V067_SHA256
        {
            return Err(fail("official source ASAR SHA-256 does not match its version registration"));
        }

        let profile = run_root.join("isolated-appdata");
        fs::create_dir(&profile)?;
        let unrelated = profile.join("user-settings-sentinel.json");
        fs::write(&unrelated, br#"{"testOnly":"must remain unchanged"}"#)?;
        let unrelated_sha = sha(&unrelated)?;
        let previous_appdata = RestoreEnv(env::var_os("APPDATA"));
        env::set_var("APPDATA", &profile);

        let install = run_root.join("install-copy");
        let resources = install.join("resources");
        fs::create_dir_all(&resources)?;
        fs::write(install.join("LilacAnime.exe"), b"isolated test fixture only")?;
        let archive_file = resources.join("app.asar");
        fs::copy(&official_v065, &archive_file)?;
        let root = installed_root(&install)?;
        let original_v065_sha = sha(&archive_file)?;
        let first_set = PatchSet::parse_id("01+02").map_err(fail)?;
        let first = apply_selection(&root, first_set, true)?;
        assert_eq!(first.status, "APPLIED", "{}", first.reason);
        assert_eq!(first.version, patch_set::VERIFIED_APP_VERSION);
        assert_eq!(first.revision_id.as_deref(), Some("r17"));
        assert_eq!(sha(&archive_file)?, patch_set::PATCH_01_02_V065_R17_SHA256);

        let state_directory = state_root(&root)?;
        let old_backup = state_directory.join("original-app.asar");
        let old_state_file = state_directory.join("state.json");
        let old_state_bytes = fs::read(&old_state_file)?;
        assert_eq!(sha(&old_backup)?, original_v065_sha);

        // Simulate only the official application updater replacing app.asar.
        fs::copy(&official_v067, &archive_file)?;
        let reassessed = inspect(&root);
        assert_eq!(reassessed.status, "UNPATCHED", "{}", reassessed.reason);
        assert_eq!(reassessed.version, patch_set::VERIFIED_APP_V067_VERSION);
        assert_eq!(sha(&archive_file)?, patch_set::OFFICIAL_V067_SHA256);
        assert_eq!(sha(&old_backup)?, patch_set::OFFICIAL_V065_SHA256);
        assert_eq!(fs::read(&old_state_file)?, old_state_bytes);

        let v067_set = PatchSet::parse_id("01+02").map_err(fail)?;
        let installed = apply_selection(&root, v067_set, true)?;
        assert_eq!(installed.status, "APPLIED", "{}", installed.reason);
        assert_eq!(installed.version, patch_set::VERIFIED_APP_V067_VERSION);
        assert_eq!(installed.revision_id.as_deref(), Some("r17"));
        assert_eq!(sha(&archive_file)?, patch_set::PATCH_01_02_V067_R17_SHA256);
        let v067_backup = state_directory.join(backup_filename(patch_set::VERIFIED_APP_V067_VERSION));
        assert_eq!(sha(&v067_backup)?, patch_set::OFFICIAL_V067_SHA256);
        assert_eq!(sha(&old_backup)?, patch_set::OFFICIAL_V065_SHA256);
        assert_eq!(fs::read(&old_state_file)?, old_state_bytes);

        let same = apply_selection(&root, v067_set, true)?;
        assert_eq!(same.status, "ALREADY_APPLIED");

        for (set_id, revision_id, result_sha) in [
            ("01", "r10", patch_set::PATCH_01_V067_R10_SHA256),
            ("02", "r8", patch_set::PATCH_02_V067_R8_SHA256),
        ] {
            let set = PatchSet::parse_id(set_id).map_err(fail)?;
            let status = apply_selection(&root, set, true)?;
            assert_eq!(status.status, "APPLIED", "{set_id}: {}", status.reason);
            assert_eq!(status.version, patch_set::VERIFIED_APP_V067_VERSION);
            assert_eq!(status.composition_id.as_deref(), Some(set_id));
            assert_eq!(status.revision_id.as_deref(), Some(revision_id));
            assert_eq!(sha(&archive_file)?, result_sha);
            assert_eq!(sha(&v067_backup)?, patch_set::OFFICIAL_V067_SHA256);
            assert_eq!(sha(&old_backup)?, patch_set::OFFICIAL_V065_SHA256);
            assert_eq!(fs::read(&old_state_file)?, old_state_bytes);
        }

        let active = read_state(&root)?.ok_or_else(|| fail("v0.5.67 state record is missing"))?;
        assert_eq!(active["version"], patch_set::VERIFIED_APP_V067_VERSION);
        assert_eq!(active["backupFile"], backup_filename(patch_set::VERIFIED_APP_V067_VERSION));
        assert_eq!(uninstall(&root)?.status, "UNPATCHED");
        assert_eq!(sha(&archive_file)?, patch_set::OFFICIAL_V067_SHA256);
        assert_eq!(sha(&v067_backup)?, patch_set::OFFICIAL_V067_SHA256);
        assert_eq!(sha(&old_backup)?, patch_set::OFFICIAL_V065_SHA256);
        assert_eq!(fs::read(&old_state_file)?, old_state_bytes);
        assert_eq!(sha(&unrelated)?, unrelated_sha);

        let unsupported_root = run_root.join("unregistered-version-copy");
        let unsupported_resources = unsupported_root.join("resources");
        fs::create_dir_all(&unsupported_resources)?;
        fs::write(unsupported_root.join("LilacAnime.exe"), b"isolated test fixture only")?;
        let unsupported_archive = unsupported_resources.join("app.asar");
        fixture(&unsupported_archive, "0.5.66", false)?;
        let unsupported_before = sha(&unsupported_archive)?;
        let unsupported = inspect(&unsupported_root);
        assert_eq!(unsupported.status, "UNSUPPORTED");
        let rejected = apply_selection(
            &unsupported_root,
            PatchSet::parse_id("01+02").map_err(fail)?,
            true,
        )?;
        assert_eq!(rejected.status, "UNSUPPORTED");
        assert_eq!(sha(&unsupported_archive)?, unsupported_before);
        assert!(!state_root(&installed_root(&unsupported_root)?)?.exists());

        fs::write(
            run_root.join("v067-compatibility-results.json"),
            serde_json::to_vec_pretty(&json!({
                "v065OfficialSha256": original_v065_sha,
                "v065PatchRevision": "01+02 r17",
                "officialUpdateReassessment": reassessed.status,
                "v067OfficialSha256": patch_set::OFFICIAL_V067_SHA256,
                "v067RegisteredCompositions": [
                    {"set":"01","revision":"r10","sha256":patch_set::PATCH_01_V067_R10_SHA256},
                    {"set":"02","revision":"r8","sha256":patch_set::PATCH_02_V067_R8_SHA256},
                    {"set":"01+02","revision":"r17","sha256":patch_set::PATCH_01_02_V067_R17_SHA256}
                ],
                "transitions": ["01+02", "01", "02", "01+02"],
                "v067RestoreSha256": sha(&archive_file)?,
                "v065BackupPreservedSha256": sha(&old_backup)?,
                "v067BackupPreservedSha256": sha(&v067_backup)?,
                "unregisteredVersion":"0.5.66",
                "unrelatedSettingsSha256": unrelated_sha
            }))?,
        )?;
        drop(previous_appdata);
        Ok(())
    }

    #[cfg(windows)]
    #[test]
    #[ignore = "isolated real-ASAR install, transition, recovery, and restore verification"]
    fn isolated_legacy_patch03_records_transition_to_supported_sets_and_restore_official_source() -> Result<()> {
        use std::ffi::OsString;

        struct RestoreEnv(Option<OsString>);
        impl Drop for RestoreEnv {
            fn drop(&mut self) {
                if let Some(value) = self.0.take() {
                    env::set_var("APPDATA", value);
                } else {
                    env::remove_var("APPDATA");
                }
            }
        }

        let _guard = APPDATA_LOCK.lock().map_err(|_| fail("APPDATA test lock poisoned"))?;
        let evidence_root = Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("../../../validation-evidence")
            .canonicalize()?;
        let run_root = env::var_os("DINO_COMBO_INSTALL_E2E_ROOT")
            .map(PathBuf::from)
            .ok_or_else(|| fail("isolated E2E evidence directory was not provided"))?;
        let run_parent = run_root
            .parent()
            .ok_or_else(|| fail("isolated E2E root must be directly under validation-evidence"))?
            .canonicalize()?;
        if run_parent != evidence_root || run_root.file_name().is_none() || entry_exists(&run_root)? {
            return Err(fail("isolated E2E root must be a new direct child of validation-evidence"));
        }
        fs::create_dir(&run_root)?;
        let run_root = run_root.canonicalize()?;
        if !run_root.starts_with(&evidence_root) {
            return Err(fail("isolated E2E root escaped the repository evidence directory"));
        }

        let fixtures = [
            ("03", "r1", "02", "beta9-composition-preview-20261122/sets/03/combined.asar"),
            ("01+03", "r1", "01", "beta9-patch-revision-20261124/previews/01+03/combined.asar"),
            ("02+03", "r1", "02", "beta9-composition-preview-20261122/sets/02+03/combined.asar"),
            ("01+02+03", "r1", "01+02", "beta9-patch-revision-20261124/previews/01+02+03/combined.asar"),
            ("01+02+03", "r2", "01+02", "beta9-adult-catalog-r2-20261124/previews/01-02-03-r2/combined.asar"),
        ];
        let official = Path::new(env!("CARGO_MANIFEST_DIR")).join(
            "../../../validation-evidence/beta8-integration-final-20261118/combined-preview-r2/original.asar",
        );
        asar::file_only(&official)?;
        let official_sha = sha(&official)?;
        if official_sha != patch_set::OFFICIAL_V065_SHA256 {
            return Err(fail("provided official v0.5.65 ASAR does not match its recorded SHA-256"));
        }
        let appdata_root = run_root.join("isolated-appdata");
        fs::create_dir(&appdata_root)?;
        let restore_env = RestoreEnv(env::var_os("APPDATA"));
        env::set_var("APPDATA", &appdata_root);
        let mut results = Vec::new();

        let result = (|| -> Result<()> {
            for (index, (source_id, revision_id, target_id, artifact)) in fixtures.into_iter().enumerate() {
                let source_set = PatchSet::parse_id(source_id).map_err(fail)?;
                let target_set = PatchSet::parse_id(target_id).map_err(fail)?;
                if patch_set::new_install_allowed(source_set) || !patch_set::new_install_allowed(target_set) {
                    return Err(fail(format!("invalid legacy transition fixture {source_id} -> {target_id}")));
                }
                let revision = patch_set::registered_revisions(source_set)
                    .into_iter()
                    .find(|item| item.id == revision_id)
                    .ok_or_else(|| fail(format!("registered {source_id} {revision_id} fingerprint is missing")))?;
                let source_archive = evidence_root.join(artifact);
                asar::file_only(&source_archive)?;
                let expected_source_sha = revision.fingerprint.result_sha256;
                if sha(&source_archive)? != expected_source_sha {
                    return Err(fail(format!("legacy {source_id} {revision_id} artifact SHA-256 mismatch")));
                }

                let raw_root = run_root.join(format!("legacy-install-{index}"));
                let resources = raw_root.join("resources");
                fs::create_dir_all(&resources)?;
                fs::write(raw_root.join("LilacAnime.exe"), b"isolated legacy transaction fixture only")?;
                let archive_file = resources.join("app.asar");
                fs::copy(&source_archive, &archive_file)?;
                let root = installed_root(&raw_root)?;
                let data = ensure_state_dir(&root)?;
                let backup_file = backup_filename(patch_set::VERIFIED_APP_VERSION);
                let backup_path = data.join(&backup_file);
                copy_new(&official, &backup_path)?;
                let seeded = composition_state(
                    &root,
                    source_set,
                    revision,
                    &official_sha,
                    expected_source_sha,
                    Some(&backup_file),
                );
                write_state(&root, &seeded)?;

                let before = inspect(&root);
                assert_eq!(before.status, "APPLIED", "{} {}: {}", source_id, revision_id, before.reason);
                assert_eq!(before.composition_id.as_deref(), Some(source_id));
                assert_eq!(before.revision_id.as_deref(), Some(revision_id));
                assert_eq!(sha(&backup_path)?, official_sha);

                let transitioned = apply_selection(&root, target_set, true)?;
                assert_eq!(transitioned.status, "APPLIED", "{} -> {}: {}", source_id, target_id, transitioned.reason);
                assert_eq!(transitioned.composition_id.as_deref(), Some(target_id));
                let target_revision = patch_set::latest_installable_revision(target_set)
                    .ok_or_else(|| fail(format!("target {target_id} has no installable revision")))?;
                assert_eq!(sha(&archive_file)?, target_revision.fingerprint.result_sha256);
                assert_eq!(sha(&backup_path)?, official_sha);

                let active = read_state(&root)?.ok_or_else(|| fail("transition target state is missing"))?;
                assert_eq!(active["compositionId"], target_id);
                assert_eq!(active["backupFile"], backup_file);
                let mut preserved_legacy_record = false;
                for entry in fs::read_dir(&data)? {
                    let entry = entry?;
                    let filename = entry.file_name().to_string_lossy().into_owned();
                    if filename.starts_with("state-history-") && filename.ends_with(".json") {
                        let history = read_state_file(&root, &entry.path())?;
                        if history["compositionId"] == source_id
                            && history["revisionId"] == revision_id
                            && history["patchedSha256"] == expected_source_sha
                        {
                            preserved_legacy_record = true;
                        }
                    }
                }
                assert!(preserved_legacy_record, "legacy state history was not preserved: {source_id} {revision_id}");

                let restored = uninstall(&root)?;
                assert_eq!(restored.status, "UNPATCHED", "{} -> {} restore: {}", source_id, target_id, restored.reason);
                assert_eq!(sha(&archive_file)?, official_sha);
                assert_eq!(sha(&backup_path)?, official_sha);
                results.push(json!({
                    "sourceComposition": source_id,
                    "sourceRevision": revision_id,
                    "sourceSha256": expected_source_sha,
                    "targetComposition": target_id,
                    "targetSha256": target_revision.fingerprint.result_sha256,
                    "restoredOfficialSha256": sha(&archive_file)?,
                    "legacyRecordPreserved": preserved_legacy_record,
                }));
            }

            fs::write(
                run_root.join("legacy-patch03-transition-results.json"),
                serde_json::to_vec_pretty(&json!({
                    "officialOriginalSha256": official_sha,
                    "cases": results,
                }))?,
            )?;
            Ok(())
        })();
        drop(restore_env);
        result
    }

    #[cfg(windows)]
    #[test]
    #[ignore = "isolated registered-revision transition and official-source restore verification"]
    fn isolated_01_02_r3_transitions_to_r4_and_restores_official_source() -> Result<()> {
        use std::ffi::OsString;

        struct RestoreEnv(Option<OsString>);
        impl Drop for RestoreEnv {
            fn drop(&mut self) {
                if let Some(value) = self.0.take() {
                    env::set_var("APPDATA", value);
                } else {
                    env::remove_var("APPDATA");
                }
            }
        }

        let _guard = APPDATA_LOCK.lock().map_err(|_| fail("APPDATA test lock poisoned"))?;
        let evidence_root = Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("../../../validation-evidence")
            .canonicalize()?;
        let run_root = env::var_os("DINO_COMBO_INSTALL_E2E_ROOT")
            .map(PathBuf::from)
            .ok_or_else(|| fail("isolated E2E evidence directory was not provided"))?;
        let run_parent = run_root
            .parent()
            .ok_or_else(|| fail("isolated E2E root must be directly under validation-evidence"))?
            .canonicalize()?;
        if run_parent != evidence_root || run_root.file_name().is_none() || entry_exists(&run_root)? {
            return Err(fail("isolated E2E root must be a new direct child of validation-evidence"));
        }
        fs::create_dir(&run_root)?;
        let run_root = run_root.canonicalize()?;
        if !run_root.starts_with(&evidence_root) {
            return Err(fail("isolated E2E root escaped the repository evidence directory"));
        }

        let original = evidence_root.join(
            "beta8-integration-final-20261118/combined-preview-r2/original.asar",
        );
        let old_r3 = evidence_root.join("beta9-metadata-cache-r3-20261126/01+02/combined.asar");
        asar::file_only(&original)?;
        asar::file_only(&old_r3)?;
        let official_sha = sha(&original)?;
        let set = PatchSet::parse_id("01+02").map_err(fail)?;
        let source_revision = patch_set::registered_revisions(set)
            .into_iter()
            .find(|item| item.id == "r3")
            .ok_or_else(|| fail("registered 01+02 r3 fingerprint is missing"))?;
        if official_sha != patch_set::OFFICIAL_V065_SHA256
            || sha(&old_r3)? != source_revision.fingerprint.result_sha256
        {
            return Err(fail("official source or legacy r3 artifact SHA-256 mismatch"));
        }

        let install = run_root.join("legacy-r3-install");
        let appdata_root = run_root.join("isolated-appdata");
        fs::create_dir(&appdata_root)?;
        let restore_env = RestoreEnv(env::var_os("APPDATA"));
        env::set_var("APPDATA", &appdata_root);
        let resources = install.join("resources");
        fs::create_dir_all(&resources)?;
        fs::write(install.join("LilacAnime.exe"), b"isolated r3 revision transition fixture only")?;
        let archive_file = resources.join("app.asar");
        fs::copy(&old_r3, &archive_file)?;
        let root = installed_root(&install)?;
        let data = ensure_state_dir(&root)?;
        let backup_file = backup_filename(patch_set::VERIFIED_APP_VERSION);
        let backup_path = data.join(&backup_file);
        copy_new(&original, &backup_path)?;
        let seeded = composition_state(
            &root,
            set,
            source_revision,
            &official_sha,
            &source_revision.fingerprint.result_sha256,
            Some(&backup_file),
        );
        write_state(&root, &seeded)?;

        let before = inspect(&root);
        assert_eq!(before.status, "REVISION_UPDATE_AVAILABLE", "{}", before.reason);
        assert_eq!(before.composition_id.as_deref(), Some("01+02"));
        assert_eq!(before.revision_id.as_deref(), Some("r3"));
        assert_eq!(sha(&backup_path)?, official_sha);

        let transitioned = apply_selection(&root, set, true)?;
        assert_eq!(transitioned.status, "APPLIED", "{}", transitioned.reason);
        assert_eq!(transitioned.composition_id.as_deref(), Some("01+02"));
        assert_eq!(transitioned.revision_id.as_deref(), Some("r4"));
        assert_eq!(sha(&archive_file)?, patch_set::PATCH_01_02_V065_R4_SHA256);
        assert_eq!(sha(&backup_path)?, official_sha);

        let active = read_state(&root)?.ok_or_else(|| fail("active r4 state is missing"))?;
        assert_eq!(active["compositionId"], "01+02");
        assert_eq!(active["revisionId"], "r4");
        assert_eq!(active["backupFile"], backup_file);
        let mut legacy_record_preserved = false;
        for entry in fs::read_dir(&data)? {
            let entry = entry?;
            let filename = entry.file_name().to_string_lossy().into_owned();
            if filename.starts_with("state-history-") && filename.ends_with(".json") {
                let history = read_state_file(&root, &entry.path())?;
                if history["compositionId"] == "01+02"
                    && history["revisionId"] == "r3"
                    && history["patchedSha256"] == source_revision.fingerprint.result_sha256
                {
                    legacy_record_preserved = true;
                }
            }
        }
        assert!(legacy_record_preserved, "legacy r3 state history was not preserved");

        let restored = uninstall(&root)?;
        assert_eq!(restored.status, "UNPATCHED", "{}", restored.reason);
        assert_eq!(sha(&archive_file)?, official_sha);
        assert_eq!(sha(&backup_path)?, official_sha);
        fs::write(
            run_root.join("legacy-01-02-r3-to-r4-results.json"),
            serde_json::to_vec_pretty(&json!({
                "originalSha256": official_sha,
                "legacyComposition": "01+02",
                "legacyRevision": "r3",
                "legacySha256": source_revision.fingerprint.result_sha256,
                "targetComposition": "01+02",
                "targetRevision": "r4",
                "targetSha256": patch_set::PATCH_01_02_V065_R4_SHA256,
                "legacyRecordPreserved": legacy_record_preserved,
                "restoredSha256": sha(&archive_file)?,
                "backupSha256": sha(&backup_path)?,
            }))?,
        )?;
        drop(restore_env);
        Ok(())
    }

    #[cfg(windows)]
    #[test]
    #[ignore = "isolated real-ASAR install, transition, recovery, and restore verification"]
    fn isolated_official_archive_installs_only_01_02_compositions_and_recovers_transitions() -> Result<()> {
        use std::ffi::OsString;

        struct RestoreEnv(Option<OsString>);
        impl Drop for RestoreEnv {
            fn drop(&mut self) {
                if let Some(value) = self.0.take() {
                    env::set_var("APPDATA", value);
                } else {
                    env::remove_var("APPDATA");
                }
            }
        }

        let _guard = APPDATA_LOCK.lock().map_err(|_| fail("APPDATA test lock poisoned"))?;
        let evidence_root = Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("../../../validation-evidence")
            .canonicalize()?;
        let run_root = env::var_os("DINO_COMBO_INSTALL_E2E_ROOT")
            .map(PathBuf::from)
            .ok_or_else(|| fail("isolated E2E evidence directory was not provided"))?;
        let run_parent = run_root
            .parent()
            .ok_or_else(|| fail("isolated E2E root must be directly under validation-evidence"))?
            .canonicalize()?;
        if run_parent != evidence_root || run_root.file_name().is_none() || entry_exists(&run_root)? {
            return Err(fail("isolated E2E root must be a new direct child of validation-evidence"));
        }
        fs::create_dir(&run_root)?;
        let run_root = run_root.canonicalize()?;
        if !run_root.starts_with(&evidence_root) {
            return Err(fail("isolated E2E root escaped the repository evidence directory"));
        }
        let original = Path::new(env!("CARGO_MANIFEST_DIR")).join(
            "../../../validation-evidence/beta8-integration-final-20261118/combined-preview-r2/original.asar",
        );
        asar::file_only(&original)?;
        if sha(&original)? != patch_set::OFFICIAL_V065_SHA256 {
            return Err(fail("provided official v0.5.65 ASAR does not match its recorded SHA-256"));
        }
        let install = run_root.join("install-copy");
        let resources = install.join("resources");
        fs::create_dir_all(&resources)?;
        fs::write(install.join("LilacAnime.exe"), b"DinoPatch isolated transaction test fixture only")?;
        let installed_archive = resources.join("app.asar");
        fs::copy(&original, &installed_archive)?;
        let appdata_root = run_root.join("isolated-appdata");
        fs::create_dir(&appdata_root)?;
        let unrelated_data = appdata_root.join("unrelated-settings-sentinel.json");
        fs::write(&unrelated_data, br#"{"testOnly":"must remain unchanged"}"#)?;
        let unrelated_data_sha = sha(&unrelated_data)?;
        let restore_env = RestoreEnv(env::var_os("APPDATA"));
        env::set_var("APPDATA", &appdata_root);
        eprintln!("isolated selected-composition E2E evidence: {}", run_root.display());

        let result = (|| -> Result<()> {
            let root = installed_root(&install)?;
            let original_sha = sha(&installed_archive)?;
            assert_eq!(original_sha, patch_set::OFFICIAL_V065_SHA256);
            let mut checked = Vec::new();
            let installable_sets = PatchSet::logical_combinations()
                .into_iter()
                .filter(|set| patch_set::new_install_allowed(*set))
                .collect::<Vec<_>>();
            assert_eq!(
                installable_sets.iter().map(|set| set.id()).collect::<Vec<_>>(),
                ["01", "02", "01+02"]
            );
            for set in installable_sets.iter().copied() {
                let fingerprint = patch_set::combination_capability(set)
                    .fingerprint
                    .ok_or_else(|| fail("a logical composition is missing its registered output fingerprint"))?;
                assert_eq!(fingerprint.original_sha256, original_sha);
                // Exercise explicit installation for the initial configuration,
                // then the exact automatic transaction path for every change.
                let manual = set.id() == "01";
                let installed = apply_selection(&root, set, manual)?;
                assert_eq!(installed.status, "APPLIED", "{}: {}", set.id(), installed.reason);
                assert_eq!(installed.composition_id.as_deref(), Some(set.id().as_str()));
                assert_eq!(sha(&installed_archive)?, fingerprint.result_sha256, "{}", set.id());
                let active = read_state(&root)?.ok_or_else(|| fail("active composition state was not recorded"))?;
                assert_eq!(active["compositionId"], set.id());
                assert_eq!(sha(&backup_for_state(&root, &active)?)?, original_sha);
                assert_eq!(sha(&installed_archive)?, active["patchedSha256"].as_str().unwrap());
                let same = apply_selection(&root, set, true)?;
                assert_eq!(same.status, "ALREADY_APPLIED");
                assert_eq!(same.composition_id.as_deref(), Some(set.id().as_str()));
                checked.push(json!({"compositionId":set.id(),"resultSha256":fingerprint.result_sha256}));
            }

            let before = read_state(&root)?.ok_or_else(|| fail("final composition state was not recorded"))?;
            let target_set = PatchSet::parse_id("01").map_err(fail)?;
            let target_fingerprint = patch_set::combination_capability(target_set)
                .fingerprint
                .ok_or_else(|| fail("transition target fingerprint is missing"))?;
            let backup = backup_for_state(&root, &before)?;
            let target_plan = compose_verified_selection(
                &Archive::open(&backup)?,
                &backup,
                target_set,
            )?;
            let changes = target_plan.changes.clone();
            let target_revision = patch_set::latest_installable_revision_for(
                target_set,
                &target_plan.version,
                &target_plan.original_sha256,
            ).ok_or_else(|| fail("registered recovery fixture reference is missing"))?;
            assert_eq!(target_revision.fingerprint.result_sha256, target_fingerprint.result_sha256);
            let expected_sha = target_revision.fingerprint.result_sha256;

            // Crash after the transition journal is durable, before the atomic swap.
            let stage = resources.join("app.asar.dino-writing");
            Archive::open(&backup)?.write_modified(&stage, &changes)?;
            assert_eq!(
                validate_generated_output(&Archive::open(&backup)?, &stage, &target_plan)?,
                expected_sha,
                "historical result fingerprint remains a regression reference"
            );
            let pending = composition_transition_record(
                &root,
                &before,
                target_set,
                target_revision,
                original_sha.as_str(),
                expected_sha,
                before["backupFile"].as_str(),
            )?;
            let data = state_root(&root)?;
            archive_transition_state(&root, &before)?;
            write_json_atomic(&data.join("pending.json"), &pending)?;
            assert!(review_recovery(&root)?.recovery_available);
            let recovered = recover(&root)?;
            assert_eq!(recovered.status, "APPLIED", "{}", recovered.reason);
            assert_eq!(recovered.composition_id.as_deref(), Some("01+02"));
            assert!(!stage.exists());
            assert_eq!(sha(&installed_archive)?, before["patchedSha256"].as_str().unwrap());

            // Crash after the atomic swap, before publishing the new state record.
            let before = read_state(&root)?.ok_or_else(|| fail("source composition state is missing"))?;
            Archive::open(&backup)?.write_modified(&stage, &changes)?;
            let pending = composition_transition_record(
                &root,
                &before,
                target_set,
                target_revision,
                original_sha.as_str(),
                expected_sha,
                before["backupFile"].as_str(),
            )?;
            archive_transition_state(&root, &before)?;
            write_json_atomic(&data.join("pending.json"), &pending)?;
            fs::rename(&stage, &installed_archive)?;
            assert_eq!(sha(&installed_archive)?, expected_sha);
            assert!(review_recovery(&root)?.recovery_available);
            let recovered = recover(&root)?;
            assert_eq!(recovered.status, "APPLIED", "{}", recovered.reason);
            assert_eq!(recovered.composition_id.as_deref(), Some("01"));
            assert_eq!(sha(&installed_archive)?, target_fingerprint.result_sha256);
            let target_state = read_state(&root)?.ok_or_else(|| fail("recovered target state is missing"))?;
            assert_eq!(sha(&backup_for_state(&root, &target_state)?)?, original_sha);

            let backup_id = target_state["backupId"].as_str().ok_or_else(|| fail("backup id missing"))?;
            let restored = restore(&root, backup_id)?;
            assert_eq!(restored.status, "UNPATCHED", "{}", restored.reason);
            assert_eq!(sha(&installed_archive)?, original_sha);
            let final_state = read_state(&root)?.ok_or_else(|| fail("restored state is missing"))?;
            let retained_backup_sha = sha(&backup_for_state(&root, &final_state)?)?;
            assert_eq!(retained_backup_sha, original_sha);
            let automatic_after_manual_restore = apply_selection(&root, target_set, false)?;
            assert_eq!(automatic_after_manual_restore.status, "UNPATCHED");
            assert!(automatic_after_manual_restore.manually_uninstalled);
            assert_eq!(sha(&installed_archive)?, original_sha);
            assert!(!data.join("pending.json").exists());
            let mut retained_compositions = fs::read_dir(&data)?
                .filter_map(|entry| entry.ok())
                .filter(|entry| {
                    let name = entry.file_name();
                    let name = name.to_string_lossy();
                    name.starts_with("state-history-") && name.ends_with(".json")
                })
                .map(|entry| {
                    let record = read_state_file(&root, &entry.path())?;
                    validate_transition_source(&root, &record)?;
                    Ok(recorded_composition(&record)?.ok_or_else(|| {
                        fail("composition history record is missing its composition id")
                    })?.id())
                })
                .collect::<Result<Vec<_>>>()?;
            retained_compositions.sort();
            retained_compositions.dedup();
            let mut expected_compositions = installable_sets
                .into_iter()
                .map(|set| set.id())
                .collect::<Vec<_>>();
            expected_compositions.sort();
            assert_eq!(retained_compositions, expected_compositions);
            assert_eq!(sha(&unrelated_data)?, unrelated_data_sha);
            fs::write(
                run_root.join("transaction-results.json"),
                serde_json::to_vec_pretty(&json!({
                    "originalSha256": original_sha,
                    "checkedCompositions": checked,
                    "transitionPreSwapRecovery": "source composition retained",
                    "transitionPostSwapRecovery": "target composition committed",
                    "automaticTransitions": "newly installable 01/02 combinations changed through the automatic transaction path",
                    "automaticReapplyAfterManualRestore": "blocked; original remains intact",
                    "restoreSha256": sha(&installed_archive)?,
                    "originalBackupSha256AfterRestore": retained_backup_sha,
                    "transitionHistoryCompositionsRetained": retained_compositions,
                    "unrelatedIsolatedDataSha256AfterRestore": unrelated_data_sha,
                }))?,
            )?;
            Ok(())
        })();
        drop(restore_env);
        result
    }

}
