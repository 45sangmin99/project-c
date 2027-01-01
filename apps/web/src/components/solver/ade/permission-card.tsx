import { useWork } from './ade-context';
import { TextButton } from './buttons';

const kinds: Readonly<Record<string, string>> = {
  bash: '이 명령을 실행할까요?',
  write: '이 파일을 쓸까요?',
  edit: '이 파일을 고칠까요?',
};

interface PermissionCardProps {
  readonly permission: { readonly callId: string; readonly summary: string };
}

export function PermissionCard({
  permission: { callId, summary },
}: PermissionCardProps) {
  const { send, isBlocked, can } = useWork();
  // Pi는 '도구 대상' 모양으로 보낸다. 다른 AI의 요약은 그대로 보인다.
  const at = summary.indexOf(' ');
  const question = kinds[summary.slice(0, at)];
  const decide = (allow: boolean, always?: true) =>
    send({ type: 'tool.decision', data: { callId, allow, always } });
  return (
    <section
      aria-label="실행 전 확인"
      className="-mt-6 rounded-[14px] border border-(--ade-warn-line) bg-(--ade-side) p-3.5"
    >
      <p className="font-medium">{question ?? '이 작업을 허용할까요?'}</p>
      <pre className="my-2.5 max-h-48 overflow-auto rounded-[9px] bg-(--ade-raise) px-3 py-2 font-mono text-(length:--ade-mono) leading-(--ade-mono-line) tracking-normal whitespace-pre-wrap">
        {question ? summary.slice(at + 1) : summary}
      </pre>
      <div className="flex gap-1.5">
        <TextButton
          look="solid"
          disabled={isBlocked}
          onClick={() => decide(true)}
        >
          허용
        </TextButton>
        {can('approval') && (
          <TextButton
            look="line"
            disabled={isBlocked}
            data-tip="계속 허용"
            data-tip-text="이 세션에서는 더 묻지 않고 실행합니다."
            onClick={() => decide(true, true)}
          >
            계속 허용
          </TextButton>
        )}
        <TextButton disabled={isBlocked} onClick={() => decide(false)}>
          거절
        </TextButton>
      </div>
    </section>
  );
}
