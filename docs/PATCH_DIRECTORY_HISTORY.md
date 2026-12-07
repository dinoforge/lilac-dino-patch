# Patch source directory and manager IDs

`patches/patch03/` is a historical source directory. Its name is not the same thing as the numbered patch choice shown by the native manager.

Git history shows that the directory already held integrated-search work: on 2026-11-13, commit `f90e9fd9` changed `patches/patch03/patch03-bridge.js` to search Korean local catalogs and perform identity-checked supplier discovery. The directory also contains the integrated work-index bridge and its manifest. The Rust transaction replacement path uses those files to build Patch 01 and 01+02 selections.

The manager has a separate selection enum. In that enum, `DoubleSpeedBuffering` maps to user-facing ID `03`; the native preview builder only adds the Flix proxy candidate when that manager selection is present. This numbering was established independently of the legacy source-folder name.

As a result, do not infer a patch composition from the `patches/patch03/` path. The selection ID and the composition rules in `patch_set.rs`, `transaction.rs`, and `bundle_preview.rs` are authoritative. Historical source files remain in place because the transaction builder embeds them by path and checks their recorded hashes.

The current Patch 03 Flix request-management code remains a development candidate. New Patch 03 installs stay blocked until the required playback validation passes. The separate Flix LRU candidate is preserved and is not part of this change.
