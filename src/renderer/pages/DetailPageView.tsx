import type { DetailPageViewModel } from '../features/detail/useDetailPagePresenter';
import PluginSlot from '../components/PluginSlot';
import BackButton from '../components/BackButton';
import HeroBackdrop from '../components/HeroBackdrop';
import { DriveBindingDialog } from '../features/driveBinding/DriveBindingDialog';
import { DetailEpisodeList } from '../features/detail/DetailEpisodeList';
import { MovieSourcesPanel } from '../features/detail/MovieSourcesPanel';
import { SelectionButton } from '../components/ui/SelectionButton';
import { DetailFavoriteButton } from '../features/detail/DetailFavoriteButton';
import { PersonProfileDrawer } from '../components/PersonProfileDrawer';

export function DetailPageView(props: DetailPageViewModel) {
  const {
    bindProvider,
    onCloseBindProvider,
    onSavedBindProvider,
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
    onChooseFlag,
    epAll,
    epPage,
    onPageChange,
    ep,
    onChooseEp,
    onPlayEpisode,
    busy,
    isDetailEmpty,
    favOn,
    canToggleFavorite,
    onToggleFavorite,
    onGoSearch,
    castList,
    currentMetaExtra,
    activePerson,
    onSelectPerson,
    onClosePerson,
    loadPersonProfile,
  } = props;

  const favoriteBtn = (
    <DetailFavoriteButton
      favorited={favOn}
      disabled={!canToggleFavorite}
      onToggle={onToggleFavorite}
    />
  );

  return (
    <>
      {/* 网盘未绑定 → 自动弹出绑定向导（预选该网盘）；绑定成功即自动重播 */}
      {bindProvider && (
        <DriveBindingDialog
          siteName={displayName || '当前源'}
          initialProvider={bindProvider}
          onClose={onCloseBindProvider}
          onSaved={onSavedBindProvider}
        />
      )}
      {pageChrome.showTopbar && (
        <div className="topbar">
          <BackButton fallback={pageChrome.backFallback} label="返回列表" />
          <span className="muted" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{pageChrome.title}</span>
        </div>
      )}
      <div className={['content', 'detail-page-content', presentation.contentClass].filter(Boolean).join(' ')} ref={contentRef}>
        <PluginSlot slot="detail" />
        {loading ? (
          <div className="empty"><span className="spinner" aria-hidden="true" />加载中…</div>
        ) : err ? (
          <div className="err">{err}</div>
        ) : !detail ? (
          <div className="empty">无详情</div>
        ) : (
          <>
            {backdrop?.key === memKey && backdrop.urls.length > 0 && presentation.backdrop.enabled && (
              <div
                className={presentation.backdrop.className}
                style={presentation.backdrop.absolute ? { position: 'absolute' } : undefined}
                aria-hidden="true"
              >
                <HeroBackdrop urls={backdrop.urls} />
              </div>
            )}
            <div className={presentation.hero.className} style={presentation.hero.layoutStyle}>
              {cover ? (
                <img
                  src={cover}
                  alt={displayName}
                  className={presentation.hero.posterClass || undefined}
                  style={presentation.hero.posterStyle}
                  onError={coverErr}
                />
              ) : (
                <div
                  className={presentation.hero.noCoverClass || undefined}
                  style={presentation.hero.noCoverStyle}
                >暂无封面</div>
              )}
              <div style={presentation.hero.infoStyle} className={presentation.hero.infoClass || undefined}>
                <h2
                  className={presentation.hero.titleClass || undefined}
                  style={presentation.hero.titleStyle}
                >{displayName}</h2>
                <div className="muted" style={{ marginBottom: 4 }}>{detail.type} · {detail.year} · {detail.area}</div>
                {directorText && <div className="muted" style={{ marginBottom: 4 }}>导演：{directorText}</div>}
                {actorText && <div className="muted" style={{ marginBottom: 4 }}>主演：{actorText}</div>}
                {detail.remarks && (
                  <div
                    className={presentation.hero.remarksClass || undefined}
                    style={presentation.hero.remarksStyle}
                  >{detail.remarks}</div>
                )}
                <div
                  className={presentation.hero.introClass}
                  style={presentation.hero.introStyle}
                >
                  {displayIntro}
                </div>
              </div>
            </div>

            {detail.flags.length > 0 && !isDetailEmpty ? (
              <section className="detail-playback-section" aria-label="播放源与选集">
                <div className="row detail-source-row">
                  <span className="muted">播放源：</span>
                  {detail.flags.map((f) => (
                    <SelectionButton type="button" key={f} className="detail-source-choice" selected={f === flag} onClick={() => onChooseFlag(f)}>{f}</SelectionButton>
                  ))}
                </div>
                <div className={['detail-episodes-heading', presentation.hero.sectionHeadingClass].filter(Boolean).join(' ')}>
                  <span>选集</span><span className="detail-episodes-count">{epAll.length} 集</span>
                </div>
                <DetailEpisodeList
                  episodes={epAll}
                  page={epPage}
                  selectedEpisode={ep}
                  onPageChange={onPageChange}
                  onChooseEpisode={onChooseEp}
                  onPlayEpisode={(index) => onPlayEpisode(index)}
                />
                <div className="row detail-play-actions">
                  <button className={presentation.playButtonClass} disabled={busy} onClick={() => onPlayEpisode()}>
                    {busy ? '正在解析播放地址…' : '▶ 播放选中'}
                  </button>
                  {favoriteBtn}
                </div>
              </section>
            ) : (
              <div className="row detail-no-source-actions">
                <button className={presentation.playButtonClass} onClick={() => onGoSearch(detailName || detail.name || '')}>
                  全网聚合搜索
                </button>
                {favoriteBtn}
              </div>
            )}

            {((currentMetaExtra?.cast && currentMetaExtra.cast.length > 0) || castList.length > 0) && (
              <section className="detail-cast-section" aria-label="演职员">
                <div className="detail-section-header">
                  <span className="detail-section-title">演职员与主创阵容 ({currentMetaExtra?.cast?.length || castList.length})</span>
                  <span className="detail-section-tip">点击影人头像可查看生平档案与参演履历</span>
                </div>
                <div className="detail-cast-rail">
                  {((currentMetaExtra?.cast && currentMetaExtra.cast.length > 0
                    ? currentMetaExtra.cast
                    : castList
                  ) as readonly { name: string; id?: string | number; avatar?: string; character?: string }[]).map((c, idx) => {
                    const initial = c.name.charAt(0).toUpperCase();
                    return (
                      <button
                        type="button"
                        key={`${c.name}-${idx}`}
                        className="detail-cast-card"
                        onClick={() => onSelectPerson({ idOrName: c.id || c.name, displayName: c.name })}
                        aria-label={`查看 ${c.name} 的资料`}
                      >
                        <div className="detail-cast-avatar-wrap">
                          {c.avatar ? (
                            <img
                              src={c.avatar}
                              alt={c.name}
                              className="detail-cast-avatar"
                              loading="lazy"
                            />
                          ) : (
                            <div className="detail-cast-avatar-placeholder" aria-hidden="true">
                              {initial}
                            </div>
                          )}
                        </div>
                        <span className="detail-cast-name" title={c.name}>{c.name}</span>
                        {c.character && (
                          <span className="detail-cast-role" title={c.character}>饰 {c.character}</span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </section>
            )}

            {currentMetaExtra?.collection?.parts && currentMetaExtra.collection.parts.length > 0 && (
              <section className="detail-collection-section" aria-label="系列合集">
                <div className="detail-section-header">
                  <span className="detail-section-title">系列作品 · {currentMetaExtra.collection.name}</span>
                  <span className="detail-section-tip">全网聚合关联作品</span>
                </div>
                <div className="detail-collection-rail">
                  {currentMetaExtra.collection.parts.map((part) => (
                    <button
                      type="button"
                      key={part.id}
                      className="detail-collection-card"
                      onClick={() => onGoSearch(part.title)}
                      aria-label={`搜索作品 ${part.title}`}
                    >
                      <div className="detail-collection-poster-wrap">
                        {part.poster ? (
                          <img
                            src={part.poster}
                            alt={part.title}
                            className="detail-collection-poster"
                            loading="lazy"
                          />
                        ) : (
                          <div className="detail-collection-poster-empty">无封面</div>
                        )}
                        {part.voteAverage ? (
                          <span className="detail-collection-badge">★ {part.voteAverage}</span>
                        ) : null}
                      </div>
                      <span className="detail-collection-title" title={part.title}>{part.title}</span>
                      {part.year && <span className="detail-collection-year">{part.year}</span>}
                    </button>
                  ))}
                </div>
              </section>
            )}

            {currentMetaExtra?.reviews && currentMetaExtra.reviews.length > 0 && (
              <section className="detail-reviews-section" aria-label="精选影评与短评">
                <div className="detail-section-header">
                  <span className="detail-section-title">精选短评与观众热评</span>
                </div>
                <div className="detail-reviews-grid">
                  {currentMetaExtra.reviews.map((rev) => (
                    <div key={rev.id} className="detail-review-card">
                      <div className="detail-review-header">
                        <span className="detail-review-author">{rev.author}</span>
                        {rev.rating ? (
                          <span className="detail-review-score">★ {rev.rating}</span>
                        ) : null}
                      </div>
                      <p className="detail-review-content">{rev.content}</p>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </>
        )}
        {detailName && <MovieSourcesPanel key={detailName} title={detailName} poster={cover} />}
      </div>
      <PersonProfileDrawer
        person={activePerson}
        onClose={onClosePerson}
        loadProfile={loadPersonProfile}
        onSelectWork={(title) => {
          onClosePerson();
          onGoSearch(title);
        }}
      />
    </>
  );
}
