import { ProjectWorkspace } from "@/components/projects/project-workspace";
export default async function Page({ params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  return <ProjectWorkspace key={projectId} projectId={projectId} />;
}
