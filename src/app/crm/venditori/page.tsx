import AppShell from '@/components/AppShell';
import KanbanBoard from '@/components/KanbanBoard';

export default function CrmVenditoriPage() {
  return (
    <AppShell title="CRM venditori" subtitle="Pipeline di acquisizione degli incarichi">
      <KanbanBoard pipelineType="VENDITORI" />
    </AppShell>
  );
}
