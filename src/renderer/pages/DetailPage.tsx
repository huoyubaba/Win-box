// src/renderer/pages/DetailPage.tsx — 详情页容器 (Container Component)
import { useDetailPagePresenter, type UseDetailPagePresenterProps } from '../features/detail/useDetailPagePresenter';
import { DetailPageView } from './DetailPageView';

export default function DetailPage(props: UseDetailPagePresenterProps) {
  const model = useDetailPagePresenter(props);
  return <DetailPageView {...model} />;
}
