import AppShell from '@/components/AppShell';
import KanbanBoard from '@/components/KanbanBoard';

export default function CrmVenditoriPage() {
  return (
    <AppShell
      title="CRM Venditori — Acquisizione Incarichi"
      subtitle="Pipeline dedicata a proprietari e potenziali venditori (10 fasi)"
    >
      <KanbanBoard pipelineType="VENDITORI" />
    </AppShell>
  );
}
