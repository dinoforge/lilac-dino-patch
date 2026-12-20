'use strict';

(function attachDetailPlaybackInfo(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.LilacDetailPlaybackInfo = api;
})(typeof globalThis === 'object' ? globalThis : this, function createDetailPlaybackInfo() {
  function value(value) {
    return value == null ? '' : String(value).trim();
  }

  function numberOf(episode) {
    const direct = Number(episode?.number);
    if (Number.isFinite(direct) && direct > 0) return direct;
    const match = String(episode?.name || '').match(/\d+(?:\.\d+)?/);
    return match ? Number(match[0]) : 0;
  }

  function sameWork(anime, item) {
    const saved = item?.anime;
    if (!anime?.provider || anime.provider !== (saved?.provider || item?.episode?.provider)) return false;
    if (anime.id == null || saved?.id == null || String(anime.id) !== String(saved.id)) return false;
    for (const field of ['year', 'season', 'type']) {
      const current = value(anime[field]), prior = value(saved[field]);
      if (current && prior && current.toLocaleLowerCase() !== prior.toLocaleLowerCase()) return false;
    }
    return true;
  }

  function sameEpisode(episode, savedEpisode) {
    if (!episode || !savedEpisode) return false;
    const currentProvider = value(episode.provider), savedProvider = value(savedEpisode.provider);
    if (!currentProvider || !savedProvider || currentProvider !== savedProvider) return false;
    const currentRef = value(episode.url || episode.token || episode.id);
    const savedRef = value(savedEpisode.url || savedEpisode.token || savedEpisode.id);
    if (currentRef && savedRef) return currentRef === savedRef;
    const currentNumber = numberOf(episode), savedNumber = numberOf(savedEpisode);
    return Boolean(currentNumber && savedNumber && currentNumber === savedNumber && Boolean(episode.dub) === Boolean(savedEpisode.dub));
  }

  function externalId(item, names) {
    for (const name of names) {
      const candidate = value(item?.[name]);
      if (/^\d{1,12}$/.test(candidate) && Number(candidate) > 0) return String(Number(candidate));
    }
    return '';
  }

  function sameCrossProviderWork(sourceAnime, targetAnime) {
    if (!sourceAnime?.provider || !targetAnime?.provider || sourceAnime.provider === targetAnime.provider) return false;
    const sourceIds = {
      anilist: externalId(sourceAnime, ['anilistId', 'anilist_id']),
      mal: externalId(sourceAnime, ['malId', 'mal_id_external'])
    };
    const targetIds = {
      anilist: externalId(targetAnime, ['anilistId', 'anilist_id']),
      mal: externalId(targetAnime, ['malId', 'mal_id_external'])
    };
    const shared = ['anilist', 'mal'].some(key => sourceIds[key] && targetIds[key] && sourceIds[key] === targetIds[key]);
    if (!shared) return false;
    if (['anilist', 'mal'].some(key => sourceIds[key] && targetIds[key] && sourceIds[key] !== targetIds[key])) return false;
    for (const field of ['year', 'season', 'type']) {
      const current = value(sourceAnime[field]), target = value(targetAnime[field]);
      if (current && target && current.toLocaleLowerCase() !== target.toLocaleLowerCase()) return false;
    }
    return true;
  }

  function episodeSegment(episode) {
    const raw = episode?.seasonNumber ?? episode?.season ?? episode?.cour ?? episode?.part;
    if (raw == null || raw === '') return '';
    return value(raw).normalize('NFKC').toLocaleLowerCase().replace(/[\s\p{P}\p{S}]+/gu, '');
  }

  function sameCrossProviderEpisode(sourceEpisode, targetEpisode, sourceProvider, targetProvider) {
    if (!sourceEpisode || !targetEpisode || !sourceProvider || !targetProvider || sourceProvider === targetProvider) return false;
    if (sourceEpisode.provider && sourceEpisode.provider !== sourceProvider) return false;
    if (targetEpisode.provider && targetEpisode.provider !== targetProvider) return false;
    const special = episode => episode.playable === false || episode.special === true || episode.isSpecial === true
      || episode.is_special === true || episode.isRecap === true || episode.is_recap === true
      || /^(?:special|sp|ova|oad|movie|film|trailer|preview|recap)$/i.test(value(episode.type || episode.kind || episode.category))
      || /^(?:ova|oad|sp|special|movie|film|trailer|preview|recap|특별편|총집편|극장판|予告|特別編)(?:\b|\s|\d|[-:：]|$)/i.test(value(episode.name || episode.title));
    if (special(sourceEpisode) || special(targetEpisode)) return false;
    const sourceNumber = numberOf(sourceEpisode), targetNumber = numberOf(targetEpisode);
    if (!sourceNumber || sourceNumber !== targetNumber || Boolean(sourceEpisode.dub) !== Boolean(targetEpisode.dub)) return false;
    const sourceSegment = episodeSegment(sourceEpisode), targetSegment = episodeSegment(targetEpisode);
    if (Boolean(sourceSegment) !== Boolean(targetSegment) || sourceSegment !== targetSegment) return false;
    return true;
  }

  function transferContext(context) {
    if (!context?.anime || !context?.episode) return null;
    const anime = context.anime, episode = context.episode;
    return {
      anime: {
        provider: anime.provider, id: anime.id,
        anilistId: anime.anilistId, anilist_id: anime.anilist_id,
        malId: anime.malId, mal_id_external: anime.mal_id_external,
        year: anime.year, season: anime.season, type: anime.type
      },
      episode: {
        provider: episode.provider, id: episode.id, url: episode.url, token: episode.token,
        number: episode.number, name: episode.name, dub: episode.dub,
        seasonNumber: episode.seasonNumber, season: episode.season, cour: episode.cour, part: episode.part,
        playable: episode.playable, special: episode.special, isSpecial: episode.isSpecial,
        is_special: episode.is_special, isRecap: episode.isRecap, is_recap: episode.is_recap,
        type: episode.type, kind: episode.kind, category: episode.category
      }
    };
  }

  function sameTransferEpisode(source, target) {
    if (!source?.anime || !source?.episode || !target?.anime || !target?.episode) return false;
    if (source.anime.provider === target.anime.provider) {
      return sameWork(source.anime, { anime: target.anime, episode: target.episode })
        && sameEpisode(source.episode, target.episode);
    }
    return sameCrossProviderWork(source.anime, target.anime)
      && sameCrossProviderEpisode(source.episode, target.episode, source.anime.provider, target.anime.provider);
  }

  function providerResumeTransfer(sourceContext, targetContext, positionSeconds, sourceDurationSeconds) {
    const sourceAnime = sourceContext?.anime, targetAnime = targetContext?.anime;
    const sourceEpisode = sourceContext?.episode, targetEpisode = targetContext?.episode;
    const position = Number(positionSeconds), duration = Number(sourceDurationSeconds);
    if (!sameCrossProviderWork(sourceAnime, targetAnime)
      || !sameCrossProviderEpisode(sourceEpisode, targetEpisode, sourceAnime.provider, targetAnime.provider)
      || !Number.isFinite(position) || position <= 0
      || !Number.isFinite(duration) || duration <= position + 30) return null;
    const progress = position / duration * 100;
    if (!Number.isFinite(progress) || progress <= 0 || progress >= 100) return null;
    const source = transferContext(sourceContext), target = transferContext(targetContext);
    if (!source || !target) return null;
    return { positionSeconds: Math.floor(position), progress, sourceDurationSeconds: Math.floor(duration), source, target };
  }

  function retargetProviderResumeTransfer(transfer, currentContext, targetContext) {
    const current = transferContext(currentContext), target = transferContext(targetContext);
    if (!transfer || !current || !target || !sameTransferEpisode(transfer.target, current)
      || !sameTransferEpisode(transfer.source, target)) return null;
    const position = Number(transfer.positionSeconds), progress = Number(transfer.progress);
    const duration = Number(transfer.sourceDurationSeconds);
    if (!Number.isFinite(position) || position <= 0 || !Number.isFinite(progress) || progress <= 0 || progress >= 100
      || !Number.isFinite(duration) || duration <= position + 30) return null;
    return { ...transfer, target };
  }

  function episodeLabel(episode) {
    const number = numberOf(episode);
    return number > 0 ? `${number}화` : value(episode?.name);
  }

  function summarize(anime, detail, history, attempts = []) {
    if (!anime) return null;
    const response = Array.isArray(detail) ? { episodes: detail } : (detail || {});
    const episodes = Array.isArray(response.episodes) ? response.episodes : null;
    const result = {
      lookupStatus: response.error ? 'failed' : episodes ? 'loaded' : 'unqueried',
      episodeCount: episodes?.length ?? null,
      latestEpisodeNumber: null,
      resolution: '',
      format: '',
      qualityEpisode: null,
      resume: null,
      playbackStatus: episodes?.length ? 'unchecked' : 'none',
      playbackEpisode: null
    };
    if (!episodes) return result;
    result.latestEpisodeNumber = episodes.reduce((latest, episode) => Math.max(latest, numberOf(episode)), 0) || null;
    if (!episodes.length) return result;

    const records = (Array.isArray(history) ? history : [])
      .filter(item => sameWork(anime, item))
      .sort((a, b) => (Number(b.updated) || 0) - (Number(a.updated) || 0));

    for (const item of records) {
      const episode = episodes.find(candidate => candidate.playable !== false && sameEpisode(candidate, item.episode));
      if (!episode) continue;

      const progress = Math.max(0, Math.min(100, Number(item.progress) || 0));
      const episodeNumber = numberOf(episode);
      if (!result.resume && episodeNumber > 0 && progress > 0 && progress < 100) {
        const positionSeconds = Number(item.positionSeconds);
        result.resume = {
          episode: episodeNumber,
          positionSeconds: Number.isFinite(positionSeconds) && positionSeconds > 0 ? Math.floor(positionSeconds) : null,
          progress
        };
      }

      const info = item.playbackInfo;
      if (!result.qualityEpisode && info && info.provider === anime.provider && String(info.sourceId || '') === String(anime.id)) {
        const width = Number(info.width), height = Number(info.height);
        if (Number.isFinite(width) && width > 0 && Number.isFinite(height) && height > 0) result.resolution = `${height}p`;
        if (info.format === 'HLS' || info.format === 'MP4') result.format = info.format;
        if (result.resolution || result.format) result.qualityEpisode = { number: episodeNumber || null, name: value(episode.name) };
      }
    }

    const statusEntries = [
      ...records.map(item => ({ anime: item.anime, episode: item.episode, status: item.playbackStatus, updated: item.updated })),
      ...(Array.isArray(attempts) ? attempts : [])
    ].filter(item => ['checking', 'confirmed', 'failed', 'restricted', 'unverified'].includes(item.status))
      .filter(item => sameWork(anime, { anime: item.anime, episode: item.episode })
        && episodes.some(candidate => candidate.playable !== false && sameEpisode(candidate, item.episode)))
      .sort((a, b) => (Number(b.updated) || 0) - (Number(a.updated) || 0));
    if (statusEntries.length) {
      const current = statusEntries[0];
      result.playbackStatus = current.status === 'unverified' ? 'unchecked' : current.status;
      result.playbackEpisode = episodeLabel(current.episode);
    }
    return result;
  }

  function formatPosition(seconds) {
    if (seconds == null || seconds === '') return '';
    const value = Number(seconds);
    if (!Number.isFinite(value) || value < 0) return '';
    const total = Math.floor(value), minutes = Math.floor(total / 60), remainder = total % 60;
    return `${minutes}:${String(remainder).padStart(2, '0')}`;
  }

  function crossProviderResumePosition({ positionSeconds, progress, sourceDurationSeconds, targetDurationSeconds } = {}) {
    const position = Number(positionSeconds), percent = Number(progress), targetDuration = Number(targetDurationSeconds);
    if (!Number.isFinite(position) || position <= 0 || !Number.isFinite(percent) || percent <= 0 || percent >= 100
      || !Number.isFinite(targetDuration) || targetDuration <= 0) return null;

    let sourceDuration = Number(sourceDurationSeconds);
    if (!Number.isFinite(sourceDuration) || sourceDuration <= 0) {
      // Legacy history stored rounded progress but no duration. Infer only from
      // a mid-episode checkpoint, where rounding uncertainty stays bounded.
      if (percent < 10 || percent > 90) return null;
      sourceDuration = position / (percent / 100);
    }
    if (!Number.isFinite(sourceDuration) || sourceDuration <= position + 30) return null;

    const relativeDifference = Math.abs(targetDuration - sourceDuration) / sourceDuration;
    if (relativeDifference > 0.12) return null;

    // Similar cuts keep the original absolute point. If runtimes differ more,
    // use relative progress only within the bounded 12% compatibility window.
    if (relativeDifference > 0.05 && (percent < 10 || percent > 90)) return null;
    const target = relativeDifference <= 0.05 ? position : targetDuration * percent / 100;
    if (!Number.isFinite(target) || target <= 0 || target >= targetDuration - 30) return null;
    return Math.floor(target);
  }

  return {
    crossProviderResumePosition,
    episodeLabel,
    formatPosition,
    numberOf,
    providerResumeTransfer,
    retargetProviderResumeTransfer,
    sameCrossProviderEpisode,
    sameCrossProviderWork,
    sameEpisode,
    sameWork,
    summarize
  };
});
