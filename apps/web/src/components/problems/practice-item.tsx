import { parsePracticeLink } from '@/lib/practice-source';
import { InputDownload } from './input-download';

export function PracticeItem({ text }: { readonly text: string }) {
  const link = parsePracticeLink(text);
  if (!link) return text;
  if (link.url.startsWith('/problems/')) return <InputDownload {...link} />;
  return (
    <a
      href={link.url}
      target="_blank"
      rel="noreferrer"
      className="underline underline-offset-3 hover:text-blue-hover"
    >
      {link.label}
    </a>
  );
}
