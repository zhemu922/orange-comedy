export function WorkspaceLoading({
  fullPage = false,
}: {
  /** Use for Suspense / boot fallback outside WorkspaceShell. */
  fullPage?: boolean;
}) {
  return (
    <div
      className={`workspace-loading${fullPage ? " is-fullpage" : ""}`}
      role="status"
      aria-live="polite"
      aria-busy="true"
    >
      <div className="workspace-loading-stage" aria-hidden="true">
        <span className="workspace-loading-halo" />
        <span className="workspace-loading-orb">
          <span className="workspace-loading-sun" />
          <span className="workspace-loading-slash" />
        </span>
        <span className="workspace-loading-spark workspace-loading-spark-a" />
        <span className="workspace-loading-spark workspace-loading-spark-b" />
        <span className="workspace-loading-spark workspace-loading-spark-c" />
      </div>
      <div className="workspace-loading-copy">
        <p className="workspace-loading-brand">ORANGECOMEDY</p>
        <p className="workspace-loading-tagline">把灵感，拍成故事。</p>
        <span className="workspace-loading-dots">
          <i />
          <i />
          <i />
        </span>
      </div>
    </div>
  );
}
