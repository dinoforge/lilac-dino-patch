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
Select a supported composition: dino-native-manager.exe apply-selection "D:\LilacAnime" 01+02
Uninstall: dino-native-manager.exe uninstall "D:\LilacAnime"
Pending review: dino-native-manager.exe review "D:\LilacAnime"

New installs are decided from the selected patch's compatibility report for the actual ASAR: official-app identity, required modules, unique structural insertion anchors, composition conflicts, and validation of every generated archive entry. Package version and previously registered whole-archive SHA-256 values are not installation allow-lists. SHA-256 remains mandatory for the source generation, backups, staged and installed outputs, persisted state, and recovery. Historical v0.5.65 and v0.5.67 fingerprints are regression references, not the supported-version boundary. Unsupported or ambiguous structures fail closed, and Patch 03 new installs remain paused. After an official updater replaces an older source generation, previous state and backups are retained; the new generation receives independent state and a SHA-256-verified backup. A previous user-initiated uninstall still requires manual application. Existing APPDATA backups and runtime folders must not be removed. The original LilacAnime executable and ASAR are never bundled.

The latest public stable manager is listed on the [GitHub Releases page](https://github.com/dinoforge/lilac-dino-patch/releases/latest). New installs of 01, 02, and 01+02 are authorized by the structural compatibility report for the selected source generation; the manager records each generated revision and its hashes at install time. Historical patch 03 records remain recognizable for verified inspection, transition, uninstall, and restore, but Patch 03 new installs remain blocked. Structural fixture and transaction tests do not establish real LilacAnime GUI search, provider switching, playback, or automatic-classification verification for arbitrary upstream releases. See the repository root README and `docs/USER_GUIDE.md` for current user instructions.
