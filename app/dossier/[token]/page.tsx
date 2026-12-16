import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { RecruitmentDossierView } from "@/components/agent/RecruitmentDossierView";
import { loadPublicRecruitmentDossier } from "@/lib/agents/recruitment-dossiers";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Dossier privé de recrutement | KLIQUE",
  robots: {
    index: false,
    follow: false,
    noarchive: true,
    nocache: true,
  },
};

export default async function RecruitmentDossierPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  let projection;
  try {
    projection = await loadPublicRecruitmentDossier(token, "view");
  } catch (error) {
    if (error instanceof Error && error.message === "Recruitment share unavailable") {
      notFound();
    }
    throw error;
  }
  return (
    <RecruitmentDossierView
      projection={projection}
      pdfUrl={`/api/recruitment-dossiers/public/${encodeURIComponent(token)}/pdf`}
    />
  );
}
