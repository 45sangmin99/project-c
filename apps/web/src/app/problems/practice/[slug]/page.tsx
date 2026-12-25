import { notFound } from 'next/navigation';
import { TASKS } from '../../catalog';
import { loadScenario } from '../../1024/load-scenario';
import { Practice } from '../practice';

export default async function PracticePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const task = TASKS.find((t) => t.id === slug && t.type !== '실전 모의평가');
  if (!task) notFound();
  const { resources, accounts } = await loadScenario();
  return (
    <div className="practice-page">
      <Practice
        key={slug}
        task={task}
        scenario={{
          accounts,
          resources: resources.filter((r) => task.files.includes(r.file)),
          template: '',
        }}
      />
    </div>
  );
}
