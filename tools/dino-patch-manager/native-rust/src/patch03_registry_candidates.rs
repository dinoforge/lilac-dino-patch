use super::*;

#[cfg(any(test, feature = "isolated-validation-candidates"))]
fn isolated_candidate_modules() -> Vec<&'static dyn PatchModule> {
    static GENRE: std::sync::LazyLock<StaticCandidateModule> =
        std::sync::LazyLock::new(StaticCandidateModule::genre_labels);
    static TAGS: std::sync::LazyLock<StaticCandidateModule> =
        std::sync::LazyLock::new(StaticCandidateModule::catalog_tags);
    static HOME_DRAG: std::sync::LazyLock<StaticCandidateModule> =
        std::sync::LazyLock::new(StaticCandidateModule::home_rail_drag);
    static HISTORY_GROUPING: std::sync::LazyLock<StaticCandidateModule> =
        std::sync::LazyLock::new(StaticCandidateModule::history_grouping);
    static CONTINUE_RESUME_DETAILS: std::sync::LazyLock<StaticCandidateModule> =
        std::sync::LazyLock::new(StaticCandidateModule::continue_resume_details);
    static WEEKLY_SORT: std::sync::LazyLock<StaticCandidateModule> =
        std::sync::LazyLock::new(StaticCandidateModule::weekly_schedule_sort);
    static EPISODE_SUBTITLES: std::sync::LazyLock<StaticCandidateModule> =
        std::sync::LazyLock::new(StaticCandidateModule::episode_subtitle_availability);
    static RELATED_WORKS: std::sync::LazyLock<StaticCandidateModule> =
        std::sync::LazyLock::new(StaticCandidateModule::related_works);
    static ASS_DIALOGUE_STYLE: std::sync::LazyLock<StaticCandidateModule> =
        std::sync::LazyLock::new(StaticCandidateModule::ass_plain_dialogue_style);
    vec![
        &*GENRE,
        &*TAGS,
        &*HOME_DRAG,
        &*HISTORY_GROUPING,
        &*CONTINUE_RESUME_DETAILS,
        &*WEEKLY_SORT,
        &*RELATED_WORKS,
        &*EPISODE_SUBTITLES,
        &*ASS_DIALOGUE_STYLE,
    ]
}

/// Unit tests exercise the same registry role used by the isolated developer
/// validation binary; this registry is never the production registry.
#[cfg(test)]
pub(crate) fn test_requested_label_registry() -> ModuleRegistry<'static> {
    ModuleRegistry::new_isolated_validation_candidates(isolated_candidate_modules())
        .expect("test-only Patch 03 candidate manifests must be valid")
}

/// Developer builds may compose these modules only through the isolated
/// validation transaction. The normal product registry remains empty.
#[cfg(feature = "isolated-validation-candidates")]
pub(crate) fn isolated_validation_candidate_registry() -> ModuleRegistry<'static> {
    ModuleRegistry::new_isolated_validation_candidates(isolated_candidate_modules())
        .expect("isolated Patch 03 candidate manifests must be valid")
}

/// Only modules that completed pinned-host, generated-output, and isolated
/// shared-transaction checks are included here. Other candidates remain
/// available through the isolated validation registry.
pub(crate) fn production_requested_module_registry() -> ModuleRegistry<'static> {
    static GENRE: std::sync::LazyLock<StaticCandidateModule> =
        std::sync::LazyLock::new(StaticCandidateModule::genre_labels);
    static TAGS: std::sync::LazyLock<StaticCandidateModule> =
        std::sync::LazyLock::new(StaticCandidateModule::catalog_tags);
    static HOME_DRAG: std::sync::LazyLock<StaticCandidateModule> =
        std::sync::LazyLock::new(StaticCandidateModule::home_rail_drag);
    static HISTORY_GROUPING: std::sync::LazyLock<StaticCandidateModule> =
        std::sync::LazyLock::new(StaticCandidateModule::history_grouping);
    static CONTINUE_RESUME: std::sync::LazyLock<StaticCandidateModule> =
        std::sync::LazyLock::new(StaticCandidateModule::continue_resume_details);
    static RELATED_WORKS: std::sync::LazyLock<StaticCandidateModule> =
        std::sync::LazyLock::new(StaticCandidateModule::related_works);
    static WEEKLY_SORT: std::sync::LazyLock<StaticCandidateModule> =
        std::sync::LazyLock::new(StaticCandidateModule::weekly_schedule_sort);
    static EPISODE_SUBTITLES: std::sync::LazyLock<StaticCandidateModule> =
        std::sync::LazyLock::new(StaticCandidateModule::episode_subtitle_availability);
    ModuleRegistry::new(vec![
        &*GENRE,
        &*TAGS,
        &*HOME_DRAG,
        &*HISTORY_GROUPING,
        &*CONTINUE_RESUME,
        &*RELATED_WORKS,
        &*WEEKLY_SORT,
        &*EPISODE_SUBTITLES,
    ])
        .expect("validated production Patch 03 module manifests must be valid")
}

#[derive(Clone)]
struct CandidateTextEdit {
    path: &'static str,
    anchor_key: &'static str,
    anchor: &'static str,
    replacement: String,
}

struct StaticCandidateModule {
    manifest: ModuleManifest,
    edits: Vec<CandidateTextEdit>,
    resources: BTreeMap<String, Vec<u8>>,
    composable_files: BTreeSet<String>,
}

fn candidate_template_constant(source: &'static str, name: &str) -> &'static str {
    let marker = format!("const {name} = ");
    let mut matches = source.match_indices(&marker);
    let (start, _) = matches
        .next()
        .unwrap_or_else(|| panic!("candidate template constant is missing: {name}"));
    assert!(
        matches.next().is_none(),
        "candidate template constant is duplicated: {name}"
    );
    let tail = &source[start + marker.len()..];
    let delimiter = tail
        .as_bytes()
        .first()
        .copied()
        .unwrap_or_else(|| panic!("candidate string constant is empty: {name}"));
    assert!(
        delimiter == 96 || delimiter == 34 || delimiter == 39,
        "candidate string constant uses unsupported literal byte {delimiter}: {name}"
    );
    let mut escaped = false;
    let mut end = None;
    for (index, byte) in tail.as_bytes().iter().copied().enumerate().skip(1) {
        if escaped {
            escaped = false;
            continue;
        }
        if byte == b'\\' {
            escaped = true;
            continue;
        }
        if byte == delimiter {
            end = Some(index);
            break;
        }
    }
    let end = end.unwrap_or_else(|| panic!("candidate string constant is unterminated: {name}"));
    let value = &tail[1..end];
    assert!(
        !value.contains('\\'),
        "candidate string constant cannot contain escapes: {name}"
    );
    assert!(
        delimiter != 96 || !value.contains("${"),
        "candidate template constant cannot contain interpolation: {name}"
    );
    assert!(
        tail[end + 1..].trim_start().starts_with(';'),
        "candidate string constant is missing its terminator: {name}"
    );
    value
}

impl StaticCandidateModule {
    fn new(
        id: &'static str,
        title: &'static str,
        order: u16,
        edits: Vec<CandidateTextEdit>,
        resources: BTreeMap<String, Vec<u8>>,
        purpose: &'static str,
        reproduction_condition: &'static str,
        specific_applicability_condition: &'static str,
        performance_evidence: &'static str,
        post_verification_condition: &'static str,
        official_resolution_criteria: &'static str,
    ) -> Self {
        let mut changed_files = edits
            .iter()
            .map(|edit| edit.path.to_owned())
            .chain(resources.keys().cloned())
            .collect::<Vec<_>>();
        changed_files.sort();
        changed_files.dedup();
        let required_anchors = edits
            .iter()
            .map(|edit| format!("{}:{}", edit.path, edit.anchor_key))
            .collect();
        let review = ModuleReview {
            discovery_sources: vec![ModuleDiscoverySource::UserRequest],
            discovery_reference: "WORK_STATE.md#v0.2.4-practical-patch03-candidates".into(),
            target: title.into(),
            purpose: purpose.into(),
            reproduction_conditions: vec![reproduction_condition.into()],
            changed_files,
            applicability_conditions: vec![
                "Unknown, missing, duplicate or already-connected host structures are rejected.".into(),
                specific_applicability_condition.into(),
            ],
            performance_evidence: vec![performance_evidence.into()],
            pre_verification: vec![
                "The official source version and pinned SHA-256 are checked before source review.".into(),
                "Every pre-change anchor must occur exactly once and every destination resource must be absent.".into(),
            ],
            post_verification: vec![
                post_verification_condition.into(),
                "Install eligibility is gated by exact target-host structure and generated-output checks; source-only previews do not establish runtime or GUI verification.".into(),
            ],
            official_resolution_criteria: vec![official_resolution_criteria.into()],
            removal_restore_conditions: vec![
                "Regenerate from the verified official source without this module and use the shared transaction to restore.".into(),
            ],
        };
        Self {
            manifest: ModuleManifest {
                id: id.into(),
                title: title.into(),
                revision: 1,
                order,
                dependencies: Vec::new(),
                conflicts: Vec::new(),
                required_anchors,
                review,
            },
            edits,
            resources,
            composable_files: BTreeSet::new(),
        }
    }

    fn with_composable_files(mut self, paths: &[&str]) -> Self {
        self.composable_files
            .extend(paths.iter().map(|path| (*path).to_owned()));
        self
    }

    fn genre_labels() -> Self {
        Self::new(
            "dino.patch03.module.korean-genre-labels",
            "장르 한글 표시",
            10,
            vec![
                CandidateTextEdit {
                    path: "src/app.js",
                    anchor_key: "detail-genre-name",
                    anchor: "escapeHtml(g.name)}</span>",
                    replacement: "escapeHtml(window.__dinoPatch03GenreLabel(g.name))}</span>".into(),
                },
                CandidateTextEdit {
                    path: "src/weekly-schedule.js",
                    anchor_key: "schedule-genre-list",
                    anchor: "...item.genres.slice(0, 2)",
                    replacement: "...item.genres.slice(0, 2).map(genre => window.__dinoPatch03GenreLabel(genre))".into(),
                },
                CandidateTextEdit {
                    path: "src/index.html",
                    anchor_key: "app-script-order",
                    anchor: "<script src=\"app.js\"></script>",
                    replacement: "<script src=\"dino-patch03-korean-genre.js\"></script>\n  <script src=\"app.js\"></script>".into(),
                },
            ],
            BTreeMap::from([(
                "src/dino-patch03-korean-genre.js".into(),
                include_str!("../../../../patches/patch03/modules/korean-genre-labels.js")
                    .as_bytes()
                    .to_vec(),
            )]),
            "Translate known English genre labels in detail and weekly schedule UI, keeping unknown provider labels unchanged.",
            "The fixed official v0.5.67 and v0.5.68 detail and weekly schedule display paths retain raw genre labels instead of localized labels.",
            "Only explicitly known genre labels are translated; unknown provider labels remain unchanged.",
            "No network request or persistent user state is added. Runtime timing and Electron resource use are not measured.",
            "Detail and weekly-schedule labels use the helper exactly once, unknown labels remain unchanged, and the output resources are loaded before their consumers.",
            "Exclude only after official detail and weekly-schedule outputs pass the same known-label, unknown-label, and ordering acceptance checks.",
        )
        .with_composable_files(&["src/app.js", "src/index.html", "src/weekly-schedule.js"])
    }

    fn catalog_tags() -> Self {
        Self::new(
            "dino.patch03.module.korean-catalog-tags",
            "카탈로그 필터 태그 한글 표시",
            20,
            vec![
                CandidateTextEdit {
                    path: "electron/catalog-browser.cjs",
                    anchor_key: "option-display-name-contract",
                    anchor: "const option = (value, name = value) => ({ value: String(value), name: String(name) });",
                    replacement: "const option = (value, name = value) => ({ value: String(value), name: String(name) });\nconst dinoPatch03TagLabel = require('./dino-patch03-korean-tags.cjs');".into(),
                },
                CandidateTextEdit {
                    path: "electron/catalog-browser.cjs",
                    anchor_key: "reanime-tag-facet-options",
                    anchor: "Object.keys(data.tags || {}).sort().map(name => option(name))",
                    replacement: "Object.keys(data.tags || {}).sort((a, b) => dinoPatch03TagLabel(a).localeCompare(dinoPatch03TagLabel(b), 'ko') || a.localeCompare(b)).map(name => option(name, dinoPatch03TagLabel(name)))".into(),
                },
            ],
            BTreeMap::from([(
                "electron/dino-patch03-korean-tags.cjs".into(),
                include_str!("../../../../patches/patch03/modules/korean-catalog-tags.js")
                    .as_bytes()
                    .to_vec(),
            )]),
            "Translate known catalog tag display names and sort by Korean labels while preserving raw filter values.",
            "The fixed official v0.5.67 and v0.5.68 RE:Anime tag facets display and sort raw English labels.",
            "Only explicitly known tag labels are translated; unknown labels and the raw filter values remain unchanged.",
            "No network request, persistent user state, or per-card listener is added. Runtime timing and Electron resource use are not measured.",
            "Tag option display names are localized and sorted by Korean labels while option values keep their raw source identifiers.",
            "Exclude only after official catalog tag display names and ordering pass the same known-label, unknown-label, and raw-value acceptance checks.",
        )
    }

    fn home_rail_drag() -> Self {
        let candidate_source =
            include_str!("../../../../patches/patch03/modules/home-rail-drag.candidate.cjs");
        Self::new(
            "dino.patch03.module.home-rail-drag-hover-scope",
            "홈 가로 목록 드래그 이동",
            31,
            vec![
                CandidateTextEdit {
                    path: "src/app.js",
                    anchor_key: "home-card-hover-request-scope",
                    anchor: candidate_template_constant(candidate_source, "ARTWORK_ANCHOR"),
                    replacement: candidate_template_constant(candidate_source, "ARTWORK_REPLACEMENT").into(),
                },
                CandidateTextEdit {
                    path: "src/app.js",
                    anchor_key: "home-provider-detail-hover-request-scope",
                    anchor: candidate_template_constant(candidate_source, "PROVIDER_HOVER_ANCHOR"),
                    replacement: candidate_template_constant(candidate_source, "PROVIDER_HOVER_REPLACEMENT").into(),
                },
                CandidateTextEdit {
                    path: "src/index.html",
                    anchor_key: "home-drag-helper-script-order",
                    anchor: "<script src=\"app.js\"></script>",
                    replacement: "<script src=\"dino-patch03-home-rail-drag.js\"></script>\n  <script src=\"app.js\"></script>".into(),
                },
            ],
            BTreeMap::from([(
                "src/dino-patch03-home-rail-drag.js".into(),
                include_str!("../../../../patches/patch03/modules/home-rail-drag.js")
                    .as_bytes()
                    .to_vec(),
            )]),
            "Allow mouse dragging of overflowing home poster rails and avoid hover-only artwork/detail requests while the pointer sweeps across cards.",
            "The official card pointerenter path schedules artwork and provider-detail work while a mouse moves across a horizontally overflowing home poster rail.",
            "Only a primary left mouse gesture on an overflowing poster rail can drag; focus, controls, vertical page scrolling, and ordinary card clicks retain their existing paths.",
            "No extra request is added by dragging; the active card's pending hover work is cancelled in O(1), and each subsequently entered card is cancelled through a WeakMap lookup. Drag start does not enumerate the rail; Electron measurements are not available.",
            "A drag cancels pending artwork and provider-detail callbacks, moves only the selected rail, and a deliberate hover after release still runs the existing callbacks.",
            "Exclude only if the official home rail supports equivalent pointer dragging and its card hover path avoids sweep-triggered requests under the same interaction checks.",
        )
        .with_composable_files(&["src/app.js", "src/index.html"])
    }

    fn history_grouping() -> Self {
        Self::new(
            "dino.patch03.module.history-group-by-work",
            "시청 기록 작품별 묶기",
            40,
            vec![
                CandidateTextEdit {
                    path: "src/app.js",
                    anchor_key: "history-list-render-hook",
                    anchor: "}));updateHistorySelectionBar();$('#historyCount').textContent=",
                    replacement: "}));window.__dinoPatch03HistoryGroups?.render(list,state.history,historySelection.active);window.__dinoPatch03HistoryGroups?.setRerender(renderHistory);updateHistorySelectionBar();$('#historyCount').textContent=".into(),
                },
                CandidateTextEdit {
                    path: "src/index.html",
                    anchor_key: "history-group-control",
                    anchor: "<button id=\"selectHistory\" class=\"text-btn\">선택</button>",
                    replacement: "<button id=\"selectHistory\" class=\"text-btn\">선택</button><button id=\"dinoHistoryGroupToggle\" type=\"button\" class=\"text-btn\" aria-pressed=\"false\">작품별 묶기</button>".into(),
                },
                CandidateTextEdit {
                    path: "src/index.html",
                    anchor_key: "history-group-resource-order",
                    anchor: "<script src=\"app.js\"></script>",
                    replacement: "<link rel=\"stylesheet\" href=\"dino-patch03-history-groups.css\">\n  <script src=\"dino-patch03-history-groups.js\"></script>\n  <script src=\"app.js\"></script>".into(),
                },
            ],
            BTreeMap::from([
                (
                    "src/dino-patch03-history-groups.js".into(),
                    include_str!("../../../../patches/patch03/modules/history-grouping.js")
                        .as_bytes()
                        .to_vec(),
                ),
                (
                    "src/dino-patch03-history-groups.css".into(),
                    include_str!("../../../../patches/patch03/modules/history-grouping.css")
                        .as_bytes()
                        .to_vec(),
                ),
            ]),
            "Add opt-in grouped watch-history cards by a validated AniList/MAL work key across providers, or by exact provider-local work ID, plus available season, year, and format identity; keep the latest episode visible and older records individually playable.",
            "The original history renderer creates one card for every episode record and has no opt-in per-work collapsed view.",
            "Only records with the same validated anilist:<positive-id> or mal:<positive-id> key, or the same non-empty provider-local work ID, plus matching normalized season/year/format fields are grouped; title-only and conflicting external identities stay separate and bulk selection returns to individual cards.",
            "No history item is rewritten, deleted, or rekeyed; the view groups existing card nodes and a separate preference flag only. DOM render cost and Electron memory use are not measured.",
            "The latest existing episode card remains visible, older existing cards expand in source order, same provider IDs with different season/year/format remain separate, and the original history array is untouched by rendering.",
            "Exclude only after official history grouping preserves each synced record, distinguishes provider IDs and same-ID season/year/format variants, and retains an equally direct per-episode view under the same checks.",
        )
        .with_composable_files(&["src/app.js", "src/index.html"])
    }

    fn continue_resume_details() -> Self {
        let candidate_source =
            include_str!("../../../../patches/patch03/modules/continue-resume-details.candidate.cjs");
        Self::new(
            "dino.patch03.module.continue-resume-position-details",
            "이어보기 위치 표시 및 저장",
            45,
            vec![
                CandidateTextEdit {
                    path: "src/app.js",
                    anchor_key: "continue-card-render-details",
                    anchor: candidate_template_constant(candidate_source, "RENDER_ANCHOR"),
                    replacement: candidate_template_constant(candidate_source, "RENDER_REPLACEMENT").into(),
                },
                CandidateTextEdit {
                    path: "src/app.js",
                    anchor_key: "continue-live-position-persistence",
                    anchor: candidate_template_constant(candidate_source, "LIVE_POSITION_ANCHOR"),
                    replacement: candidate_template_constant(candidate_source, "LIVE_POSITION_REPLACEMENT").into(),
                },
                CandidateTextEdit {
                    path: "src/app.js",
                    anchor_key: "continue-card-live-progress-details",
                    anchor: candidate_template_constant(candidate_source, "LIVE_CARD_ANCHOR"),
                    replacement: candidate_template_constant(candidate_source, "LIVE_CARD_REPLACEMENT").into(),
                },
                CandidateTextEdit {
                    path: "src/app.js",
                    anchor_key: "continue-resume-exact-context",
                    anchor: candidate_template_constant(candidate_source, "RESUME_CONTEXT_ANCHOR"),
                    replacement: candidate_template_constant(candidate_source, "RESUME_CONTEXT_REPLACEMENT").into(),
                },
                CandidateTextEdit {
                    path: "src/app.js",
                    anchor_key: "continue-resume-duration-retarget",
                    anchor: candidate_template_constant(candidate_source, "RESUME_TARGET_ANCHOR"),
                    replacement: candidate_template_constant(candidate_source, "RESUME_TARGET_REPLACEMENT").into(),
                },
                CandidateTextEdit {
                    path: "src/app.js",
                    anchor_key: "continue-position-save-events",
                    anchor: candidate_template_constant(candidate_source, "SAVE_BIND_ANCHOR"),
                    replacement: candidate_template_constant(candidate_source, "SAVE_BIND_REPLACEMENT").into(),
                },
                CandidateTextEdit {
                    path: "src/index.html",
                    anchor_key: "continue-position-resource-order",
                    anchor: candidate_template_constant(candidate_source, "SCRIPT_ANCHOR"),
                    replacement: candidate_template_constant(candidate_source, "SCRIPT_REPLACEMENT").into(),
                },
            ],
            BTreeMap::from([
                (
                    "src/dino-patch03-continue-resume-details.js".into(),
                    include_str!("../../../../patches/patch03/modules/continue-resume-details.js")
                        .as_bytes()
                        .to_vec(),
                ),
                (
                    "src/dino-patch03-continue-resume-details.css".into(),
                    include_str!("../../../../patches/patch03/modules/continue-resume-details.css")
                        .as_bytes()
                        .to_vec(),
                ),
            ]),
            "Show the stored playback position and duration on continue-watching cards, and flush a changed resume position after seek completion, playback end, or renderer hide/page exit.",
            "History already stores positionSeconds and durationSeconds, but the home card exposes only episode and percent; a seek can finish between periodic history writes.",
            "The module uses only existing history fields and playbackDuration, preserves the official 95 percent restart rule, adds no network or persistent setting, and flushes through the existing saveHistorySoon function on seeked, ended, hidden, and pagehide events.",
            "The runtime adds one time label and four guarded event handlers; DOM, CPU, memory, and Electron performance are not measured.",
            "Cards show an elapsed/total time only when valid saved or live duration data exists; seek/ended/hidden/pagehide save requests are coalesced by work key and integer position/duration without changing the history schema.",
            "Exclude only after the official continue card shows exact elapsed/total playback position and persists seek-complete, playback-end, and renderer-exit progress with the same history-preservation checks.",
        )
        .with_composable_files(&["src/app.js", "src/index.html"])
    }

    fn weekly_schedule_sort() -> Self {
        Self::new(
            "dino.patch03.module.weekly-schedule-sort",
            "요일별 방영표 정렬",
            50,
            vec![
                CandidateTextEdit {
                    path: "src/index.html",
                    anchor_key: "weekly-schedule-sort-control",
                    anchor: "<button id=\"scheduleToday\" type=\"button\">오늘</button>",
                    replacement: "<label class=\"schedule-sort\"><span>정렬</span><select id=\"dinoPatch03ScheduleSort\" aria-label=\"방영표 정렬\" aria-describedby=\"dinoPatch03ScheduleSortStatus\"><option value=\"default\">기본 순서</option><option value=\"time\">방영 시간순</option><option value=\"episode\">회차 번호순</option><option value=\"popularity\">인기 정보순</option><option value=\"score\">평점순</option><option value=\"uploaded\">최신 업로드순</option></select><small id=\"dinoPatch03ScheduleSortStatus\" role=\"status\" aria-live=\"polite\"></small></label><button id=\"scheduleToday\" type=\"button\">오늘</button>".into(),
                },
                CandidateTextEdit {
                    path: "src/index.html",
                    anchor_key: "weekly-schedule-sort-resource-order",
                    anchor: "<script src=\"weekly-schedule.js\"></script>",
                    replacement: "<link rel=\"stylesheet\" href=\"dino-patch03-weekly-sort.css\">\n  <script src=\"dino-patch03-weekly-sort.js\"></script>\n  <script src=\"weekly-schedule.js\"></script>".into(),
                },
                CandidateTextEdit {
                    path: "src/weekly-schedule.js",
                    anchor_key: "weekly-schedule-sort-clear",
                    anchor: "selected = index; expanded = false; items = []; const token = ++request;",
                    replacement: "selected = index; expanded = false; items = []; window.__dinoPatch03WeeklySort?.update(items, false); const token = ++request;".into(),
                },
                CandidateTextEdit {
                    path: "src/weekly-schedule.js",
                    anchor_key: "weekly-schedule-sort-render",
                    anchor: "function render() {\n    rail.replaceChildren(...(expanded ? items : items.slice(0, 6)).map(item => {",
                    replacement: "function render() {\n    const sortedItems = window.__dinoPatch03WeeklySort?.sort(items) || items;\n    rail.replaceChildren(...(expanded ? sortedItems : sortedItems.slice(0, 6)).map(item => {".into(),
                },
                CandidateTextEdit {
                    path: "src/weekly-schedule.js",
                    anchor_key: "weekly-schedule-sort-availability",
                    anchor: "items = result.items; timed = result.timed;",
                    replacement: "items = result.items; timed = result.timed; window.__dinoPatch03WeeklySort?.update(items, timed);".into(),
                },
                CandidateTextEdit {
                    path: "src/weekly-schedule.js",
                    anchor_key: "weekly-schedule-sort-controller",
                    anchor: "more.onclick = () => { expanded = !expanded; render(); };",
                    replacement: "more.onclick = () => { expanded = !expanded; render(); };\n  window.LilacWeeklySchedule = { refresh: () => select(selected), select: index => select(index), setSort: mode => { const accepted = window.__dinoPatch03WeeklySort?.setMode(mode); if (accepted) render(); return Boolean(accepted); }, today: () => select((today.getUTCDay() + 6) % 7) };".into(),
                },
            ],
            BTreeMap::from([
                (
                    "src/dino-patch03-weekly-sort.js".into(),
                    include_str!("../../../../patches/patch03/modules/weekly-schedule-sort.js")
                        .as_bytes()
                        .to_vec(),
                ),
                (
                    "src/dino-patch03-weekly-sort.css".into(),
                    include_str!("../../../../patches/patch03/modules/weekly-schedule-sort.css")
                        .as_bytes()
                        .to_vec(),
                ),
            ]),
            "Add opt-in weekly schedule sort modes for time, episode number, available popularity or score values, and explicit upload timestamps without adding requests or changing provider payloads.",
            "The weekly schedule keeps provider order and exposes no sort choice, even when normalized schedule items already carry comparable time or score information.",
            "Each non-default mode is enabled only when the currently loaded provider response supplies the required field; unknown data stays in original order and is not inferred from title or airing date.",
            "Sorting uses only the already loaded in-memory schedule array and a namespaced preference value; no IPC, network request, media state, or existing schedule cache is changed.",
            "Supported fields sort in the requested direction with stable ties and unknown entries last; switching to a provider response without that field disables the mode and shows the default order without overwriting the saved preference.",
            "Exclude only when the official schedule provides equivalent field-aware sorting with stable ties, unavailable data disabled, unchanged request count, and preserved provider order for unknown fields.",
        )
        .with_composable_files(&["src/index.html", "src/weekly-schedule.js"])
    }

    fn related_works() -> Self {
        Self::new(
            "dino.patch03.module.related-works-navigation",
            "후속·관련 작품 탐색",
            60,
            vec![
                CandidateTextEdit {
                    path: "src/app.js",
                    anchor_key: "related-work-labels",
                    anchor: "function relationLabel(value=''){return String(value).replace(/_/g,' ').toLowerCase().replace(/^./,c=>c.toUpperCase())}",
                    replacement: "function relationLabel(value=''){return window.__dinoPatch03RelatedWorks?.label(value)||String(value).replace(/_/g,' ').toLowerCase().replace(/^./,c=>c.toUpperCase())}".into(),
                },
                CandidateTextEdit {
                    path: "src/app.js",
                    anchor_key: "related-work-group-order",
                    anchor: "function renderRelated(groups){\n  const block=$('#relatedBlock'),tabs=$('#detailContent .detail-tabs');if(!block||!groups.length)return;",
                    replacement: "function renderRelated(groups){\n  groups=window.__dinoPatch03RelatedWorks?.prepare(groups)||groups;\n  const block=$('#relatedBlock'),tabs=$('#detailContent .detail-tabs');if(!block||!groups.length)return;block.classList.add('dino-patch03-related-works');".into(),
                },
                CandidateTextEdit {
                    path: "src/app.js",
                    anchor_key: "related-work-card-type",
                    anchor: "block.replaceChildren(...groups.map(group=>{const el=document.createElement('div');el.className='related-group';el.innerHTML=",
                    replacement: "block.replaceChildren(...groups.map(group=>{const el=document.createElement('div');el.className='related-group';if(group.relationType)el.dataset.relationType=group.relationType;el.innerHTML=".into(),
                },
                CandidateTextEdit {
                    path: "src/index.html",
                    anchor_key: "related-work-resource-order",
                    anchor: "<script src=\"app.js\"></script>",
                    replacement: "<link rel=\"stylesheet\" href=\"dino-patch03-related-works.css\">\n  <script src=\"dino-patch03-related-works.js\"></script>\n  <script src=\"app.js\"></script>".into(),
                },
            ],
            BTreeMap::from([
                (
                    "src/dino-patch03-related-works.js".into(),
                    include_str!("../../../../patches/patch03/modules/related-works.js")
                        .as_bytes()
                        .to_vec(),
                ),
                (
                    "src/dino-patch03-related-works.css".into(),
                    include_str!("../../../../patches/patch03/modules/related-works.css")
                        .as_bytes()
                        .to_vec(),
                ),
            ]),
            "Improve the existing verified related-work view with Korean relation labels, sequel-first grouping, stable-ID duplicate removal, and a compact responsive rail without new lookups or playback changes.",
            "The fixed official detail view groups provider related-work items in provider order and renders raw relation names such as SEQUEL and PREQUEL in English.",
            "Only explicit relation types and stable AniList, MAL, or provider-local IDs are used; unknown relation names and title-only items are preserved.",
            "The module adds no IPC, network request, persistent user data, or background work; DOM layout and Electron resource use are not measured.",
            "Verified relation types appear in stable priority order, duplicate stable IDs are removed only within their group, ambiguous title-only items remain, and the original source arrays are unchanged.",
            "Exclude only after the official detail screen provides equivalent Korean labels, stable sequel-first relation grouping, duplicate handling, and narrow-window layout without extra requests.",
        )
        .with_composable_files(&["src/app.js", "src/index.html"])
    }

    fn episode_subtitle_availability() -> Self {
        Self::new(
            "dino.patch03.module.episode-korean-subtitle-availability",
            "회차별 한글 자막 확인",
            70,
            vec![
                CandidateTextEdit {
                    path: "src/app.js",
                    anchor_key: "episode-subtitle-row-action",
                    anchor: r#"</span></span></button><button class="episode-download" data-download-index="${index}""#,
                    replacement: r#"</span></span></button><span class="dino-episode-subtitle-state" id="dino-episode-subtitle-state-${index}" data-status="unknown">미확인</span><button class="dino-episode-subtitle-check" type="button" data-subtitle-index="${index}" aria-label="${escapeHtml(ep.name)} 한글 자막 확인" aria-describedby="dino-episode-subtitle-state-${index}">확인</button><button class="episode-download" data-download-index="${index}""#.into(),
                },
                CandidateTextEdit {
                    path: "src/app.js",
                    anchor_key: "episode-subtitle-visible-page-mount",
                    anchor: "section.querySelector('.episode-sort').onclick=",
                    replacement: "window.__dinoPatch03EpisodeSubtitleAvailability?.mount(section,{anime,episodes,page,pageSize});\n    section.querySelector('.episode-sort').onclick=".into(),
                },
                CandidateTextEdit {
                    path: "src/index.html",
                    anchor_key: "episode-subtitle-style-order",
                    anchor: "<link rel=\"stylesheet\" href=\"styles.css\" />",
                    replacement: "<link rel=\"stylesheet\" href=\"styles.css\" />\n  <link rel=\"stylesheet\" href=\"dino-patch03-episode-subtitle-availability.css\" />".into(),
                },
                CandidateTextEdit {
                    path: "src/index.html",
                    anchor_key: "episode-subtitle-script-order",
                    anchor: "<script src=\"catalog-browser.js\"></script>",
                    replacement: "<script src=\"dino-patch03-episode-subtitle-availability-core.js\"></script>\n  <script src=\"dino-patch03-episode-subtitle-availability.js\"></script>\n  <script src=\"catalog-browser.js\"></script>".into(),
                },
                CandidateTextEdit {
                    path: "electron/main.cjs",
                    anchor_key: "episode-subtitle-availability-ipc",
                    anchor: "ipcMain.handle('provider:subtitle-tracks', (_, episode) => reanimeSubtitleTracks(episode));",
                    replacement: r#"ipcMain.handle('provider:subtitle-tracks', (_, episode) => reanimeSubtitleTracks(episode));
  const dinoPatch03SubtitleAvailabilityControllers = new Map();
  ipcMain.handle('dino-patch03:subtitle-availability', async (_, request = {}) => {
    const requestId = String(request?.requestId || '');
    if (!/^episode-subtitle-\d{1,12}$/.test(requestId)) throw new Error('자막 확인 요청 ID가 올바르지 않습니다.');
    const rawAnime = request?.anime && typeof request.anime === 'object' ? request.anime : {};
    const rawEpisode = request?.episode && typeof request.episode === 'object' ? request.episode : {};
    const provider = String(rawAnime.provider || rawEpisode.provider || '').slice(0, 32);
    const number = Number(rawEpisode.number);
    const title = String(rawAnime.title || rawAnime.title_korean || rawAnime.title_english || '').trim().slice(0, 200);
    if (!/^[a-z0-9_-]{1,32}$/i.test(provider) || !title || !Number.isFinite(number) || number <= 0 || number > 2000) {
      throw new Error('회차 자막 확인 정보가 올바르지 않습니다.');
    }
    dinoPatch03SubtitleAvailabilityControllers.get(requestId)?.abort();
    const controller = new AbortController();
    dinoPatch03SubtitleAvailabilityControllers.set(requestId, controller);
    const anime = {
      id: String(rawAnime.id || '').slice(0, 160), mal_id: String(rawAnime.mal_id || '').slice(0, 80),
      anilistId: Number(rawAnime.anilistId) || null, provider, title,
      title_korean: String(rawAnime.title_korean || '').slice(0, 200),
      title_native: String(rawAnime.title_native || '').slice(0, 200),
      title_original: String(rawAnime.title_original || '').slice(0, 200),
      title_english: String(rawAnime.title_english || '').slice(0, 200),
      title_japanese: String(rawAnime.title_japanese || '').slice(0, 200),
      season: String(rawAnime.season || '').slice(0, 24), seasonYear: Number(rawAnime.seasonYear || rawAnime.year) || null,
      format: String(rawAnime.format || rawAnime.type || '').slice(0, 24)
    };
    const episode = { provider, id: String(rawEpisode.id || '').slice(0, 160), number, name: String(rawEpisode.name || '').slice(0, 80), title: String(rawEpisode.title || '').slice(0, 160) };
    try {
      const cross = await crossSiteTracks.tracks(anime, episode);
      if (controller.signal.aborted) throw Object.assign(new Error('cancelled'), { name: 'AbortError' });
      const korean = Array.isArray(cross?.tracks) ? cross.tracks.filter(track => { try { return isKoreanTrack(track); } catch { return false; } }) : [];
      const local = await koreanSiteTracksFor(anime, episode);
      if (controller.signal.aborted) throw Object.assign(new Error('cancelled'), { name: 'AbortError' });
      const allKorean = [...korean, ...(Array.isArray(local) ? local.filter(track => { try { return isKoreanTrack(track); } catch { return false; } }) : [])];
      const labels = { reanime: 'RE:Anime', miruro: 'Miruro', ohli24: '애니24', linkani: '링크애니', linkkf: 'Linkkf' };
      const sources = [...new Set(allKorean.map(track => labels[String(track?.origin || track?.provider || '').toLowerCase()] || '자막 공급원'))];
      const status = allKorean.length ? 'found' : (Number(cross?.anilistId) && Array.isArray(cross?.tracks) && cross.tracks.length ? 'not-found' : 'unknown');
      return { status, anilistId: Number(cross?.anilistId) || null, count: allKorean.length, sources, reason: status === 'unknown' ? 'listing-not-conclusive' : '' };
    } catch (error) {
      if (controller.signal.aborted || error?.name === 'AbortError') throw Object.assign(new Error('cancelled'), { name: 'AbortError' });
      const rateLimited = Number(error?.status) === 429 || /HTTP\s*429/i.test(String(error?.message || ''));
      return { status: 'error', reason: rateLimited ? 'rate-limited' : 'provider-request-failed' };
    } finally {
      if (dinoPatch03SubtitleAvailabilityControllers.get(requestId) === controller) dinoPatch03SubtitleAvailabilityControllers.delete(requestId);
    }
  });
  ipcMain.on('dino-patch03:subtitle-availability:cancel', (_, requestId) => dinoPatch03SubtitleAvailabilityControllers.get(String(requestId || ''))?.abort());"#.into(),
                },
                CandidateTextEdit {
                    path: "electron/preload.cjs",
                    anchor_key: "episode-subtitle-availability-preload",
                    anchor: "providerSubtitleTracks: episode => ipcRenderer.invoke('provider:subtitle-tracks', episode),",
                    replacement: "providerSubtitleTracks: episode => ipcRenderer.invoke('provider:subtitle-tracks', episode),\n  dinoPatch03SubtitleAvailability: request => ipcRenderer.invoke('dino-patch03:subtitle-availability', request),\n  cancelDinoPatch03SubtitleAvailability: requestId => ipcRenderer.send('dino-patch03:subtitle-availability:cancel', String(requestId || '')),".into(),
                },
            ],
            BTreeMap::from([
                (
                    "src/dino-patch03-episode-subtitle-availability-core.js".into(),
                    include_str!("../../../../src/episode-subtitle-availability.js")
                        .as_bytes()
                        .to_vec(),
                ),
                (
                    "src/dino-patch03-episode-subtitle-availability.js".into(),
                    include_str!("../../../../patches/patch03/modules/episode-subtitle-availability-ui.js")
                        .as_bytes()
                        .to_vec(),
                ),
                (
                    "src/dino-patch03-episode-subtitle-availability.css".into(),
                    include_str!("../../../../patches/patch03/modules/episode-subtitle-availability.css")
                        .as_bytes()
                        .to_vec(),
                ),
            ]),
            "Add explicit, opt-in metadata checks for visible episode rows, with a bounded cache, shared request queue, result counts, and per-row source status. It never changes the selected subtitle or starts playback.",
            "The official v0.5.68 episode list has no per-episode Korean-subtitle status or visible-page check control, while the official main process already exposes cross-site and Korean-site track lookup helpers.",
            "Only the listed episode rows are queried on user action; the built-in queue caps concurrency at two and shares same-episode work. A result is not called absent when the official listing is inconclusive.",
            "No request is made while the episode list is merely opened. The official v0.5.68 track APIs use their existing caches; active underlying provider requests cannot be preempted because those APIs expose no AbortSignal, but queued work and stale renderer results are cancelled.",
            "A returned Korean track shows found; an AniList-resolved non-Korean track list shows not found; empty or unresolved listings remain unknown; failures and HTTP 429 are separate; manual subtitle selection is untouched.",
            "Exclude only after the official episode list has equivalent per-row and visible-page status, accurate found/not-found/unknown/failure semantics, and matching request limits and manual-selection protection.",
        )
        .with_composable_files(&["src/app.js", "src/index.html", "electron/main.cjs", "electron/preload.cjs"])
    }

    #[cfg(any(test, feature = "isolated-validation-candidates"))]
    fn ass_plain_dialogue_style() -> Self {
        Self::new(
            "dino.patch03.module.ass-plain-dialogue-user-style",
            "ASS 일반 대사 사용자 스타일",
            80,
            vec![
                CandidateTextEdit {
                    path: "electron/main.cjs",
                    anchor_key: "ass-dialogue-style-ipc",
                    anchor: "// The same episode's tracks on the other sites (RE:Anime, Miruro; never the one playing), each marked crossSite.",
                    replacement: r#"// The same episode's tracks on the other sites (RE:Anime, Miruro; never the one playing), each marked crossSite.
  const { stylePlainAssDialogue } = require('./dino-patch03-ass-dialogue-style.cjs');
  ipcMain.handle('dino-patch03:subtitle:style-ass', (_, request = {}) => {
    const subtitlesRoot = path.resolve(app.getPath('userData'), 'subtitles');
    const sourceFile = path.resolve(String(request?.path || ''));
    let rootReal, sourceReal;
    try { rootReal = fs.realpathSync(subtitlesRoot); sourceReal = fs.realpathSync(sourceFile); }
    catch { throw new Error('변환할 ASS 자막 파일이 없습니다.'); }
    const relative = path.relative(rootReal, sourceReal);
    if (!relative || relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative) || !/\.(?:ass|ssa)$/i.test(sourceReal)) {
      throw new Error('변환할 ASS 자막 파일이 없습니다.');
    }
    if (fs.statSync(sourceReal).size > 8 * 1024 * 1024) throw new Error('ASS 파일이 너무 커 안전하게 변환할 수 없습니다.');
    const original = fs.readFileSync(sourceReal, 'utf8');
    if (Buffer.byteLength(original, 'utf8') > 8 * 1024 * 1024) throw new Error('ASS 파일이 너무 커 안전하게 변환할 수 없습니다.');
    return stylePlainAssDialogue(original, {
      size: request?.size, bold: request?.bold, outline: request?.outline, shadow: request?.shadow,
      fontName: request?.fontName, position: request?.position, color: request?.color, preserveFileColor: false
    });
  });"#.into(),
                },
                CandidateTextEdit {
                    path: "electron/preload.cjs",
                    anchor_key: "ass-dialogue-style-preload",
                    anchor: "coverData: url => ipcRenderer.invoke('cover:data', url),",
                    replacement: "coverData: url => ipcRenderer.invoke('cover:data', url),\n  dinoPatch03StyleAssSubtitle: request => ipcRenderer.invoke('dino-patch03:subtitle:style-ass', request),".into(),
                },
                CandidateTextEdit {
                    path: "src/app.js",
                    anchor_key: "ass-dialogue-styled-url-cleanup",
                    anchor: "function clearSubtitle(){currentSubtitle=null;const video=$('#video');",
                    replacement: "function clearSubtitle(){window.__dinoPatch03AssDialogueStyle?.release(currentSubtitle);currentSubtitle=null;const video=$('#video');".into(),
                },
                CandidateTextEdit {
                    path: "src/app.js",
                    anchor_key: "ass-dialogue-safe-style-render",
                    anchor: "await ass.attach($('#video'),{subUrl:subtitle.assUrl,fonts:subtitle.fonts||[],defaultFont:font,offsetMs:Number(localStorage.getItem('subtitleSync')||0),visible:$('#subtitleEnabled').checked,fontScale:assFontScale()});",
                    replacement: "const dinoPatch03AssUrl=await window.__dinoPatch03AssDialogueStyle?.prepare(subtitle,{size:Number(localStorage.getItem('subtitleSize')||100),bold:localStorage.getItem('vttBold')!=='false',outline:Number(localStorage.getItem('vttOutline')??2),shadow:Number(localStorage.getItem('assSubtitleShadow')??1),fontName:font?.family||'',position:Number(localStorage.getItem('subtitlePosition')||12)});if(currentSubtitle!==subtitle)return;\n    await ass.attach($('#video'),{subUrl:dinoPatch03AssUrl||subtitle.assUrl,fonts:subtitle.fonts||[],defaultFont:font,offsetMs:Number(localStorage.getItem('subtitleSync')||0),visible:$('#subtitleEnabled').checked,fontScale:assFontScale()});".into(),
                },
                CandidateTextEdit {
                    path: "src/app.js",
                    anchor_key: "ass-dialogue-live-setting-refresh",
                    anchor: "}\n// options: {path, assUrl, assPath, fonts, source, saved}.",
                    replacement: "}\nwindow.addEventListener('dino-patch03-ass-dialogue-style-change',()=>{if(currentSubtitle?.assUrl)void renderAssSubtitle()});\n// options: {path, assUrl, assPath, fonts, source, saved}.".into(),
                },
                CandidateTextEdit {
                    path: "src/index.html",
                    anchor_key: "ass-dialogue-player-sheet-controls",
                    anchor: "<input id=\"assEffectsSheet\" type=\"checkbox\" checked></label>",
                    replacement: "<input id=\"assEffectsSheet\" type=\"checkbox\" checked></label><label class=\"ps-switch ps-small\"><span><b>일반 ASS 대사에 내 스타일</b><small>특수 효과와 배치가 있는 줄은 원본대로 둡니다. 기본은 꺼져 있습니다.</small></span><input data-dino-ass-style-enabled id=\"dinoPatch03AssDialogueStyleSheet\" type=\"checkbox\"></label><label class=\"ps-row\"><span><b>ASS 대사 글자 색</b></span><input data-dino-ass-style-color id=\"dinoPatch03AssDialogueColorSheet\" type=\"color\" value=\"#ffffff\" aria-label=\"ASS 일반 대사 글자 색\"></label>".into(),
                },
                CandidateTextEdit {
                    path: "src/index.html",
                    anchor_key: "ass-dialogue-settings-controls",
                    anchor: "<label class=\"setting-switch\"><span><b>VTT 자막 굵게</b></span><input id=\"vttBold\" type=\"checkbox\" checked></label>",
                    replacement: "<label class=\"setting-switch\"><span><b>VTT 자막 굵게</b></span><input id=\"vttBold\" type=\"checkbox\" checked></label>\n            <label class=\"setting-switch\"><span><b>일반 ASS 대사에 내 자막 스타일</b><small>기본 대사만 글꼴·크기·색·테두리·그림자·위치를 적용합니다. 특수 효과는 원본대로 둡니다.</small></span><input data-dino-ass-style-enabled id=\"dinoPatch03AssDialogueStyleSettings\" type=\"checkbox\"></label>\n            <div class=\"setting-block\"><b>ASS 일반 대사 글자 색</b><input data-dino-ass-style-color id=\"dinoPatch03AssDialogueColorSettings\" type=\"color\" value=\"#ffffff\" aria-label=\"ASS 일반 대사 글자 색\"></div>".into(),
                },
                CandidateTextEdit {
                    path: "src/index.html",
                    anchor_key: "ass-dialogue-settings-script-order",
                    anchor: "<script src=\"app.js\"></script>",
                    replacement: "<script src=\"dino-patch03-ass-dialogue-settings.js\"></script>\n  <script src=\"app.js\"></script>".into(),
                },
            ],
            BTreeMap::from([
                (
                    "electron/dino-patch03-ass-dialogue-style.cjs".into(),
                    include_str!("../../../../electron/ass-dialogue-style.cjs")
                        .as_bytes()
                        .to_vec(),
                ),
                (
                    "src/dino-patch03-ass-dialogue-settings.js".into(),
                    include_str!("../../../../patches/patch03/modules/ass-dialogue-settings.js")
                        .as_bytes()
                        .to_vec(),
                ),
            ]),
            "Add opt-in ASS style inheritance for plain default dialogue only, with a user color setting and bounded renderer object URLs; preserve file contents and special ASS effects.",
            "The official v0.5.68 subtitle controls expose general VTT styling and libass rendering but no opt-in conversion that applies the user's common subtitle preferences to unstyled ASS dialogue lines.",
            "The style checkbox is off unless explicitly saved on. Main-process file reads stay under the application's subtitles directory with realpath containment and 8 MiB bounds; ASS special lines are skipped by the standalone style helper.",
            "Style preparation is on-demand only for the currently playing ASS subtitle, adds no network request or persistent file rewrite, and releases each generated Blob URL on subtitle replacement or toggle-off. Electron memory and render performance are not measured.",
            "With the toggle off the original ASS URL is rendered; with it on only plain default dialogue uses user settings, special events remain byte-for-byte in the rendered input, invalid files fall back to the original, and generated URLs are released.",
            "Exclude only after official player controls produce the same opt-in plain-dialogue styling, preserve special ASS expressions and file data, and pass the same security and repeated-subtitle lifecycle checks.",
        )
        .with_composable_files(&["src/app.js", "src/index.html", "electron/main.cjs", "electron/preload.cjs"])
    }

    fn replace_unique(text: &str, edit: &CandidateTextEdit) -> Result<String, String> {
        let host_anchor = if text.contains("\r\n") {
            edit.anchor.replace('\n', "\r\n")
        } else {
            edit.anchor.to_owned()
        };
        if text.matches(host_anchor.as_str()).count() != 1 {
            return Err(format!(
                "{}: reviewed host anchor is missing or duplicated",
                edit.path
            ));
        }
        let replacement = Self::host_replacement(text, edit);
        Ok(text.replacen(host_anchor.as_str(), &replacement, 1))
    }

    fn host_replacement(text: &str, edit: &CandidateTextEdit) -> String {
        if text.contains("\r\n") {
            edit.replacement.replace('\n', "\r\n")
        } else {
            edit.replacement.to_owned()
        }
    }
}

impl PatchModule for StaticCandidateModule {
    fn manifest(&self) -> &ModuleManifest {
        &self.manifest
    }

    fn file_scope(&self) -> Vec<String> {
        self.manifest.review.changed_files.clone()
    }

    fn composable_file_scope(&self) -> Vec<String> {
        self.composable_files.iter().cloned().collect()
    }

    fn inspect_source(&self, source: &ModuleArtifact) -> ModuleEvidence {
        let mut evidence = ModuleEvidence {
            source_structure_inspected: true,
            ..ModuleEvidence::default()
        };
        let mut all_unique = true;
        for (edit, anchor_id) in self.edits.iter().zip(&self.manifest.required_anchors) {
            let count = source
                .files
                .get(edit.path)
                .and_then(|bytes| std::str::from_utf8(bytes).ok())
                .map_or(0, |text| {
                    if text.contains("\r\n") {
                        let host_anchor = edit.anchor.replace('\n', "\r\n");
                        text.matches(host_anchor.as_str()).count()
                    } else {
                        text.matches(edit.anchor).count()
                    }
                });
            evidence.anchor_occurrences.insert(anchor_id.clone(), count);
            all_unique &= count == 1;
        }
        let resources_absent = self
            .resources
            .keys()
            .all(|path| !source.files.contains_key(path));
        evidence.issue_reproduced = all_unique && resources_absent;
        evidence
    }

    fn preview(&self, source: &ModuleArtifact) -> Result<ModuleArtifact, String> {
        if !self.inspect_source(source).issue_reproduced {
            return Err(
                "candidate requires exact, unique reviewed anchors and absent resources".into(),
            );
        }
        let mut candidate = source.clone();
        for edit in &self.edits {
            let bytes = candidate
                .files
                .get(edit.path)
                .ok_or_else(|| format!("candidate source is missing: {}", edit.path))?;
            let text = std::str::from_utf8(bytes)
                .map_err(|_| format!("candidate source is not UTF-8: {}", edit.path))?;
            let replacement = Self::replace_unique(text, edit)?.into_bytes();
            candidate.files.insert(edit.path.into(), replacement);
        }
        for (path, bytes) in &self.resources {
            if candidate
                .files
                .insert(path.clone(), bytes.clone())
                .is_some()
            {
                return Err(format!("candidate resource already exists: {path}"));
            }
        }
        Ok(candidate)
    }

    fn verify(&self, candidate: &ModuleArtifact) -> Result<(), String> {
        for edit in &self.edits {
            let text = candidate
                .files
                .get(edit.path)
                .and_then(|bytes| std::str::from_utf8(bytes).ok())
                .ok_or_else(|| format!("candidate output is missing or invalid: {}", edit.path))?;
            let expected = Self::host_replacement(text, edit);
            if text.matches(expected.as_str()).count() != 1 {
                return Err(format!(
                    "candidate replacement is missing or duplicated: {}",
                    edit.path
                ));
            }
        }
        for (path, expected) in &self.resources {
            if candidate.files.get(path) != Some(expected) {
                return Err(format!("candidate runtime resource is not exact: {path}"));
            }
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn candidate_constants_accept_plain_quoted_and_multiline_template_literals() {
        const SOURCE: &str = r#"const QUOTED = "quoted anchor";
const TEMPLATE = `first
second`;"#;
        assert_eq!(
            candidate_template_constant(SOURCE, "QUOTED"),
            "quoted anchor"
        );
        assert_eq!(
            candidate_template_constant(SOURCE, "TEMPLATE"),
            "first\nsecond"
        );
    }

    fn requested_label_source() -> ModuleArtifact {
        let mut source = ModuleArtifact {
            files: BTreeMap::from([
                (
                    "src/app.js".into(),
                    b"const detail = `<span>${escapeHtml(g.name)}</span>`;\nfor(const type of ['pointerenter','focus'])el.addEventListener(type,()=>readyArtwork(a),{once:true});\nif(/^(animenosub|reanime|miruro|ohli24|linkani):/.test(String(a.mal_id))){\n    let rest=0;const ask=()=>{clearTimeout(rest);rest=setTimeout(()=>{rest=-1;window.lilac.providerDetail(a).catch(()=>{})},120)};\n    el.addEventListener('pointerenter',()=>{if(rest!==-1)ask()});el.addEventListener('focus',()=>{if(rest!==-1)ask()});el.addEventListener('pointerleave',()=>{if(rest!==-1)clearTimeout(rest)});\n  }\n}));updateHistorySelectionBar();$('#historyCount').textContent=".to_vec(),
                ),
                (
                    "src/weekly-schedule.js".into(),
                    b"const meta = [...item.genres.slice(0, 2)];\nfunction render() {\n    rail.replaceChildren(...(expanded ? items : items.slice(0, 6)).map(item => {\n      return item;\n    }));\n  }\nasync function select(index) {\n    selected = index; expanded = false; items = []; const token = ++request;\n    items = result.items; timed = result.timed;\n  }\nmore.onclick = () => { expanded = !expanded; render(); };".to_vec(),
                ),
                (
                    "src/index.html".into(),
                    ("<button id=\"selectHistory\" class=\"text-btn\">선택</button><button id=\"scheduleToday\" type=\"button\">오늘</button>\n<script src=\"app.js\"></script>\n<script src=\"weekly-schedule.js\"></script>"
                        .to_owned() + "\n<script src=\"catalog-browser.js\"></script>")
                        .as_bytes()
                        .to_vec(),
                ),
                (
                    "electron/catalog-browser.cjs".into(),
                    b"const option = (value, name = value) => ({ value: String(value), name: String(name) });\nObject.keys(data.tags || {}).sort().map(name => option(name))".to_vec(),
                ),
                (
                    "electron/main.cjs".into(),
                    b"const path = require('path');\nconst fs = require('fs');\nipcMain.handle('provider:subtitle-tracks', (_, episode) => reanimeSubtitleTracks(episode));\n// The same episode's tracks on the other sites (RE:Anime, Miruro; never the one playing), each marked crossSite.".to_vec(),
                ),
                (
                    "electron/preload.cjs".into(),
                    b"providerSubtitleTracks: episode => ipcRenderer.invoke('provider:subtitle-tracks', episode),\n  coverData: url => ipcRenderer.invoke('cover:data', url),".to_vec(),
                ),
            ]),
        };
        source.files.get_mut("src/app.js").unwrap().extend_from_slice(
            r#"
function renderContinue(){el.onclick=()=>playHistoryItem(h);}
function updateContinue(){item.progress=Math.max(0,Math.min(100,Math.round(v.currentTime/duration*100)));card.querySelector(':scope > span').textContent=`EP.${item.episode?.number||1} · ${item.progress}%`}
function historyResume(){const context={resumeProgress:item.progress,replacesHistory:historyKeyOf(item)}}
function applyPendingResume(){const target=pendingResumeSeconds??duration*pendingResumeProgress/100;return target}
function episodeRichRow(){return `</span></span></button><button class="episode-download" data-download-index="${index}"`;}
function mountEpisodeList(){section.querySelector('.episode-sort').onclick=()=>{};}
function clearSubtitle(){currentSubtitle=null;const video=$('#video');}
async function renderAssSubtitle(){
  await ass.attach($('#video'),{subUrl:subtitle.assUrl,fonts:subtitle.fonts||[],defaultFont:font,offsetMs:Number(localStorage.getItem('subtitleSync')||0),visible:$('#subtitleEnabled').checked,fontScale:assFontScale()});
}
// options: {path, assUrl, assPath, fonts, source, saved}.
init();
"#
                .as_bytes(),
        );
        source.files.get_mut("src/index.html").unwrap().extend_from_slice(
            r#"
<link rel="stylesheet" href="styles.css" />
<label class="ps-switch ps-small"><span><b>원본 효과 그대로</b></span><input id="assEffectsSheet" type="checkbox" checked></label>
<label class="setting-switch"><span><b>VTT 자막 굵게</b></span><input id="vttBold" type="checkbox" checked></label>
"#
                .as_bytes(),
        );
        source
    }

    #[test]
    fn requested_candidates_use_the_validation_registry_and_prepare_independently() {
        const GENRE_ID: &str = "dino.patch03.module.korean-genre-labels";
        const TAGS_ID: &str = "dino.patch03.module.korean-catalog-tags";
        const HOME_DRAG_ID: &str = "dino.patch03.module.home-rail-drag-hover-scope";
        const HISTORY_ID: &str = "dino.patch03.module.history-group-by-work";
        const CONTINUE_ID: &str = "dino.patch03.module.continue-resume-position-details";
        const WEEKLY_SORT_ID: &str = "dino.patch03.module.weekly-schedule-sort";
        const RELATED_WORKS_ID: &str = "dino.patch03.module.related-works-navigation";
        const EPISODE_SUBTITLES_ID: &str =
            "dino.patch03.module.episode-korean-subtitle-availability";
        const ASS_STYLE_ID: &str = "dino.patch03.module.ass-plain-dialogue-user-style";
        let production = production_registry();
        assert_eq!(production.module_count(), 11);
        assert_eq!(production.registered_ids(), BTreeSet::from([
            GENRE_ID.to_owned(),
            TAGS_ID.to_owned(),
            "dino.patch03.module.home-rail-drag-hover-scope".to_owned(),
            HISTORY_ID.to_owned(),
            CONTINUE_ID.to_owned(),
            RELATED_WORKS_ID.to_owned(),
            WEEKLY_SORT_ID.to_owned(),
            EPISODE_SUBTITLES_ID.to_owned(),
            "dino.patch03.module.op-ed-skip-shortcut".to_owned(),
            "dino.patch03.module.korean-episode-title-display".to_owned(),
            "dino.patch03.module.korean-subtitle-track-priority".to_owned(),
        ]));
        assert_eq!(production.status_json()["newInstallEnabled"], true);

        let registry = test_requested_label_registry();
        assert_eq!(registry.module_count(), 9);
        assert_eq!(
            registry.status_json()["status"],
            "VALIDATION_CANDIDATES_ONLY"
        );
        assert_eq!(registry.status_json()["newInstallEnabled"], false);
        assert_eq!(
            registry.status_json()["managerModuleSelectionAvailable"],
            false
        );
        assert_eq!(
            registry.status_json()["isolatedValidationApplyAvailable"],
            true
        );
        let mut source = requested_label_source();
        source.files.get_mut("src/app.js").unwrap().extend_from_slice(
            b"\nfunction relationLabel(value=''){return String(value).replace(/_/g,' ').toLowerCase().replace(/^./,c=>c.toUpperCase())}\nfunction renderRelated(groups){\n  const block=$('#relatedBlock'),tabs=$('#detailContent .detail-tabs');if(!block||!groups.length)return;\n  block.replaceChildren(...groups.map(group=>{const el=document.createElement('div');el.className='related-group';el.innerHTML=\n  tabs.classList.remove('hidden');\n}",
        );
        let evidence = registry.evidence_for_source(&source, None);
        let inspections = registry.inspect(&evidence);
        assert_eq!(inspections.len(), 9);
        assert!(inspections
            .iter()
            .all(|item| item.status == ModuleStatus::Needed));

        for id in [
            GENRE_ID,
            TAGS_ID,
            HOME_DRAG_ID,
            HISTORY_ID,
            CONTINUE_ID,
            WEEKLY_SORT_ID,
            RELATED_WORKS_ID,
            EPISODE_SUBTITLES_ID,
            ASS_STYLE_ID,
        ] {
            let selected = BTreeSet::from([id.to_owned()]);
            let prepared = registry
                .prepare(&source, &selected, &BTreeMap::new(), None)
                .expect("an exact candidate anchor set should prepare");
            assert_eq!(prepared.ordered_ids, vec![id.to_owned()]);
            assert_eq!(prepared.ledger.records.len(), 1);
            if id == GENRE_ID {
                assert_ne!(
                    prepared.artifact.files["src/app.js"],
                    source.files["src/app.js"]
                );
                assert!(prepared
                    .artifact
                    .files
                    .contains_key("src/dino-patch03-korean-genre.js"));
                assert!(
                    String::from_utf8(prepared.artifact.files["src/app.js"].clone())
                        .unwrap()
                        .contains("window.__dinoPatch03GenreLabel(g.name)")
                );
                assert!(!prepared
                    .artifact
                    .files
                    .contains_key("electron/dino-patch03-korean-tags.cjs"));
            } else if id == TAGS_ID {
                assert_eq!(
                    prepared.artifact.files["src/app.js"],
                    source.files["src/app.js"]
                );
                assert!(prepared
                    .artifact
                    .files
                    .contains_key("electron/dino-patch03-korean-tags.cjs"));
                let browser = String::from_utf8(
                    prepared.artifact.files["electron/catalog-browser.cjs"].clone(),
                )
                .unwrap();
                assert!(browser.contains("option(name, dinoPatch03TagLabel(name))"));
                assert!(browser.contains("localeCompare(dinoPatch03TagLabel(b), 'ko')"));
                assert!(!prepared
                    .artifact
                    .files
                    .contains_key("src/dino-patch03-korean-genre.js"));
            } else if id == HOME_DRAG_ID {
                let app = String::from_utf8(prepared.artifact.files["src/app.js"].clone()).unwrap();
                let html =
                    String::from_utf8(prepared.artifact.files["src/index.html"].clone()).unwrap();
                assert!(app.contains(
                    "el.closest('.poster-rail') ? window.__dinoPatch03HomeRailDrag : null"
                ));
                assert!(app.contains("if (!dinoHomeRailDrag) {"));
                assert!(app.contains("registerCard(el, cancelHomeHover)"));
                assert!(app.contains("if(!dinoHomeRailDrag.shouldSuppressHoverRequests())window.lilac.providerDetail(a).catch(()=>{})"));
                assert!(app.contains("providerRest=0"));
                assert!(html.contains("dino-patch03-home-rail-drag.js"));
                assert!(prepared
                    .artifact
                    .files
                    .contains_key("src/dino-patch03-home-rail-drag.js"));
                assert!(!prepared
                    .artifact
                    .files
                    .contains_key("src/dino-patch03-korean-genre.js"));
            } else if id == HISTORY_ID {
                let app = String::from_utf8(prepared.artifact.files["src/app.js"].clone()).unwrap();
                let html =
                    String::from_utf8(prepared.artifact.files["src/index.html"].clone()).unwrap();
                assert!(app.contains("window.__dinoPatch03HistoryGroups?.render(list,state.history,historySelection.active)"));
                assert!(html.contains("id=\"dinoHistoryGroupToggle\""));
                assert!(html.contains("dino-patch03-history-groups.css"));
                assert!(prepared
                    .artifact
                    .files
                    .contains_key("src/dino-patch03-history-groups.js"));
                assert!(prepared
                    .artifact
                    .files
                    .contains_key("src/dino-patch03-history-groups.css"));
            } else if id == CONTINUE_ID {
                let app = String::from_utf8(prepared.artifact.files["src/app.js"].clone()).unwrap();
                let html = String::from_utf8(prepared.artifact.files["src/index.html"].clone()).unwrap();
                assert!(app.contains("__dinoPatch03ContinueDetails?.update(el,h)"));
                assert!(app.contains("__dinoPatch03ContinueDetails?.update(card,item,duration)"));
                assert!(app.contains("__dinoPatch03ContinueDetails?.bindSave"));
                assert!(app.contains("resumeSeconds:Number.isFinite(item.positionSeconds)"));
                assert!(app.contains("__dinoPatch03ContinueDetails?.resumeTarget"));
                assert!(app.contains("item.durationSeconds=Math.floor(duration)"));
                assert!(html.contains("dino-patch03-continue-resume-details.css"));
                assert!(prepared.artifact.files.contains_key("src/dino-patch03-continue-resume-details.js"));
                assert!(prepared.artifact.files.contains_key("src/dino-patch03-continue-resume-details.css"));
            } else if id == WEEKLY_SORT_ID {
                let schedule =
                    String::from_utf8(prepared.artifact.files["src/weekly-schedule.js"].clone())
                        .unwrap();
                let html =
                    String::from_utf8(prepared.artifact.files["src/index.html"].clone()).unwrap();
                assert!(schedule.contains("window.__dinoPatch03WeeklySort?.sort(items)"));
                assert!(schedule.contains("window.__dinoPatch03WeeklySort?.update(items, timed)"));
                assert!(html.contains("id=\"dinoPatch03ScheduleSort\""));
                assert!(prepared
                    .artifact
                    .files
                    .contains_key("src/dino-patch03-weekly-sort.js"));
                assert!(prepared
                    .artifact
                    .files
                    .contains_key("src/dino-patch03-weekly-sort.css"));
            } else if id == RELATED_WORKS_ID {
                let app = String::from_utf8(prepared.artifact.files["src/app.js"].clone()).unwrap();
                let html =
                    String::from_utf8(prepared.artifact.files["src/index.html"].clone()).unwrap();
                assert!(app.contains("window.__dinoPatch03RelatedWorks?.prepare(groups)"));
                assert!(app.contains("dataset.relationType=group.relationType"));
                assert!(html.contains("dino-patch03-related-works.css"));
                assert!(prepared
                    .artifact
                    .files
                    .contains_key("src/dino-patch03-related-works.js"));
                assert!(prepared
                    .artifact
                    .files
                    .contains_key("src/dino-patch03-related-works.css"));
            } else if id == EPISODE_SUBTITLES_ID {
                let app = String::from_utf8(prepared.artifact.files["src/app.js"].clone()).unwrap();
                let html = String::from_utf8(prepared.artifact.files["src/index.html"].clone()).unwrap();
                let main = String::from_utf8(prepared.artifact.files["electron/main.cjs"].clone()).unwrap();
                let preload = String::from_utf8(prepared.artifact.files["electron/preload.cjs"].clone()).unwrap();
                assert!(app.contains("class=\"dino-episode-subtitle-check\""));
                assert!(app.contains("__dinoPatch03EpisodeSubtitleAvailability?.mount"));
                assert!(html.contains("dino-patch03-episode-subtitle-availability-core.js"));
                assert!(html.contains("dino-patch03-episode-subtitle-availability.css"));
                assert!(main.contains("dino-patch03:subtitle-availability"));
                assert!(main.contains("crossSiteTracks.tracks(anime, episode)"));
                assert!(preload.contains("dinoPatch03SubtitleAvailability"));
                for path in [
                    "src/dino-patch03-episode-subtitle-availability-core.js",
                    "src/dino-patch03-episode-subtitle-availability.js",
                    "src/dino-patch03-episode-subtitle-availability.css",
                ] {
                    assert!(prepared.artifact.files.contains_key(path));
                }
            } else {
                let app = String::from_utf8(prepared.artifact.files["src/app.js"].clone()).unwrap();
                let html = String::from_utf8(prepared.artifact.files["src/index.html"].clone()).unwrap();
                let main = String::from_utf8(prepared.artifact.files["electron/main.cjs"].clone()).unwrap();
                let preload = String::from_utf8(prepared.artifact.files["electron/preload.cjs"].clone()).unwrap();
                assert!(app.contains("__dinoPatch03AssDialogueStyle?.prepare"));
                assert!(app.contains("__dinoPatch03AssDialogueStyle?.release"));
                assert!(html.contains("dinoPatch03AssDialogueStyleSettings"));
                assert!(html.contains("dinoPatch03AssDialogueColorSettings"));
                assert!(main.contains("dino-patch03:subtitle:style-ass"));
                assert!(main.contains("fs.realpathSync(subtitlesRoot)"));
                assert!(preload.contains("dinoPatch03StyleAssSubtitle"));
                assert!(prepared.artifact.files.contains_key("electron/dino-patch03-ass-dialogue-style.cjs"));
                assert!(prepared.artifact.files.contains_key("src/dino-patch03-ass-dialogue-settings.js"));
            }
        }

        let selected = BTreeSet::from([
            GENRE_ID.to_owned(),
            TAGS_ID.to_owned(),
            HOME_DRAG_ID.to_owned(),
            HISTORY_ID.to_owned(),
            CONTINUE_ID.to_owned(),
            WEEKLY_SORT_ID.to_owned(),
            RELATED_WORKS_ID.to_owned(),
            EPISODE_SUBTITLES_ID.to_owned(),
            ASS_STYLE_ID.to_owned(),
        ]);
        let original_files = source.files.clone();
        let prepared = registry
            .prepare(&source, &selected, &BTreeMap::new(), None)
            .expect("explicitly mutual candidate file scopes should compose after each anchor is verified");
        assert_eq!(prepared.ordered_ids.len(), 9);
        assert_eq!(prepared.ledger.records.len(), 9);
        let app = String::from_utf8(prepared.artifact.files["src/app.js"].clone()).unwrap();
        let html = String::from_utf8(prepared.artifact.files["src/index.html"].clone()).unwrap();
        let weekly =
            String::from_utf8(prepared.artifact.files["src/weekly-schedule.js"].clone()).unwrap();
        let tags = String::from_utf8(
            prepared.artifact.files["electron/catalog-browser.cjs"].clone(),
        )
        .unwrap();
        let main = String::from_utf8(prepared.artifact.files["electron/main.cjs"].clone()).unwrap();
        let preload = String::from_utf8(prepared.artifact.files["electron/preload.cjs"].clone()).unwrap();
        assert_eq!(main.matches("ipcMain.handle('dino-patch03:subtitle-availability'").count(), 1);
        assert_eq!(main.matches("ipcMain.handle('dino-patch03:subtitle:style-ass'").count(), 1);
        assert_eq!(preload.matches("dinoPatch03SubtitleAvailability:").count(), 1);
        assert_eq!(preload.matches("dinoPatch03StyleAssSubtitle:").count(), 1);
        assert_eq!(html.matches("dino-patch03-episode-subtitle-availability.js").count(), 1);
        assert_eq!(html.matches("dino-patch03-ass-dialogue-settings.js").count(), 1);
        for path in [
            "src/dino-patch03-episode-subtitle-availability-core.js",
            "src/dino-patch03-episode-subtitle-availability.js",
            "src/dino-patch03-episode-subtitle-availability.css",
            "electron/dino-patch03-ass-dialogue-style.cjs",
            "src/dino-patch03-ass-dialogue-settings.js",
        ] {
            assert!(prepared.artifact.files.contains_key(path), "missing composed asset: {path}");
        }
        assert!(app.contains("window.__dinoPatch03GenreLabel(g.name)"));
        assert!(app.contains("el.closest('.poster-rail') ? window.__dinoPatch03HomeRailDrag : null"));
        assert!(app.contains("window.__dinoPatch03HistoryGroups?.render"));
        assert!(app.contains("window.__dinoPatch03RelatedWorks?.prepare(groups)"));
        assert!(html.contains("dino-patch03-korean-genre.js"));
        assert!(html.contains("dino-patch03-home-rail-drag.js"));
        assert!(html.contains("dino-patch03-history-groups.js"));
        assert!(html.contains("dino-patch03-weekly-sort.js"));
        assert!(html.contains("dino-patch03-related-works.js"));
        assert!(html.contains("dino-patch03-episode-subtitle-availability.js"));
        assert!(html.contains("dino-patch03-ass-dialogue-settings.js"));
        assert!(weekly.contains("window.__dinoPatch03WeeklySort?.sort(items)"));
        assert!(app.contains("__dinoPatch03EpisodeSubtitleAvailability?.mount"));
        assert!(app.contains("__dinoPatch03AssDialogueStyle?.prepare"));
        assert!(tags.contains("option(name, dinoPatch03TagLabel(name))"));
        let main = String::from_utf8(prepared.artifact.files["electron/main.cjs"].clone()).unwrap();
        let preload = String::from_utf8(prepared.artifact.files["electron/preload.cjs"].clone()).unwrap();
        assert!(main.contains("dino-patch03:subtitle-availability"));
        assert!(main.contains("dino-patch03:subtitle:style-ass"));
        assert!(preload.contains("dinoPatch03SubtitleAvailability"));
        assert!(preload.contains("dinoPatch03StyleAssSubtitle"));
        assert!(tags.contains("localeCompare(dinoPatch03TagLabel(b), 'ko')"));
        for record in prepared.ledger.records.values() {
            let permitted = record.file_paths.iter().collect::<BTreeSet<_>>();
            let final_slice = ModuleArtifact {
                files: prepared
                    .artifact
                    .files
                    .iter()
                    .filter(|(path, _)| permitted.contains(path))
                    .map(|(path, bytes)| (path.clone(), bytes.clone()))
                    .collect(),
            };
            assert_eq!(record.result_sha256, final_slice.sha256());
        }
        assert_eq!(source.files, original_files);
    }

    #[test]
    fn shared_candidate_file_requires_mutual_composition_declaration() {
        const GENRE_ID: &str = "dino.patch03.module.korean-genre-labels";
        const HOME_DRAG_ID: &str = "dino.patch03.module.home-rail-drag-hover-scope";
        let mut genre = StaticCandidateModule::genre_labels();
        genre.composable_files.remove("src/app.js");
        let home_drag = StaticCandidateModule::home_rail_drag();
        let registry = ModuleRegistry::new(vec![&genre, &home_drag]).unwrap();
        let selected = BTreeSet::from([GENRE_ID.to_owned(), HOME_DRAG_ID.to_owned()]);

        let error = registry
            .prepare(
                &requested_label_source(),
                &selected,
                &BTreeMap::new(),
                None,
            )
            .expect_err("a shared file without mutual composition permission must be rejected");
        assert!(matches!(error, ModuleError::InvalidManifest(message) if message.contains("src/app.js")));
    }

    #[test]
    fn requested_korean_label_candidates_reject_unknown_or_duplicate_host_anchors() {
        const GENRE_ID: &str = "dino.patch03.module.korean-genre-labels";
        const TAGS_ID: &str = "dino.patch03.module.korean-catalog-tags";
        let registry = test_requested_label_registry();
        let selected = BTreeSet::from([GENRE_ID.to_owned()]);
        let mut unknown = requested_label_source();
        unknown.files.insert(
            "src/app.js".into(),
            b"const detail = `<span>${g.name}</span>`;".to_vec(),
        );
        let evidence = registry.evidence_for_source(&unknown, None);
        assert_eq!(
            registry
                .inspect(&evidence)
                .iter()
                .find(|item| item.module_id == GENRE_ID)
                .unwrap()
                .status,
            ModuleStatus::Incompatible
        );
        assert!(registry
            .prepare(&unknown, &selected, &BTreeMap::new(), None)
            .is_err());

        let selected_tags = BTreeSet::from([TAGS_ID.to_owned()]);
        let mut duplicate = requested_label_source();
        let tags =
            String::from_utf8(duplicate.files["electron/catalog-browser.cjs"].clone()).unwrap();
        duplicate.files.insert(
            "electron/catalog-browser.cjs".into(),
            format!("{tags}\nObject.keys(data.tags || {{}}).sort().map(name => option(name))")
                .into_bytes(),
        );
        let evidence = registry.evidence_for_source(&duplicate, None);
        assert_eq!(
            registry
                .inspect(&evidence)
                .iter()
                .find(|item| item.module_id == TAGS_ID)
                .unwrap()
                .status,
            ModuleStatus::Incompatible
        );
        assert!(registry
            .prepare(&duplicate, &selected_tags, &BTreeMap::new(), None)
            .is_err());
    }

    #[test]
    fn requested_korean_label_candidates_preserve_crlf_host_line_endings() {
        let registry = test_requested_label_registry();
        let source = requested_label_source();
        let source = ModuleArtifact {
            files: source
                .files
                .into_iter()
                .map(|(path, bytes)| {
                    let text = String::from_utf8(bytes).unwrap();
                    (path, text.replace('\n', "\r\n").into_bytes())
                })
                .collect(),
        };
        let selected = BTreeSet::from([
            "dino.patch03.module.korean-genre-labels".to_owned(),
            "dino.patch03.module.korean-catalog-tags".to_owned(),
        ]);
        let prepared = registry
            .prepare(&source, &selected, &BTreeMap::new(), None)
            .expect("a CRLF host should keep CRLF replacements and verify");
        for path in [
            "src/index.html",
            "src/app.js",
            "electron/catalog-browser.cjs",
        ] {
            let text = String::from_utf8(prepared.artifact.files[path].clone()).unwrap();
            assert!(text.contains("\r\n"));
            assert!(!text.replace("\r\n", "").contains('\n'));
        }
    }
}
