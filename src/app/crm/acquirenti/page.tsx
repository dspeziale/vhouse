import AppShell from '@/components/AppShell';
import KanbanBoard from '@/components/KanbanBoard';

export default function CrmAcquirentiPage() {
  return (
    <AppShell title="CRM acquirenti" subtitle="Pipeline di ricerca, proposte, visite e trattative">
      <KanbanBoard pipelineType="ACQUIRENTI" />
    </AppShell>
  );
}
