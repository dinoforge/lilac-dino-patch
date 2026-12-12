# DinoPatch native Rust manager

A standalone Rust manager for an **existing** official LilacAnime installation. This replaces the manager's Python, Node.js and Electron runtimes. The original LilacAnime desktop app is not redistributed. The integration payload remains JavaScript only because the upstream Electron app loads JavaScript.

Native modules:
- src/asar.rs: strict ASAR parsing, controlled repacking and payload verification
- src/transaction.rs: original identity, backup, pending transactions, apply/uninstall, recovery
- src/gui.rs: Rust egui desktop window, manual control, source monitoring, diagnostics
- src/main.rs: portable JSON CLI and native GUI entrypoint

Windows GUI build (no CMD/console window): cargo build --release --features gui
CLI-only build (JSON stdout, console): cargo build --release --no-default-features
Test: cargo test --no-default-features

On Windows, launch the GUI-enabled `dino-native-manager.exe` directly. It uses
the Windows GUI subsystem, so a black console window is not allocated. The
GUI runs file validation and patch transactions in Rust worker threads rather
than launching cmd.exe/PowerShell. For a true command-line executable, build
without the `gui` feature as shown above. GUI startup failures are reported
through a Windows dialog and the persistent `native-manager.log` diagnostics.

The Windows release workflow checks the built PE header's subsystem field:
`2` (Windows GUI) is required; `3` (Console) is rejected.
A source-only test is not a substitute for a real Windows startup check.
CLI inspection: dino-native-manager.exe inspect "D:\LilacAnime"
Manual patch: dino-native-manager.exe apply "D:\LilacAnime"
Uninstall: dino-native-manager.exe uninstall "D:\LilacAnime"
Pending review: dino-native-manager.exe review "D:\LilacAnime"

Only exact registered official sources are installable: v0.5.65 and v0.5.67, each pinned to its complete `app.asar` SHA-256 and per-composition output fingerprints. Structural anchors alone do not authorize a new version. A wrong hash, unregistered version, incompatible ASAR, or already-patched ASAR blocks new writes. After the official updater replaces an older version, the previous generation's state and backup are retained unchanged; a newly registered version receives an independent SHA-256-verified backup. A previous user-initiated uninstall still requires manual application. Existing APPDATA backups and runtime folders must not be removed. The original LilacAnime executable and ASAR are never bundled.

The latest public stable manager is DinoPatch v0.2.1, supporting exact official LilacAnime v0.5.65 and v0.5.67 source ASAR hashes. New installs support 01 r10, 02 r8, and 01+02 r17 with version-specific result fingerprints. New patch 03 installs remain blocked; historical patch 03 records remain recognizable for verified inspection, transition, uninstall, and restore. Generated-ASAR and isolated transaction tests do not establish real v0.5.67 LilacAnime GUI search, provider switching, playback, or automatic-classification verification. The manager enforces source, hash, backup, and installation-record checks; do not bypass them. See the repository root README and `docs/USER_GUIDE.md` for current user instructions.
