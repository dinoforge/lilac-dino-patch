# Patch source directory and manager IDs

`patches/patch03/` is a historical source directory. Its name is not the same thing as the numbered patch choice shown by the native manager.

Git history shows that the directory already held integrated-search work: on 2026-11-13, commit `f90e9fd9` changed `patches/patch03/patch03-bridge.js` to search Korean local catalogs and perform identity-checked supplier discovery. The directory also contains the integrated work-index bridge and its manifest. The Rust transaction replacement path uses those files to build Patch 01 and 01+02 selections.

The manager has a separate selection enum. In that enum, `DoubleSpeedBuffering` maps to user-facing ID `03`; the native preview builder only adds the Flix proxy candidate when that manager selection is present. This numbering was established independently of the legacy source-folder name.

As a result, do not infer a patch composition from the `patches/patch03/` path. The selection ID and the composition rules in `patch_set.rs`, `transaction.rs`, and `bundle_preview.rs` are authoritative. Historical source files remain in place because the transaction builder embeds them by path and checks their recorded hashes.

The historical Flix request-management code remains a development candidate for the legacy Patch ID 03. New installs of that legacy composition stay blocked until its required playback validation passes. It is separate from the request-module registry and its separate ledger.

## Verified Patch 03 module policy

The module registry can include either a user-requested LilacAnime fix or an official-app defect reproduced during code review, testing, or real-use validation. A module is not registered from a guess or from a Patch 01, Patch 02, manager, updater, or external-provider defect. Its manifest must record the evidence reference, discovery source, target and purpose, reproduction and applicability conditions, exact changed-file scope, dependencies and conflicts, pre/post checks, structural anchors, official-resolution criteria, and removal/restore conditions. The module review data and executable file scope are checked together before the registry accepts it. ASAR changes use the manager's common transaction; runtime toggles are not used.

The current production registry remains empty (`NOT_REQUIRED`). The previous issue review found no confirmed upstream LilacAnime defect ready for an operational module:

- The v0.5.67 official ASAR at `validation-evidence/lilacanime-v0.5.67-official-source/app.asar` was verified at SHA-256 `5C48586F0DC7A2F00A099315D8915813590DA25533B0E6861B32A6E139A89786`. Its extracted `src/app.js` SHA-256 is `D0A98A4F9CB605A537FD42454BD2399F60147A65AB8E514D01BADC43B973B2C9`. In the official `switchView` implementation, `main.scrollTop` is read when entering the player and restored when leaving it. The generic `scrollTopBeforeViewChange` read was introduced later by DinoPatch's Patch 01/02 preview transform `ensure_noop_main_scroll_is_skipped`; the existing before/after renderer benchmark therefore does not prove an upstream tab-switch defect. That optimization remains owned by the Patch 01/02 bundle path and was not duplicated in Patch 03.
- The LilacAnime `0x80000003` and local Electron `--version` failures have no dump or call stack and also involve test/runtime startup conditions. Their cause is unresolved, so they do not establish an official app code defect.
- The recorded RE:Anime stream timeout did not preserve the exact episode/provider response needed for an unpatched-vs-patched comparison. AniList network errors were transport failures in Patch 02 verification. Flix request-map bounds were changes to DinoPatch's historical candidate. These are not verified upstream LilacAnime defects.
- The 44 px retry-target issue belongs to Patch 02 UI; the manager clipping and install-marker issues belong to the manager/updater. They must not be copied into Patch 03.

This review does not mark real LilacAnime GUI, live provider playback, or live AniList classification as verified. A future candidate requires reproducible evidence on the official source and a separate pre/post acceptance test before production registration.
