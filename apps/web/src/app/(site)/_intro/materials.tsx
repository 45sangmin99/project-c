import { FILES, MATERIALS } from './task';
type MaterialId = (typeof MATERIALS)[number];
export function FileColumns() {
  return (
    <div className="yl-file-columns text-caption flex items-center justify-between text-body">
      <span>이름</span>
      <span className="yl-owner">공유한 팀</span>
    </div>
  );
}

export function FileContents({
  id,
  highlight,
}: {
  readonly id: MaterialId;
  readonly highlight?: { readonly text: string; readonly lit: boolean };
}) {
  const [title, ...lines] = FILES[id].text.split('\n').filter(Boolean);
  return (
    <div className="yl-document mt-6 space-y-4">
      <h3 className="title-section">{title}</h3>
      {lines.map((line) => {
        const separator = line.indexOf('  ');
        if (separator < 0) {
          return (
            <p key={line} className="text-body">
              {line}
            </p>
          );
        }
        const label = line.slice(0, separator);
        const value = line.slice(separator + 2);
        return (
          <p key={line}>
            <strong className="mr-3 text-body">{label}</strong>
            {highlight && value.startsWith(highlight.text) ? (
              <>
                <mark data-lit={highlight.lit}>{highlight.text}</mark>
                {value.slice(highlight.text.length)}
              </>
            ) : (
              value
            )}
          </p>
        );
      })}
    </div>
  );
}
