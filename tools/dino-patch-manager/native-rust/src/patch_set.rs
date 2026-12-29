//! Non-mutating catalog and preflight model for the three DinoPatch features.
//!
//! This module keeps feature selection separate from mutation. Historical
//! fingerprints identify older records and regression fixtures; new installs
//! are authorized by the transaction engine's per-composition structural
//! compatibility report and generated-output validation.

pub const VERIFIED_APP_VERSION: &str = "0.5.65";
pub const OFFICIAL_V065_SHA256: &str =
    "9A5BBCDDDA592F173D6E1C5BC01AC0BBBEC8D003C40CB3A4113AFB307A08DA12";
pub const VERIFIED_APP_V067_VERSION: &str = "0.5.67";
pub const OFFICIAL_V067_SHA256: &str =
    "5C48586F0DC7A2F00A099315D8915813590DA25533B0E6861B32A6E139A89786";
pub const PATCH_01_V067_R10_SHA256: &str =
    "8B058B63548270BC1D509618DA4AD1809D43D9566B70BD0137DCC647F551369D";
pub const PATCH_02_V067_R8_SHA256: &str =
    "B978A6E26487A608EDFFBB332B886CBC734A57D0EB5E580CF49E9E7D10A00E1F";
pub const PATCH_01_02_V067_R17_SHA256: &str =
    "D1A83F33138D168CAE199EA9AC52F7573D923BE8829F478BE3E560105F8CECD3";

#[cfg(feature = "isolated-validation-candidates")]
const PATCH_01_V067_VALIDATION_R11_SHA256: &str =
    "D1E94750228C014B952627407F19C97442F9AD8B523268CEB815364EE5935747";
#[cfg(feature = "isolated-validation-candidates")]
const PATCH_02_V067_VALIDATION_R9_SHA256: &str =
    "E756E976B74F3C91DF76838B414E95D4F29C63984C3A17C2C73620021D561A6E";
#[cfg(feature = "isolated-validation-candidates")]
const PATCH_01_02_V067_VALIDATION_R18_SHA256: &str =
    "9972701BB3CA576CA7A1175DBB4CA9EEEE2454411C84F5829AC8CF76DDC58A99";
#[cfg(feature = "isolated-validation-candidates")]
const PATCH_01_V065_VALIDATION_R11_SHA256: &str =
    "5084448F26188F6DE28BA6BFDE298ECBDF3CBDFC052B61B71062F1F32B5A312E";
#[cfg(feature = "isolated-validation-candidates")]
const PATCH_01_02_V065_VALIDATION_R18_SHA256: &str =
    "6742EEF768A052D9E560D78159B3B869BFD887593F4D5347180A6D3FDD4C1ACF";
#[cfg(feature = "isolated-validation-candidates")]
const PATCH_01_V067_VALIDATION_R12_SHA256: &str =
    "F1681B0F42448EE8D223F8D689E9BDC12B3ACC4A91355E20CC91352220B56046";
#[cfg(feature = "isolated-validation-candidates")]
const PATCH_01_02_V067_VALIDATION_R19_SHA256: &str =
    "320301F28A3C795D028B2A9FEDF47B7CD370A00C7D1D652030A2EA9657D47F2E";
#[cfg(feature = "isolated-validation-candidates")]
const PATCH_01_V067_VALIDATION_R13_SHA256: &str =
    "0BE504C6921C4AE4EB64A3DBE729BFFF860F9DB23EE7C1354037EC287361B785";
#[cfg(feature = "isolated-validation-candidates")]
const PATCH_01_02_V067_VALIDATION_R20_SHA256: &str =
    "ED30924DA1E4091B60C9CF94F908348E1F9238B0706F9B2253577E210D7ED8C6";
#[cfg(feature = "isolated-validation-candidates")]
const PATCH_01_V067_VALIDATION_R14_SHA256: &str =
    "BBF6BDA495E6F45FACAA735C397DEF0217C32A41EFEFCCA84E46482AC2D51699";
#[cfg(feature = "isolated-validation-candidates")]
const PATCH_01_02_V067_VALIDATION_R21_SHA256: &str =
    "75A669107BB9D54CDCA113CD823E3B6AE43CAD5ADCA8DD6A508833282FDC0EA8";
#[cfg(feature = "isolated-validation-candidates")]
const PATCH_02_V067_VALIDATION_R10_SHA256: &str =
    "385B428DA46E5CD9D4C6BD237B15B5C132BBA559A2F101D6BE05913EE04004E0";
#[cfg(feature = "isolated-validation-candidates")]
const PATCH_01_02_V067_VALIDATION_R22_SHA256: &str =
    "E9B06596686683CC40BFCEA1BC6F54881A11CF26F27670AC47BD2B94B00A10DE";
#[cfg(feature = "isolated-validation-candidates")]
const PATCH_02_V067_VALIDATION_R11_SHA256: &str =
    "15B96E85D4DD0FEE04591DEEA28770316006C2858D2E1FBB69992043164CFCB2";
#[cfg(feature = "isolated-validation-candidates")]
const PATCH_01_02_V067_VALIDATION_R23_SHA256: &str =
    "D29FB03F41CC1A53211C0800C8009007DD39D908D974E4B50FBEF0473A52578B";
#[cfg(feature = "isolated-validation-candidates")]
const PATCH_02_V067_VALIDATION_R12_SHA256: &str =
    "057CF531CD06410150D748B9EFA1577DC541C8727BE14D0A11A360B13B6673C6";
#[cfg(feature = "isolated-validation-candidates")]
const PATCH_01_02_V067_VALIDATION_R24_SHA256: &str =
    "BE57B8B4CC0527B2AC7D7C36D661078F5F2234A04114BB03184D5DDB8DB0E83A";
#[cfg(feature = "isolated-validation-candidates")]
const PATCH_02_V067_VALIDATION_R13_SHA256: &str =
    "EDFA0A60EA4182F2F37E610D370C0647078D3618B0EA56CE4C3502AC3D3130C1";
#[cfg(feature = "isolated-validation-candidates")]
const PATCH_01_02_V067_VALIDATION_R25_SHA256: &str =
    "3C4A18B27A26A956364C557152B73637EFB5748672F95594D947291F91E0F982";
#[cfg(feature = "isolated-validation-candidates")]
const PATCH_02_V067_VALIDATION_R14_SHA256: &str =
    "2EBCD9EB60324F674FD0E25432BDC19EB44B35DCA9497B6061F62EB26C4898CE";
#[cfg(feature = "isolated-validation-candidates")]
const PATCH_01_02_V067_VALIDATION_R26_SHA256: &str =
    "697BBC5F1E659E20CB55F5FBB1E875DE078C8ED22DBF0488EF536466E18984BC";
#[cfg(feature = "isolated-validation-candidates")]
const PATCH_01_V067_VALIDATION_R15_SHA256: &str =
    "B0267F3CDFA109F971470A9ECB1B0BAB6B61AB2801F9ACD36D33D928981DA256";
#[cfg(feature = "isolated-validation-candidates")]
const PATCH_02_V067_VALIDATION_R15_SHA256: &str =
    "17FFA2FC694BDB929D9CDF5EEADECBAEE871001BB73431B7801A43F5AA1962F2";
#[cfg(feature = "isolated-validation-candidates")]
const PATCH_01_02_V067_VALIDATION_R27_SHA256: &str =
    "12A23E7B14FEF5BC029AA40F92B142F0A6BEC4E13F794A0B95C8A0B6D2478BBA";
#[cfg(feature = "isolated-validation-candidates")]
const PATCH_01_V067_VALIDATION_R16_SHA256: &str =
    "2744A932C54F0A6E62FBEACAC8005868474D0D0F7F1BCB58892DFBABE73D0A6C";
#[cfg(feature = "isolated-validation-candidates")]
const PATCH_02_V067_VALIDATION_R16_SHA256: &str =
    "2D6D85950CE55B202E833C31EB99A52B08C3D44172DDCE2DFDEFA5EB1364C328";
#[cfg(feature = "isolated-validation-candidates")]
const PATCH_01_02_V067_VALIDATION_R28_SHA256: &str =
    "78BEE7085C79CDF93F18F381407D18C6A105EFAF517D1A71E5B0D054CB0F6307";
#[cfg(feature = "isolated-validation-candidates")]
const PATCH_01_V067_VALIDATION_R17_SHA256: &str =
    "91B5EAC854CE281428D660D36D7CB563D693CB70051B34DB875216DEA0254824";
#[cfg(feature = "isolated-validation-candidates")]
const PATCH_02_V067_VALIDATION_R17_SHA256: &str =
    "7D1EA9FFF6A45A43069AE1F82087C6F2A87727CF797D30CE60106BF204353C91";
#[cfg(feature = "isolated-validation-candidates")]
const PATCH_01_02_V067_VALIDATION_R29_SHA256: &str =
    "7E899FDCC7007A2E102E8C79248D3194413CEDAAABA55504C38365D1A0BCEE8B";
#[cfg(feature = "isolated-validation-candidates")]
const PATCH_01_V067_VALIDATION_R18_SHA256: &str =
    "448F80CB9BB7B4255F1B0DA7EF5973A187DBAE7067A39FD2A6EA65B847733635";
#[cfg(feature = "isolated-validation-candidates")]
const PATCH_02_V067_VALIDATION_R18_SHA256: &str =
    "DF7C75BFE5792D843F08D5E518A590EF44425246F52A8B8B33EA86A0CCD8745F";
#[cfg(feature = "isolated-validation-candidates")]
const PATCH_01_02_V067_VALIDATION_R30_SHA256: &str =
    "18087F378CB6EF23CE8810D2C523EEC798FB98E8E5E77D9673765C696BDCF4F0";
#[cfg(feature = "isolated-validation-candidates")]
const PATCH_01_V067_VALIDATION_R19_SHA256: &str =
    "4EC831F2C35DA4F83D659DFB2B03CF7957765F444BE7740BDA24C93BD10DAD10";
#[cfg(feature = "isolated-validation-candidates")]
const PATCH_02_V067_VALIDATION_R19_SHA256: &str =
    "6083A0E9C7D9AD9FB25EFB94D83BDDBAF77624413C5AC658612FD84E51319397";
#[cfg(feature = "isolated-validation-candidates")]
const PATCH_01_02_V067_VALIDATION_R31_SHA256: &str =
    "8152C88C27F525FA3F1EA85242CE3CAF51603EC7F75C03F465D6FD52BA087E19";
#[cfg(feature = "isolated-validation-candidates")]
const PATCH_01_V067_VALIDATION_R20_SHA256: &str =
    "4302927CB3E8944713FAAA21725FA87E74C964D2161FCDB692FDB722816E4007";
#[cfg(feature = "isolated-validation-candidates")]
const PATCH_02_V067_VALIDATION_R20_SHA256: &str =
    "14942443C1F2D5ABA0C8DE0D054E012E48646D4685B8D0C8EB117A3F60AE3C20";
#[cfg(feature = "isolated-validation-candidates")]
const PATCH_01_02_V067_VALIDATION_R32_SHA256: &str =
    "DCA851E9752D11F6D4A76B57455E5D12D00873FA2F6568CBDCD9D48162C838AB";
#[cfg(feature = "isolated-validation-candidates")]
const PATCH_01_V067_VALIDATION_R21_SHA256: &str =
    "D3C12CDA0F38FE3BC23DE938F125578B1D34C317E47B56A9CAF73195CD623FE6";
#[cfg(feature = "isolated-validation-candidates")]
const PATCH_02_V067_VALIDATION_R21_SHA256: &str =
    "D5F79ADF37637EF084389D38685E38C6C317FF555ACF753B1158BF0F4427041A";
#[cfg(feature = "isolated-validation-candidates")]
const PATCH_01_02_V067_VALIDATION_R33_SHA256: &str =
    "54F96576DC42F76ADD125AD673638751B3D86EF88CC2FB0C89FAA5C230A5930D";
#[cfg(feature = "isolated-validation-candidates")]
const PATCH_01_V067_VALIDATION_R22_SHA256: &str =
    "E0FEE0E5A94AFB502F04714965EF0FD81DA87C7DFEC335E100E7FC8BDE041D1E";
#[cfg(feature = "isolated-validation-candidates")]
const PATCH_02_V067_VALIDATION_R22_SHA256: &str =
    "FBFECA36C9D0C8A6486780751B8AA031FEBCF2A9256FEF5EC6BAEA87521328DB";
#[cfg(feature = "isolated-validation-candidates")]
const PATCH_01_02_V067_VALIDATION_R34_SHA256: &str =
    "7F826D4BF023024E19034BC5190E3AD5F4D93AAA2393C5090281D2A1152F53FC";

#[cfg(feature = "isolated-validation-candidates")]
const PATCH_01_V067_VALIDATION_R11_FILES: &[&str] = &[
    "electron/dino-korean-search.cjs",
    "electron/dino-work-db.cjs",
    "electron/main.cjs",
    "electron/preload.cjs",
    "electron/provider-catalog-jobs.cjs",
    "src/app.js",
    "src/dino-sqlite-sync.js",
    "src/index.html",
    "src/integrated-search.css",
    "src/integrated-search.js",
    "src/patch03-bridge.js",
];
#[cfg(feature = "isolated-validation-candidates")]
const PATCH_02_V067_VALIDATION_R9_FILES: &[&str] = &[
    "electron/adult-catalog-metadata.cjs",
    "electron/anilist-client.cjs",
    "electron/main.cjs",
    "electron/preload.cjs",
    "src/adult-catalog.css",
    "src/app.js",
    "src/index.html",
];
#[cfg(feature = "isolated-validation-candidates")]
const PATCH_01_02_V067_VALIDATION_R18_FILES: &[&str] = &[
    "electron/adult-catalog-metadata.cjs",
    "electron/anilist-client.cjs",
    "electron/dino-korean-search.cjs",
    "electron/dino-work-db.cjs",
    "electron/main.cjs",
    "electron/preload.cjs",
    "electron/provider-catalog-jobs.cjs",
    "src/adult-catalog.css",
    "src/app.js",
    "src/dino-sqlite-sync.js",
    "src/index.html",
    "src/integrated-search.css",
    "src/integrated-search.js",
    "src/patch03-bridge.js",
];
#[cfg(feature = "isolated-validation-candidates")]
const PATCH_01_V067_VALIDATION_R16_FILES: &[&str] = &[
    "electron/dino-korean-search.cjs",
    "electron/dino-work-db.cjs",
    "electron/main.cjs",
    "electron/preload.cjs",
    "electron/provider-catalog-jobs.cjs",
    "src/app.js",
    "src/detail-playback-info.js",
    "src/dino-settings.js",
    "src/dino-sqlite-sync.js",
    "src/index.html",
    "src/integrated-search.css",
    "src/integrated-search.js",
    "src/patch03-bridge.js",
];
#[cfg(feature = "isolated-validation-candidates")]
const PATCH_02_V067_VALIDATION_R16_FILES: &[&str] = &[
    "electron/adult-catalog-metadata.cjs",
    "electron/anilist-client.cjs",
    "electron/main.cjs",
    "electron/preload.cjs",
    "src/adult-catalog.css",
    "src/app.js",
    "src/dino-settings.js",
    "src/index.html",
];
#[cfg(feature = "isolated-validation-candidates")]
const PATCH_01_02_V067_VALIDATION_R28_FILES: &[&str] = &[
    "electron/adult-catalog-metadata.cjs",
    "electron/anilist-client.cjs",
    "electron/dino-korean-search.cjs",
    "electron/dino-work-db.cjs",
    "electron/main.cjs",
    "electron/preload.cjs",
    "electron/provider-catalog-jobs.cjs",
    "src/adult-catalog.css",
    "src/app.js",
    "src/detail-playback-info.js",
    "src/dino-settings.js",
    "src/dino-sqlite-sync.js",
    "src/index.html",
    "src/integrated-search.css",
    "src/integrated-search.js",
    "src/patch03-bridge.js",
];
#[cfg(feature = "isolated-validation-candidates")]
const PATCH_01_V067_VALIDATION_R17_FILES: &[&str] = PATCH_01_V067_VALIDATION_R16_FILES;
#[cfg(feature = "isolated-validation-candidates")]
const PATCH_02_V067_VALIDATION_R17_FILES: &[&str] = PATCH_02_V067_VALIDATION_R16_FILES;
#[cfg(feature = "isolated-validation-candidates")]
const PATCH_01_02_V067_VALIDATION_R29_FILES: &[&str] = PATCH_01_02_V067_VALIDATION_R28_FILES;
#[cfg(feature = "isolated-validation-candidates")]
const PATCH_01_V067_VALIDATION_R18_FILES: &[&str] = PATCH_01_V067_VALIDATION_R17_FILES;
#[cfg(feature = "isolated-validation-candidates")]
const PATCH_02_V067_VALIDATION_R18_FILES: &[&str] = PATCH_02_V067_VALIDATION_R17_FILES;
#[cfg(feature = "isolated-validation-candidates")]
const PATCH_01_02_V067_VALIDATION_R30_FILES: &[&str] = PATCH_01_02_V067_VALIDATION_R29_FILES;
#[cfg(feature = "isolated-validation-candidates")]
const PATCH_01_V065_VALIDATION_R11_FILES: &[&str] = &[
    "electron/dino-korean-search.cjs",
    "electron/dino-work-db.cjs",
    "electron/main.cjs",
    "electron/preload.cjs",
    "electron/provider-catalog-jobs.cjs",
    "src/app.js",
    "src/detail-playback-info.js",
    "src/dino-sqlite-sync.js",
    "src/index.html",
    "src/integrated-search.css",
    "src/integrated-search.js",
    "src/patch03-bridge.js",
];
#[cfg(feature = "isolated-validation-candidates")]
const PATCH_01_02_V065_VALIDATION_R18_FILES: &[&str] = &[
    "electron/adult-catalog-metadata.cjs",
    "electron/anilist-client.cjs",
    "electron/dino-korean-search.cjs",
    "electron/dino-work-db.cjs",
    "electron/main.cjs",
    "electron/preload.cjs",
    "electron/provider-catalog-jobs.cjs",
    "src/adult-catalog.css",
    "src/app.js",
    "src/detail-playback-info.js",
    "src/dino-sqlite-sync.js",
    "src/index.html",
    "src/integrated-search.css",
    "src/integrated-search.js",
    "src/patch03-bridge.js",
];
#[cfg(feature = "isolated-validation-candidates")]
const PATCH_01_V067_VALIDATION_R12_FILES: &[&str] = PATCH_01_V065_VALIDATION_R11_FILES;
#[cfg(feature = "isolated-validation-candidates")]
const PATCH_01_02_V067_VALIDATION_R19_FILES: &[&str] =
    PATCH_01_02_V065_VALIDATION_R18_FILES;

/// Exact official ASAR identities supported by this manager. A version string
/// alone never authorizes a patch; the whole archive SHA-256 must match too.
pub fn official_source_sha256(app_version: &str) -> Option<&'static str> {
    match app_version {
        VERIFIED_APP_VERSION => Some(OFFICIAL_V065_SHA256),
        VERIFIED_APP_V067_VERSION => Some(OFFICIAL_V067_SHA256),
        _ => None,
    }
}

pub fn is_registered_official_source(app_version: &str, original_sha256: &str) -> bool {
    official_source_sha256(app_version)
        .is_some_and(|expected| expected.eq_ignore_ascii_case(original_sha256))
}
pub const PATCH_01_V065_R1_SHA256: &str =
    "E4B53CA6EFF1C54D5057CCDE1AAC9382B0C1F2EC9612F484968D5C41A6C600B8";
pub const PATCH_01_V065_R2_SHA256: &str =
    "2B75C1C0D5B5DB79FA8687769E6168F1C042C8365B758B85F05BB9C9F266FA6C";
pub const PATCH_01_V065_R3_SHA256: &str =
    "F6207E6581CEE7788C51C948C3589B7113DA7A3F0CC1CFF1D5B40AE691E69150";
pub const PATCH_01_V065_R4_SHA256: &str =
    "C2E89F84100F082256FF2C61585109E1C5134EC4B79D47ED0410AFBE681E1497";
pub const PATCH_01_V065_R5_SHA256: &str =
    "EC87A846D490946EE7687747D61C0110E8B30C8F7033F5A793AF746A6E577A76";
pub const PATCH_01_V065_R6_SHA256: &str =
    "EF53AFC53B87E7D67AE17DF82D89E508F8BB28E70CA95CD886ED281A345E7EFD";
pub const PATCH_01_V065_R7_SHA256: &str =
    "12B340A8184DB5E0AB5A703785969C8FE7C384598370522EDC6A17B3E32768E7";
pub const PATCH_01_V065_R8_SHA256: &str =
    "B105EA16590A9827BB0889992217C0D9548C56A81607025DEB9159319D223536";
pub const PATCH_01_V065_R9_SHA256: &str =
    "F44F6E4AC436146A0C53556A8AFA77914D38553B3F62E1F5F872CFB2CB143F18";
pub const PATCH_01_V065_R10_SHA256: &str =
    "E27814D4C9AA5FD807DD36DCE408EFC8F08D95C7B4DA5A908FFC34CD2D94F383";
pub const PATCH_02_V065_R1_SHA256: &str =
    "7E8ADBEBCF8B5DA8B2523ACD0A72FF48DCF94885AD2331278A324F0A597D0F0F";
pub const PATCH_03_V065_R1_SHA256: &str =
    "A876933021AF2333FE30400E8144F461EBAAA5896CFA6DBC5C0B06E44504BBA6";
pub const PATCH_01_02_V065_R1_SHA256: &str =
    "CC0A6FD86224F75CECBD9083394612AF4E1C579DAD8B98523D4853287F2838AC";
pub const PATCH_01_03_V065_R1_SHA256: &str =
    "6771ACB2D5F27AC19C0AE003F4F4ABBCB15E74F49EA9C1FA0BF30FC888A434D5";
pub const PATCH_02_03_V065_R1_SHA256: &str =
    "108E11BF20473BC70BA4A87A366A7519565081931DA0B03E2D58D4954F522741";
pub const PATCH_01_02_03_V065_R1_SHA256: &str =
    "A253DA2F71EBE4AB46F487B115706FA5919BEB063490D9C80E27671DA8C95647";
pub const PATCH_02_V065_R2_SHA256: &str =
    "5208A0E5B8ADEC13830A4F5DA83D54E85232A3148EA2769A2ACE273258A4D71B";
pub const PATCH_01_02_V065_R2_SHA256: &str =
    "4784DDECC263BEC8B8DDD8BEA8D1C49237EDFC3D81735131A2B27CAE010BBC52";
pub const PATCH_02_03_V065_R2_SHA256: &str =
    "C201D0FBFF99688C8D7A7547E0C0C484DBF72EB112A74F4B54EA4858E9DB1E8E";
pub const PATCH_01_02_03_V065_R2_SHA256: &str =
    "5DC84F77BF1719D36BC7C8F04FD273CEE727AF7F8B5150FC34D9AE5DA294532E";
pub const PATCH_02_V065_R3_SHA256: &str =
    "DE6686497397B7F727CCB8008534FBFEC799BC5AF08B4C24B1E6F4F11E5E2AF6";
pub const PATCH_02_V065_R4_SHA256: &str =
    "21A6C7D743E16943A3782B27ADBAAF8415EAA6EA266399D7EF29995634F0D360";
pub const PATCH_02_V065_R5_SHA256: &str =
    "F4FA48E582EEE7047F73F59BEE9C4F775CCD3995FD9A605A46B32EDC98661816";
pub const PATCH_02_V065_R6_SHA256: &str =
    "4FC941BBA2B7CDAB0A0AACE5CD2B5B3D23E12BF1E7DD3C6DC11D0CA378FB3D30";
pub const PATCH_02_V065_R7_SHA256: &str =
    "007460A44A647E169E1FC3B6D3F7FBE477FDFC9A08315A8C31526FDD57746688";
pub const PATCH_02_V065_R8_SHA256: &str =
    "9C954E3D5A9772B565C0038E6E52624D5F219742DF3FDF4B5C88663A4FA6C306";
pub const PATCH_01_02_V065_R3_SHA256: &str =
    "7B1571EBFAF8B3D08891C2F81E392CB911878BE3E19844A67AFA3C1307A3A908";
pub const PATCH_01_02_V065_R4_SHA256: &str =
    "2C624BDAAFE86256524519037ACF72C7B013C76A0AC5C257EB5B3505C9F12A3C";
pub const PATCH_01_02_V065_R5_SHA256: &str =
    "3F35321D821EEB207CB2EABE654CC3EDF2B0F7B83C6005179FE4B1262444EAD9";
pub const PATCH_01_02_V065_R6_SHA256: &str =
    "B0922B33C47C9EBCAA2F924CB3FCF26FD5DBA2BB1642B21E5D7CF646BF60F88A";
pub const PATCH_01_02_V065_R7_SHA256: &str =
    "EB775C67DDC6DDE5D05E1526ACD8C3E39E7CCF976A4A73D42F7DCAD7ACD2A8BB";
pub const PATCH_01_02_V065_R8_SHA256: &str =
    "05C35781CC7E422FEA05231E2E4E41DF49A8B482429DA163E166223A689749E4";
pub const PATCH_01_02_V065_R9_SHA256: &str =
    "8E90AA3BB022664D1F2D278A28B2FF64300508E9E5C92204E999152ACE8EC575";
pub const PATCH_01_02_V065_R10_SHA256: &str =
    "5ED8E20E8E3B879C825B0A84B0D38DD8C2924EC58209E90FD1152E1B0A885659";
pub const PATCH_01_02_V065_R11_SHA256: &str =
    "57C61703979A30C0CFDD00BCB2C2A68D16EDD5666090229F02197EC222879B51";
pub const PATCH_01_02_V065_R12_SHA256: &str =
    "607C6F7EC65DF21D310CD6989E23B68ABD27D0A98B43A7446AD22843CDFDB338";
pub const PATCH_01_02_V065_R13_SHA256: &str =
    "2286AB7B1ABB7CD13B7828B6565744D0DD63425D12D7482CDCABAF2184C66657";
pub const PATCH_01_02_V065_R14_SHA256: &str =
    "E330E2FBB01698DE772890C0BD8DA7DCB1F2D5F236594D1B44B755616F91CF7B";
pub const PATCH_01_02_V065_R15_SHA256: &str =
    "7E95729975EAFB640C21860C93E67B4D1C668F77D0F4A193BD7DA3B25F739050";
pub const PATCH_01_02_V065_R16_SHA256: &str =
    "B70858B1BC1A962CE8FEE0C0BCE06E72EB9FE509AE24811739815550E39D76F7";
pub const PATCH_01_02_V065_R17_SHA256: &str =
    "5C8FC35A749FABC6C955689674BE134CE0ED9891E53D4A71D849F399CF660DCF";

// Backward-compatible names used by existing tests and bundle code. These
// constants intentionally remain pinned to r1 as the latest capability moves
// independently when a later revision is verified.
pub const PATCH_01_V065_SHA256: &str = PATCH_01_V065_R1_SHA256;
pub const PATCH_02_V065_PREVIEW_SHA256: &str = PATCH_02_V065_R1_SHA256;
pub const PATCH_03_V065_PREVIEW_SHA256: &str = PATCH_03_V065_R1_SHA256;
pub const PREVIEW_0102_V065_SHA256: &str = PATCH_01_02_V065_R1_SHA256;
pub const PREVIEW_0103_V065_SHA256: &str = PATCH_01_03_V065_R1_SHA256;
pub const PREVIEW_0203_V065_SHA256: &str = PATCH_02_03_V065_R1_SHA256;
pub const PREVIEW_0123_V065_SHA256: &str = PATCH_01_02_03_V065_R1_SHA256;
const LEGACY_PATCH_VERSION: &str = "1.0.0";
const PATCH_02_R1_CHANGED_FILES: &[&str] =
    &["src/adult-catalog.css", "src/app.js", "src/index.html"];
const PATCH_02_R2_CHANGED_FILES: &[&str] = &[
    "electron/adult-catalog-metadata.cjs",
    "electron/main.cjs",
    "electron/preload.cjs",
    "src/adult-catalog.css",
    "src/app.js",
    "src/index.html",
];
const PATCH_02_R8_CHANGED_FILES: &[&str] = &[
    "electron/adult-catalog-metadata.cjs",
    "electron/anilist-client.cjs",
    "electron/main.cjs",
    "electron/preload.cjs",
    "src/adult-catalog.css",
    "src/app.js",
    "src/index.html",
];
const PATCH_03_R1_CHANGED_FILES: &[&str] = &["src/app.js", "src/index.html"];
const PATCH_01_R1_CHANGED_FILES: &[&str] = &[
    "electron/dino-work-db.cjs",
    "electron/main.cjs",
    "electron/preload.cjs",
    "src/app.js",
    "src/dino-sqlite-sync.js",
    "src/index.html",
    "src/integrated-search.css",
    "src/integrated-search.js",
    "src/patch03-bridge.js",
];
const PATCH_01_R6_CHANGED_FILES: &[&str] = &[
    "electron/dino-korean-search.cjs",
    "electron/dino-work-db.cjs",
    "electron/main.cjs",
    "electron/preload.cjs",
    "src/app.js",
    "src/dino-sqlite-sync.js",
    "src/index.html",
    "src/integrated-search.css",
    "src/integrated-search.js",
    "src/patch03-bridge.js",
];
const PATCH_01_02_03_R1_CHANGED_FILES: &[&str] = &[
    "electron/dino-work-db.cjs",
    "electron/main.cjs",
    "electron/preload.cjs",
    "src/adult-catalog.css",
    "src/app.js",
    "src/dino-sqlite-sync.js",
    "src/index.html",
    "src/integrated-search.css",
    "src/integrated-search.js",
    "src/patch03-bridge.js",
];
const PATCH_01_02_R2_CHANGED_FILES: &[&str] = &[
    "electron/adult-catalog-metadata.cjs",
    "electron/dino-work-db.cjs",
    "electron/main.cjs",
    "electron/preload.cjs",
    "src/adult-catalog.css",
    "src/app.js",
    "src/dino-sqlite-sync.js",
    "src/index.html",
    "src/integrated-search.css",
    "src/integrated-search.js",
    "src/patch03-bridge.js",
];
const PATCH_01_02_R12_CHANGED_FILES: &[&str] = &[
    "electron/adult-catalog-metadata.cjs",
    "electron/anilist-client.cjs",
    "electron/dino-work-db.cjs",
    "electron/main.cjs",
    "electron/preload.cjs",
    "src/adult-catalog.css",
    "src/app.js",
    "src/dino-sqlite-sync.js",
    "src/index.html",
    "src/integrated-search.css",
    "src/integrated-search.js",
    "src/patch03-bridge.js",
];
const PATCH_01_02_R13_CHANGED_FILES: &[&str] = &[
    "electron/adult-catalog-metadata.cjs",
    "electron/anilist-client.cjs",
    "electron/dino-korean-search.cjs",
    "electron/dino-work-db.cjs",
    "electron/main.cjs",
    "electron/preload.cjs",
    "src/adult-catalog.css",
    "src/app.js",
    "src/dino-sqlite-sync.js",
    "src/index.html",
    "src/integrated-search.css",
    "src/integrated-search.js",
    "src/patch03-bridge.js",
];

#[cfg(test)]
const PATCH_01_CHANGED_FILES: &[&str] = PATCH_01_R1_CHANGED_FILES;
#[cfg(test)]
const PATCH_02_CHANGED_FILES: &[&str] = PATCH_02_R1_CHANGED_FILES;
#[cfg(test)]
const PATCH_03_CHANGED_FILES: &[&str] = PATCH_03_R1_CHANGED_FILES;
#[cfg(test)]
const PREVIEW_0123_CHANGED_FILES: &[&str] = PATCH_01_02_03_R1_CHANGED_FILES;

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub enum PatchId {
    IntegratedSearchProviderSwitch,
    AdultOnlyTab,
    DoubleSpeedBuffering,
}

impl PatchId {
    pub const ALL: [Self; 3] = [
        Self::IntegratedSearchProviderSwitch,
        Self::AdultOnlyTab,
        Self::DoubleSpeedBuffering,
    ];

    pub const fn code(self) -> &'static str {
        match self {
            Self::IntegratedSearchProviderSwitch => "01",
            Self::AdultOnlyTab => "02",
            Self::DoubleSpeedBuffering => "03",
        }
    }

    pub const fn display_name(self) -> &'static str {
        match self {
            Self::IntegratedSearchProviderSwitch => "통합 검색·공급원 전환",
            Self::AdultOnlyTab => "야애니 전용 탭",
            // In PatchSelection this slot represents the new request-module
            // feature. PatchSet keeps the legacy Flix meaning for historical
            // records; callers must not pass this selection to the legacy
            // apply/export APIs.
            Self::DoubleSpeedBuffering => "공식 앱 수정 모듈",
        }
    }

    pub const fn description(self) -> &'static str {
        match self {
            Self::IntegratedSearchProviderSwitch => {
                "여러 애니 공급원을 통합 검색하고 원하는 공급원으로 전환합니다."
            }
            Self::AdultOnlyTab => "검증된 v0.5.65 조합에서 선택 적용할 수 있습니다.",
            Self::DoubleSpeedBuffering => {
                "검증된 공식 LilacAnime 수정 모듈을 공통 트랜잭션으로 적용합니다. 과거 Flix/DoubleSpeedBuffering 기록은 별도 식별자로 보존합니다."
            }
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum FeatureAvailability {
    ManagerSelectable,
    NewInstallPaused,
    PreviewOnly,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct PatchDefinition {
    pub id: PatchId,
    pub display_name: &'static str,
    pub description: &'static str,
    pub availability: FeatureAvailability,
}

pub const PATCH_CATALOG: [PatchDefinition; 3] = [
    PatchDefinition {
        id: PatchId::IntegratedSearchProviderSwitch,
        display_name: PatchId::IntegratedSearchProviderSwitch.display_name(),
        description: PatchId::IntegratedSearchProviderSwitch.description(),
        availability: FeatureAvailability::ManagerSelectable,
    },
    PatchDefinition {
        id: PatchId::AdultOnlyTab,
        display_name: PatchId::AdultOnlyTab.display_name(),
        description: PatchId::AdultOnlyTab.description(),
        availability: FeatureAvailability::ManagerSelectable,
    },
    PatchDefinition {
        id: PatchId::DoubleSpeedBuffering,
        display_name: PatchId::DoubleSpeedBuffering.display_name(),
        description: PatchId::DoubleSpeedBuffering.description(),
        availability: FeatureAvailability::ManagerSelectable,
    },
];

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub struct PatchSet(u8);

/// Historical fingerprints for Patch 03 remain registered so installed
/// compositions can be inspected, uninstalled, and transitioned safely.
/// New installs are limited to the 01/02 feature set until Patch 03 passes its
/// playback-performance acceptance gates.
pub const fn new_install_allowed(set: PatchSet) -> bool {
    !set.contains(PatchId::DoubleSpeedBuffering)
}

impl PatchSet {
    const PATCH_01: u8 = 0b001;
    const PATCH_02: u8 = 0b010;
    const PATCH_03: u8 = 0b100;
    const PATCH_01_02: u8 = Self::PATCH_01 | Self::PATCH_02;
    const PATCH_01_03: u8 = Self::PATCH_01 | Self::PATCH_03;
    const PATCH_02_03: u8 = Self::PATCH_02 | Self::PATCH_03;
    const FULL_SET: u8 = Self::PATCH_01 | Self::PATCH_02 | Self::PATCH_03;

    pub fn from_ids(ids: &[PatchId]) -> Result<Self, &'static str> {
        if ids.is_empty() {
            return Err("패치 조합은 비어 있을 수 없습니다.");
        }
        let mut bits = 0;
        for id in ids {
            let bit = match id {
                PatchId::IntegratedSearchProviderSwitch => Self::PATCH_01,
                PatchId::AdultOnlyTab => Self::PATCH_02,
                PatchId::DoubleSpeedBuffering => Self::PATCH_03,
            };
            if bits & bit != 0 {
                return Err("패치 ID가 중복됐습니다.");
            }
            bits |= bit;
        }
        Ok(Self(bits))
    }

    pub fn parse_id(value: &str) -> Result<Self, &'static str> {
        let mut ids = Vec::new();
        for code in value.split('+') {
            let id = match code {
                "01" => PatchId::IntegratedSearchProviderSwitch,
                "02" => PatchId::AdultOnlyTab,
                "03" => PatchId::DoubleSpeedBuffering,
                _ => return Err("알 수 없는 패치 ID입니다."),
            };
            ids.push(id);
        }
        let set = Self::from_ids(&ids)?;
        if set.id() != value {
            return Err("패치 조합 ID가 정규 순서가 아닙니다.");
        }
        Ok(set)
    }

    pub fn id(self) -> String {
        PatchId::ALL
            .into_iter()
            .filter(|id| self.contains(*id))
            .map(PatchId::code)
            .collect::<Vec<_>>()
            .join("+")
    }

    pub const fn contains(self, id: PatchId) -> bool {
        let bit = match id {
            PatchId::IntegratedSearchProviderSwitch => Self::PATCH_01,
            PatchId::AdultOnlyTab => Self::PATCH_02,
            PatchId::DoubleSpeedBuffering => Self::PATCH_03,
        };
        self.0 & bit != 0
    }

    pub fn logical_combinations() -> [Self; 7] {
        [
            Self(Self::PATCH_01),
            Self(Self::PATCH_02),
            Self(Self::PATCH_03),
            Self(Self::PATCH_01 | Self::PATCH_02),
            Self(Self::PATCH_01 | Self::PATCH_03),
            Self(Self::PATCH_02 | Self::PATCH_03),
            Self(Self::PATCH_01 | Self::PATCH_02 | Self::PATCH_03),
        ]
    }
}

/// A user-confirmable target selection. Unlike `PatchSet`, it can represent
/// an empty selection without treating that as an installable composition.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub struct PatchSelection(u8);

impl PatchSelection {
    const PATCH_01: u8 = 0b001;
    const PATCH_02: u8 = 0b010;
    const PATCH_03: u8 = 0b100;

    pub const NONE: Self = Self(0);
    /// Preserve the manager's existing default behavior: patch 01 is the
    /// confirmed target until the user explicitly saves another selection.
    pub const DEFAULT: Self = Self(Self::PATCH_01);

    pub fn from_ids(ids: &[PatchId]) -> Result<Self, &'static str> {
        if ids.is_empty() {
            return Ok(Self::NONE);
        }
        let set = PatchSet::from_ids(ids)?;
        Ok(Self(set.0))
    }

    pub fn parse_id(value: &str) -> Result<Self, &'static str> {
        if value == "NONE" {
            return Ok(Self::NONE);
        }
        let set = PatchSet::parse_id(value)?;
        Ok(Self(set.0))
    }

    pub fn id(self) -> String {
        if self.is_empty() {
            "NONE".to_owned()
        } else {
            PatchSet(self.0).id()
        }
    }

    pub const fn is_empty(self) -> bool {
        self.0 == 0
    }

    pub const fn contains(self, id: PatchId) -> bool {
        let bit = match id {
            PatchId::IntegratedSearchProviderSwitch => Self::PATCH_01,
            PatchId::AdultOnlyTab => Self::PATCH_02,
            PatchId::DoubleSpeedBuffering => Self::PATCH_03,
        };
        self.0 & bit != 0
    }

    pub const fn with(self, id: PatchId, selected: bool) -> Self {
        let bit = match id {
            PatchId::IntegratedSearchProviderSwitch => Self::PATCH_01,
            PatchId::AdultOnlyTab => Self::PATCH_02,
            PatchId::DoubleSpeedBuffering => Self::PATCH_03,
        };
        if selected {
            Self(self.0 | bit)
        } else {
            Self(self.0 & !bit)
        }
    }

    pub fn manager_install_supported(self) -> bool {
        // PatchSelection bit 03 means the new request-module feature. Legacy
        // PatchSet capability records remain unchanged and are never used to
        // authorize a manager PatchSelection.
        !self.is_empty()
    }

    pub fn as_patch_set(self) -> Option<PatchSet> {
        (!self.is_empty()).then_some(PatchSet(self.0))
    }

    /// The legacy PatchSet containing only static Patch 01/02 code for this
    /// new manager selection. Patch 03 request modules are applied separately
    /// by the shared structural transaction and never interpreted as Flix.
    pub const fn base_patch_set(self) -> Option<PatchSet> {
        let base = self.0 & (Self::PATCH_01 | Self::PATCH_02);
        if base == 0 { None } else { Some(PatchSet(base)) }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum GenerationSupport {
    None,
    ExistingManagedPatch,
    SelectedOfflinePreview,
    CombinedOfflinePreview,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ManagerInstallSupport {
    Supported,
    PreviewOnly,
    Unsupported,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct KnownFingerprint {
    pub app_version: &'static str,
    pub original_sha256: &'static str,
    pub result_sha256: &'static str,
    pub changed_files: &'static [&'static str],
    pub evidence: &'static str,
}

/// Fingerprints attached to these capabilities are historical references.
/// Live-source compatibility is reported by `transaction::compatibility_report`.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct CombinationCapability {
    pub generation: GenerationSupport,
    pub manager_install: ManagerInstallSupport,
    pub fingerprint: Option<KnownFingerprint>,
}

/// A historical registered output for one combination and revision. A preview
/// receipt is never a registration; neither this catalog nor a preview grants
/// authorization for a new structural install.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct PatchRevision {
    pub id: &'static str,
    pub number: u16,
    pub installable: bool,
    pub fingerprint: KnownFingerprint,
}

fn resolve_revision_in(
    revisions: &[PatchRevision],
    revision_id: Option<&str>,
    app_version: &str,
    original_sha256: &str,
    result_sha256: &str,
) -> Option<PatchRevision> {
    let mut matches = revisions.iter().copied().filter(|revision| {
        let fingerprint = revision.fingerprint;
        revision_id.is_none_or(|id| id == revision.id)
            && app_version == fingerprint.app_version
            && original_sha256.eq_ignore_ascii_case(fingerprint.original_sha256)
            && result_sha256.eq_ignore_ascii_case(fingerprint.result_sha256)
    });
    let matched = matches.next()?;
    matches.next().is_none().then_some(matched)
}

/// Immutable r1 fingerprints. Keep these entries even after a newer revision
/// becomes the latest capability so legacy installs remain inspectable and
/// restorable. The registry below is the only place new revision IDs belong.
fn r1_fingerprint(set: PatchSet) -> Option<KnownFingerprint> {
    let (result_sha256, changed_files, evidence) = match set.0 {
        PatchSet::PATCH_01 => (
            PATCH_01_V065_R1_SHA256,
            PATCH_01_R1_CHANGED_FILES,
            "격리 v0.5.65 관리자 적용·해제 기록",
        ),
        PatchSet::PATCH_02 => (
            PATCH_02_V065_R1_SHA256,
            PATCH_02_R1_CHANGED_FILES,
            "공식 v0.5.65 원본 기반 선택 ASAR 생성·관리자 설치·전환 복구·원본 복원 격리 E2E",
        ),
        PatchSet::PATCH_03 => (
            PATCH_03_V065_R1_SHA256,
            PATCH_03_R1_CHANGED_FILES,
            "공식 v0.5.65 원본 기반 선택 ASAR 생성·관리자 설치·전환 복구·원본 복원 격리 E2E",
        ),
        PatchSet::PATCH_01_02 => (
            PATCH_01_02_V065_R1_SHA256,
            PATCH_01_02_03_R1_CHANGED_FILES,
            "공식 v0.5.65 원본 기반 선택 ASAR 생성·관리자 설치·전환 복구·원본 복원 격리 E2E",
        ),
        PatchSet::PATCH_01_03 => (
            PATCH_01_03_V065_R1_SHA256,
            PATCH_01_R1_CHANGED_FILES,
            "공식 v0.5.65 원본 기반 선택 ASAR 생성·관리자 설치·전환 복구·원본 복원 격리 E2E",
        ),
        PatchSet::PATCH_02_03 => (
            PATCH_02_03_V065_R1_SHA256,
            PATCH_02_R1_CHANGED_FILES,
            "공식 v0.5.65 원본 기반 선택 ASAR 생성·관리자 설치·전환 복구·원본 복원 격리 E2E",
        ),
        PatchSet::FULL_SET => (
            PATCH_01_02_03_V065_R1_SHA256,
            PATCH_01_02_03_R1_CHANGED_FILES,
            "공식 v0.5.65 원본 기반 통합 ASAR 관리자 설치·전환 복구·원본 복원 격리 E2E",
        ),
        _ => return None,
    };
    Some(KnownFingerprint {
        app_version: VERIFIED_APP_VERSION,
        original_sha256: OFFICIAL_V065_SHA256,
        result_sha256,
        changed_files,
        evidence,
    })
}

fn r2_fingerprint(set: PatchSet) -> Option<KnownFingerprint> {
    let (result_sha256, changed_files) = match set.0 {
        PatchSet::PATCH_01 => (PATCH_01_V065_R2_SHA256, PATCH_01_R1_CHANGED_FILES),
        PatchSet::PATCH_02 => (PATCH_02_V065_R2_SHA256, PATCH_02_R2_CHANGED_FILES),
        PatchSet::PATCH_01_02 => (PATCH_01_02_V065_R2_SHA256, PATCH_01_02_R2_CHANGED_FILES),
        PatchSet::PATCH_02_03 => (PATCH_02_03_V065_R2_SHA256, PATCH_02_R2_CHANGED_FILES),
        PatchSet::FULL_SET => (PATCH_01_02_03_V065_R2_SHA256, PATCH_01_02_R2_CHANGED_FILES),
        _ => return None,
    };
    Some(KnownFingerprint {
        app_version: VERIFIED_APP_VERSION,
        original_sha256: OFFICIAL_V065_SHA256,
        result_sha256,
        changed_files,
        evidence: "공식 v0.5.65 원본 기반 AniList 명시 Hentai 메타데이터 연결 r2; 실제 ASAR 계약 및 격리 전환·복원 E2E",
    })
}

fn r3_fingerprint(set: PatchSet) -> Option<KnownFingerprint> {
    let (result_sha256, changed_files) = match set.0 {
        PatchSet::PATCH_01 => (PATCH_01_V065_R3_SHA256, PATCH_01_R1_CHANGED_FILES),
        PatchSet::PATCH_02 => (PATCH_02_V065_R3_SHA256, PATCH_02_R2_CHANGED_FILES),
        PatchSet::PATCH_01_02 => (PATCH_01_02_V065_R3_SHA256, PATCH_01_02_R2_CHANGED_FILES),
        _ => return None,
    };
    Some(KnownFingerprint {
        app_version: VERIFIED_APP_VERSION,
        original_sha256: OFFICIAL_V065_SHA256,
        result_sha256,
        changed_files,
        evidence: if set.0 == PatchSet::PATCH_01 {
            "공식 v0.5.65 원본 기반 다중 외부 ID 브리지 그룹 연결 r3; 생성 ASAR 계약 및 격리 트랜잭션 검증"
        } else {
            "공식 v0.5.65 원본 기반 검증 메타데이터 캐시 r3; 실제 ASAR 계약·격리 전환·원본 복원 검증"
        },
    })
}

fn r4_fingerprint(set: PatchSet) -> Option<KnownFingerprint> {
    let (result_sha256, changed_files, evidence) = match set.0 {
        PatchSet::PATCH_01 => (
            PATCH_01_V065_R4_SHA256,
            PATCH_01_R1_CHANGED_FILES,
            "공식 v0.5.65 원본 기반 AniList/MAL ID 별칭 충돌 및 빈 필드 처리 수정 r4; 실제 ASAR 계약·격리 적용·기존 r3 전환·원본 복원 검증",
        ),
        PatchSet::PATCH_02 => (
            PATCH_02_V065_R4_SHA256,
            PATCH_02_R2_CHANGED_FILES,
            "공식 v0.5.65 원본 기반 AniList ID 누락 작품의 엄격한 제목·연도·형식·시즌 대조 r4; 생성 ASAR 계약 및 격리 트랜잭션 검증",
        ),
        PatchSet::PATCH_01_02 => (
            PATCH_01_02_V065_R4_SHA256,
            PATCH_01_02_R2_CHANGED_FILES,
            "공식 v0.5.65 원본 기반 통합 검색 그룹 키 충돌 수정 r4; 실제 ASAR 계약·격리 설치·전환·원본 복원 검증",
        ),
        _ => return None,
    };
    Some(KnownFingerprint {
        app_version: VERIFIED_APP_VERSION,
        original_sha256: OFFICIAL_V065_SHA256,
        result_sha256,
        changed_files,
        evidence,
    })
}

fn r5_fingerprint(set: PatchSet) -> Option<KnownFingerprint> {
    let (result_sha256, changed_files, evidence) = match set.0 {
        PatchSet::PATCH_01 => (
            PATCH_01_V065_R5_SHA256,
            PATCH_01_R1_CHANGED_FILES,
            "공식 v0.5.65 원본 기반 공급원별 회차 번호 오매칭 방지, 제목·방영일·명시적 시즌 근거 확인 및 총집편 제외 r5; 생성 ASAR 계약 검증",
        ),
        PatchSet::PATCH_02 => (
            PATCH_02_V065_R5_SHA256,
            PATCH_02_R2_CHANGED_FILES,
            "공식 v0.5.65 원본 기반 Beta 13 선택적 자막 UI 및 이어보기 수정 포함, 02 r4 이력 유지 r5; 생성 ASAR 계약·격리 전환·복원 검증",
        ),
        PatchSet::PATCH_01_02 => (
            PATCH_01_02_V065_R5_SHA256,
            PATCH_01_02_R2_CHANGED_FILES,
            "공식 v0.5.65 원본 기반 02 신뢰 메타데이터 연결 개선 및 01+02 그룹 키 수정 유지 r5; 생성 ASAR 계약·격리 설치·전환·복구·원본 복원 검증",
        ),
        _ => return None,
    };
    Some(KnownFingerprint {
        app_version: VERIFIED_APP_VERSION,
        original_sha256: OFFICIAL_V065_SHA256,
        result_sha256,
        changed_files,
        evidence,
    })
}

fn r6_fingerprint(set: PatchSet) -> Option<KnownFingerprint> {
    let (result_sha256, changed_files, evidence) = match set.0 {
        PatchSet::PATCH_01 => (
            PATCH_01_V065_R6_SHA256,
            PATCH_01_R6_CHANGED_FILES,
            "공식 v0.5.65 원본 기반 한국어 검색 인덱스 재사용, 초성·오타 판별 및 한국어 제목 정렬 r6; 실제 로컬 카탈로그 검사와 r5→r6 격리 전환·재적용·원본 복원 검증",
        ),
        PatchSet::PATCH_02 => (
            PATCH_02_V065_R6_SHA256,
            PATCH_02_R2_CHANGED_FILES,
            "공식 v0.5.65 원본 기반 Adult Catalog 메타데이터 실패 항목의 명시적 재시도와 기존 페이지 데이터 보존 r6; 실제 ASAR 계약·격리 설치·전환·원본 복원 검증",
        ),
        PatchSet::PATCH_01_02 => (
            PATCH_01_02_V065_R6_SHA256,
            PATCH_01_02_R2_CHANGED_FILES,
            "공식 v0.5.65 원본 기반 외부 AniList/MAL ID를 잇는 공급원 그룹 연결 수정 r6; 생성 ASAR 계약 및 격리 트랜잭션 검증",
        ),
        _ => return None,
    };
    Some(KnownFingerprint {
        app_version: VERIFIED_APP_VERSION,
        original_sha256: OFFICIAL_V065_SHA256,
        result_sha256,
        changed_files,
        evidence,
    })
}

fn r7_fingerprint(set: PatchSet) -> Option<KnownFingerprint> {
    let (result_sha256, changed_files, evidence) = match set.0 {
        PatchSet::PATCH_01 => (
            PATCH_01_V065_R7_SHA256,
            PATCH_01_R6_CHANGED_FILES,
            "공식 v0.5.65 원본 기반 한국어 검색과 영어 보조 결과 간 공급원별 ID 중복 제거, 시즌 분리 및 결과 수 보존 r7; 생성 ASAR 검색 회귀 검증",
        ),
        PatchSet::PATCH_02 => (
            PATCH_02_V065_R7_SHA256,
            PATCH_02_R2_CHANGED_FILES,
            "공식 v0.5.65 원본 기반 AniList GraphQL 검색 Page 별칭 응답 처리 수정 r7; 실제 공개 메타데이터 조회 및 생성 ASAR 계약 검증",
        ),
        PatchSet::PATCH_01_02 => (
            PATCH_01_02_V065_R7_SHA256,
            PATCH_01_02_R2_CHANGED_FILES,
            "공식 v0.5.65 원본 기반 Beta 13 통합 검색 및 이어보기 수정과 02 메타데이터 분류 기능 r7; 생성 ASAR 계약·격리 개정판 전환·원본 복원 검증",
        ),
        _ => return None,
    };
    Some(KnownFingerprint {
        app_version: VERIFIED_APP_VERSION,
        original_sha256: OFFICIAL_V065_SHA256,
        result_sha256,
        changed_files,
        evidence,
    })
}

fn r8_fingerprint(set: PatchSet) -> Option<KnownFingerprint> {
    let (result_sha256, changed_files, evidence) = match set.0 {
        PatchSet::PATCH_01 => (
            PATCH_01_V065_R8_SHA256,
            PATCH_01_R6_CHANGED_FILES,
            "공식 v0.5.65 원본 기반 한국어 카탈로그 검색의 공급원 작품 ID 중복을 60개 제한 전에 제거해 다른 시즌·특별편 누락 방지 r8; 생성 ASAR 검색 회귀 검증",
        ),
        PatchSet::PATCH_02 => (
            PATCH_02_V065_R8_SHA256,
            PATCH_02_R8_CHANGED_FILES,
            "공식 v0.5.65 원본 기반 AniList 오류 유형 진단, 429 메타데이터 요청 1회 제한 및 안전한 오류 로그 r8; 기존 수동 분류·작품 식별 기준 유지",
        ),
        PatchSet::PATCH_01_02 => (
            PATCH_01_02_V065_R8_SHA256,
            PATCH_01_02_R2_CHANGED_FILES,
            "공식 v0.5.65 원본 기반 통합 검색 AniList/MAL ID 별칭 충돌 및 빈 필드 처리 수정, 02 r5 유지 r8; 실제 ASAR 계약·격리 적용·전환·원본 복원 검증",
        ),
        _ => return None,
    };
    Some(KnownFingerprint {
        app_version: VERIFIED_APP_VERSION,
        original_sha256: OFFICIAL_V065_SHA256,
        result_sha256,
        changed_files,
        evidence,
    })
}

fn r9_fingerprint(set: PatchSet) -> Option<KnownFingerprint> {
    let (result_sha256, changed_files, evidence) = match set.0 {
        PatchSet::PATCH_01 => (
            PATCH_01_V065_R9_SHA256,
            PATCH_01_R6_CHANGED_FILES,
            "공식 v0.5.65 원본 기반 한국어 검색에서 검색어와 무관한 공급원 결과 제거, ID로 연결된 해외 공급원과 시즌 결과 유지 r9; 생성 ASAR 계약 및 격리 전환·복원 검증",
        ),
        PatchSet::PATCH_01_02 => (
            PATCH_01_02_V065_R9_SHA256,
            PATCH_01_02_R2_CHANGED_FILES,
            "공식 v0.5.65 원본 기반 Adult Catalog 메타데이터 실패 항목 재시도와 기존 페이지 데이터 보존, 01 r4 검색 동작 유지 r9; 실제 ASAR 계약·격리 설치·전환·원본 복원 검증",
        ),
        _ => return None,
    };
    Some(KnownFingerprint {
        app_version: VERIFIED_APP_VERSION,
        original_sha256: OFFICIAL_V065_SHA256,
        result_sha256,
        changed_files,
        evidence,
    })
}

fn r10_fingerprint(set: PatchSet) -> Option<KnownFingerprint> {
    let (result_sha256, changed_files, evidence) = match set.0 {
        PatchSet::PATCH_01 => (
            PATCH_01_V065_R10_SHA256,
            PATCH_01_R6_CHANGED_FILES,
            "공식 v0.5.65 원본 기반 AniList·공급원 제목 변형의 검증 증거 전달, 한국어 검색 결과 관련도 판정과 작품 병합 분리 r10; 생성 ASAR 전체 경로 회귀 검증",
        ),
        PatchSet::PATCH_01_02 => (
            PATCH_01_02_V065_R10_SHA256,
            PATCH_01_02_R2_CHANGED_FILES,
            "공식 v0.5.65 원본 기반 패치 01의 공급원별 회차 번호 오매칭 방지, 제목·방영일·명시적 시즌 근거 확인 및 총집편 제외, 02 r6 유지 r10; 생성 ASAR 계약 검증",
        ),
        _ => return None,
    };
    Some(KnownFingerprint {
        app_version: VERIFIED_APP_VERSION,
        original_sha256: OFFICIAL_V065_SHA256,
        result_sha256,
        changed_files,
        evidence,
    })
}

fn r11_fingerprint(set: PatchSet) -> Option<KnownFingerprint> {
    if set.0 != PatchSet::PATCH_01_02 {
        return None;
    }
    Some(KnownFingerprint {
        app_version: VERIFIED_APP_VERSION,
        original_sha256: OFFICIAL_V065_SHA256,
        result_sha256: PATCH_01_02_V065_R11_SHA256,
        changed_files: PATCH_01_02_R2_CHANGED_FILES,
        evidence: "공식 v0.5.65 원본 기반 AniList GraphQL 검색 Page 별칭 응답 처리 수정, 01 r5 유지 r11; 실제 공개 메타데이터 조회 및 생성 ASAR 계약 검증",
    })
}

fn r12_fingerprint(set: PatchSet) -> Option<KnownFingerprint> {
    if set.0 != PatchSet::PATCH_01_02 {
        return None;
    }
    Some(KnownFingerprint {
        app_version: VERIFIED_APP_VERSION,
        original_sha256: OFFICIAL_V065_SHA256,
        result_sha256: PATCH_01_02_V065_R12_SHA256,
        changed_files: PATCH_01_02_R12_CHANGED_FILES,
        evidence: "공식 v0.5.65 원본 기반 Adult Catalog HTTP·429·시간 초과·GraphQL·형식·식별 실패 구분, 메타데이터 요청 단일 시도 및 안전 진단 로그; 01 r5 유지 r12",
    })
}

fn r13_fingerprint(set: PatchSet) -> Option<KnownFingerprint> {
    if set.0 != PatchSet::PATCH_01_02 {
        return None;
    }
    Some(KnownFingerprint {
        app_version: VERIFIED_APP_VERSION,
        original_sha256: OFFICIAL_V065_SHA256,
        result_sha256: PATCH_01_02_V065_R13_SHA256,
        changed_files: PATCH_01_02_R13_CHANGED_FILES,
        evidence: "공식 v0.5.65 원본 기반 한국어 검색 인덱스 재사용 및 검색 회귀 수정, 기존 Adult Catalog r8 및 명시적 Hentai 분류 조건 유지; 실제 로컬 카탈로그 검사와 r12→r13·r13→01 r6 격리 전환 및 공식 원본 복원 검증",
    })
}

fn r14_fingerprint(set: PatchSet) -> Option<KnownFingerprint> {
    if set.0 != PatchSet::PATCH_01_02 {
        return None;
    }
    Some(KnownFingerprint {
        app_version: VERIFIED_APP_VERSION,
        original_sha256: OFFICIAL_V065_SHA256,
        result_sha256: PATCH_01_02_V065_R14_SHA256,
        changed_files: PATCH_01_02_R13_CHANGED_FILES,
        evidence: "공식 v0.5.65 원본 기반 한국어 검색 및 영어 보조 검색 간 공급원별 ID 중복 제거, 기존 Adult Catalog r8 유지 r14; 생성 ASAR 검색 회귀 검증",
    })
}

fn r15_fingerprint(set: PatchSet) -> Option<KnownFingerprint> {
    if set.0 != PatchSet::PATCH_01_02 {
        return None;
    }
    Some(KnownFingerprint {
        app_version: VERIFIED_APP_VERSION,
        original_sha256: OFFICIAL_V065_SHA256,
        result_sha256: PATCH_01_02_V065_R15_SHA256,
        changed_files: PATCH_01_02_R13_CHANGED_FILES,
        evidence: "공식 v0.5.65 원본 기반 한국어 카탈로그 검색의 공급원 작품 ID 중복을 60개 제한 전에 제거, 기존 Adult Catalog r8 유지 r15; 생성 ASAR 검색 회귀 검증",
    })
}

fn r16_fingerprint(set: PatchSet) -> Option<KnownFingerprint> {
    if set.0 != PatchSet::PATCH_01_02 {
        return None;
    }
    Some(KnownFingerprint {
        app_version: VERIFIED_APP_VERSION,
        original_sha256: OFFICIAL_V065_SHA256,
        result_sha256: PATCH_01_02_V065_R16_SHA256,
        changed_files: PATCH_01_02_R13_CHANGED_FILES,
        evidence: "공식 v0.5.65 원본 기반 한국어 통합 검색에서 무관한 공급원 결과 제거, ID로 연결된 해외 공급원·시즌 검색 유지; 02 r8 및 엄격한 Hentai 분류 조건 유지 r16; 생성 ASAR 계약 및 격리 전환·복원 검증",
    })
}

fn r17_fingerprint(set: PatchSet) -> Option<KnownFingerprint> {
    if set.0 != PatchSet::PATCH_01_02 {
        return None;
    }
    Some(KnownFingerprint {
        app_version: VERIFIED_APP_VERSION,
        original_sha256: OFFICIAL_V065_SHA256,
        result_sha256: PATCH_01_02_V065_R17_SHA256,
        changed_files: PATCH_01_02_R13_CHANGED_FILES,
        evidence: "공식 v0.5.65 원본 기반 검증된 해외 제목 검색 결과를 작품 식별 증거와 함께 렌더러까지 전달, 무관 결과와 시즌 충돌 제외; 기존 02 r8 유지 r17; 생성 ASAR 전체 경로 회귀 검증",
    })
}

/// All registered fingerprints, including superseded revisions. Add a later
/// revision only after its exact output, selection, transition and recovery
/// results are verified. Preview receipts never add entries here.
pub fn registered_revisions(set: PatchSet) -> Vec<PatchRevision> {
    let mut revisions = match r1_fingerprint(set) {
        Some(fingerprint) => vec![PatchRevision {
            id: "r1",
            number: 1,
            installable: true,
            fingerprint,
        }],
        None => Vec::new(),
    };

    if let Some(fingerprint) = r2_fingerprint(set) {
        revisions.push(PatchRevision {
            id: "r2",
            number: 2,
            installable: true,
            fingerprint,
        });
    }

    if let Some(fingerprint) = r3_fingerprint(set) {
        revisions.push(PatchRevision {
            id: "r3",
            number: 3,
            installable: true,
            fingerprint,
        });
    }

    if let Some(fingerprint) = r4_fingerprint(set) {
        revisions.push(PatchRevision {
            id: "r4",
            number: 4,
            installable: true,
            fingerprint,
        });
    }

    if let Some(fingerprint) = r5_fingerprint(set) {
        revisions.push(PatchRevision {
            id: "r5",
            number: 5,
            installable: true,
            fingerprint,
        });
    }

    if let Some(fingerprint) = r6_fingerprint(set) {
        revisions.push(PatchRevision {
            id: "r6",
            number: 6,
            installable: true,
            fingerprint,
        });
    }

    if let Some(fingerprint) = r7_fingerprint(set) {
        revisions.push(PatchRevision {
            id: "r7",
            number: 7,
            installable: true,
            fingerprint,
        });
    }

    if let Some(fingerprint) = r8_fingerprint(set) {
        revisions.push(PatchRevision {
            id: "r8",
            number: 8,
            installable: true,
            fingerprint,
        });
    }

    if let Some(fingerprint) = r9_fingerprint(set) {
        revisions.push(PatchRevision {
            id: "r9",
            number: 9,
            installable: true,
            fingerprint,
        });
    }

    if let Some(fingerprint) = r10_fingerprint(set) {
        revisions.push(PatchRevision {
            id: "r10",
            number: 10,
            installable: true,
            fingerprint,
        });
    }

    if let Some(fingerprint) = r11_fingerprint(set) {
        revisions.push(PatchRevision {
            id: "r11",
            number: 11,
            installable: true,
            fingerprint,
        });
    }

    if let Some(fingerprint) = r12_fingerprint(set) {
        revisions.push(PatchRevision {
            id: "r12",
            number: 12,
            installable: true,
            fingerprint,
        });
    }

    if let Some(fingerprint) = r13_fingerprint(set) {
        revisions.push(PatchRevision {
            id: "r13",
            number: 13,
            installable: true,
            fingerprint,
        });
    }

    if let Some(fingerprint) = r14_fingerprint(set) {
        revisions.push(PatchRevision {
            id: "r14",
            number: 14,
            installable: true,
            fingerprint,
        });
    }

    if let Some(fingerprint) = r15_fingerprint(set) {
        revisions.push(PatchRevision {
            id: "r15",
            number: 15,
            installable: true,
            fingerprint,
        });
    }

    if let Some(fingerprint) = r16_fingerprint(set) {
        revisions.push(PatchRevision {
            id: "r16",
            number: 16,
            installable: true,
            fingerprint,
        });
    }

    if let Some(fingerprint) = r17_fingerprint(set) {
        revisions.push(PatchRevision {
            id: "r17",
            number: 17,
            installable: true,
            fingerprint,
        });
    }

    revisions.sort_by_key(|revision| revision.number);
    revisions
}

pub fn resolve_registered_revision(
    set: PatchSet,
    revision_id: Option<&str>,
    app_version: &str,
    original_sha256: &str,
    result_sha256: &str,
) -> Option<PatchRevision> {
    resolve_revision_in(
        &registered_revisions_for(set, app_version),
        revision_id,
        app_version,
        original_sha256,
        result_sha256,
    )
}

pub fn latest_installable_revision(set: PatchSet) -> Option<PatchRevision> {
    registered_revisions(set)
        .into_iter()
        .filter(|revision| revision.installable)
        .max_by_key(|revision| revision.number)
}

/// Historical revision records retained for schema-1 installations,
/// compatibility migration, and regression tests. New installation eligibility
/// is decided from the current ASAR's structural compatibility report in
/// `transaction`, not from this version-indexed history.
pub fn registered_revisions_for(set: PatchSet, app_version: &str) -> Vec<PatchRevision> {
    if app_version == VERIFIED_APP_VERSION {
        let revisions = registered_revisions(set);
        #[cfg(feature = "isolated-validation-candidates")]
        let revisions = {
            let mut revisions = revisions;
            revisions.extend(isolated_v065_validation_candidates(set));
            revisions
        };
        return revisions;
    }
    if app_version != VERIFIED_APP_V067_VERSION || !new_install_allowed(set) {
        return Vec::new();
    }

    let Some(mut revision) = latest_installable_revision(set) else {
        return Vec::new();
    };
    let Some(result_sha256) = v067_result_sha256(set) else {
        return Vec::new();
    };
    if !is_sha256(result_sha256) {
        return Vec::new();
    }
    revision.fingerprint = KnownFingerprint {
        app_version: VERIFIED_APP_V067_VERSION,
        original_sha256: OFFICIAL_V067_SHA256,
        result_sha256,
        changed_files: revision.fingerprint.changed_files,
        evidence: "공식 v0.5.67 원본 SHA 및 생성 ASAR SHA를 고정한 버전별 패치 등록",
    };
    let mut revisions = vec![revision];
    #[cfg(feature = "isolated-validation-candidates")]
    revisions.extend(isolated_v067_validation_candidates(set));
    revisions.sort_by_key(|item| item.number);
    revisions
}

fn is_sha256(value: &str) -> bool {
    value.len() == 64 && value.bytes().all(|byte| byte.is_ascii_hexdigit())
}

fn v067_result_sha256(set: PatchSet) -> Option<&'static str> {
    match set.0 {
        PatchSet::PATCH_01 => Some(PATCH_01_V067_R10_SHA256),
        PatchSet::PATCH_02 => Some(PATCH_02_V067_R8_SHA256),
        PatchSet::PATCH_01_02 => Some(PATCH_01_02_V067_R17_SHA256),
        _ => None,
    }
}

/// Exact, opt-in registrations for the isolated validation manager. These
/// hashes are derived from generated receipts for the pinned official source;
/// release builds do not compile this candidate catalog.
#[cfg(feature = "isolated-validation-candidates")]
fn isolated_v067_validation_candidate(set: PatchSet) -> Option<PatchRevision> {
    let (id, number, result_sha256, changed_files) = match set.0 {
        PatchSet::PATCH_01 => (
            "r11",
            11,
            PATCH_01_V067_VALIDATION_R11_SHA256,
            PATCH_01_V067_VALIDATION_R11_FILES,
        ),
        PatchSet::PATCH_02 => (
            "r9",
            9,
            PATCH_02_V067_VALIDATION_R9_SHA256,
            PATCH_02_V067_VALIDATION_R9_FILES,
        ),
        PatchSet::PATCH_01_02 => (
            "r18",
            18,
            PATCH_01_02_V067_VALIDATION_R18_SHA256,
            PATCH_01_02_V067_VALIDATION_R18_FILES,
        ),
        _ => return None,
    };
    Some(PatchRevision {
        id,
        number,
        installable: true,
        fingerprint: KnownFingerprint {
            app_version: VERIFIED_APP_V067_VERSION,
            original_sha256: OFFICIAL_V067_SHA256,
            result_sha256,
            changed_files,
            evidence: "격리 검증 전용: 공식 v0.5.67 원본 및 생성 결과 SHA-256이 일치하는 opt-in 후보 등록",
        },
    })
}

#[cfg(feature = "isolated-validation-candidates")]
fn isolated_v067_validation_candidates(set: PatchSet) -> Vec<PatchRevision> {
    let mut revisions = isolated_v067_validation_candidate(set).into_iter().collect::<Vec<_>>();
    let previous = match set.0 {
        PatchSet::PATCH_01 => Some((
            "r12",
            12,
            PATCH_01_V067_VALIDATION_R12_SHA256,
            PATCH_01_V067_VALIDATION_R12_FILES,
        )),
        PatchSet::PATCH_01_02 => Some((
            "r19",
            19,
            PATCH_01_02_V067_VALIDATION_R19_SHA256,
            PATCH_01_02_V067_VALIDATION_R19_FILES,
        )),
        _ => None,
    };
    if let Some((id, number, result_sha256, changed_files)) = previous {
        revisions.push(PatchRevision {
            id,
            number,
            installable: true,
            fingerprint: KnownFingerprint {
                app_version: VERIFIED_APP_V067_VERSION,
                original_sha256: OFFICIAL_V067_SHA256,
                result_sha256,
                changed_files,
                evidence: "격리 검증 전용: 이전 공급원 이어보기 helper 결과의 공식 v0.5.67 ASAR 전체 SHA-256 검증",
            },
        });
    }
    let earlier_latest = match set.0 {
        PatchSet::PATCH_01 => Some((
            "r13",
            13,
            PATCH_01_V067_VALIDATION_R13_SHA256,
            PATCH_01_V067_VALIDATION_R12_FILES,
        )),
        PatchSet::PATCH_01_02 => Some((
            "r20",
            20,
            PATCH_01_02_V067_VALIDATION_R20_SHA256,
            PATCH_01_02_V067_VALIDATION_R19_FILES,
        )),
        _ => None,
    };
    if let Some((id, number, result_sha256, changed_files)) = earlier_latest {
        revisions.push(PatchRevision {
            id,
            number,
            installable: true,
            fingerprint: KnownFingerprint {
                app_version: VERIFIED_APP_V067_VERSION,
                original_sha256: OFFICIAL_V067_SHA256,
                result_sha256,
                changed_files,
                evidence: "격리 검증 전용: 공급원 연속 전환 이어보기 후보의 v0.5.67 생성 ASAR 전체 SHA-256 검증",
            },
        });
    }
    let previous_provider_resume = match set.0 {
        PatchSet::PATCH_01_02 => Some((
            "r21",
            21,
            PATCH_01_02_V067_VALIDATION_R21_SHA256,
            PATCH_01_02_V067_VALIDATION_R19_FILES,
        )),
        _ => None,
    };
    if let Some((id, number, result_sha256, changed_files)) = previous_provider_resume {
        revisions.push(PatchRevision {
            id,
            number,
            installable: true,
            fingerprint: KnownFingerprint {
                app_version: VERIFIED_APP_V067_VERSION,
                original_sha256: OFFICIAL_V067_SHA256,
                result_sha256,
                changed_files,
                evidence: "격리 검증 전용: 라이브러리 원어·원제 필터 보완 전 01+02 r21 생성 ASAR 지문 보존",
            },
        });
    }
    let previous_diagnostic_candidate = match set.0 {
        PatchSet::PATCH_02 => Some((
            "r11",
            11,
            PATCH_02_V067_VALIDATION_R11_SHA256,
            PATCH_02_V067_VALIDATION_R9_FILES,
        )),
        PatchSet::PATCH_01_02 => Some((
            "r23",
            23,
            PATCH_01_02_V067_VALIDATION_R23_SHA256,
            PATCH_01_02_V067_VALIDATION_R19_FILES,
        )),
        _ => None,
    };
    if let Some((id, number, result_sha256, changed_files)) = previous_diagnostic_candidate {
        revisions.push(PatchRevision {
            id,
            number,
            installable: true,
            fingerprint: KnownFingerprint {
                app_version: VERIFIED_APP_V067_VERSION,
                original_sha256: OFFICIAL_V067_SHA256,
                result_sha256,
                changed_files,
                evidence: "격리 검증 전용: 오류 유형 구체화 전 Patch 02 r11/01+02 r23 결과 지문 보존",
            },
        });
    }
    let previous_adult_catalog = match set.0 {
        PatchSet::PATCH_02 => Some((
            "r10",
            10,
            PATCH_02_V067_VALIDATION_R10_SHA256,
            PATCH_02_V067_VALIDATION_R9_FILES,
        )),
        PatchSet::PATCH_01_02 => Some((
            "r22",
            22,
            PATCH_01_02_V067_VALIDATION_R22_SHA256,
            PATCH_01_02_V067_VALIDATION_R19_FILES,
        )),
        _ => None,
    };
    if let Some((id, number, result_sha256, changed_files)) = previous_adult_catalog {
        revisions.push(PatchRevision {
            id,
            number,
            installable: true,
            fingerprint: KnownFingerprint {
                app_version: VERIFIED_APP_V067_VERSION,
                original_sha256: OFFICIAL_V067_SHA256,
                result_sha256,
                changed_files,
                evidence: "격리 검증 전용: 수동 지정 동의어 및 Adult Catalog 보조 제목 UI 변경 전 결과의 SHA-256 보존",
            },
        });
    }
    let previous_transport_diagnostic = match set.0 {
        PatchSet::PATCH_02 => Some((
            "r12",
            12,
            PATCH_02_V067_VALIDATION_R12_SHA256,
            PATCH_02_V067_VALIDATION_R9_FILES,
        )),
        PatchSet::PATCH_01_02 => Some((
            "r24",
            24,
            PATCH_01_02_V067_VALIDATION_R24_SHA256,
            PATCH_01_02_V067_VALIDATION_R19_FILES,
        )),
        _ => None,
    };
    if let Some((id, number, result_sha256, changed_files)) = previous_transport_diagnostic {
        revisions.push(PatchRevision {
            id,
            number,
            installable: true,
            fingerprint: KnownFingerprint {
                app_version: VERIFIED_APP_V067_VERSION,
                original_sha256: OFFICIAL_V067_SHA256,
                result_sha256,
                changed_files,
                evidence: "격리 검증 전용: 현재 transport 진단 소스 반영 전 r12/r24 결과 지문 보존",
            },
        });
    }
    let previous_accessibility_ui = match set.0 {
        PatchSet::PATCH_02 => Some((
            "r13",
            13,
            PATCH_02_V067_VALIDATION_R13_SHA256,
            PATCH_02_V067_VALIDATION_R9_FILES,
        )),
        PatchSet::PATCH_01_02 => Some((
            "r25",
            25,
            PATCH_01_02_V067_VALIDATION_R25_SHA256,
            PATCH_01_02_V067_VALIDATION_R19_FILES,
        )),
        _ => None,
    };
    if let Some((id, number, result_sha256, changed_files)) = previous_accessibility_ui {
        revisions.push(PatchRevision {
            id,
            number,
            installable: true,
            fingerprint: KnownFingerprint {
                app_version: VERIFIED_APP_V067_VERSION,
                original_sha256: OFFICIAL_V067_SHA256,
                result_sha256,
                changed_files,
                evidence: "격리 검증 전용: 현재 AniList transport 진단과 동의어 검색 및 Adult Catalog 보조 제목 렌더러를 포함한 v0.5.67 ASAR 전체 SHA-256 검증",
            },
        });
    }
    let previous_retry_empty_state = match set.0 {
        PatchSet::PATCH_01 => Some((
            "r14",
            14,
            PATCH_01_V067_VALIDATION_R14_SHA256,
            PATCH_01_V067_VALIDATION_R12_FILES,
        )),
        PatchSet::PATCH_02 => Some((
            "r14",
            14,
            PATCH_02_V067_VALIDATION_R14_SHA256,
            PATCH_02_V067_VALIDATION_R9_FILES,
        )),
        PatchSet::PATCH_01_02 => Some((
            "r26",
            26,
            PATCH_01_02_V067_VALIDATION_R26_SHA256,
            PATCH_01_02_V067_VALIDATION_R19_FILES,
        )),
        _ => None,
    };
    if let Some((id, number, result_sha256, changed_files)) = previous_retry_empty_state {
        revisions.push(PatchRevision {
            id,
            number,
            installable: true,
            fingerprint: KnownFingerprint {
                app_version: VERIFIED_APP_V067_VERSION,
                original_sha256: OFFICIAL_V067_SHA256,
                result_sha256,
                changed_files,
                evidence: "격리 검증 전용: 44px 조작 영역 보완 전 Adult Catalog 검색 결과 없음 안내를 포함한 이전 후보 지문 보존",
            },
        });
    }
    let previous_settings_tab = match set.0 {
        PatchSet::PATCH_01 => Some((
            "r15",
            15,
            PATCH_01_V067_VALIDATION_R15_SHA256,
            PATCH_01_V067_VALIDATION_R12_FILES,
        )),
        PatchSet::PATCH_02 => Some((
            "r15",
            15,
            PATCH_02_V067_VALIDATION_R15_SHA256,
            PATCH_02_V067_VALIDATION_R9_FILES,
        )),
        PatchSet::PATCH_01_02 => Some((
            "r27",
            27,
            PATCH_01_02_V067_VALIDATION_R27_SHA256,
            PATCH_01_02_V067_VALIDATION_R19_FILES,
        )),
        _ => None,
    };
    if let Some((id, number, result_sha256, changed_files)) = previous_settings_tab {
        revisions.push(PatchRevision {
            id,
            number,
            installable: true,
            fingerprint: KnownFingerprint {
                app_version: VERIFIED_APP_V067_VERSION,
                original_sha256: OFFICIAL_V067_SHA256,
                result_sha256,
                changed_files,
                evidence: "격리 검증 전용: 내부 DinoPatch 설정 탭 적용 전 생성 ASAR 전체 SHA-256 보존",
            },
        });
    }
    let previous_settings_module = match set.0 {
        PatchSet::PATCH_01 => Some(("r16", 16, PATCH_01_V067_VALIDATION_R16_SHA256, PATCH_01_V067_VALIDATION_R16_FILES)),
        PatchSet::PATCH_02 => Some(("r16", 16, PATCH_02_V067_VALIDATION_R16_SHA256, PATCH_02_V067_VALIDATION_R16_FILES)),
        PatchSet::PATCH_01_02 => Some(("r28", 28, PATCH_01_02_V067_VALIDATION_R28_SHA256, PATCH_01_02_V067_VALIDATION_R28_FILES)),
        _ => None,
    };
    if let Some((id, number, result_sha256, changed_files)) = previous_settings_module {
        revisions.push(PatchRevision {
            id,
            number,
            installable: true,
            fingerprint: KnownFingerprint {
                app_version: VERIFIED_APP_V067_VERSION,
                original_sha256: OFFICIAL_V067_SHA256,
                result_sha256,
                changed_files,
                evidence: "격리 검증 전용: DinoPatch 설정 탭 적용 및 저장 기능이 포함된 이전 생성 ASAR 전체 SHA-256 보존",
            },
        });
    }
    let previous_settings_module_latest = match set.0 {
        PatchSet::PATCH_01 => Some(("r17", 17, PATCH_01_V067_VALIDATION_R17_SHA256, PATCH_01_V067_VALIDATION_R17_FILES)),
        PatchSet::PATCH_02 => Some(("r17", 17, PATCH_02_V067_VALIDATION_R17_SHA256, PATCH_02_V067_VALIDATION_R17_FILES)),
        PatchSet::PATCH_01_02 => Some(("r29", 29, PATCH_01_02_V067_VALIDATION_R29_SHA256, PATCH_01_02_V067_VALIDATION_R29_FILES)),
        _ => None,
    };
    if let Some((id, number, result_sha256, changed_files)) = previous_settings_module_latest {
        revisions.push(PatchRevision {
            id,
            number,
            installable: true,
            fingerprint: KnownFingerprint {
                app_version: VERIFIED_APP_V067_VERSION,
                original_sha256: OFFICIAL_V067_SHA256,
                result_sha256,
                changed_files,
                evidence: "격리 검증 전용: 내부 설정이 조합별 표시를 하지 않고 Patch 03 단독 설정 탭 연결 전 생성한 이전 ASAR 전체 SHA-256 보존",
            },
        });
    }
    let previous_settings_latest = match set.0 {
        PatchSet::PATCH_01 => Some(("r18", 18, PATCH_01_V067_VALIDATION_R18_SHA256, PATCH_01_V067_VALIDATION_R18_FILES)),
        PatchSet::PATCH_02 => Some(("r18", 18, PATCH_02_V067_VALIDATION_R18_SHA256, PATCH_02_V067_VALIDATION_R18_FILES)),
        PatchSet::PATCH_01_02 => Some(("r30", 30, PATCH_01_02_V067_VALIDATION_R30_SHA256, PATCH_01_02_V067_VALIDATION_R30_FILES)),
        _ => None,
    };
    if let Some((id, number, result_sha256, changed_files)) = previous_settings_latest {
        revisions.push(PatchRevision {
            id,
            number,
            installable: true,
            fingerprint: KnownFingerprint {
                app_version: VERIFIED_APP_V067_VERSION,
                original_sha256: OFFICIAL_V067_SHA256,
                result_sha256,
                changed_files,
                evidence: "격리 검증 전용: 내부 설정 대기열 이동·저장소 오류 안내 보완 전 생성 ASAR 전체 SHA-256 보존",
            },
        });
    }
    let immediately_previous_settings = match set.0 {
        PatchSet::PATCH_01 => Some(("r19", 19, PATCH_01_V067_VALIDATION_R19_SHA256, PATCH_01_V067_VALIDATION_R18_FILES)),
        PatchSet::PATCH_02 => Some(("r19", 19, PATCH_02_V067_VALIDATION_R19_SHA256, PATCH_02_V067_VALIDATION_R18_FILES)),
        PatchSet::PATCH_01_02 => Some(("r31", 31, PATCH_01_02_V067_VALIDATION_R31_SHA256, PATCH_01_02_V067_VALIDATION_R30_FILES)),
        _ => None,
    };
    if let Some((id, number, result_sha256, changed_files)) = immediately_previous_settings {
        revisions.push(PatchRevision {
            id,
            number,
            installable: true,
            fingerprint: KnownFingerprint {
                app_version: VERIFIED_APP_V067_VERSION,
                original_sha256: OFFICIAL_V067_SHA256,
                result_sha256,
                changed_files,
                evidence: "격리 검증 전용: 지원하지 않는 설정 저장 형식 덮어쓰기 방지 전 생성 ASAR SHA-256 보존",
            },
        });
    }
    let latest = match set.0 {
        PatchSet::PATCH_01 => Some((
            "r20",
            20,
            PATCH_01_V067_VALIDATION_R20_SHA256,
            PATCH_01_V067_VALIDATION_R18_FILES,
        )),
        PatchSet::PATCH_02 => Some((
            "r20",
            20,
            PATCH_02_V067_VALIDATION_R20_SHA256,
            PATCH_02_V067_VALIDATION_R18_FILES,
        )),
        PatchSet::PATCH_01_02 => Some((
            "r32",
            32,
            PATCH_01_02_V067_VALIDATION_R32_SHA256,
            PATCH_01_02_V067_VALIDATION_R30_FILES,
        )),
        _ => None,
    };
    if let Some((id, number, result_sha256, changed_files)) = latest {
        let evidence = match set.0 {
            PatchSet::PATCH_01 => {
                "격리 검증 전용: DinoPatch 내부 설정 기능 표시, 접근성 연결 및 Patch 01 옵션을 포함한 v0.5.67 생성 ASAR 전체 SHA-256 검증"
            }
            PatchSet::PATCH_02 | PatchSet::PATCH_01_02 => {
                "격리 검증 전용: DinoPatch 내부 설정 기능 표시, 모듈별 설정 키 격리와 Adult Catalog 자동 조회 제어를 포함한 v0.5.67 생성 ASAR 전체 SHA-256 검증"
            }
            _ => unreachable!(),
        };
        revisions.push(PatchRevision {
            id,
            number,
            installable: true,
            fingerprint: KnownFingerprint {
                app_version: VERIFIED_APP_V067_VERSION,
                original_sha256: OFFICIAL_V067_SHA256,
                result_sha256,
                changed_files,
                evidence,
            },
        });
    }
    let latest_settings_status = match set.0 {
        PatchSet::PATCH_01 => Some((
            "r21",
            21,
            PATCH_01_V067_VALIDATION_R21_SHA256,
            PATCH_01_V067_VALIDATION_R18_FILES,
        )),
        PatchSet::PATCH_02 => Some((
            "r21",
            21,
            PATCH_02_V067_VALIDATION_R21_SHA256,
            PATCH_02_V067_VALIDATION_R18_FILES,
        )),
        PatchSet::PATCH_01_02 => Some((
            "r33",
            33,
            PATCH_01_02_V067_VALIDATION_R33_SHA256,
            PATCH_01_02_V067_VALIDATION_R30_FILES,
        )),
        _ => None,
    };
    if let Some((id, number, result_sha256, changed_files)) = latest_settings_status {
        revisions.push(PatchRevision {
            id,
            number,
            installable: true,
            fingerprint: KnownFingerprint {
                app_version: VERIFIED_APP_V067_VERSION,
                original_sha256: OFFICIAL_V067_SHA256,
                result_sha256,
                changed_files,
                evidence: "격리 검증 전용: DinoPatch 버전·실제 조합 표시, Patch 03과 레거시 DoubleSpeedBuffering 구분 및 설정 저장 경합 보호를 포함한 v0.5.67 생성 ASAR 전체 SHA-256 검증",
            },
        });
    }
    let current_source_preview = match set.0 {
        PatchSet::PATCH_01 => Some((
            "r22",
            22,
            PATCH_01_V067_VALIDATION_R22_SHA256,
            PATCH_01_V067_VALIDATION_R16_FILES,
        )),
        PatchSet::PATCH_02 => Some((
            "r22",
            22,
            PATCH_02_V067_VALIDATION_R22_SHA256,
            PATCH_02_V067_VALIDATION_R16_FILES,
        )),
        PatchSet::PATCH_01_02 => Some((
            "r34",
            34,
            PATCH_01_02_V067_VALIDATION_R34_SHA256,
            PATCH_01_02_V067_VALIDATION_R28_FILES,
        )),
        _ => None,
    };
    if let Some((id, number, result_sha256, changed_files)) = current_source_preview {
        revisions.push(PatchRevision {
            id,
            number,
            installable: true,
            fingerprint: KnownFingerprint {
                app_version: VERIFIED_APP_V067_VERSION,
                original_sha256: OFFICIAL_V067_SHA256,
                result_sha256,
                changed_files,
                evidence: "격리 검증 전용: 현재 소스 프리뷰의 파일별 해시와 공식 v0.5.67 원본에서 생성한 전체 ASAR SHA-256을 검증한 후보",
            },
        });
    }
    revisions
}

#[cfg(feature = "isolated-validation-candidates")]
fn isolated_v065_validation_candidates(set: PatchSet) -> Vec<PatchRevision> {
    let latest = match set.0 {
        PatchSet::PATCH_01 => Some((
            "r11",
            11,
            PATCH_01_V065_VALIDATION_R11_SHA256,
            PATCH_01_V065_VALIDATION_R11_FILES,
        )),
        PatchSet::PATCH_01_02 => Some((
            "r18",
            18,
            PATCH_01_02_V065_VALIDATION_R18_SHA256,
            PATCH_01_02_V065_VALIDATION_R18_FILES,
        )),
        _ => None,
    };
    latest
        .map(|(id, number, result_sha256, changed_files)| PatchRevision {
            id,
            number,
            installable: true,
            fingerprint: KnownFingerprint {
                app_version: VERIFIED_APP_VERSION,
                original_sha256: OFFICIAL_V065_SHA256,
                result_sha256,
                changed_files,
                evidence: "격리 검증 전용: 공급원 이어보기 helper 포함 결과의 공식 v0.5.65 ASAR 전체 SHA-256 검증",
            },
        })
        .into_iter()
        .collect()
}

/// Latest historical revision for the exact registered source. This is used
/// only to recognize or migrate old registered records; it is not a gate for
/// new structural installs.
pub fn latest_installable_revision_for(
    set: PatchSet,
    app_version: &str,
    original_sha256: &str,
) -> Option<PatchRevision> {
    if !is_registered_official_source(app_version, original_sha256) {
        return None;
    }
    registered_revisions_for(set, app_version)
        .into_iter()
        .filter(|revision| revision.installable)
        .max_by_key(|revision| revision.number)
}

pub fn combination_capability_for(
    set: PatchSet,
    app_version: &str,
    original_sha256: &str,
) -> CombinationCapability {
    let mut capability = combination_capability(set);
    let fingerprint = latest_installable_revision_for(set, app_version, original_sha256)
        .map(|revision| revision.fingerprint);
    capability.fingerprint = fingerprint;
    if fingerprint.is_none() || !new_install_allowed(set) {
        capability.generation = GenerationSupport::None;
        capability.manager_install = ManagerInstallSupport::Unsupported;
    }
    capability
}

fn revision_update_available(
    installed: PatchRevision,
    revisions: &[PatchRevision],
) -> bool {
    revisions
        .iter()
        .filter(|revision| revision.installable)
        .max_by_key(|revision| revision.number)
        .is_some_and(|latest| latest.number > installed.number)
}

fn selected_preview_capability(
    result_sha256: &'static str,
    changed_files: &'static [&'static str],
) -> CombinationCapability {
    CombinationCapability {
        generation: GenerationSupport::SelectedOfflinePreview,
        manager_install: ManagerInstallSupport::Supported,
        fingerprint: Some(KnownFingerprint {
            app_version: VERIFIED_APP_VERSION,
            original_sha256: OFFICIAL_V065_SHA256,
            result_sha256,
            changed_files,
            evidence: "공식 v0.5.65 원본 기반 선택 ASAR 생성·관리자 설치·전환 복구·원본 복원 격리 E2E",
        }),
    }
}

pub fn combination_capability(set: PatchSet) -> CombinationCapability {
    let mut capability = match set.0 {
        PatchSet::PATCH_01 => CombinationCapability {
            generation: GenerationSupport::ExistingManagedPatch,
            manager_install: ManagerInstallSupport::Supported,
            fingerprint: Some(KnownFingerprint {
                app_version: VERIFIED_APP_VERSION,
                original_sha256: OFFICIAL_V065_SHA256,
                result_sha256: PATCH_01_V065_SHA256,
                changed_files: PATCH_01_R1_CHANGED_FILES,
                evidence: "격리 v0.5.65 관리자 적용·해제 기록",
            }),
        },
        PatchSet::PATCH_02 => {
            selected_preview_capability(PATCH_02_V065_R1_SHA256, PATCH_02_R1_CHANGED_FILES)
        }
        PatchSet::PATCH_03 => {
            selected_preview_capability(PATCH_03_V065_R1_SHA256, PATCH_03_R1_CHANGED_FILES)
        }
        PatchSet::PATCH_01_02 => {
            selected_preview_capability(PATCH_01_02_V065_R1_SHA256, PATCH_01_02_03_R1_CHANGED_FILES)
        }
        PatchSet::PATCH_01_03 => {
            selected_preview_capability(PATCH_01_03_V065_R1_SHA256, PATCH_01_R1_CHANGED_FILES)
        }
        PatchSet::PATCH_02_03 => {
            selected_preview_capability(PATCH_02_03_V065_R1_SHA256, PATCH_02_R1_CHANGED_FILES)
        }
        PatchSet::FULL_SET => {
            CombinationCapability {
                generation: GenerationSupport::CombinedOfflinePreview,
                manager_install: ManagerInstallSupport::Supported,
                fingerprint: Some(KnownFingerprint {
                    app_version: VERIFIED_APP_VERSION,
                    original_sha256: OFFICIAL_V065_SHA256,
                    result_sha256: PATCH_01_02_03_V065_R1_SHA256,
                    changed_files: PATCH_01_02_03_R1_CHANGED_FILES,
                    evidence: "공식 v0.5.65 원본 기반 통합 ASAR 관리자 설치·전환 복구·원본 복원 격리 E2E",
                }),
            }
        }
        _ => CombinationCapability {
            generation: GenerationSupport::None,
            manager_install: ManagerInstallSupport::Unsupported,
            fingerprint: None,
        },
    };
    capability.fingerprint = latest_installable_revision(set).map(|revision| revision.fingerprint);
    if !new_install_allowed(set) {
        capability.manager_install = ManagerInstallSupport::Unsupported;
    }
    capability
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct CandidateManifest<'a> {
    /// Describes a preview or legacy artifact, not a live install request.
    /// Preview receipts remain non-installable.
    pub combination_id: &'a str,
    /// Missing in legacy receipts. Those are resolved by the exact registered
    /// result SHA-256 rather than by guessing a revision.
    pub revision_id: Option<&'a str>,
    pub app_version: &'a str,
    pub original_sha256: &'a str,
    pub result_sha256: &'a str,
    pub changed_files: &'a [&'a str],
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum CandidateCheck {
    VerifiedKnownOutput,
    InvalidCombinationId,
    UnknownRevision,
    NoVerifiedOutput,
    UnsupportedVersion,
    OriginalHashMismatch,
    ResultHashMismatch,
    ChangedFilesMismatch,
}

pub fn verify_candidate(candidate: CandidateManifest<'_>) -> CandidateCheck {
    let Ok(set) = PatchSet::parse_id(candidate.combination_id) else {
        return CandidateCheck::InvalidCombinationId;
    };
    if official_source_sha256(candidate.app_version).is_none() {
        return CandidateCheck::UnsupportedVersion;
    }
    let revisions = registered_revisions_for(set, candidate.app_version);
    if combination_capability(set).generation == GenerationSupport::None || revisions.is_empty() {
        return CandidateCheck::NoVerifiedOutput;
    }
    if candidate
        .revision_id
        .is_some_and(|id| !revisions.iter().any(|revision| revision.id == id))
    {
        return CandidateCheck::UnknownRevision;
    }
    let expected_revision = revisions
        .iter()
        .find(|revision| {
            candidate.revision_id.map_or_else(
                || {
                    candidate
                        .result_sha256
                        .eq_ignore_ascii_case(revision.fingerprint.result_sha256)
                },
                |id| id == revision.id,
            )
        })
        .copied()
        .or_else(|| revisions.iter().copied().max_by_key(|revision| revision.number));
    let Some(fingerprint) = expected_revision.map(|revision| revision.fingerprint) else {
        return CandidateCheck::NoVerifiedOutput;
    };
    if candidate.app_version != fingerprint.app_version {
        return CandidateCheck::UnsupportedVersion;
    }
    if !candidate.original_sha256.eq_ignore_ascii_case(fingerprint.original_sha256) {
        return CandidateCheck::OriginalHashMismatch;
    }
    if !candidate.result_sha256.eq_ignore_ascii_case(fingerprint.result_sha256) {
        return CandidateCheck::ResultHashMismatch;
    }
    if candidate.changed_files != fingerprint.changed_files {
        return CandidateCheck::ChangedFilesMismatch;
    }
    if resolve_revision_in(
        &revisions,
        candidate.revision_id,
        candidate.app_version,
        candidate.original_sha256,
        candidate.result_sha256,
    )
    .is_none()
    {
        return CandidateCheck::ResultHashMismatch;
    }
    CandidateCheck::VerifiedKnownOutput
}

pub fn candidate_manager_install_supported(candidate: CandidateManifest<'_>) -> bool {
    if verify_candidate(candidate) != CandidateCheck::VerifiedKnownOutput {
        return false;
    }
    let Ok(set) = PatchSet::parse_id(candidate.combination_id) else {
        return false;
    };
    if !new_install_allowed(set) {
        return false;
    }
    let Some(revision) = resolve_registered_revision(
        set,
        candidate.revision_id,
        candidate.app_version,
        candidate.original_sha256,
        candidate.result_sha256,
    ) else {
        return false;
    };
    revision.installable
        && latest_installable_revision_for(
            set,
            candidate.app_version,
            candidate.original_sha256,
        )
        .is_some_and(|latest| {
            latest.id == revision.id
                && latest.fingerprint.result_sha256 == revision.fingerprint.result_sha256
        })
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct AppliedRecord<'a> {
    /// Absent in the legacy transaction format; patchVersion 1.0.0 maps only to 01.
    pub combination_id: Option<&'a str>,
    /// Absent in r1 legacy records. The exact hash still must resolve uniquely.
    pub revision_id: Option<&'a str>,
    pub patch_version: &'a str,
    pub app_version: &'a str,
    pub status: &'a str,
    pub original_sha256: &'a str,
    pub result_sha256: &'a str,
    pub backup_sha256: Option<&'a str>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct CurrentInstall<'a> {
    pub app_version: &'a str,
    pub actual_sha256: &'a str,
    pub has_unrecorded_patch_modules: bool,
    pub record: Option<AppliedRecord<'a>>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ManagerState {
    NotApplied,
    Applied,
    RevisionUpdateAvailable,
    TransitionRequired,
    UnsupportedCombination,
    Conflict,
    Unknown,
}

impl ManagerState {
    pub const fn label(self) -> &'static str {
        match self {
            Self::NotApplied => "미적용",
            Self::Applied => "적용됨",
            Self::RevisionUpdateAvailable => "개정판 업데이트 가능",
            Self::TransitionRequired => "조합 전환 필요",
            Self::UnsupportedCombination => "지원되지 않는 조합",
            Self::Conflict => "기록과 실제 파일 충돌",
            Self::Unknown => "상태 확인 불가",
        }
    }
}

fn recorded_set(record: AppliedRecord<'_>) -> Option<PatchSet> {
    match record.combination_id {
        Some(id) => PatchSet::parse_id(id).ok(),
        None if record.patch_version == LEGACY_PATCH_VERSION => {
            PatchSet::from_ids(&[PatchId::IntegratedSearchProviderSwitch]).ok()
        }
        None => None,
    }
}

fn record_matches_known_output(record: AppliedRecord<'_>, set: PatchSet) -> bool {
    resolve_registered_revision(
        set,
        record.revision_id,
        record.app_version,
        record.original_sha256,
        record.result_sha256,
    )
    .is_some()
}

pub fn classify_current(desired: PatchSet, current: CurrentInstall<'_>) -> ManagerState {
    if let Some(record) = current.record {
        let Some(installed_set) = recorded_set(record) else {
            return ManagerState::Unknown;
        };
        if !record_matches_known_output(record, installed_set)
            || record.app_version != current.app_version
        {
            return ManagerState::Unknown;
        }
        match record.status {
            "APPLIED" => {
                if !current.actual_sha256.eq_ignore_ascii_case(record.result_sha256) {
                    return ManagerState::Conflict;
                }
                if !record
                    .backup_sha256
                    .is_some_and(|backup| backup.eq_ignore_ascii_case(record.original_sha256))
                {
                    return ManagerState::Unknown;
                }
                if desired == installed_set {
                    let Some(installed_revision) = resolve_registered_revision(
                        installed_set,
                        record.revision_id,
                        record.app_version,
                        record.original_sha256,
                        record.result_sha256,
                    ) else {
                        return ManagerState::Unknown;
                    };
                    if new_install_allowed(installed_set)
                        && revision_update_available(
                            installed_revision,
                            &registered_revisions_for(installed_set, record.app_version),
                        )
                    {
                        ManagerState::RevisionUpdateAvailable
                    } else {
                        ManagerState::Applied
                    }
                } else {
                    ManagerState::TransitionRequired
                }
            }
            "UNPATCHED" => {
                if !current.actual_sha256.eq_ignore_ascii_case(record.original_sha256) {
                    return ManagerState::Conflict;
                }
                if desired == installed_set {
                    ManagerState::NotApplied
                } else {
                    ManagerState::TransitionRequired
                }
            }
            _ => ManagerState::Unknown,
        }
    } else {
        if current.has_unrecorded_patch_modules {
            return ManagerState::Unknown;
        }
        if !is_registered_official_source(current.app_version, current.actual_sha256) {
            return ManagerState::Unknown;
        }
        if combination_capability_for(
            desired,
            current.app_version,
            current.actual_sha256,
        )
        .manager_install
            != ManagerInstallSupport::Supported
        {
            return ManagerState::UnsupportedCombination;
        }
        ManagerState::NotApplied
    }
}

pub fn can_restore(record: AppliedRecord<'_>, current: CurrentInstall<'_>) -> bool {
    if record.status != "APPLIED" || record.app_version != current.app_version {
        return false;
    }
    let Some(set) = recorded_set(record) else {
        return false;
    };
    record_matches_known_output(record, set)
        && current.actual_sha256.eq_ignore_ascii_case(record.result_sha256)
        && record
            .backup_sha256
            .is_some_and(|backup| backup.eq_ignore_ascii_case(record.original_sha256))
}

pub fn install_preflight(
    desired: PatchSet,
    candidate: CandidateManifest<'_>,
    current: CurrentInstall<'_>,
) -> bool {
    candidate_manager_install_supported(candidate)
        && PatchSet::parse_id(candidate.combination_id).is_ok_and(|candidate_set| candidate_set == desired)
        && classify_current(desired, current) == ManagerState::NotApplied
}

#[cfg(test)]
mod tests {
    use super::*;

    fn one() -> PatchSet {
        PatchSet::from_ids(&[PatchId::IntegratedSearchProviderSwitch]).unwrap()
    }

    fn all() -> PatchSet {
        PatchSet::from_ids(&[
            PatchId::IntegratedSearchProviderSwitch,
            PatchId::AdultOnlyTab,
            PatchId::DoubleSpeedBuffering,
        ])
        .unwrap()
    }

    fn manifest(id: &'static str, result: &'static str) -> CandidateManifest<'static> {
        let changed_files = PatchSet::parse_id(id)
            .ok()
            .and_then(|set| {
                resolve_registered_revision(
                    set,
                    None,
                    VERIFIED_APP_VERSION,
                    OFFICIAL_V065_SHA256,
                    result,
                )
            })
            .map(|revision| revision.fingerprint.changed_files)
            .unwrap_or(&[]);
        CandidateManifest {
            combination_id: id,
            revision_id: None,
            app_version: VERIFIED_APP_VERSION,
            original_sha256: OFFICIAL_V065_SHA256,
            result_sha256: result,
            changed_files,
        }
    }

    fn official() -> CurrentInstall<'static> {
        CurrentInstall {
            app_version: VERIFIED_APP_VERSION,
            actual_sha256: OFFICIAL_V065_SHA256,
            has_unrecorded_patch_modules: false,
            record: None,
        }
    }

    fn legacy_applied() -> AppliedRecord<'static> {
        AppliedRecord {
            combination_id: None,
            revision_id: None,
            patch_version: LEGACY_PATCH_VERSION,
            app_version: VERIFIED_APP_VERSION,
            status: "APPLIED",
            original_sha256: OFFICIAL_V065_SHA256,
            result_sha256: PATCH_01_V065_SHA256,
            backup_sha256: Some(OFFICIAL_V065_SHA256),
        }
    }

    #[test]
    fn catalog_has_unique_ids_and_the_three_user_names() {
        assert_eq!(PATCH_CATALOG.map(|entry| entry.id.code()), ["01", "02", "03"]);
        assert_eq!(
            PATCH_CATALOG.map(|entry| entry.display_name),
            ["통합 검색·공급원 전환", "야애니 전용 탭", "공식 앱 수정 모듈"]
        );
        assert!(PatchId::DoubleSpeedBuffering.description().contains("과거 Flix/DoubleSpeedBuffering 기록"));
        assert!(PatchId::DoubleSpeedBuffering.description().contains("공통 트랜잭션"));
        assert_eq!(
            PATCH_CATALOG.map(|entry| entry.availability),
            [
                FeatureAvailability::ManagerSelectable,
                FeatureAvailability::ManagerSelectable,
                FeatureAvailability::ManagerSelectable,
            ]
        );
    }

    #[test]
    fn seven_logical_combinations_have_deterministic_canonical_ids() {
        let ids = PatchSet::logical_combinations().map(PatchSet::id);
        assert_eq!(ids, ["01", "02", "03", "01+02", "01+03", "02+03", "01+02+03"]);
        let reverse = PatchSet::from_ids(&[
            PatchId::DoubleSpeedBuffering,
            PatchId::IntegratedSearchProviderSwitch,
            PatchId::AdultOnlyTab,
        ])
        .unwrap();
        assert_eq!(reverse.id(), "01+02+03");
        assert!(PatchSet::from_ids(&[]).is_err());
        assert!(PatchSet::from_ids(&[PatchId::AdultOnlyTab, PatchId::AdultOnlyTab]).is_err());
        assert!(PatchSet::parse_id("03+01").is_err());
    }

    #[test]
    fn all_seven_registered_combinations_remain_identifiable_but_only_01_02_sets_are_newly_installable() {
        for set in PatchSet::logical_combinations() {
            let capability = combination_capability(set);
            let fingerprint = capability.fingerprint.expect("verified preview fingerprint");
            let id = set.id();
            let install_allowed = new_install_allowed(set);
            let (expected_result_sha256, expected_changed_files) = match id.as_str() {
                "01" => (PATCH_01_V065_R10_SHA256, PATCH_01_R6_CHANGED_FILES),
                "02" => (PATCH_02_V065_R8_SHA256, PATCH_02_R8_CHANGED_FILES),
                "03" => (PATCH_03_V065_PREVIEW_SHA256, PATCH_03_CHANGED_FILES),
                "01+02" => (PATCH_01_02_V065_R17_SHA256, PATCH_01_02_R13_CHANGED_FILES),
                "01+03" => (PREVIEW_0103_V065_SHA256, PATCH_01_CHANGED_FILES),
                "02+03" => (PATCH_02_03_V065_R2_SHA256, PATCH_02_R2_CHANGED_FILES),
                "01+02+03" => (PATCH_01_02_03_V065_R2_SHA256, PATCH_01_02_R2_CHANGED_FILES),
                _ => panic!("unexpected patch combination: {id}"),
            };
            assert_eq!(fingerprint.result_sha256, expected_result_sha256);
            assert_eq!(fingerprint.changed_files, expected_changed_files);
            let revisions = registered_revisions(set);
            let expected_revision_count = match id.as_str() {
                "01" => 10,
                "02" => 8,
                "01+02" => 17,
                "03" | "01+03" => 1,
                "02+03" | "01+02+03" => 2,
                _ => panic!("unexpected patch combination: {id}"),
            };
            assert_eq!(revisions.len(), expected_revision_count);
            assert_eq!(revisions[0].id, "r1");
            assert_eq!(revisions[0].number, 1);
            assert!(revisions[0].installable);
            let latest = revisions.last().unwrap();
            let expected_latest_id = match id.as_str() {
                "01" => "r10",
                "02" => "r8",
                "01+02" => "r17",
                "02+03" | "01+02+03" => "r2",
                _ => "r1",
            };
            assert_eq!(latest.id, expected_latest_id);
            assert_eq!(capability.fingerprint, Some(latest.fingerprint));
            assert_eq!(
                resolve_registered_revision(
                    set,
                    None,
                    fingerprint.app_version,
                    fingerprint.original_sha256,
                    fingerprint.result_sha256,
                ),
                Some(*latest)
            );
            let candidate = CandidateManifest {
                combination_id: &id,
                revision_id: Some(latest.id),
                app_version: fingerprint.app_version,
                original_sha256: fingerprint.original_sha256,
                result_sha256: fingerprint.result_sha256,
                changed_files: fingerprint.changed_files,
            };
            assert_eq!(verify_candidate(candidate), CandidateCheck::VerifiedKnownOutput);
            assert_eq!(
                capability.manager_install,
                if install_allowed { ManagerInstallSupport::Supported } else { ManagerInstallSupport::Unsupported }
            );
            let candidate_install_allowed = install_allowed
                && !(cfg!(feature = "isolated-validation-candidates")
                    && matches!(id.as_str(), "01" | "01+02"));
            assert_eq!(candidate_manager_install_supported(candidate), candidate_install_allowed);

            if set == one() {
                assert_eq!(capability.generation, GenerationSupport::ExistingManagedPatch);
            } else if set == all() {
                assert_eq!(capability.generation, GenerationSupport::CombinedOfflinePreview);
            } else {
                assert_eq!(capability.generation, GenerationSupport::SelectedOfflinePreview);
                let selected_ids = PatchId::ALL
                    .into_iter()
                    .filter(|id| set.contains(*id))
                    .collect::<Vec<_>>();
                let selection = PatchSelection::from_ids(&selected_ids).unwrap();
                // Selection is a structural non-empty draft. Runtime module
                // availability is enforced by the registry and transaction.
                assert!(selection.manager_install_supported());
            }
        }
    }

    #[test]
    fn official_v067_registers_only_exact_latest_01_02_outputs() {
        assert_eq!(official_source_sha256(VERIFIED_APP_VERSION), Some(OFFICIAL_V065_SHA256));
        assert_eq!(official_source_sha256(VERIFIED_APP_V067_VERSION), Some(OFFICIAL_V067_SHA256));
        assert!(is_registered_official_source(VERIFIED_APP_V067_VERSION, OFFICIAL_V067_SHA256));
        assert!(!is_registered_official_source(VERIFIED_APP_V067_VERSION, OFFICIAL_V065_SHA256));
        assert!(!is_registered_official_source("0.5.66", OFFICIAL_V067_SHA256));

        for (id, expected_revision, expected_sha) in [
            ("01", "r10", PATCH_01_V067_R10_SHA256),
            ("02", "r8", PATCH_02_V067_R8_SHA256),
            ("01+02", "r17", PATCH_01_02_V067_R17_SHA256),
        ] {
            let set = PatchSet::parse_id(id).unwrap();
            let revisions = registered_revisions_for(set, VERIFIED_APP_V067_VERSION);
            let expected_count = if cfg!(feature = "isolated-validation-candidates") {
                match id {
                    "01" => 13,
                    "02" => 15,
                    "01+02" => 18,
                    _ => unreachable!(),
                }
            } else {
                1
            };
            assert_eq!(revisions.len(), expected_count, "{id}");
            let revision = revisions[0];
            assert_eq!(revision.id, expected_revision, "{id}");
            assert_eq!(revision.fingerprint.app_version, VERIFIED_APP_V067_VERSION);
            assert_eq!(revision.fingerprint.original_sha256, OFFICIAL_V067_SHA256);
            assert_eq!(revision.fingerprint.result_sha256, expected_sha);
            #[cfg(not(feature = "isolated-validation-candidates"))]
            assert_eq!(
                latest_installable_revision_for(set, VERIFIED_APP_V067_VERSION, OFFICIAL_V067_SHA256),
                Some(revision),
                "{id}"
            );
            #[cfg(feature = "isolated-validation-candidates")]
            assert_eq!(
                latest_installable_revision_for(set, VERIFIED_APP_V067_VERSION, OFFICIAL_V067_SHA256),
                Some(*revisions.last().unwrap()),
                "{id}"
            );
            assert_eq!(
                combination_capability_for(set, VERIFIED_APP_V067_VERSION, OFFICIAL_V067_SHA256)
                    .manager_install,
                ManagerInstallSupport::Supported,
                "{id}"
            );
            let candidate = CandidateManifest {
                combination_id: id,
                revision_id: Some(revision.id),
                app_version: VERIFIED_APP_V067_VERSION,
                original_sha256: OFFICIAL_V067_SHA256,
                result_sha256: expected_sha,
                changed_files: revision.fingerprint.changed_files,
            };
            assert_eq!(verify_candidate(candidate), CandidateCheck::VerifiedKnownOutput, "{id}");
            #[cfg(not(feature = "isolated-validation-candidates"))]
            assert!(candidate_manager_install_supported(candidate), "{id}");
            #[cfg(feature = "isolated-validation-candidates")]
            assert!(!candidate_manager_install_supported(candidate), "superseded {id} output is recognized but not a new-install target");

            let wrong_source = CandidateManifest {
                original_sha256: OFFICIAL_V065_SHA256,
                ..candidate
            };
            assert_ne!(verify_candidate(wrong_source), CandidateCheck::VerifiedKnownOutput, "{id}");
            assert!(!candidate_manager_install_supported(wrong_source), "{id}");
            let wrong_result = CandidateManifest {
                result_sha256: "0000000000000000000000000000000000000000000000000000000000000000",
                ..candidate
            };
            assert_ne!(verify_candidate(wrong_result), CandidateCheck::VerifiedKnownOutput, "{id}");
            assert!(!candidate_manager_install_supported(wrong_result), "{id}");

            #[cfg(feature = "isolated-validation-candidates")]
            {
                let candidate = revisions.last().unwrap();
                let (candidate_id, candidate_sha) = match id {
                    "01" => ("r22", PATCH_01_V067_VALIDATION_R22_SHA256),
                    "02" => ("r22", PATCH_02_V067_VALIDATION_R22_SHA256),
                    "01+02" => ("r34", PATCH_01_02_V067_VALIDATION_R34_SHA256),
                    _ => unreachable!(),
                };
                assert_eq!(candidate.id, candidate_id, "{id}");
                assert_eq!(candidate.fingerprint.result_sha256, candidate_sha, "{id}");
                assert!(candidate.installable, "{id}");
                let expected_evidence = "격리 검증 전용: 현재 소스 프리뷰의 파일별 해시와 공식 v0.5.67 원본에서 생성한 전체 ASAR SHA-256을 검증한 후보";
                assert_eq!(candidate.fingerprint.evidence, expected_evidence, "{id}");
                assert_eq!(latest_installable_revision_for(set, VERIFIED_APP_V067_VERSION, OFFICIAL_V067_SHA256), Some(*candidate));
                let manifest = CandidateManifest {
                    combination_id: id,
                    revision_id: Some(candidate.id),
                    app_version: VERIFIED_APP_V067_VERSION,
                    original_sha256: OFFICIAL_V067_SHA256,
                    result_sha256: candidate_sha,
                    changed_files: candidate.fingerprint.changed_files,
                };
                assert_eq!(verify_candidate(manifest), CandidateCheck::VerifiedKnownOutput, "{id}");
                assert!(candidate_manager_install_supported(manifest), "{id}");

                if id != "02" {
                    let preserved_ids = if id == "01" {
                        &[
                            "r11", "r12", "r13", "r14", "r15", "r16", "r17", "r18", "r19", "r20", "r21",
                        ][..]
                    } else {
                        &[
                            "r18", "r21", "r22", "r23", "r24", "r25", "r26", "r27", "r28", "r29",
                            "r30", "r31", "r32", "r33",
                        ][..]
                    };
                    assert!(
                        preserved_ids
                            .iter()
                            .all(|preserved_id| revisions.iter().any(|revision| revision.id == *preserved_id)),
                        "historical isolated candidates {preserved_ids:?} must remain recognizable"
                    );
                } else {
                    assert!(revisions.iter().any(|revision| revision.id == "r9"),
                        "previous Patch 02 candidate r9 must remain recognizable");
                    assert!(revisions.iter().any(|revision| revision.id == "r10"
                        && revision.fingerprint.result_sha256 == PATCH_02_V067_VALIDATION_R10_SHA256),
                        "previous Patch 02 candidate r10 and its exact hash must remain recognizable");
                    assert!(revisions.iter().any(|revision| revision.id == "r11"
                        && revision.fingerprint.result_sha256 == PATCH_02_V067_VALIDATION_R11_SHA256),
                        "previous Patch 02 candidate r11 and its exact hash must remain recognizable");
                    assert!(revisions.iter().any(|revision| revision.id == "r12"
                        && revision.fingerprint.result_sha256 == PATCH_02_V067_VALIDATION_R12_SHA256),
                        "previous Patch 02 candidate r12 and its exact hash must remain recognizable");
                    assert!(revisions.iter().any(|revision| revision.id == "r13"
                        && revision.fingerprint.result_sha256 == PATCH_02_V067_VALIDATION_R13_SHA256),
                        "previous Patch 02 candidate r13 and its exact hash must remain recognizable");
                    assert!(revisions.iter().any(|revision| revision.id == "r14"
                        && revision.fingerprint.result_sha256 == PATCH_02_V067_VALIDATION_R14_SHA256),
                        "previous Patch 02 candidate r14 and its exact hash must remain recognizable");
                    for (revision_id, expected_sha) in [
                        ("r15", PATCH_02_V067_VALIDATION_R15_SHA256),
                        ("r16", PATCH_02_V067_VALIDATION_R16_SHA256),
                        ("r17", PATCH_02_V067_VALIDATION_R17_SHA256),
                        ("r18", PATCH_02_V067_VALIDATION_R18_SHA256),
                        ("r19", PATCH_02_V067_VALIDATION_R19_SHA256),
                        ("r20", PATCH_02_V067_VALIDATION_R20_SHA256),
                        ("r21", PATCH_02_V067_VALIDATION_R21_SHA256),
                    ] {
                        assert!(revisions.iter().any(|revision| revision.id == revision_id
                            && revision.fingerprint.result_sha256 == expected_sha),
                            "previous Patch 02 candidate {revision_id} and its exact hash must remain recognizable");
                    }
                }
                if id == "01+02" {
                    assert!(revisions.iter().any(|revision| revision.id == "r33"
                        && revision.fingerprint.result_sha256 == PATCH_01_02_V067_VALIDATION_R33_SHA256),
                        "previous combined candidate r33 and its exact hash must remain recognizable");
                }
                if id == "01+02" {
                    assert!(revisions.iter().any(|revision| revision.id == "r22"
                        && revision.fingerprint.result_sha256 == PATCH_01_02_V067_VALIDATION_R22_SHA256),
                        "previous combined candidate r22 and its exact hash must remain recognizable");
                    assert!(revisions.iter().any(|revision| revision.id == "r23"
                        && revision.fingerprint.result_sha256 == PATCH_01_02_V067_VALIDATION_R23_SHA256),
                        "previous combined candidate r23 and its exact hash must remain recognizable");
                    assert!(revisions.iter().any(|revision| revision.id == "r24"
                        && revision.fingerprint.result_sha256 == PATCH_01_02_V067_VALIDATION_R24_SHA256),
                        "previous combined candidate r24 and its exact hash must remain recognizable");
                    assert!(revisions.iter().any(|revision| revision.id == "r25"
                        && revision.fingerprint.result_sha256 == PATCH_01_02_V067_VALIDATION_R25_SHA256),
                        "previous combined candidate r25 and its exact hash must remain recognizable");
                    assert!(revisions.iter().any(|revision| revision.id == "r26"
                        && revision.fingerprint.result_sha256 == PATCH_01_02_V067_VALIDATION_R26_SHA256),
                        "previous combined candidate r26 and its exact hash must remain recognizable");
                }
            }
        }

        let patch03 = PatchSet::parse_id("03").unwrap();
        assert!(registered_revisions_for(patch03, VERIFIED_APP_V067_VERSION).is_empty());
        assert_eq!(
            combination_capability_for(patch03, VERIFIED_APP_V067_VERSION, OFFICIAL_V067_SHA256)
                .manager_install,
            ManagerInstallSupport::Unsupported
        );
        assert!(registered_revisions_for(PatchSet::parse_id("01+03").unwrap(), VERIFIED_APP_V067_VERSION).is_empty());

        // v0.5.65 historical revisions remain untouched and version-scoped.
        let expected_v065_01 = if cfg!(feature = "isolated-validation-candidates") { 11 } else { 10 };
        let expected_v065_0102 = if cfg!(feature = "isolated-validation-candidates") { 18 } else { 17 };
        assert_eq!(registered_revisions_for(PatchSet::parse_id("01").unwrap(), VERIFIED_APP_VERSION).len(), expected_v065_01);
        assert_eq!(registered_revisions_for(PatchSet::parse_id("02").unwrap(), VERIFIED_APP_VERSION).len(), 8);
        assert_eq!(registered_revisions_for(PatchSet::parse_id("01+02").unwrap(), VERIFIED_APP_VERSION).len(), expected_v065_0102);
        #[cfg(feature = "isolated-validation-candidates")]
        for (id, expected_revision, expected_sha) in [
            ("01", "r11", PATCH_01_V065_VALIDATION_R11_SHA256),
            ("01+02", "r18", PATCH_01_02_V065_VALIDATION_R18_SHA256),
        ] {
            let set = PatchSet::parse_id(id).unwrap();
            let candidate = latest_installable_revision_for(set, VERIFIED_APP_VERSION, OFFICIAL_V065_SHA256).unwrap();
            assert_eq!(candidate.id, expected_revision);
            assert_eq!(candidate.fingerprint.result_sha256, expected_sha);
            let manifest = CandidateManifest {
                combination_id: id,
                revision_id: Some(candidate.id),
                app_version: VERIFIED_APP_VERSION,
                original_sha256: OFFICIAL_V065_SHA256,
                result_sha256: expected_sha,
                changed_files: candidate.fingerprint.changed_files,
            };
            assert_eq!(verify_candidate(manifest), CandidateCheck::VerifiedKnownOutput, "{id}");
            assert!(candidate_manager_install_supported(manifest), "{id}");
        }
        assert!(resolve_registered_revision(
            PatchSet::parse_id("01").unwrap(),
            Some("r10"),
            VERIFIED_APP_V067_VERSION,
            OFFICIAL_V065_SHA256,
            PATCH_01_V067_R10_SHA256,
        ).is_none());
    }

    #[test]
    fn r1_registry_keeps_all_historical_composition_hashes_pinned() {
        let expected = [
            ("01", PATCH_01_V065_R1_SHA256),
            ("02", PATCH_02_V065_R1_SHA256),
            ("03", PATCH_03_V065_R1_SHA256),
            ("01+02", PATCH_01_02_V065_R1_SHA256),
            ("01+03", PATCH_01_03_V065_R1_SHA256),
            ("02+03", PATCH_02_03_V065_R1_SHA256),
            ("01+02+03", PATCH_01_02_03_V065_R1_SHA256),
        ];

        for (set, (expected_id, expected_sha256)) in PatchSet::logical_combinations()
            .into_iter()
            .zip(expected)
        {
            assert_eq!(set.id(), expected_id);
            let revisions = registered_revisions(set);
            let r1 = revisions.first().expect("r1 remains registered");
            assert_eq!(r1.id, "r1");
            assert_eq!(r1.number, 1);
            assert!(r1.installable);
            assert_eq!(r1.fingerprint.result_sha256, expected_sha256);
            assert_eq!(
                r1.fingerprint.original_sha256,
                OFFICIAL_V065_SHA256
            );
            if set.contains(PatchId::AdultOnlyTab) {
                let r2 = revisions.get(1).expect("verified r2 must coexist with r1");
                assert_eq!(r2.id, "r2");
                assert_eq!(r2.number, 2);
                assert!(r2.installable);
            } else if set == PatchSet::parse_id("01").unwrap() {
                let latest = revisions.get(1).expect("verified 01 r2 must coexist with r1");
                assert_eq!(latest.id, "r2");
                assert_eq!(latest.fingerprint.result_sha256, PATCH_01_V065_R2_SHA256);
                assert_eq!(latest.fingerprint.changed_files, PATCH_01_R1_CHANGED_FILES);
                assert!(latest.installable);
            } else {
                assert_eq!(revisions.len(), 1);
            }
        }
    }

    #[test]
    fn adult_catalog_revisions_preserve_history_through_anilist_page_alias_fix() {
        for (set, expected_sha, expected_files, historical_r2_sha) in [
            (
                PatchSet::parse_id("02").unwrap(),
                PATCH_02_V065_R5_SHA256,
                PATCH_02_R2_CHANGED_FILES,
                PATCH_02_V065_R2_SHA256,
            ),
            (
                PatchSet::parse_id("01+02").unwrap(),
                PATCH_01_02_V065_R7_SHA256,
                PATCH_01_02_R2_CHANGED_FILES,
                PATCH_01_02_V065_R2_SHA256,
            ),
        ] {
            let revisions = registered_revisions(set);
            let expected_ids: &[&str] = if set.id() == "01+02" {
                &[
                    "r1", "r2", "r3", "r4", "r5", "r6", "r7", "r8", "r9", "r10", "r11",
                    "r12", "r13", "r14", "r15", "r16", "r17",
                ]
            } else {
                &["r1", "r2", "r3", "r4", "r5", "r6", "r7", "r8"]
            };
            assert_eq!(revisions.iter().map(|revision| revision.id).collect::<Vec<_>>(), expected_ids);
            let r2 = revisions[1];
            assert_eq!(r2.fingerprint.result_sha256, historical_r2_sha);
            let r3 = revisions[2];
            assert_eq!(r3.number, 3);
            assert!(r3.installable);
            let historical_r3_sha = if set.id() == "02" {
                PATCH_02_V065_R3_SHA256
            } else {
                PATCH_01_02_V065_R3_SHA256
            };
            assert_eq!(r3.fingerprint.result_sha256, historical_r3_sha);
            assert_eq!(r3.fingerprint.changed_files, expected_files);
            if set.id() == "01+02" {
                let r4 = revisions[3];
                assert_eq!(r4.number, 4);
                assert!(r4.installable);
                assert_eq!(r4.fingerprint.result_sha256, PATCH_01_02_V065_R4_SHA256);
                assert_eq!(r4.fingerprint.changed_files, PATCH_01_02_R2_CHANGED_FILES);
                let r5 = revisions[4];
                assert_eq!(r5.number, 5);
                assert!(r5.installable);
                assert_eq!(r5.fingerprint.result_sha256, PATCH_01_02_V065_R5_SHA256);
                assert_eq!(r5.fingerprint.changed_files, expected_files);
                let r6 = revisions[5];
                assert_eq!(r6.number, 6);
                assert!(r6.installable);
                assert_eq!(r6.fingerprint.result_sha256, PATCH_01_02_V065_R6_SHA256);
                assert_eq!(r6.fingerprint.changed_files, expected_files);
                let r7 = revisions[6];
                assert_eq!(r7.number, 7);
                assert!(r7.installable);
                assert_eq!(r7.fingerprint.result_sha256, expected_sha);
                assert_eq!(r7.fingerprint.changed_files, expected_files);
                let r8 = revisions[7];
                assert_eq!(r8.number, 8);
                assert!(r8.installable);
                assert_eq!(r8.fingerprint.result_sha256, PATCH_01_02_V065_R8_SHA256);
                assert_eq!(r8.fingerprint.changed_files, expected_files);
                let r9 = revisions[8];
                assert_eq!(r9.number, 9);
                assert!(r9.installable);
                assert_eq!(r9.fingerprint.result_sha256, PATCH_01_02_V065_R9_SHA256);
                assert_eq!(r9.fingerprint.changed_files, expected_files);
                let r10 = revisions[9];
                assert_eq!(r10.number, 10);
                assert!(r10.installable);
                assert_eq!(r10.fingerprint.result_sha256, PATCH_01_02_V065_R10_SHA256);
                assert_eq!(r10.fingerprint.changed_files, expected_files);
                let r11 = revisions[10];
                assert_eq!(r11.number, 11);
                assert!(r11.installable);
                assert_eq!(r11.fingerprint.result_sha256, PATCH_01_02_V065_R11_SHA256);
                assert_eq!(r11.fingerprint.changed_files, expected_files);
                let r12 = revisions[11];
                assert_eq!(r12.number, 12);
                assert!(r12.installable);
                assert_eq!(r12.fingerprint.result_sha256, PATCH_01_02_V065_R12_SHA256);
                assert_eq!(r12.fingerprint.changed_files, PATCH_01_02_R12_CHANGED_FILES);
                let r13 = revisions[12];
                assert_eq!(r13.number, 13);
                assert!(r13.installable);
                assert_eq!(r13.fingerprint.result_sha256, PATCH_01_02_V065_R13_SHA256);
                assert_eq!(r13.fingerprint.changed_files, PATCH_01_02_R13_CHANGED_FILES);
                let r14 = revisions[13];
                assert_eq!(r14.number, 14);
                assert!(r14.installable);
                assert_eq!(r14.fingerprint.result_sha256, PATCH_01_02_V065_R14_SHA256);
                assert_eq!(r14.fingerprint.changed_files, PATCH_01_02_R13_CHANGED_FILES);
                let r15 = revisions[14];
                assert_eq!(r15.number, 15);
                assert!(r15.installable);
                assert_eq!(r15.fingerprint.result_sha256, PATCH_01_02_V065_R15_SHA256);
                assert_eq!(r15.fingerprint.changed_files, PATCH_01_02_R13_CHANGED_FILES);
                let r16 = revisions[15];
                assert_eq!(r16.number, 16);
                assert!(r16.installable);
                assert_eq!(r16.fingerprint.result_sha256, PATCH_01_02_V065_R16_SHA256);
                assert_eq!(r16.fingerprint.changed_files, PATCH_01_02_R13_CHANGED_FILES);
                let r17 = revisions[16];
                assert_eq!(r17.number, 17);
                assert!(r17.installable);
                assert_eq!(r17.fingerprint.result_sha256, PATCH_01_02_V065_R17_SHA256);
                assert_eq!(r17.fingerprint.changed_files, PATCH_01_02_R13_CHANGED_FILES);
                assert_eq!(latest_installable_revision(set), Some(r17));
            } else {
                let r4 = revisions[3];
                assert_eq!(r4.number, 4);
                assert!(r4.installable);
                assert_eq!(r4.fingerprint.result_sha256, PATCH_02_V065_R4_SHA256);
                assert_eq!(r4.fingerprint.changed_files, expected_files);
                let r5 = revisions[4];
                assert_eq!(r5.number, 5);
                assert!(r5.installable);
                assert_eq!(r5.fingerprint.result_sha256, expected_sha);
                assert_eq!(r5.fingerprint.changed_files, expected_files);
                let r6 = revisions[5];
                assert_eq!(r6.number, 6);
                assert!(r6.installable);
                assert_eq!(r6.fingerprint.result_sha256, PATCH_02_V065_R6_SHA256);
                assert_eq!(r6.fingerprint.changed_files, expected_files);
                let r7 = revisions[6];
                assert_eq!(r7.number, 7);
                assert!(r7.installable);
                assert_eq!(r7.fingerprint.result_sha256, PATCH_02_V065_R7_SHA256);
                assert_eq!(r7.fingerprint.changed_files, expected_files);
                assert_eq!(latest_installable_revision(set), revisions.last().copied());
            }
        }
        for set in [
            PatchSet::parse_id("02+03").unwrap(),
            PatchSet::parse_id("01+02+03").unwrap(),
        ] {
            assert!(registered_revisions(set).iter().all(|revision| revision.id != "r3"));
        }
    }

    #[test]
    fn patch01_and_adult_catalog_revisions_keep_history_and_select_latest_outputs() {
        let set01 = PatchSet::parse_id("01").unwrap();
        let r01 = registered_revisions(set01);
        assert_eq!(
            r01.iter().map(|revision| revision.id).collect::<Vec<_>>(),
            ["r1", "r2", "r3", "r4", "r5", "r6", "r7", "r8", "r9", "r10"]
        );
        assert_eq!(r01[1].fingerprint.result_sha256, PATCH_01_V065_R2_SHA256);
        assert_eq!(r01[2].fingerprint.result_sha256, PATCH_01_V065_R3_SHA256);
        assert_eq!(r01[2].fingerprint.changed_files, PATCH_01_R1_CHANGED_FILES);
        assert_eq!(r01[3].number, 4);
        assert!(r01[3].installable);
        assert_eq!(r01[3].fingerprint.result_sha256, PATCH_01_V065_R4_SHA256);
        assert_eq!(r01[3].fingerprint.changed_files, PATCH_01_R1_CHANGED_FILES);
        assert_eq!(r01[4].number, 5);
        assert!(r01[4].installable);
        assert_eq!(r01[4].fingerprint.result_sha256, PATCH_01_V065_R5_SHA256);
        assert_eq!(r01[4].fingerprint.changed_files, PATCH_01_R1_CHANGED_FILES);
        assert_eq!(r01[5].number, 6);
        assert!(r01[5].installable);
        assert_eq!(r01[5].fingerprint.result_sha256, PATCH_01_V065_R6_SHA256);
        assert_eq!(r01[5].fingerprint.changed_files, PATCH_01_R6_CHANGED_FILES);
        assert_eq!(r01[6].number, 7);
        assert!(r01[6].installable);
        assert_eq!(r01[6].fingerprint.result_sha256, PATCH_01_V065_R7_SHA256);
        assert_eq!(r01[6].fingerprint.changed_files, PATCH_01_R6_CHANGED_FILES);
        assert_eq!(r01[7].number, 8);
        assert!(r01[7].installable);
        assert_eq!(r01[7].fingerprint.result_sha256, PATCH_01_V065_R8_SHA256);
        assert_eq!(r01[7].fingerprint.changed_files, PATCH_01_R6_CHANGED_FILES);
        assert_eq!(r01[8].number, 9);
        assert!(r01[8].installable);
        assert_eq!(r01[8].fingerprint.result_sha256, PATCH_01_V065_R9_SHA256);
        assert_eq!(r01[8].fingerprint.changed_files, PATCH_01_R6_CHANGED_FILES);
        assert_eq!(r01[9].number, 10);
        assert!(r01[9].installable);
        assert_eq!(r01[9].fingerprint.result_sha256, PATCH_01_V065_R10_SHA256);
        assert_eq!(r01[9].fingerprint.changed_files, PATCH_01_R6_CHANGED_FILES);
        assert_eq!(latest_installable_revision(set01), Some(r01[9]));

        let set0102 = PatchSet::parse_id("01+02").unwrap();
        let r0102 = registered_revisions(set0102);
        assert_eq!(
            r0102.iter().map(|revision| revision.id).collect::<Vec<_>>(),
            [
                "r1", "r2", "r3", "r4", "r5", "r6", "r7", "r8", "r9", "r10", "r11",
                "r12", "r13", "r14", "r15", "r16", "r17"
            ]
        );
        assert_eq!(r0102[4].fingerprint.result_sha256, PATCH_01_02_V065_R5_SHA256);
        assert_eq!(r0102[5].fingerprint.result_sha256, PATCH_01_02_V065_R6_SHA256);
        assert_eq!(r0102[6].fingerprint.result_sha256, PATCH_01_02_V065_R7_SHA256);
        assert_eq!(r0102[7].number, 8);
        assert!(r0102[7].installable);
        assert_eq!(r0102[7].fingerprint.result_sha256, PATCH_01_02_V065_R8_SHA256);
        assert_eq!(r0102[7].fingerprint.changed_files, PATCH_01_02_R2_CHANGED_FILES);
        assert_eq!(r0102[8].number, 9);
        assert!(r0102[8].installable);
        assert_eq!(r0102[8].fingerprint.result_sha256, PATCH_01_02_V065_R9_SHA256);
        assert_eq!(r0102[8].fingerprint.changed_files, PATCH_01_02_R2_CHANGED_FILES);
        assert_eq!(r0102[9].number, 10);
        assert!(r0102[9].installable);
        assert_eq!(r0102[9].fingerprint.result_sha256, PATCH_01_02_V065_R10_SHA256);
        assert_eq!(r0102[9].fingerprint.changed_files, PATCH_01_02_R2_CHANGED_FILES);
        assert_eq!(r0102[10].number, 11);
        assert!(r0102[10].installable);
        assert_eq!(r0102[10].fingerprint.result_sha256, PATCH_01_02_V065_R11_SHA256);
        assert_eq!(r0102[10].fingerprint.changed_files, PATCH_01_02_R2_CHANGED_FILES);
        assert_eq!(r0102[11].number, 12);
        assert!(r0102[11].installable);
        assert_eq!(r0102[11].fingerprint.result_sha256, PATCH_01_02_V065_R12_SHA256);
        assert_eq!(r0102[11].fingerprint.changed_files, PATCH_01_02_R12_CHANGED_FILES);
        assert_eq!(r0102[12].number, 13);
        assert!(r0102[12].installable);
        assert_eq!(
            r0102[12].fingerprint.result_sha256,
            PATCH_01_02_V065_R13_SHA256
        );
        assert_eq!(
            r0102[12].fingerprint.changed_files,
            PATCH_01_02_R13_CHANGED_FILES
        );
        assert_eq!(r0102[13].number, 14);
        assert!(r0102[13].installable);
        assert_eq!(
            r0102[13].fingerprint.result_sha256,
            PATCH_01_02_V065_R14_SHA256
        );
        assert_eq!(
            r0102[13].fingerprint.changed_files,
            PATCH_01_02_R13_CHANGED_FILES
        );
        assert_eq!(r0102[14].number, 15);
        assert!(r0102[14].installable);
        assert_eq!(r0102[14].fingerprint.result_sha256, PATCH_01_02_V065_R15_SHA256);
        assert_eq!(r0102[14].fingerprint.changed_files, PATCH_01_02_R13_CHANGED_FILES);
        assert_eq!(r0102[15].number, 16);
        assert!(r0102[15].installable);
        assert_eq!(r0102[15].fingerprint.result_sha256, PATCH_01_02_V065_R16_SHA256);
        assert_eq!(r0102[15].fingerprint.changed_files, PATCH_01_02_R13_CHANGED_FILES);
        assert_eq!(r0102[16].number, 17);
        assert!(r0102[16].installable);
        assert_eq!(r0102[16].fingerprint.result_sha256, PATCH_01_02_V065_R17_SHA256);
        assert_eq!(r0102[16].fingerprint.changed_files, PATCH_01_02_R13_CHANGED_FILES);
        assert_eq!(latest_installable_revision(set0102), Some(r0102[16]));

        let set02 = PatchSet::parse_id("02").unwrap();
        let r02 = registered_revisions(set02);
        assert_eq!(r02.iter().map(|revision| revision.id).collect::<Vec<_>>(), ["r1", "r2", "r3", "r4", "r5", "r6", "r7", "r8"]);
        assert_eq!(r02[6].fingerprint.result_sha256, PATCH_02_V065_R7_SHA256);
        assert_eq!(r02[7].fingerprint.result_sha256, PATCH_02_V065_R8_SHA256);
        assert_eq!(r02[7].fingerprint.changed_files, PATCH_02_R8_CHANGED_FILES);
        assert_eq!(latest_installable_revision(set02), Some(r02[7]));
    }

    #[test]
    fn a_legacy_r1_install_is_detected_as_update_available_and_remains_restorable() {
        for set in PatchSet::logical_combinations()
            .into_iter()
            .filter(|set| set.contains(PatchId::AdultOnlyTab))
        {
            let r1 = r1_fingerprint(set).expect("historical r1 fingerprint");
            let id = set.id();
            let record = AppliedRecord {
                combination_id: Some(&id),
                revision_id: None,
                patch_version: LEGACY_PATCH_VERSION,
                app_version: r1.app_version,
                status: "APPLIED",
                original_sha256: r1.original_sha256,
                result_sha256: r1.result_sha256,
                backup_sha256: Some(r1.original_sha256),
            };
            let current = CurrentInstall {
                app_version: r1.app_version,
                actual_sha256: r1.result_sha256,
                has_unrecorded_patch_modules: false,
                record: Some(record),
            };
            assert_eq!(
                classify_current(set, current),
                if new_install_allowed(set) {
                    ManagerState::RevisionUpdateAvailable
                } else {
                    ManagerState::Applied
                }
            );
            assert!(can_restore(record, current));
            assert_eq!(
                resolve_registered_revision(
                    set,
                    None,
                    r1.app_version,
                    r1.original_sha256,
                    r1.result_sha256,
                ),
                registered_revisions(set).first().copied()
            );
        }
    }

    #[test]
    fn candidate_requires_the_exact_official_original_fingerprint() {
        let candidate = CandidateManifest {
            original_sha256: "BAD",
            ..manifest("01", PATCH_01_V065_SHA256)
        };
        assert_eq!(verify_candidate(candidate), CandidateCheck::OriginalHashMismatch);
        assert!(!candidate_manager_install_supported(candidate));
    }

    #[test]
    fn candidate_requires_the_exact_verified_result_fingerprint() {
        let candidate = manifest("01", PREVIEW_0123_V065_SHA256);
        assert_eq!(verify_candidate(candidate), CandidateCheck::ResultHashMismatch);
        assert!(!candidate_manager_install_supported(candidate));
    }

    #[test]
    fn candidate_manifest_requires_the_exact_composition_file_list() {
        let candidate = CandidateManifest {
            changed_files: &PATCH_01_CHANGED_FILES[..PATCH_01_CHANGED_FILES.len() - 1],
            ..manifest("01", PATCH_01_V065_SHA256)
        };
        assert_eq!(verify_candidate(candidate), CandidateCheck::ChangedFilesMismatch);
        assert!(!candidate_manager_install_supported(candidate));
    }

    #[test]
    fn unsupported_version_is_rejected_but_verified_preview_subset_is_installable() {
        let wrong_version = CandidateManifest {
            app_version: "0.5.66",
            ..manifest("01", PATCH_01_V065_SHA256)
        };
        assert_eq!(verify_candidate(wrong_version), CandidateCheck::UnsupportedVersion);
        let superseded_01_r8 = manifest("01", PATCH_01_V065_R8_SHA256);
        assert_eq!(verify_candidate(superseded_01_r8), CandidateCheck::VerifiedKnownOutput);
        assert!(!candidate_manager_install_supported(superseded_01_r8));
        let superseded_01_r9 = manifest("01", PATCH_01_V065_R9_SHA256);
        assert_eq!(verify_candidate(superseded_01_r9), CandidateCheck::VerifiedKnownOutput);
        assert!(!candidate_manager_install_supported(superseded_01_r9));
        let r10_01 = manifest("01", PATCH_01_V065_R10_SHA256);
        assert_eq!(verify_candidate(r10_01), CandidateCheck::VerifiedKnownOutput);
        assert_eq!(candidate_manager_install_supported(r10_01), !cfg!(feature = "isolated-validation-candidates"));
        #[cfg(feature = "isolated-validation-candidates")]
        {
            let latest_01_r11 = manifest("01", PATCH_01_V065_VALIDATION_R11_SHA256);
            assert_eq!(verify_candidate(latest_01_r11), CandidateCheck::VerifiedKnownOutput);
            assert!(candidate_manager_install_supported(latest_01_r11));
        }

        let superseded = manifest("01+02", PATCH_01_02_V065_R2_SHA256);
        assert_eq!(verify_candidate(superseded), CandidateCheck::VerifiedKnownOutput);
        assert!(!candidate_manager_install_supported(superseded));

        let superseded_r3 = manifest("01+02", PATCH_01_02_V065_R3_SHA256);
        assert_eq!(verify_candidate(superseded_r3), CandidateCheck::VerifiedKnownOutput);
        assert!(!candidate_manager_install_supported(superseded_r3));

        let superseded_r4 = manifest("01+02", PATCH_01_02_V065_R4_SHA256);
        assert_eq!(verify_candidate(superseded_r4), CandidateCheck::VerifiedKnownOutput);
        assert!(!candidate_manager_install_supported(superseded_r4));

        let superseded_02_r4 = manifest("02", PATCH_02_V065_R4_SHA256);
        assert_eq!(verify_candidate(superseded_02_r4), CandidateCheck::VerifiedKnownOutput);
        assert!(!candidate_manager_install_supported(superseded_02_r4));

        let superseded_02_r5 = manifest("02", PATCH_02_V065_R5_SHA256);
        assert_eq!(verify_candidate(superseded_02_r5), CandidateCheck::VerifiedKnownOutput);
        assert!(!candidate_manager_install_supported(superseded_02_r5));

        let superseded_02_r6 = manifest("02", PATCH_02_V065_R6_SHA256);
        assert_eq!(verify_candidate(superseded_02_r6), CandidateCheck::VerifiedKnownOutput);
        assert!(!candidate_manager_install_supported(superseded_02_r6));

        let superseded_02_r7 = manifest("02", PATCH_02_V065_R7_SHA256);
        assert_eq!(verify_candidate(superseded_02_r7), CandidateCheck::VerifiedKnownOutput);
        assert!(!candidate_manager_install_supported(superseded_02_r7));
        let latest_02_r8 = manifest("02", PATCH_02_V065_R8_SHA256);
        assert_eq!(verify_candidate(latest_02_r8), CandidateCheck::VerifiedKnownOutput);
        assert!(candidate_manager_install_supported(latest_02_r8));

        let subset_r5 = manifest("01+02", PATCH_01_02_V065_R5_SHA256);
        assert_eq!(verify_candidate(subset_r5), CandidateCheck::VerifiedKnownOutput);
        assert!(!candidate_manager_install_supported(subset_r5));

        let subset_r6 = manifest("01+02", PATCH_01_02_V065_R6_SHA256);
        assert_eq!(verify_candidate(subset_r6), CandidateCheck::VerifiedKnownOutput);
        assert!(!candidate_manager_install_supported(subset_r6));

        let subset_r7 = manifest("01+02", PATCH_01_02_V065_R7_SHA256);
        assert_eq!(verify_candidate(subset_r7), CandidateCheck::VerifiedKnownOutput);
        assert!(!candidate_manager_install_supported(subset_r7));

        let subset_r8 = manifest("01+02", PATCH_01_02_V065_R8_SHA256);
        assert_eq!(verify_candidate(subset_r8), CandidateCheck::VerifiedKnownOutput);
        assert!(!candidate_manager_install_supported(subset_r8));

        let superseded_subset_r9 = manifest("01+02", PATCH_01_02_V065_R9_SHA256);
        assert_eq!(verify_candidate(superseded_subset_r9), CandidateCheck::VerifiedKnownOutput);
        assert!(!candidate_manager_install_supported(superseded_subset_r9));

        let superseded_subset_r10 = manifest("01+02", PATCH_01_02_V065_R10_SHA256);
        assert_eq!(verify_candidate(superseded_subset_r10), CandidateCheck::VerifiedKnownOutput);
        assert!(!candidate_manager_install_supported(superseded_subset_r10));

        let superseded_subset_r11 = manifest("01+02", PATCH_01_02_V065_R11_SHA256);
        assert_eq!(verify_candidate(superseded_subset_r11), CandidateCheck::VerifiedKnownOutput);
        assert!(!candidate_manager_install_supported(superseded_subset_r11));
        let latest_subset_r12 = manifest("01+02", PATCH_01_02_V065_R12_SHA256);
        assert_eq!(verify_candidate(latest_subset_r12), CandidateCheck::VerifiedKnownOutput);
        assert!(!candidate_manager_install_supported(latest_subset_r12));
        let latest_subset_r13 = manifest("01+02", PATCH_01_02_V065_R13_SHA256);
        assert_eq!(verify_candidate(latest_subset_r13), CandidateCheck::VerifiedKnownOutput);
        assert!(!candidate_manager_install_supported(latest_subset_r13));
        let superseded_subset_r14 = manifest("01+02", PATCH_01_02_V065_R14_SHA256);
        assert_eq!(verify_candidate(superseded_subset_r14), CandidateCheck::VerifiedKnownOutput);
        assert!(!candidate_manager_install_supported(superseded_subset_r14));
        let superseded_subset_r15 = manifest("01+02", PATCH_01_02_V065_R15_SHA256);
        assert_eq!(verify_candidate(superseded_subset_r15), CandidateCheck::VerifiedKnownOutput);
        assert!(!candidate_manager_install_supported(superseded_subset_r15));
        let superseded_subset_r16 = manifest("01+02", PATCH_01_02_V065_R16_SHA256);
        assert_eq!(verify_candidate(superseded_subset_r16), CandidateCheck::VerifiedKnownOutput);
        assert!(!candidate_manager_install_supported(superseded_subset_r16));
        let latest_subset_r17 = manifest("01+02", PATCH_01_02_V065_R17_SHA256);
        assert_eq!(verify_candidate(latest_subset_r17), CandidateCheck::VerifiedKnownOutput);
        assert_eq!(
            candidate_manager_install_supported(latest_subset_r17),
            !cfg!(feature = "isolated-validation-candidates")
        );
        #[cfg(feature = "isolated-validation-candidates")]
        {
            let latest_subset_r18 = manifest("01+02", PATCH_01_02_V065_VALIDATION_R18_SHA256);
            assert_eq!(verify_candidate(latest_subset_r18), CandidateCheck::VerifiedKnownOutput);
            assert!(candidate_manager_install_supported(latest_subset_r18));
        }

        let old_subset = CandidateManifest {
            revision_id: Some("r1"),
            ..manifest("01+02", PATCH_01_02_V065_R1_SHA256)
        };
        assert_eq!(verify_candidate(old_subset), CandidateCheck::VerifiedKnownOutput);
        assert!(!candidate_manager_install_supported(old_subset));
    }

    #[test]
    fn full_preview_fingerprints_remain_verified_but_never_authorize_new_patch03_installs() {
        let preview = manifest("01+02+03", PATCH_01_02_03_V065_R2_SHA256);
        assert_eq!(verify_candidate(preview), CandidateCheck::VerifiedKnownOutput);
        assert!(!candidate_manager_install_supported(preview));
        let legacy = CandidateManifest {
            revision_id: Some("r1"),
            ..manifest("01+02+03", PATCH_01_02_03_V065_R1_SHA256)
        };
        assert_eq!(verify_candidate(legacy), CandidateCheck::VerifiedKnownOutput);
        assert!(!candidate_manager_install_supported(legacy));
    }

    #[test]
    fn historical_patch03_records_remain_detectable_restorable_and_transitionable() {
        for set in PatchSet::logical_combinations()
            .into_iter()
            .filter(|set| !new_install_allowed(*set))
        {
            for revision in registered_revisions(set) {
                let id = set.id();
                let fingerprint = revision.fingerprint;
                let record = AppliedRecord {
                    combination_id: Some(&id),
                    revision_id: Some(revision.id),
                    patch_version: LEGACY_PATCH_VERSION,
                    app_version: fingerprint.app_version,
                    status: "APPLIED",
                    original_sha256: fingerprint.original_sha256,
                    result_sha256: fingerprint.result_sha256,
                    backup_sha256: Some(fingerprint.original_sha256),
                };
                let current = CurrentInstall {
                    app_version: fingerprint.app_version,
                    actual_sha256: fingerprint.result_sha256,
                    has_unrecorded_patch_modules: false,
                    record: Some(record),
                };
                assert_eq!(classify_current(set, current), ManagerState::Applied);
                assert!(can_restore(record, current));
                assert_eq!(classify_current(one(), current), ManagerState::TransitionRequired);
                assert!(resolve_registered_revision(
                    set,
                    Some(revision.id),
                    fingerprint.app_version,
                    fingerprint.original_sha256,
                    fingerprint.result_sha256,
                ).is_some());
            }
        }
    }

    #[test]
    fn revision_catalog_resolves_legacy_and_explicit_revisions_without_guessing() {
        let set = one();
        let fingerprint = combination_capability(set).fingerprint.unwrap();
        let r1 = PatchRevision {
            id: "r1",
            number: 1,
            installable: false,
            fingerprint,
        };
        let r2 = PatchRevision {
            id: "r2",
            number: 2,
            installable: true,
            fingerprint: KnownFingerprint {
                result_sha256: "1111111111111111111111111111111111111111111111111111111111111111",
                evidence: "synthetic unit-test revision only",
                ..fingerprint
            },
        };
        let revisions = [r1, r2];

        assert_eq!(
            resolve_revision_in(
                &revisions,
                None,
                fingerprint.app_version,
                fingerprint.original_sha256,
                fingerprint.result_sha256,
            ),
            Some(r1),
            "legacy record without revision ID must map only from exact registered SHA"
        );
        assert_eq!(
            resolve_revision_in(
                &revisions,
                Some("r2"),
                fingerprint.app_version,
                fingerprint.original_sha256,
                r2.fingerprint.result_sha256,
            ),
            Some(r2)
        );
        assert!(resolve_revision_in(
            &revisions,
            Some("r9"),
            fingerprint.app_version,
            fingerprint.original_sha256,
            r2.fingerprint.result_sha256,
        )
        .is_none());
        assert!(resolve_revision_in(
            &revisions,
            Some("r2"),
            fingerprint.app_version,
            fingerprint.original_sha256,
            fingerprint.result_sha256,
        )
        .is_none());
        assert!(revision_update_available(r1, &revisions));
        assert!(!revision_update_available(r2, &revisions));
    }

    #[test]
    fn candidate_with_unknown_revision_is_rejected() {
        let candidate = CandidateManifest {
            revision_id: Some("r99"),
            ..manifest("01", PATCH_01_V065_SHA256)
        };
        assert_eq!(verify_candidate(candidate), CandidateCheck::UnknownRevision);
        assert!(!candidate_manager_install_supported(candidate));
    }

    #[test]
    fn verified_composition_records_classify_and_restore_only_the_matching_output() {
        for set in PatchSet::logical_combinations() {
            let fingerprint = latest_installable_revision_for(
                set,
                VERIFIED_APP_VERSION,
                OFFICIAL_V065_SHA256,
            )
            .map(|revision| revision.fingerprint)
            .or_else(|| combination_capability(set).fingerprint)
            .unwrap();
            let id = set.id();
            let record = AppliedRecord {
                combination_id: Some(&id),
                revision_id: None,
                patch_version: LEGACY_PATCH_VERSION,
                app_version: fingerprint.app_version,
                status: "APPLIED",
                original_sha256: fingerprint.original_sha256,
                result_sha256: fingerprint.result_sha256,
                backup_sha256: Some(fingerprint.original_sha256),
            };
            let current = CurrentInstall {
                app_version: fingerprint.app_version,
                actual_sha256: fingerprint.result_sha256,
                has_unrecorded_patch_modules: false,
                record: Some(record),
            };

            assert_eq!(classify_current(set, current), ManagerState::Applied);
            assert!(can_restore(record, current));
            assert_eq!(
                classify_current(one(), current),
                if set == one() {
                    ManagerState::Applied
                } else {
                    ManagerState::TransitionRequired
                }
            );
        }
    }

    #[test]
    fn all_fingerprinted_combinations_preflight_on_the_exact_official_source() {
        for set in PatchSet::logical_combinations() {
            let capability = combination_capability(set);
            let fingerprint = latest_installable_revision_for(
                set,
                VERIFIED_APP_VERSION,
                OFFICIAL_V065_SHA256,
            )
            .map(|revision| revision.fingerprint)
            .or(capability.fingerprint)
            .unwrap();
            let id = set.id();
            let candidate = CandidateManifest {
                combination_id: &id,
                revision_id: None,
                app_version: fingerprint.app_version,
                original_sha256: fingerprint.original_sha256,
                result_sha256: fingerprint.result_sha256,
                changed_files: fingerprint.changed_files,
            };
            let install_allowed = new_install_allowed(set);
            assert_eq!(install_preflight(set, candidate, official()), install_allowed, "{}", id);
            assert_eq!(
                classify_current(set, official()),
                if install_allowed { ManagerState::NotApplied } else { ManagerState::UnsupportedCombination },
                "{}",
                id
            );
        }
    }

    #[test]
    fn legacy_01_record_with_combined_bytes_is_a_conflict_and_transition_is_required() {
        let record = legacy_applied();
        let current = CurrentInstall {
            app_version: VERIFIED_APP_VERSION,
            actual_sha256: PREVIEW_0123_V065_SHA256,
            has_unrecorded_patch_modules: true,
            record: Some(record),
        };
        assert_eq!(classify_current(one(), current), ManagerState::Conflict);

        let matching_current = CurrentInstall {
            actual_sha256: PATCH_01_V065_SHA256,
            has_unrecorded_patch_modules: false,
            ..current
        };
        assert_eq!(classify_current(all(), matching_current), ManagerState::TransitionRequired);
    }

    #[test]
    fn combined_modules_without_a_record_remain_unknown_and_blocked() {
        let current = CurrentInstall {
            actual_sha256: PREVIEW_0123_V065_SHA256,
            has_unrecorded_patch_modules: true,
            ..official()
        };
        assert_eq!(classify_current(all(), current), ManagerState::Unknown);
        assert!(!install_preflight(
            all(),
            manifest("01+02+03", PREVIEW_0123_V065_SHA256),
            current
        ));
    }

    #[test]
    fn assessment_does_not_mutate_the_legacy_record_or_backup_reference() {
        let record = legacy_applied();
        let before = record;
        let current = CurrentInstall {
            app_version: VERIFIED_APP_VERSION,
            actual_sha256: PATCH_01_V065_SHA256,
            has_unrecorded_patch_modules: false,
            record: Some(record),
        };
        assert_eq!(classify_current(one(), current), ManagerState::RevisionUpdateAvailable);
        assert_eq!(record, before);
        assert_eq!(record.backup_sha256, Some(OFFICIAL_V065_SHA256));
    }

    #[test]
    fn restore_requires_the_matching_applied_result_and_verified_original_backup() {
        let record = legacy_applied();
        let current = CurrentInstall {
            app_version: VERIFIED_APP_VERSION,
            actual_sha256: PATCH_01_V065_SHA256,
            has_unrecorded_patch_modules: false,
            record: Some(record),
        };
        assert!(can_restore(record, current));

        let mut damaged_backup = record;
        damaged_backup.backup_sha256 = Some("bad");
        assert!(!can_restore(damaged_backup, current));

        let conflicting = CurrentInstall {
            actual_sha256: PREVIEW_0123_V065_SHA256,
            ..current
        };
        assert!(!can_restore(record, conflicting));
    }

    #[test]
    fn invalid_backup_or_unknown_record_fails_closed() {
        let mut record = legacy_applied();
        record.backup_sha256 = Some("bad");
        let current = CurrentInstall {
            actual_sha256: PATCH_01_V065_SHA256,
            record: Some(record),
            ..official()
        };
        assert_eq!(classify_current(one(), current), ManagerState::Unknown);
        assert_eq!(ManagerState::Conflict.label(), "기록과 실제 파일 충돌");
        assert_eq!(ManagerState::TransitionRequired.label(), "조합 전환 필요");
    }

    #[test]
    fn patch_selection_round_trips_all_logical_sets_and_empty() {
        assert_eq!(PatchSelection::DEFAULT.id(), "01");
        assert_eq!(PatchSelection::NONE.id(), "NONE");
        assert_eq!(PatchSelection::parse_id("NONE"), Ok(PatchSelection::NONE));
        for set in PatchSet::logical_combinations() {
            let selection = PatchSelection::parse_id(&set.id()).unwrap();
            assert_eq!(selection.as_patch_set(), Some(set));
            assert_eq!(PatchSelection::parse_id(&selection.id()), Ok(selection));
        }
        assert!(PatchSelection::parse_id("03+01").is_err());
        assert!(PatchSelection::parse_id("01+04").is_err());
    }

    #[test]
    fn manager_patch03_selection_is_separate_from_legacy_patchset_support() {
        let selection = PatchSelection::DEFAULT
            .with(PatchId::AdultOnlyTab, true)
            .with(PatchId::DoubleSpeedBuffering, true);
        assert_eq!(selection.id(), "01+02+03");
        assert!(selection.contains(PatchId::IntegratedSearchProviderSwitch));
        let set = selection.as_patch_set().expect("selection has a patch set");
        assert_eq!(set.id(), "01+02+03");
        assert!(selection.manager_install_supported());
        assert_eq!(selection.base_patch_set().map(|base| base.id()), Some("01+02".into()));
        let module_only = PatchSelection::parse_id("03").unwrap();
        assert_eq!(module_only.base_patch_set(), None);
        assert!(module_only.manager_install_supported());
        assert!(!new_install_allowed(PatchSet::parse_id("03").unwrap()));
        assert!(PatchSelection::from_ids(&[PatchId::AdultOnlyTab]).unwrap().manager_install_supported());
        assert!(PatchSelection::from_ids(&[
            PatchId::IntegratedSearchProviderSwitch,
            PatchId::AdultOnlyTab,
        ]).unwrap().manager_install_supported());
        assert!(PatchSelection::DEFAULT.manager_install_supported());
        assert!(!PatchSelection::NONE.manager_install_supported());
    }
}
