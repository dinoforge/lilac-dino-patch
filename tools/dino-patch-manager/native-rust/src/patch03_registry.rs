//! Verified official-app fix modules and user-requested Patch 03 modules.
//!
//! This namespace is deliberately independent of `PatchId::DoubleSpeedBuffering`
//! and its historical Flix install records. A production module may come from
//! an explicit user request or a defect reproduced during code review, testing,
//! or real-use validation. Every module must carry review and acceptance data.

#![allow(dead_code)]

use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::collections::{BTreeMap, BTreeSet};
use std::fmt;

pub const STORAGE_NAMESPACE: &str = "dino-patch03-request-modules-v1";
const MODULE_ID_PREFIX: &str = "dino.patch03.module.";

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
pub enum ModuleDiscoverySource {
    UserRequest,
    CodeReview,
    RegressionTest,
    IsolatedRuntime,
    LiveUse,
}

impl ModuleDiscoverySource {
    pub const fn code(self) -> &'static str {
        match self {
            Self::UserRequest => "USER_REQUEST",
            Self::CodeReview => "CODE_REVIEW",
            Self::RegressionTest => "REGRESSION_TEST",
            Self::IsolatedRuntime => "ISOLATED_RUNTIME",
            Self::LiveUse => "LIVE_USE",
        }
    }
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct ModuleReview {
    pub discovery_sources: Vec<ModuleDiscoverySource>,
    /// Stable evidence ID or repository-relative evidence path; never a user profile path.
    pub discovery_reference: String,
    /// Short description of the official app area and behavior being changed.
    pub target: String,
    /// User-facing explanation of the verified defect and the intended correction.
    pub purpose: String,
    pub reproduction_conditions: Vec<String>,
    /// Must exactly match the module's executable file scope.
    pub changed_files: Vec<String>,
    pub applicability_conditions: Vec<String>,
    /// Measured or structurally-counted impact with its measurement boundary.
    pub performance_evidence: Vec<String>,
    pub pre_verification: Vec<String>,
    pub post_verification: Vec<String>,
    pub official_resolution_criteria: Vec<String>,
    pub removal_restore_conditions: Vec<String>,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct ModuleManifest {
    pub id: String,
    pub title: String,
    /// Module implementation revision, unrelated to LilacAnime versions.
    pub revision: u32,
    pub order: u16,
    pub dependencies: Vec<String>,
    pub conflicts: Vec<String>,
    /// Stable structural anchors required to make a safe patch.
    pub required_anchors: Vec<String>,
    pub review: ModuleReview,
}

#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct ModuleEvidence {
    pub issue_reproduced: bool,
    /// The official source file was found and inspected, but its structure is
    /// neither the reviewed defect nor the accepted official fix. This keeps
    /// an unfamiliar upstream rewrite from being mistaken for NOT_REQUIRED.
    pub source_structure_inspected: bool,
    pub official_solution_structure_matches: bool,
    pub official_solution_acceptance_passed: bool,
    pub applied_revision: Option<u32>,
    /// Each required anchor must occur exactly once.
    pub anchor_occurrences: BTreeMap<String, usize>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ModuleStatus {
    NotRequired,
    OfficiallySolved,
    Incompatible,
    Needed,
    Applied,
    UpdateAvailable,
}

impl ModuleStatus {
    pub const fn code(self) -> &'static str {
        match self {
            Self::NotRequired => "NOT_REQUIRED",
            Self::OfficiallySolved => "OFFICIAL_SOLVED",
            Self::Incompatible => "INCOMPATIBLE",
            Self::Needed => "NEEDED",
            Self::Applied => "APPLIED",
            Self::UpdateAvailable => "UPDATE_AVAILABLE",
        }
    }
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct ModuleInspection {
    pub module_id: String,
    pub status: ModuleStatus,
    pub reason: String,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct ModulePlan {
    /// Stable dependency-first order. This contains only the requested modules.
    pub ordered_ids: Vec<String>,
    /// Modules omitted because the official source passed their explicit
    /// structural and acceptance checks.
    pub excluded_ids: Vec<String>,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct ModuleArtifact {
    pub files: BTreeMap<String, Vec<u8>>,
}

/// A module-owned regular resource beneath the supported unpacked-resource
/// root. The transaction layer validates paths, source hashes, backups and
/// recovery before any bytes are installed.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ExternalResourceAction {
    Add,
    Replace,
    Remove,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct ExternalResourceMutation {
    pub relative_path: String,
    pub action: ExternalResourceAction,
    pub expected_original_sha256: Option<String>,
    pub replacement: Option<Vec<u8>>,
}

impl ModuleArtifact {
    pub fn sha256(&self) -> String {
        format!("{:X}", Sha256::digest(self.canonical_bytes()))
    }

    fn canonical_bytes(&self) -> Vec<u8> {
        let mut bytes = Vec::new();
        for (path, contents) in &self.files {
            bytes.extend_from_slice(path.as_bytes());
            bytes.push(0);
            bytes.extend_from_slice(&(contents.len() as u64).to_be_bytes());
            bytes.extend_from_slice(contents);
            bytes.push(0xFF);
        }
        bytes
    }
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct ModuleRecord {
    pub id: String,
    pub revision: u32,
    pub source_sha256: String,
    pub result_sha256: String,
    /// Exact paths this module is permitted to modify. The list is persisted
    /// so later regeneration can remove old module files from the official base.
    pub file_paths: Vec<String>,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct PreparedModulePlan {
    pub artifact: ModuleArtifact,
    pub ledger: ModuleLedger,
    pub ordered_ids: Vec<String>,
    pub excluded_ids: Vec<String>,
    pub file_paths: BTreeSet<String>,
}

#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct ModuleLedger {
    pub records: BTreeMap<String, ModuleRecord>,
}

impl ModuleLedger {
    pub fn is_empty(&self) -> bool {
        self.records.is_empty()
    }

    /// Empty registries do not create an empty patch record.
    pub fn to_json(&self) -> Option<Value> {
        if self.records.is_empty() {
            return None;
        }
        Some(json!({
            "namespace": STORAGE_NAMESPACE,
            "schemaVersion": 1,
            "modules": self.records.values().map(|record| json!({
                "id": record.id,
                "revision": record.revision,
                "sourceSha256": record.source_sha256,
                "resultSha256": record.result_sha256,
                "filePaths": record.file_paths,
            })).collect::<Vec<_>>()
        }))
    }

    /// Refuses legacy Patch 03 composition/install records rather than
    /// interpreting them as request-module state.
    pub fn from_json(value: &Value) -> Result<Self, ModuleError> {
        if value["namespace"].as_str() != Some(STORAGE_NAMESPACE)
            || value["schemaVersion"].as_u64() != Some(1)
        {
            return Err(ModuleError::InvalidLedger(
                "요청 모듈 저장 공간 표식이 없습니다.".into(),
            ));
        }
        let entries = value["modules"].as_array().ok_or_else(|| {
            ModuleError::InvalidLedger("요청 모듈 기록 목록이 올바르지 않습니다.".into())
        })?;
        if entries.len() > 128 {
            return Err(ModuleError::InvalidLedger(
                "요청 모듈 기록 수가 제한을 초과했습니다.".into(),
            ));
        }
        let mut records = BTreeMap::new();
        for entry in entries {
            let id = entry["id"].as_str().unwrap_or_default();
            let revision = entry["revision"].as_u64().unwrap_or_default();
            let source_sha256 = entry["sourceSha256"].as_str().unwrap_or_default();
            let result_sha256 = entry["resultSha256"].as_str().unwrap_or_default();
            let file_paths = entry["filePaths"]
                .as_array()
                .map(|paths| {
                    paths
                        .iter()
                        .filter_map(Value::as_str)
                        .map(str::to_owned)
                        .collect::<Vec<_>>()
                })
                .unwrap_or_default();
            if !valid_module_id(id)
                || revision == 0
                || revision > u64::from(u32::MAX)
                || !valid_sha256(source_sha256)
                || !valid_sha256(result_sha256)
                || file_paths.len() > 128
                || file_paths.iter().any(|path| !valid_artifact_path(path))
                || file_paths.iter().collect::<BTreeSet<_>>().len() != file_paths.len()
            {
                return Err(ModuleError::InvalidLedger(
                    "요청 모듈 기록의 ID, 개정 또는 지문이 올바르지 않습니다.".into(),
                ));
            }
            let record = ModuleRecord {
                id: id.into(),
                revision: revision as u32,
                source_sha256: source_sha256.to_ascii_uppercase(),
                result_sha256: result_sha256.to_ascii_uppercase(),
                file_paths,
            };
            if records.insert(id.into(), record).is_some() {
                return Err(ModuleError::InvalidLedger(
                    "요청 모듈 ID가 중복됐습니다.".into(),
                ));
            }
        }
        Ok(Self { records })
    }
}

pub trait PatchModule: Send + Sync {
    fn manifest(&self) -> &ModuleManifest;
    /// Exact regular-file paths the module may add, replace, or remove.
    fn file_scope(&self) -> Vec<String>;
    /// Paths this module may intentionally compose with another independently
    /// selected module. Permission is mutual and each module still has to pass
    /// its own preview and output verification against the staged artifact.
    fn composable_file_scope(&self) -> Vec<String> {
        Vec::new()
    }
    /// Optional regular files managed in the same transaction as the
    /// module's ASAR changes. The transaction layer validates the supported
    /// root and checks the declaration against any previously applied plan.
    fn external_resource_mutations(&self) -> Vec<ExternalResourceMutation> {
        Vec::new()
    }
    /// Inspects the official source before planning. A default module does not
    /// infer a defect from an unknown structure.
    fn inspect_source(&self, _source: &ModuleArtifact) -> ModuleEvidence {
        ModuleEvidence::default()
    }
    fn preview(&self, source: &ModuleArtifact) -> Result<ModuleArtifact, String>;
    fn verify(&self, candidate: &ModuleArtifact) -> Result<(), String>;
}

/// Test-only persistence harness. Production installation and rollback go
/// through transaction.rs so the ASAR and module ledger share one journal.
#[cfg(test)]
pub trait ModulePersistence {
    fn commit(
        &mut self,
        artifact: &ModuleArtifact,
        ledger: Option<&ModuleLedger>,
    ) -> Result<(), String>;

    fn rollback(
        &mut self,
        original: &ModuleArtifact,
        previous_ledger: Option<&ModuleLedger>,
    ) -> Result<(), String>;
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum ModuleRegistryScope {
    Operational,
    IsolatedValidationOnly,
}

pub struct ModuleRegistry<'a> {
    modules: BTreeMap<String, &'a dyn PatchModule>,
    scope: ModuleRegistryScope,
}

impl<'a> ModuleRegistry<'a> {
    pub fn empty() -> Self {
        Self {
            modules: BTreeMap::new(),
            scope: ModuleRegistryScope::Operational,
        }
    }

    pub fn new(modules: Vec<&'a dyn PatchModule>) -> Result<Self, ModuleError> {
        let mut registry = Self::empty();
        for module in modules {
            let manifest = module.manifest();
            validate_manifest(manifest)?;
            let mut executable_scope = module.file_scope();
            executable_scope.sort();
            let mut documented_scope = manifest.review.changed_files.clone();
            documented_scope.sort();
            let mut composable_scope = module.composable_file_scope();
            composable_scope.sort();
            if executable_scope != documented_scope
                || executable_scope.iter().collect::<BTreeSet<_>>().len() != executable_scope.len()
                || composable_scope.iter().collect::<BTreeSet<_>>().len() != composable_scope.len()
                || composable_scope
                    .iter()
                    .any(|path| executable_scope.binary_search(path).is_err())
            {
                return Err(ModuleError::InvalidManifest(format!(
                    "{}: 문서의 변경 파일, 실제 적용 범위 또는 명시적 조합 범위가 다릅니다.",
                    manifest.id
                )));
            }
            if registry
                .modules
                .insert(manifest.id.clone(), module)
                .is_some()
            {
                return Err(ModuleError::DuplicateModule(manifest.id.clone()));
            }
        }
        for (id, module) in &registry.modules {
            for related in module
                .manifest()
                .dependencies
                .iter()
                .chain(&module.manifest().conflicts)
            {
                if !registry.modules.contains_key(related) {
                    return Err(ModuleError::UnknownModule(related.clone()));
                }
            }
            if module
                .manifest()
                .dependencies
                .iter()
                .any(|dependency| dependency == id)
            {
                return Err(ModuleError::InvalidManifest(format!(
                    "{id}: 자기 자신을 필요로 합니다."
                )));
            }
        }
        Ok(registry)
    }

    #[cfg(any(test, feature = "isolated-validation-candidates"))]
    pub(crate) fn new_isolated_validation_candidates(
        modules: Vec<&'a dyn PatchModule>,
    ) -> Result<Self, ModuleError> {
        let mut registry = Self::new(modules)?;
        registry.scope = ModuleRegistryScope::IsolatedValidationOnly;
        Ok(registry)
    }

    /// Adds independently selected modules without changing whether the
    /// registry is operational or isolated-validation-only.
    pub(crate) fn with_additional_modules(
        self,
        additions: Vec<&'a dyn PatchModule>,
    ) -> Result<Self, ModuleError> {
        let scope = self.scope;
        let mut modules = self.modules.into_values().collect::<Vec<_>>();
        modules.extend(additions);
        let mut registry = Self::new(modules)?;
        registry.scope = scope;
        Ok(registry)
    }

    pub fn module_count(&self) -> usize {
        self.modules.len()
    }

    /// Stable, sorted manifests used by the manager's per-module selection
    /// screen. The registry remains the source of truth for executable scope,
    /// dependency ordering and conflicts.
    pub fn registered_modules(&self) -> Vec<ModuleManifest> {
        self.modules
            .values()
            .map(|module| module.manifest().clone())
            .collect()
    }

    pub fn registered_ids(&self) -> BTreeSet<String> {
        self.modules.keys().cloned().collect()
    }

    /// Collects external resource declarations only from modules that survived
    /// dependency expansion and official-solution exclusion in `prepare`.
    pub fn external_resource_mutations_for(
        &self,
        active_module_ids: &[String],
    ) -> Result<Vec<ExternalResourceMutation>, ModuleError> {
        let mut mutations = Vec::new();
        for id in active_module_ids {
            let module = self
                .modules
                .get(id)
                .ok_or_else(|| ModuleError::UnknownModule(id.clone()))?;
            mutations.extend(module.external_resource_mutations());
        }
        Ok(mutations)
    }

    /// Returns the exact ASAR paths that must be loaded from the official
    /// source for this selection plus paths owned by the previous ledger.
    /// Previous-only paths are included so an omitted module is removed by
    /// rebuilding from the official source in the shared transaction.
    pub fn file_scope_for(
        &self,
        selection: &BTreeSet<String>,
        previous_ledger: Option<&ModuleLedger>,
    ) -> Result<BTreeSet<String>, ModuleError> {
        let mut paths = BTreeSet::new();
        for id in selection {
            let module = self
                .modules
                .get(id)
                .ok_or_else(|| ModuleError::UnknownModule(id.clone()))?;
            let scope = module.file_scope();
            if scope.is_empty() || scope.iter().any(|path| !valid_artifact_path(path)) {
                return Err(ModuleError::InvalidManifest(format!(
                    "{id}: 파일 적용 범위가 비어 있거나 안전하지 않습니다."
                )));
            }
            paths.extend(scope);
        }
        if let Some(previous) = previous_ledger {
            for record in previous.records.values() {
                if record
                    .file_paths
                    .iter()
                    .any(|path| !valid_artifact_path(path))
                {
                    return Err(ModuleError::InvalidLedger(format!(
                        "{}: 과거 ledger 파일 경로가 올바르지 않습니다.",
                        record.id
                    )));
                }
                paths.extend(record.file_paths.iter().cloned());
            }
        }
        Ok(paths)
    }

    pub fn status_label(&self) -> &'static str {
        if self.scope == ModuleRegistryScope::IsolatedValidationOnly {
            return "03 개발 검증 후보 · 설치 승인 전";
        }
        if self.modules.is_empty() {
            "03 · 수정 모듈 없음 · NOT_REQUIRED"
        } else {
            "03 검증 모듈 등록됨 · 설치 상태 검사 필요"
        }
    }

    pub fn status_json(&self) -> Value {
        let isolated_validation_only = self.scope == ModuleRegistryScope::IsolatedValidationOnly;
        let registered_modules = self
            .modules
            .iter()
            .map(|(id, module)| {
                let manifest = module.manifest();
                let review = &manifest.review;
                json!({
                    "id": id,
                    "title": manifest.title,
                    "revision": manifest.revision,
                    "dependencies": manifest.dependencies,
                    "conflicts": manifest.conflicts,
                    "requiredAnchors": manifest.required_anchors,
                    "changedFiles": review.changed_files,
                    "composableFilePaths": module.composable_file_scope(),
                    "discoverySources": review.discovery_sources.iter().map(|source| source.code()).collect::<Vec<_>>(),
                    "discoveryReference": review.discovery_reference,
                    "target": review.target,
                    "purpose": review.purpose,
                    "reproductionConditions": review.reproduction_conditions,
                    "applicabilityConditions": review.applicability_conditions,
                    "performanceEvidence": review.performance_evidence,
                    "preVerification": review.pre_verification,
                    "postVerification": review.post_verification,
                    "officialResolutionCriteria": review.official_resolution_criteria,
                    "removalRestoreConditions": review.removal_restore_conditions,
                    "runtimeToggle": false,
                    "activationPath": "MANAGER_COMMON_TRANSACTION"
                })
            })
            .collect::<Vec<_>>();
        json!({
            "status": if isolated_validation_only { "VALIDATION_CANDIDATES_ONLY" } else if self.modules.is_empty() { "NOT_REQUIRED" } else { "VERIFIED_FIX_MODULES_REGISTERED" },
            "registrationScope": if isolated_validation_only { "ISOLATED_VALIDATION_ONLY" } else { "USER_REQUESTED_FIXES_ONLY" },
            "registeredModuleCount": self.modules.len(),
            "registeredModules": registered_modules,
            "newInstallEnabled": !isolated_validation_only && !self.modules.is_empty(),
            "newInstallPolicy": if isolated_validation_only {
                "ISOLATED_CANDIDATE_CHECKS_ONLY"
            } else if self.modules.is_empty() {
                "NO_REGISTERED_USER_REQUESTED_MODULES"
            } else {
                "STRUCTURE_AND_MODULE_LEDGER_CHECKED"
            },
            "sharedTransactionPathImplemented": true,
            "managerModuleSelectionAvailable": !isolated_validation_only && !self.modules.is_empty(),
            "commandLineModuleSelectionAvailable": !isolated_validation_only && !self.modules.is_empty(),
            "isolatedValidationApplyAvailable": isolated_validation_only,
            "storageNamespace": STORAGE_NAMESPACE,
            "legacyFlixRecords": "PRESERVED_SEPARATELY"
        })
    }

    pub fn inspect(&self, evidence: &BTreeMap<String, ModuleEvidence>) -> Vec<ModuleInspection> {
        self.modules
            .iter()
            .map(|(id, module)| {
                let evidence = evidence.get(id).cloned().unwrap_or_default();
                ModuleInspection {
                    module_id: id.clone(),
                    status: inspect_module(module.manifest(), &evidence),
                    reason: inspection_reason(module.manifest(), &evidence),
                }
            })
            .collect()
    }

    pub fn evidence_for_source(
        &self,
        source: &ModuleArtifact,
        previous_ledger: Option<&ModuleLedger>,
    ) -> BTreeMap<String, ModuleEvidence> {
        self.modules
            .iter()
            .map(|(id, module)| {
                let mut evidence = module.inspect_source(source);
                if let Some(record) = previous_ledger.and_then(|ledger| ledger.records.get(id)) {
                    evidence.applied_revision = Some(record.revision);
                }
                (id.clone(), evidence)
            })
            .collect()
    }

    pub fn plan(
        &self,
        selection: &BTreeSet<String>,
        evidence: &BTreeMap<String, ModuleEvidence>,
    ) -> Result<ModulePlan, ModuleError> {
        for id in selection {
            let module = self
                .modules
                .get(id)
                .ok_or_else(|| ModuleError::UnknownModule(id.clone()))?;
            let status = inspect_module(
                module.manifest(),
                &evidence.get(id).cloned().unwrap_or_default(),
            );
            if !matches!(
                status,
                ModuleStatus::Needed | ModuleStatus::Applied | ModuleStatus::UpdateAvailable
            ) {
                return Err(ModuleError::NotApplicable {
                    module: id.clone(),
                    status,
                });
            }
        }
        for id in selection {
            let module = self
                .modules
                .get(id)
                .ok_or_else(|| ModuleError::UnknownModule(id.clone()))?;
            for conflict in &module.manifest().conflicts {
                if selection.contains(conflict) {
                    return Err(ModuleError::Conflict {
                        first: id.clone(),
                        second: conflict.clone(),
                    });
                }
            }
        }
        for id in selection {
            let module = self
                .modules
                .get(id)
                .ok_or_else(|| ModuleError::UnknownModule(id.clone()))?;
            for dependency in &module.manifest().dependencies {
                if selection.contains(dependency) {
                    continue;
                }
                let dependency_evidence = evidence.get(dependency).cloned().unwrap_or_default();
                let dependency_status =
                    inspect_module(self.modules[dependency].manifest(), &dependency_evidence);
                if dependency_status == ModuleStatus::OfficiallySolved {
                    continue;
                }
                if dependency_evidence.applied_revision.is_none() {
                    return Err(ModuleError::MissingDependency {
                        module: id.clone(),
                        dependency: dependency.clone(),
                    });
                }
                if matches!(
                    dependency_status,
                    ModuleStatus::Incompatible | ModuleStatus::NotRequired
                ) {
                    return Err(ModuleError::MissingDependency {
                        module: id.clone(),
                        dependency: dependency.clone(),
                    });
                }
            }
        }

        let mut ordered_roots = selection.iter().cloned().collect::<Vec<_>>();
        ordered_roots.sort_by_key(|id| (self.modules[id].manifest().order, id.clone()));
        let mut state = BTreeMap::<String, u8>::new();
        let mut ordered_ids = Vec::new();
        for id in ordered_roots {
            self.visit(&id, selection, &mut state, &mut ordered_ids)?;
        }
        Ok(ModulePlan {
            ordered_ids,
            excluded_ids: Vec::new(),
        })
    }

    /// Returns the bounded ASAR paths needed to inspect the isolated
    /// validation registry. This does not expose the candidates to the
    /// production registry or make them installable.
    #[cfg(feature = "isolated-validation-candidates")]
    pub(crate) fn validation_candidate_file_scope(&self) -> BTreeSet<String> {
        self.modules
            .values()
            .flat_map(|module| module.file_scope())
            .collect()
    }

    fn visit(
        &self,
        id: &str,
        selection: &BTreeSet<String>,
        state: &mut BTreeMap<String, u8>,
        ordered: &mut Vec<String>,
    ) -> Result<(), ModuleError> {
        match state.get(id).copied().unwrap_or_default() {
            2 => return Ok(()),
            1 => return Err(ModuleError::DependencyCycle(id.into())),
            _ => {}
        }
        state.insert(id.into(), 1);
        let manifest = self
            .modules
            .get(id)
            .ok_or_else(|| ModuleError::UnknownModule(id.into()))?
            .manifest();
        let mut dependencies = manifest
            .dependencies
            .iter()
            .filter(|dependency| selection.contains(*dependency))
            .cloned()
            .collect::<Vec<_>>();
        dependencies.sort_by_key(|dependency| {
            (
                self.modules[dependency].manifest().order,
                dependency.clone(),
            )
        });
        for dependency in dependencies {
            self.visit(&dependency, selection, state, ordered)?;
        }
        state.insert(id.into(), 2);
        ordered.push(id.into());
        Ok(())
    }

    /// Rebuilds from the official source for installs, updates, composition
    /// changes, and removal. No module bytes are persisted until every preview
    /// and verification succeeds.
    pub fn prepare(
        &self,
        official_source: &ModuleArtifact,
        selection: &BTreeSet<String>,
        evidence: &BTreeMap<String, ModuleEvidence>,
        previous_ledger: Option<&ModuleLedger>,
    ) -> Result<PreparedModulePlan, ModuleError> {
        let mut current_evidence = self.evidence_for_source(official_source, previous_ledger);
        for (id, supplied) in evidence {
            let current = current_evidence.entry(id.clone()).or_default();
            current.issue_reproduced |= supplied.issue_reproduced;
            current.source_structure_inspected |= supplied.source_structure_inspected;
            current.official_solution_structure_matches |=
                supplied.official_solution_structure_matches;
            current.official_solution_acceptance_passed |=
                supplied.official_solution_acceptance_passed;
            current.applied_revision = supplied.applied_revision.or(current.applied_revision);
            current
                .anchor_occurrences
                .extend(supplied.anchor_occurrences.clone());
        }
        if let Some(previous) = previous_ledger {
            for (id, record) in &previous.records {
                let Some(module) = self.modules.get(id) else {
                    continue;
                };
                let mut paths = module.file_scope();
                paths.sort();
                paths.dedup();
                if !record.file_paths.is_empty() && record.file_paths != paths {
                    return Err(ModuleError::InvalidLedger(format!(
                        "{id}: 적용 기록의 파일 범위가 모듈 manifest와 다릅니다."
                    )));
                }
                current_evidence
                    .entry(id.clone())
                    .or_default()
                    .applied_revision = Some(record.revision);
            }
        }

        let mut active = selection.clone();
        let mut excluded = BTreeSet::new();
        for id in selection {
            let module = self
                .modules
                .get(id)
                .ok_or_else(|| ModuleError::UnknownModule(id.clone()))?;
            if inspect_module(
                module.manifest(),
                &current_evidence.get(id).cloned().unwrap_or_default(),
            ) == ModuleStatus::OfficiallySolved
            {
                active.remove(id);
                excluded.insert(id.clone());
            }
        }

        // Rebuild from the official source, so an already-applied dependency
        // must be replayed in this same generation unless the official source
        // itself passed the dependency's explicit solved check.
        loop {
            let mut add_dependencies = Vec::new();
            for id in &active {
                let module = self
                    .modules
                    .get(id)
                    .ok_or_else(|| ModuleError::UnknownModule(id.clone()))?;
                for dependency in &module.manifest().dependencies {
                    let dependency_module = self
                        .modules
                        .get(dependency)
                        .ok_or_else(|| ModuleError::UnknownModule(dependency.clone()))?;
                    let dependency_evidence = current_evidence
                        .get(dependency)
                        .cloned()
                        .unwrap_or_default();
                    match inspect_module(dependency_module.manifest(), &dependency_evidence) {
                        ModuleStatus::OfficiallySolved => {
                            excluded.insert(dependency.clone());
                        }
                        ModuleStatus::Needed
                        | ModuleStatus::Applied
                        | ModuleStatus::UpdateAvailable => {
                            if !active.contains(dependency) {
                                add_dependencies.push(dependency.clone());
                            }
                        }
                        status => {
                            return Err(ModuleError::MissingDependency {
                                module: id.clone(),
                                dependency: format!("{} ({})", dependency, status.code()),
                            })
                        }
                    }
                }
            }
            let before = active.len();
            active.extend(add_dependencies);
            if active.len() == before {
                break;
            }
        }

        let mut plan = self.plan(&active, &current_evidence)?;
        plan.excluded_ids = excluded.into_iter().collect();
        let mut staged = official_source.clone();
        let mut ledger = ModuleLedger::default();
        let mut allowed_paths: BTreeSet<String> = previous_ledger
            .map(|ledger| {
                ledger
                    .records
                    .values()
                    .flat_map(|record| record.file_paths.iter().cloned())
                    .collect()
            })
            .unwrap_or_default();
        let mut path_owners = BTreeMap::<String, Vec<String>>::new();
        let mut module_paths = BTreeMap::<String, BTreeSet<String>>::new();
        for id in &plan.ordered_ids {
            let module = self
                .modules
                .get(id)
                .ok_or_else(|| ModuleError::UnknownModule(id.clone()))?;
            let paths = module.file_scope().into_iter().collect::<BTreeSet<_>>();
            if paths.is_empty() || paths.iter().any(|path| !valid_artifact_path(path)) {
                return Err(ModuleError::InvalidManifest(format!(
                    "{id}: 파일 적용 범위가 비어 있거나 안전하지 않습니다."
                )));
            }
            let composable_paths = module
                .composable_file_scope()
                .into_iter()
                .collect::<BTreeSet<_>>();
            for path in &paths {
                if let Some(owners) = path_owners.get(path) {
                    let every_owner_allows_composition = composable_paths.contains(path)
                        && owners.iter().all(|owner_id| {
                            self.modules[owner_id]
                                .composable_file_scope()
                                .iter()
                                .any(|shared| shared == path)
                        });
                    if !every_owner_allows_composition {
                        return Err(ModuleError::InvalidManifest(format!(
                            "{}: 모듈 간 파일 적용 범위가 겹칩니다. 모든 소유 모듈이 이 경로의 독립 조합을 명시해야 합니다.",
                            path
                        )));
                    }
                }
                path_owners
                    .entry(path.clone())
                    .or_default()
                    .push(id.clone());
            }
            allowed_paths.extend(paths.iter().cloned());
            module_paths.insert(id.clone(), paths);
        }
        let read_only_context = official_source
            .files
            .keys()
            .cloned()
            .collect::<BTreeSet<_>>();

        for id in &plan.ordered_ids {
            let module = self
                .modules
                .get(id)
                .ok_or_else(|| ModuleError::UnknownModule(id.clone()))?;
            let before = staged.clone();
            let candidate =
                module
                    .preview(&staged)
                    .map_err(|reason| ModuleError::ModuleFailed {
                        module: id.clone(),
                        phase: "preview",
                        reason,
                    })?;
            let permitted = module_paths
                .get(id)
                .expect("scope collected for planned module");
            if candidate
                .files
                .keys()
                .any(|path| !allowed_paths.contains(path) && !read_only_context.contains(path))
            {
                return Err(ModuleError::ModuleFailed {
                    module: id.clone(),
                    phase: "scope",
                    reason: "생성 결과가 등록된 모듈 파일 범위를 벗어났습니다.".into(),
                });
            }
            let all_paths = before
                .files
                .keys()
                .chain(candidate.files.keys())
                .cloned()
                .collect::<BTreeSet<_>>();
            if all_paths.iter().any(|path| {
                before.files.get(path) != candidate.files.get(path) && !permitted.contains(path)
            }) {
                return Err(ModuleError::ModuleFailed {
                    module: id.clone(),
                    phase: "scope",
                    reason: "모듈이 다른 모듈 소유 파일을 변경했습니다.".into(),
                });
            }
            module
                .verify(&candidate)
                .map_err(|reason| ModuleError::ModuleFailed {
                    module: id.clone(),
                    phase: "verify",
                    reason,
                })?;
            let source_slice = ModuleArtifact {
                files: official_source
                    .files
                    .iter()
                    .filter(|(path, _)| permitted.contains(*path))
                    .map(|(path, bytes)| (path.clone(), bytes.clone()))
                    .collect(),
            };
            let result_slice = ModuleArtifact {
                files: candidate
                    .files
                    .iter()
                    .filter(|(path, _)| permitted.contains(*path))
                    .map(|(path, bytes)| (path.clone(), bytes.clone()))
                    .collect(),
            };
            ledger.records.insert(
                id.clone(),
                ModuleRecord {
                    id: id.clone(),
                    revision: module.manifest().revision,
                    source_sha256: source_slice.sha256(),
                    result_sha256: result_slice.sha256(),
                    file_paths: permitted.iter().cloned().collect(),
                },
            );
            staged = candidate;
        }
        // A shared source file can receive several independently verified
        // anchors. Persist the final composed result digest for every owner so
        // no record describes an intermediate version of that shared file.
        for record in ledger.records.values_mut() {
            let permitted = record.file_paths.iter().cloned().collect::<BTreeSet<_>>();
            let result_slice = ModuleArtifact {
                files: staged
                    .files
                    .iter()
                    .filter(|(path, _)| permitted.contains(*path))
                    .map(|(path, bytes)| (path.clone(), bytes.clone()))
                    .collect(),
            };
            record.result_sha256 = result_slice.sha256();
        }
        Ok(PreparedModulePlan {
            artifact: staged,
            ledger,
            ordered_ids: plan.ordered_ids,
            excluded_ids: plan.excluded_ids,
            file_paths: allowed_paths,
        })
    }

    #[cfg(test)]
    pub fn reconcile(
        &self,
        official_source: &ModuleArtifact,
        selection: &BTreeSet<String>,
        evidence: &BTreeMap<String, ModuleEvidence>,
        previous_ledger: Option<&ModuleLedger>,
        persistence: &mut dyn ModulePersistence,
    ) -> Result<ModuleLedger, ModuleError> {
        let prepared = self.prepare(official_source, selection, evidence, previous_ledger)?;
        let staged = prepared.artifact;
        let ledger = prepared.ledger;
        if let Err(reason) = persistence.commit(&staged, (!ledger.is_empty()).then_some(&ledger)) {
            return match persistence.rollback(official_source, previous_ledger) {
                Ok(()) => Err(ModuleError::PersistenceRolledBack(reason)),
                Err(rollback_reason) => Err(ModuleError::RecoveryRequired {
                    reason,
                    rollback_reason,
                }),
            };
        }
        Ok(ledger)
    }
}

impl Default for ModuleRegistry<'_> {
    fn default() -> Self {
        Self::empty()
    }
}

/// Production Patch 03 contains only directly requested modules whose pinned
/// host structure and generated output checks have passed. Legacy Flix records
/// remain handled by the separate compatibility path.
pub fn production_registry() -> ModuleRegistry<'static> {
    requested_label_candidates::production_requested_module_registry()
        .with_additional_modules(player_convenience::production_modules())
        .expect("verified Patch 03 player convenience manifests must be valid")
}

#[path = "patch03_registry_candidates.rs"]
mod requested_label_candidates;

#[path = "patch03_player_convenience.rs"]
mod player_convenience;

#[cfg(test)]
pub(crate) fn test_requested_label_registry() -> ModuleRegistry<'static> {
    requested_label_candidates::test_requested_label_registry()
}

#[cfg(feature = "isolated-validation-candidates")]
pub(crate) fn isolated_validation_candidate_registry() -> ModuleRegistry<'static> {
    requested_label_candidates::isolated_validation_candidate_registry()
        .with_additional_modules(player_convenience::isolated_validation_modules())
        .expect("Patch 03 player convenience candidate manifests must be valid")
}

/// The remote-focus candidate was discovered during code review rather than
/// requested by the user. Keep its verified implementation available to
/// regression/E2E tests without exposing it as an operating Patch 03 module.
#[cfg(test)]
pub(crate) fn test_remote_focus_registry() -> ModuleRegistry<'static> {
    static REMOTE_FOCUS_MODULE: std::sync::LazyLock<RemoteFocusBatchModule> =
        std::sync::LazyLock::new(RemoteFocusBatchModule::new);
    ModuleRegistry::new(vec![&*REMOTE_FOCUS_MODULE])
        .expect("built-in Patch 03 module manifest must be valid")
}

#[cfg(test)]
const REMOTE_FOCUS_MODULE_ID: &str = "dino.patch03.module.remote-focus-mutation-scope";
#[cfg(test)]
const REMOTE_FOCUS_FILE: &str = "src/player.js";
#[cfg(test)]
const REMOTE_FOCUS_SETTINGS_FILE: &str = "src/dino-settings.js";
#[cfg(test)]
const REMOTE_FOCUS_HELPER_START: &str = "function makeRemoteFocusable(root = document) {";
#[cfg(test)]
const REMOTE_FOCUS_OLD_SELECTOR_LINE: &str = "  root.querySelectorAll('.anime-card, .continue-card, .history-card, .download-card, .episode-row, .schedule-card, article[data-id]').forEach(el => {";
#[cfg(test)]
const REMOTE_FOCUS_OLD_OBSERVER_LINE: &str = "new MutationObserver(records => { for (const record of records) for (const node of record.addedNodes) if (node.nodeType === 1) makeRemoteFocusable(node.parentElement || node); }).observe(document.body, { childList: true, subtree: true });";
#[cfg(test)]
const REMOTE_FOCUS_FIXED_HELPER_ANCHOR: &str = "if (root.nodeType === 1 && root.matches(selector)) mark(root);";
#[cfg(test)]
const REMOTE_FOCUS_FIXED_OBSERVER_ANCHOR: &str = "makeRemoteFocusable(node);";
#[cfg(test)]
const REMOTE_FOCUS_SETTINGS_ANCHOR: &str = "    const modules = new Map();";

#[cfg(test)]
struct RemoteFocusBatchModule {
    manifest: ModuleManifest,
}

#[cfg(test)]
impl RemoteFocusBatchModule {
    fn new() -> Self {
        Self {
            manifest: ModuleManifest {
                id: REMOTE_FOCUS_MODULE_ID.into(),
                title: "대량 화면 접근성 탐색 비용 개선".into(),
                revision: 1,
                order: 10,
                dependencies: Vec::new(),
                conflicts: Vec::new(),
                required_anchors: vec![
                    "src/player.js:makeRemoteFocusable-parent-query".into(),
                    "src/player.js:observer-parent-rescan".into(),
                    "src/dino-settings.js:patch03-module-registry".into(),
                ],
                review: ModuleReview {
                    discovery_sources: vec![
                        ModuleDiscoverySource::CodeReview,
                        ModuleDiscoverySource::RegressionTest,
                    ],
                    discovery_reference: "tests/patch03-remote-focus-observer.test.cjs#official-source-batch-reproduction".into(),
                    target: "공식 src/player.js의 동적 카드 접근성 MutationObserver".into(),
                    purpose: "한 MutationRecord에 여러 형제 카드가 추가되면 각 카드마다 부모 목록 전체를 다시 querySelectorAll하여 N개 카드에서 N²개 항목을 훑습니다. 추가된 노드의 하위 트리만 처리하고 대상 루트 자체도 표시해 목록 전체 재탐색을 없앱니다.".into(),
                    reproduction_conditions: vec![
                        "공식 v0.5.67 src/player.js에서 makeRemoteFocusable의 부모 목록 검색과 observer의 node.parentElement 호출이 각각 정확히 한 번 존재합니다.".into(),
                        "동일 MutationRecord에 같은 목록으로 추가된 카드가 100개 이상 들어옵니다.".into(),
                    ],
                    changed_files: vec![REMOTE_FOCUS_FILE.into(), REMOTE_FOCUS_SETTINGS_FILE.into()],
                    applicability_conditions: vec![
                        "결함 helper 및 observer 연결점이 모두 유일하고 UTF-8 JavaScript여야 합니다.".into(),
                        "구조가 바뀌었거나 일부만 일치하는 원본은 적용하지 않습니다.".into(),
                    ],
                    performance_evidence: vec![
                        "동일 합성 DOM 배치의 전체 형제 후보 방문은 수정 전 100/500/1000 추가 노드에서 20,000/500,000/2,000,000회로 계측됐습니다. 수정 후 부모 전체 목록 재탐색은 0회이며, 추가된 루트와 하위 대상의 국소 탐색은 유지합니다. 이는 구조 방문 수이며 Electron CPU·RAM·실제 화면 표시 시간 측정은 아닙니다.".into(),
                    ],
                    pre_verification: vec![
                        "공식 v0.5.67 ASAR SHA-256 5C48586F0DC7A2F00A099315D8915813590DA25533B0E6861B32A6E139A89786의 카드와 회차 행이 각각 한 개씩인 격리 DOM에서 100/500/1000개 배치의 부모 후보 방문 수가 20000/500000/2000000임을 재현합니다.".into(),
                    ],
                    post_verification: vec![
                        "대상 루트와 각 추가 노드를 한 번씩 표시하고 형제 목록 재탐색이 발생하지 않는지 확인합니다.".into(),
                        "Enter/Space 접근성 표식과 이미 표시된 노드의 idempotence를 유지합니다.".into(),
                    ],
                    official_resolution_criteria: vec![
                        "공식 src/player.js가 이 모듈의 검증된 helper와 observer 구현을 그대로 포함하고, 동일 배치 계측 수용 검사가 통과하면 이 모듈을 제외합니다.".into(),
                    ],
                    removal_restore_conditions: vec![
                        "공식 해결 구조가 검증되면 해당 모듈만 생성 결과에서 빼고 공통 트랜잭션으로 공식 원본을 재생성·복원합니다.".into(),
                    ],
                },
            },
        }
    }

    fn old_anchor_counts(source: &str) -> (usize, usize) {
        (
            source.matches(REMOTE_FOCUS_OLD_SELECTOR_LINE).count(),
            source.matches(REMOTE_FOCUS_OLD_OBSERVER_LINE).count(),
        )
    }

    fn fixed_anchor_counts(source: &str) -> (usize, usize) {
        (
            source.matches(REMOTE_FOCUS_FIXED_HELPER_ANCHOR).count(),
            source.matches(REMOTE_FOCUS_FIXED_OBSERVER_ANCHOR).count(),
        )
    }

    fn fixed_helper_source(eol: &str) -> String {
        [
            "function makeRemoteFocusable(root = document) {",
            "  const selector = '.anime-card, .continue-card, .history-card, .download-card, .episode-row, .schedule-card, article[data-id]';",
            "  const mark = el => {",
            "    if (el.hasAttribute('data-remote-card')) return;",
            "    el.setAttribute('data-remote-card', ''); if (!el.hasAttribute('tabindex')) el.tabIndex = 0;",
            "  };",
            "  if (root.nodeType === 1 && root.matches(selector)) mark(root);",
            "  root.querySelectorAll(selector).forEach(mark);",
            "}",
        ]
        .join(eol)
    }

    fn fixed_observer_source(eol: &str) -> String {
        format!(
            "new MutationObserver(records => {{{eol}  for (const record of records) for (const node of record.addedNodes) if (node.nodeType === 1) makeRemoteFocusable(node);{eol}}}).observe(document.body, {{ childList: true, subtree: true }});"
        )
    }

    fn fixed_solution_matches(source: &str) -> bool {
        let normalized = source.replace("\r\n", "\n");
        let Some(helper_start) = normalized.find(REMOTE_FOCUS_HELPER_START) else {
            return false;
        };
        let Some(helper_end) = normalized[helper_start..]
            .find("\n}")
            .map(|offset| helper_start + offset + 2)
        else {
            return false;
        };
        normalized[helper_start..helper_end] == Self::fixed_helper_source("\n")
            && normalized.matches(&Self::fixed_observer_source("\n")).count() == 1
    }

    fn replace_helper(source: &str) -> Result<String, String> {
        if source.matches(REMOTE_FOCUS_HELPER_START).count() != 1 {
            return Err("공식 remote-focus helper 연결점이 없거나 중복됐습니다.".into());
        }
        if source.matches(REMOTE_FOCUS_OLD_SELECTOR_LINE).count() != 1 {
            return Err("공식 remote-focus 목록 검색 연결점이 없거나 중복됐습니다.".into());
        }
        let start = source
            .find(REMOTE_FOCUS_HELPER_START)
            .ok_or_else(|| "공식 remote-focus helper 연결점을 찾지 못했습니다.".to_owned())?;
        let close = source[start..]
            .find("\n}")
            .map(|offset| start + offset + 2)
            .ok_or_else(|| "remote-focus helper 종료 구조를 확인하지 못했습니다.".to_owned())?;
        let eol = if source.contains("\r\n") { "\r\n" } else { "\n" };
        let replacement = Self::fixed_helper_source(eol);
        let mut candidate = String::with_capacity(source.len() + replacement.len());
        candidate.push_str(&source[..start]);
        candidate.push_str(&replacement);
        candidate.push_str(&source[close..]);
        Ok(candidate)
    }
}

#[cfg(test)]
impl PatchModule for RemoteFocusBatchModule {
    fn manifest(&self) -> &ModuleManifest {
        &self.manifest
    }

    fn file_scope(&self) -> Vec<String> {
        vec![REMOTE_FOCUS_FILE.into(), REMOTE_FOCUS_SETTINGS_FILE.into()]
    }

    fn inspect_source(&self, source: &ModuleArtifact) -> ModuleEvidence {
        let Some(bytes) = source.files.get(REMOTE_FOCUS_FILE) else {
            return ModuleEvidence {
                source_structure_inspected: true,
                ..ModuleEvidence::default()
            };
        };
        let mut evidence = ModuleEvidence {
            source_structure_inspected: true,
            ..ModuleEvidence::default()
        };
        let Ok(text) = std::str::from_utf8(bytes) else {
            return evidence;
        };
        let (helper_count, observer_count) = Self::old_anchor_counts(text);
        let (fixed_helper_count, fixed_observer_count) = Self::fixed_anchor_counts(text);
        let settings_count = source
            .files
            .get(REMOTE_FOCUS_SETTINGS_FILE)
            .and_then(|bytes| std::str::from_utf8(bytes).ok())
            .map_or(0, |settings| settings.matches(REMOTE_FOCUS_SETTINGS_ANCHOR).count());
        evidence.anchor_occurrences = BTreeMap::from([
            (
                self.manifest.required_anchors[0].clone(),
                helper_count,
            ),
            (
                self.manifest.required_anchors[1].clone(),
                observer_count,
            ),
            (
                self.manifest.required_anchors[2].clone(),
                settings_count,
            ),
        ]);
        evidence.issue_reproduced = helper_count == 1 && observer_count == 1 && settings_count == 1;
        let solved = helper_count == 0
            && observer_count == 0
            && fixed_helper_count == 1
            && fixed_observer_count == 1
            && settings_count == 1
            && Self::fixed_solution_matches(text);
        evidence.official_solution_structure_matches = solved;
        // Only the exact helper and observer body emitted by this module can
        // inherit its regression acceptance. Similar-looking upstream code is
        // incompatible until separately reviewed and tested.
        evidence.official_solution_acceptance_passed = solved;
        evidence
    }

    fn preview(&self, source: &ModuleArtifact) -> Result<ModuleArtifact, String> {
        let bytes = source
            .files
            .get(REMOTE_FOCUS_FILE)
            .ok_or_else(|| "공식 player.js가 없습니다.".to_owned())?;
        let text = std::str::from_utf8(bytes)
            .map_err(|_| "공식 player.js가 UTF-8 JavaScript가 아닙니다.".to_owned())?;
        if Self::old_anchor_counts(text) != (1, 1) {
            return Err("검토된 대량 카드 탐색 결함이 구조적으로 재현되지 않아 적용을 중단했습니다.".into());
        }
        let mut candidate = Self::replace_helper(text)?;
        if candidate.matches(REMOTE_FOCUS_OLD_OBSERVER_LINE).count() != 1 {
            return Err("공식 MutationObserver 연결점이 없거나 중복됐습니다.".into());
        }
        let eol = if candidate.contains("\r\n") { "\r\n" } else { "\n" };
        let replacement = Self::fixed_observer_source(eol);
        candidate = candidate.replacen(REMOTE_FOCUS_OLD_OBSERVER_LINE, &replacement, 1);
        let settings_bytes = source
            .files
            .get(REMOTE_FOCUS_SETTINGS_FILE)
            .ok_or_else(|| "Patch 01·02 내부 설정 파일이 없어 모듈 상태를 연결할 수 없습니다.".to_owned())?;
        let settings = std::str::from_utf8(settings_bytes)
            .map_err(|_| "DinoPatch 설정 파일이 UTF-8이 아닙니다.".to_owned())?;
        if settings.matches(REMOTE_FOCUS_SETTINGS_ANCHOR).count() != 1
            || settings.contains(REMOTE_FOCUS_MODULE_ID)
        {
            return Err("DinoPatch 설정 모듈 연결점이 없거나 이미 등록돼 있습니다.".into());
        }
        let registration = format!(
            "{REMOTE_FOCUS_SETTINGS_ANCHOR}\n    registerPatch03Module({{\n      id: '{REMOTE_FOCUS_MODULE_ID}',\n      title: '대량 화면 접근성 탐색 비용 개선',\n      summary: '대량 카드 추가 때 전체 목록을 반복 탐색하지 않고 새 노드만 처리합니다.',\n      discovery: '공식 v0.5.67 MutationObserver 배치 재현 및 방문 수 계측',\n      target: 'src/player.js의 동적 카드 접근성 탐색',\n      performanceEvidence: '합성 DOM에서 전체 형제 후보 방문은 수정 전 100/500/1000 추가 노드에서 20000/500000/2000000회, 수정 후 부모 전체 목록 재탐색은 0회입니다. 추가 노드 하위 탐색은 유지되며 실제 Electron 시간·CPU·RAM 측정은 아닙니다.',\n      state: 'APPLIED',\n      compatibility: '검토한 player.js 연결점과 DinoPatch 설정 구조가 각각 한 번 존재',\n      reason: '',\n      officialResolution: 'NOT_SOLVED',\n      restartRequired: true\n    }});"
        );
        let settings_candidate = settings.replacen(REMOTE_FOCUS_SETTINGS_ANCHOR, &registration, 1);
        let mut artifact = source.clone();
        artifact
            .files
            .insert(REMOTE_FOCUS_FILE.into(), candidate.into_bytes());
        artifact
            .files
            .insert(REMOTE_FOCUS_SETTINGS_FILE.into(), settings_candidate.into_bytes());
        Ok(artifact)
    }

    fn verify(&self, candidate: &ModuleArtifact) -> Result<(), String> {
        let text = candidate
            .files
            .get(REMOTE_FOCUS_FILE)
            .and_then(|bytes| std::str::from_utf8(bytes).ok())
            .ok_or_else(|| "수정된 player.js가 없거나 UTF-8이 아닙니다.".to_owned())?;
        let (helper, observer) = Self::fixed_anchor_counts(text);
        if helper != 1
            || observer != 1
            || text.contains("makeRemoteFocusable(node.parentElement || node)")
            || !Self::fixed_solution_matches(text)
        {
            return Err("수정 후 노드 범위 또는 MutationObserver 연결을 검증하지 못했습니다.".into());
        }
        let settings = candidate
            .files
            .get(REMOTE_FOCUS_SETTINGS_FILE)
            .and_then(|bytes| std::str::from_utf8(bytes).ok())
            .ok_or_else(|| "DinoPatch 설정 파일이 없거나 UTF-8이 아닙니다.".to_owned())?;
        if settings.matches(REMOTE_FOCUS_MODULE_ID).count() != 1
            || !settings.contains("state: 'APPLIED'")
            || !settings.contains("restartRequired: true")
        {
            return Err("내부 DinoPatch 설정에 실제 적용 모듈 상태가 연결되지 않았습니다.".into());
        }
        Ok(())
    }
}

fn inspect_module(manifest: &ModuleManifest, evidence: &ModuleEvidence) -> ModuleStatus {
    if evidence.official_solution_structure_matches
        && evidence.official_solution_acceptance_passed
        && !evidence.issue_reproduced
    {
        return ModuleStatus::OfficiallySolved;
    }
    if evidence.source_structure_inspected && !evidence.issue_reproduced {
        return ModuleStatus::Incompatible;
    }
    if let Some(applied) = evidence.applied_revision {
        return if applied == manifest.revision {
            ModuleStatus::Applied
        } else if applied < manifest.revision {
            ModuleStatus::UpdateAvailable
        } else {
            ModuleStatus::Incompatible
        };
    }
    if !evidence.issue_reproduced {
        return ModuleStatus::NotRequired;
    }
    let anchors_compatible = !manifest.required_anchors.is_empty()
        && manifest
            .required_anchors
            .iter()
            .all(|anchor| evidence.anchor_occurrences.get(anchor).copied() == Some(1));
    if anchors_compatible {
        ModuleStatus::Needed
    } else {
        ModuleStatus::Incompatible
    }
}

fn inspection_reason(manifest: &ModuleManifest, evidence: &ModuleEvidence) -> String {
    match inspect_module(manifest, evidence) {
        ModuleStatus::NotRequired => "등록된 공식 앱 문제가 현재 원본에서 재현되지 않았습니다.".into(),
        ModuleStatus::OfficiallySolved => "공식 구조와 수용 기준에서 해결을 확인했습니다.".into(),
        ModuleStatus::Incompatible => "필수 구조 연결점이 없거나 유일하지 않습니다.".into(),
        ModuleStatus::Needed => "문제가 재현됐고 필수 구조 연결점이 유일합니다.".into(),
        ModuleStatus::Applied => "현재 모듈 개정판이 적용 기록과 일치합니다.".into(),
        ModuleStatus::UpdateAvailable => "모듈 개정판을 갱신할 수 있습니다.".into(),
    }
}

fn validate_manifest(manifest: &ModuleManifest) -> Result<(), ModuleError> {
    if !valid_module_id(&manifest.id)
        || manifest.title.trim().is_empty()
        || manifest.title.len() > 160
        || manifest.revision == 0
        || manifest.required_anchors.is_empty()
        || manifest
            .required_anchors
            .iter()
            .any(|anchor| anchor.trim().is_empty() || anchor.len() > 256)
    {
        return Err(ModuleError::InvalidManifest(
            "모듈 식별자, 이름, 개정 또는 구조 연결점이 올바르지 않습니다.".into(),
        ));
    }
    let review = &manifest.review;
    let review_lists = [
        &review.reproduction_conditions,
        &review.applicability_conditions,
        &review.pre_verification,
        &review.post_verification,
        &review.official_resolution_criteria,
        &review.removal_restore_conditions,
    ];
    let valid_review_text = |value: &str| {
        !value.trim().is_empty()
            && value.chars().count() <= 512
            && !value.chars().any(char::is_control)
    };
    if review.discovery_sources.is_empty()
        || review.discovery_sources.iter().collect::<BTreeSet<_>>().len()
            != review.discovery_sources.len()
        || !valid_review_reference(&review.discovery_reference)
        || !valid_review_text(&review.target)
        || !valid_review_text(&review.purpose)
        || review.changed_files.is_empty()
        || review.changed_files.len() > 128
        || review.changed_files.iter().any(|path| !valid_artifact_path(path))
        || review.changed_files.iter().collect::<BTreeSet<_>>().len() != review.changed_files.len()
        || review_lists.iter().any(|items| {
            items.is_empty()
                || items.len() > 32
                || items.iter().any(|item| !valid_review_text(item))
        })
    {
        return Err(ModuleError::InvalidManifest(format!(
            "{}: 결함 발견 근거, 적용 조건, 전후 검사, 공식 해결 기준 또는 복원 정보가 비어 있거나 올바르지 않습니다.",
            manifest.id
        )));
    }
    for list in [&manifest.dependencies, &manifest.conflicts] {
        let mut unique = BTreeSet::new();
        if list
            .iter()
            .any(|id| !valid_module_id(id) || id == &manifest.id || !unique.insert(id))
        {
            return Err(ModuleError::InvalidManifest(format!(
                "{}: 의존성 또는 충돌 목록이 올바르지 않습니다.",
                manifest.id
            )));
        }
    }
    Ok(())
}

fn valid_review_reference(value: &str) -> bool {
    !value.trim().is_empty()
        && value.len() <= 512
        && !value.starts_with('/')
        && !value.starts_with('\\')
        && !value.contains('\\')
        && !value.chars().any(char::is_control)
        && !value
            .as_bytes()
            .get(1)
            .is_some_and(|byte| *byte == b':')
        && value
            .split('/')
            .all(|part| !part.is_empty() && part != "." && part != "..")
}

pub(crate) fn valid_module_id(id: &str) -> bool {
    let Some(suffix) = id.strip_prefix(MODULE_ID_PREFIX) else {
        return false;
    };
    !suffix.is_empty()
        && suffix.len() <= 64
        && suffix.bytes().all(|byte| {
            byte.is_ascii_lowercase() || byte.is_ascii_digit() || matches!(byte, b'-' | b'.')
        })
}

fn valid_sha256(value: &str) -> bool {
    value.len() == 64 && value.bytes().all(|byte| byte.is_ascii_hexdigit())
}

fn valid_artifact_path(path: &str) -> bool {
    !path.is_empty()
        && path.len() <= 512
        && !path.starts_with('/')
        && !path.contains('\\')
        && path.split('/').all(|part| {
            !part.is_empty()
                && part != "."
                && part != ".."
                && part
                    .bytes()
                    .all(|byte| byte.is_ascii_alphanumeric() || b"._-@".contains(&byte))
        })
        && path != "package.json"
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum ModuleError {
    InvalidManifest(String),
    InvalidLedger(String),
    DuplicateModule(String),
    UnknownModule(String),
    NotApplicable {
        module: String,
        status: ModuleStatus,
    },
    MissingDependency {
        module: String,
        dependency: String,
    },
    Conflict {
        first: String,
        second: String,
    },
    DependencyCycle(String),
    ModuleFailed {
        module: String,
        phase: &'static str,
        reason: String,
    },
    #[cfg(test)]
    PersistenceRolledBack(String),
    #[cfg(test)]
    RecoveryRequired {
        reason: String,
        rollback_reason: String,
    },
}

impl fmt::Display for ModuleError {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(formatter, "{self:?}")
    }
}

impl std::error::Error for ModuleError {}

#[cfg(test)]
mod tests {
    use super::*;

    fn test_review(changed_file: String) -> ModuleReview {
        ModuleReview {
            discovery_sources: vec![ModuleDiscoverySource::RegressionTest],
            discovery_reference: "tests/patch03-module-review-fixture".into(),
            target: "격리 fixture의 app renderer anchor".into(),
            purpose: "검증된 회귀를 고치고 기존 동작을 보존합니다.".into(),
            reproduction_conditions: vec!["고정 fixture에서 기준 동작을 재현합니다.".into()],
            changed_files: vec![changed_file],
            applicability_conditions: vec!["필수 구조 연결점이 정확히 한 번 존재합니다.".into()],
            performance_evidence: Vec::new(),
            pre_verification: vec!["공식 원본 fixture의 기준 결과를 기록합니다.".into()],
            post_verification: vec!["수정 후 기대 결과와 기존 동작 보존을 확인합니다.".into()],
            official_resolution_criteria: vec!["원본 구조와 수용 검사가 함께 통과하면 제외합니다.".into()],
            removal_restore_conditions: vec!["공식 원본에서 재생성하고 공통 트랜잭션으로 복원합니다.".into()],
        }
    }

    struct VirtualModule {
        manifest: ModuleManifest,
        marker: &'static str,
        fail_preview: bool,
        fail_verify: bool,
    }

    impl VirtualModule {
        fn new(
            id: &str,
            order: u16,
            dependencies: &[&str],
            conflicts: &[&str],
            marker: &'static str,
        ) -> Self {
            let changed_file = format!("virtual/{id}");
            Self {
                manifest: ModuleManifest {
                    id: id.into(),
                    title: id.into(),
                    revision: 1,
                    order,
                    dependencies: dependencies.iter().map(|item| (*item).into()).collect(),
                    conflicts: conflicts.iter().map(|item| (*item).into()).collect(),
                    required_anchors: vec!["src/app.js:requested-anchor".into()],
                    review: test_review(changed_file),
                },
                marker,
                fail_preview: false,
                fail_verify: false,
            }
        }
    }

    impl PatchModule for VirtualModule {
        fn manifest(&self) -> &ModuleManifest {
            &self.manifest
        }
        fn file_scope(&self) -> Vec<String> {
            vec![format!("virtual/{}", self.manifest.id)]
        }
        fn preview(&self, source: &ModuleArtifact) -> Result<ModuleArtifact, String> {
            if self.fail_preview {
                return Err("preview failure".into());
            }
            let mut candidate = source.clone();
            candidate.files.insert(
                format!("virtual/{}", self.manifest.id),
                self.marker.as_bytes().to_vec(),
            );
            Ok(candidate)
        }
        fn verify(&self, candidate: &ModuleArtifact) -> Result<(), String> {
            if self.fail_verify
                || candidate
                    .files
                    .get(&format!("virtual/{}", self.manifest.id))
                    != Some(&self.marker.as_bytes().to_vec())
            {
                return Err("verification failure".into());
            }
            Ok(())
        }
    }

    #[derive(Default)]
    struct MemoryPersistence {
        artifact: Option<ModuleArtifact>,
        ledger: Option<ModuleLedger>,
        fail_commit: bool,
        fail_rollback: bool,
        commits: usize,
        rollbacks: usize,
    }

    impl ModulePersistence for MemoryPersistence {
        fn commit(
            &mut self,
            artifact: &ModuleArtifact,
            ledger: Option<&ModuleLedger>,
        ) -> Result<(), String> {
            self.commits += 1;
            self.artifact = Some(artifact.clone());
            self.ledger = ledger.cloned();
            if self.fail_commit {
                Err("commit failed after staging".into())
            } else {
                Ok(())
            }
        }
        fn rollback(
            &mut self,
            original: &ModuleArtifact,
            previous_ledger: Option<&ModuleLedger>,
        ) -> Result<(), String> {
            self.rollbacks += 1;
            if self.fail_rollback {
                return Err("rollback failed".into());
            }
            self.artifact = Some(original.clone());
            self.ledger = previous_ledger.cloned();
            Ok(())
        }
    }

    fn source() -> ModuleArtifact {
        ModuleArtifact {
            files: BTreeMap::from([("src/app.js".into(), b"official".to_vec())]),
        }
    }

    fn needed_evidence(module: &VirtualModule) -> ModuleEvidence {
        ModuleEvidence {
            issue_reproduced: true,
            anchor_occurrences: BTreeMap::from([(module.manifest.required_anchors[0].clone(), 1)]),
            ..Default::default()
        }
    }

    fn make_registry<'a>(modules: &[&'a dyn PatchModule]) -> ModuleRegistry<'a> {
        ModuleRegistry::new(modules.to_vec()).expect("valid virtual registry")
    }

    #[test]
    fn production_registry_contains_verified_requested_modules() {
        let registry = production_registry();
        assert_eq!(registry.module_count(), 11);
        assert_eq!(registry.status_label(), "03 검증 모듈 등록됨 · 설치 상태 검사 필요");
        assert_eq!(registry.status_json()["status"], "VERIFIED_FIX_MODULES_REGISTERED");
        assert_eq!(
            registry.status_json()["registrationScope"],
            "USER_REQUESTED_FIXES_ONLY"
        );
        let ids = registry.registered_ids();
        assert_eq!(ids, BTreeSet::from([
            "dino.patch03.module.korean-catalog-tags".into(),
            "dino.patch03.module.korean-genre-labels".into(),
            "dino.patch03.module.home-rail-drag-hover-scope".into(),
            "dino.patch03.module.history-group-by-work".into(),
            "dino.patch03.module.continue-resume-position-details".into(),
            "dino.patch03.module.related-works-navigation".into(),
            "dino.patch03.module.weekly-schedule-sort".into(),
            "dino.patch03.module.episode-korean-subtitle-availability".into(),
            "dino.patch03.module.op-ed-skip-shortcut".into(),
            "dino.patch03.module.korean-episode-title-display".into(),
            "dino.patch03.module.korean-subtitle-track-priority".into(),
        ]));
        assert_eq!(registry.status_json()["registeredModules"].as_array().unwrap().len(), 11);
        assert_eq!(registry.status_json()["newInstallEnabled"], true);
        assert_eq!(registry.status_json()["newInstallPolicy"], "STRUCTURE_AND_MODULE_LEDGER_CHECKED");
        assert_eq!(registry.status_json()["sharedTransactionPathImplemented"], true);
        assert_eq!(registry.status_json()["managerModuleSelectionAvailable"], true);
        assert_eq!(registry.status_json()["commandLineModuleSelectionAvailable"], true);
        assert_eq!(ModuleLedger::default().to_json(), None);
        assert!(
            ModuleLedger::from_json(&json!({"compositionId":"03","status":"APPLIED"})).is_err()
        );
    }

    #[test]
    fn unrequested_remote_focus_candidate_remains_available_only_to_regression_tests() {
        let module = RemoteFocusBatchModule::new();
        let registry = make_registry(&[&module]);
        assert_eq!(registry.module_count(), 1);
        assert_eq!(registry.status_json()["status"], "VERIFIED_FIX_MODULES_REGISTERED");
        assert_eq!(registry.status_json()["registeredModules"][0]["id"], REMOTE_FOCUS_MODULE_ID);
        assert_eq!(registry.status_json()["registeredModules"][0]["changedFiles"], json!([REMOTE_FOCUS_FILE, REMOTE_FOCUS_SETTINGS_FILE]));
        assert!(registry.status_json()["registeredModules"][0]["performanceEvidence"][0]
            .as_str().is_some_and(|value| value.contains("부모 전체 목록 재탐색은 0회")));
    }

    fn remote_focus_source(source: &str) -> ModuleArtifact {
        ModuleArtifact {
            files: BTreeMap::from([
                (REMOTE_FOCUS_FILE.into(), source.as_bytes().to_vec()),
                (
                    REMOTE_FOCUS_SETTINGS_FILE.into(),
                    REMOTE_FOCUS_SETTINGS_ANCHOR.as_bytes().to_vec(),
                ),
            ]),
        }
    }

    fn official_remote_focus_fixture() -> &'static str {
        "function makeRemoteFocusable(root = document) {\n  root.querySelectorAll('.anime-card, .continue-card, .history-card, .download-card, .episode-row, .schedule-card, article[data-id]').forEach(el => {\n    if (el.hasAttribute('data-remote-card')) return;\n    el.setAttribute('data-remote-card', ''); if (!el.hasAttribute('tabindex')) el.tabIndex = 0;\n  });\n}\nnew MutationObserver(records => { for (const record of records) for (const node of record.addedNodes) if (node.nodeType === 1) makeRemoteFocusable(node.parentElement || node); }).observe(document.body, { childList: true, subtree: true });"
    }

    #[test]
    fn official_remote_focus_batch_defect_is_structurally_detected_and_module_reduces_scope() {
        let module = RemoteFocusBatchModule::new();
        let registry = make_registry(&[&module]);
        let source = remote_focus_source(official_remote_focus_fixture());
        let evidence = registry.evidence_for_source(&source, None);
        let inspection = registry.inspect(&evidence);
        assert_eq!(inspection.len(), 1);
        assert_eq!(inspection[0].status, ModuleStatus::Needed);

        let selection = BTreeSet::from([REMOTE_FOCUS_MODULE_ID.to_owned()]);
        let prepared = registry
            .prepare(&source, &selection, &BTreeMap::new(), None)
            .expect("reviewed upstream anchors should produce the module");
        let candidate = std::str::from_utf8(&prepared.artifact.files[REMOTE_FOCUS_FILE]).unwrap();
        let settings_candidate = std::str::from_utf8(&prepared.artifact.files[REMOTE_FOCUS_SETTINGS_FILE]).unwrap();
        assert!(candidate.contains(REMOTE_FOCUS_FIXED_HELPER_ANCHOR));
        assert!(candidate.contains(REMOTE_FOCUS_FIXED_OBSERVER_ANCHOR));
        assert!(settings_candidate.contains("performanceEvidence: '합성 DOM에서 전체 형제 후보 방문"));
        assert!(!candidate.contains("makeRemoteFocusable(node.parentElement || node)"));
        assert_eq!(prepared.ledger.records[REMOTE_FOCUS_MODULE_ID].revision, 1);
        assert_eq!(
            prepared.ledger.records[REMOTE_FOCUS_MODULE_ID].file_paths,
            vec![REMOTE_FOCUS_SETTINGS_FILE, REMOTE_FOCUS_FILE]
        );
    }

    #[test]
    fn official_remote_focus_module_blocks_unknown_structure_and_omits_verified_official_fix() {
        let module = RemoteFocusBatchModule::new();
        let registry = make_registry(&[&module]);
        let module_id = REMOTE_FOCUS_MODULE_ID.to_owned();
        let selection = BTreeSet::from([module_id.clone()]);

        let unknown = remote_focus_source("function makeRemoteFocusable(root) { /* upstream rewrite */ }\n");
        let unknown_evidence = registry.evidence_for_source(&unknown, None);
        assert_eq!(registry.inspect(&unknown_evidence)[0].status, ModuleStatus::Incompatible);
        assert!(registry.prepare(&unknown, &selection, &BTreeMap::new(), None).is_err());

        let missing_target = ModuleArtifact { files: BTreeMap::new() };
        let missing_evidence = registry.evidence_for_source(&missing_target, None);
        assert_eq!(registry.inspect(&missing_evidence)[0].status, ModuleStatus::Incompatible);
        assert!(registry.prepare(&missing_target, &selection, &BTreeMap::new(), None).is_err());

        let old = remote_focus_source(official_remote_focus_fixture());
        let fixed = registry
            .prepare(&old, &selection, &BTreeMap::new(), None)
            .expect("source fix should prepare");
        let accepted_official = remote_focus_source(
            std::str::from_utf8(&fixed.artifact.files[REMOTE_FOCUS_FILE]).unwrap(),
        );
        let solved_evidence = registry.evidence_for_source(&accepted_official, None);
        assert_eq!(registry.inspect(&solved_evidence)[0].status, ModuleStatus::OfficiallySolved);
        let omitted = registry
            .prepare(&accepted_official, &selection, &BTreeMap::new(), None)
            .expect("an accepted official fix must omit the module");
        assert!(omitted.ordered_ids.is_empty());
        assert_eq!(omitted.excluded_ids, vec![module_id]);
        assert!(omitted.ledger.is_empty());
        assert_eq!(omitted.artifact, accepted_official);
    }

    #[test]
    fn registry_exports_review_and_transaction_metadata_without_runtime_toggles() {
        let module = VirtualModule::new("dino.patch03.module.seek-fix", 1, &[], &[], "fix");
        let registry = make_registry(&[&module]);
        let status = registry.status_json();
        assert_eq!(status["status"], "VERIFIED_FIX_MODULES_REGISTERED");
        assert_eq!(status["registeredModuleCount"], 1);
        assert_eq!(status["registeredModules"][0]["id"], module.manifest.id);
        assert_eq!(status["registeredModules"][0]["changedFiles"][0], module.file_scope()[0]);
        assert_eq!(
            status["registeredModules"][0]["discoverySources"][0],
            "REGRESSION_TEST"
        );
        assert!(status["registeredModules"][0]["preVerification"].is_array());
        assert!(status["registeredModules"][0]["performanceEvidence"].is_array());
        assert!(status["registeredModules"][0]["postVerification"].is_array());
        assert_eq!(status["registeredModules"][0]["target"], module.manifest.review.target);
        assert_eq!(status["registeredModules"][0]["purpose"], module.manifest.review.purpose);
        assert_eq!(status["registeredModules"][0]["runtimeToggle"], false);
        assert_eq!(
            status["registeredModules"][0]["activationPath"],
            "MANAGER_COMMON_TRANSACTION"
        );
        assert_eq!(status["sharedTransactionPathImplemented"], true);
        assert_eq!(status["managerModuleSelectionAvailable"], true);
    }

    #[test]
    fn registry_rejects_modules_without_complete_review_or_exact_file_scope() {
        let mut missing_target =
            VirtualModule::new("dino.patch03.module.missing-target", 1, &[], &[], "x");
        missing_target.manifest.review.target.clear();
        assert!(matches!(
            ModuleRegistry::new(vec![&missing_target]),
            Err(ModuleError::InvalidManifest(_))
        ));

        let mut missing_purpose =
            VirtualModule::new("dino.patch03.module.missing-purpose", 1, &[], &[], "x");
        missing_purpose.manifest.review.purpose.clear();
        assert!(matches!(
            ModuleRegistry::new(vec![&missing_purpose]),
            Err(ModuleError::InvalidManifest(_))
        ));

        let mut missing_review = VirtualModule::new(
            "dino.patch03.module.missing-review",
            1,
            &[],
            &[],
            "x",
        );
        missing_review.manifest.review.post_verification.clear();
        assert!(matches!(
            ModuleRegistry::new(vec![&missing_review]),
            Err(ModuleError::InvalidManifest(_))
        ));

        let mut wrong_scope = VirtualModule::new(
            "dino.patch03.module.wrong-scope",
            1,
            &[],
            &[],
            "x",
        );
        wrong_scope
            .manifest
            .review
            .changed_files
            .push("src/other.js".into());
        assert!(matches!(
            ModuleRegistry::new(vec![&wrong_scope]),
            Err(ModuleError::InvalidManifest(_))
        ));

        let mut private_reference = VirtualModule::new(
            "dino.patch03.module.private-reference",
            1,
            &[],
            &[],
            "x",
        );
        private_reference.manifest.review.discovery_reference =
            "C:/Users/test/AppData/Roaming/LilacAnime".into();
        assert!(matches!(
            ModuleRegistry::new(vec![&private_reference]),
            Err(ModuleError::InvalidManifest(_))
        ));
    }

    #[test]
    fn inspection_uses_issue_structure_and_official_acceptance_not_app_version() {
        let module = VirtualModule::new("dino.patch03.module.seek-fix", 1, &[], &[], "fix");
        let registry = make_registry(&[&module]);
        let mut evidence = BTreeMap::new();
        evidence.insert(module.manifest.id.clone(), needed_evidence(&module));
        assert_eq!(registry.inspect(&evidence)[0].status, ModuleStatus::Needed);
        let mut no_issue = evidence.clone();
        no_issue
            .get_mut(&module.manifest.id)
            .unwrap()
            .issue_reproduced = false;
        assert_eq!(
            registry.inspect(&no_issue)[0].status,
            ModuleStatus::NotRequired
        );
        let mut officially_solved = no_issue;
        let solved = officially_solved.get_mut(&module.manifest.id).unwrap();
        solved.official_solution_structure_matches = true;
        solved.official_solution_acceptance_passed = true;
        assert_eq!(
            registry.inspect(&officially_solved)[0].status,
            ModuleStatus::OfficiallySolved
        );
        let mut missing = evidence;
        missing
            .get_mut(&module.manifest.id)
            .unwrap()
            .anchor_occurrences
            .clear();
        assert_eq!(
            registry.inspect(&missing)[0].status,
            ModuleStatus::Incompatible
        );
    }

    #[test]
    fn planning_checks_dependencies_conflicts_cycles_and_stable_order() {
        let first = VirtualModule::new("dino.patch03.module.base", 20, &[], &[], "base");
        let second = VirtualModule::new(
            "dino.patch03.module.child",
            1,
            &["dino.patch03.module.base"],
            &[],
            "child",
        );
        let conflict = VirtualModule::new(
            "dino.patch03.module.conflict",
            2,
            &[],
            &["dino.patch03.module.child"],
            "conflict",
        );
        let registry = make_registry(&[&first, &second, &conflict]);
        let evidence = BTreeMap::from([
            (first.manifest.id.clone(), needed_evidence(&first)),
            (second.manifest.id.clone(), needed_evidence(&second)),
            (conflict.manifest.id.clone(), needed_evidence(&conflict)),
        ]);
        let missing = BTreeSet::from([second.manifest.id.clone()]);
        assert!(matches!(
            registry.plan(&missing, &evidence),
            Err(ModuleError::MissingDependency { .. })
        ));
        let selected = BTreeSet::from([first.manifest.id.clone(), second.manifest.id.clone()]);
        assert_eq!(
            registry.plan(&selected, &evidence).unwrap().ordered_ids,
            vec![first.manifest.id.clone(), second.manifest.id.clone()]
        );
        let conflict_selection =
            BTreeSet::from([second.manifest.id.clone(), conflict.manifest.id.clone()]);
        assert!(matches!(
            registry.plan(&conflict_selection, &evidence),
            Err(ModuleError::Conflict { .. })
        ));
    }

    #[test]
    fn reconcile_applies_verifies_and_persists_namespaced_ledger() {
        let module = VirtualModule::new("dino.patch03.module.seek-fix", 1, &[], &[], "fixed");
        let registry = make_registry(&[&module]);
        let evidence = BTreeMap::from([(module.manifest.id.clone(), needed_evidence(&module))]);
        let mut persistence = MemoryPersistence::default();
        let ledger = registry
            .reconcile(
                &source(),
                &BTreeSet::from([module.manifest.id.clone()]),
                &evidence,
                None,
                &mut persistence,
            )
            .unwrap();
        assert_eq!(persistence.commits, 1);
        assert_eq!(persistence.rollbacks, 0);
        assert_eq!(ledger.records[&module.manifest.id].revision, 1);
        assert_eq!(persistence.ledger.as_ref().unwrap().records, ledger.records);
        assert_eq!(ledger.to_json().unwrap()["namespace"], STORAGE_NAMESPACE);
        assert_eq!(
            ModuleLedger::from_json(&ledger.to_json().unwrap()).unwrap(),
            ledger
        );
    }

    #[test]
    fn reconcile_update_uses_latest_module_revision_and_empty_selection_removes_it() {
        let mut module = VirtualModule::new("dino.patch03.module.seek-fix", 1, &[], &[], "updated");
        module.manifest.revision = 2;
        let registry = make_registry(&[&module]);
        let mut applied = needed_evidence(&module);
        applied.applied_revision = Some(1);
        let evidence = BTreeMap::from([(module.manifest.id.clone(), applied)]);
        assert_eq!(
            registry.inspect(&evidence)[0].status,
            ModuleStatus::UpdateAvailable
        );
        let original = source();
        let mut persistence = MemoryPersistence::default();
        let ledger = registry
            .reconcile(
                &original,
                &BTreeSet::from([module.manifest.id.clone()]),
                &evidence,
                None,
                &mut persistence,
            )
            .unwrap();
        assert_eq!(ledger.records[&module.manifest.id].revision, 2);
        let empty_evidence = BTreeMap::new();
        let removed = registry
            .reconcile(
                &original,
                &BTreeSet::new(),
                &empty_evidence,
                Some(&ledger),
                &mut persistence,
            )
            .unwrap();
        assert!(removed.is_empty());
        assert_eq!(persistence.artifact, Some(original));
        assert!(persistence.ledger.is_none());
    }

    #[test]
    fn preview_verification_and_persist_failures_leave_original_recoverable() {
        let original = source();
        let mut evidence = BTreeMap::new();
        let mut preview_failure =
            VirtualModule::new("dino.patch03.module.preview-fail", 1, &[], &[], "x");
        preview_failure.fail_preview = true;
        let registry = make_registry(&[&preview_failure]);
        evidence.insert(
            preview_failure.manifest.id.clone(),
            needed_evidence(&preview_failure),
        );
        let mut persistence = MemoryPersistence::default();
        assert!(matches!(
            registry.reconcile(
                &original,
                &BTreeSet::from([preview_failure.manifest.id.clone()]),
                &evidence,
                None,
                &mut persistence
            ),
            Err(ModuleError::ModuleFailed {
                phase: "preview",
                ..
            })
        ));
        assert_eq!(persistence.commits, 0);

        let verify_failure = VirtualModule {
            fail_verify: true,
            fail_preview: false,
            ..VirtualModule::new("dino.patch03.module.verify-fail", 1, &[], &[], "x")
        };
        let registry = make_registry(&[&verify_failure]);
        evidence = BTreeMap::from([(
            verify_failure.manifest.id.clone(),
            needed_evidence(&verify_failure),
        )]);
        assert!(matches!(
            registry.reconcile(
                &original,
                &BTreeSet::from([verify_failure.manifest.id.clone()]),
                &evidence,
                None,
                &mut persistence
            ),
            Err(ModuleError::ModuleFailed {
                phase: "verify",
                ..
            })
        ));
        assert_eq!(persistence.commits, 0);

        let module = VirtualModule::new("dino.patch03.module.persist-fail", 1, &[], &[], "x");
        let registry = make_registry(&[&module]);
        evidence = BTreeMap::from([(module.manifest.id.clone(), needed_evidence(&module))]);
        persistence.fail_commit = true;
        assert!(matches!(
            registry.reconcile(
                &original,
                &BTreeSet::from([module.manifest.id.clone()]),
                &evidence,
                None,
                &mut persistence
            ),
            Err(ModuleError::PersistenceRolledBack(_))
        ));
        assert_eq!(persistence.artifact, Some(original.clone()));
        assert_eq!(persistence.rollbacks, 1);
    }

    #[test]
    fn failed_rollback_is_reported_as_recovery_required() {
        let module = VirtualModule::new("dino.patch03.module.rollback-fail", 1, &[], &[], "x");
        let registry = make_registry(&[&module]);
        let evidence = BTreeMap::from([(module.manifest.id.clone(), needed_evidence(&module))]);
        let original = source();
        let mut persistence = MemoryPersistence {
            fail_commit: true,
            fail_rollback: true,
            ..Default::default()
        };
        assert!(matches!(
            registry.reconcile(
                &original,
                &BTreeSet::from([module.manifest.id.clone()]),
                &evidence,
                None,
                &mut persistence
            ),
            Err(ModuleError::RecoveryRequired { .. })
        ));
    }
}

/// Test-only filesystem backend that drives the real ASAR reader/writer and
/// transactional module reconciler. This is intentionally absent from the
/// production module registry and never touches an installed application.
#[cfg(test)]
mod asar_backend_tests {
    use super::*;
    use crate::asar::Archive;
    use serde_json::json;
    use std::{
        fs::{self, File, OpenOptions},
        io::Write,
        path::{Path, PathBuf},
        time::{SystemTime, UNIX_EPOCH},
    };

    const RESOURCE_ROOT: &str = "resources/dino-patch03-test/";

    fn test_review(changed_file: String) -> ModuleReview {
        ModuleReview {
            discovery_sources: vec![ModuleDiscoverySource::RegressionTest],
            discovery_reference: "tests/patch03-asar-backend-fixture".into(),
            target: "격리 ASAR fixture 파일".into(),
            purpose: "모듈 출력과 공식 원본 복원을 검사합니다.".into(),
            reproduction_conditions: vec!["고정 ASAR fixture에서 기준 동작을 재현합니다.".into()],
            changed_files: vec![changed_file],
            applicability_conditions: vec!["필수 구조 연결점이 정확히 한 번 존재합니다.".into()],
            performance_evidence: Vec::new(),
            pre_verification: vec!["공식 원본 fixture와 파일 범위를 기록합니다.".into()],
            post_verification: vec!["결과 ASAR와 원본 복원을 검사합니다.".into()],
            official_resolution_criteria: vec!["원본 구조 및 수용 검사를 함께 통과하면 제외합니다.".into()],
            removal_restore_conditions: vec!["공통 transaction으로 제거하고 원본 SHA를 확인합니다.".into()],
        }
    }

    struct Sandbox(PathBuf);

    impl Sandbox {
        fn new() -> Self {
            let nonce = SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .unwrap_or_default()
                .as_nanos();
            let root = std::env::temp_dir().join(format!(
                "dino-patch03-asar-test-{}-{nonce}",
                std::process::id()
            ));
            fs::create_dir(&root).expect("create isolated ASAR sandbox");
            Self(root)
        }
    }

    impl Drop for Sandbox {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    #[derive(Clone, Copy)]
    enum Operation {
        Replace {
            path: &'static str,
            expected: &'static str,
            replacement: &'static str,
        },
        AddResource {
            path: &'static str,
            contents: &'static [u8],
        },
        RemoveResource {
            path: &'static str,
        },
    }

    struct TestModule {
        manifest: ModuleManifest,
        operation: Operation,
    }

    impl TestModule {
        fn new(id: &str, dependency: Option<&str>, anchor: &str, operation: Operation) -> Self {
            let changed_file = match operation {
                Operation::Replace { path, .. }
                | Operation::AddResource { path, .. }
                | Operation::RemoveResource { path } => path.to_string(),
            };
            Self {
                manifest: ModuleManifest {
                    id: id.into(),
                    title: format!("격리 검사 {id}"),
                    revision: 1,
                    order: if dependency.is_some() { 2 } else { 1 },
                    dependencies: dependency.into_iter().map(str::to_owned).collect(),
                    conflicts: Vec::new(),
                    required_anchors: vec![anchor.into()],
                    review: test_review(changed_file),
                },
                operation,
            }
        }
    }

    fn validate_test_path(path: &str, allow_source: bool) -> Result<(), String> {
        if path.is_empty()
            || path.starts_with('/')
            || path.contains('\\')
            || path
                .split('/')
                .any(|part| part.is_empty() || part == "." || part == "..")
        {
            return Err("검사 모듈 경로가 안전하지 않습니다.".into());
        }
        let allowed = if allow_source {
            matches!(path, "src/app.js" | "src/theme.css")
        } else {
            path.starts_with(RESOURCE_ROOT)
        };
        if !allowed {
            return Err("검사 모듈 경로가 허용된 ASAR 범위를 벗어났습니다.".into());
        }
        Ok(())
    }

    impl PatchModule for TestModule {
        fn manifest(&self) -> &ModuleManifest {
            &self.manifest
        }

        fn file_scope(&self) -> Vec<String> {
            match self.operation {
                Operation::Replace { path, .. }
                | Operation::AddResource { path, .. }
                | Operation::RemoveResource { path } => vec![path.into()],
            }
        }

        fn preview(&self, source: &ModuleArtifact) -> Result<ModuleArtifact, String> {
            let mut result = source.clone();
            match self.operation {
                Operation::Replace {
                    path,
                    expected,
                    replacement,
                } => {
                    validate_test_path(path, true)?;
                    let bytes = result.files.get(path).ok_or("수정 대상이 없습니다.")?;
                    let text = std::str::from_utf8(bytes).map_err(|_| "텍스트 파일이 아닙니다.")?;
                    if text.matches(expected).count() != 1 {
                        return Err("수정 anchor가 없거나 유일하지 않습니다.".into());
                    }
                    result.files.insert(
                        path.into(),
                        text.replacen(expected, replacement, 1).into_bytes(),
                    );
                }
                Operation::AddResource { path, contents } => {
                    validate_test_path(path, false)?;
                    if result
                        .files
                        .insert(path.into(), contents.to_vec())
                        .is_some()
                    {
                        return Err("추가 리소스가 이미 있습니다.".into());
                    }
                }
                Operation::RemoveResource { path } => {
                    validate_test_path(path, false)?;
                    if result.files.remove(path).is_none() {
                        return Err("제거할 모듈 리소스가 없습니다.".into());
                    }
                }
            }
            Ok(result)
        }

        fn verify(&self, candidate: &ModuleArtifact) -> Result<(), String> {
            match self.operation {
                Operation::Replace {
                    path, replacement, ..
                } => {
                    if candidate
                        .files
                        .get(path)
                        .and_then(|bytes| std::str::from_utf8(bytes).ok())
                        .is_some_and(|text| text.contains(replacement))
                    {
                        Ok(())
                    } else {
                        Err("생성된 텍스트 변경이 일치하지 않습니다.".into())
                    }
                }
                Operation::AddResource { path, contents } => {
                    if candidate.files.get(path).map(Vec::as_slice) == Some(contents) {
                        Ok(())
                    } else {
                        Err("추가 리소스가 생성 결과에 없습니다.".into())
                    }
                }
                Operation::RemoveResource { path } => {
                    if !candidate.files.contains_key(path) {
                        Ok(())
                    } else {
                        Err("제거한 리소스가 결과에 남았습니다.".into())
                    }
                }
            }
        }
    }

    /// Test-only persistence adapter. It derives replacements against a
    /// verified official source, writes a staged ASAR through `Archive`,
    /// verifies every undeclared entry, then swaps the ASAR and ledger as one
    /// journaled operation. A failure injected after the ASAR swap exercises
    /// the same reconciler rollback contract without involving product files.
    struct AsarTestPersistence {
        root: PathBuf,
        source_path: PathBuf,
        target_path: PathBuf,
        ledger_path: PathBuf,
        base: ModuleArtifact,
        before_path: Option<PathBuf>,
        before_ledger: Option<Vec<u8>>,
        fail_after_asar_swap: bool,
    }

    impl AsarTestPersistence {
        fn new(root: &Path, source_path: PathBuf, base: ModuleArtifact) -> Result<Self, String> {
            let target_path = root.join("resources-app.asar");
            fs::copy(&source_path, &target_path).map_err(|error| error.to_string())?;
            Ok(Self {
                root: root.to_owned(),
                source_path,
                target_path,
                ledger_path: root.join("request-modules.json"),
                base,
                before_path: None,
                before_ledger: None,
                fail_after_asar_swap: false,
            })
        }

        fn archive_sha(&self) -> String {
            let bytes = fs::read(&self.target_path).expect("read isolated target ASAR");
            format!("{:X}", Sha256::digest(bytes))
        }

        fn read_candidate(&self) -> Result<ModuleArtifact, String> {
            let archive = Archive::open(&self.target_path).map_err(|error| error.to_string())?;
            let mut files = BTreeMap::new();
            for path in self.base.files.keys() {
                files.insert(
                    path.clone(),
                    archive.read(path).map_err(|error| error.to_string())?,
                );
            }
            if archive.contains("resources/dino-patch03-test/marker.svg") {
                files.insert(
                    "resources/dino-patch03-test/marker.svg".into(),
                    archive
                        .read("resources/dino-patch03-test/marker.svg")
                        .map_err(|error| error.to_string())?,
                );
            }
            Ok(ModuleArtifact { files })
        }

        fn swap_staged(&self, staged: &Path, backup: &Path) -> Result<(), String> {
            if backup.exists() {
                return Err("기존 격리 트랜잭션 백업이 남아 있습니다.".into());
            }
            fs::rename(&self.target_path, backup).map_err(|error| error.to_string())?;
            if let Err(error) = fs::rename(staged, &self.target_path) {
                let _ = fs::rename(backup, &self.target_path);
                return Err(error.to_string());
            }
            Ok(())
        }

        fn restore_previous(&mut self) -> Result<(), String> {
            let backup = self
                .before_path
                .take()
                .ok_or("격리 복구 백업이 없습니다.")?;
            let restore_stage = self.root.join("rollback-stage.asar");
            fs::copy(&backup, &restore_stage).map_err(|error| error.to_string())?;
            let displaced = self.root.join("failed-candidate.asar");
            self.swap_staged(&restore_stage, &displaced)?;
            if let Some(previous) = self.before_ledger.take() {
                write_atomic(&self.ledger_path, &previous)?;
            } else if self.ledger_path.exists() {
                fs::remove_file(&self.ledger_path).map_err(|error| error.to_string())?;
            }
            if displaced.exists() {
                fs::remove_file(displaced).map_err(|error| error.to_string())?;
            }
            if backup.exists() {
                fs::remove_file(backup).map_err(|error| error.to_string())?;
            }
            let journal = self.root.join("transaction.json");
            if journal.exists() {
                fs::remove_file(journal).map_err(|error| error.to_string())?;
            }
            Ok(())
        }
    }

    fn write_atomic(path: &Path, bytes: &[u8]) -> Result<(), String> {
        let stage = path.with_extension("stage");
        let backup = path.with_extension("previous");
        if stage.exists() {
            return Err("기존 격리 ledger 임시 파일이 남아 있습니다.".into());
        }
        if backup.exists() {
            return Err("기존 격리 ledger 복구 파일이 남아 있습니다.".into());
        }
        let mut file = OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&stage)
            .map_err(|error| error.to_string())?;
        file.write_all(bytes).map_err(|error| error.to_string())?;
        file.sync_all().map_err(|error| error.to_string())?;
        let had_previous = path.exists();
        if had_previous {
            fs::rename(path, &backup).map_err(|error| error.to_string())?;
        }
        if let Err(error) = fs::rename(&stage, path) {
            if had_previous {
                let _ = fs::rename(&backup, path);
            }
            return Err(error.to_string());
        }
        if had_previous {
            fs::remove_file(backup).map_err(|error| error.to_string())?;
        }
        Ok(())
    }

    impl ModulePersistence for AsarTestPersistence {
        fn commit(
            &mut self,
            artifact: &ModuleArtifact,
            ledger: Option<&ModuleLedger>,
        ) -> Result<(), String> {
            if self.before_path.is_some() {
                return Err("이전 격리 트랜잭션이 완료되지 않았습니다.".into());
            }
            for (path, contents) in &self.base.files {
                if artifact.files.get(path) != Some(contents)
                    && !matches!(path.as_str(), "src/app.js" | "src/theme.css")
                {
                    return Err("공식 ASAR의 모듈 비대상 파일 변경을 차단했습니다.".into());
                }
                if !artifact.files.contains_key(path) {
                    return Err("공식 ASAR 파일 제거 요청을 차단했습니다.".into());
                }
            }
            for path in artifact
                .files
                .keys()
                .filter(|path| !self.base.files.contains_key(*path))
            {
                validate_test_path(path, false)?;
            }
            let mut replacements = artifact
                .files
                .iter()
                .filter_map(|(path, contents)| {
                    (self.base.files.get(path) != Some(contents))
                        .then(|| (path.clone(), contents.clone()))
                })
                .collect::<BTreeMap<_, _>>();
            replacements.retain(|path, _| path != "package.json");
            let stage = self.root.join("candidate.asar");
            let official = Archive::open(&self.source_path).map_err(|error| error.to_string())?;
            if replacements.is_empty() {
                fs::copy(&self.source_path, &stage).map_err(|error| error.to_string())?;
            } else {
                official
                    .write_modified(&stage, &replacements)
                    .map_err(|error| error.to_string())?;
            }
            let candidate_archive = Archive::open(&stage).map_err(|error| error.to_string())?;
            let modified = replacements.keys().cloned().collect::<BTreeSet<_>>();
            official
                .verify_unchanged_entries(&candidate_archive, &modified)
                .map_err(|error| error.to_string())?;
            for (path, contents) in &artifact.files {
                if candidate_archive
                    .read(path)
                    .map_err(|error| error.to_string())?
                    != *contents
                {
                    let _ = fs::remove_file(&stage);
                    return Err(format!("생성된 ASAR 내용 확인 실패: {path}"));
                }
            }

            let before_ledger = self
                .ledger_path
                .exists()
                .then(|| fs::read(&self.ledger_path))
                .transpose()
                .map_err(|error| error.to_string())?;
            let old_hash = self.archive_sha();
            let new_hash = format!(
                "{:X}",
                Sha256::digest(fs::read(&stage).map_err(|error| error.to_string())?)
            );
            let ledger_bytes = ledger
                .and_then(ModuleLedger::to_json)
                .map(|value| serde_json::to_vec(&value).unwrap_or_default());
            let journal = json!({
                "namespace": STORAGE_NAMESPACE,
                "oldAsarSha256": old_hash,
                "newAsarSha256": new_hash,
                "oldLedgerSha256": before_ledger.as_ref().map(|bytes| format!("{:X}", Sha256::digest(bytes))),
                "newLedgerSha256": ledger_bytes.as_ref().map(|bytes| format!("{:X}", Sha256::digest(bytes))),
                "phase": "STAGED"
            });
            write_atomic(
                &self.root.join("transaction.json"),
                &serde_json::to_vec(&journal).map_err(|error| error.to_string())?,
            )?;
            self.before_ledger = before_ledger;
            let displaced = self.root.join("swapped-old.asar");
            self.swap_staged(&stage, &displaced)?;
            self.before_path = Some(displaced.clone());
            if self.fail_after_asar_swap {
                self.fail_after_asar_swap = false;
                return Err("검사 전용 ASAR 교체 이후 실패 주입".into());
            }
            if let Some(bytes) = ledger_bytes.as_deref() {
                write_atomic(&self.ledger_path, bytes)?;
            } else if self.ledger_path.exists() {
                fs::remove_file(&self.ledger_path).map_err(|error| error.to_string())?;
            }
            if displaced.exists() {
                fs::remove_file(displaced).map_err(|error| error.to_string())?;
            }
            self.before_path = None;
            self.before_ledger = None;
            let journal_path = self.root.join("transaction.json");
            if journal_path.exists() {
                fs::remove_file(journal_path).map_err(|error| error.to_string())?;
            }
            Ok(())
        }

        fn rollback(
            &mut self,
            original: &ModuleArtifact,
            previous_ledger: Option<&ModuleLedger>,
        ) -> Result<(), String> {
            if original.sha256() != self.base.sha256() {
                return Err("복구 원본 ASAR 식별이 일치하지 않습니다.".into());
            }
            if self.before_path.is_some() {
                self.restore_previous()?;
            } else {
                let stage = self.root.join("rollback-stage.asar");
                fs::copy(&self.source_path, &stage).map_err(|error| error.to_string())?;
                let displaced = self.root.join("failed-candidate.asar");
                self.swap_staged(&stage, &displaced)?;
                if displaced.exists() {
                    fs::remove_file(displaced).map_err(|error| error.to_string())?;
                }
                if let Some(ledger) = previous_ledger.and_then(ModuleLedger::to_json) {
                    write_atomic(
                        &self.ledger_path,
                        &serde_json::to_vec(&ledger).map_err(|error| error.to_string())?,
                    )?;
                } else if self.ledger_path.exists() {
                    fs::remove_file(&self.ledger_path).map_err(|error| error.to_string())?;
                }
            }
            Ok(())
        }
    }

    fn write_test_asar(path: &Path) -> Result<(), String> {
        let package = br#"{"name":"lilacanime-desktop","version":"0.5.test"}"#;
        let app = b"function player(){return 'official'}\n";
        let css = b".player{color:white}\n";
        let files = json!({
            "package.json": {"offset":"0", "size":package.len()},
            "src": {"files": {
                "app.js": {"offset":package.len().to_string(), "size":app.len()},
                "theme.css": {"offset":(package.len()+app.len()).to_string(), "size":css.len()}
            }}
        });
        let serialized =
            serde_json::to_vec(&json!({"files":files})).map_err(|error| error.to_string())?;
        let padding = (4 - serialized.len() % 4) % 4;
        let pickle_size = 8 + serialized.len() + padding;
        let mut file = File::create(path).map_err(|error| error.to_string())?;
        file.write_all(&4u32.to_le_bytes())
            .map_err(|error| error.to_string())?;
        file.write_all(&(pickle_size as u32).to_le_bytes())
            .map_err(|error| error.to_string())?;
        file.write_all(&((pickle_size - 4) as u32).to_le_bytes())
            .map_err(|error| error.to_string())?;
        file.write_all(&(serialized.len() as u32).to_le_bytes())
            .map_err(|error| error.to_string())?;
        file.write_all(&serialized)
            .map_err(|error| error.to_string())?;
        file.write_all(&vec![0u8; padding])
            .map_err(|error| error.to_string())?;
        file.write_all(package).map_err(|error| error.to_string())?;
        file.write_all(app).map_err(|error| error.to_string())?;
        file.write_all(css).map_err(|error| error.to_string())?;
        file.sync_all().map_err(|error| error.to_string())
    }

    fn source_artifact(archive: &Archive) -> Result<ModuleArtifact, String> {
        let files = archive
            .files()
            .into_iter()
            .map(|path| {
                Ok((
                    path.to_owned(),
                    archive.read(path).map_err(|error| error.to_string())?,
                ))
            })
            .collect::<Result<BTreeMap<_, _>, String>>()?;
        Ok(ModuleArtifact { files })
    }

    fn evidence(module: &TestModule) -> ModuleEvidence {
        ModuleEvidence {
            issue_reproduced: true,
            anchor_occurrences: BTreeMap::from([(module.manifest.required_anchors[0].clone(), 1)]),
            ..Default::default()
        }
    }

    fn make_fixture(root: &Path) -> Result<(PathBuf, ModuleArtifact), String> {
        let source_path = root.join("official.asar");
        write_test_asar(&source_path)?;
        let archive = Archive::open(&source_path).map_err(|error| error.to_string())?;
        if archive.version().map_err(|error| error.to_string())? != "0.5.test" {
            return Err("격리 공식 ASAR 앱 식별 검증 실패".into());
        }
        let source = source_artifact(&archive)?;
        Ok((source_path, source))
    }

    #[test]
    #[ignore = "set DINO_PATCH03_TEST_SOURCE_ASAR to an existing generated 01+02 preview ASAR"]
    fn test_only_module_composes_with_patch01_patch02_preview_and_restores_it() -> Result<(), String>
    {
        let source_path = std::env::var_os("DINO_PATCH03_TEST_SOURCE_ASAR")
            .map(PathBuf::from)
            .ok_or_else(|| "DINO_PATCH03_TEST_SOURCE_ASAR is required".to_string())?;
        let archive = Archive::open(&source_path).map_err(|error| error.to_string())?;
        if archive.version().map_err(|error| error.to_string())? != "0.5.67"
            || !archive.contains("electron/adult-catalog-metadata.cjs")
            || !archive.contains("src/integrated-search.js")
        {
            return Err("검사 원본에 01+02 패치 기능이 모두 포함되어 있지 않습니다.".into());
        }
        let source = source_artifact(&archive)?;
        if !source.files.contains_key("src/app.js") {
            return Err("검사 원본에 테스트 수정 대상이 없습니다.".into());
        }

        let sandbox = Sandbox::new();
        let mut persistence =
            AsarTestPersistence::new(&sandbox.0, source_path.clone(), source.clone())?;
        let module = TestModule::new(
            "dino.patch03.module.test-composition",
            None,
            "src/app.js:function titleOf(a)",
            Operation::Replace {
                path: "src/app.js",
                expected: "function titleOf(a)",
                replacement: "/* isolated Patch 03 test */ function titleOf(a)",
            },
        );
        let registry = ModuleRegistry::new(vec![&module]).map_err(|error| error.to_string())?;
        let selected = BTreeSet::from([module.manifest.id.clone()]);
        let evidence = BTreeMap::from([(module.manifest.id.clone(), evidence(&module))]);
        let ledger = registry
            .reconcile(&source, &selected, &evidence, None, &mut persistence)
            .map_err(|error| error.to_string())?;

        let applied = Archive::open(&persistence.target_path).map_err(|error| error.to_string())?;
        assert!(String::from_utf8(
            applied
                .read("src/app.js")
                .map_err(|error| error.to_string())?
        )
        .map_err(|error| error.to_string())?
        .contains("/* isolated Patch 03 test */ function titleOf(a)"));
        for path in [
            "src/integrated-search.js",
            "electron/adult-catalog-metadata.cjs",
        ] {
            assert_eq!(
                applied.read(path).map_err(|error| error.to_string())?,
                source.files[path],
                "the test-only module must preserve the existing Patch 01/02 payload: {path}"
            );
        }

        let removed = registry
            .reconcile(
                &source,
                &BTreeSet::new(),
                &BTreeMap::new(),
                Some(&ledger),
                &mut persistence,
            )
            .map_err(|error| error.to_string())?;
        assert!(removed.is_empty());
        assert_eq!(
            persistence.archive_sha(),
            format!(
                "{:X}",
                Sha256::digest(fs::read(&source_path).map_err(|error| error.to_string())?)
            )
        );
        assert!(!persistence.ledger_path.exists());
        Ok(())
    }

    #[test]
    fn test_modules_write_real_asar_and_removal_rebuilds_from_official_source() -> Result<(), String>
    {
        let sandbox = Sandbox::new();
        let (source_path, source) = make_fixture(&sandbox.0)?;
        let mut persistence =
            AsarTestPersistence::new(&sandbox.0, source_path.clone(), source.clone())?;
        let module_js = TestModule::new(
            "dino.patch03.module.test-js",
            None,
            "src/app.js:function player()",
            Operation::Replace {
                path: "src/app.js",
                expected: "return 'official'",
                replacement: "return 'patched'",
            },
        );
        let module_css = TestModule::new(
            "dino.patch03.module.test-css",
            Some(&module_js.manifest.id),
            "src/theme.css:.player",
            Operation::Replace {
                path: "src/theme.css",
                expected: "color:white",
                replacement: "color:lime",
            },
        );
        let module_resource = TestModule::new(
            "dino.patch03.module.test-resource",
            Some(&module_js.manifest.id),
            "src/app.js:function player()",
            Operation::AddResource {
                path: "resources/dino-patch03-test/marker.svg",
                contents: b"<svg>isolated</svg>",
            },
        );
        let modules: Vec<&dyn PatchModule> =
            vec![&module_js, &module_css, &module_resource];
        let registry = ModuleRegistry::new(modules).map_err(|error| error.to_string())?;
        let mut evidence_map = BTreeMap::new();
        for module in [&module_js, &module_css, &module_resource] {
            evidence_map.insert(module.manifest.id.clone(), evidence(module));
        }
        let only_resource = BTreeSet::from([
            module_js.manifest.id.clone(),
            module_resource.manifest.id.clone(),
        ]);
        let resource_ledger = registry
            .reconcile(
                &source,
                &only_resource,
                &evidence_map,
                None,
                &mut persistence,
            )
            .map_err(|error| error.to_string())?;
        let with_resource =
            Archive::open(&persistence.target_path).map_err(|error| error.to_string())?;
        assert_eq!(
            with_resource
                .read("resources/dino-patch03-test/marker.svg")
                .map_err(|error| error.to_string())?,
            b"<svg>isolated</svg>"
        );
        assert!(persistence.ledger_path.exists());
        assert_eq!(
            ModuleLedger::from_json(
                &serde_json::from_slice(
                    &fs::read(&persistence.ledger_path).map_err(|error| error.to_string())?
                )
                .map_err(|error| error.to_string())?
            )
            .map_err(|error| error.to_string())?,
            resource_ledger
        );

        let combined = BTreeSet::from([
            module_js.manifest.id.clone(),
            module_css.manifest.id.clone(),
            module_resource.manifest.id.clone(),
        ]);
        let combined_ledger = registry
            .reconcile(
                &source,
                &combined,
                &evidence_map,
                Some(&resource_ledger),
                &mut persistence,
            )
            .map_err(|error| error.to_string())?;
        let combined_archive =
            Archive::open(&persistence.target_path).map_err(|error| error.to_string())?;
        assert_eq!(
            combined_archive
                .read("src/app.js")
                .map_err(|error| error.to_string())?,
            b"function player(){return 'patched'}\n"
        );
        assert_eq!(
            combined_archive
                .read("src/theme.css")
                .map_err(|error| error.to_string())?,
            b".player{color:lime}\n"
        );
        assert!(combined_archive.contains("resources/dino-patch03-test/marker.svg"));
        assert!(
            !combined_archive.contains("resources/dino-patch03-test/obsolete.svg"),
            "resource removal must be reflected in the rebuilt ASAR"
        );
        assert_eq!(persistence.ledger_path.exists(), true);
        assert_eq!(
            ModuleLedger::from_json(
                &serde_json::from_slice(
                    &fs::read(&persistence.ledger_path).map_err(|error| error.to_string())?
                )
                .map_err(|error| error.to_string())?
            )
            .map_err(|error| error.to_string())?,
            combined_ledger
        );

        let removed = registry
            .reconcile(
                &source,
                &BTreeSet::new(),
                &BTreeMap::new(),
                Some(&combined_ledger),
                &mut persistence,
            )
            .map_err(|error| error.to_string())?;
        assert!(removed.is_empty());
        assert_eq!(
            persistence.archive_sha(),
            format!(
                "{:X}",
                Sha256::digest(fs::read(&source_path).map_err(|error| error.to_string())?)
            )
        );
        let restored_archive = Archive::open(&persistence.target_path).map_err(|error| error.to_string())?;
        assert!(!restored_archive.contains("resources/dino-patch03-test/marker.svg"));
        assert!(!persistence.ledger_path.exists());
        assert_eq!(
            Archive::open(&persistence.target_path)
                .map_err(|error| error.to_string())?
                .read("src/app.js")
                .map_err(|error| error.to_string())?,
            source.files["src/app.js"]
        );
        Ok(())
    }

    #[test]
    fn failed_test_asar_swap_rolls_back_archive_and_module_ledger() -> Result<(), String> {
        let sandbox = Sandbox::new();
        let (source_path, source) = make_fixture(&sandbox.0)?;
        let original_sha = format!(
            "{:X}",
            Sha256::digest(fs::read(&source_path).map_err(|error| error.to_string())?)
        );
        let mut persistence = AsarTestPersistence::new(&sandbox.0, source_path, source.clone())?;
        persistence.fail_after_asar_swap = true;
        let module = TestModule::new(
            "dino.patch03.module.test-fail-swap",
            None,
            "src/app.js:function player()",
            Operation::Replace {
                path: "src/app.js",
                expected: "return 'official'",
                replacement: "return 'patched'",
            },
        );
        let registry = ModuleRegistry::new(vec![&module]).map_err(|error| error.to_string())?;
        let error = registry
            .reconcile(
                &source,
                &BTreeSet::from([module.manifest.id.clone()]),
                &BTreeMap::from([(module.manifest.id.clone(), evidence(&module))]),
                None,
                &mut persistence,
            )
            .unwrap_err();
        assert!(matches!(error, ModuleError::PersistenceRolledBack(_)));
        assert_eq!(persistence.archive_sha(), original_sha);
        assert!(!persistence.ledger_path.exists());
        assert!(!persistence.root.join("transaction.json").exists());
        assert!(!persistence.root.join("previous.asar").exists());
        assert!(!persistence.root.join("swapped-old.asar").exists());
        Ok(())
    }
}
