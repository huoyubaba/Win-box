// src/renderer/pages/LivePage.tsx — 直播电视页面容器 (Container Component)
import { useLivePagePresenter } from '../features/live/useLivePagePresenter';
import { LivePageView } from './LivePageView';

export default function LivePage() {
  const model = useLivePagePresenter();
  return <LivePageView {...model} />;
}
