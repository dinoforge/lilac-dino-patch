# DinoPatch v0.2.1

v0.2.1 adds source-fingerprint-scoped support for the official LilacAnime Desktop v0.5.67 while preserving v0.5.65 support. The manager requires both the expected application version and the exact complete `app.asar` SHA-256; structural similarity or a version string alone never enables patching.

## Official source and registered outputs

| Official source | Original `app.asar` SHA-256 | Patch set | Revision | Patched `app.asar` SHA-256 |
|---|---|---|---|---|
| LilacAnime v0.5.65 | `9A5BBCDDDA592F173D6E1C5BC01AC0BBBEC8D003C40CB3A4113AFB307A08DA12` | 01 | r10 | `E27814D4C9AA5FD807DD36DCE408EFC8F08D95C7B4DA5A908FFC34CD2D94F383` |
| LilacAnime v0.5.65 | `9A5BBCDDDA592F173D6E1C5BC01AC0BBBEC8D003C40CB3A4113AFB307A08DA12` | 02 | r8 | `9C954E3D5A9772B565C0038E6E52624D5F219742DF3FDF4B5C88663A4FA6C306` |
| LilacAnime v0.5.65 | `9A5BBCDDDA592F173D6E1C5BC01AC0BBBEC8D003C40CB3A4113AFB307A08DA12` | 01+02 | r17 | `5C8FC35A749FABC6C955689674BE134CE0ED9891E53D4A71D849F399CF660DCF` |
| LilacAnime v0.5.67 | `5C48586F0DC7A2F00A099315D8915813590DA25533B0E6861B32A6E139A89786` | 01 | r10 | `8B058B63548270BC1D509618DA4AD1809D43D9566B70BD0137DCC647F551369D` |
| LilacAnime v0.5.67 | `5C48586F0DC7A2F00A099315D8915813590DA25533B0E6861B32A6E139A89786` | 02 | r8 | `B978A6E26487A608EDFFBB332B886CBC734A57D0EB5E580CF49E9E7D10A00E1F` |
| LilacAnime v0.5.67 | `5C48586F0DC7A2F00A099315D8915813590DA25533B0E6861B32A6E139A89786` | 01+02 | r17 | `D1A83F33138D168CAE199EA9AC52F7573D923BE8829F478BE3E560105F8CECD3` |

v0.5.67's official Windows installer was downloaded from the upstream v0.5.67 release and checked against SHA-256 `F75628E52AA87E4E77EDD95071244E5E999D7A8550FE5A472AA2E47503D97A56`. Its extracted `app.asar` fingerprint is recorded separately above. v0.5.66 and other unregistered or modified archives remain unsupported.

## Changes

- Generate each patch set from the matching official source archive instead of overlaying v0.5.65 files onto v0.5.67.
- Keep historical v0.5.65 revisions and fingerprints intact; register only the current 01 r10, 02 r8 and 01+02 r17 outputs for v0.5.67.
- Route preview generation, installed-state recognition, revision transitions, backups and restore through the exact source version and original archive hash.
- Keep v0.5.65 legacy backup naming and records readable. Store backups for a newly encountered official version separately so an upstream application update cannot mix source generations.
- Reassess the installation as unpatched after an official application update, preserve the previous version's state and backup, and require a separately verified backup before patching the new version.
- Keep Patch 03 new installs blocked. Historical Patch 03 installations remain recognizable for supported inspection, transition, removal and restore paths.
- Keep preview receipts `installable=false`; a preview is not itself an install authorization.

## Verification

- Release manager generated all six registered outputs from the verified v0.5.65 and v0.5.67 source ASARs. Each output SHA-256 matched its version-specific registry entry and each preview receipt remained `installable=false`.
- Generated-archive Korean integrated-search tests: 50 passed, 0 failed on both the v0.5.65 and v0.5.67 01+02 r17 outputs.
- Generated-archive AniList/adult-catalog metadata tests: 10 passed, 0 failed on both the v0.5.65 and v0.5.67 02 r8 outputs.
- Isolated manager transaction E2E: v0.5.65 01+02 r17 state preserved across an upstream update; v0.5.67 01+02 install, reapply, transitions to 01 and 02, restore to the exact official v0.5.67 SHA, and separate v0.5.65/v0.5.67 backups verified. Unregistered v0.5.66 was rejected.
- Release manager build uses Rust/Cargo 1.100.1 MSVC x64 and static CRT. Final executable and package hashes are recorded in `SHA256SUMS.txt`.

The ASAR tests execute the generated JavaScript modules. The transaction E2E exercises the real patch manager transaction code against isolated test roots; it is not a LilacAnime GUI test.

## Known limitations

- Actual LilacAnime v0.5.67 GUI search, provider switching, episode playback and automatic classification were not verified.
- Successful live AniList metadata response through to a visible automatic classification remains unverified. HTTP 429 is an external rate limit; the classification criteria remain strict.
- Actual v0.2.0-to-v0.2.1 online updater replacement and failure recovery were not verified.
- Patch 03 is not enabled for new installs and makes no streaming-performance claim.
- Existing license and source notices are retained. This release does not redistribute LilacAnime or its ASAR.
