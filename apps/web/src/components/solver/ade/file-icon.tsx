import { fileIcon, folderIcon } from './file-tree';

interface FileIconProps {
  readonly path: string;
  readonly folder?: 'open' | 'closed';
}

/** Material Icon Theme의 그림. 파일 이름이 옆에 있으므로 읽지 않게 한다. */
export function FileIcon({ path, folder }: FileIconProps) {
  const name = folder
    ? folderIcon(path.slice(path.lastIndexOf('/') + 1), folder === 'open')
    : fileIcon(path);
  return (
    // 작은 SVG라 next/image로 줄일 것이 없다.
    <img
      src={`/file-icons/${name}.svg`}
      alt=""
      width={16}
      height={16}
      draggable={false}
      className="block size-4 shrink-0"
    />
  );
}
