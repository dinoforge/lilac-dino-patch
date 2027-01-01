// Windows GUI builds must not allocate a console window (the black CMD
// window users see behind the patch manager). Native CLI-only builds keep
// the console subsystem for JSON output and automation.
#![cfg_attr(all(windows, feature = "gui"), windows_subsystem = "windows")]

//! DinoPatch native Rust manager. The official LilacAnime application remains
//! an external installation; only its verified app.asar is patched.

mod asar;
mod bundle_preview;
mod diagnostics;
mod patch_set;
mod patch03_registry;
mod release_update;
mod transaction;
mod updater_engine;
#[cfg(feature = "gui")]
mod gui;

use serde_json::{json, Value};
use std::collections::BTreeSet;
use std::error::Error;
use std::io;
use std::path::PathBuf;

pub type Result<T> = std::result::Result<T, Box<dyn Error + Send + Sync>>;

pub fn fail(message: impl Into<String>) -> Box<dyn Error + Send + Sync> {
    io::Error::other(message.into()).into()
}

#[cfg(any(feature = "gui", test))]
fn run_bounded_worker<T, F>(name: &'static str, task: F) -> std::result::Result<T, String>
where
    T: Send + 'static,
    F: FnOnce() -> T + Send + 'static,
{
    std::thread::Builder::new()
        .name(name.into())
        .stack_size(16 * 1024 * 1024)
        .spawn(task)
        .map_err(|error| format!("작업 스레드 생성 실패: {error}"))?
        .join()
        .map_err(|_| "작업 스레드가 비정상 종료됐습니다.".to_string())
}

#[cfg(any(feature = "gui", test))]
fn flatten_manager_probe_result(
    worker_result: std::result::Result<Option<std::result::Result<(), String>>, String>,
) -> std::result::Result<(), String> {
    match worker_result {
        Ok(Some(result)) => result,
        Ok(None) => Err("관리자 업데이트 프로브를 처리하지 못했습니다.".to_string()),
        Err(error) => Err(error),
    }
}

#[cfg(any(feature = "gui", test))]
fn is_gui_invocation(args: &[String]) -> bool {
    args.is_empty() || (args.len() == 1 && args[0] == "--gui")
}

#[cfg(any(feature = "gui", test))]
fn has_unexpected_gui_arguments(args: &[String]) -> bool {
    args.first().map(String::as_str) == Some("--gui") && args.len() != 1
}

fn status_json(value: transaction::Status) -> Value {
    status_json_with_registry(value, &patch03_registry::production_registry())
}

fn status_json_with_registry(
    value: transaction::Status,
    registry: &patch03_registry::ModuleRegistry<'_>,
) -> Value {
    let request_modules = registry.status_json();
    let module_selection_available = request_modules["managerModuleSelectionAvailable"]
        .as_bool()
        .unwrap_or(false);
    json!({
        "status":value.status,
        "version":value.version,
        "reason":value.reason,
        "compositionId":value.composition_id,
        "revisionId":value.revision_id,
        "targetKind":"INSTALLED_ASAR",
        "patchVersion":"1.0.0",
        "recoveryAvailable":value.recovery_available,
        "manualUninstall":value.manually_uninstalled,
        "requestModuleComposition":value.request_module_composition,
        "requestedModuleIds":value.requested_module_ids,
        "requestModuleStates":value.request_modules.iter().map(|item| json!({
            "id":item.id,
            "title":item.title,
            "revision":item.revision,
            "status":item.status,
            "reason":item.reason,
            "target":item.target,
            "purpose":item.purpose,
            "discoveryReference":item.discovery_reference,
            "changedFiles":item.changed_files,
            "dependencies":item.dependencies,
            "conflicts":item.conflicts,
            "officialResolutionCriteria":item.official_resolution_criteria,
            "appliedInLedger":item.applied_in_ledger
        })).collect::<Vec<_>>(),
        "requestModules":request_modules,
        "patchCompatibility":value.compatibility.iter().map(|item| json!({
            "compositionId":item.composition_id,
            "state":item.state,
            "reason":item.reason,
            "changedFiles":item.changed_files
        })).collect::<Vec<_>>(),
        "requestModuleCliSelectionAvailable": module_selection_available,
        "managerModuleSelectionAvailable": module_selection_available
    })
}

#[cfg(feature = "isolated-validation-candidates")]
fn isolated_candidate_status_json(value: transaction::Status) -> Value {
    status_json_with_registry(
        value,
        &patch03_registry::isolated_validation_candidate_registry(),
    )
}

fn parse_request_module_ids(value: &str) -> std::result::Result<BTreeSet<String>, &'static str> {
    let mut ids = BTreeSet::new();
    for id in value.split(',').map(str::trim) {
        if !id.starts_with("dino.patch03.module.")
            || id.len() > 96
            || !id.bytes().all(|byte| {
                byte.is_ascii_lowercase() || byte.is_ascii_digit() || byte == b'.' || byte == b'-'
            })
        {
            return Err("Patch 03 모듈 ID 목록이 올바르지 않습니다.");
        }
        if !ids.insert(id.to_owned()) {
            return Err("Patch 03 모듈 ID가 중복됐습니다.");
        }
    }
    if ids.is_empty() {
        return Err("선택할 Patch 03 모듈 ID를 지정하세요.");
    }
    Ok(ids)
}

fn execute(args: &[String]) -> Result<Value> {
    if args.is_empty() {
        #[cfg(feature = "isolated-validation-candidates")]
        return Err(fail("Usage: dino-native-manager <info|inspect|startup|apply|apply-selection|apply-selection-modules|uninstall|review|recover|backups|restore|discover|diagnostics|inspect-update-metadata|export-combined-preview|verify-combined-preview|export-selection-preview|export-validation-candidate-preview> ..."));
        #[cfg(not(feature = "isolated-validation-candidates"))]
        return Err(fail("Usage: dino-native-manager <info|inspect|startup|apply|apply-selection|apply-selection-modules|uninstall|review|recover|backups|restore|discover|diagnostics|inspect-update-metadata|export-combined-preview|verify-combined-preview|export-selection-preview> ..."));
    }
    let command=args[0].as_str();
    if command == "verify-combined-preview" {
        if args.len() != 2 {
            return Err(fail("Usage: verify-combined-preview <preview-dir>"));
        }
        return bundle_preview::verify_export(std::path::Path::new(&args[1]));
    }
    if command == "export-combined-preview" {
        if args.len() != 3 {
            return Err(fail("Usage: export-combined-preview <official-app.asar> <new-preview-dir>"));
        }
        return bundle_preview::export(
            std::path::Path::new(&args[1]),
            std::path::Path::new(&args[2]),
        );
    }
    if command == "export-selection-preview" {
        if args.len() != 4 {
            return Err(fail("Usage: export-selection-preview <official-app.asar> <patch-set-id> <new-preview-dir>"));
        }
        let set = patch_set::PatchSet::parse_id(&args[2]).map_err(fail)?;
        return bundle_preview::export_selection(
            std::path::Path::new(&args[1]),
            set,
            std::path::Path::new(&args[3]),
        );
    }
    #[cfg(feature = "isolated-validation-candidates")]
    if command == "export-validation-candidate-preview" {
        if args.len() != 4 {
            return Err(fail("Usage: export-validation-candidate-preview <official-v0.5.68-app.asar> <module-id[,module-id...]> <new-preview-dir>"));
        }
        let selected_modules = parse_request_module_ids(&args[2]).map_err(fail)?;
        return bundle_preview::export_validation_candidate_preview(
            std::path::Path::new(&args[1]),
            &selected_modules,
            std::path::Path::new(&args[3]),
        );
    }
    if command == "inspect-update-metadata" {
        if !(2..=3).contains(&args.len()) {
            return Err(fail("Usage: dino-native-manager inspect-update-metadata <github-release-list.json> [downloaded-asset]"));
        }
        let release_text = std::fs::read_to_string(&args[1])?;
        let releases: Value = serde_json::from_str(&release_text)?;
        let installed_version = env!("CARGO_PKG_VERSION");
        let candidate = release_update::select_newest_release(
            &releases,
            installed_version,
            release_update::current_target(),
        ).map_err(fail)?;
        let downloaded_digest_matches = if let Some(asset_path) = args.get(2) {
            let path = std::path::Path::new(asset_path);
            let name_matches = path.file_name().and_then(|name| name.to_str())
                == Some(candidate.asset_name.as_str());
            Some(name_matches && release_update::downloaded_asset_matches(&candidate, path).map_err(fail)?)
        } else {
            None
        };
        let evidence = release_update::InstallEvidence::new(
            true,
            downloaded_digest_matches,
            false,
            false,
        );
        return Ok(json!({
            "status":"METADATA_ONLY",
            "repository":release_update::REPOSITORY,
            "installedManagerVersion":installed_version,
            "tag":candidate.tag,
            "asset":candidate.asset_name,
            "downloadUrl":candidate.download_url,
            "apiSha256":candidate.sha256,
            "downloadedDigestMatches":downloaded_digest_matches,
            "releaseAttestation":"NOT_USED",
            "assetAttestation":"NOT_USED",
            "automaticInstall":false,
            "installBlockers":evidence.blockers()
        }));
    }
    if command=="info" {
        return Ok(json!({"managerVersion":env!("CARGO_PKG_VERSION"),"patchVersion":"1.0.0",
            "engine":"RUST_NATIVE","originalIsBundled":false,
            "compatibility":"structural-anchors-and-generated-output-sha256",
            "registeredVersionsRequired":false,
            "patch03Selection":"registered-modules-with-structural-compatibility",
            "legacyPatch03StaticInstall":"paused",
            "patch03RequestModules":patch03_registry::production_registry().status_json(),
            "regressionReferenceVersions":["0.5.65","0.5.67"],
            "historicalFingerprints":[
                {"version":"0.5.65","appAsarSha256":patch_set::OFFICIAL_V065_SHA256,
                 "purpose":"regression-reference-only"},
                {"version":"0.5.67","appAsarSha256":patch_set::OFFICIAL_V067_SHA256,
                 "purpose":"regression-reference-only"}
            ]}));
    }
    if command=="discover" {
        let roots:Vec<PathBuf>= [
            std::env::var_os("DINO_ORIGINAL_ROOT").map(PathBuf::from),
            std::env::var_os("ProgramFiles").map(|p|PathBuf::from(p).join("LilacAnime")),
            std::env::var_os("LOCALAPPDATA").map(|p|PathBuf::from(p).join("Programs").join("LilacAnime")),
            Some(PathBuf::from(r"D:\LilacAnime")),
        ].into_iter().flatten().collect();
        for root in roots {
            if let Ok(found)=transaction::installed_root(&root) {
                return Ok(json!({"status":"SOURCE_FOUND","path":found}));
            }
        }
        return Ok(json!({"status":"NO_SOURCE","path":null}));
    }
    let root=args.get(1).ok_or_else(||fail("원본 LilacAnime 설치 폴더 경로를 지정하세요."))?;
    let path=PathBuf::from(root);
    match command {
        "inspect" => Ok(status_json(transaction::inspect(&path))),
        "startup" => Ok(status_json(transaction::apply(&path,false)?)),
        "apply" => Ok(status_json(transaction::apply(&path,true)?)),
        "apply-selection" => {
            if args.len() != 3 {
                return Err(fail("Usage: dino-native-manager apply-selection <01|02|03|01+02|01+03|02+03|01+02+03>"));
            }
            let selection = patch_set::PatchSelection::parse_id(&args[2]).map_err(fail)?;
            Ok(status_json(transaction::apply_patch_selection(&path, selection, true, None)?))
        },
        "apply-selection-modules" => {
            if args.len() != 4 {
                return Err(fail("Usage: dino-native-manager apply-selection-modules <install-root> <03-capable-selection> <module-id[,module-id...]>"));
            }
            let selection = patch_set::PatchSelection::parse_id(&args[2]).map_err(fail)?;
            let module_selection = parse_request_module_ids(&args[3]).map_err(fail)?;
            Ok(status_json(transaction::apply_patch_selection(
                &path, selection, true, Some(&module_selection),
            )?))
        },
        #[cfg(feature = "isolated-validation-candidates")]
        "inspect-validation-candidates" => {
            if args.len() != 2 {
                return Err(fail("Usage: inspect-validation-candidates <evidence-install-root>"));
            }
            Ok(isolated_candidate_status_json(
                transaction::inspect_isolated_validation_candidates(&path)?,
            ))
        },
        #[cfg(feature = "isolated-validation-candidates")]
        "apply-validation-selection-modules" => {
            if args.len() != 4 {
                return Err(fail("Usage: apply-validation-selection-modules <evidence-install-root> <03-capable-selection> <module-id[,module-id...]>"));
            }
            let selection = patch_set::PatchSelection::parse_id(&args[2]).map_err(fail)?;
            let module_selection = parse_request_module_ids(&args[3]).map_err(fail)?;
            Ok(isolated_candidate_status_json(
                transaction::apply_isolated_validation_candidates(
                    &path,
                    selection,
                    &module_selection,
                )?,
            ))
        },
        #[cfg(feature = "isolated-validation-candidates")]
        "uninstall-validation-candidates" => {
            if args.len() != 2 {
                return Err(fail("Usage: uninstall-validation-candidates <evidence-install-root>"));
            }
            Ok(isolated_candidate_status_json(
                transaction::uninstall_isolated_validation_candidates(&path)?,
            ))
        },
        #[cfg(feature = "isolated-validation-candidates")]
        "review-validation-candidate-recovery" => {
            if args.len() != 2 {
                return Err(fail("Usage: review-validation-candidate-recovery <evidence-install-root>"));
            }
            Ok(isolated_candidate_status_json(
                transaction::review_isolated_validation_candidate_recovery(&path)?,
            ))
        },
        #[cfg(feature = "isolated-validation-candidates")]
        "recover-validation-candidates" => {
            if args.len() != 2 {
                return Err(fail("Usage: recover-validation-candidates <evidence-install-root>"));
            }
            Ok(isolated_candidate_status_json(
                transaction::recover_isolated_validation_candidates(&path)?,
            ))
        },
        "uninstall" => Ok(status_json(transaction::uninstall(&path)?)),
        "review" => Ok(status_json(transaction::review_recovery(&path)?)),
        "recover" => Ok(status_json(transaction::recover(&path)?)),
        "backups" => transaction::backups(&path),
        "restore" => {
            let id=args.get(2).ok_or_else(||fail("복원할 백업 ID가 필요합니다."))?;
            Ok(status_json(transaction::restore(&path,id)?))
        },
        "diagnostics" => {
            let file = diagnostics::log_path().ok_or_else(||fail("진단 로그 폴더를 알 수 없습니다."))?;
            let raw=std::fs::read_to_string(file).unwrap_or_default();
            let lines:Vec<&str>=raw.lines().rev().take(400).collect();
            Ok(json!({"items":lines.into_iter().rev().collect::<Vec<_>>() }))
        },
        "history" => Ok(json!({"items":[]})),
        _ => Err(fail("알 수 없는 Rust 관리자 명령입니다.")),
    }
}

fn main() {
    diagnostics::install_panic_hook();
    let args:Vec<String>=std::env::args().skip(1).collect();
    #[cfg(feature="gui")]
    if args.first().map(String::as_str) == Some("--dino-update-probe") {
        let probe_args = args.clone();
        let result = flatten_manager_probe_result(run_bounded_worker("dino-native-probe", move || {
            updater_engine::dispatch_manager_probe(&probe_args, |path| {
                let root = transaction::installed_root(path).map_err(|error| error.to_string())?;
                let status = transaction::inspect(&root);
                if status.status.is_empty() || status.status == "PARTIAL_OR_UNKNOWN" {
                    return Err(format!(
                        "기존 패치 상태를 읽을 수 없습니다: {}",
                        status.reason
                    ));
                }
                Ok(status.status)
            })
        }));
        if let Err(error) = result {
            diagnostics::write(&format!("update probe failed: {error}"));
            std::process::exit(1);
        }
        return;
    }
    #[cfg(feature = "gui")]
    if has_unexpected_gui_arguments(&args) {
        diagnostics::show_fatal_error(
            "`--gui` 실행에는 추가 인수를 사용할 수 없습니다. 명령과 인자 순서를 확인하세요.",
        );
        std::process::exit(2);
    }
    #[cfg(feature="gui")]
    if is_gui_invocation(&args) {
        match updater_engine::handoff_pending_recovery() {
            Ok(true) => {
                diagnostics::write("Interrupted manager update detected; handing off recovery before GUI startup");
                return;
            }
            Ok(false) => {}
            Err(error) => diagnostics::write(&format!("manager update recovery handoff unavailable: {error}")),
        }
        let _manager_session = match updater_engine::acquire_manager_session() {
            Ok(lock) => lock,
            Err(error) => {
                diagnostics::write(&format!("manager session blocked: {error}"));
                diagnostics::show_fatal_error(&error);
                std::process::exit(1);
            }
        };
        if let Err(error) = updater_engine::initialize_manager_install_marker() {
            diagnostics::write(&format!("online updater is unavailable: {error}"));
        }
        diagnostics::write("DinoPatch Rust GUI starting");
        let outcome=std::panic::catch_unwind(gui::start);
        let failure=match outcome {
            Ok(Ok(())) => {
                diagnostics::write("DinoPatch Rust GUI closed normally");
                return;
            },
            Ok(Err(err)) => err.to_string(),
            Err(_) => "관리자 GUI 내부 오류가 발생해 작업이 중단됐습니다.".to_string(),
        };
        diagnostics::write(&format!("GUI FAILED: {failure}"));
        diagnostics::show_fatal_error(&failure);
        std::process::exit(1);
    }
    // The real official ASAR has a large nested header. Give the Rust JSON
    // validation a bounded worker stack, including Windows native CLI mode.
    let task = std::thread::Builder::new().name("dino-native-asar".into())
        .stack_size(16 * 1024 * 1024).spawn(move || execute(&args));
    let outcome = match task {
        Ok(worker) => worker.join().unwrap_or_else(|_|Err(fail("Rust ASAR 검사 작업이 비정상 종료됐습니다."))),
        Err(error) => Err(fail(format!("Rust 검사 작업 생성 실패: {error}"))),
    };
    let output=match outcome {
        Ok(result)=>result,
        Err(error)=>json!({"status":"BLOCKED","readOnly":true,"reason":error.to_string()}),
    };
    println!("{output}");
    if output["status"]=="BLOCKED" {std::process::exit(1);}
}

#[cfg(test)]
mod tests {
    use super::{
        flatten_manager_probe_result, has_unexpected_gui_arguments, is_gui_invocation,
        parse_request_module_ids, run_bounded_worker, status_json,
    };
    use crate::{patch03_registry, transaction};
    use std::collections::BTreeSet;

    #[test]
    fn bounded_worker_runs_task_on_named_thread() {
        let thread_name = run_bounded_worker("dino-native-probe-test", || {
            std::thread::current().name().map(str::to_owned)
        })
        .expect("bounded worker should start and join");

        assert_eq!(thread_name.as_deref(), Some("dino-native-probe-test"));
    }

    #[test]
    fn bounded_worker_reports_panics_as_errors() {
        let result = run_bounded_worker("dino-native-probe-panic-test", || {
            panic!("expected test panic");
        });

        assert_eq!(result, Err("작업 스레드가 비정상 종료됐습니다.".to_string()));
    }

    #[test]
    fn manager_probe_preserves_inner_failure() {
        assert_eq!(
            flatten_manager_probe_result(Ok(Some(Err("read-only inspection failed".into())))),
            Err("read-only inspection failed".into())
        );
    }

    #[test]
    fn manager_probe_rejects_unhandled_dispatch() {
        assert_eq!(
            flatten_manager_probe_result(Ok(None)),
            Err("관리자 업데이트 프로브를 처리하지 못했습니다.".into())
        );
    }

    #[test]
    fn manager_status_reports_verified_patch03_modules_separately_from_legacy_flix() {
        let status = status_json(transaction::Status::new("UNPATCHED", "0.5.68", "read-only"));
        assert_eq!(status["requestModules"]["status"], "VERIFIED_FIX_MODULES_REGISTERED");
        assert_eq!(status["requestModules"]["registeredModuleCount"], 11);
        assert_eq!(status["requestModules"]["newInstallEnabled"], true);
        assert_eq!(status["requestModuleCliSelectionAvailable"], true);
        assert_eq!(status["requestModules"]["managerModuleSelectionAvailable"], true);
        assert_eq!(status["requestModules"]["legacyFlixRecords"], "PRESERVED_SEPARATELY");
    }

    #[cfg(feature = "isolated-validation-candidates")]
    #[test]
    fn isolated_candidates_are_visible_but_not_regularly_installable() {
        let registry = patch03_registry::isolated_validation_candidate_registry();
        let status = super::status_json_with_registry(
            transaction::Status::new("UNPATCHED", "0.5.67", "isolated validation only"),
            &registry,
        );
        assert_eq!(status["requestModules"]["status"], "VALIDATION_CANDIDATES_ONLY");
        assert_eq!(status["requestModules"]["registeredModuleCount"], 11);
        assert_eq!(status["requestModules"]["newInstallEnabled"], false);
        assert_eq!(status["requestModules"]["managerModuleSelectionAvailable"], false);
        assert_eq!(status["requestModuleCliSelectionAvailable"], false);
        assert_eq!(status["requestModules"]["isolatedValidationApplyAvailable"], true);
    }

    #[test]
    fn request_module_cli_selection_parser_rejects_duplicates_and_non_module_ids() {
        let id = "dino.patch03.module.remote-focus-mutation-scope";
        assert_eq!(parse_request_module_ids(id).unwrap(), BTreeSet::from([id.into()]));
        assert!(parse_request_module_ids("").is_err());
        assert!(parse_request_module_ids(&format!("{id},{id}")).is_err());
        assert!(parse_request_module_ids("src/player.js").is_err());
    }

    #[test]
    fn gui_starts_only_for_default_or_exact_gui_command() {
        assert!(is_gui_invocation(&[]));
        assert!(is_gui_invocation(&["--gui".into()]));
        assert!(!is_gui_invocation(&["--gui".into(), "unexpected".into()]));
        assert!(!is_gui_invocation(&["--unexpected".into()]));
        assert!(has_unexpected_gui_arguments(&["--gui".into(), "inspect".into()]));
        assert!(!has_unexpected_gui_arguments(&["--gui".into()]));
        assert!(!has_unexpected_gui_arguments(&["inspect".into()]));
    }

    #[test]
    #[ignore = "read-only test-copy inspection; set DINO_PROBE_TEST_ROOT and isolated APPDATA"]
    fn test_copy_patch_inspection_completes_on_bounded_worker() {
        let input = std::path::PathBuf::from(
            std::env::var_os("DINO_PROBE_TEST_ROOT")
                .expect("DINO_PROBE_TEST_ROOT must point to a test copy"),
        );
        let status = run_bounded_worker("dino-native-probe-test-copy", move || {
            let root = transaction::installed_root(&input)
                .map_err(|error| error.to_string())?;
            Ok::<_, String>(transaction::inspect(&root))
        })
        .expect("bounded test-copy inspector should complete")
        .expect("test-copy path should be valid");

        assert_eq!(status.status, "APPLIED");
        assert_eq!(status.composition_id.as_deref(), Some("01+02+03"));
    }
}
