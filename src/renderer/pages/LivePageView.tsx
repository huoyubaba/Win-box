import PluginSlot from '../components/PluginSlot';
import VideoPlayer from '../components/VideoPlayer';
import { SelectionButton } from '../components/ui/SelectionButton';
import type { LivePageViewModel } from '../features/live/useLivePagePresenter';

/**
 * LivePageView: 直播电视播放纯声明式被动视图 (Passive View)
 * 不包含任何业务副作用、定时轮询与状态机，所有交互全部委托给 Presenter。
 */
export function LivePageView(props: LivePageViewModel) {
  const {
    lives,
    liveIdx,
    loading,
    err,
    liveName,
    totalChannels,
    groups,
    groupName,
    curGroup,
    channelName,
    curChannel,
    filteredChannels,
    channelSearch,
    lines,
    lineIdx,
    playUrl,
    liveToast,
    isCatchupActive,
    catchupTitle,
    effectiveLatencyMode,
    lowLatencyAvailable,
    liveLatencyMode,
    liveTelemetry,
    handoffMessage,
    showSchedule,
    curEpg,
    currentProgProgress,
    now,
    liveExport,
    onPickLive,
    onRefreshLive,
    onSelectGroup,
    onSearchChannel,
    onSelectChannel,
    onSelectLine,
    onSetLiveLatencyMode,
    onLivePlaybackTelemetry,
    onPlaybackFailure,
    onOpenStandalonePlayer,
    onToggleSchedule,
    onPlayCatchup,
    onExitCatchup,
  } = props;

  return (
    <div className="live-page-root">
      {/* Broadcast Studio Topbar */}
      <div className="topbar live-topbar">
        <div className="live-source-bar-group">
          <span className="live-source-icon" aria-hidden="true">📡</span>
          <select
            className="live-source-select"
            aria-label="直播线路"
            value={liveIdx}
            onChange={(e) => onPickLive(Number(e.target.value))}
            disabled={loading}
          >
            {lives.map((l, i) => (
              <option key={i} value={i}>
                {l.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="live-reload-btn"
            title="刷新当前线路"
            onClick={onRefreshLive}
            disabled={loading}
          >
            ⟳ 刷新
          </button>
        </div>

        <div className="live-export-group">
          <select
            className="live-export-select"
            aria-label="导出格式"
            value={liveExport.selectedTemplateId}
            onChange={(e) => liveExport.selectTemplate(e.target.value)}
            disabled={loading || !liveExport.templates.length}
            title="导出格式"
          >
            {liveExport.templates.map((t) => (
              <option key={t.id} value={t.id}>
                {t.label}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="live-export-action linkbtn"
            disabled={loading || !groups.length}
            title="把当前线路的频道导出为文件"
            onClick={() => void liveExport.exportCurrent(groups, liveName)}
          >
            导出
          </button>
        </div>

        <div className="live-status-badge">
          {loading ? (
            <span className="live-status-loading">⏳ 正在同步频道…</span>
          ) : (
            <span>{groups.length} 组 · {totalChannels} 频道</span>
          )}
        </div>

        {liveExport.exportMessage && (
          <span className="muted" style={{ fontSize: 12, marginLeft: 8 }}>
            {liveExport.exportMessage}
          </span>
        )}
      </div>

      <PluginSlot slot="live" />

      {/* Broadcast Studio 3-Column Layout */}
      <div className="live-studio-layout">
        {/* Column 1: Groups Sidebar */}
        <nav className="live-groups-sidebar" aria-label="频道分组列表">
          <div className="live-pane-header">
            <span className="live-pane-title">频道分组</span>
            <span className="live-pane-badge">{groups.length}</span>
          </div>
          <div className="live-groups-scroll">
            {groups.map((group) => {
              const isSelected = group.group === groupName;
              return (
                <button
                  type="button"
                  key={group.group}
                  className={`live-group-item ui-action${isSelected ? ' active' : ''}`}
                  onClick={() => onSelectGroup(group)}
                >
                  <span className="live-group-name">{group.group}</span>
                  <span className="live-group-count">{group.channels.length}</span>
                </button>
              );
            })}
            {!loading && groups.length === 0 && (
              <div className="live-side-empty muted">暂无分组</div>
            )}
          </div>
        </nav>

        {/* Column 2: Channel Column with real-time filter */}
        <section className="live-channels-column" aria-label="频道列表">
          <div className="live-pane-header">
            <span className="live-pane-title">{curGroup ? curGroup.group : '频道列表'}</span>
            <span className="live-pane-badge">{filteredChannels.length}</span>
          </div>

          <div className="live-channel-search-box">
            <input
              type="search"
              className="live-channel-search-input"
              placeholder="搜索频道名称..."
              value={channelSearch}
              onChange={(e) => onSearchChannel(e.target.value)}
            />
            {channelSearch && (
              <button
                type="button"
                className="live-channel-search-clear"
                onClick={() => onSearchChannel('')}
                aria-label="清空搜索"
              >
                ✕
              </button>
            )}
          </div>

          <div className="live-channels-scroll">
            {filteredChannels.map((channel) => {
              const isPlaying = channel.name === channelName;
              return (
                <SelectionButton
                  key={channel.name}
                  className={`live-channel-card ui-action${isPlaying ? ' active' : ''}`}
                  selected={isPlaying}
                  onClick={() => onSelectChannel(channel)}
                >
                  {channel.name}
                  {channel.urls.length > 1 && (
                    <span className="live-channel-lines-badge">{channel.urls.length} 线</span>
                  )}
                </SelectionButton>
              );
            })}
            {curGroup && filteredChannels.length === 0 && (
              <div className="live-side-empty muted">未找到匹配「{channelSearch}」的频道</div>
            )}
            {!loading && !curGroup && groups.length === 0 && (
              <div className="live-side-empty muted">暂无频道数据</div>
            )}
          </div>
        </section>

        {/* Column 3: Player Stage & Program Guide */}
        <main className="live-player-stage">
          {err && (
            <div className="live-error-banner" role="alert">
              <span>⚠️ 线路加载异常：{err}</span>
              <button type="button" className="linkbtn" onClick={onRefreshLive}>
                重试
              </button>
            </div>
          )}

          {loading && !curGroup ? (
            <div className="live-state-loading">
              <div className="live-spinner" />
              <h3>正在加载直播源【{liveName || '默认线路'}】…</h3>
              <p className="muted">正在解析电视频道清单与节目数据，请稍候</p>
            </div>
          ) : curGroup ? (
            <div className="live-stage-content">
              {/* Header Info & Line Switcher */}
              <div className="live-stage-header">
                <div className="live-stage-info">
                  <span className="live-badge-tag">LIVE</span>
                  <h2 className="live-channel-display-title">{`正在播放 · ${channelName}`}</h2>
                  <span className="live-group-display-tag muted">{curGroup.group}</span>
                </div>

                {lines.length > 1 && (
                  <fieldset className="live-lines-bar ui-a11y-fieldset" aria-label="切换播放线路">
                    <span className="live-lines-label muted">线路</span>
                    {lines.map((line) => (
                      <SelectionButton
                        key={line.index}
                        className="live-line-choice"
                        selected={line.index - 1 === lineIdx}
                        onClick={() => onSelectLine(line.index - 1)}
                      >
                        {line.name}
                      </SelectionButton>
                    ))}
                  </fieldset>
                )}
              </div>

              {/* Video Player */}
              <div className="live-player-container">
                {liveToast && <div className="live-hud-toast">{liveToast}</div>}
                {playUrl ? (
                  <div className="live-player-viewport">
                    <VideoPlayer
                      url={playUrl}
                      playTitle={isCatchupActive ? `${channelName} - ${catchupTitle}` : channelName}
                      playbackKind={isCatchupActive ? 'live-catchup' : 'live'}
                      liveLatencyMode={isCatchupActive ? undefined : effectiveLatencyMode}
                      onLivePlaybackTelemetry={onLivePlaybackTelemetry}
                      onPlaybackFailure={(_time, reason) => onPlaybackFailure(reason)}
                    />
                  </div>
                ) : (
                  <div className="live-no-stream">当前频道未配置有效播出地址</div>
                )}
              </div>

              {/* Player Bottom Actions & Telemetry */}
              {playUrl && (
                <div className="live-player-toolbar">
                  <div className="live-toolbar-left">
                    {!isCatchupActive && lowLatencyAvailable && (
                      <fieldset className="live-latency-controls ui-a11y-fieldset" aria-label="直播缓冲模式">
                        <span className="muted">缓冲</span>
                        <SelectionButton
                          selected={liveLatencyMode === 'stable'}
                          onClick={() => onSetLiveLatencyMode('stable')}
                        >
                          稳定
                        </SelectionButton>
                        <SelectionButton
                          selected={effectiveLatencyMode === 'low-latency'}
                          onClick={() => onSetLiveLatencyMode('low-latency')}
                        >
                          低延迟
                        </SelectionButton>
                      </fieldset>
                    )}
                    {!isCatchupActive && (
                      <output className="muted live-latency-status" aria-live="polite">
                        {liveTelemetry?.url === playUrl && liveTelemetry.isLive === false
                          ? '当前清单不是直播，直播缓冲模式未启用'
                          : liveTelemetry?.url === playUrl && liveTelemetry.isLive === true && liveTelemetry.latencySeconds !== null
                            ? `距直播边缘 ${liveTelemetry.latencySeconds.toFixed(1)} 秒${liveTelemetry.lowLatencySupported ? ' · 支持低延迟' : ' · 稳定缓冲'}`
                            : '直播流就绪'}
                      </output>
                    )}
                  </div>

                  <div className="live-toolbar-right">
                    <button
                      type="button"
                      className="linkbtn live-standalone-btn"
                      onClick={() => void onOpenStandalonePlayer()}
                    >
                      在独立播放器打开
                    </button>
                    {handoffMessage && <output aria-live="polite" className="live-handoff-msg">{handoffMessage}</output>}
                  </div>
                </div>
              )}

              {/* Catchup active notice */}
              {isCatchupActive && (
                <div className="live-catchup-bar">
                  <span>⏪ <b>时移回看中</b>：{catchupTitle}</span>
                  <button type="button" className="linkbtn" onClick={onExitCatchup}>
                    返回实时直播
                  </button>
                </div>
              )}

              {/* EPG Program Guide */}
              {curEpg && (curEpg.current || curEpg.next || (curEpg.programs && curEpg.programs.length > 0)) && (
                <div className="live-epg-section">
                  <div className="live-epg">
                    {curEpg.current && (
                      <div className="live-epg-current-wrap">
                        <span className="live-epg-now">
                          <b>正在播</b> {curEpg.current.start}~{curEpg.current.end} {curEpg.current.title || '（无标题）'}
                          {currentProgProgress !== null && (
                            <span className="live-epg-pct"> ({currentProgProgress}%)</span>
                          )}
                        </span>
                        {currentProgProgress !== null && (
                          <div className="live-epg-progress-track" title={`当前节目已播出 ${currentProgProgress}%`}>
                            <div className="live-epg-progress-fill" style={{ width: `${currentProgProgress}%` }} />
                          </div>
                        )}
                      </div>
                    )}
                    {curEpg.next && (
                      <span className="muted">
                        <b>下一档</b> {curEpg.next.start} {curEpg.next.title || '（无标题）'}
                      </span>
                    )}
                    {curEpg.programs && curEpg.programs.length > 0 && (
                      <button
                        type="button"
                        className="linkbtn live-schedule-toggle"
                        onClick={onToggleSchedule}
                      >
                        {showSchedule ? '收起节目单' : `全天节目 (${curEpg.programs.length})`}
                      </button>
                    )}
                  </div>
                  {showSchedule && curEpg.programs && (
                    <div className="live-schedule-drawer">
                      {curEpg.programs.map((prog, idx) => {
                        const isCurrent = prog.startTime <= now && now <= prog.endTime;
                        const isPast = prog.endTime < now;
                        return (
                          <div key={idx} className={`live-schedule-row ${isCurrent ? 'active' : ''}`}>
                            <span className="live-prog-time">{prog.start}~{prog.end}</span>
                            <span className="live-prog-title" title={prog.title}>{prog.title}</span>
                            {isCurrent && <span className="live-status-tag">直播中</span>}
                            {isPast && curChannel?.catchup && (
                              <button
                                type="button"
                                className="linkbtn live-catchup-action"
                                onClick={() => onPlayCatchup(prog)}
                              >
                                回看
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          ) : (
            <div className="live-state-empty">
              <h3>{lives.length ? `线路【${liveName || '未命名'}】暂无频道` : '暂无直播配置'}</h3>
              <p className="muted">
                {lives.length
                  ? '当前直播源未返回有效的电视频道列表，请检查网络连接、订阅地址有效性，或切换上方其他线路。'
                  : '请先在「设置」中导入包含 lives 的配置清单，即可收看精彩直播。'}
              </p>
              {lives.length > 1 && (
                <button
                  type="button"
                  className="linkbtn"
                  style={{ marginTop: 12 }}
                  onClick={() => onPickLive((liveIdx + 1) % lives.length)}
                >
                  切换下一线路
                </button>
              )}
            </div>
          )}
        </main>
      </div>
    </div>
  );
}

export default LivePageView;
