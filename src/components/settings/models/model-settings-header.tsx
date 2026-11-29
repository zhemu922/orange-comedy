import { Button } from "@/components/ui/button";
import { ArrowLeft, ChevronRight } from "lucide-react";
export function ModelPageHeader({ onBack, embedded }: { onBack: () => void; embedded?: boolean }) {
  return (
    <header className="model-page-topbar">
      <div className="model-page-brand">
        <div className="brand-mark">
          <span className="brand-sun" />
          <span className="brand-line" />
        </div>
        <div>
          <b>
            orange<span>comedy</span>
          </b>
          <small>AI DRAMA STUDIO</small>
        </div>
      </div>
      <div className="model-page-breadcrumb">
        <span>工作台</span>
        <ChevronRight size={14} />
        <b>模型与服务</b>
      </div>
      {!embedded && (
        <Button size="default" variant="outline" className="model-page-back" onClick={onBack}>
          <ArrowLeft size={15} /> 回到工作台
        </Button>
      )}
    </header>
  );
}
