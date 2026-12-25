import { WorkSession } from './work-session';

export default function ProblemLayout({
  children,
}: LayoutProps<'/problems/1024'>) {
  return <WorkSession>{children}</WorkSession>;
}
