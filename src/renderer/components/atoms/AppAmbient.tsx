// src/renderer/components/atoms/AppAmbient.tsx
// 环境光背景场原子装饰组件

export function AppAmbient() {
  return (
    <div className="app-ambient" aria-hidden="true">
      <span className="amb-blob amb-blob-1" />
      <span className="amb-blob amb-blob-2" />
      <span className="amb-blob amb-blob-3" />
      <span className="amb-grain" />
    </div>
  );
}

export default AppAmbient;
