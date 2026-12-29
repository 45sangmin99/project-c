import { useEffect, useState, type ReactNode } from 'react';
import { Editor, SidePanel, type Panel } from '../files';
import { OrcaFrame, useOrcaLayout } from '../studio';
import { createStudio, type WorkFile } from '../solver';
import { useFileDrag } from '../panes';
import type { Edge } from '../split';
import type { Windows } from '../mac-desktop/use-windows';
import type { useWorkFiles } from './use-work-files';

export type WorkFiles = ReturnType<typeof useWorkFiles>;
interface Props {
  readonly windows: Windows;
  readonly work: WorkFiles;
  readonly children: ReactNode;
  readonly onAttach: (file: WorkFile) => void;
}

export function PracticeOrca({ windows, work, children, onAttach }: Props) {
  const [panel, setPanel] = useState<Panel | null>(() =>
    typeof window !== 'undefined' && window.innerWidth < 520 ? null : '탐색기',
  );
  const { shared, draft } = work;
  const file = shared.files.find((f) => f.name === draft.path);
  const layout = useOrcaLayout(
    windows.active === 'orca',
    panel,
    (next) => (next === '담당자 대화' ? windows.open('slack') : setPanel(next)),
    (side) => {
      if (side && !file && work.statement) work.openInOrca(work.statement);
    },
  );
  const { surfaceRef, placement, small, width, edge, setEdge, changeLayout } =
    layout;
  useEffect(() => {
    if (small) setPanel(null);
  }, [small]);

  function openFile(name: string, side: Edge = edge ?? 'right') {
    setEdge(side);
    if (width < 720) setPanel(null);
    work.openInOrca(name);
  }
  const { drag, fileButton } = useFileDrag(
    surfaceRef,
    small,
    (name, side, session) => {
      if (session === undefined) openFile(name, side);
    },
  );

  return (
    <OrcaFrame
      layout={layout}
      drag={drag}
      sidebar={
        panel && (
          <SidePanel
            key={panel}
            panel={panel}
            hasSampleAnswer={false}
            studio={{ ...createStudio(), files: shared.files }}
            files={shared.files}
            contacts={[]}
            selected={placement ? draft.path : undefined}
            openFile={openFile}
            openContact={() => windows.open('slack')}
            onSelect={() => changeLayout(null)}
            onCreate={shared.onCreate}
            validatePath={shared.validatePath}
            onTheme={layout.toggleTheme}
            onReset={windows.reset}
            fileButton={fileButton}
          />
        )
      }
      secondary={
        file ? (
          <Editor
            key={file.name}
            hasSampleAnswer={false}
            canEdit
            file={file}
            fileButton={fileButton}
            onFlip={layout.flip}
            hasError={false}
            onEdit={work.edit}
            onSave={work.save}
            onAttach={onAttach}
            onBack={() => changeLayout(null)}
            onOpenEditor={() => windows.open('vsc')}
          />
        ) : (
          <p className="m-auto p-3">탐색기에서 파일을 선택하세요.</p>
        )
      }
    >
      {children}
    </OrcaFrame>
  );
}
