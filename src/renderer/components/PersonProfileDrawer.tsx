import React, { useEffect, useState } from 'react';
import type { PersonProfile } from '../../shared/types';

export interface PersonProfileDrawerProps {
  person: { idOrName: string | number; displayName?: string } | null;
  onClose: () => void;
  onSelectWork: (title: string) => void;
  loadProfile?: (idOrName: string | number) => Promise<PersonProfile | null>;
}

export const PersonProfileDrawer: React.FC<PersonProfileDrawerProps> = ({
  person,
  onClose,
  onSelectWork,
  loadProfile,
}) => {
  const [profile, setProfile] = useState<PersonProfile | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [avatarErr, setAvatarErr] = useState(false);

  useEffect(() => {
    if (!person) return;

    let active = true;
    const loader = loadProfile
      ? loadProfile(person.idOrName)
      : Promise.resolve<PersonProfile | null>(null);

    void loader
      .then((res) => {
        if (!active) return;
        if (res) {
          setProfile(res);
        } else {
          // 优雅兜底：若远端接口无该演员长图谱，生成基于名字的基本占位对象
          setProfile({
            id: person.idOrName,
            name: person.displayName || String(person.idOrName),
            credits: [],
          });
        }
        setError(null);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : String(err));
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [person, loadProfile]);

  useEffect(() => {
    if (!person) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [person, onClose]);

  if (!person) return null;

  const displayName = profile?.name || person.displayName || String(person.idOrName);
  const initial = displayName.charAt(0).toUpperCase();

  return (
    <div className="person-drawer-backdrop">
      <button
        type="button"
        className="person-drawer-scrim"
        onClick={onClose}
        aria-label="关闭影人抽屉背景"
        tabIndex={-1}
      />
      <section className="person-drawer" aria-label={`影人档案 · ${displayName}`}>
        <div className="person-drawer-header">
          <div className="person-drawer-title-group">
            <span className="person-drawer-badge">影人档案</span>
            <h3>{displayName}</h3>
          </div>
          <button
            type="button"
            className="person-drawer-close-btn"
            onClick={onClose}
            aria-label="关闭影人面板"
          >
            ✕
          </button>
        </div>

        <div className="person-drawer-body">
          {loading ? (
            <div className="person-drawer-loading">
              <span className="spinner" aria-hidden="true" />
              <span>正在加载影人图谱…</span>
            </div>
          ) : error ? (
            <div className="person-drawer-error">
              <span>获取影人信息失败：{error}</span>
            </div>
          ) : profile ? (
            <>
              <div className="person-profile-card">
                <div className="person-profile-avatar-wrap">
                  {profile.avatar && !avatarErr ? (
                    <img
                      src={profile.avatar}
                      alt={displayName}
                      className="person-profile-avatar"
                      onError={() => setAvatarErr(true)}
                    />
                  ) : (
                    <div className="person-profile-avatar-placeholder" aria-hidden="true">
                      {initial}
                    </div>
                  )}
                </div>

                <div className="person-profile-info">
                  <div className="person-profile-name-row">
                    <h2 className="person-profile-name">{displayName}</h2>
                    {profile.originalName && profile.originalName !== displayName && (
                      <span className="person-profile-subname">{profile.originalName}</span>
                    )}
                  </div>

                  <div className="person-profile-tags">
                    {profile.gender && (
                      <span className="person-profile-tag">{profile.gender}</span>
                    )}
                    {profile.knownForDepartment && (
                      <span className="person-profile-tag">{profile.knownForDepartment}</span>
                    )}
                    {profile.birthday && (
                      <span className="person-profile-tag">生于 {profile.birthday}</span>
                    )}
                    {profile.placeOfBirth && (
                      <span className="person-profile-tag">{profile.placeOfBirth}</span>
                    )}
                  </div>

                  {profile.biography && (
                    <p className="person-profile-bio">{profile.biography}</p>
                  )}
                </div>
              </div>

              <div className="person-filmography-section">
                <div className="person-filmography-header">
                  <h4>参演作品与履历 ({profile.credits.length})</h4>
                  <span className="person-filmography-tip">点击任意作品一键全网搜索播放</span>
                </div>

                {profile.credits.length > 0 ? (
                  <div className="person-filmography-grid">
                    {profile.credits.map((work) => (
                      <button
                        type="button"
                        key={`${work.mediaType}-${work.id}-${work.title}`}
                        className="person-work-card"
                        onClick={() => onSelectWork(work.title)}
                        aria-label={`搜索并播放 ${work.title}`}
                      >
                        <div className="person-work-poster-wrap">
                          {work.poster ? (
                            <img
                              src={work.poster}
                              alt={work.title}
                              className="person-work-poster"
                              loading="lazy"
                            />
                          ) : (
                            <div className="person-work-poster-empty">无封面</div>
                          )}
                          {work.voteAverage ? (
                            <span className="person-work-score">★ {work.voteAverage}</span>
                          ) : null}
                        </div>

                        <div className="person-work-meta">
                          <span className="person-work-title" title={work.title}>
                            {work.title}
                          </span>
                          <div className="person-work-sub">
                            {work.year && <span className="person-work-year">{work.year}</span>}
                            {work.character && (
                              <span className="person-work-character" title={work.character}>
                                饰 {work.character}
                              </span>
                            )}
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="person-filmography-empty">
                    <p>暂无收录关联履历作品，可直接在搜索面板输入「{displayName}」检索全部资源。</p>
                    <button
                      type="button"
                      className="person-direct-search-btn"
                      onClick={() => onSelectWork(displayName)}
                    >
                      搜索「{displayName}」的全部资源
                    </button>
                  </div>
                )}
              </div>
            </>
          ) : null}
        </div>
      </section>
    </div>
  );
};
