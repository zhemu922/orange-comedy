export default function ModelSettingsLoading() {
  return (
    <main
      className="model-settings-page model-settings-route-loading"
      aria-label="正在打开模型中心"
    >
      <aside className="model-settings-sidebar" aria-hidden="true">
        <div className="model-loading-brand" />
        <div className="model-loading-line" />
        <div className="model-loading-line" />
        <div className="model-loading-line" />
        <div className="model-loading-line" />
        <div className="model-loading-line" />
      </aside>
      <section className="model-settings-main">
        <div className="model-loading-topbar" />
        <div className="model-loading-content">
          <div className="model-loading-title" />
          <div className="model-loading-copy" />
          <div className="model-loading-panel" />
        </div>
      </section>
    </main>
  );
}
