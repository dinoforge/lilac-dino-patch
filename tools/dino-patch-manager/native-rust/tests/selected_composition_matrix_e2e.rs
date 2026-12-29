#![allow(dead_code)]

#[path = "../src/asar.rs"]
mod asar;
#[path = "../src/bundle_preview.rs"]
mod bundle_preview;
#[path = "../src/patch_set.rs"]
mod patch_set;
#[path = "../src/patch03_registry.rs"]
mod patch03_registry;
#[path = "../src/transaction.rs"]
mod transaction;

use patch_set::{ManagerInstallSupport, PatchId, PatchSet};
use serde_json::{json, Value};
use std::error::Error;
use std::fs;
use std::path::{Component, Path, PathBuf};

type Result<T> = std::result::Result<T, Box<dyn Error + Send + Sync>>;

fn fail(message: impl Into<String>) -> Box<dyn Error + Send + Sync> {
    std::io::Error::other(message.into()).into()
}

fn path_has_reparse_point(path: &Path) -> Result<bool> {
    if !path.is_absolute() {
        return Err(fail("isolated validation paths must be absolute"));
    }
    let raw_path = path.as_os_str().to_string_lossy();
    if raw_path
        .split(['\\', '/'])
        .any(|part| part == "." || part == "..")
    {
        return Err(fail("isolated validation paths cannot contain dot components"));
    }
    let components = path.components().collect::<Vec<_>>();
    let mut current = PathBuf::new();
    for component in components {
        if matches!(component, Component::CurDir | Component::ParentDir) {
            return Err(fail("isolated validation paths cannot contain dot components"));
        }
        current.push(component.as_os_str());
        // A Windows drive prefix such as `D:` is not a filesystem path by
        // itself; probing it can return ERROR_INVALID_FUNCTION. Wait until the
        // root separator has been appended, then inspect each real component.
        if matches!(component, Component::Prefix(_)) {
            continue;
        }
        let metadata = fs::symlink_metadata(&current).map_err(|error| {
            fail(format!(
                "cannot inspect isolated validation path component {}: {error}",
                current.display()
            ))
        })?;
        if metadata.file_type().is_symlink() {
            return Ok(true);
        }
        #[cfg(windows)]
        {
            use std::os::windows::fs::MetadataExt;
            const FILE_ATTRIBUTE_REPARSE_POINT: u32 = 0x400;
            if metadata.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT != 0 {
                return Ok(true);
            }
        }
    }
    Ok(false)
}

#[test]
fn validation_path_guard_accepts_the_absolute_repository_path() {
    let repo = Path::new(env!("CARGO_MANIFEST_DIR"));
    assert!(!path_has_reparse_point(repo).unwrap());
}

#[test]
fn validation_path_guard_rejects_relative_and_lexical_escape_components() {
    assert!(path_has_reparse_point(Path::new("relative\\candidate"))
        .unwrap_err()
        .to_string()
        .contains("absolute"));
    assert!(path_has_reparse_point(Path::new("D:\\work\\.\\candidate"))
        .unwrap_err()
        .to_string()
        .contains("dot components"));
    assert!(path_has_reparse_point(Path::new("D:\\work\\..\\candidate"))
        .unwrap_err()
        .to_string()
        .contains("dot components"));
}

fn require_regular_file(path: &Path, expected_parent: Option<&Path>) -> Result<()> {
    if path_has_reparse_point(path)? {
        return Err(fail(format!(
            "isolated validation input contains a symlink or reparse point: {}",
            path.display()
        )));
    }
    let metadata = fs::symlink_metadata(path)?;
    if !metadata.file_type().is_file() {
        return Err(fail(format!(
            "isolated validation input is not a regular file: {}",
            path.display()
        )));
    }
    if let Some(expected_parent) = expected_parent {
        if path.canonicalize()?.parent() != Some(expected_parent) {
            return Err(fail(format!(
                "isolated validation file escaped its approved candidate directory: {}",
                path.display()
            )));
        }
    }
    Ok(())
}

fn approved_candidate_directory(project_root: &Path, id: &str) -> Result<PathBuf> {
    if let Some(root) = std::env::var_os("DINO_V067_VALIDATION_CANDIDATES_ROOT") {
        let root = PathBuf::from(root);
        if !root.is_absolute()
            || root
                .components()
                .any(|component| matches!(component, Component::CurDir | Component::ParentDir))
            || path_has_reparse_point(&root)?
        {
            return Err(fail(
                "registered candidate root must be an absolute non-reparse path without dot components",
            ));
        }
        let evidence_root = project_root.join("validation-evidence").canonicalize()?;
        let canonical = root.canonicalize()?;
        if canonical == evidence_root || !canonical.starts_with(&evidence_root) {
            return Err(fail("registered candidate root must stay below validation-evidence"));
        }
        return match id {
            "01" | "02" | "01+02" => Ok(canonical.join(id)),
            _ => Err(fail(format!("unsupported isolated candidate id: {id}"))),
        };
    }
    let path = match id {
        "01" => project_root
            .join("validation-evidence/v0.2.4-adult-retry-44-registered-candidates-20261226/01"),
        "02" => project_root
            .join("validation-evidence/v0.2.4-adult-retry-44-registered-candidates-20261226/02"),
        "01+02" => project_root
            .join("validation-evidence/v0.2.4-adult-retry-44-registered-candidates-20261226/01+02"),
        _ => return Err(fail(format!("unsupported isolated candidate id: {id}"))),
    };
    Ok(path)
}

fn read_state(root: &Path) -> Result<Value> {
    let directory = transaction::state_root(root)?;
    let archive_path = root.join("resources/app.asar");
    let actual_sha = transaction::sha(&archive_path)?;
    let version = asar::Archive::open(&archive_path)?.version()?;
    let matches_active = |state: &Value| {
        state["version"].as_str() == Some(version.as_str())
            && match state["status"].as_str() {
                Some("APPLIED") => state["patchedSha256"].as_str() == Some(actual_sha.as_str()),
                Some("UNPATCHED") => state["originalSha256"].as_str() == Some(actual_sha.as_str()),
                _ => false,
            }
    };
    let mut matches = Vec::new();
    if directory.exists() {
        for entry in fs::read_dir(&directory)? {
            let entry = entry?;
            let name = entry.file_name().to_string_lossy().into_owned();
            if name == "state.json"
                || (name.starts_with("state-")
                    && !name.starts_with("state-history-")
                    && name.ends_with(".json"))
            {
                let state: Value = serde_json::from_slice(&fs::read(entry.path())?)?;
                if matches_active(&state) {
                    matches.push(state);
                }
            }
        }
    }
    match matches.len() {
        1 => Ok(matches.remove(0)),
        0 => Err(fail("no active state record matches the current ASAR")),
        _ => Err(fail("multiple state records match the current ASAR")),
    }
}

fn backup_for(root: &Path, state: &Value) -> Result<PathBuf> {
    let name = state["backupFile"].as_str().unwrap_or("original-app.asar");
    if Path::new(name).file_name().and_then(|value| value.to_str()) != Some(name) {
        return Err(fail("backup record is not a single safe filename"));
    }
    Ok(transaction::state_root(root)?.join(name))
}

fn prepare_install(root: &Path, original: &Path, original_sha: &str) -> Result<PathBuf> {
    if root.exists() {
        return Err(fail(format!("refusing to overwrite test install {}", root.display())));
    }
    fs::create_dir_all(root.join("resources"))?;
    fs::write(
        root.join("LilacAnime.exe"),
        b"DinoPatch test-only executable placeholder; never launched",
    )?;
    fs::copy(original, root.join("resources/app.asar"))?;
    let install = transaction::installed_root(root)?;
    if transaction::sha(&install.join("resources/app.asar"))? != original_sha {
        return Err(fail("isolated install did not receive the official source ASAR"));
    }
    Ok(install)
}

fn seed_legacy_r1_record(
    install: &Path,
    composition: &str,
    original: &Path,
    r1_archive: &Path,
    original_sha: &str,
    r1_sha: &str,
) -> Result<()> {
    if transaction::sha(original)? != original_sha || transaction::sha(r1_archive)? != r1_sha {
        return Err(fail("legacy r1 fixture does not match the registered source/output hashes"));
    }
    let installed = install.join("resources/app.asar");
    fs::copy(r1_archive, &installed)?;
    let root = transaction::installed_root(install)?;
    let data = transaction::state_root(&root)?;
    fs::create_dir_all(&data)?;
    fs::copy(original, data.join("original-app.asar"))?;
    let record = json!({
        "schemaVersion": 1,
        "target": root.to_string_lossy(),
        "version": "0.5.65",
        "patchVersion": "1.0.0",
        "status": "APPLIED",
        "compositionId": composition,
        "originalSha256": original_sha,
        "patchedSha256": r1_sha,
        "backupId": "legacy-r1-fixture-backup",
        "createdAt": "2026-11-22T00:00:00Z",
        "backupFile": null
    });
    fs::write(data.join("state.json"), serde_json::to_vec_pretty(&record)?)?;
    Ok(())
}

fn seed_registered_record(
    install: &Path,
    composition: &str,
    revision_id: &str,
    revision_number: u16,
    original: &Path,
    registered_archive: &Path,
    original_sha: &str,
    result_sha: &str,
) -> Result<()> {
    if transaction::sha(original)? != original_sha
        || transaction::sha(registered_archive)? != result_sha
    {
        return Err(fail("registered revision fixture does not match its source/output hashes"));
    }
    fs::copy(registered_archive, install.join("resources/app.asar"))?;
    let root = transaction::installed_root(install)?;
    let data = transaction::state_root(&root)?;
    fs::create_dir_all(&data)?;
    fs::copy(original, data.join("original-app.asar"))?;
    let record = json!({
        "schemaVersion": 1,
        "target": root.to_string_lossy(),
        "version": "0.5.65",
        "patchVersion": "1.0.0",
        "status": "APPLIED",
        "compositionId": composition,
        "revisionId": revision_id,
        "revisionNumber": revision_number,
        "originalSha256": original_sha,
        "patchedSha256": result_sha,
        "backupId": format!("registered-{revision_id}-fixture"),
        "createdAt": "2026-12-02T00:00:00Z",
        "backupFile": null
    });
    fs::write(data.join("state.json"), serde_json::to_vec_pretty(&record)?)?;
    Ok(())
}

fn inspect_feature_selection(archive_path: &Path, set: PatchSet) -> Result<Value> {
    let archive = asar::Archive::open(archive_path)?;
    let app = String::from_utf8(archive.read("src/app.js")?)?;
    let html = String::from_utf8(archive.read("src/index.html")?)?;
    let integrated_files = [
        "electron/dino-work-db.cjs",
        "src/detail-playback-info.js",
        "src/dino-sqlite-sync.js",
        "src/integrated-search.css",
        "src/integrated-search.js",
        "src/patch03-bridge.js",
    ];
    let integrated_file_presence: Vec<bool> = integrated_files
        .iter()
        .map(|path| archive.read(path).is_ok())
        .collect();
    let integrated_selected = set.contains(PatchId::IntegratedSearchProviderSwitch);
    if integrated_file_presence
        .iter()
        .any(|present| *present != integrated_selected)
    {
        return Err(fail(format!(
            "01 files are incomplete or leaked into composition {}",
            set.id()
        )));
    }
    if integrated_selected {
        let helper = String::from_utf8(archive.read("src/detail-playback-info.js")?)?;
        let helper_position = html.find("detail-playback-info.js");
        let app_position = html.find("src=\"app.js\"");
        if !app.contains("providerResumeTransfer(currentPlaybackContext,context")
            || !app.contains("crossProviderResumePosition({positionSeconds:transfer.positionSeconds")
            || !app.contains("let pendingProviderResume = null;")
            || !helper.contains("function providerResumeTransfer")
            || helper_position.is_none()
            || app_position.is_none()
            || helper_position >= app_position
        {
            return Err(fail(
                "01 ASAR is missing the packaged provider-resume helper or its app.js connection",
            ));
        }
    }
    let adult_css = archive.read("src/adult-catalog.css").is_ok();
    let adult_nav = html.contains("data-view=\"adultCatalog\"");
    let adult_stylesheet = html.contains("adult-catalog.css");
    let adult_app = app.contains("adultCatalog");
    let fast = app.contains("updateFastHlsBuffer");
    let adult_selected = set.contains(PatchId::AdultOnlyTab);
    if adult_css != adult_selected
        || adult_nav != adult_selected
        || adult_stylesheet != adult_selected
        || adult_app != adult_selected
        || fast != set.contains(PatchId::DoubleSpeedBuffering)
    {
        return Err(fail(format!("ASAR feature content does not match {}", set.id())));
    }
    Ok(json!({
        "01IntegratedSearch": integrated_selected,
        "01ProviderResumeHelper": integrated_file_presence[1],
        "01Files": integrated_files.iter().zip(integrated_file_presence).collect::<std::collections::BTreeMap<_, _>>(),
        "02AdultOnlyTab": adult_selected,
        "02AdultCss": adult_css,
        "02AdultNav": adult_nav,
        "02AdultStylesheet": adult_stylesheet,
        "02AdultApp": adult_app,
        "03FastBuffer": fast
    }))
}

fn verify_applied(root: &Path, set: PatchSet, expected_original: &str) -> Result<Value> {
    let id = set.id();
    let fingerprint = patch_set::combination_capability(set)
        .fingerprint
        .ok_or_else(|| fail(format!("missing registered fingerprint for {id}")))?;
    if patch_set::combination_capability(set).manager_install != ManagerInstallSupport::Supported {
        return Err(fail(format!("{} is not manager-installable", id)));
    }
    let archive_path = root.join("resources/app.asar");
    let actual_sha = transaction::sha(&archive_path)?;
    if actual_sha != fingerprint.result_sha256 {
        return Err(fail(format!("{} result SHA-256 mismatch: {actual_sha}", id)));
    }
    let status = transaction::inspect(root);
    if status.status != "APPLIED" || status.composition_id.as_deref() != Some(id.as_str()) {
        return Err(fail(format!("{} status record mismatch: {}", id, status.reason)));
    }
    let state = read_state(root)?;
    if state["compositionId"] != id
        || state["originalSha256"] != expected_original
        || state["patchedSha256"] != fingerprint.result_sha256
    {
        return Err(fail(format!("{} applied state does not match the ASAR", id)));
    }
    let backup_path = backup_for(root, &state)?;
    let backup_sha = transaction::sha(&backup_path)?;
    if backup_sha != expected_original {
        return Err(fail(format!("{} original backup SHA-256 mismatch", id)));
    }
    let contents = inspect_feature_selection(&archive_path, set)?;
    Ok(json!({
        "compositionId": id,
        "status": status.status,
        "installedSha256": actual_sha,
        "backupSha256": backup_sha,
        "featureContent": contents
    }))
}

fn restore_and_verify(root: &Path, original_sha: &str) -> Result<Value> {
    let state = read_state(root)?;
    let backup_id = state["backupId"]
        .as_str()
        .ok_or_else(|| fail("applied state has no backup ID"))?;
    let backup_path = backup_for(root, &state)?;
    if transaction::sha(&backup_path)? != original_sha {
        return Err(fail("refusing restore because the original backup is not verified"));
    }
    let restored = transaction::restore(root, backup_id)?;
    let archive_sha = transaction::sha(&root.join("resources/app.asar"))?;
    let backup_sha = transaction::sha(&backup_path)?;
    if restored.status != "UNPATCHED" || archive_sha != original_sha || backup_sha != original_sha {
        return Err(fail(format!("restore verification failed: {}", restored.reason)));
    }
    if transaction::state_root(root)?.join("pending.json").exists()
        || root.join("resources/app.asar.dino-writing").exists()
        || root.join("resources/app.asar.dino-restore").exists()
    {
        return Err(fail("transaction left pending or staging files after restore"));
    }
    Ok(json!({
        "status": restored.status,
        "restoredSha256": archive_sha,
        "retainedBackupSha256": backup_sha
    }))
}

#[cfg(feature = "isolated-validation-candidates")]
fn verify_v067_candidate_applied(root: &Path, set: PatchSet, original_sha: &str) -> Result<Value> {
    let revision = patch_set::latest_installable_revision_for(
        set,
        patch_set::VERIFIED_APP_V067_VERSION,
        original_sha,
    )
    .ok_or_else(|| fail(format!("no exact isolated candidate registration for {}", set.id())))?;
    if revision.fingerprint.original_sha256 != original_sha {
        return Err(fail("candidate source fingerprint does not match the isolated original"));
    }
    let archive_path = root.join("resources/app.asar");
    let archive_sha = transaction::sha(&archive_path)?;
    if archive_sha != revision.fingerprint.result_sha256 {
        return Err(fail(format!("{} candidate output SHA mismatch", set.id())));
    }
    let status = transaction::inspect(root);
    if status.status != "APPLIED" || status.composition_id.as_deref() != Some(set.id().as_str()) {
        return Err(fail(format!("{} state/ledger inspect failed: {}", set.id(), status.reason)));
    }
    let state = read_state(root)?;
    if state["version"] != patch_set::VERIFIED_APP_V067_VERSION
        || state["compositionId"] != set.id()
        || state["originalSha256"] != original_sha
        || state["patchedSha256"] != revision.fingerprint.result_sha256
        || !state["revisionId"].as_str().is_some_and(|id| id.starts_with("structural-v1:"))
        || state["sourceGenerationSha256"] != original_sha
    {
        return Err(fail(format!("{} persisted structural install record does not match candidate", set.id())));
    }
    let backup_sha = transaction::sha(&backup_for(root, &state)?)?;
    if backup_sha != original_sha {
        return Err(fail(format!("{} retained backup SHA mismatch", set.id())));
    }
    let content = inspect_feature_selection(&archive_path, set)?;
    Ok(json!({
        "compositionId": set.id(),
        "revisionId": revision.id,
        "status": status.status,
        "installedSha256": archive_sha,
        "backupSha256": backup_sha,
        "featureContent": content
    }))
}

#[cfg(feature = "isolated-validation-candidates")]
#[test]
fn official_v067_isolated_candidates_apply_transition_and_restore_through_common_transaction(
) -> Result<()> {
    use std::ffi::OsString;

    struct RestoreEnv(Option<OsString>);
    impl Drop for RestoreEnv {
        fn drop(&mut self) {
            if let Some(value) = self.0.take() {
                std::env::set_var("APPDATA", value);
            } else {
                std::env::remove_var("APPDATA");
            }
        }
    }

    let repo = Path::new(env!("CARGO_MANIFEST_DIR"));
    if path_has_reparse_point(repo)? {
        return Err(fail("repository path contains a symlink or reparse point"));
    }
    let repo = repo.canonicalize()?;
    let project_root = repo.join("../../..").canonicalize()?;
    let evidence_root = repo.join("../../../validation-evidence").canonicalize()?;
    let requested_run_root = std::env::var_os("DINO_V067_VALIDATION_E2E_ROOT")
        .map(PathBuf::from)
        .ok_or_else(|| fail("DINO_V067_VALIDATION_E2E_ROOT is required"))?;
    if requested_run_root
        .components()
        .any(|component| matches!(component, Component::CurDir | Component::ParentDir))
    {
        return Err(fail("candidate E2E root cannot contain dot components"));
    }
    let requested_parent = requested_run_root
        .parent()
        .ok_or_else(|| fail("candidate test root has no parent"))?;
    if !requested_run_root.is_absolute() || path_has_reparse_point(requested_parent)? {
        return Err(fail(
            "candidate E2E root must use an absolute non-reparse parent",
        ));
    }
    let parent = requested_parent.canonicalize()?;
    if parent != evidence_root {
        return Err(fail(
            "candidate E2E root must be directly under the non-reparse validation-evidence directory",
        ));
    }
    let run_name = requested_run_root
        .file_name()
        .ok_or_else(|| fail("candidate E2E root must have one directory name"))?;
    let run_root = evidence_root.join(run_name);
    if fs::symlink_metadata(&run_root).is_ok() {
        return Err(fail(format!(
            "refusing to overwrite existing candidate E2E output {}",
            run_root.display()
        )));
    }
    fs::create_dir(&run_root)?;
    let run_root = run_root.canonicalize()?;

    let original = std::env::var_os("DINO_V067_VALIDATION_ORIGINAL_ASAR")
        .map(PathBuf::from)
        .ok_or_else(|| fail("DINO_V067_VALIDATION_ORIGINAL_ASAR is required"))?;
    require_regular_file(&original, None)?;
    asar::file_only(&original)?;
    let original_sha = transaction::sha(&original)?;
    if original_sha != patch_set::OFFICIAL_V067_SHA256 {
        return Err(fail(
            "isolated candidate source is not the pinned official v0.5.67 ASAR",
        ));
    }

    // Permit exact candidate receipts from separate existing preview directories.
    // This avoids copying 100+ MB ASARs solely to assemble a test matrix.
    let mut preview_receipts = serde_json::Map::new();
    for id in ["01", "02", "01+02"] {
        let override_name = match id {
            "01" => "DINO_V067_VALIDATION_PREVIEW_01",
            "02" => "DINO_V067_VALIDATION_PREVIEW_02",
            "01+02" => "DINO_V067_VALIDATION_PREVIEW_0102",
            _ => unreachable!(),
        };
        let approved_dir = approved_candidate_directory(&project_root, id)?;
        let requested_dir = std::env::var_os(override_name)
            .map(PathBuf::from)
            .unwrap_or_else(|| approved_dir.clone());
        if path_has_reparse_point(&requested_dir)? {
            return Err(fail(format!(
                "{id} preview path contains a symlink or reparse point"
            )));
        }
        let candidate_dir = requested_dir.canonicalize()?;
        let approved_dir = approved_dir.canonicalize()?;
        if candidate_dir != approved_dir {
            return Err(fail(format!(
                "{id} preview path is not the exact registered candidate directory"
            )));
        }
        let receipt_path = candidate_dir.join("receipt.json");
        let combined_path = candidate_dir.join("combined.asar");
        require_regular_file(&receipt_path, Some(&candidate_dir))?;
        require_regular_file(&combined_path, Some(&candidate_dir))?;
        let receipt: Value = serde_json::from_slice(&fs::read(&receipt_path)?)?;
        let set = PatchSet::parse_id(id).map_err(fail)?;
        let revision = patch_set::latest_installable_revision_for(
            set,
            patch_set::VERIFIED_APP_V067_VERSION,
            &original_sha,
        )
        .ok_or_else(|| fail(format!("candidate registration missing for {id}")))?;
        let generated_sha = transaction::sha(&combined_path)?;
        if receipt["installable"] != false
            || receipt["version"] != patch_set::VERIFIED_APP_V067_VERSION
            || receipt["compositionId"] != id
            || receipt["originalSha256"] != original_sha
            || receipt["combinedSha256"] != generated_sha
            || receipt["revision"]["registered"] != true
            || receipt["revision"]["classification"] != "REGISTERED_VERIFIED"
            || receipt["revision"]["legacyRevision"] != revision.id
            || revision.fingerprint.result_sha256 != generated_sha
            || !revision.installable
        {
            return Err(fail(format!(
                "{id} receipt, registration and generated ASAR do not agree"
            )));
        }
        let source_verification = crate::bundle_preview::verify_export(&candidate_dir)?;
        if source_verification["status"] != "PREVIEW_HASHES_MATCH"
            || source_verification["installable"] != false
            || source_verification["originalSha256"] != original_sha
            || source_verification["combinedSha256"] != generated_sha
        {
            return Err(fail(format!(
                "{id} generated ASAR does not match the current source composition"
            )));
        }
        preview_receipts.insert(
            id.to_owned(),
            json!({
                "receiptInstallable": receipt["installable"],
                "candidateRevision": revision.id,
                "resultSha256": generated_sha,
                "sourceAsarVerification": source_verification
            }),
        );
    }

    let appdata = run_root.join("isolated-profile/AppData/Roaming");
    fs::create_dir_all(&appdata)?;
    let _restore_env = RestoreEnv(std::env::var_os("APPDATA"));
    std::env::set_var("APPDATA", &appdata);
    let sentinel = appdata.join("DinoPatchManager/validation-sentinel.json");
    fs::create_dir_all(sentinel.parent().unwrap())?;
    fs::write(&sentinel, br#"{"isolated":true}"#)?;
    let sentinel_sha = transaction::sha(&sentinel)?;

    let transition = prepare_install(
        &run_root.join("transition-01-0102-02"),
        &original,
        &original_sha,
    )?;
    let mut transitions = Vec::new();
    let mut current = "NONE";
    for next in ["01", "01+02", "02"] {
        let set = PatchSet::parse_id(next).map_err(fail)?;
        let result = transaction::apply_selection(&transition, set, current == "NONE")
            .map_err(|error| fail(format!("candidate transition {current} -> {next}: {error}")))?;
        if result.status != "APPLIED" || result.composition_id.as_deref() != Some(next) {
            return Err(fail(format!(
                "candidate transition {current} -> {next} failed: {}",
                result.reason
            )));
        }
        let applied = verify_v067_candidate_applied(&transition, set, &original_sha)?;
        let repeated = transaction::apply_selection(&transition, set, true)?;
        if repeated.status != "ALREADY_APPLIED" {
            return Err(fail(format!("candidate {next} reapply was not idempotent")));
        }
        transitions.push(json!({
            "from": current,
            "to": next,
            "status": result.status,
            "state": applied,
            "repeat": repeated.status
        }));
        current = next;
    }
    let restored = restore_and_verify(&transition, &original_sha)?;

    // Verify the 02-only selection directly from the official source as well
    // as the combined -> 02 transition above.
    let standalone_02 = prepare_install(&run_root.join("standalone-02"), &original, &original_sha)?;
    let set02 = PatchSet::parse_id("02").map_err(fail)?;
    let applied02 = transaction::apply_selection(&standalone_02, set02, true)?;
    if applied02.status != "APPLIED" || applied02.composition_id.as_deref() != Some("02") {
        return Err(fail(format!(
            "standalone 02 candidate apply failed: {}",
            applied02.reason
        )));
    }
    let standalone_02_evidence =
        verify_v067_candidate_applied(&standalone_02, set02, &original_sha)?;
    let standalone_02_restore = restore_and_verify(&standalone_02, &original_sha)?;
    if transaction::sha(&sentinel)? != sentinel_sha {
        return Err(fail(
            "isolated user-profile sentinel changed during patch transitions",
        ));
    }

    fs::write(
        run_root.join("candidate-install-results.json"),
        serde_json::to_vec_pretty(&json!({
            "officialOriginalSha256": original_sha,
            "previewReceipts": preview_receipts,
            "transitions": transitions,
            "finalRestore": restored,
            "standalone02": {"applied": standalone_02_evidence, "restore": standalone_02_restore},
            "profileSentinelSha256": sentinel_sha,
            "actualLilacAnimeLaunched": false
        }))?,
    )?;
    Ok(())
}

#[cfg(feature = "isolated-validation-candidates")]
#[test]
fn recover_interrupted_v067_candidate_test_attempt_through_common_transaction() -> Result<()> {
    use std::ffi::OsString;

    struct RestoreEnv(Option<OsString>);
    impl Drop for RestoreEnv {
        fn drop(&mut self) {
            if let Some(value) = self.0.take() {
                std::env::set_var("APPDATA", value);
            } else {
                std::env::remove_var("APPDATA");
            }
        }
    }

    let repo = Path::new(env!("CARGO_MANIFEST_DIR"));
    let evidence_root = repo.join("../../../validation-evidence").canonicalize()?;
    let install = std::env::var_os("DINO_V067_VALIDATION_RECOVERY_INSTALL_ROOT")
        .map(PathBuf::from)
        .ok_or_else(|| fail("DINO_V067_VALIDATION_RECOVERY_INSTALL_ROOT is required"))?
        .canonicalize()?;
    if !install.starts_with(&evidence_root) {
        return Err(fail("recovery target must stay under validation-evidence"));
    }
    let appdata = std::env::var_os("DINO_V067_VALIDATION_RECOVERY_APPDATA")
        .map(PathBuf::from)
        .ok_or_else(|| fail("DINO_V067_VALIDATION_RECOVERY_APPDATA is required"))?
        .canonicalize()?;
    if !appdata.starts_with(&evidence_root) {
        return Err(fail("recovery profile must stay under validation-evidence"));
    }
    let _restore_env = RestoreEnv(std::env::var_os("APPDATA"));
    std::env::set_var("APPDATA", &appdata);

    let original_sha = patch_set::OFFICIAL_V067_SHA256;
    if transaction::sha(&install.join("resources/app.asar"))? == original_sha {
        return Err(fail(
            "recovery target is already restored; refusing a redundant transaction",
        ));
    }
    let state = read_state(&install)?;
    if state["status"] != "APPLIED"
        || state["compositionId"] != "01"
        || state["originalSha256"] != original_sha
    {
        return Err(fail(
            "interrupted validation state is not the expected verified 01 candidate",
        ));
    }
    let backup = backup_for(&install, &state)?;
    if transaction::sha(&backup)? != original_sha {
        return Err(fail(
            "recovery backup does not match the pinned official source",
        ));
    }

    let backup_id = state["backupId"]
        .as_str()
        .ok_or_else(|| fail("interrupted candidate state has no backup ID"))?;
    let restored = transaction::restore(&install, backup_id)?;
    let restored_sha = transaction::sha(&install.join("resources/app.asar"))?;
    if restored.status != "UNPATCHED"
        || restored_sha != original_sha
        || transaction::sha(&backup)? != original_sha
    {
        return Err(fail(format!(
            "isolated transaction recovery failed: {}",
            restored.reason
        )));
    }
    let final_state = read_state(&install)?;
    if final_state["status"] != "UNPATCHED" || final_state["originalSha256"] != original_sha {
        return Err(fail(
            "restored state record does not match the official source",
        ));
    }
    let report = json!({
        "status": "UNPATCHED",
        "restoredSha256": restored_sha,
        "retainedBackupSha256": transaction::sha(&backup)?,
        "recoveryPath": "common transaction::restore",
        "actualLilacAnimeLaunched": false
    });
    fs::write(
        install.join("recovery-results.json"),
        serde_json::to_vec_pretty(&report)?,
    )?;
    Ok(())
}

fn verify_korean_search_module(archive_path: &Path) -> Result<()> {
    let archive = asar::Archive::open(archive_path)?;
    let source = String::from_utf8(archive.read("electron/dino-korean-search.cjs")?)?;
    let integrated = String::from_utf8(archive.read("src/integrated-search.js")?)?;
    if !source.contains("catalogSearchIndexes")
        || !source.contains("const seen = new Set(), uniqueRows = []")
        || !source.contains("return uniqueRows.slice(0, maximum)")
    {
        return Err(fail("registered 01 output does not contain the indexed Korean search module"));
    }
    if !integrated.contains("const relevantRows = koreanQuery ? rows.filter(row => row._searchMatchRank > 0) : rows") {
        return Err(fail("registered 01 output does not filter unrelated provider rows for Korean queries"));
    }
    Ok(())
}

#[test]
#[ignore = "requires preserved official-source composition preview ASAR evidence"]
fn preserved_preview_asars_contain_only_the_selected_features() -> Result<()> {
    let repo = Path::new(env!("CARGO_MANIFEST_DIR"));
    let sets_root = repo.join(
        "../../../validation-evidence/beta9-composition-preview-20261122/sets",
    );
    for set in PatchSet::logical_combinations() {
        let id = set.id();
        let archive_path = sets_root.join(&id).join("combined.asar");
        let fingerprint = patch_set::combination_capability(set)
            .fingerprint
            .ok_or_else(|| fail(format!("missing registered fingerprint for {id}")))?;
        let actual_sha = transaction::sha(&archive_path)?;
        if actual_sha != fingerprint.result_sha256 {
            return Err(fail(format!("{id} preview SHA-256 does not match its fingerprint")));
        }
        inspect_feature_selection(&archive_path, set)?;
    }
    Ok(())
}

#[test]
#[ignore = "requires official v0.5.65 app.asar and isolated environment variables"]
fn seven_compositions_install_independently_and_follow_requested_transitions() -> Result<()> {
    let repo = Path::new(env!("CARGO_MANIFEST_DIR"));
    let evidence_root = std::env::var_os("DINO_BETA13_EVIDENCE_ROOT")
        .map(PathBuf::from)
        .unwrap_or_else(|| repo.join("../../../validation-evidence"))
        .canonicalize()?;
    let run_root = std::env::var_os("DINO_COMPOSITION_MATRIX_E2E_ROOT")
        .map(PathBuf::from)
        .ok_or_else(|| fail("DINO_COMPOSITION_MATRIX_E2E_ROOT is required"))?;
    let parent = run_root
        .parent()
        .ok_or_else(|| fail("test root must be a direct child of validation-evidence"))?
        .canonicalize()?;
    if parent != evidence_root || run_root.exists() {
        return Err(fail("test root must be new and directly under validation-evidence"));
    }
    fs::create_dir(&run_root)?;
    let run_root = run_root.canonicalize()?;
    if !run_root.starts_with(&evidence_root) {
        return Err(fail("test root escaped validation-evidence"));
    }

    let original = repo.join(
        "../../../validation-evidence/beta8-integration-final-20261118/combined-preview-r2/original.asar",
    );
    asar::file_only(&original)?;
    let original_sha = transaction::sha(&original)?;
    if original_sha != patch_set::OFFICIAL_V065_SHA256 {
        return Err(fail("official v0.5.65 source SHA-256 mismatch"));
    }
    let appdata = std::env::var_os("APPDATA")
        .map(PathBuf::from)
        .ok_or_else(|| fail("isolated APPDATA is required"))?
        .canonicalize()?;
    if !appdata.starts_with(&evidence_root) {
        return Err(fail("APPDATA must remain under validation-evidence"));
    }
    let sentinel = appdata.join("unrelated-settings-sentinel.json");
    fs::write(&sentinel, br#"{"isolated":"must remain unchanged"}"#)?;
    let sentinel_sha = transaction::sha(&sentinel)?;

    let mut independent_installs = Vec::new();
    for set in PatchSet::logical_combinations() {
        let id = set.id();
        let install_name = format!("independent-{}", id.replace('+', "-"));
        let install = prepare_install(&run_root.join(install_name), &original, &original_sha)?;
        let applied = transaction::apply_selection(&install, set, true)?;
        if applied.status != "APPLIED" || applied.composition_id.as_deref() != Some(id.as_str()) {
            return Err(fail(format!("independent {} install failed: {}", id, applied.reason)));
        }
        let applied_evidence = verify_applied(&install, set, &original_sha)?;
        let repeated = transaction::apply_selection(&install, set, true)?;
        if repeated.status != "ALREADY_APPLIED" {
            return Err(fail(format!("{} same-composition reapply was not idempotent", id)));
        }
        let restore_evidence = restore_and_verify(&install, &original_sha)?;
        independent_installs.push(json!({
            "compositionId": id,
            "install": applied_evidence,
            "sameSelection": repeated.status,
            "restore": restore_evidence
        }));
    }

    let transition_root = prepare_install(&run_root.join("transition-install"), &original, &original_sha)?;
    let first = PatchSet::parse_id("01").map_err(fail)?;
    let first_status = transaction::apply_selection(&transition_root, first, true)?;
    if first_status.status != "APPLIED" {
        return Err(fail(format!("transition baseline 01 install failed: {}", first_status.reason)));
    }
    verify_applied(&transition_root, first, &original_sha)?;

    let transition_targets = ["01+02", "01", "01+03", "02+03", "02", "01+02+03", "03"];
    let mut transitions = Vec::new();
    let mut current = "01".to_owned();
    for target_id in transition_targets {
        let target = PatchSet::parse_id(target_id).map_err(fail)?;
        let status = transaction::apply_selection(&transition_root, target, false)?;
        if status.status != "APPLIED" || status.composition_id.as_deref() != Some(target_id) {
            return Err(fail(format!("{} -> {} transition failed: {}", current, target_id, status.reason)));
        }
        let installed = verify_applied(&transition_root, target, &original_sha)?;
        transitions.push(json!({
            "from": current,
            "to": target_id,
            "status": status.status,
            "install": installed
        }));
        current = target_id.to_owned();
    }
    let final_restore = restore_and_verify(&transition_root, &original_sha)?;
    transitions.push(json!({
        "from": current,
        "to": "NONE",
        "status": final_restore["status"],
        "restore": final_restore
    }));

    let final_sentinel_sha = transaction::sha(&sentinel)?;
    if final_sentinel_sha != sentinel_sha {
        return Err(fail("isolated unrelated-data sentinel changed"));
    }
    let output = json!({
        "officialOriginalSha256": original_sha,
        "independentInstallFolders": independent_installs,
        "requestedTransitionSequence": transitions,
        "unrelatedIsolatedDataBeforeAndAfterSha256": sentinel_sha,
        "actualApplicationGuiLaunched": false,
        "applicationExecutableFixtureLaunched": false
    });
    fs::write(
        run_root.join("independent-composition-results.json"),
        serde_json::to_vec_pretty(&output)?,
    )?;
    Ok(())
}

#[test]
#[ignore = "requires preserved official/r1 ASARs and a new isolated APPDATA/evidence root"]
fn legacy_r1_records_transition_to_verified_r2_and_restore_the_official_source() -> Result<()> {
    use std::ffi::OsString;

    struct RestoreEnv(Option<OsString>);
    impl Drop for RestoreEnv {
        fn drop(&mut self) {
            if let Some(value) = self.0.take() {
                std::env::set_var("APPDATA", value);
            } else {
                std::env::remove_var("APPDATA");
            }
        }
    }

    let repo = Path::new(env!("CARGO_MANIFEST_DIR"));
    let evidence_root = repo.join("../../../validation-evidence").canonicalize()?;
    let run_root = std::env::var_os("DINO_R1_R2_E2E_ROOT")
        .map(PathBuf::from)
        .ok_or_else(|| fail("DINO_R1_R2_E2E_ROOT is required"))?;
    let parent = run_root
        .parent()
        .ok_or_else(|| fail("test root must be a direct child of validation-evidence"))?
        .canonicalize()?;
    if parent != evidence_root || run_root.exists() {
        return Err(fail("r1/r2 E2E root must be new and directly under validation-evidence"));
    }
    fs::create_dir(&run_root)?;
    let run_root = run_root.canonicalize()?;
    if !run_root.starts_with(&evidence_root) {
        return Err(fail("r1/r2 E2E root escaped validation-evidence"));
    }

    let original = repo.join(
        "../../../validation-evidence/beta8-integration-final-20261118/combined-preview-r2/original.asar",
    );
    let r1_archive = repo.join(
        "../../../validation-evidence/beta9-composition-preview-20261122/sets/01+02+03/combined.asar",
    );
    let original_sha = patch_set::OFFICIAL_V065_SHA256;
    let r1_sha = patch_set::PATCH_01_02_03_V065_R1_SHA256;
    let r2_sha = patch_set::PATCH_01_02_03_V065_R2_SHA256;
    if transaction::sha(&original)? != original_sha || transaction::sha(&r1_archive)? != r1_sha {
        return Err(fail("preserved official/r1 archive does not match the pinned fingerprints"));
    }

    let appdata = run_root.join("isolated-appdata");
    fs::create_dir(&appdata)?;
    let sentinel = appdata.join("unrelated-settings-sentinel.json");
    fs::write(&sentinel, br#"{"mustRemain":"unchanged"}"#)?;
    let sentinel_sha = transaction::sha(&sentinel)?;
    let _restore_env = RestoreEnv(std::env::var_os("APPDATA"));
    std::env::set_var("APPDATA", &appdata);

    let install = prepare_install(&run_root.join("legacy-r1-install"), &original, original_sha)?;
    seed_legacy_r1_record(
        &install,
        "01+02+03",
        &original,
        &r1_archive,
        original_sha,
        r1_sha,
    )?;

    let old = transaction::inspect(&install);
    if old.status != "REVISION_UPDATE_AVAILABLE"
        || old.composition_id.as_deref() != Some("01+02+03")
        || old.revision_id.as_deref() != Some("r1")
    {
        return Err(fail(format!("legacy r1 state was not recognized: {}", old.reason)));
    }
    let deferred = transaction::apply_selection(
        &install,
        PatchSet::parse_id("01+02+03").map_err(fail)?,
        false,
    )?;
    if deferred.status != "REVISION_UPDATE_AVAILABLE"
        || transaction::sha(&install.join("resources/app.asar"))? != r1_sha
    {
        return Err(fail("automatic path replaced an r1 file instead of waiting for explicit confirmation"));
    }

    let same = PatchSet::parse_id("01+02+03").map_err(fail)?;
    let upgraded = transaction::apply_selection(&install, same, true)?;
    if upgraded.status != "APPLIED" || transaction::sha(&install.join("resources/app.asar"))? != r2_sha {
        return Err(fail(format!("legacy r1 -> same-set r2 transition failed: {}", upgraded.reason)));
    }
    let state = read_state(&install)?;
    if state["revisionId"] != "r2" || state["revisionNumber"] != 2
        || transaction::sha(&backup_for(&install, &state)?)? != original_sha
    {
        return Err(fail("same-set r2 state or retained original backup does not match"));
    }
    let same_again = transaction::apply_selection(&install, same, true)?;
    if same_again.status != "ALREADY_APPLIED" {
        return Err(fail("same r2 selection was not idempotent"));
    }

    let mut transitions = vec![json!({"from":"01+02+03:r1","to":"01+02+03:r2","status":"APPLIED","sha256":r2_sha})];
    for target_id in ["01+02", "02+03", "02"] {
        let target = PatchSet::parse_id(target_id).map_err(fail)?;
        let result = transaction::apply_selection(&install, target, true)?;
        let expected = patch_set::combination_capability(target)
            .fingerprint
            .ok_or_else(|| fail(format!("no registered r2 output for {target_id}")))?;
        if result.status != "APPLIED"
            || transaction::sha(&install.join("resources/app.asar"))? != expected.result_sha256
        {
            return Err(fail(format!("r2 composition transition to {target_id} failed: {}", result.reason)));
        }
        let state = read_state(&install)?;
        if state["revisionId"] != "r2" || transaction::sha(&backup_for(&install, &state)?)? != original_sha {
            return Err(fail(format!("r2 state or original backup did not survive transition to {target_id}")));
        }
        verify_applied(&install, target, original_sha)?;
        transitions.push(json!({"from":"previous-r2","to":target_id,"status":result.status,"sha256":expected.result_sha256}));
    }

    let final_state = read_state(&install)?;
    let backup_id = final_state["backupId"].as_str().ok_or_else(|| fail("r2 backup id missing"))?;
    let restored = transaction::restore(&install, backup_id)?;
    if restored.status != "UNPATCHED"
        || transaction::sha(&install.join("resources/app.asar"))? != original_sha
        || transaction::sha(&backup_for(&install, &final_state)?)? != original_sha
    {
        return Err(fail(format!("r2 uninstall did not restore the official source: {}", restored.reason)));
    }
    let history_count = fs::read_dir(transaction::state_root(&install)?)?
        .filter_map(std::result::Result::ok)
        .filter(|entry| entry.file_name().to_string_lossy().starts_with("state-history-"))
        .count();
    if history_count < 1 || transaction::sha(&sentinel)? != sentinel_sha {
        return Err(fail("r1 history or unrelated isolated settings were not preserved"));
    }

    let report = json!({
        "scenario":"legacy r1 -> r2 revision update, r2 cross-composition transitions, official restore",
        "sourceSha256":original_sha,
        "legacyR1Sha256":r1_sha,
        "r2Sha256":r2_sha,
        "legacyStatus":old.status,
        "automaticUpdate":"DEFERRED",
        "sameCompositionR2":upgraded.status,
        "sameRevisionReapply":same_again.status,
        "transitions":transitions,
        "restoredSha256":original_sha,
        "stateHistoryCount":history_count,
        "isolatedSentinelSha256":sentinel_sha,
        "applicationExecutableFixtureLaunched":false
    });
    fs::write(
        run_root.join("r1-r2-transition-results.json"),
        serde_json::to_vec_pretty(&report)?,
    )?;
    Ok(())
}

#[test]
#[ignore = "requires preserved official/revision ASARs and a new isolated APPDATA/evidence root"]
fn patch01_r2_and_0102_r5_upgrade_to_bridge_revisions_and_restore() -> Result<()> {
    use std::ffi::OsString;

    struct RestoreEnv(Option<OsString>);
    impl Drop for RestoreEnv {
        fn drop(&mut self) {
            if let Some(value) = self.0.take() {
                std::env::set_var("APPDATA", value);
            } else {
                std::env::remove_var("APPDATA");
            }
        }
    }

    let repo = Path::new(env!("CARGO_MANIFEST_DIR"));
    let evidence_root = repo.join("../../../validation-evidence").canonicalize()?;
    let run_root = std::env::var_os("DINO_PATCH01_BRIDGE_E2E_ROOT")
        .map(PathBuf::from)
        .ok_or_else(|| fail("DINO_PATCH01_BRIDGE_E2E_ROOT is required"))?;
    let parent = run_root
        .parent()
        .ok_or_else(|| fail("test root must be a direct child of validation-evidence"))?
        .canonicalize()?;
    if parent != evidence_root || run_root.exists() {
        return Err(fail("Patch 01 bridge E2E root must be new and directly under validation-evidence"));
    }
    fs::create_dir(&run_root)?;
    let run_root = run_root.canonicalize()?;
    if !run_root.starts_with(&evidence_root) {
        return Err(fail("Patch 01 bridge E2E root escaped validation-evidence"));
    }

    let original = repo.join(
        "../../../validation-evidence/beta10-adult-catalog-revision-20261129/set-01-02/original.asar",
    );
    let old_01 = repo.join(
        "../../../validation-evidence/beta10-remaining-core-20261128/patch01-revision-r4/set-01-r4-verified/combined.asar",
    );
    let old_0102 = repo.join(
        "../../../validation-evidence/beta10-adult-catalog-revision-20261129/set-01-02/combined.asar",
    );
    let original_sha = patch_set::OFFICIAL_V065_SHA256;
    let old_01_sha = patch_set::PATCH_01_V065_R2_SHA256;
    let old_0102_sha = patch_set::PATCH_01_02_V065_R5_SHA256;
    if transaction::sha(&original)? != original_sha
        || transaction::sha(&old_01)? != old_01_sha
        || transaction::sha(&old_0102)? != old_0102_sha
    {
        return Err(fail("preserved official/r2/r5 ASAR fixture does not match pinned fingerprints"));
    }

    let appdata = run_root.join("isolated-appdata");
    fs::create_dir(&appdata)?;
    let sentinel = appdata.join("unrelated-settings-sentinel.json");
    fs::write(&sentinel, br#"{"mustRemain":"unchanged"}"#)?;
    let sentinel_sha = transaction::sha(&sentinel)?;
    let _restore_env = RestoreEnv(std::env::var_os("APPDATA"));
    std::env::set_var("APPDATA", &appdata);

    let set01 = PatchSet::parse_id("01").map_err(fail)?;
    let install01 = prepare_install(&run_root.join("r2-to-r3-install"), &original, original_sha)?;
    seed_registered_record(
        &install01,
        "01",
        "r2",
        2,
        &original,
        &old_01,
        original_sha,
        old_01_sha,
    )?;
    let before01 = transaction::inspect(&install01);
    if before01.status != "REVISION_UPDATE_AVAILABLE" || before01.revision_id.as_deref() != Some("r2") {
        return Err(fail(format!("existing 01 r2 was not recognized: {}", before01.reason)));
    }
    let upgraded01 = transaction::apply_selection(&install01, set01, true)?;
    if upgraded01.status != "APPLIED"
        || transaction::sha(&install01.join("resources/app.asar"))? != patch_set::PATCH_01_V065_R3_SHA256
    {
        return Err(fail(format!("01 r2 -> r3 transition failed: {}", upgraded01.reason)));
    }
    let installed01 = verify_applied(&install01, set01, original_sha)?;
    let repeated01 = transaction::apply_selection(&install01, set01, true)?;
    if repeated01.status != "ALREADY_APPLIED" {
        return Err(fail("01 r3 reapply was not idempotent"));
    }
    let restored01 = restore_and_verify(&install01, original_sha)?;

    let set0102 = PatchSet::parse_id("01+02").map_err(fail)?;
    let install0102 = prepare_install(&run_root.join("r5-to-r6-install"), &original, original_sha)?;
    seed_registered_record(
        &install0102,
        "01+02",
        "r5",
        5,
        &original,
        &old_0102,
        original_sha,
        old_0102_sha,
    )?;
    let before0102 = transaction::inspect(&install0102);
    if before0102.status != "REVISION_UPDATE_AVAILABLE" || before0102.revision_id.as_deref() != Some("r5") {
        return Err(fail(format!("existing 01+02 r5 was not recognized: {}", before0102.reason)));
    }
    let upgraded0102 = transaction::apply_selection(&install0102, set0102, true)?;
    if upgraded0102.status != "APPLIED"
        || transaction::sha(&install0102.join("resources/app.asar"))? != patch_set::PATCH_01_02_V065_R6_SHA256
    {
        return Err(fail(format!("01+02 r5 -> r6 transition failed: {}", upgraded0102.reason)));
    }
    let installed0102 = verify_applied(&install0102, set0102, original_sha)?;

    let transitioned01 = transaction::apply_selection(&install0102, set01, true)?;
    if transitioned01.status != "APPLIED" {
        return Err(fail(format!("01+02 r6 -> 01 r3 transition failed: {}", transitioned01.reason)));
    }
    let transitioned01_evidence = verify_applied(&install0102, set01, original_sha)?;
    let set02 = PatchSet::parse_id("02").map_err(fail)?;
    let transitioned02 = transaction::apply_selection(&install0102, set02, true)?;
    if transitioned02.status != "APPLIED" {
        return Err(fail(format!("01 r3 -> 02 r4 transition failed: {}", transitioned02.reason)));
    }
    let transitioned02_evidence = verify_applied(&install0102, set02, original_sha)?;
    let restored0102 = restore_and_verify(&install0102, original_sha)?;

    let final_sentinel_sha = transaction::sha(&sentinel)?;
    if final_sentinel_sha != sentinel_sha {
        return Err(fail("isolated unrelated-data sentinel changed"));
    }
    let history_count = fs::read_dir(transaction::state_root(&install0102)?)?
        .filter_map(std::result::Result::ok)
        .filter(|entry| entry.file_name().to_string_lossy().starts_with("state-history-"))
        .count();
    if history_count < 2 {
        return Err(fail("expected prior composition states were not retained"));
    }

    let report = json!({
        "scenario": "01 r2 -> r3 and 01+02 r5 -> r6 -> 01 r3 -> 02 r4 -> official restore",
        "officialOriginalSha256": original_sha,
        "existing01R2Sha256": old_01_sha,
        "new01R3Sha256": patch_set::PATCH_01_V065_R3_SHA256,
        "existing0102R5Sha256": old_0102_sha,
        "new0102R6Sha256": patch_set::PATCH_01_02_V065_R6_SHA256,
        "01": {"oldStatus": before01.status, "upgrade": upgraded01.status, "installed": installed01, "sameSelection": repeated01.status, "restore": restored01},
        "01+02": {"oldStatus": before0102.status, "upgrade": upgraded0102.status, "installed": installed0102},
        "transitions": [transitioned01_evidence, transitioned02_evidence],
        "finalOfficialRestore": restored0102,
        "crossCompositionStateHistoryCount": history_count,
        "restoredSha256": original_sha,
        "isolatedSentinelSha256": sentinel_sha,
        "applicationExecutableFixtureLaunched": false
    });
    fs::write(
        run_root.join("patch01-bridge-revision-results.json"),
        serde_json::to_vec_pretty(&report)?,
    )?;
    Ok(())
}

#[test]
#[ignore = "requires preserved official and prior-revision ASARs plus newly exported Beta 13 previews"]
fn beta13_02_r4_and_0102_r6_upgrade_to_current_revisions_and_restore() -> Result<()> {
    use std::ffi::OsString;

    struct RestoreEnv(Option<OsString>);
    impl Drop for RestoreEnv {
        fn drop(&mut self) {
            if let Some(value) = self.0.take() {
                std::env::set_var("APPDATA", value);
            } else {
                std::env::remove_var("APPDATA");
            }
        }
    }

    let repo = Path::new(env!("CARGO_MANIFEST_DIR"));
    let evidence_root = repo.join("../../../validation-evidence").canonicalize()?;
    let run_root = std::env::var_os("DINO_BETA13_REVISION_E2E_ROOT")
        .map(PathBuf::from)
        .ok_or_else(|| fail("DINO_BETA13_REVISION_E2E_ROOT is required"))?;
    let parent = run_root
        .parent()
        .ok_or_else(|| fail("test root must be a direct child of validation-evidence"))?
        .canonicalize()?;
    if parent != evidence_root || run_root.exists() {
        return Err(fail("Beta 13 revision E2E root must be new and directly under validation-evidence"));
    }
    fs::create_dir(&run_root)?;
    let run_root = run_root.canonicalize()?;
    if !run_root.starts_with(&evidence_root) {
        return Err(fail("Beta 13 revision E2E root escaped validation-evidence"));
    }

    let original = evidence_root.join("beta13-final-20261202/probe/LilacAnime/resources/app.asar");
    let old_02 = evidence_root.join(
        "beta13-integrated-search-bridge-fix-20261202/set-02-control-preview/combined.asar",
    );
    let old_0102 = evidence_root.join(
        "beta13-integrated-search-bridge-fix-20261202/set-01-02-r6-preview/combined.asar",
    );
    let new_02 = std::env::var_os("DINO_BETA13_02_R5_ASAR")
        .map(PathBuf::from)
        .ok_or_else(|| fail("DINO_BETA13_02_R5_ASAR is required"))?;
    let new_0102 = std::env::var_os("DINO_BETA13_0102_R7_ASAR")
        .map(PathBuf::from)
        .ok_or_else(|| fail("DINO_BETA13_0102_R7_ASAR is required"))?;
    let original_sha = patch_set::OFFICIAL_V065_SHA256;
    let old_02_sha = patch_set::PATCH_02_V065_R4_SHA256;
    let old_0102_sha = patch_set::PATCH_01_02_V065_R6_SHA256;
    let new_02_sha = patch_set::PATCH_02_V065_R5_SHA256;
    let new_0102_sha = patch_set::PATCH_01_02_V065_R7_SHA256;
    if transaction::sha(&original)? != original_sha
        || transaction::sha(&old_02)? != old_02_sha
        || transaction::sha(&old_0102)? != old_0102_sha
        || transaction::sha(&new_02)? != new_02_sha
        || transaction::sha(&new_0102)? != new_0102_sha
    {
        return Err(fail("official or registered revision ASAR fixture does not match the pinned fingerprints"));
    }

    let appdata = run_root.join("isolated-appdata");
    fs::create_dir(&appdata)?;
    let sentinel = appdata.join("unrelated-settings-sentinel.json");
    fs::write(&sentinel, br#"{"mustRemain":"unchanged"}"#)?;
    let sentinel_sha = transaction::sha(&sentinel)?;
    let _restore_env = RestoreEnv(std::env::var_os("APPDATA"));
    std::env::set_var("APPDATA", &appdata);

    let set02 = PatchSet::parse_id("02").map_err(fail)?;
    let install02 = prepare_install(&run_root.join("02-r4-to-r5-install"), &original, original_sha)?;
    seed_registered_record(&install02, "02", "r4", 4, &original, &old_02, original_sha, old_02_sha)?;
    let before02 = transaction::inspect(&install02);
    if before02.status != "REVISION_UPDATE_AVAILABLE" || before02.revision_id.as_deref() != Some("r4") {
        return Err(fail(format!("existing 02 r4 was not recognized: {}", before02.reason)));
    }
    let upgraded02 = transaction::apply_selection(&install02, set02, true)?;
    if upgraded02.status != "APPLIED"
        || transaction::sha(&install02.join("resources/app.asar"))? != new_02_sha
    {
        return Err(fail(format!("02 r4 -> r5 transition failed: {}", upgraded02.reason)));
    }
    let installed02 = verify_applied(&install02, set02, original_sha)?;
    let state02 = read_state(&install02)?;
    if state02["revisionId"] != "r5" || state02["revisionNumber"] != 5 {
        return Err(fail("02 r5 install record does not match the new registered revision"));
    }
    let repeated02 = transaction::apply_selection(&install02, set02, true)?;
    if repeated02.status != "ALREADY_APPLIED" {
        return Err(fail("02 r5 reapply was not idempotent"));
    }
    let restored02 = restore_and_verify(&install02, original_sha)?;

    let set0102 = PatchSet::parse_id("01+02").map_err(fail)?;
    let install0102 = prepare_install(&run_root.join("0102-r6-to-r7-install"), &original, original_sha)?;
    seed_registered_record(
        &install0102,
        "01+02",
        "r6",
        6,
        &original,
        &old_0102,
        original_sha,
        old_0102_sha,
    )?;
    let before0102 = transaction::inspect(&install0102);
    if before0102.status != "REVISION_UPDATE_AVAILABLE" || before0102.revision_id.as_deref() != Some("r6") {
        return Err(fail(format!("existing 01+02 r6 was not recognized: {}", before0102.reason)));
    }
    let upgraded0102 = transaction::apply_selection(&install0102, set0102, true)?;
    if upgraded0102.status != "APPLIED"
        || transaction::sha(&install0102.join("resources/app.asar"))? != new_0102_sha
    {
        return Err(fail(format!("01+02 r6 -> r7 transition failed: {}", upgraded0102.reason)));
    }
    let installed0102 = verify_applied(&install0102, set0102, original_sha)?;
    let state0102 = read_state(&install0102)?;
    if state0102["revisionId"] != "r7" || state0102["revisionNumber"] != 7 {
        return Err(fail("01+02 r7 install record does not match the new registered revision"));
    }
    let repeated0102 = transaction::apply_selection(&install0102, set0102, true)?;
    if repeated0102.status != "ALREADY_APPLIED" {
        return Err(fail("01+02 r7 reapply was not idempotent"));
    }

    let set01 = PatchSet::parse_id("01").map_err(fail)?;
    let transitioned01 = transaction::apply_selection(&install0102, set01, true)?;
    if transitioned01.status != "APPLIED"
        || transaction::sha(&install0102.join("resources/app.asar"))? != patch_set::PATCH_01_V065_R3_SHA256
    {
        return Err(fail(format!("01+02 r7 -> 01 r3 transition failed: {}", transitioned01.reason)));
    }
    let installed01 = verify_applied(&install0102, set01, original_sha)?;
    let restored0102 = restore_and_verify(&install0102, original_sha)?;

    if transaction::sha(&sentinel)? != sentinel_sha {
        return Err(fail("isolated unrelated-data sentinel changed"));
    }
    let report = json!({
        "scenario": "existing 02 r4 -> Beta 13 r5 and 01+02 r6 -> Beta 13 r7 -> 01 r3 -> official restore",
        "officialOriginalSha256": original_sha,
        "old02R4Sha256": old_02_sha,
        "new02R5Sha256": new_02_sha,
        "old0102R6Sha256": old_0102_sha,
        "new0102R7Sha256": new_0102_sha,
        "02": {"oldStatus": before02.status, "upgrade": upgraded02.status, "installed": installed02, "sameSelection": repeated02.status, "restore": restored02},
        "01+02": {"oldStatus": before0102.status, "upgrade": upgraded0102.status, "installed": installed0102, "sameSelection": repeated0102.status},
        "crossComposition01": installed01,
        "restoreAfterCrossComposition": restored0102,
        "isolatedSentinelSha256": sentinel_sha,
        "applicationExecutableFixtureLaunched": false
    });
    fs::write(
        run_root.join("beta13-revision-transition-results.json"),
        serde_json::to_vec_pretty(&report)?,
    )?;
    Ok(())
}

#[test]
#[ignore = "requires an explicitly provisioned evidence directory and copies registered ASAR fixtures"]
fn beta17_patch_revisions_install_transition_and_restore() -> Result<()> {
    use std::ffi::OsString;

    struct RestoreEnv(Option<OsString>);
    impl Drop for RestoreEnv {
        fn drop(&mut self) {
            if let Some(value) = self.0.take() {
                std::env::set_var("APPDATA", value);
            } else {
                std::env::remove_var("APPDATA");
            }
        }
    }

    let repo = Path::new(env!("CARGO_MANIFEST_DIR"));
    let evidence_root = repo.join("../../../validation-evidence").canonicalize()?;
    let run_root = std::env::var_os("DINO_BETA17_REVISION_E2E_ROOT")
        .map(PathBuf::from)
        .ok_or_else(|| fail("DINO_BETA17_REVISION_E2E_ROOT is required"))?;
    let parent = run_root
        .parent()
        .ok_or_else(|| fail("test root must be a direct child of validation-evidence"))?
        .canonicalize()?;
    if parent != evidence_root || run_root.exists() {
        return Err(fail("Beta 17 revision E2E root must be new and directly under validation-evidence"));
    }
    fs::create_dir(&run_root)?;
    let run_root = run_root.canonicalize()?;
    if !run_root.starts_with(&evidence_root) {
        return Err(fail("Beta 17 revision E2E root escaped validation-evidence"));
    }

    let original = repo.join(
        "../../../validation-evidence/beta17-final-20261204/generated-previews/01/original.asar",
    );
    let old_01_r4 = repo.join(
        "../../../validation-evidence/beta15-final-20261203/publication-asar-check-r2/01/combined.asar",
    );
    let old_0102_r10 = repo.join(
        "../../../validation-evidence/beta16-patch01-episode-safety-20261204/release-preview-r10-01-02/combined.asar",
    );
    let original_sha = patch_set::OFFICIAL_V065_SHA256;
    let old_01_sha = patch_set::PATCH_01_V065_R4_SHA256;
    let old_0102_sha = patch_set::PATCH_01_02_V065_R10_SHA256;
    if transaction::sha(&original)? != original_sha
        || transaction::sha(&old_01_r4)? != old_01_sha
        || transaction::sha(&old_0102_r10)? != old_0102_sha
    {
        return Err(fail("official source or Beta 16 revision fixture does not match its pinned fingerprint"));
    }

    let appdata = run_root.join("isolated-appdata");
    fs::create_dir(&appdata)?;
    let sentinel = appdata.join("unrelated-settings-sentinel.json");
    fs::write(&sentinel, br#"{"mustRemain":"unchanged"}"#)?;
    let sentinel_sha = transaction::sha(&sentinel)?;
    let _restore_env = RestoreEnv(std::env::var_os("APPDATA"));
    std::env::set_var("APPDATA", &appdata);

    let set01 = PatchSet::parse_id("01").map_err(fail)?;
    let install01 = prepare_install(&run_root.join("01-r4-to-r5-install"), &original, original_sha)?;
    seed_registered_record(
        &install01,
        "01",
        "r4",
        4,
        &original,
        &old_01_r4,
        original_sha,
        old_01_sha,
    )?;
    let before01 = transaction::inspect(&install01);
    if before01.status != "REVISION_UPDATE_AVAILABLE" || before01.revision_id.as_deref() != Some("r4") {
        return Err(fail(format!("existing 01 r4 was not recognized: {}", before01.reason)));
    }
    let upgraded01 = transaction::apply_selection(&install01, set01, true)?;
    if upgraded01.status != "APPLIED"
        || transaction::sha(&install01.join("resources/app.asar"))? != patch_set::PATCH_01_V065_R5_SHA256
    {
        return Err(fail(format!("01 r4 -> r5 transition failed: {}", upgraded01.reason)));
    }
    let installed01 = verify_applied(&install01, set01, original_sha)?;
    let state01 = read_state(&install01)?;
    if state01["revisionId"] != "r5" || state01["revisionNumber"] != 5 {
        return Err(fail("01 r5 install record does not match the registered revision"));
    }
    let repeated01 = transaction::apply_selection(&install01, set01, true)?;
    if repeated01.status != "ALREADY_APPLIED" {
        return Err(fail("01 r5 reapply was not idempotent"));
    }
    let restored01 = restore_and_verify(&install01, original_sha)?;

    let set0102 = PatchSet::parse_id("01+02").map_err(fail)?;
    let install0102 = prepare_install(&run_root.join("0102-r11-fresh-install"), &original, original_sha)?;
    let applied0102 = transaction::apply_selection(&install0102, set0102, true)?;
    if applied0102.status != "APPLIED"
        || transaction::sha(&install0102.join("resources/app.asar"))? != patch_set::PATCH_01_02_V065_R11_SHA256
    {
        return Err(fail(format!("fresh 01+02 r11 install failed: {}", applied0102.reason)));
    }
    let installed0102 = verify_applied(&install0102, set0102, original_sha)?;
    let state0102 = read_state(&install0102)?;
    if state0102["revisionId"] != "r11" || state0102["revisionNumber"] != 11 {
        return Err(fail("01+02 r11 install record does not match the registered revision"));
    }
    let repeated0102 = transaction::apply_selection(&install0102, set0102, true)?;
    if repeated0102.status != "ALREADY_APPLIED" {
        return Err(fail("01+02 r11 reapply was not idempotent"));
    }

    let install0102_r10 = prepare_install(&run_root.join("0102-r10-to-r11-install"), &original, original_sha)?;
    seed_registered_record(
        &install0102_r10,
        "01+02",
        "r10",
        10,
        &original,
        &old_0102_r10,
        original_sha,
        old_0102_sha,
    )?;
    let before0102_r10 = transaction::inspect(&install0102_r10);
    if before0102_r10.status != "REVISION_UPDATE_AVAILABLE"
        || before0102_r10.revision_id.as_deref() != Some("r10")
    {
        return Err(fail(format!("existing 01+02 r10 was not recognized: {}", before0102_r10.reason)));
    }
    let upgraded0102_r11 = transaction::apply_selection(&install0102_r10, set0102, true)?;
    if upgraded0102_r11.status != "APPLIED"
        || transaction::sha(&install0102_r10.join("resources/app.asar"))?
            != patch_set::PATCH_01_02_V065_R11_SHA256
    {
        return Err(fail(format!("01+02 r10 -> r11 transition failed: {}", upgraded0102_r11.reason)));
    }
    let installed0102_r11 = verify_applied(&install0102_r10, set0102, original_sha)?;
    let repeated0102_r11 = transaction::apply_selection(&install0102_r10, set0102, true)?;
    if repeated0102_r11.status != "ALREADY_APPLIED" {
        return Err(fail("upgraded 01+02 r11 reapply was not idempotent"));
    }
    let restored0102_r10 = restore_and_verify(&install0102_r10, original_sha)?;

    let transitioned01 = transaction::apply_selection(&install0102, set01, true)?;
    if transitioned01.status != "APPLIED"
        || transaction::sha(&install0102.join("resources/app.asar"))? != patch_set::PATCH_01_V065_R5_SHA256
    {
        return Err(fail(format!("01+02 r11 -> 01 r5 transition failed: {}", transitioned01.reason)));
    }
    let transitioned01 = verify_applied(&install0102, set01, original_sha)?;
    let restored0102 = restore_and_verify(&install0102, original_sha)?;

    if transaction::sha(&sentinel)? != sentinel_sha {
        return Err(fail("isolated unrelated-data sentinel changed"));
    }
    let report = json!({
        "officialOriginalSha256": original_sha,
        "previous01R4Sha256": old_01_sha,
        "previous0102R10Sha256": old_0102_sha,
        "new01R5Sha256": patch_set::PATCH_01_V065_R5_SHA256,
        "new0102R11Sha256": patch_set::PATCH_01_02_V065_R11_SHA256,
        "01": {
            "oldStatus": before01.status,
            "upgrade": upgraded01.status,
            "installed": installed01,
            "sameSelection": repeated01.status,
            "restore": restored01
        },
        "01+02": {
            "installed": installed0102,
            "sameSelection": repeated0102.status,
            "transitionTo01": transitioned01,
            "restore": restored0102
        },
        "01+02 r10 upgrade": {
            "oldStatus": before0102_r10.status,
            "upgrade": upgraded0102_r11.status,
            "installed": installed0102_r11,
            "sameSelection": repeated0102_r11.status,
            "restore": restored0102_r10
        },
        "isolatedSentinelSha256": sentinel_sha,
        "applicationExecutableFixtureLaunched": false
    });
    fs::write(
        run_root.join("beta17-patch-revision-results.json"),
        serde_json::to_vec_pretty(&report)?,
    )?;
    Ok(())
}

#[test]
#[ignore = "requires the official source, registered r9/r16 fixtures and a new isolated APPDATA/evidence root"]
fn korean_search_r10_r17_upgrade_and_restore() -> Result<()> {
    use std::ffi::OsString;

    struct RestoreEnv(Option<OsString>);
    impl Drop for RestoreEnv {
        fn drop(&mut self) {
            if let Some(value) = self.0.take() {
                std::env::set_var("APPDATA", value);
            } else {
                std::env::remove_var("APPDATA");
            }
        }
    }

    let repo = Path::new(env!("CARGO_MANIFEST_DIR"));
    let evidence_root = repo.join("../../../validation-evidence").canonicalize()?;
    let run_root = std::env::var_os("DINO_KOREAN_SEARCH_REVISION_E2E_ROOT")
        .map(PathBuf::from)
        .ok_or_else(|| fail("DINO_KOREAN_SEARCH_REVISION_E2E_ROOT is required"))?;
    let parent = run_root
        .parent()
        .ok_or_else(|| fail("test root must be a direct child of validation-evidence"))?
        .canonicalize()?;
    if parent != evidence_root || run_root.exists() {
        return Err(fail("Korean search revision E2E root must be new and directly under validation-evidence"));
    }
    fs::create_dir(&run_root)?;
    let run_root = run_root.canonicalize()?;
    if !run_root.starts_with(&evidence_root) {
        return Err(fail("Korean search revision E2E root escaped validation-evidence"));
    }

    let original = repo.join("../../../validation-evidence/current/01+02/original.asar");
    let old_01_r9 = repo.join("../../../validation-evidence/korean-search-r9-r16-20261208/01-r9/combined.asar");
    let old_0102_r16 = repo.join("../../../validation-evidence/korean-search-r9-r16-20261208/01-02-r16/combined.asar");
    let original_sha = patch_set::OFFICIAL_V065_SHA256;
    let old_01_sha = patch_set::PATCH_01_V065_R9_SHA256;
    let old_0102_sha = patch_set::PATCH_01_02_V065_R16_SHA256;
    if transaction::sha(&original)? != original_sha
        || transaction::sha(&old_01_r9)? != old_01_sha
        || transaction::sha(&old_0102_r16)? != old_0102_sha
    {
        return Err(fail("official source or registered r9/r16 fixture does not match its pinned fingerprint"));
    }

    let appdata = run_root.join("isolated-appdata");
    fs::create_dir(&appdata)?;
    let sentinel = appdata.join("unrelated-settings-sentinel.json");
    fs::write(&sentinel, br#"{"mustRemain":"unchanged"}"#)?;
    let sentinel_sha = transaction::sha(&sentinel)?;
    let _restore_env = RestoreEnv(std::env::var_os("APPDATA"));
    std::env::set_var("APPDATA", &appdata);

    let set01 = PatchSet::parse_id("01").map_err(fail)?;
    let install01 = prepare_install(&run_root.join("01-r9-to-r10"), &original, original_sha)?;
    seed_registered_record(&install01, "01", "r9", 9, &original, &old_01_r9, original_sha, old_01_sha)?;
    let before01 = transaction::inspect(&install01);
    if before01.status != "REVISION_UPDATE_AVAILABLE" || before01.revision_id.as_deref() != Some("r9") {
        return Err(fail(format!("existing 01 r9 was not recognized: {}", before01.reason)));
    }
    let upgraded01 = transaction::apply_selection(&install01, set01, true)?;
    let archive01 = install01.join("resources/app.asar");
    if upgraded01.status != "APPLIED" || transaction::sha(&archive01)? != patch_set::PATCH_01_V065_R10_SHA256 {
        return Err(fail(format!("01 r9 -> r10 transition failed: {}", upgraded01.reason)));
    }
    verify_korean_search_module(&archive01)?;
    let installed01 = verify_applied(&install01, set01, original_sha)?;
    let state01 = read_state(&install01)?;
    if state01["revisionId"] != "r10" || state01["revisionNumber"] != 10 {
        return Err(fail("01 r10 install record does not match the registered revision"));
    }
    let repeated01 = transaction::apply_selection(&install01, set01, true)?;
    if repeated01.status != "ALREADY_APPLIED" {
        return Err(fail("01 r10 reapply was not idempotent"));
    }
    let restored01 = restore_and_verify(&install01, original_sha)?;

    let set0102 = PatchSet::parse_id("01+02").map_err(fail)?;
    let install0102 = prepare_install(
        &run_root.join("01+02-r16-to-r17"),
        &original,
        original_sha,
    )?;
    seed_registered_record(&install0102, "01+02", "r16", 16, &original, &old_0102_r16, original_sha, old_0102_sha)?;
    let before0102 = transaction::inspect(&install0102);
    if before0102.status != "REVISION_UPDATE_AVAILABLE" || before0102.revision_id.as_deref() != Some("r16") {
        return Err(fail(format!("existing 01+02 r16 was not recognized: {}", before0102.reason)));
    }
    let upgraded0102 = transaction::apply_selection(&install0102, set0102, true)?;
    let archive0102 = install0102.join("resources/app.asar");
    if upgraded0102.status != "APPLIED" || transaction::sha(&archive0102)? != patch_set::PATCH_01_02_V065_R17_SHA256 {
        return Err(fail(format!("01+02 r16 -> r17 transition failed: {}", upgraded0102.reason)));
    }
    verify_korean_search_module(&archive0102)?;
    let installed0102 = verify_applied(&install0102, set0102, original_sha)?;
    let state0102 = read_state(&install0102)?;
    if state0102["revisionId"] != "r17" || state0102["revisionNumber"] != 17 {
        return Err(fail("01+02 r17 install record does not match the registered revision"));
    }
    let repeated0102 = transaction::apply_selection(&install0102, set0102, true)?;
    if repeated0102.status != "ALREADY_APPLIED" {
        return Err(fail("01+02 r17 reapply was not idempotent"));
    }
    let transitioned01 = transaction::apply_selection(&install0102, set01, true)?;
    if transitioned01.status != "APPLIED"
        || transaction::sha(&install0102.join("resources/app.asar"))? != patch_set::PATCH_01_V065_R10_SHA256
    {
        return Err(fail(format!("01+02 r17 -> 01 r10 transition failed: {}", transitioned01.reason)));
    }
    verify_korean_search_module(&install0102.join("resources/app.asar"))?;
    let transition_verified = verify_applied(&install0102, set01, original_sha)?;
    let restored0102 = restore_and_verify(&install0102, original_sha)?;

    if transaction::sha(&sentinel)? != sentinel_sha {
        return Err(fail("isolated APPDATA sentinel changed during Korean search revision E2E"));
    }
    let report = json!({
        "officialOriginalSha256": original_sha,
        "01": {
            "oldStatus": before01.status,
            "upgrade": upgraded01.status,
            "installed": installed01,
            "sameSelection": repeated01.status,
            "restore": restored01
        },
        "01+02": {
            "oldStatus": before0102.status,
            "upgrade": upgraded0102.status,
            "installed": installed0102,
            "sameSelection": repeated0102.status,
            "transitionTo01": transition_verified,
            "restore": restored0102
        },
        "isolatedSentinelSha256": sentinel_sha,
        "applicationExecutableFixtureLaunched": false
    });
    fs::write(
        run_root.join("korean-search-r10-r17-transition-results.json"),
        serde_json::to_vec_pretty(&report)?,
    )?;
    println!("{}", serde_json::to_string_pretty(&report)?);
    Ok(())
}

#[test]
#[ignore = "requires the official v0.5.65 ASAR and a new isolated APPDATA/evidence root"]
fn fresh_r2_compositions_install_idempotently_and_restore_the_official_source() -> Result<()> {
    use std::ffi::OsString;

    struct RestoreEnv(Option<OsString>);
    impl Drop for RestoreEnv {
        fn drop(&mut self) {
            if let Some(value) = self.0.take() {
                std::env::set_var("APPDATA", value);
            } else {
                std::env::remove_var("APPDATA");
            }
        }
    }

    let repo = Path::new(env!("CARGO_MANIFEST_DIR"));
    let evidence_root = repo.join("../../../validation-evidence").canonicalize()?;
    let run_root = std::env::var_os("DINO_R2_FRESH_INSTALL_E2E_ROOT")
        .map(PathBuf::from)
        .ok_or_else(|| fail("DINO_R2_FRESH_INSTALL_E2E_ROOT is required"))?;
    let parent = run_root
        .parent()
        .ok_or_else(|| fail("test root must be a direct child of validation-evidence"))?
        .canonicalize()?;
    if parent != evidence_root || run_root.exists() {
        return Err(fail("fresh r2 E2E root must be new and directly under validation-evidence"));
    }
    fs::create_dir(&run_root)?;
    let run_root = run_root.canonicalize()?;
    if !run_root.starts_with(&evidence_root) {
        return Err(fail("fresh r2 E2E root escaped validation-evidence"));
    }

    let original = repo.join(
        "../../../validation-evidence/beta8-integration-final-20261118/combined-preview-r2/original.asar",
    );
    asar::file_only(&original)?;
    let original_sha = transaction::sha(&original)?;
    if original_sha != patch_set::OFFICIAL_V065_SHA256 {
        return Err(fail("official v0.5.65 source SHA-256 mismatch"));
    }

    let appdata = run_root.join("isolated-appdata");
    fs::create_dir(&appdata)?;
    let sentinel = appdata.join("unrelated-settings-sentinel.json");
    fs::write(&sentinel, br#"{"mustRemain":"unchanged"}"#)?;
    let sentinel_sha = transaction::sha(&sentinel)?;
    let _restore_env = RestoreEnv(std::env::var_os("APPDATA"));
    std::env::set_var("APPDATA", &appdata);

    let mut results = Vec::new();
    for set in ["02", "01+02", "02+03", "01+02+03"] {
        let composition = PatchSet::parse_id(set).map_err(fail)?;
        let fingerprint = patch_set::combination_capability(composition)
            .fingerprint
            .ok_or_else(|| fail(format!("missing registered r2 fingerprint for {set}")))?;
        let install = prepare_install(&run_root.join(format!("fresh-{}", set.replace('+', "-"))), &original, &original_sha)?;
        let applied = transaction::apply_selection(&install, composition, true)?;
        if applied.status != "APPLIED"
            || transaction::sha(&install.join("resources/app.asar"))? != fingerprint.result_sha256
        {
            return Err(fail(format!("fresh r2 install failed for {set}: {}", applied.reason)));
        }
        let state = read_state(&install)?;
        if state["revisionId"] != "r2" || state["revisionNumber"] != 2
            || transaction::sha(&backup_for(&install, &state)?)? != original_sha
        {
            return Err(fail(format!("fresh r2 state or backup did not validate for {set}")));
        }
        let verified = verify_applied(&install, composition, &original_sha)?;
        let repeated = transaction::apply_selection(&install, composition, true)?;
        if repeated.status != "ALREADY_APPLIED" {
            return Err(fail(format!("fresh r2 same-set apply was not idempotent for {set}")));
        }
        let restored = restore_and_verify(&install, &original_sha)?;
        results.push(json!({
            "compositionId": set,
            "installed": verified,
            "revisionId": state["revisionId"],
            "sameSelection": repeated.status,
            "restore": restored
        }));
    }

    if transaction::sha(&sentinel)? != sentinel_sha {
        return Err(fail("isolated unrelated data changed during r2 installs"));
    }
    let report = json!({
        "officialOriginalSha256": original_sha,
        "freshR2Compositions": results,
        "isolatedSentinelSha256": sentinel_sha,
        "applicationExecutableFixtureLaunched": false
    });
    fs::write(
        run_root.join("fresh-r2-install-results.json"),
        serde_json::to_vec_pretty(&report)?,
    )?;
    Ok(())
}

#[test]
#[ignore = "requires preserved official, previous-revision and Beta 15 preview ASARs plus a new isolated evidence root"]
fn beta15_metadata_retry_revisions_install_upgrade_idempotently_and_restore() -> Result<()> {
    use std::ffi::OsString;

    struct RestoreEnv(Option<OsString>);
    impl Drop for RestoreEnv {
        fn drop(&mut self) {
            if let Some(value) = self.0.take() {
                std::env::set_var("APPDATA", value);
            } else {
                std::env::remove_var("APPDATA");
            }
        }
    }

    let repo = Path::new(env!("CARGO_MANIFEST_DIR"));
    let evidence_root = repo.join("../../../validation-evidence").canonicalize()?;
    let run_root = std::env::var_os("DINO_PATCH02_METADATA_RETRY_E2E_ROOT")
        .map(PathBuf::from)
        .ok_or_else(|| fail("DINO_PATCH02_METADATA_RETRY_E2E_ROOT is required"))?;
    let parent = run_root
        .parent()
        .ok_or_else(|| fail("test root must be a direct child of validation-evidence"))?
        .canonicalize()?;
    if parent != evidence_root || run_root.exists() {
        return Err(fail("metadata retry E2E root must be new and directly under validation-evidence"));
    }

    let original = repo.join(
        "../../../validation-evidence/beta14-patch01-alias-fix-registered-final-20261203/02/original.asar",
    );
    let old_02 = repo.join(
        "../../../validation-evidence/beta14-patch01-alias-fix-registered-final-20261203/02/combined.asar",
    );
    let old_0102 = repo.join(
        "../../../validation-evidence/beta14-patch01-alias-fix-registered-final-20261203/01-02/combined.asar",
    );
    let new_02 = repo.join(
        "../../../validation-evidence/beta15-metadata-retry-20261203/preview-02-export/combined.asar",
    );
    let new_0102 = repo.join(
        "../../../validation-evidence/beta15-metadata-retry-20261203/preview-0102-export/combined.asar",
    );
    let fixtures = [
        ("official original", original.as_path(), patch_set::OFFICIAL_V065_SHA256),
        ("02 r5", old_02.as_path(), patch_set::PATCH_02_V065_R5_SHA256),
        ("01+02 r8", old_0102.as_path(), patch_set::PATCH_01_02_V065_R8_SHA256),
        ("02 r6", new_02.as_path(), patch_set::PATCH_02_V065_R6_SHA256),
        ("01+02 r9", new_0102.as_path(), patch_set::PATCH_01_02_V065_R9_SHA256),
    ];
    for (label, path, expected_sha) in fixtures {
        asar::file_only(path)?;
        let actual_sha = transaction::sha(path)?;
        if actual_sha != expected_sha {
            return Err(fail(format!("{label} fixture SHA-256 mismatch: {actual_sha}")));
        }
    }

    fs::create_dir(&run_root)?;
    let run_root = run_root.canonicalize()?;
    if !run_root.starts_with(&evidence_root) {
        return Err(fail("metadata retry E2E root escaped validation-evidence"));
    }
    let appdata = run_root.join("isolated-appdata");
    fs::create_dir(&appdata)?;
    let sentinel = appdata.join("unrelated-settings-sentinel.json");
    fs::write(&sentinel, br#"{"mustRemain":"unchanged"}"#)?;
    let sentinel_sha = transaction::sha(&sentinel)?;
    let _restore_env = RestoreEnv(std::env::var_os("APPDATA"));
    std::env::set_var("APPDATA", &appdata);

    let cases = [
        (
            "02",
            "r5",
            5,
            old_02.as_path(),
            patch_set::PATCH_02_V065_R5_SHA256,
            "r6",
            6,
            patch_set::PATCH_02_V065_R6_SHA256,
        ),
        (
            "01+02",
            "r8",
            8,
            old_0102.as_path(),
            patch_set::PATCH_01_02_V065_R8_SHA256,
            "r9",
            9,
            patch_set::PATCH_01_02_V065_R9_SHA256,
        ),
    ];
    let mut results = Vec::new();
    for (
        composition_id,
        old_id,
        old_number,
        old_archive,
        old_sha,
        new_id,
        new_number,
        new_sha,
    ) in cases
    {
        let composition = PatchSet::parse_id(composition_id).map_err(fail)?;

        let fresh_install = prepare_install(
            &run_root.join(format!("fresh-{}", composition_id.replace('+', "-"))),
            &original,
            patch_set::OFFICIAL_V065_SHA256,
        )?;
        let fresh_applied = transaction::apply_selection(&fresh_install, composition, true)?;
        if fresh_applied.status != "APPLIED"
            || transaction::sha(&fresh_install.join("resources/app.asar"))? != new_sha
        {
            return Err(fail(format!("fresh {composition_id} {new_id} install failed: {}", fresh_applied.reason)));
        }
        let fresh_state = read_state(&fresh_install)?;
        if fresh_state["revisionId"] != new_id || fresh_state["revisionNumber"] != new_number {
            return Err(fail(format!("fresh {composition_id} install record did not identify {new_id}")));
        }
        let fresh_verified = verify_applied(
            &fresh_install,
            composition,
            patch_set::OFFICIAL_V065_SHA256,
        )?;
        let fresh_repeat = transaction::apply_selection(&fresh_install, composition, true)?;
        if fresh_repeat.status != "ALREADY_APPLIED" {
            return Err(fail(format!("fresh {composition_id} {new_id} reapply was not idempotent")));
        }
        let fresh_restore = restore_and_verify(&fresh_install, patch_set::OFFICIAL_V065_SHA256)?;

        let upgrade_install = prepare_install(
            &run_root.join(format!("{}-{}-to-{}", composition_id.replace('+', "-"), old_id, new_id)),
            &original,
            patch_set::OFFICIAL_V065_SHA256,
        )?;
        seed_registered_record(
            &upgrade_install,
            composition_id,
            old_id,
            old_number,
            &original,
            old_archive,
            patch_set::OFFICIAL_V065_SHA256,
            old_sha,
        )?;
        let old_status = transaction::inspect(&upgrade_install);
        if old_status.status != "REVISION_UPDATE_AVAILABLE"
            || old_status.revision_id.as_deref() != Some(old_id)
        {
            return Err(fail(format!("existing {composition_id} {old_id} was not recognized: {}", old_status.reason)));
        }
        let upgraded = transaction::apply_selection(&upgrade_install, composition, true)?;
        if upgraded.status != "APPLIED"
            || transaction::sha(&upgrade_install.join("resources/app.asar"))? != new_sha
        {
            return Err(fail(format!("{composition_id} {old_id} -> {new_id} transition failed: {}", upgraded.reason)));
        }
        let upgraded_state = read_state(&upgrade_install)?;
        if upgraded_state["revisionId"] != new_id || upgraded_state["revisionNumber"] != new_number {
            return Err(fail(format!("{composition_id} upgrade record did not identify {new_id}")));
        }
        let upgraded_verified = verify_applied(
            &upgrade_install,
            composition,
            patch_set::OFFICIAL_V065_SHA256,
        )?;
        let upgrade_repeat = transaction::apply_selection(&upgrade_install, composition, true)?;
        if upgrade_repeat.status != "ALREADY_APPLIED" {
            return Err(fail(format!("{composition_id} {new_id} upgrade reapply was not idempotent")));
        }
        let upgrade_restore = restore_and_verify(&upgrade_install, patch_set::OFFICIAL_V065_SHA256)?;

        results.push(json!({
            "compositionId": composition_id,
            "newRevision": new_id,
            "newSha256": new_sha,
            "freshInstall": {
                "status": fresh_applied.status,
                "verified": fresh_verified,
                "sameSelection": fresh_repeat.status,
                "restore": fresh_restore
            },
            "previousRevision": old_id,
            "oldStatus": old_status.status,
            "transition": upgraded.status,
            "upgraded": upgraded_verified,
            "sameSelectionAfterUpgrade": upgrade_repeat.status,
            "restoreAfterUpgrade": upgrade_restore
        }));
    }

    if transaction::sha(&sentinel)? != sentinel_sha {
        return Err(fail("isolated APPDATA sentinel changed during metadata retry E2E"));
    }
    let report = json!({
        "officialOriginalSha256": patch_set::OFFICIAL_V065_SHA256,
        "revisionCases": results,
        "isolatedSentinelSha256": sentinel_sha,
        "applicationExecutableFixtureLaunched": false
    });
    fs::write(
        run_root.join("beta15-metadata-retry-revision-results.json"),
        serde_json::to_vec_pretty(&report)?,
    )?;
    Ok(())
}

#[test]
#[ignore = "requires verified official, prior and current metadata preview ASARs"]
fn rc2_patch02_error_diagnostics_revisions_install_upgrade_transition_and_restore() -> Result<()> {
    use std::ffi::OsString;

    struct RestoreEnv(Option<OsString>);
    impl Drop for RestoreEnv {
        fn drop(&mut self) {
            if let Some(value) = self.0.take() {
                std::env::set_var("APPDATA", value);
            } else {
                std::env::remove_var("APPDATA");
            }
        }
    }

    struct CleanupTempRoot(PathBuf);
    impl Drop for CleanupTempRoot {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    let repo = Path::new(env!("CARGO_MANIFEST_DIR"));
    let official = std::env::var_os("DINO_RC2_PATCH02_E2E_OFFICIAL_ASAR")
        .map(PathBuf::from)
        .ok_or_else(|| fail("DINO_RC2_PATCH02_E2E_OFFICIAL_ASAR must point to the verified official test-copy ASAR"))?;
    let timestamp = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)?
        .as_nanos();
    let temp_root = std::env::temp_dir().canonicalize()?;
    let run_root = temp_root.join(format!(
        "dinopatch-current-patch02-revision-e2e-{}-{timestamp}",
        std::process::id()
    ));
    if run_root.exists() {
        return Err(fail("refusing to overwrite an existing temporary revision E2E root"));
    }
    fs::create_dir(&run_root)?;
    let _cleanup_root = CleanupTempRoot(run_root.clone());
    let run_root = run_root.canonicalize()?;
    if !run_root.starts_with(&temp_root) {
        return Err(fail("revision E2E temporary root escaped the system temporary directory"));
    }

    let old_02 = repo.join(
        "../../../validation-evidence/beta17-rc-readiness-20261204/preview-r7-02/combined.asar",
    );
    let old_0102 = repo.join(
        "../../../validation-evidence/beta17-rc-readiness-20261204/preview-r11-01-02/combined.asar",
    );
    let new_02 = repo.join("../../../validation-evidence/current/02/combined.asar");
    let new_0102 = repo.join("../../../validation-evidence/current/01+02/combined.asar");
    for (label, path, expected) in [
        ("official", official.as_path(), patch_set::OFFICIAL_V065_SHA256),
        ("02 r7", old_02.as_path(), patch_set::PATCH_02_V065_R7_SHA256),
        ("01+02 r11", old_0102.as_path(), patch_set::PATCH_01_02_V065_R11_SHA256),
        ("02 r8", new_02.as_path(), patch_set::PATCH_02_V065_R8_SHA256),
        ("01+02 r12", new_0102.as_path(), patch_set::PATCH_01_02_V065_R12_SHA256),
    ] {
        asar::file_only(path)?;
        let actual = transaction::sha(path)?;
        if actual != expected {
            return Err(fail(format!("{label} fixture SHA-256 mismatch: {actual}")));
        }
    }

    let appdata = run_root.join("isolated-appdata");
    fs::create_dir(&appdata)?;
    let sentinel = appdata.join("unrelated-settings-sentinel.json");
    fs::write(&sentinel, br#"{"mustRemain":"unchanged"}"#)?;
    let sentinel_sha = transaction::sha(&sentinel)?;
    let _restore_env = RestoreEnv(std::env::var_os("APPDATA"));
    std::env::set_var("APPDATA", &appdata);

    let cases = [
        (
            "02",
            "r7",
            7,
            old_02.as_path(),
            patch_set::PATCH_02_V065_R7_SHA256,
            "r8",
            8,
            patch_set::PATCH_02_V065_R8_SHA256,
        ),
        (
            "01+02",
            "r11",
            11,
            old_0102.as_path(),
            patch_set::PATCH_01_02_V065_R11_SHA256,
            "r12",
            12,
            patch_set::PATCH_01_02_V065_R12_SHA256,
        ),
    ];
    let mut results = Vec::new();
    for (
        composition_id,
        old_id,
        old_number,
        old_archive,
        old_sha,
        new_id,
        new_number,
        new_sha,
    ) in cases
    {
        let composition = PatchSet::parse_id(composition_id).map_err(fail)?;
        let fresh_install = prepare_install(
            &run_root.join(format!("fresh-{}", composition_id.replace('+', "-"))),
            &official,
            patch_set::OFFICIAL_V065_SHA256,
        )?;
        let fresh_applied = transaction::apply_selection(&fresh_install, composition, true)?;
        if fresh_applied.status != "APPLIED"
            || transaction::sha(&fresh_install.join("resources/app.asar"))? != new_sha
        {
            return Err(fail(format!("fresh {composition_id} {new_id} install failed: {}", fresh_applied.reason)));
        }
        let fresh_verified = verify_applied(
            &fresh_install,
            composition,
            patch_set::OFFICIAL_V065_SHA256,
        )?;
        let fresh_repeat = transaction::apply_selection(&fresh_install, composition, true)?;
        if fresh_repeat.status != "ALREADY_APPLIED" {
            return Err(fail(format!("fresh {composition_id} {new_id} reapply was not idempotent")));
        }
        let fresh_restore = restore_and_verify(&fresh_install, patch_set::OFFICIAL_V065_SHA256)?;

        let upgrade_install = prepare_install(
            &run_root.join(format!("{}-{}-to-{}", composition_id.replace('+', "-"), old_id, new_id)),
            &official,
            patch_set::OFFICIAL_V065_SHA256,
        )?;
        seed_registered_record(
            &upgrade_install,
            composition_id,
            old_id,
            old_number,
            &official,
            old_archive,
            patch_set::OFFICIAL_V065_SHA256,
            old_sha,
        )?;
        let old_status = transaction::inspect(&upgrade_install);
        if old_status.status != "REVISION_UPDATE_AVAILABLE"
            || old_status.revision_id.as_deref() != Some(old_id)
        {
            return Err(fail(format!("existing {composition_id} {old_id} was not recognized: {}", old_status.reason)));
        }
        let upgraded = transaction::apply_selection(&upgrade_install, composition, true)?;
        if upgraded.status != "APPLIED"
            || transaction::sha(&upgrade_install.join("resources/app.asar"))? != new_sha
        {
            return Err(fail(format!("{composition_id} {old_id} -> {new_id} transition failed: {}", upgraded.reason)));
        }
        let upgraded_state = read_state(&upgrade_install)?;
        if upgraded_state["revisionId"] != new_id || upgraded_state["revisionNumber"] != new_number {
            return Err(fail(format!("{composition_id} upgrade record did not identify {new_id}")));
        }
        let upgraded_verified = verify_applied(
            &upgrade_install,
            composition,
            patch_set::OFFICIAL_V065_SHA256,
        )?;
        let upgrade_repeat = transaction::apply_selection(&upgrade_install, composition, true)?;
        if upgrade_repeat.status != "ALREADY_APPLIED" {
            return Err(fail(format!("{composition_id} {new_id} upgrade reapply was not idempotent")));
        }
        let upgrade_restore = restore_and_verify(&upgrade_install, patch_set::OFFICIAL_V065_SHA256)?;
        results.push(json!({
            "compositionId": composition_id,
            "newRevision": new_id,
            "newSha256": new_sha,
            "freshInstall": {
                "status": fresh_applied.status,
                "verified": fresh_verified,
                "sameSelection": fresh_repeat.status,
                "restore": fresh_restore
            },
            "previousRevision": old_id,
            "oldStatus": old_status.status,
            "transition": upgraded.status,
            "upgraded": upgraded_verified,
            "sameSelectionAfterUpgrade": upgrade_repeat.status,
            "restoreAfterUpgrade": upgrade_restore
        }));
    }

    let transition_root = run_root.join("01-02-r11-to-02-r8");
    let transition_install = prepare_install(&transition_root, &official, patch_set::OFFICIAL_V065_SHA256)?;
    seed_registered_record(
        &transition_install,
        "01+02",
        "r11",
        11,
        &official,
        &old_0102,
        patch_set::OFFICIAL_V065_SHA256,
        patch_set::PATCH_01_02_V065_R11_SHA256,
    )?;
    let transition = transaction::apply_selection(
        &transition_install,
        PatchSet::parse_id("02").map_err(fail)?,
        true,
    )?;
    if transition.status != "APPLIED"
        || transaction::sha(&transition_install.join("resources/app.asar"))?
            != patch_set::PATCH_02_V065_R8_SHA256
    {
        return Err(fail(format!("01+02 r11 -> 02 r8 transition failed: {}", transition.reason)));
    }
    let transition_verified = verify_applied(
        &transition_install,
        PatchSet::parse_id("02").map_err(fail)?,
        patch_set::OFFICIAL_V065_SHA256,
    )?;
    let transition_restore = restore_and_verify(&transition_install, patch_set::OFFICIAL_V065_SHA256)?;

    if transaction::sha(&sentinel)? != sentinel_sha {
        return Err(fail("isolated APPDATA sentinel changed during episode safety E2E"));
    }
    let report = json!({
        "officialOriginalSha256": patch_set::OFFICIAL_V065_SHA256,
        "revisionCases": results,
        "compositionTransition": {
            "from": "01+02 r11",
            "to": "02 r8",
            "status": transition.status,
            "verified": transition_verified,
            "restore": transition_restore
        },
        "isolatedSentinelSha256": sentinel_sha,
        "applicationExecutableFixtureLaunched": false
    });
    println!("{}", serde_json::to_string_pretty(&report)?);
    Ok(())
}
