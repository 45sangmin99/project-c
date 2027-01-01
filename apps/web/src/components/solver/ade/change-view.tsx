import { IconFile } from '@tabler/icons-react';
import { useEffect, useState } from 'react';
import { useWork, useWorkTree } from './ade-context';
import { TextButton } from './buttons';
import { DiffView } from './diff-view';
import { FileIcon } from './file-icon';
import { fileKey, parseChangeKey } from './file-key';
import { MAIN, treeName } from './git-state';
import { type FileDiff, GitFailure } from './use-git';

/** 파일 하나의 앞뒤 내용을 견준다. 커밋 전의 비교는 파일을 고치는 동안에도 따라간다. */
export function ChangeView({ id }: { readonly id: string }) {
  const { git, openFile } = useWork();
  const { tree, from, path } = parseChangeKey(id);
  const isCommit = from !== 'head' && from !== 'main';
  const workTree = useWorkTree(tree);
  const commit = git.state?.commits.find((item) => item.id === from);
  // 커밋의 내용은 바뀌지 않는다. 나머지는 파일이나 브랜치가 달라지면 다시 읽는다.
  const version = isCommit ? from : `${workTree?.stamp} ${workTree?.head}`;
  const [diff, setDiff] = useState<FileDiff | string | null>(null);
  const { diff: readDiff } = git;
  useEffect(() => {
    let isGone = false;
    readDiff(tree, path, from).then(
      (result) => !isGone && setDiff(result),
      (error: unknown) =>
        !isGone &&
        setDiff(
          error instanceof GitFailure ? error.message : '비교하지 못했습니다.',
        ),
    );
    return () => {
      isGone = true;
    };
    // readDiff는 저장소의 상태가 올 때마다 새로 만들어진다. 다시 읽을 때는 version이 정한다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tree, path, from, version]);
  return (
    <>
      <div className="flex h-8.5 shrink-0 items-center gap-1.75 border-b border-(--ade-line) pr-2 pl-4 text-(length:--ade-m) text-(--ade-muted)">
        <FileIcon path={path} />
        <span className="min-w-0 truncate">{path.split('/').join(' / ')}</span>
        <span className="shrink-0">
          {isCommit
            ? `${from.slice(0, 7)} ${commit?.message ?? ''}`
            : from === 'main'
              ? 'main과 비교'
              : '커밋 전'}
          {!isCommit && tree !== MAIN && `, ${treeName(tree)}`}
        </span>
        <span className="flex-1" />
        {!isCommit && typeof diff === 'object' && diff?.after.text != null && (
          <TextButton onClick={() => openFile(fileKey(tree, path))}>
            <IconFile size={14} aria-hidden />
            파일 열기
          </TextButton>
        )}
      </div>
      <div
        tabIndex={0}
        aria-label={path + ' 변경'}
        className="min-h-0 flex-1 overflow-auto focus-visible:outline-offset-[-3px]"
      >
        <Content path={path} diff={diff} />
      </div>
    </>
  );
}

function Content({
  path,
  diff,
}: {
  readonly path: string;
  readonly diff: FileDiff | string | null;
}) {
  const note = 'p-6 text-center text-(length:--ade-m) text-(--ade-muted)';
  if (diff === null) {
    return (
      <p role="status" className={note}>
        견주고 있습니다
      </p>
    );
  }
  if (typeof diff === 'string') {
    return (
      <p role="alert" className={note}>
        {diff}
      </p>
    );
  }
  const { before, after } = diff;
  if (before.isBinary || after.isBinary) {
    return <p className={note}>글이 아닌 파일이라 내용을 견줄 수 없습니다.</p>;
  }
  if (before.isLarge || after.isLarge) {
    return <p className={note}>2MB보다 커서 화면에 견주어 보일 수 없습니다.</p>;
  }
  return (
    <DiffView path={path} before={before.text ?? ''} after={after.text ?? ''} />
  );
}
