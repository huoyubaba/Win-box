import type { CSSProperties, FocusEventHandler } from 'react';
import { createPortal } from 'react-dom';
import type { MetaSuggestion } from '../../shared/meta';
import type { MovieHotList } from '../../shared/types';

const HOT_RANK_MAX = 10;

interface SearchPanelViewProps {
  bar: boolean;
  open: boolean;
  panelMode: 'history' | 'hot';
  wrapId: string;
  triggerId: string;
  inputId: string;
  panelId: string;
  panelPosition: CSSProperties;
  portalTarget: Element | DocumentFragment;
  onBlur: FocusEventHandler<HTMLDivElement>;
  query: string;
  hotList: MovieHotList | null;
  hotLoading: boolean;
  suggestions: MetaSuggestion[];
  suggestionsLoading: boolean;
  history: string[];
  onShow(): void;
  onShowHotSearches(): void;
  onShowSearchHistory(): void;
  onClose(): void;
  onSearch(term: string): void;
  onQueryChange(value: string): void;
  onRemoveHistory(term: string): void;
  onClearHistory(): void;
  onRetryHotList(): void;
}

/** Passive search command palette; clear visual boundaries, segmented navigation, and chip tags. */
export function SearchPanelView(props: SearchPanelViewProps) {
  return (
    <div id={props.wrapId} className={`srcpick${props.bar ? ' sp-bar-wrap' : ''}`} onBlur={props.onBlur}>
      <button
        id={props.triggerId}
        type="button"
        className={`srcpick-name sp-btn ui-action${props.bar ? ' sp-bar' : ''}`}
        aria-expanded={props.open}
        aria-controls={props.panelId}
        title="搜索（全源搜索，结果边搜边出）"
        onClick={() => (props.open ? props.onClose() : props.onShow())}
      >
        <svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
          <circle cx="8.5" cy="8.5" r="5.5" />
          <path d="m13 13 4 4" />
        </svg>
        {props.bar ? <span className="sp-bar-hint">搜索影片、剧集、演员</span> : '搜索'}
      </button>

      {props.open &&
        createPortal(
          <section id={props.panelId} className="sp-panel" style={props.panelPosition} aria-label="搜索建议">
            {/* Input Bar */}
            <div className="sp-input-box">
              <svg className="sp-input-ico" width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
                <circle cx="8.5" cy="8.5" r="5.5" />
                <path d="m13 13 4 4" />
              </svg>
              <input
                id={props.inputId}
                className="sp-input"
                aria-label="搜索影片"
                placeholder="输入片名，按回车搜索全部来源"
                value={props.query}
                onChange={(event) => props.onQueryChange(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && !event.nativeEvent.isComposing) props.onSearch(props.query);
                }}
              />
              {props.query.length > 0 && (
                <button
                  type="button"
                  className="sp-clear-input"
                  aria-label="清空输入"
                  onClick={() => props.onQueryChange('')}
                >
                  ✕
                </button>
              )}
              <span className="sp-enter-badge" title="按回车全源检索">↵ 回车</span>
            </div>

            {props.query.trim() ? (
              /* Live Suggestions Mode */
              <div className="sp-list">
                <div className="sp-scope-note muted">回车全源并发检索，结果聚合后可按来源筛选</div>
                {props.suggestionsLoading && <div className="sp-item muted">联想中…</div>}
                {!props.suggestionsLoading && props.suggestions.length === 0 && (
                  <div className="sp-item muted">无联想结果，按回车直接全源搜索「{props.query.trim()}」</div>
                )}
                {props.suggestions.map((suggestion) => (
                  <button
                    type="button"
                    key={`${suggestion.mediaType}:${suggestion.title}:${suggestion.year}`}
                    className="sp-item ui-action"
                    onClick={() => props.onSearch(suggestion.title)}
                  >
                    <span className="sp-item-title">{suggestion.title}</span>
                    <span className="muted sp-meta">
                      {suggestion.mediaType === 'tv' ? '剧集' : '电影'}
                      {suggestion.year ? ` · ${suggestion.year}` : ''}
                    </span>
                  </button>
                ))}
              </div>
            ) : (
              /* Discovery & History Mode with clear segmented control */
              <div className="sp-body-container">
                <fieldset className="sp-tabs-segmented ui-a11y-fieldset" aria-label="搜索面板内容">
                  <button
                    type="button"
                    className={`sp-seg-tab${props.panelMode === 'history' ? ' active' : ''}`}
                    aria-pressed={props.panelMode === 'history'}
                    onClick={props.onShowSearchHistory}
                  >
                    <span className="sp-seg-ico">🕒</span> 最近搜索
                  </button>
                  <button
                    type="button"
                    className={`sp-seg-tab${props.panelMode === 'hot' ? ' active' : ''}`}
                    aria-pressed={props.panelMode === 'hot'}
                    onClick={props.onShowHotSearches}
                  >
                    <span className="sp-seg-ico">🔥</span> 全网热搜
                  </button>
                </fieldset>

                {props.panelMode === 'history' && (
                  <div className="sp-content-box">
                    <div className="sp-box-header">
                      <span className="sp-box-title">搜索历史</span>
                      {props.history.length > 0 && (
                        <button type="button" className="sp-clear-link" onClick={props.onClearHistory}>
                          清空记录
                        </button>
                      )}
                    </div>
                    {props.history.length > 0 ? (
                      <div className="sp-chips-wrap">
                        {props.history.slice(0, 16).map((term) => (
                          <div key={term} className="sp-chip">
                            <button
                              type="button"
                              className="sp-chip-txt"
                              title={term}
                              onClick={() => props.onSearch(term)}
                            >
                              {term}
                            </button>
                            <button
                              type="button"
                              className="sp-chip-del"
                              aria-label={`删除搜索记录 ${term}`}
                              title={`删除 ${term}`}
                              onClick={(event) => {
                                event.stopPropagation();
                                props.onRemoveHistory(term);
                              }}
                            >
                              ✕
                            </button>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="sp-empty-hint muted">暂无搜索记录，输入片名后按回车全源检索</div>
                    )}
                  </div>
                )}

                {props.panelMode === 'hot' && (
                  <div className="sp-content-box">
                    <div className="sp-box-header">
                      <span className="sp-box-title">今日热门电影榜</span>
                      <span className="sp-box-badge muted">
                        百度风云榜{props.hotList?.stale && props.hotList.items.length ? ' · 缓存' : ''}
                      </span>
                    </div>
                    {!props.hotList?.items.length ? (
                      <div className="sp-empty-hint muted">
                        {props.hotLoading ? (
                          '正在获取全网影视热搜…'
                        ) : (
                          <>
                            热搜暂时获取失败，仍可直接回车搜索{' '}
                            <button type="button" className="sp-retry-btn" onClick={props.onRetryHotList}>
                              重试
                            </button>
                          </>
                        )}
                      </div>
                    ) : (
                      <div className="sp-rank-grid">
                        {props.hotList.items.slice(0, HOT_RANK_MAX).map((item) => (
                          <button
                            type="button"
                            key={item.title}
                            className="sp-rank-item ui-action"
                            onClick={() => props.onSearch(item.title)}
                            title={`${item.title} · 热搜指数 ${item.score}`}
                          >
                            <span className={`sp-rank-badge rank-${item.rank}`}>{item.rank}</span>
                            <span className="sp-rank-txt">{item.title}</span>
                            <span className="sp-rank-score muted">{item.score}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </section>,
          props.portalTarget,
        )}
    </div>
  );
}
