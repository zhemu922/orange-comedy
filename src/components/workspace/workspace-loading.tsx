import { LoaderCircle } from "lucide-react";
export function WorkspaceLoading() {
  return (
    <div className="center-state" role="status">
      <LoaderCircle className="spin" size={28} />
      <span>正在打开工作区…</span>
    </div>
  );
}
