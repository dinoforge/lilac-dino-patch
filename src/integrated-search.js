(function (root) {
  // Integrated search is intentionally limited to these three providers.
  // OFFICIAL_SOURCES separately preserves every original standalone source.
  const PROVIDERS = Object.freeze(['reanime', 'miruro', 'animenosub']);
  const OFFICIAL_SOURCES = Object.freeze(['reanime', 'miruro', 'animenosub', 'ohli24', 'linkani', 'linkkf']);
  // The shared work-identity cache retains the five providers it historically
  // indexed. Integrated requests, groups, and search snapshots remain limited
  // to PROVIDERS; this list is only for backward-compatible source metadata.
  const WORK_INDEX_PROVIDERS = Object.freeze(['reanime', 'miruro', 'animenosub', 'ohli24', 'linkani']);
  const SOURCE_MODE_KEY = 'lilacDinoPatch.searchMode';
  const SOURCE_MIGRATION_KEY = 'lilacDinoPatch.contentSourceMigration';
  const LEGACY_INTEGRATED_SOURCE = 'integrated';

  function storageSnapshot(storage) {
    return {
      contentSource: storage.getItem('contentSource'),
      contentSourceProvider: storage.getItem('contentSourceProvider'),
      mode: storage.getItem(SOURCE_MODE_KEY)
    };
  }

  function restoreStorageSnapshot(storage, snapshot) {
    try {
      for (const [key, value] of [
        ['contentSource', snapshot.contentSource],
        ['contentSourceProvider', snapshot.contentSourceProvider],
        [SOURCE_MODE_KEY, snapshot.mode]
      ]) {
        if (value == null) storage.removeItem(key);
        else storage.setItem(key, value);
      }
      return true;
    } catch {
      return false;
    }
  }

  function readSourceMigrationJournal(storage) {
    const raw = storage.getItem(SOURCE_MIGRATION_KEY);
    if (raw == null) return { version: 1, entries: [] };
    let parsed;
    try { parsed = JSON.parse(raw); } catch { return null; }
    if (!parsed || parsed.version !== 1 || !Array.isArray(parsed.entries)) return null;
    for (const entry of parsed.entries) {
      if (!entry || !['prepared', 'complete', 'rolled-back', 'recovery-required'].includes(entry.status)
        || entry.before?.contentSource !== LEGACY_INTEGRATED_SOURCE
        || !OFFICIAL_SOURCES.includes(entry.before?.contentSourceProvider)
        || !(entry.before?.mode == null || typeof entry.before.mode === 'string')
        || entry.after?.contentSource !== entry.before.contentSourceProvider
        || entry.after?.mode !== LEGACY_INTEGRATED_SOURCE) return null;
    }
    return parsed;
  }

  function finishLegacySourceMigration(storage, journal, entry) {
    const current = storageSnapshot(storage);
    const before = entry.before, after = entry.after;
    const recognizedPartialState = current.contentSourceProvider === before.contentSourceProvider
      && [before.contentSource, after.contentSource].includes(current.contentSource)
      && [before.mode, after.mode].includes(current.mode);
    if (!recognizedPartialState) {
      return { ok: false, mode: 'provider', provider: null, needsRecovery: true, reason: 'legacy-source-migration-state-changed' };
    }

    try {
      storage.setItem('contentSource', after.contentSource);
      storage.setItem(SOURCE_MODE_KEY, after.mode);
      entry.status = 'complete';
      storage.setItem(SOURCE_MIGRATION_KEY, JSON.stringify(journal));
      return { ok: true, mode: 'integrated', provider: after.contentSource, migratedLegacySource: true, migrationBackupKey: SOURCE_MIGRATION_KEY };
    } catch (error) {
      const restored = restoreStorageSnapshot(storage, entry.before);
      entry.status = restored ? 'rolled-back' : 'recovery-required';
      try { storage.setItem(SOURCE_MIGRATION_KEY, JSON.stringify(journal)); } catch { /* preserve the prepared journal for diagnosis */ }
      return {
        ok: false, mode: 'provider', provider: null, needsRecovery: !restored,
        reason: restored ? 'legacy-source-migration-rolled-back' : 'legacy-source-migration-rollback-failed',
        error: String(error?.message || error)
      };
    }
  }

  function readSourceSettings(storage) {
    if (!storage || typeof storage.getItem !== 'function') {
      return { ok: false, mode: 'provider', provider: null, reason: 'storage-unavailable' };
    }
    try {
      const source = storage.getItem('contentSource');
      const mode = storage.getItem(SOURCE_MODE_KEY);
      if (mode != null && mode !== LEGACY_INTEGRATED_SOURCE) {
        return { ok: false, mode: 'provider', provider: null, needsRecovery: true, reason: 'unsupported-dino-source-mode' };
      }
      if (source === LEGACY_INTEGRATED_SOURCE) {
        const previousProvider = storage.getItem('contentSourceProvider');
        if (!OFFICIAL_SOURCES.includes(previousProvider)) {
          return { ok: false, mode: 'provider', provider: null, needsRecovery: true, reason: 'legacy-provider-unavailable' };
        }
        return { ok: true, mode: 'integrated', provider: previousProvider, needsMigration: true };
      }
      if (source != null && source !== '' && !OFFICIAL_SOURCES.includes(source)) {
        return { ok: false, mode: 'provider', provider: null, reason: 'unsupported-official-provider' };
      }
      return {
        ok: true,
        mode: mode === LEGACY_INTEGRATED_SOURCE ? 'integrated' : 'provider',
        provider: source || 'reanime',
        needsMigration: false
      };
    } catch (error) {
      return { ok: false, mode: 'provider', provider: null, reason: 'storage-read-failed', error: String(error?.message || error) };
    }
  }

  function officialSourceForState(settings, savedSource) {
    if (settings?.ok && OFFICIAL_SOURCES.includes(settings.provider)) return settings.provider;
    return OFFICIAL_SOURCES.includes(savedSource) ? savedSource : 'reanime';
  }

  function initializeSourceSettings(storage) {
    if (!storage || typeof storage.getItem !== 'function' || typeof storage.setItem !== 'function'
      || typeof storage.removeItem !== 'function') {
      return { ok: false, mode: 'provider', provider: null, reason: 'storage-unavailable' };
    }
    try {
      const journal = readSourceMigrationJournal(storage);
      if (!journal) return { ok: false, mode: 'provider', provider: null, needsRecovery: true, reason: 'legacy-migration-journal-invalid' };
      if (journal.entries.some(entry => entry.status === 'recovery-required')) {
        return { ok: false, mode: 'provider', provider: null, needsRecovery: true, reason: 'legacy-migration-recovery-required' };
      }
      const pending = [...journal.entries].reverse().find(entry => entry.status === 'prepared');
      if (pending) return finishLegacySourceMigration(storage, journal, pending);

      const current = readSourceSettings(storage);
      if (!current.ok || !current.needsMigration) return current;
      if (journal.entries.length >= 16) {
        return { ok: false, mode: 'provider', provider: null, needsRecovery: true, reason: 'legacy-migration-history-full' };
      }
      const before = storageSnapshot(storage);
      const entry = {
        status: 'prepared',
        before,
        after: { contentSource: current.provider, mode: LEGACY_INTEGRATED_SOURCE }
      };
      journal.entries.push(entry);
      storage.setItem(SOURCE_MIGRATION_KEY, JSON.stringify(journal));
      return finishLegacySourceMigration(storage, journal, entry);
    } catch (error) {
      return { ok: false, mode: 'provider', provider: null, reason: 'storage-write-failed', error: String(error?.message || error) };
    }
  }

  function saveSourceSelection(storage, selected) {
    if (!OFFICIAL_SOURCES.includes(selected) && selected !== LEGACY_INTEGRATED_SOURCE) {
      return { ok: false, mode: 'provider', provider: null, reason: 'unsupported-source-selection' };
    }
    const initialized = initializeSourceSettings(storage);
    if (!initialized.ok) return initialized;
    const before = storageSnapshot(storage);
    try {
      if (selected === LEGACY_INTEGRATED_SOURCE) {
        storage.setItem(SOURCE_MODE_KEY, LEGACY_INTEGRATED_SOURCE);
      } else {
        storage.setItem('contentSource', selected);
        storage.setItem('contentSourceProvider', selected);
        storage.removeItem(SOURCE_MODE_KEY);
      }
    } catch (error) {
      const restored = restoreStorageSnapshot(storage, before);
      return {
        ok: false, mode: initialized.mode, provider: initialized.provider,
        needsRecovery: !restored, reason: restored ? 'source-selection-rolled-back' : 'source-selection-rollback-failed',
        error: String(error?.message || error)
      };
    }
    return readSourceSettings(storage);
  }

  function stableId(value) {
    const id = Number(value);
    return Number.isSafeInteger(id) && id > 0 ? String(id) : '';
  }

  function stableIds(item, primary, alternate) {
    return [...new Set([stableId(item?.[primary]), stableId(item?.[alternate])].filter(Boolean))];
  }

  function stableIdAlias(item, primary, alternate) {
    const ids = stableIds(item, primary, alternate);
    return ids.length === 1 ? ids[0] : '';
  }

  const titleKey = value => String(value || '').normalize('NFKC').toLowerCase().replace(/[\s\p{P}\p{S}]/gu, '');
  function kanaScriptSearchKey(value) {
    const normalized = String(value || '').normalize('NFKC');
    const hiragana = Array.from(normalized, char => {
      const code = char.codePointAt(0);
      return code >= 0x30A1 && code <= 0x30F6 ? String.fromCodePoint(code - 0x60) : char;
    }).join('');
    return titleKey(hiragana);
  }
  const KOREAN_TITLE_FIELDS = ['title_korean', 'title_ko', 'korean_title', 'titleKo'];
  function koreanDisplayTitle(item = {}) {
    return [...KOREAN_TITLE_FIELDS.map(field => item?.[field]), item.displayTitle, item.title]
      .map(value => String(value || '').trim()).find(value => /[가-힣]/u.test(value)) || '';
  }
  function aliases(item = {}) {
    const values = [...KOREAN_TITLE_FIELDS.map(field => item[field]), item.displayTitle, item.title, item.title_english, item.title_japanese, item.title_native, item.title_original,
      item.title_romaji, item.romaji, item.originalTitle, item.original_title];
    const synonyms = item.synonyms;
    if (Array.isArray(synonyms)) values.push(...synonyms);
    else if (typeof synonyms === 'string') values.push(...synonyms.split(/[,|/]/));
    return [...new Set(values.map(titleKey).filter(Boolean))];
  }

  function explicitIdentityAliases(item = {}) {
    const explicit = [...KOREAN_TITLE_FIELDS.map(field => item[field]), item.displayTitle, item.title,
      item.title_english, item.title_japanese, item.title_native, item.title_original,
      item.title_romaji, item.romaji, item.originalTitle, item.original_title];
    return [...new Set(explicit.map(titleKey).filter(Boolean))];
  }

  function identityAliases(item = {}) {
    const synonyms = Array.isArray(item.synonyms) ? item.synonyms
      : typeof item.synonyms === 'string' ? item.synonyms.split(/[,|/]/) : [];
    // Short synonyms are useful search aliases, but are too ambiguous to join
    // provider records without a shared external ID.
    return [...new Set([...explicitIdentityAliases(item), ...synonyms
      .filter(value => Array.from(titleKey(value)).length >= 4).map(titleKey).filter(Boolean)])];
  }

  function year(item = {}) {
    const value = item.year || item.season_year || item.seasonYear || item.startDate?.year || item.aired || item.started_on || '';
    const found = String(value).match(/(?:19|20)\d{2}/);
    return found ? Number(found[0]) : null;
  }

  function part(item = {}) {
    const title = [...KOREAN_TITLE_FIELDS.map(field => item[field]), item.displayTitle, item.title, item.title_english, item.title_japanese, item.title_native, item.title_original,
      item.title_romaji, item.romaji].filter(Boolean).join(' ').normalize('NFKC');
    const value = String(item.season || item.part || item.seasonNumber || '').normalize('NFKC').toLowerCase();
    const titleMarker = title.match(/(?:part|season|cour|시즌|파트|第)\s*[-:]?\s*(\d+)|(\d+)\s*(?:기|期)(?=$|[^\p{L}\p{N}])|\bs(\d{1,2})\b/i);
    if (titleMarker) return `part:${titleMarker[1] || titleMarker[2] || titleMarker[3]}`;
    if (/movie|film|극장판/i.test(`${value} ${title}`)) return 'movie';
    if (/ova|oad/i.test(`${value} ${title}`)) return 'ova';
    if (/special|\bsp\b|스페셜/i.test(`${value} ${title}`)) return 'special';
    const numericSeason = value.match(/^(?:season\s*)?(\d+)$/i);
    return numericSeason ? `part:${numericSeason[1]}` : '';
  }

  function format(item = {}) {
    const value = String(item.type || item.format || item.category || '').toLowerCase();
    if (/movie|film|극장판/.test(value)) return 'movie';
    if (/ova|oad/.test(value)) return 'ova';
    if (/special|\bsp\b|스페셜/.test(value)) return 'special';
    if (/tv|series|anime|ona|tv_short/.test(value)) return 'series';
    return '';
  }

  function externalIdsCompatible(a, b) {
    const aAni = stableIds(a, 'anilistId', 'anilist_id'), bAni = stableIds(b, 'anilistId', 'anilist_id');
    const aMal = stableIds(a, 'malId', 'mal_id_external'), bMal = stableIds(b, 'malId', 'mal_id_external');
    if (aAni.length > 1 || bAni.length > 1 || aMal.length > 1 || bMal.length > 1) return false;
    return !(aAni.length && bAni.length && aAni[0] !== bAni[0])
      && !(aMal.length && bMal.length && aMal[0] !== bMal[0]);
  }

  function metadataCompatible(a, b, { aliasMatch = false } = {}) {
    const aYear = year(a), bYear = year(b);
    if (aYear != null && bYear != null && aYear !== bYear) return false;
    const aPart = part(a), bPart = part(b);
    if (aPart && bPart && aPart !== bPart) return false;
    if (aliasMatch && (aPart || bPart) && aPart !== bPart) return false;
    const aFormat = format(a), bFormat = format(b);
    if (aFormat && bFormat && aFormat !== bFormat) return false;
    if (aliasMatch && ['movie', 'ova', 'special'].includes(aFormat || bFormat) && aFormat !== bFormat) return false;
    return true;
  }

  function exactAliasMatch(a, b) {
    const aYear = year(a), bYear = year(b);
    if (!aYear || !bYear || aYear !== bYear) return false;
    if (!metadataCompatible(a, b, { aliasMatch: true })) return false;
    const aFormat = format(a), bFormat = format(b);
    if (!aFormat || !bFormat || aFormat !== bFormat) return false;
    const aExplicit = new Set(explicitIdentityAliases(a)), bExplicit = explicitIdentityAliases(b);
    // Synonyms help search, but a provider's synonym list alone does not prove
    // cross-provider identity. Require the same explicit title on both rows.
    return bExplicit.some(alias => aExplicit.has(alias));
  }

  function identityMatch(a, b) {
    if (!externalIdsCompatible(a, b) || !metadataCompatible(a, b)) return false;
    const aAni = stableIdAlias(a, 'anilistId', 'anilist_id'), bAni = stableIdAlias(b, 'anilistId', 'anilist_id');
    const aMal = stableIdAlias(a, 'malId', 'mal_id_external'), bMal = stableIdAlias(b, 'malId', 'mal_id_external');
    const sameProviderId = a?.provider && a.provider === b?.provider && a.id != null && b.id != null && String(a.id) === String(b.id);
    if (sameProviderId || aAni && bAni && aAni === bAni || aMal && bMal && aMal === bMal) return true;
    return exactAliasMatch(a, b);
  }

  function sharesExternalId(a, b) {
    const aAni = stableIdAlias(a, 'anilistId', 'anilist_id'), bAni = stableIdAlias(b, 'anilistId', 'anilist_id');
    const aMal = stableIdAlias(a, 'malId', 'mal_id_external'), bMal = stableIdAlias(b, 'malId', 'mal_id_external');
    return Boolean(aAni && bAni && aAni === bAni || aMal && bMal && aMal === bMal);
  }

  function normalizeTitleVariantEvidence(entries, allowedTerms = null) {
    const allowed = Array.isArray(allowedTerms)
      ? new Set(allowedTerms.map(titleKey).filter(Boolean)) : null;
    const output = [], seen = new Set();
    for (const entry of Array.isArray(entries) ? entries.slice(0, 120) : []) {
      if (!entry || typeof entry !== 'object') continue;
      const term = String(entry.term || '').trim().slice(0, 240), termKey = titleKey(term);
      if (Array.from(termKey).length < 2 || allowed && !allowed.has(termKey)) continue;
      let normalized;
      if (entry.kind === 'anilist') {
        const identity = entry.identity;
        if (!identity || typeof identity !== 'object') continue;
        const anilistId = stableIdAlias(identity, 'anilistId', 'anilist_id');
        const malId = stableIdAlias(identity, 'malId', 'mal_id_external');
        if (!anilistId && !malId) continue;
        const identityTitles = [identity.title, identity.title_english, identity.title_japanese,
          identity.title_native, identity.title_romaji,
          ...(Array.isArray(identity.titles) ? identity.titles : []),
          ...(Array.isArray(identity.synonyms) ? identity.synonyms : [])]
          .map(titleKey).filter(Boolean);
        // A trusted variant must be an actual title returned for this exact
        // AniList identity, not merely a provider result from the same query.
        if (!identityTitles.includes(termKey)) continue;
        const mediaFormat = String(identity.type || identity.format || '').trim().slice(0, 40);
        normalized = {
          term, kind: 'anilist',
          identity: {
            ...(anilistId ? { anilistId } : {}),
            ...(malId ? { malId } : {}),
            ...(year(identity) ? { year: year(identity) } : {}),
            ...(mediaFormat ? { type: mediaFormat } : {}),
            // AniList's season field is a broadcast season (FALL/SPRING), not
            // a sequel number. The exact variant term carries sequel wording.
            title: term
          },
          ...(typeof entry.titleKorean === 'string' && /[가-힣]/u.test(entry.titleKorean)
            ? { titleKorean: entry.titleKorean.trim().slice(0, 240) } : {})
        };
      } else if (entry.kind === 'source-item') {
        const provider = String(entry.provider || ''), sourceId = String(entry.sourceId || '').trim();
        if (!PROVIDERS.includes(provider) || !sourceId || sourceId.length > 200) continue;
        normalized = { term, kind: 'source-item', provider, sourceId };
        if (typeof entry.titleKorean === 'string' && /[가-힣]/u.test(entry.titleKorean))
          normalized.titleKorean = entry.titleKorean.trim().slice(0, 240);
      } else continue;
      const identityKey = normalized.kind === 'anilist'
        ? `${normalized.identity.anilistId || ''}:${normalized.identity.malId || ''}`
        : `${normalized.provider}:${normalized.sourceId}`;
      const key = `${normalized.kind}:${titleKey(normalized.term)}:${identityKey}`;
      if (seen.has(key)) continue;
      seen.add(key);
      output.push(normalized);
      if (output.length >= 60) break;
    }
    return output;
  }

  function titleVariantMatchesItem(item, evidence) {
    if (!item || !evidence) return false;
    if (evidence.kind === 'source-item') {
      if (item.provider !== evidence.provider) return false;
      const id = String(item.id ?? '').trim();
      const rawScopedId = String(item.mal_id ?? '').trim();
      const prefix = `${item.provider}:`;
      const scopedId = rawScopedId.startsWith(prefix) ? rawScopedId.slice(prefix.length) : rawScopedId;
      return id === evidence.sourceId || scopedId === evidence.sourceId;
    }
    const identity = evidence.identity;
    if (!identity || !externalIdsCompatible(item, identity)
      || !metadataCompatible(item, identity, { aliasMatch: true })) return false;
    // A matching stable work ID is strong relevance evidence. This path does
    // not merge the provider item with any other source; groupResults remains
    // the sole owner of cross-provider identity decisions.
    if (sharesExternalId(item, identity)) return true;
    const termKey = titleKey(evidence.term);
    if (!termKey || !identityAliases(item).includes(termKey)) return false;
    const sourceYear = year(item), mediaYear = year(identity);
    if (!sourceYear || !mediaYear || sourceYear !== mediaYear) return false;
    const sourceFormat = format(item), mediaFormat = format(identity);
    return Boolean(sourceFormat && mediaFormat && sourceFormat === mediaFormat);
  }

  function sourceTitleVariantEvidence(items, terms, trustedAliases = []) {
    const termByKey = new Map();
    for (const value of Array.isArray(terms) ? terms : []) {
      const term = String(value || '').trim().slice(0, 240), key = titleKey(term);
      if (Array.from(key).length >= 2 && !termByKey.has(key)) termByKey.set(key, term);
    }
    const output = [];
    for (const item of Array.isArray(items) ? items : []) {
      if (!item || !PROVIDERS.includes(item.provider)) continue;
      const rawId = String(item.id ?? item.mal_id ?? '').trim();
      const prefix = `${item.provider}:`;
      const sourceId = rawId.startsWith(prefix) ? rawId.slice(prefix.length) : rawId;
      if (!sourceId || sourceId.length > 200) continue;
      const itemAliases = new Set([
        ...identityAliases(item),
        ...trustedAliases.map(titleKey).filter(Boolean)
      ]);
      for (const [key, term] of termByKey) {
        if (itemAliases.has(key)) output.push({
          term, kind: 'source-item', provider: item.provider, sourceId
        });
      }
    }
    return normalizeTitleVariantEvidence(output, [...termByKey.values()]);
  }

  function canMergeThroughExternalId(groups, bridge) {
    if (groups.length < 2 || !groups.every(group => group.items.some(item => sharesExternalId(item, bridge)))) return false;
    const items = [...groups.flatMap(group => group.items), bridge];
    for (let left = 0; left < items.length; left++) {
      for (let right = left + 1; right < items.length; right++) {
        if (!externalIdsCompatible(items[left], items[right]) || !metadataCompatible(items[left], items[right])) return false;
      }
    }
    return true;
  }

  function preferenceKeys(items, groupKey) {
    const keys = [groupKey];
    const anilistIds = new Set(items.map(item => stableIdAlias(item, 'anilistId', 'anilist_id')).filter(Boolean));
    const malIds = new Set(items.map(item => stableIdAlias(item, 'malId', 'mal_id_external')).filter(Boolean));
    if (anilistIds.size === 1) keys.unshift(`anilist:${[...anilistIds][0]}`);
    if (malIds.size === 1) keys.unshift(`mal:${[...malIds][0]}`);
    return [...new Set(keys.filter(Boolean))];
  }

  function groupResults(results, preferredProvider = '') {
    const unique = [], seen = new Set();
    for (const result of Array.isArray(results) ? results : []) {
      if (!result || !PROVIDERS.includes(result.provider)) continue;
      const sourceId = String(result.mal_id ?? result.id ?? '').trim();
      if (!sourceId) continue;
      const sourceKey = `${result.provider}:${sourceId}`;
      if (seen.has(sourceKey)) continue;
      seen.add(sourceKey);
      unique.push({ ...result, mal_id: String(result.mal_id ?? `${result.provider}:${sourceId}`) });
    }

    // Join only unique compatible identities. A shared external ID wins. Without
    // one, require an exact alias, matching years, and compatible season/format.
    // A title and season marker alone are not enough when a provider omits its year.
    const grouped = [];
    unique.forEach((item, index) => {
      const matches = grouped.filter(group => group.items.every(member => externalIdsCompatible(member, item)
        && metadataCompatible(member, item)) && group.items.some(member => (member.provider !== item.provider || sharesExternalId(member, item)) && identityMatch(member, item)));
      if (matches.length === 1) matches[0].items.push(item);
      else if (canMergeThroughExternalId(matches, item)) {
        const target = matches[0], matched = new Set(matches);
        for (const group of matches.slice(1)) target.items.push(...group.items);
        target.items.push(item);
        for (let groupIndex = grouped.length - 1; groupIndex >= 0; groupIndex--) {
          if (grouped[groupIndex] !== target && matched.has(grouped[groupIndex])) grouped.splice(groupIndex, 1);
        }
      } else grouped.push({ items: [item], firstIndex: index });
    });

    const providerRank = new Map(PROVIDERS.map((provider, index) => [provider, index]));
    const outputGroups = grouped.map(({ items, firstIndex }) => {
      const sourceItems = items.slice();
      sourceItems.sort((a, b) => {
        if (a.provider === preferredProvider && b.provider !== preferredProvider) return -1;
        if (b.provider === preferredProvider && a.provider !== preferredProvider) return 1;
        return (providerRank.get(a.provider) ?? PROVIDERS.length) - (providerRank.get(b.provider) ?? PROVIDERS.length);
      });
      const primary = sourceItems[0];
      const koreanTitle = sourceItems.map(koreanDisplayTitle).find(Boolean) || '';
      const anilistIds = new Set(items.map(item => stableIdAlias(item, 'anilistId', 'anilist_id')).filter(Boolean));
      const malIds = new Set(items.map(item => stableIdAlias(item, 'malId', 'mal_id_external')).filter(Boolean));
      let groupKey = anilistIds.size === 1 ? `anilist:${[...anilistIds][0]}`
        : malIds.size === 1 ? `mal:${[...malIds][0]}` : '';
      if (!groupKey && items.length > 1) {
        const common = aliases(items[0]).filter(alias => items.slice(1).every(item => aliases(item).includes(alias))).sort()[0];
        const commonYear = year(items[0]);
        if (common && commonYear) groupKey = `title:${commonYear}:${common}`;
      }
      if (!groupKey) groupKey = `source:${primary.provider}:${String(primary.mal_id)}`;
      return {
        ...primary,
        ...(koreanTitle ? { title_korean: koreanTitle } : {}),
        sourceItems,
        sourceCount: new Set(sourceItems.map(item => item.provider)).size,
        groupKey,
        preferenceKeys: preferenceKeys(items, groupKey),
        _resultOrder: firstIndex
      };
    });

    // Distinct groups can share a title/year or external ID when provider metadata
    // conflicts (for example, a TV entry and a movie with the same name). The UI
    // indexes details by groupKey, so disambiguate collisions before they can
    // overwrite each other or share a saved provider choice.
    const keyCounts = new Map();
    for (const group of outputGroups) keyCounts.set(group.groupKey, (keyCounts.get(group.groupKey) || 0) + 1);
    for (const group of outputGroups) {
      if (keyCounts.get(group.groupKey) < 2) continue;
      const sourceIdentity = group.sourceItems
        .map(item => `${item.provider}:${String(item.mal_id ?? item.id ?? '')}`)
        .sort()[0];
      group.groupKey = `${group.groupKey}:source:${encodeURIComponent(sourceIdentity)}`;
      // A shared base key is ambiguous by definition. Keep preference local to
      // this exact provider item instead of reusing a possibly conflicting ID.
      group.preferenceKeys = [group.groupKey];
    }

    return outputGroups.sort((a, b) => a._resultOrder - b._resultOrder).map(({ _resultOrder, ...group }) => group);
  }

  function filterGroups(groups, provider = 'all') {
    if (provider === 'all') return Array.isArray(groups) ? groups.slice() : [];
    return (Array.isArray(groups) ? groups : []).filter(group => group.sourceItems?.some(item => item.provider === provider));
  }

  const COMPAT_INITIALS = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
  const LEADING_INITIALS = 'ᄀᄁᄂᄃᄄᄅᄆᄇᄈᄉᄊᄋᄌᄍᄎᄏᄐᄑᄒ';
  const LEADING_TO_COMPAT = new Map(Array.from(LEADING_INITIALS, (value, index) => [value, COMPAT_INITIALS[index]]));
  const COMPAT_TO_COMPAT = new Map(Array.from(COMPAT_INITIALS, value => [value.normalize('NFKC'), value]));
  function initialFor(char) {
    const code = char.codePointAt(0);
    if (code >= 0xAC00 && code <= 0xD7A3) return COMPAT_INITIALS[Math.floor((code - 0xAC00) / 588)];
    return LEADING_TO_COMPAT.get(char) || COMPAT_TO_COMPAT.get(char) || '';
  }
  function isInitialConsonant(char) {
    return LEADING_TO_COMPAT.has(char) || COMPAT_TO_COMPAT.has(char);
  }
  function initialQueryKey(query) {
    const chars = Array.from(String(query || '').normalize('NFKC')).filter(char => !/[\s\p{P}\p{S}]/u.test(char));
    return chars.length >= 2 && chars.every(isInitialConsonant)
      ? chars.map(initialFor).join('') : '';
  }
  function editDistanceAtMostOne(left, right) {
    const a = Array.from(left), b = Array.from(right);
    if (Math.abs(a.length - b.length) > 1) return false;
    let i = 0, j = 0, edits = 0;
    while (i < a.length && j < b.length) {
      if (a[i] === b[j]) { i++; j++; continue; }
      if (++edits > 1) return false;
      if (a.length > b.length) i++;
      else if (b.length > a.length) j++;
      else { i++; j++; }
    }
    if (i < a.length || j < b.length) edits++;
    return edits <= 1;
  }
  function editDistanceAtMostOneInSubstring(query, candidate) {
    const needle = Array.from(query), haystack = Array.from(candidate);
    if (needle.length < 4 || haystack.length < needle.length - 1) return false;
    const minLength = Math.max(1, needle.length - 1), maxLength = Math.min(haystack.length, needle.length + 1);
    for (let start = 0; start <= haystack.length - minLength; start++) {
      for (let length = minLength; length <= maxLength && start + length <= haystack.length; length++) {
        const fragment = haystack.slice(start, start + length).join('');
        if (fragment === query) continue;
        if (editDistanceAtMostOne(query, fragment)) return true;
      }
    }
    return false;
  }
  function searchAliasValues(item = {}) {
    return ['synonyms', 'aliases', 'titleVariants', 'title_variants', 'originalTitle', 'original_title'].flatMap(field => {
      const value = item?.[field];
      return Array.isArray(value) ? value.slice(0, 24)
        : typeof value === 'string' ? value.split(/[,|/]/).slice(0, 24) : [];
    }).map(value => String(value || '').trim().slice(0, 240)).filter(Boolean);
  }
  function mixedTitleTermsMatch(query, titleValues) {
    const rawTokens=String(query||'').normalize('NFKC').match(/[\p{Script=Latin}\p{N}]+|[\p{Script=Hangul}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]+/gu)||[];
    const tokens=[...new Set(rawTokens.map(kanaScriptSearchKey).filter(Boolean))];
    if(tokens.length<2)return false;
    const candidates=titleValues.map(kanaScriptSearchKey).filter(Boolean);
    return tokens.every(token=>{
      const numeric=/^\p{N}+$/u.test(token);
      const letters=Array.from(token).filter(char=>/\p{L}/u.test(char)).length;
      if(!numeric&&letters<( /[\uac00-\ud7af\u1100-\u11ff\u3130-\u318f\u3040-\u30ff\u3400-\u9fff]/u.test(token)?2:4))return false;
      return candidates.some(candidate=>candidate.includes(token));
    });
  }
  function itemSearchMatch(item, query) {
    const key = titleKey(query);
    if (!key) return '';
    const explicit = [...KOREAN_TITLE_FIELDS.map(field => item?.[field]), item?.displayTitle,
      item?.title, item?.title_original, item?.title_native, item?.title_english,
      item?.title_japanese, item?.title_romaji, item?.romaji]
      .map(value => String(value || '').trim()).filter(Boolean);
    const aliasesForSearch = searchAliasValues(item);
    const titleKeys = explicit.map(titleKey).filter(Boolean);
    const aliasKeys = aliasesForSearch.map(titleKey).filter(Boolean);
    if (titleKeys.includes(key)) return 'exact';
    if (aliasKeys.includes(key)) return 'alias';
    if (Array.from(key).length >= 3
      && (titleKeys.some(value => value.includes(key)) || aliasKeys.some(value => value.includes(key)))) return 'contains';
    const kanaKey = kanaScriptSearchKey(query);
    if (kanaKey && kanaKey !== key
      && [...explicit, ...aliasesForSearch].some(value => kanaScriptSearchKey(value) === kanaKey)) return 'contains';
    if(mixedTitleTermsMatch(query,[...explicit,...aliasesForSearch]))return 'contains';

    const initialKey = initialQueryKey(query);
    if (initialKey) {
      // Search aliases may be the only Korean title on an English-only source
      // row. Use the same bounded alias set as title matching so initials do
      // not silently miss a verified Korean synonym or title variant.
      const candidateInitials = [...explicit, ...aliasesForSearch]
        .filter(value => /[가-힣]/u.test(value)).map(value =>
        Array.from(value.normalize('NFKC')).map(initialFor).filter(Boolean).join(''));
      return candidateInitials.some(value => value.includes(initialKey)) || item?.dinoKoreanSearchMatch === 'chosung'
        ? 'chosung' : '';
    }
    const queryText=String(query||'');
    const koreanQuery=/[가-힣ㄱ-ㅎᄀ-ᇂ]/u.test(queryText);
    const japaneseQuery=/[\u3040-\u30ff\u3400-\u9fff]/u.test(queryText);
    const minimumTypoLength=koreanQuery?4:japaneseQuery?5:6;
    if (/\p{L}/u.test(queryText) && Array.from(key).length >= minimumTypoLength) {
      const candidates = [...explicit, ...aliasesForSearch].map(titleKey);
      if (candidates.some(value => editDistanceAtMostOneInSubstring(key, value))
        || koreanQuery && item?.dinoKoreanSearchMatch === 'typo') return 'typo';
    }
    const providerMatch=item?.dinoKoreanSearchMatch||'';
    return providerMatch==='title'?'exact':providerMatch==='typo'&&!koreanQuery?'':providerMatch;
  }
  const SEARCH_MATCH_RANK = { exact: 5, alias: 4, variant: 4, contains: 3, chosung: 2, typo: 1 };
  function rankGroups(groups, query, { titleVariantEvidence = [] } = {}) {
    const variants = normalizeTitleVariantEvidence(titleVariantEvidence);
    const rows = (Array.isArray(groups) ? groups : []).map((group, index) => {
      const items = Array.isArray(group?.sourceItems) ? group.sourceItems : [group];
      const matches = items.map(item => itemSearchMatch(item, query));
      let kind = matches.sort((a, b) => (SEARCH_MATCH_RANK[b] || 0) - (SEARCH_MATCH_RANK[a] || 0))[0] || '';
      // Verified title-variant evidence is stronger than a fuzzy direct match
      // for the same identity. It must not override exact/alias title matches.
      if (SEARCH_MATCH_RANK.variant > (SEARCH_MATCH_RANK[kind] || 0)
        && variants.some(evidence => items.some(item => titleVariantMatchesItem(item, evidence)))) kind = 'variant';
      return { ...group, searchMatchKind: kind, _searchMatchRank: SEARCH_MATCH_RANK[kind] || 0, _searchOrder: index };
    });
    // Korean provider endpoints sometimes return broad/default catalog rows
    // for Hangul queries. Keep an English-only row only when a verified source
    // identity already joined it to a Korean-matching item; similarity itself
    // remains a ranking signal and is never used to merge identities.
    const koreanQuery = /[가-힣ㄱ-ㅎᄀ-ᇂ]/u.test(String(query || ''));
    const relevantRows = koreanQuery ? rows.filter(row => row._searchMatchRank > 0) : rows;
    return relevantRows.sort((a, b) => b._searchMatchRank - a._searchMatchRank || a._searchOrder - b._searchOrder)
      .map(({ _searchMatchRank, _searchOrder, ...group }) => group);
  }

  function chooseSource(group, { provider = 'all', preferredProvider = '', sourceId = '', preferredSourceProvider = '' } = {}) {
    const items = Array.isArray(group?.sourceItems) ? group.sourceItems : [];
    if (sourceId) {
      const exact = items.find(item => String(item.mal_id) === String(sourceId)
        && (!preferredSourceProvider || item.provider === preferredSourceProvider));
      if (exact) return exact;
    }
    if (preferredSourceProvider) {
      const preferred = items.find(item => item.provider === preferredSourceProvider);
      if (preferred) return preferred;
    }
    if (provider !== 'all') {
      const filtered = items.find(item => item.provider === provider);
      if (filtered) return filtered;
    }
    return items.find(item => item.provider === preferredProvider) || items[0] || null;
  }

  function providerSearchFailureKind(error) {
    const name = String(error?.name || '').slice(0, 40);
    const code = String(error?.code || '').slice(0, 80).toUpperCase();
    const message = String(error?.message || '').slice(0, 320);
    if (name === 'AbortError' || code === 'ABORT_ERR') return 'cancelled';
    if (code === 'PROVIDER_SEARCH_TIMEOUT' || name === 'TimeoutError'
      || /\b(?:timed? out|timeout)\b|응답(?: 시간이| 시간)? 초과|시간이 초과/i.test(message)) return 'timeout';
    const status = Number(error?.status ?? error?.statusCode ?? message.match(/\bHTTP(?:\/\d(?:\.\d)?)?\s+(\d{3})\b/i)?.[1]);
    if (Number.isInteger(status) && status >= 100 && status <= 599) return `http-${status}`;
    if (name === 'SyntaxError' || ['ERR_INVALID_JSON', 'ERR_JSON_PARSE', 'PARSING_ERROR'].includes(code)
      || /JSON(?:\.parse)?|unexpected token.*position|unterminated string|not valid JSON/i.test(message)) return 'parse';
    if (name === 'NetworkError'
      || (name === 'TypeError' && /\b(?:fetch failed|failed to fetch|network error|load failed)\b/i.test(message))
      || /^(?:ECONNRESET|ETIMEDOUT|ENOTFOUND|EAI_AGAIN|ECONNREFUSED|EHOSTUNREACH|ENETUNREACH|ERR_NETWORK)$/.test(code)) return 'network';
    return 'provider-error';
  }

  async function searchProviders({ providers = PROVIDERS, query = '', terms = [], titleVariantEvidence = [], search, localSearch = async () => null, concurrency = 6, maxPages = 1, timeoutMs = 0, signal = null } = {}) {
    if (typeof search !== 'function') throw new TypeError('search must be a function');
    // Explicit single-provider searches still serve LilacAnime's official
    // standalone sources. Integrated callers pass PROVIDERS, never the full
    // OFFICIAL_SOURCES set.
    const selectedProviders = [...new Set(providers)].filter(provider => OFFICIAL_SOURCES.includes(provider));
    const seenTerms = new Set(), searchTerms = [];
    const initialOnly = Boolean(initialQueryKey(query));
    for (const value of [...(!initialOnly && query ? [query] : []), ...terms.filter(value => !initialQueryKey(value))]) {
      const term = String(value || '').trim(), key = term.normalize('NFKC').toLowerCase().replace(/\s+/gu, ' ');
      if (!term || seenTerms.has(key)) continue;
      seenTerms.add(key); searchTerms.push(term);
    }
    const pageLimit = Math.max(1, Math.min(3, Number.isInteger(maxPages) ? maxPages : 1));
    const deadline = Number.isFinite(Number(timeoutMs)) && Number(timeoutMs) > 0
      ? Math.min(30000, Math.max(100, Number(timeoutMs))) : 0;
    async function timedSearch(provider, term, cursor) {
      if (signal?.aborted) {
        const error = new Error('provider search was cancelled');
        error.name = 'AbortError';
        throw error;
      }
      const controller = typeof AbortController === 'function' ? new AbortController() : null;
      let timer = null, abortListener = null;
      const requests = [Promise.resolve().then(() => search(provider, term, cursor,
        controller ? { signal: controller.signal } : undefined))];
      if (deadline) requests.push(new Promise((_, reject) => {
        timer = setTimeout(() => {
          controller?.abort();
          const error = new Error('provider search timed out');
          error.code = 'PROVIDER_SEARCH_TIMEOUT';
          reject(error);
        }, deadline);
      }));
      if (signal && typeof signal.addEventListener === 'function') requests.push(new Promise((_, reject) => {
        abortListener = () => {
          controller?.abort();
          const error = new Error('provider search was cancelled');
          error.name = 'AbortError';
          reject(error);
        };
        signal.addEventListener('abort', abortListener, { once: true });
        if (signal.aborted) abortListener();
      }));
      try {
        return await Promise.race(requests);
      } finally {
        if (timer !== null && typeof clearTimeout === 'function') clearTimeout(timer);
        if (abortListener && typeof signal?.removeEventListener === 'function') signal.removeEventListener('abort', abortListener);
      }
    }
    const records = new Map(selectedProviders.map(provider => [provider, { items: [], attempts: 0, successes: 0, failures: 0, pages: 0, limited: false, cancelled: false, failureKinds: new Set(), queries: [] }]));
    function appendProviderItems(record, requestedProvider, items) {
      let accepted = 0, rejected = 0;
      for (const item of items) {
        if (!item || typeof item !== 'object' || Array.isArray(item)) {
          rejected++;
          continue;
        }
        const rawProvider = item.provider;
        if (rawProvider !== undefined && rawProvider !== null && rawProvider !== '' && typeof rawProvider !== 'string') {
          rejected++;
          continue;
        }
        const claimedProvider = typeof rawProvider === 'string' ? rawProvider.trim() : '';
        if (claimedProvider && claimedProvider !== requestedProvider) {
          rejected++;
          continue;
        }
        record.items.push(claimedProvider ? item : { ...item, provider: requestedProvider });
        accepted++;
      }
      if (rejected) {
        record.failures++;
        record.failureKinds.add('provider-error');
      }
      return { accepted, rejected };
    }
    const tasks = [];
    for (const provider of selectedProviders) {
      const record = records.get(provider);
      const localAttempt = Promise.resolve().then(() => localSearch(provider, query)).then(items => {
        if (!Array.isArray(items)) return;
        record.attempts++;
        const accepted = appendProviderItems(record, provider, items).accepted;
        if (accepted || !items.length) record.successes++;
      }).catch(error => {
        record.attempts++;
        const failureKind = providerSearchFailureKind(error);
        record.failureKinds.add(failureKind);
        if (signal?.aborted || failureKind === 'cancelled') record.cancelled = true;
        else record.failures++;
      });
      tasks.push({ provider, localAttempt });
      for (const term of searchTerms) {
        if (/[가-힣]/.test(term) && ['animenosub', 'miruro'].includes(provider)) continue;
        tasks.push({ provider, term });
      }
    }

    // Fair round-robin ordering: start one request for each provider before
    // dispatching additional language variants for the first provider.
    const byTerm = new Map(searchTerms.map(term => [term, []]));
    for (const task of tasks) {
      if ('term' in task) byTerm.get(task.term).push(task);
    }
    const work = searchTerms.flatMap(term => byTerm.get(term));
    let next = 0;
    await Promise.all([
      ...tasks.filter(task => task.localAttempt).map(task => task.localAttempt),
      ...Array.from({ length: Math.max(1, Math.min(12, Number(concurrency) || 6, work.length || 1)) }, async () => {
        while (next < work.length) {
          if (signal?.aborted) break;
          const task = work[next++], record = records.get(task.provider);
          let cursor = null;
          const seenCursors = new Set();
          for (let page = 0; page < pageLimit; page++) {
            if (signal?.aborted) { record.cancelled = true; break; }
            record.attempts++;
            if (!record.queries.includes(task.term) && record.queries.length < 8) record.queries.push(task.term);
            try {
              const result = await timedSearch(task.provider, task.term, cursor);
              const items = Array.isArray(result) ? result : result?.data;
              if (!Array.isArray(items)) {
                record.failures++;
                record.failureKinds.add('provider-error');
                break;
              }
              const accepted = appendProviderItems(record, task.provider, items).accepted;
              if (accepted || !items.length) {
                record.successes++;
                record.pages++;
              }
              // Only follow cursors actually returned by the official provider
              // API. Re:Anime uses an offset/limit/total response instead.
              let nextCursor = result?.nextOffset ?? null;
              if (task.provider === 'reanime' && nextCursor == null && Number.isFinite(Number(result?.total))
                && Number.isFinite(Number(result?.offset)) && Number.isFinite(Number(result?.limit))
                && Number(result.limit) > 0 && Number(result.offset) + Number(result.limit) < Number(result.total)) {
                nextCursor = Number(result.offset) + Number(result.limit);
              }
              if (result?.done || !Array.isArray(items) || !items.length || nextCursor == null || nextCursor === '') break;
              const signature = String(nextCursor);
              if (signature === String(cursor) || seenCursors.has(signature) || signature.length > 128) break;
              seenCursors.add(signature);
              if (page + 1 >= pageLimit) { record.limited = true; break; }
              cursor = nextCursor;
            } catch (error) {
              const failureKind = providerSearchFailureKind(error);
              record.failureKinds.add(failureKind);
              if (signal?.aborted || failureKind === 'cancelled') record.cancelled = true;
              else record.failures++;
              break;
            }
          }
        }
      })
    ]);

    if (signal?.aborted) for (const record of records.values()) {
      record.cancelled = true;
      record.failureKinds.add('cancelled');
    }

    const statuses = selectedProviders.map(provider => {
      const record = records.get(provider);
      const uniqueItems = new Map();
      for (const item of record.items) {
        const id = String(item?.mal_id ?? item?.id ?? '').trim();
        if (id && !uniqueItems.has(id)) uniqueItems.set(id, item);
      }
      return {
        provider,
        state: record.cancelled ? (record.successes || record.failures ? 'partial' : 'cancelled')
          : record.successes === 0 ? record.failures ? 'failed' : 'skipped' : record.failures ? 'partial' : 'ready',
        attempts: record.attempts,
        successes: record.successes,
        failures: record.failures,
        pages: record.pages,
        pageLimitReached: record.limited,
        resultCount: uniqueItems.size,
        queries: record.queries.slice(),
        failureKinds: [...record.failureKinds].slice(0, 8)
      };
    });
    return { items: statuses.flatMap(status => {
      const record = records.get(status.provider), uniqueItems = new Map();
      for (const item of record.items) {
        const id = String(item?.mal_id ?? item?.id ?? '').trim();
        if (id && !uniqueItems.has(id)) uniqueItems.set(id, item);
      }
      return [...uniqueItems.values()];
    }), statuses, titleVariantEvidence: normalizeTitleVariantEvidence(titleVariantEvidence, searchTerms) };
  }

  function mergeSearchResults(...runs) {
    const providers = [...new Set(runs.flatMap(run => (run?.statuses || []).map(status => status.provider)))];
    const records = new Map(providers.map(provider => [provider, { items: new Map(), attempts: 0, successes: 0, failures: 0, pages: 0, limited: false, cancelled: false, failureKinds: new Set(), queries: [] }]));
    for (const run of runs) {
      for (const status of run?.statuses || []) {
        const record = records.get(status.provider);
        if (!record) continue;
        record.attempts += Number(status.attempts) || 0;
        record.successes += Number(status.successes) || 0;
        record.failures += Number(status.failures) || 0;
        record.pages += Number(status.pages) || 0;
        record.limited ||= Boolean(status.pageLimitReached);
        record.cancelled ||= status.state === 'cancelled'
          || (Array.isArray(status.failureKinds) && status.failureKinds.includes('cancelled'));
        for (const kind of Array.isArray(status.failureKinds) ? status.failureKinds : []) {
          if (typeof kind === 'string' && (/^(?:cancelled|timeout|network|parse|provider-error)$/.test(kind) || /^http-[1-5]\d{2}$/.test(kind)))
            record.failureKinds.add(kind);
        }
        for (const term of Array.isArray(status.queries) ? status.queries : [])
          if (typeof term === 'string' && !record.queries.includes(term) && record.queries.length < 8)
            record.queries.push(term);
      }
      for (const item of run?.items || []) {
        const record = records.get(item?.provider), id = String(item?.mal_id ?? item?.id ?? '').trim();
        if (record && id && !record.items.has(id)) record.items.set(id, item);
      }
    }
    const statuses = providers.map(provider => {
      const record = records.get(provider);
      return {
        provider,
        state: record.cancelled
          ? (record.successes || record.failures ? 'partial' : 'cancelled')
          : record.successes === 0 ? record.failures ? 'failed' : 'skipped' : record.failures ? 'partial' : 'ready',
        attempts: record.attempts,
        successes: record.successes,
        failures: record.failures,
        pages: record.pages,
        pageLimitReached: record.limited,
        resultCount: record.items.size,
        queries: record.queries.slice(),
        failureKinds: [...record.failureKinds].slice(0, 8)
      };
    });
    const titleVariantEvidence = normalizeTitleVariantEvidence(runs.flatMap(run =>
      Array.isArray(run?.titleVariantEvidence) ? run.titleVariantEvidence : []));
    return { items: providers.flatMap(provider => [...records.get(provider).items.values()]), statuses, titleVariantEvidence };
  }

  function mergeProviderRetryResults(prior, retry, provider) {
    const previousItems = (Array.isArray(prior?.items) ? prior.items : [])
      .filter(item => item?.provider === provider);
    const previousStatuses = (Array.isArray(prior?.statuses) ? prior.statuses : [])
      .filter(status => status?.provider === provider);
    const retryStatuses = Array.isArray(retry?.statuses) ? retry.statuses : [];
    const retryStatus = retryStatuses.find(status => status?.provider === provider);
    const retainPrevious = previousItems.length > 0 && retryStatus?.state !== 'ready';
    const retained = {
      items: (Array.isArray(prior?.items) ? prior.items : [])
        .filter(item => item?.provider !== provider),
      statuses: (Array.isArray(prior?.statuses) ? prior.statuses : [])
        .filter(status => status?.provider !== provider),
      titleVariantEvidence: Array.isArray(prior?.titleVariantEvidence) ? prior.titleVariantEvidence : []
    };
    const retryRun = {
      ...retry,
      // Incomplete retries can add or refresh rows but cannot erase the last
      // visible provider results. A complete ready response owns replacement.
      items: [
        ...(Array.isArray(retry?.items) ? retry.items : []),
        ...(retainPrevious ? previousItems : [])
      ],
      statuses: [
        ...(retainPrevious ? previousStatuses : []),
        ...retryStatuses
      ]
    };
    return mergeSearchResults(retained, retryRun);
  }

  // Each supplier's catalog response is distinct from a verified same-work link.
  // Diagnostics only: returning a reason never authorizes a cross-provider merge.
  function identityDifference(reference, candidate) {
    const left = new Set(aliases(reference)), right = aliases(candidate);
    if (!right.some(alias => left.has(alias))) return 'title-different';
    if (!externalIdsCompatible(reference, candidate)) return 'id-conflict';
    const aYear = year(reference), bYear = year(candidate);
    if (aYear && bYear && aYear !== bYear) return 'year-different';
    const aPart = part(reference), bPart = part(candidate);
    if (aPart && bPart && aPart !== bPart) return 'season-different';
    const aFormat = format(reference), bFormat = format(candidate);
    if (aFormat && bFormat && aFormat !== bFormat) return 'format-different';
    if (!aYear || !bYear) return 'year-unconfirmed';
    return identityMatch(reference,candidate) ? 'matched' : 'identity-unconfirmed';
  }

  function providerConnectionDiagnostics({ linked = [], statuses = [], unverified = [], providers = PROVIDERS } = {}) {
    const connected = new Set(linked.map(item => typeof item === 'string' ? item : item?.provider));
    const scanned = new Map(statuses.filter(item => PROVIDERS.includes(item?.provider))
      .map(item => [item.provider, item]));
    const candidates = new Set(unverified.filter(item => PROVIDERS.includes(item)));
    return [...new Set(providers)].filter(item => PROVIDERS.includes(item)).map(provider => {
      const status = scanned.get(provider);
      const resultCount = Math.max(0, Number(status?.resultCount) || 0);
      let reason = 'not-checked';
      if (connected.has(provider)) reason = 'linked';
      else if (candidates.has(provider)) reason = 'needs-identity-check';
      else if (status?.state === 'failed') reason = 'error';
      else if (status?.state === 'partial') reason = 'partial';
      else if (status?.pageLimitReached) reason = 'page-limited';
      else if (status?.state === 'skipped' || !status) reason = 'not-checked';
      else if (resultCount === 0) reason = 'not-found';
      else reason = 'unrelated-results';
      return {
        provider,
        reason,
        resultCount,
        failureKinds: (Array.isArray(status?.failureKinds) ? status.failureKinds : []).filter(kind =>
          typeof kind === 'string' && (/^(?:cancelled|timeout|network|parse|provider-error)$/.test(kind) || /^http-[1-5]\d{2}$/.test(kind))).slice(0, 8)
      };
    });
  }

  function providerFailureSummary(status) {
    const labels = {
      timeout: '시간 초과',
      network: '네트워크 오류',
      parse: '응답 형식 오류',
      cancelled: '요청 취소',
      'provider-error': '공급원 오류'
    };
    return [...new Set((Array.isArray(status?.failureKinds) ? status.failureKinds : [])
      .filter(kind => typeof kind === 'string'))].slice(0, 8).map(kind => {
      const http = kind.match(/^http-([1-5]\d{2})$/);
      return http ? `HTTP ${http[1]}` : labels[kind] || '';
    }).filter(Boolean).join(', ');
  }

  function providersNeedingTitleVariants(result, providers = PROVIDERS, query = '') {
    if (initialQueryKey(query)) return [];
    const statuses = new Map((result?.statuses || []).map(status => [status.provider, status]));
    const itemsByProvider = new Map();
    for (const item of Array.isArray(result?.items) ? result.items : []) {
      if (!OFFICIAL_SOURCES.includes(item?.provider)) continue;
      if (!itemsByProvider.has(item.provider)) itemsByProvider.set(item.provider, []);
      itemsByProvider.get(item.provider).push(item);
    }
    const koreanQuery = /[가-힣]/u.test(String(query || ''));
    return [...new Set(providers)].filter(provider => {
      const status = statuses.get(provider);
      if (!['ready', 'partial', 'skipped'].includes(status?.state)) return false;
      if (!koreanQuery) return Number(status.resultCount) === 0;
      // A supplier may return unrelated hits for a Korean query. Retry it with
      // verified title variants unless at least one returned card matches the
      // Korean query/title alias; matching here never joins provider identities.
      return !(itemsByProvider.get(provider) || []).some(item =>
        ['exact', 'alias', 'contains'].includes(itemSearchMatch(item, query)));
    });
  }

  // Reserve bounded searches for scripts beyond the original query. Many
  // provider catalogs do not support Korean queries, but do index Latin/Japanese.
  function titleVariantTerms({ query = '', displayTitles = [], variants = [], limit = 3 } = {}) {
    const max = Number.isInteger(Number(limit)) ? Math.max(0, Math.min(5, Number(limit))) : 3;
    if (!max) return [];
    const queryKey = titleKey(query), seen = new Set(), buckets = { latin: [], japanese: [], korean: [], other: [] };
    for (const value of [...displayTitles, ...variants]) {
      const term = String(value || '').trim().slice(0, 240), key = titleKey(term);
      if (key.length < 2 || key === queryKey || seen.has(key)) continue;
      seen.add(key);
      const language = /[\u3040-\u30ff\u3400-\u9fff]/u.test(term) ? 'japanese'
        : /[가-힣]/.test(term) ? 'korean'
        : /[a-z]/i.test(term) ? 'latin' : 'other';
      buckets[language].push(term);
    }
    const queryScript = /[가-힣]/.test(query) ? 'korean'
      : /[\u3040-\u30ff\u3400-\u9fff]/u.test(query) ? 'japanese' : 'latin';
    const priority = queryScript === 'korean' ? ['latin', 'japanese', 'korean', 'other']
      : queryScript === 'japanese' ? ['latin', 'korean', 'japanese', 'other']
        : ['japanese', 'korean', 'latin', 'other'];
    const result = [];
    while (result.length < max && priority.some(lang => buckets[lang].length)) {
      for (const lang of priority) {
        if (result.length >= max) break;
        if (buckets[lang].length) result.push(buckets[lang].shift());
      }
    }
    return result;
  }

  // Episode 0, specials and bonus releases are not regular episodes, even
  // if a supplier's detail API omitted its usual special flag.
  function excludedEpisode(episode) {
    if (!episode || episode.playable === false || episode.special === true
      || episode.isSpecial === true || episode.is_special === true
      || episode.isRecap === true || episode.is_recap === true) return true;
    if (episode.number != null && episode.number !== '' && Number(episode.number) === 0) return true;
    const category = String(episode.type || episode.kind || episode.category || '').trim();
    if (/^(?:special|sp|ova|oad|trailer|preview|recap|movie|film|특별편|총집편|극장판|予告|特別編)$/i.test(category)) return true;
    const name = String(episode.name || episode.title || '').trim();
    if (/^(?:(?:제|第)\s*|ep(?:isode)?\.?\s*#?\s*)?0(?=\s*(?:화|회|話|$|[-:]))/i.test(name)) return true;
    return /^(?:OVA|OAD|SP|PV|Trailer|Preview|Recap|특별편|총집편|극장판|予告|特別編)(?:\b|\s|\d|[-:：]|$)/i.test(name);
  }
  function episodeSegment(episode) {
    const raw = episode?.seasonNumber ?? episode?.season ?? episode?.cour ?? episode?.part ?? '';
    const segment = String(raw).normalize('NFKC').trim().toLowerCase();
    if (!segment) return '';
    const match = segment.match(/^(?:(?:season|cour|part|시즌|파트)\s*)?(\d{1,3})(?:\s*(?:기|期))?$/i);
    return match ? 'part:' + Number(match[1]) : segment.slice(0, 40);
  }
  function episodeTitleKeys(episode) {
    const values = [episode?.title, episode?.nativeTitle, episode?.title_japanese,
      episode?.title_native, episode?.episodeTitle, episode?.episode_title, episode?.name];
    const keys = new Set();
    for (const value of values) {
      if (typeof value !== 'string') continue;
      const raw = value.normalize('NFKC').trim();
      if (!raw || /^(?:(?:episode|ep)\.?\s*#?\s*)?(?:(?:제\s*|第\s*)?)\d{1,4}(?:\.\d+)?\s*(?:화|회|話)?$/i.test(raw)) continue;
      const descriptive = raw.replace(/^(?:(?:episode|ep)\.?\s*#?\s*)?(?:(?:제\s*|第\s*)?)\d{1,4}(?:\.\d+)?\s*(?:화|회|話)?(?:\s*[-:：.)]\s*|\s+)(.+)$/i, '$1');
      const key = titleKey(descriptive);
      if (key.length >= 2) keys.add(key);
    }
    return keys;
  }
  function episodeDateKey(episode) {
    const value = String(episode?.airedDate ?? episode?.aired_on ?? episode?.aired ?? '').trim();
    const match = value.match(/^(\d{4}-\d{2}-\d{2})(?:$|[T\s])/);
    return match ? match[1] : '';
  }
  function playableEpisodeNumber(episode) {
    if (excludedEpisode(episode)) return null;
    const numeric = Number(episode.number);
    if (episode.number != null && episode.number !== '' && Number.isInteger(numeric))
      return numeric > 0 && numeric < 10000 ? numeric : null;
    const label = String(episode.name || episode.title || '').trim();
    const match = label.match(/^(?:제\s*|第\s*)?(?:ep(?:isode)?\.?\s*#?\s*)?(\d{1,4})(?=\s*(?:화|회|話|$|[-:]))/i);
    return match && Number(match[1]) > 0 ? Number(match[1]) : null;
  }
  // Episode numbers are provider-local. A matching number alone cannot identify
  // the same video; require the same explicit season and number, an exact
  // descriptive episode title, or the same aired date. This also allows a
  // verified title/date to bridge season-local and cumulative numbering.
  function uniqueSameEpisode(episodes, reference, provider) {
    const number = playableEpisodeNumber(reference);
    if (!number || !PROVIDERS.includes(provider) || !Array.isArray(episodes)) return null;
    const segment = episodeSegment(reference);
    const referenceTitles = episodeTitleKeys(reference);
    const referenceDate = episodeDateKey(reference);
    const referenceDub = typeof reference.dub === 'boolean' ? reference.dub : null;
    if (referenceDub == null) return null;
    const matches = episodes.filter(item => {
      if (!item || excludedEpisode(item) || playableEpisodeNumber(item) == null
        || typeof item.dub !== 'boolean' || item.dub !== referenceDub
        || (item.provider && item.provider !== provider)) return false;
      const candidateSegment = episodeSegment(item);
      if (segment && candidateSegment && segment !== candidateSegment) return false;
      const sameSegment = Boolean(segment && candidateSegment === segment);
      const sameSeasonNumber = Boolean(sameSegment && playableEpisodeNumber(item) === number);
      const candidateTitles = episodeTitleKeys(item);
      const segmentsComparable = Boolean(segment) === Boolean(candidateSegment);
      const sameTitle = segmentsComparable
        && [...referenceTitles].some(title => candidateTitles.has(title));
      const candidateDate = episodeDateKey(item);
      const sameDate = Boolean(referenceDate && candidateDate && referenceDate === candidateDate);
      return sameSeasonNumber || sameTitle || sameDate;
    });
    return matches.length === 1 ? { ...matches[0], provider } : null;
  }

  function episodeMetrics(response) {
    if(!Array.isArray(response?.episodes) || response.unavailable)return null;
    const numbered=new Set();
    let unnumbered=0,latest=0;
    for(const episode of response.episodes.slice(0,5000)){
      if(excludedEpisode(episode))continue;
      const number=playableEpisodeNumber(episode);
      if(number){
        numbered.add(number);
        if(number>latest)latest=number;
      }else unnumbered++;
    }
    return {count:numbered.size+unnumbered,latest};
  }

  // Like the original Korean title index: timestamped, batched local writes,
  // bounded profile storage and conservative verified provider identities.
  const WORK_INDEX_KEY = 'lilacDinoPatch.workIndex.v1';
  function createWorkIndex(storage, { clock = () => Date.now(), maxWorks = 1800 } = {}) {
    // Allow 1,000 pre-indexed Re:Anime works while leaving capacity for
    // discoveries and cards from the other two integrated providers.
    // Work identities are retained until the bounded LRU evicts them.
    // The TTLs only determine when a new provider scan is permitted:
    // all matched = 30 days, searched but missing a provider = 7 days,
    // incomplete/failed scan = 3 days. Interactive query results use
    // shorter TTLs so users can still find newly added anime promptly.
    const DAY = 86400000;
    const verifiedTtl = DAY * 30, missingTtl = DAY * 7, errorTtl = DAY * 3;
    const searchTtl = 21600000, failedSearchTtl = 600000;
    const sourceKey = a => String(a?.mal_id ?? (a?.provider && a.id != null ? a.provider + ':' + a.id : ''));
    // Provider-specific IDs can overlap; never overwrite another source.
    const scopedKey = a => a.provider + ':' + sourceKey(a);
    const clean = a => typeof a === 'string' ? a.trim().slice(0, 240) : '';
    const namesOf = xs => [...new Set(xs.map(clean).filter(x => x.length > 1))].slice(0, 24);
    const korean = value => /[가-힣]/.test(String(value || '')) ? clean(value) : '';
    // Canonical titles belong to the WORK, never to one of its providers.
    // Source rows retain their original title fields for provider-specific APIs.
    const titleFields = saved => ({
      ko: korean(saved?.ko), en: clean(saved?.en), ja: clean(saved?.ja),
      koSource: ['official', 'provider', 'manual'].includes(saved?.koSource)
        && korean(saved?.ko) ? saved.koSource : '',
      koCheckedAt: Number(saved?.koCheckedAt) || 0,
      manual: saved?.manual === true && !!korean(saved?.ko)
    });
    const episodeFields = raw => {
      if (!raw || typeof raw !== 'object') return null;
      const safe = value => Number.isSafeInteger(Number(value)) && Number(value) >= 0
        ? Math.min(10000000000000, Number(value)) : 0;
      const state = ['ready','empty','error'].includes(raw.state) ? raw.state : '';
      if (!state) return null;
      return {
        state, count: Math.min(10000, safe(raw.count)),
        latest: Math.min(9999, safe(raw.latest)),
        checkedAt: safe(raw.checkedAt), attemptedAt: safe(raw.attemptedAt),
        newEpisodes: Math.min(9999, safe(raw.newEpisodes))
      };
    };
    const providerTitles = item => ({
      ko: korean(item?.displayTitle) || korean(item?.title),
      en: !korean(item?.title_english) && clean(item?.title_english)
        || (!korean(item?.title) && clean(item?.title)) || '',
      ja: clean(item?.title_japanese) || clean(item?.title_native) || ''
    });
    const compact = a => {
      if (!a || !WORK_INDEX_PROVIDERS.includes(a.provider) || !sourceKey(a)) return null;
      const o = {};
      for (const k of ['provider', 'id', 'mal_id', 'title', 'title_english', 'title_japanese',
        'title_native', 'title_romaji', 'romaji', 'displayTitle', 'url',
        'year', 'type', 'anilistId', 'malId', 'status']) {
        const v = a[k];
        if (typeof v === 'string' && v.length < 700 || typeof v === 'number' && Number.isFinite(v)) o[k] = v;
      }
      if (Array.isArray(a.synonyms)) o.synonyms = namesOf(a.synonyms);
      if (a.images && typeof a.images === 'object') {
        try { if (JSON.stringify(a.images).length < 1200) o.images = a.images; } catch {}
      }
      if (a.dinoEpisode) {
        const episode = episodeFields(a.dinoEpisode);
        if (episode) o.dinoEpisode = episode;
      }
      o.provider = a.provider;
      o.mal_id = sourceKey(a);
      return o;
    };
    let data = { version: 1, works: [], searches: [] };
    try {
      const raw = storage?.getItem(WORK_INDEX_KEY);
      if (raw && raw.length < 4000000) {
        const saved = JSON.parse(raw);
        if (saved?.version === 1 && Array.isArray(saved.works) && Array.isArray(saved.searches)) {
          data.works = saved.works.slice(0, maxWorks).filter(w => w && Array.isArray(w.sources))
            .map(w => ({ id: String(w.id || '').slice(0, 160), sources: w.sources.map(compact).filter(Boolean).slice(0, 8),
              names: namesOf(Array.isArray(w.names) ? w.names : []),
              titles: titleFields(w.titles),
              checkedAt: Number(w.checkedAt) || 0, attemptedAt: Number(w.attemptedAt) || 0,
              outcome: ['verified', 'missing', 'error'].includes(w.outcome) ? w.outcome : '',
              updatedAt: Number(w.updatedAt) || 0 }))
            .filter(w => w.sources.length);
          // Old v1 work caches stored titles only in provider rows + names.
          // Backfill a conservative Korean representative in memory; no
          // original display-title profile file is modified during migration.
          for (const row of data.works) {
            if (!row.titles.ko) {
              const provider = row.sources.map(providerTitles).find(t => t.ko);
              if (provider) row.titles = { ...row.titles, ko: provider.ko,
                koSource: 'provider', koCheckedAt: 0 };
            }
            if (!row.titles.en) row.titles.en = row.sources.map(providerTitles).find(t => t.en)?.en || '';
            if (!row.titles.ja) row.titles.ja = row.sources.map(providerTitles).find(t => t.ja)?.ja || '';
            row.names = namesOf([row.titles.ko, row.titles.en, row.titles.ja, ...row.names]);
          }
          data.searches = saved.searches.slice(-65).filter(s => s && typeof s.query === 'string'
            && Array.isArray(s.sourceIds) && Array.isArray(s.statuses));
        }
      }
    } catch { /* broken or unavailable cache never changes original user data */ }
    let dirty = false, timer = null, persistenceHook = null;
    const cloned = value => JSON.parse(JSON.stringify(value));
    const notify = (row, { manualReset = false } = {}) => {
      if (row && typeof persistenceHook === 'function') {
        try { persistenceHook({ ...cloned(row), dinoResetManual: manualReset }); }
        catch { /* optional SQLite is never required */ }
      }
    };
    const setPersistenceHook = hook => { persistenceHook = typeof hook === 'function' ? hook : null; };
    // Complete v1 snapshots are always kept in localStorage for fallback.
    // SQLite is an additive durable store for rows older than this hot cache.
    const exportRows = () => data.works.map(cloned);
    const flush = () => {
      if (!dirty) return true;
      data.works.sort((a, b) => b.updatedAt - a.updatedAt);
      data.works.length = Math.min(data.works.length, maxWorks);
      data.searches = data.searches.slice(-65);
      try {
        let encoded = JSON.stringify(data);
        // Keep UTF-16 profile storage well below Electron's usual quota;
        // LRU eviction is bounded and never touches original LilacAnime data.
        while (encoded.length > 1900000 && data.works.length > 1) {
          data.works.pop();
          encoded = JSON.stringify(data);
        }
        if (typeof storage?.setItem !== 'function') return false;
        storage.setItem(WORK_INDEX_KEY, encoded);
        dirty = false;
        return true;
      } catch {
        // A failed write must not advance the catalog cursor: otherwise the
        // next start would silently skip works that only lived in RAM.
        return false;
      }
    };
    const touch = () => {
      dirty = true;
      if (timer == null && typeof setTimeout === 'function')
        timer = setTimeout(() => { timer = null; flush(); }, 800);
    };
    const rowFor = anchor => {
      if (!anchor || !WORK_INDEX_PROVIDERS.includes(anchor.provider)) return null;
      const key = sourceKey(anchor);
      // Stored provider ID takes precedence over fuzzy title matching.
      // Essential after a user separates two look-alike seasons.
      return data.works.find(w => w.sources.some(s => s.provider === anchor.provider
        && sourceKey(s) === key)) ||
        data.works.find(w => w.sources.some(s => identityMatch(s, anchor))) || null;
    };
    const find = anchor => {
      const w = rowFor(anchor);
      if (!w) return null;
      const ref = { ...anchor, synonyms: [...(Array.isArray(anchor.synonyms) ? anchor.synonyms : []), ...w.names] };
      // Old v1 rows did not record scan outcome; recheck those after
      // seven days, while keeping their validated provider links.
      const ttl = w.outcome === 'verified' ? verifiedTtl
        : w.outcome === 'missing' ? missingTtl
        : w.outcome === 'error' ? errorTtl : missingTtl;
      const verifiedOrMissing = w.outcome === 'verified' || w.outcome === 'missing';
      const at = verifiedOrMissing ? w.checkedAt : (w.attemptedAt || w.checkedAt);
      return { sources: w.sources.filter(s => identityMatch(ref, s)), names: w.names.slice(),
        titles: { ...w.titles },
        checkedAt: w.checkedAt, attemptedAt: w.attemptedAt || 0,
        outcome: w.outcome || 'legacy',
        fresh: at > 0 && clock() - at < ttl };
    };
    const remember = (group, { checked = false, attempted = false, names = [], outcome = '' } = {}) => {
      const items = (group?.sourceItems || []).map(compact).filter(Boolean);
      if (!items.length) return;
      let row = rowFor(items[0]);
      if (!row) {
        row = { id: sourceKey(items[0]), sources: [], names: [],
          titles: titleFields(), checkedAt: 0, attemptedAt: 0,
          outcome: '', updatedAt: 0 };
        data.works.push(row);
      }
      row.names = namesOf([...row.names, ...names,
        ...items.flatMap(s => [s.title, s.title_english, s.title_japanese, s.displayTitle, ...(s.synonyms || [])])]);
      // Passive provider cards may seed missing common titles, but they
      // cannot override a title verified by Lilac's original resolver or
      // explicitly edited by the user.
      for (const item of items) {
        const candidate = providerTitles(item);
        if (!row.titles.ko && candidate.ko) {
          row.titles.ko = candidate.ko;
          row.titles.koSource = 'provider';
          row.titles.koCheckedAt = clock();
        }
        if (!row.titles.en && candidate.en) row.titles.en = candidate.en;
        if (!row.titles.ja && candidate.ja) row.titles.ja = candidate.ja;
      }
      if (row.titles.ko) row.names = namesOf([row.titles.ko, ...row.names]);
      const ref = { ...items[0], synonyms: [...(items[0].synonyms || []), ...row.names] };
      const merged = new Map(row.sources.filter(s => identityMatch(ref, s)).map(s => [scopedKey(s), s]));
      for (const s of items) if (identityMatch(ref, s)
        && !data.works.some(other => other !== row && other.sources.some(existing =>
          scopedKey(existing) === scopedKey(s))))
        merged.set(scopedKey(s), { ...merged.get(scopedKey(s)), ...s });
      row.sources = [...merged.values()];
      row.updatedAt = clock();
      const validatedOutcome = ['verified', 'missing', 'error'].includes(outcome)
        ? outcome : checked ? 'verified' : attempted ? 'error' : '';
      if (validatedOutcome) row.outcome = validatedOutcome;
      if (checked || validatedOutcome === 'verified' || validatedOutcome === 'missing') row.checkedAt = clock();
      if (attempted || checked || validatedOutcome) row.attemptedAt = clock();
      if (data.works.length > maxWorks) {
        data.works.sort((a, b) => b.updatedAt - a.updatedAt);
        data.works.length = maxWorks;
      }
      touch();
      notify(row);
    };

    const rememberTitles = (anchor, titles, { source = 'official' } = {}) => {
      if (!['official', 'provider', 'manual'].includes(source)) return false;
      let row = rowFor(anchor);
      // An original title result may arrive before its card is in the DB.
      if (!row && compact(anchor)) {
        remember({ sourceItems: [anchor] });
        row = rowFor(anchor);
      }
      if (!row) return false;
      const candidate = titleFields(titles);
      const ko = candidate.ko;
      let changed = false;
      if (source === 'manual') {
        // Empty titles are not a deletion command; don't lose the only
        // Korean title accidentally through an empty edit form.
        if (!ko) return false;
        if (row.titles.ko !== ko || !row.titles.manual) {
          row.titles.ko = ko;
          row.titles.koSource = 'manual';
          row.titles.manual = true;
          // Monotonic edits avoid equal-millisecond timestamps reviving a stale title.
          row.titles.koCheckedAt = Math.max(clock(), row.titles.koCheckedAt + 1);
          changed = true;
        }
      } else if (ko && !row.titles.manual
        && (source === 'official' || !row.titles.ko)) {
        if (row.titles.ko !== ko || row.titles.koSource !== source) {
          row.titles.ko = ko;
          row.titles.koSource = source;
          row.titles.koCheckedAt = clock();
          changed = true;
        }
      }
      for (const lang of ['en', 'ja']) {
        if (candidate[lang] && (source === 'official' || !row.titles[lang])
          && candidate[lang] !== row.titles[lang]) {
          row.titles[lang] = candidate[lang];
          changed = true;
        }
      }
      const combined = namesOf([row.titles.ko, row.titles.en, row.titles.ja, ...row.names]);
      if (combined.length !== row.names.length || combined.some((name, at) => name !== row.names[at])) {
        row.names = combined; changed = true;
      }
      if (changed) { row.updatedAt = clock(); touch(); notify(row); }
      return changed;
    };
    const resetManualKoreanTitle = anchor => {
      const row = rowFor(anchor);
      if (!row?.titles.manual) return false;
      // Reset to the most reliable observed Korean provider title; a later
      // original resolver pass may supersede this fallback.
      const fallback = row.sources.map(providerTitles).find(title => title.ko)?.ko || '';
      row.titles = { ...row.titles, ko: fallback,
        koSource: fallback ? 'provider' : '',
        koCheckedAt: Math.max(clock(), row.titles.koCheckedAt + 1), manual: false };
      if (fallback) row.names = namesOf([fallback, ...row.names]);
      row.updatedAt = clock(); touch(); notify(row, { manualReset: true });
      return true;
    };

    // Supplier-specific episode snapshots never affect canonical Korean titles,
    // provider matching freshness, or another supplier's episode count.
    const episodeState = item => {
      const row = rowFor(item);
      const source = row?.sources.find(entry => entry.provider === item?.provider
        && sourceKey(entry) === sourceKey(item));
      const value = episodeFields(source?.dinoEpisode);
      return value ? { ...value } : null;
    };
    const rememberEpisode = (item, facts = null) => {
      if (!compact(item)) return false;
      let row = rowFor(item);
      if (!row) {
        remember({sourceItems:[item]});
        row = rowFor(item);
      }
      const source = row?.sources.find(entry => entry.provider === item.provider
        && sourceKey(entry) === sourceKey(item));
      if (!source) return false;
      const old = episodeFields(source.dinoEpisode);
      const successful = facts && Number.isSafeInteger(facts.count) && facts.count >= 0
        && Number.isSafeInteger(facts.latest) && facts.latest >= 0;
      const time = clock();
      if (!successful && old?.attemptedAt && time < old.attemptedAt) return false;
      if (successful && old?.checkedAt && time < old.checkedAt) return false;
      const snapshot = successful ? {
        state: facts.count ? 'ready' : 'empty',
        count: Math.min(10000, facts.count),
        latest: Math.min(9999, facts.latest),
        checkedAt: time, attemptedAt: time,
        newEpisodes: old?.latest > 0 && facts.latest > old.latest
          ? Math.min(9999, facts.latest - old.latest) : 0
      } : {
        state: 'error', count: old?.count || 0, latest: old?.latest || 0,
        checkedAt: old?.checkedAt || 0, attemptedAt: time,
        newEpisodes: old?.newEpisodes || 0
      };
      source.dinoEpisode = snapshot;
      row.updatedAt = time;
      touch(); notify(row);
      return true;
    };

    // Opportunistically reuse entries already delivered to the original
    // renderer (season, airing, library, search or a catalog card). This
    // creates no IPC/network request and never marks an observed card as a
    // completed three-provider verification. Existing checksums, outcomes and
    // checkedAt timestamps survive re-rendering.
    const observe = (items, { limit = 24 } = {}) => {
      const max = Math.max(0, Math.min(36, Number(limit) || 0));
      const seen = new Set();
      let added = 0, updated = 0;
      for (const raw of Array.isArray(items) ? items : []) {
        if (added + updated >= max) break;
        const item = compact(raw);
        if (!item) continue;
        const key = item.provider + ':' + sourceKey(item);
        if (seen.has(key)) continue;
        seen.add(key);
        const row = rowFor(item);
        const old = row?.sources.find(source => source.provider === item.provider
          && sourceKey(source) === sourceKey(item));
        if (old) {
          // Title aliases discovered by the original display-title system may
          // arrive after the first card has already been rendered.
          const itemNames = namesOf([item.title, item.title_english,
            item.title_japanese, item.displayTitle, ...(item.synonyms || [])]);
          const statusChanged = typeof item.status === 'string'
            && item.status.trim() && item.status !== old.status;
          if (!itemNames.some(name => !row.names.includes(name)) && !statusChanged) continue;
          updated++;
        } else added++;
        remember({ sourceItems: [item] });
      }
      return { added, updated };
    };
    const rememberSearch = (query, result) => {
      const key = titleKey(query);
      if (!key || !Array.isArray(result?.items) || !Array.isArray(result?.statuses)) return;
      data.searches = data.searches.filter(s => s.query !== key);
      data.searches.push({ query: key, time: clock(), sourceIds: [...new Set(result.items.filter(item => item && PROVIDERS.includes(item.provider))
          .map(scopedKey))].slice(0, 450),
        titleVariantEvidence: normalizeTitleVariantEvidence(result.titleVariantEvidence),
        titleVariantsResolved: result.titleVariantsResolved === true,
        statuses: result.statuses.filter(s => s && PROVIDERS.includes(s.provider)).map(s => ({ provider: s.provider, state: s.state,
          attempts: s.attempts || 0, successes: s.successes || 0, failures: s.failures || 0,
          pages: s.pages || 0, pageLimitReached: !!s.pageLimitReached, resultCount: s.resultCount || 0 })) });
      touch();
    };
    const readSearch = query => {
      const row = data.searches.find(s => s.query === titleKey(query));
      if (!row || !Array.isArray(row.statuses) || !Array.isArray(row.sourceIds)) return null;
      // A legacy integrated snapshot may contain results/statuses from sources
      // no longer included in aggregation. Re-run it instead of rendering a
      // stale snapshot after the provider-set change.
      if (row.statuses.some(status => !status || !PROVIDERS.includes(status.provider))) return null;
      // Older snapshots may have only provider-local IDs even when their
      // status list was partially migrated. Never reinterpret a filtered
      // provider's cached ID as an integrated provider's colliding local ID.
      if (row.sourceIds.some(id => {
        const prefix = String(id || '').split(':', 1)[0];
        return OFFICIAL_SOURCES.includes(prefix) && !PROVIDERS.includes(prefix);
      })) return null;
      if (clock() - row.time > (row.statuses.every(s => s.state === 'ready') ? searchTtl : failedSearchTtl)) return null;
      // Old Korean result snapshots did not retain the proof for translated
      // provider queries. Re-run them once so valid foreign-title hits are not
      // silently lost after upgrading to the evidence-aware search path.
      if (/[가-힣]/u.test(String(query || '')) && row.titleVariantsResolved !== true) return null;
      const sources = data.works.flatMap(w => w.sources);
      const lookup = new Map(sources.map(s => [scopedKey(s), s]));
      // Existing v1 snapshots used unscoped IDs. Keep unambiguous legacy
      // entries readable, but re-search collisions instead of guessing.
      const legacy = new Map(), ambiguous = new Set();
      for (const item of sources) {
        const id = sourceKey(item);
        if (legacy.has(id) && scopedKey(legacy.get(id)) !== scopedKey(item)) ambiguous.add(id);
        else legacy.set(id, item);
      }
      const items = row.sourceIds.map(id => lookup.get(id)
        || (ambiguous.has(id) ? null : legacy.get(id)));
      return items.some(s => !s) ? null : {
        items, statuses: row.statuses, fromCache: true,
        titleVariantEvidence: normalizeTitleVariantEvidence(row.titleVariantEvidence),
        titleVariantsResolved: row.titleVariantsResolved === true
      };
    };
    const invalidate = anchor => {
      const row = rowFor(anchor);
      if (!row) return;
      row.checkedAt = 0;
      row.attemptedAt = 0;
      row.outcome = '';
      data.searches = data.searches.filter(s => !s.sourceIds.some(id => row.sources.some(item =>
        scopedKey(item) === id || sourceKey(item) === id)));
      touch();
      notify(row);
    };
    const clearSearchResults = () => {
      const cleared = data.searches.length;
      if (!cleared) return { cleared: 0, saved: true };
      data.searches = [];
      touch();
      return { cleared, saved: flush() };
    };
    // Recover older work rows from SQLite on a cache miss. Canonical titles
    // are merged conservatively; manual edits are never downgraded.
    const importRows = rows => {
      let added = 0, merged = 0;
      for (const raw of Array.isArray(rows) ? rows.slice(0, 300) : []) {
        if (!raw || !Array.isArray(raw.sources) || !raw.sources.length) continue;
        const sources = raw.sources.map(compact).filter(Boolean);
        if (!sources.length) continue;
        // SQLite's exact ownership wins over heuristic alias matching.
        let row = data.works.find(w => w.sources.some(s =>
          sources.some(next => scopedKey(s) === scopedKey(next)))) || null;
        if (!row) {
          row = {
            id: String(raw.id || sourceKey(sources[0])).slice(0,360),
            sources: [], names: [], titles: titleFields(),
            checkedAt: 0, attemptedAt: 0, outcome: '', updatedAt: 0
          };
          data.works.push(row);
          added++;
        } else merged++;
        const incomingTitle = titleFields(raw.titles);
        const localTitle = row.titles;
        const incomingManualNewer = incomingTitle.manual &&
          (!localTitle.manual || incomingTitle.koCheckedAt > localTitle.koCheckedAt);
        if (incomingManualNewer ||
          (!localTitle.manual && !incomingTitle.manual &&
            (incomingTitle.koSource === 'official' && localTitle.koSource !== 'official'
              || !localTitle.ko && !!incomingTitle.ko))) {
          row.titles.ko = incomingTitle.ko;
          row.titles.koSource = incomingTitle.koSource;
          row.titles.koCheckedAt = incomingTitle.koCheckedAt;
          row.titles.manual = incomingTitle.manual;
        }
        if (!row.titles.en) row.titles.en = incomingTitle.en;
        if (!row.titles.ja) row.titles.ja = incomingTitle.ja;
        row.names = namesOf([row.titles.ko, row.titles.en, row.titles.ja,
          ...row.names, ...(Array.isArray(raw.names) ? raw.names : [])]);
        const reference = { ...sources[0], synonyms: row.names };
        const known = new Map(row.sources.map(s => [scopedKey(s), s]));
        for (const source of sources) {
          if (!identityMatch(reference, source)) continue;
          const existing = known.get(scopedKey(source));
          if (!existing) known.set(scopedKey(source), source);
          else {
            const incoming = episodeFields(source.dinoEpisode);
            const previous = episodeFields(existing.dinoEpisode);
            if (incoming && (!previous || incoming.attemptedAt > previous.attemptedAt
              || incoming.attemptedAt === previous.attemptedAt && incoming.checkedAt > previous.checkedAt))
              existing.dinoEpisode = incoming;
          }
        }
        row.sources = [...known.values()].slice(0,8);
        const storedCheck = Number(raw.checkedAt) || 0;
        if (storedCheck > row.checkedAt) {
          row.checkedAt = storedCheck;
          row.outcome = ['verified','missing','error'].includes(raw.outcome) ? raw.outcome : '';
        }
        row.attemptedAt = Math.max(row.attemptedAt, Number(raw.attemptedAt)||0);
        row.updatedAt = Math.max(row.updatedAt, Number(raw.updatedAt)||0);
      }
      if (added || merged) {
        data.works.sort((a,b)=>b.updatedAt-a.updatedAt);
        data.works.length = Math.min(data.works.length,maxWorks);
        touch();
      }
      return {added,merged};
    };
    // A stored source in another work is never silently merged into this one.
    const separateWorks = (anchor, candidate) => {
      const owned = item => data.works.find(w => w.sources.some(s =>
        s.provider === item?.provider && sourceKey(s) === sourceKey(item)));
      const a=owned(anchor),b=owned(candidate);
      return !!a && !!b && a!==b;
    };
    // Database repairs return full affected works. Replace, don't heuristically
    // merge: the owner chosen by the user is authoritative.
    const replaceRows = (rows, affected = [], { persist = true } = {}) => {
      if (!Array.isArray(rows) || !rows.length) return false;
      const incoming=rows.filter(row=>row&&Array.isArray(row.sources)&&row.sources.length);
      const keys=new Set([...affected,...incoming.flatMap(row=>row.sources)].filter(Boolean)
        .map(source=>source.provider+':'+sourceKey(source)));
      // A legacy row can include two now-separated works. Keep any suppliers
      // absent from the authoritative SQLite response as independent entries.
      data.works=data.works.flatMap(row=>{
        const remaining=row.sources.filter(source=>!keys.has(scopedKey(source)));
        if(remaining.length===row.sources.length)return [row];
        if(!remaining.length)return [];
        const guessed=remaining.map(providerTitles).find(title=>title.ko);
        const titles=titleFields({ko:guessed?.ko,en:remaining.map(providerTitles).find(t=>t.en)?.en,
          ja:remaining.map(providerTitles).find(t=>t.ja)?.ja,koSource:guessed?'provider':''});
        return [{...row,id:sourceKey(remaining[0]),sources:remaining,
          titles,names:namesOf(remaining.flatMap(s=>[s.title,s.title_english,s.displayTitle])),
          checkedAt:0,attemptedAt:0,outcome:'',updatedAt:clock()}];
      });
      for (const raw of incoming) {
        const sources=raw.sources.map(compact).filter(Boolean);
        if (!sources.length)continue;
        data.works.push({
          id:String(raw.id||sourceKey(sources[0])).slice(0,360),
          sources,names:namesOf(Array.isArray(raw.names)?raw.names:[]),
          titles:titleFields(raw.titles),checkedAt:Number(raw.checkedAt)||0,
          attemptedAt:Number(raw.attemptedAt)||0,
          outcome:['verified','missing','error'].includes(raw.outcome)?raw.outcome:'',
          updatedAt:Number(raw.updatedAt)||clock()
        });
      }
      data.works.sort((a,b)=>b.updatedAt-a.updatedAt);
      data.works.length=Math.min(data.works.length,maxWorks);
      data.searches=[];touch();
      // Startup hydration must not immediately rewrite the original v1
      // snapshot. The ordinary delayed flush keeps the cache consistent.
      return persist?flush():true;
    };
    return { find, remember, rememberTitles, resetManualKoreanTitle, observe,
      separateWorks, replaceRows,
      episodeState, rememberEpisode,
      rememberSearch, readSearch, invalidate, clearSearchResults, flush, exportRows, importRows,
      setPersistenceHook,
      stats: () => ({
        works: data.works.length, searches: data.searches.length,
        providers: Object.fromEntries(PROVIDERS.map(provider => [
          provider, data.works.reduce((sum, work) =>
            sum + Number(work.sources.some(item => item.provider === provider)), 0)
        ]))
      }) };
  }


  // Diagnostics are based on status counts only. They never include searched
  // titles, local paths, stream addresses, or remote error bodies.
  function diagnoseProviderStatuses(statuses = []) {
    const rows = Array.isArray(statuses) ? statuses.filter(row => PROVIDERS.includes(row?.provider)) : [];
    const failed = rows.filter(row => row.state === 'failed' || row.state === 'partial').length;
    const limited = rows.filter(row => row.pageLimitReached).length;
    const empty = rows.filter(row => row.state === 'ready' && row.resultCount === 0).length;
    if (failed) return { category: 'provider-error', severity: 'warning',
      message: '일부 공급원이 응답하지 않았습니다. 네트워크 연결을 확인하고 해당 공급원에서만 재검색하세요.',
      count: failed };
    if (limited) return { category: 'page-limit', severity: 'info',
      message: '일부 공급원에 추가 페이지가 있습니다. 공급원별 상세 검색으로 결과를 확인하세요.',
      count: limited };
    if (rows.length && empty === rows.length) return { category: 'no-results', severity: 'info',
      message: '모든 공급원에서 결과를 찾지 못했습니다. 원어 제목 또는 다른 표기를 시도하세요.',
      count: empty };
    return { category: 'ok', severity: 'none', message: '', count: 0 };
  }

  // Observe official seasonal cards only; never crawl providers, fetch links,
  // or infer a release date from a year alone. Untrusted/partial dates are
  // excluded to avoid inaccurate "new anime" notifications.
  function preciseReleaseTime(item) {
    for (const raw of [item?.startDate, item?.started_on, item?.aired]) {
      let y, m, d;
      if (raw && typeof raw === 'object') {
        y = Number(raw.year); m = Number(raw.month); d = Number(raw.day);
      } else {
        const match = String(raw || '').match(/(^|[^0-9])((?:19|20)\d{2})-(\d{2})-(\d{2})(?=$|[^0-9])/);
        if (!match) continue;
        y = Number(match[2]); m = Number(match[3]); d = Number(match[4]);
      }
      if (!Number.isInteger(y) || !Number.isInteger(m) || !Number.isInteger(d)
        || y < 1990 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) continue;
      const time = Date.UTC(y, m - 1, d);
      const check = new Date(time);
      if (check.getUTCFullYear() === y && check.getUTCMonth() === m - 1
        && check.getUTCDate() === d) return time;
    }
    return null;
  }

  function createSeasonDetector(storage, { clock = Date.now } = {}) {
    const key = 'lilacDinoPatch.newSeasonObserved.v1';
    let state = { version: 1, seen: [], recent: [] };
    try {
      const saved = JSON.parse(storage?.getItem(key) || 'null');
      if (saved?.version === 1 && Array.isArray(saved.seen) && Array.isArray(saved.recent)) {
        state = { version: 1,
          seen: saved.seen.filter(v => typeof v === 'string' && v.length <= 170).slice(-300),
          recent: saved.recent.filter(v => v && PROVIDERS.includes(v.provider)
            && typeof v.sourceId === 'string' && v.sourceId.length <= 150
            && Number.isFinite(v.startedAt)).slice(-80) };
      }
    } catch { /* A broken auxiliary tracker must not affect the official cache. */ }
    function observe(items) {
      const now = Number(clock());
      if (!Number.isFinite(now)) return [];
      const known = new Set(state.seen);
      const fresh = [];
      for (const item of Array.isArray(items) ? items.slice(0, 80) : []) {
        if (!PROVIDERS.includes(item?.provider)) continue;
        const source = String(item.mal_id ?? item.id ?? '').trim();
        const date = preciseReleaseTime(item);
        if (!source || source.length > 150 || date == null || date > now || now - date > 90 * 86400000) continue;
        const identity = item.provider + ':' + source;
        if (known.has(identity)) continue;
        known.add(identity);
        state.seen.push(identity);
        const record = { provider: item.provider, sourceId: source, startedAt: date };
        fresh.push(record);
        state.recent.push(record);
      }
      if (fresh.length) {
        state.seen = state.seen.slice(-300);
        state.recent = state.recent.slice(-80);
        try { storage?.setItem(key, JSON.stringify(state)); } catch { /* optional local-only metadata */ }
      }
      return fresh;
    }
    return { observe, summary: () => {
      const now = Number(clock());
      const current = Number.isFinite(now) ? state.recent.filter(row =>
        row.startedAt <= now && now - row.startedAt <= 90 * 86400000) : [];
      return { count: current.length,
        recent: current.slice(-8).map(row => ({ ...row })) };
    } };
  }

  const SEARCH_AUTOCOMPLETE_HISTORY_KEY = 'lilacDinoPatch.recentSearches';
  function autocompleteTitleValues(item = {}) {
    const nested = item.title && typeof item.title === 'object' ? Object.values(item.title) : [];
    const synonyms = Array.isArray(item.synonyms) ? item.synonyms
      : typeof item.synonyms === 'string' ? item.synonyms.split(/[,|/]/) : [];
    return [...KOREAN_TITLE_FIELDS.map(field => item?.[field]), item?.displayTitle,
      typeof item?.title === 'string' ? item.title : '', ...nested,
      item?.title_english, item?.title_japanese, item?.title_native, item?.title_original,
      item?.title_romaji, item?.romaji, item?.originalTitle, item?.original_title, ...synonyms]
      .filter(value => typeof value === 'string' && value.trim())
      .map(value => value.trim());
  }

  function normalizeSearchAutocompleteHistory(values) {
    const seen = new Set(), output = [];
    for (const value of Array.isArray(values) ? values : []) {
      if (typeof value !== 'string') continue;
      const label = value.trim().slice(0, 200), key = titleKey(label);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      output.push(label);
      if (output.length === 10) break;
    }
    return output;
  }

  function searchAutocompleteRows(query, candidates = [], recentSearches = [], limit = 6) {
    const maxRows = Math.max(1, Math.min(10, Math.floor(Number(limit) || 6)));
    const label = String(query || '').trim().slice(0, 200), needle = titleKey(label);
    const kanaNeedle = kanaScriptSearchKey(label), initialNeedle = initialQueryKey(label);
    const history = normalizeSearchAutocompleteHistory(recentSearches);
    const recent = history.filter(value => !needle || titleKey(value).includes(needle)
      || kanaScriptSearchKey(value).includes(kanaNeedle)).slice(0, maxRows)
      .map(value => ({ type: 'recent', label: value, query: value }));
    if (!needle) return { recent, anime: [] };

    const anime = [], seen = new Set();
    let scanned = 0;
    for (const item of Array.isArray(candidates) ? candidates : []) {
      if (++scanned > 1200) break;
      if (!item || typeof item !== 'object') continue;
      const titles = autocompleteTitleValues(item);
      if (!titles.length) continue;
      const titleKeys = [...new Set([...aliases(item), ...titles.map(titleKey), ...titles.map(kanaScriptSearchKey)].filter(Boolean))];
      const initials = initialNeedle ? titles.map(value => Array.from(value.normalize('NFKC'))
        .map(initialFor).filter(Boolean).join('')) : [];
      let rank = titleKeys.some(value => value.startsWith(needle) || kanaNeedle && value.startsWith(kanaNeedle)) ? 0 : -1;
      if (rank < 0 && titleKeys.some(value => value.includes(needle) || kanaNeedle && value.includes(kanaNeedle))) rank = 1;
      if (rank < 0 && initialNeedle && initials.some(value => value.includes(initialNeedle))) rank = 2;
      if (rank < 0 && titleKeys.some(value => editDistanceAtMostOneInSubstring(needle, value))) rank = 3;
      if (rank < 0) continue;
      const title = koreanDisplayTitle(item) || titles[0];
      const identity = item.mal_id != null ? `${item.provider || item.source || 'work'}:${item.mal_id}`
        : item.id != null ? `${item.provider || item.source || 'local'}:${item.id}` : titleKey(title);
      if (!title || seen.has(identity)) continue;
      seen.add(identity);
      const detail = [year(item), item.type || item.format].filter(Boolean).join(' · ');
      anime.push({ type: 'anime', label: title, query: title, detail, rank, order: scanned });
    }
    anime.sort((left, right) => left.rank - right.rank || left.order - right.order);
    return { recent, anime: anime.slice(0, maxRows).map(({ rank: _rank, order: _order, ...item }) => item) };
  }

  function installSearchAutocomplete({ document: doc = root?.document, storage, getCandidates = () => [], search } = {}) {
    if (!doc || typeof search !== 'function' || typeof doc.querySelectorAll !== 'function') return null;
    const controls = [...doc.querySelectorAll('#globalSearch, #pageSearch')].flatMap(input => {
      const popup = input.parentElement?.querySelector?.('[data-dino-search-suggestions]');
      const list = popup?.querySelector?.('[data-dino-search-suggestion-list]');
      return popup && list ? [{ input, popup, list, activeIndex: -1, composing: false, lastCompositionValue: null }] : [];
    });
    if (!controls.length) return null;
    let recentSearches = [];
    try { recentSearches = normalizeSearchAutocompleteHistory(storage?.get?.(SEARCH_AUTOCOMPLETE_HISTORY_KEY)); } catch { /* optional local-only history */ }

    const close = control => {
      control.popup.classList.add('hidden');
      control.input.setAttribute('aria-expanded', 'false');
      control.input.removeAttribute('aria-activedescendant');
      control.activeIndex = -1;
    };
    const closeAll = () => controls.forEach(close);
    const render = control => {
      let candidates = [];
      try { candidates = getCandidates(); } catch { /* suggestions remain optional */ }
      const rows = searchAutocompleteRows(control.input.value, candidates, recentSearches);
      control.list.replaceChildren();
      control.activeIndex = -1;
      control.input.removeAttribute('aria-activedescendant');
      let optionIndex = 0;
      const addGroup = (heading, items) => {
        if (!items.length) return;
        const groupLabel = doc.createElement('div');
        groupLabel.className = 'dino-search-suggestion-heading';
        groupLabel.setAttribute('role', 'presentation');
        groupLabel.textContent = heading;
        control.list.append(groupLabel);
        for (const item of items) {
          const option = doc.createElement('button');
          option.type = 'button';
          option.className = 'dino-search-suggestion-option';
          option.id = `${control.input.id}-dino-suggestion-${optionIndex}`;
          option.dataset.searchQuery = item.query;
          option.dataset.suggestionIndex = String(optionIndex);
          option.setAttribute('role', 'option');
          option.setAttribute('aria-selected', 'false');
          const title = doc.createElement('span');
          title.className = 'dino-search-suggestion-title';
          title.textContent = item.label;
          option.append(title);
          if (item.detail) {
            const detail = doc.createElement('small');
            detail.textContent = item.detail;
            option.append(detail);
          }
          control.list.append(option);
          optionIndex++;
        }
      };
      addGroup('최근 검색', rows.recent);
      addGroup('작품', rows.anime);
      const clearHistory = control.popup.querySelector('[data-dino-clear-search-history]');
      if (clearHistory) clearHistory.hidden = recentSearches.length === 0;
      control.popup.classList.toggle('hidden', optionIndex === 0);
      control.input.setAttribute('aria-expanded', String(optionIndex > 0));
    };
    const setActive = (control, index) => {
      const options = [...control.list.querySelectorAll('[role="option"]')];
      if (!options.length) return;
      control.activeIndex = Math.max(0, Math.min(options.length - 1, index));
      options.forEach((option, optionIndex) => option.setAttribute('aria-selected', String(optionIndex === control.activeIndex)));
      control.input.setAttribute('aria-activedescendant', options[control.activeIndex].id);
      options[control.activeIndex].scrollIntoView?.({ block: 'nearest' });
    };
    const persistHistory = () => { try { storage?.set?.(SEARCH_AUTOCOMPLETE_HISTORY_KEY, recentSearches); } catch { /* local-only convenience */ } };
    const runSearch = value => {
      const query = String(value || '').trim();
      if (!query) return undefined;
      const key = titleKey(query), historyLabel = query.slice(0, 200);
      recentSearches = normalizeSearchAutocompleteHistory([historyLabel,
        ...recentSearches.filter(entry => titleKey(entry) !== key)]);
      persistHistory();
      for (const control of controls) control.input.value = query;
      closeAll();
      return search(query);
    };

    for (const control of controls) {
      control.input.setAttribute('role', 'combobox');
      control.input.setAttribute('aria-autocomplete', 'list');
      control.input.setAttribute('aria-controls', control.list.id);
      control.input.setAttribute('aria-expanded', 'false');
      control.input.setAttribute('autocomplete', 'off');
      control.input.parentElement?.classList?.add('dino-search-host');
      control.input.addEventListener('focus', () => { if (!control.composing) render(control); });
      control.input.addEventListener('compositionstart', () => {
        control.composing = true;
        close(control);
      });
      control.input.addEventListener('compositionend', () => {
        control.composing = false;
        control.lastCompositionValue = control.input.value;
        render(control);
      });
      control.input.addEventListener('input', event => {
        if (control.composing || event.isComposing) return;
        const completedValue = control.lastCompositionValue;
        control.lastCompositionValue = null;
        if (completedValue !== null && completedValue === control.input.value) return;
        render(control);
      });
      control.input.onkeydown = event => {
        if (control.composing || event.isComposing || event.keyCode === 229) return;
        const options = [...control.list.querySelectorAll('[role="option"]')];
        const open = !control.popup.classList.contains('hidden');
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          if (!open) render(control);
          const count = control.list.querySelectorAll('[role="option"]').length;
          if (!count) return;
          event.preventDefault();
          const current = control.activeIndex;
          setActive(control, current < 0 ? (event.key === 'ArrowDown' ? 0 : count - 1)
            : current + (event.key === 'ArrowDown' ? 1 : -1));
          return;
        }
        if (event.key === 'Escape' && open) {
          event.preventDefault();
          close(control);
          return;
        }
        if (event.key === 'Enter') {
          event.preventDefault();
          const selected = options.find(option => Number(option.dataset.suggestionIndex) === control.activeIndex);
          runSearch(selected?.dataset.searchQuery || control.input.value);
        }
      };
      control.popup.addEventListener('pointerdown', event => {
        if (event.target.closest?.('[role="option"], [data-dino-clear-search-history]')) event.preventDefault();
      });
      control.popup.addEventListener('click', event => {
        const option = event.target.closest?.('[role="option"]');
        if (option) { runSearch(option.dataset.searchQuery); return; }
        if (event.target.closest?.('[data-dino-clear-search-history]')) {
          recentSearches = [];
          persistHistory();
          controls.forEach(render);
        }
      });
    }
    doc.addEventListener('pointerdown', event => {
      for (const control of controls) if (!control.popup.parentElement.contains(event.target)) close(control);
    });
    return { search: runSearch, refresh: () => controls.forEach(render), close: closeAll,
      recentSearches: () => recentSearches.slice() };
  }

  const api = {
    PROVIDERS,
    WORK_INDEX_PROVIDERS,
    playableEpisodeNumber,
    episodeMetrics,
    WORK_INDEX_KEY,
    createWorkIndex,
    OFFICIAL_SOURCES,
    SOURCE_MODE_KEY,
    SOURCE_MIGRATION_KEY,
    initializeSourceSettings,
    readSourceSettings,
    saveSourceSelection,
    officialSourceForState,
    groupResults,
    rankGroups,
    filterGroups,
    chooseSource,
    searchProviders,
    mergeSearchResults,
    mergeProviderRetryResults,
    diagnoseProviderStatuses,
    createSeasonDetector,
    preciseReleaseTime,
    aliases,
    year,
    part,
    format,
    metadataCompatible,
    identityMatch,
    providersNeedingTitleVariants,
    itemSearchMatch,
    isKoreanInitialQuery: value => Boolean(initialQueryKey(value)),
    providerConnectionDiagnostics,
    providerFailureSummary,
    identityDifference,
    titleVariantTerms,
    sourceTitleVariantEvidence,
    episodeSegment,
    excludedEpisode,
    uniqueSameEpisode,
    searchAutocompleteRows,
    installSearchAutocomplete
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.LilacIntegratedSearch = api;
})(typeof window !== 'undefined' ? window : globalThis);
