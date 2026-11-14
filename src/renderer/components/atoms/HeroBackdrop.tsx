// src/renderer/components/atoms/HeroBackdrop.tsx
// 横版剧照轮播原子背景组件
import { Fragment, useEffect, useState } from 'react';

export interface HeroBackdropProps {
  urls: string[];
  intervalMs?: number;
  fit?: 'cover' | 'contain';
}

export function HeroBackdrop(props: HeroBackdropProps) {
  return <HeroBackdropContent key={props.urls.join('\u0000')} {...props} />;
}

function HeroBackdropContent({ urls, intervalMs = 6000, fit = 'cover' }: HeroBackdropProps) {
  const [idx, setIdx] = useState(0);
  useEffect(() => {
    if (urls.length <= 1) return;
    const t = setInterval(() => setIdx((i) => (i + 1) % urls.length), intervalMs);
    return () => clearInterval(t);
  }, [urls.length, intervalMs]);
  const shown = Math.min(urls.length, idx + 2);
  const contain = fit === 'contain';
  return (
    <>
      {urls.slice(0, shown).map((u, i) => (
        <Fragment key={u}>
          <div
            className={contain ? 'nf-hero-bg nf-hero-fill' : 'nf-hero-bg'}
            style={{ backgroundImage: `url("${u}")`, opacity: i === idx ? 1 : 0 }}
            aria-hidden={i === idx ? undefined : true}
          />
          {contain && (
            <div
              className="nf-hero-fg"
              style={{ backgroundImage: `url("${u}")`, opacity: i === idx ? 1 : 0 }}
              aria-hidden={i === idx ? undefined : true}
            />
          )}
        </Fragment>
      ))}
    </>
  );
}

export default HeroBackdrop;
