import { useCallback, useEffect, useRef, useState, type SyntheticEvent } from 'react';
import { useLocation, useParams, useSearchParams } from 'react-router-dom';
import { detailRouteParams } from '../../../shared/detailWin';
import type { Episode, MetaExtra } from '../../../shared/types';
import { useCovers } from '../covers/useCovers';
import { detailIsEmpty } from '../../../engine/config/sourceKind';
import { useTheme } from '../theme/adapters/useThemeStore';
import { detailPresentationView } from '../../lib/presentationRegistry';
import { useMovieDetailLoader } from './useMovieDetailLoader';
import { movieDetailQueryAdapter } from './adapters/movieDetailQueryAdapter';
import { useDetailPlaybackController } from './useDetailPlaybackController';
import { detailPlaybackAdapter } from './adapters/detailPlaybackAdapter';
import { detailBackdropAdapter } from './adapters/detailBackdropAdapter';
import { useDetailBackdrop } from './useDetailBackdrop';
import { detailFavoriteMetadataAdapter } from './adapters/detailFavoriteMetadataAdapter';
import { useDetailFavoriteMetadata } from './useDetailFavoriteMetadata';
import { detailFavoriteAdapter } from './adapters/detailFavoriteAdapter';
import { useDetailFavorite } from './useDetailFavorite';
import { detailPageChromeModel } from './application/detailPagePresentation';
import { detailPageSurface } from './adapters/detailWindowNavigationAdapter';
import { useDetailScrollMemory } from './useDetailScrollMemory';
import { detailScrollMemoryAdapter } from './adapters/detailScrollMemoryAdapter';

export interface UseDetailPagePresenterProps {
  onPlay: (
    url: string,
    name: string,
    fromKey: string,
    id: string,
    meta?: {
      pic?: string;
      remarks?: string;
      sourceName?: string;
      title?: string;
      vodId?: string;
      episodes?: Episode[];
      epIndex?: number;
      flag?: string;
      flags?: string[];
      allEpisodes?: Record<string, Episode[]>;
      profileId?: string;
    },
  ) => void;
  onOpenSearch: (term: string, profileId?: string) => Promise<void>;
}

export function useDetailPagePresenter({
  onPlay,
  onOpenSearch,
}: UseDetailPagePresenterProps) {
  const routerParams = useParams<{ key: string; id: string }>();
  const location = useLocation();
  const { key, id } = detailRouteParams(location.pathname) || routerParams;
  const [searchParams] = useSearchParams();
  const requestedProfileId = searchParams.get('profileId') || '';
  const routeKey = `${key || ''}\u0000${id || ''}\u0000${requestedProfileId}`;

  const {
    profileId,
    memKey,
    detail,
    flag,
    setFlag,
    ep,
    setEp,
    epPage,
    setEpPage,
    loading,
    err,
    setErr,
    busy,
    setBusy,
    playGenRef,
  } = useMovieDetailLoader({ key, id, requestedProfileId, routeKey }, movieDetailQueryAdapter);

  const theme = useTheme();
  const presentation = detailPresentationView(theme);
  const fromListPic = searchParams.get('pic') || '';
  const fromListName = searchParams.get('name') || '';

  const [bindProvider, setBindProvider] = useState('');
  const contentRef = useRef<HTMLDivElement>(null);

  useDetailScrollMemory({
    containerRef: contentRef,
    memoryKey: memKey,
    flag,
    episodeIndex: ep,
    detail,
  }, detailScrollMemoryAdapter);

  const displayName = (detail?.name || fromListName || '').trim();
  const detailName = displayName.split(' - ')[0]?.trim() || '';
  const pageChrome = detailPageChromeModel(detailPageSurface(), displayName);

  const { chooseFlag, chooseEp, play } = useDetailPlaybackController({
    playbackPort: detailPlaybackAdapter,
    key,
    id,
    profileId,
    memKey,
    detail,
    displayName,
    flag,
    setFlag,
    ep,
    setEp,
    setEpPage,
    busy,
    setBusy,
    setErr,
    contentRef,
    playGenRef,
    onPlay,
    onNeedDriveCookieBind: setBindProvider,
  });

  const favMeta = useDetailFavoriteMetadata(key || '', profileId, detailFavoriteMetadataAdapter);
  const favorite = useDetailFavorite({
    sourceKey: key || '',
    vodId: id || '',
    name: displayName,
    profileId: profileId || favMeta.profileId,
    fallbackName: detailName,
    sourceName: favMeta.sourceName,
    pic: detail?.pic || fromListPic,
    remarks: detail?.remarks,
    year: detail?.year,
    type: detail?.type,
  }, detailFavoriteAdapter);
  const favOn = favorite.favorited;

  const coverItem = { id: memKey, name: detailName, year: detail?.year || undefined, pic: detail?.pic || fromListPic || '' };
  const covers = useCovers([coverItem], !loading);
  const cover = covers.picOf(coverItem);
  const coverErr = (e: SyntheticEvent<HTMLImageElement>) => {
    covers.onError(coverItem, e.currentTarget.getAttribute('src') || '');
  };

  const showBackdrop = presentation.backdrop.enabled;
  const backdrop = useDetailBackdrop({
    identity: memKey,
    name: detailName,
    year: detail?.year || undefined,
    mediaType: /剧|tv/i.test(detail?.type || '') ? 'tv' : 'movie',
    enabled: showBackdrop,
    loading,
    port: detailBackdropAdapter,
  });

  const [metaExtra, setMetaExtra] = useState<MetaExtra | null>(null);
  const [activePerson, setActivePerson] = useState<{ idOrName: string | number; displayName?: string } | null>(null);

  useEffect(() => {
    const rawTitle = detail?.name;
    if (!rawTitle) return;
    let cancelled = false;
    void movieDetailQueryAdapter.fetchMetaExtra?.(rawTitle, detail.year ? String(detail.year) : undefined)
      ?.then((res) => {
        if (!cancelled && res) setMetaExtra(res);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [detail?.name, detail?.year]);

  const currentMetaExtra = detail?.name ? metaExtra : null;
  const epAll = detail?.episodes[flag] || [];

  const castList: Array<{ name: string }> = (detail?.actor || '')
    .split(/[,，/、;；|]+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0)
    .slice(0, 24)
    .map((name) => ({ name }));

  const directorText = (detail?.director || (currentMetaExtra?.directors?.join(' / ')) || '').trim();
  const actorText = (detail?.actor || '').trim();
  const introText = (detail?.des || '').trim();
  const displayIntro = introText || (currentMetaExtra?.synopsis || '').trim();

  const goSearch = useCallback((kw: string): void => {
    void onOpenSearch(kw, profileId || undefined).catch((e) => setErr(String(e)));
  }, [onOpenSearch, profileId, setErr]);

  return {
    bindProvider,
    onCloseBindProvider: () => setBindProvider(''),
    onSavedBindProvider: () => {
      setBindProvider('');
      void play();
    },
    pageChrome,
    presentation,
    contentRef,
    loading,
    err,
    detail,
    memKey,
    displayName,
    detailName,
    cover,
    coverErr,
    backdrop,
    directorText,
    actorText,
    displayIntro,
    flag,
    onChooseFlag: chooseFlag,
    epAll,
    epPage,
    onPageChange: setEpPage,
    ep,
    onChooseEp: chooseEp,
    onPlayEpisode: (index?: number) => { void play(index); },
    busy,
    isDetailEmpty: detail ? detailIsEmpty(detail) : false,
    favOn,
    canToggleFavorite: favorite.canToggle,
    onToggleFavorite: () => { favorite.toggle(); },
    onGoSearch: goSearch,
    castList,
    currentMetaExtra,
    activePerson,
    onSelectPerson: setActivePerson,
    onClosePerson: () => setActivePerson(null),
    loadPersonProfile: movieDetailQueryAdapter.loadPersonDetail,
  };
}

export type DetailPageViewModel = ReturnType<typeof useDetailPagePresenter>;
