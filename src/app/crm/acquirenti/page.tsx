import AppShell from '@/components/AppShell';
import KanbanBoard from '@/components/KanbanBoard';

export default function CrmAcquirentiPage() {
  return (
    <AppShell
      title="CRM Acquirenti & Investitori"
      subtitle="Pipeline dedicata a ricerca immobili, proposte, visite e trattative (9 fasi)"
    >
      <KanbanBoard pipelineType="ACQUIRENTI" />
    </AppShell>
  );
}
