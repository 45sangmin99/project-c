import { ChevronDown, ChevronUp, RotateCcw } from 'lucide-react';
import { APPS, AppIcon, DOCK } from './icons';
import type { DockId } from './icons';
import { DEFAULTS, moveApp } from './preferences';
import type { useDesktop } from './windows';
import styles from './settings.module.css';

type SettingsProps = { desktop: ReturnType<typeof useDesktop> };

export function Settings({ desktop }: SettingsProps) {
  const { preferences, configure, stack, canSaveLayout } = desktop;
  const { pinned, preferred, startup } = preferences;
  const apps = [...pinned, ...DOCK.filter((id) => !pinned.includes(id))];
  const visible = stack.filter((win) => !win.isHidden && win.id !== 'settings');
  function move(id: DockId, to: number) {
    configure({ pinned: moveApp(pinned, id, to) });
  }
  function toggle(id: DockId) {
    configure({
      pinned: pinned.includes(id)
        ? pinned.filter((app) => app !== id)
        : [...pinned, id],
    });
  }

  return (
    <div className={styles.settings}>
      <div className={styles.inner}>
        {!canSaveLayout && (
          <p role="alert">
            설정을 저장할 수 없어요. 브라우저의 저장 공간을 확인해 주세요.
          </p>
        )}
        <div className={styles.group}>
          <div className={styles.row}>
            <b>기본 AI 앱</b>
            <div
              className={styles.segment}
              role="group"
              aria-label="기본 AI 앱"
            >
              {(['agent', 'claude'] as const).map((id) => (
                <button
                  key={id}
                  aria-pressed={preferred === id}
                  onClick={() => configure({ preferred: id })}
                >
                  <AppIcon id={id} />
                  {APPS[id]}
                </button>
              ))}
            </div>
          </div>
          <div className={styles.row}>
            <div>
              <b>시작 화면</b>
              <p aria-live="polite">
                {startup
                  ? startup.length
                    ? startup.map((win) => APPS[win.id]).join(' · ')
                    : '빈 데스크톱'
                  : '마지막으로 사용한 창과 위치를 복원합니다.'}
              </p>
            </div>
            <button
              className={styles.action}
              onClick={() => configure({ startup: startup ? null : visible })}
            >
              {startup ? '고정 해제' : '현재 배치 고정'}
            </button>
          </div>
        </div>
        <div className={styles.heading}>
          <b>Dock</b>
          <button onClick={() => configure({ pinned: DEFAULTS.pinned })}>
            <RotateCcw size={12} /> 기본값 복원
          </button>
        </div>
        <div className={styles.group}>
          {apps.map((id, index) => {
            const isPinned = pinned.includes(id);
            return (
              <div className={styles.app} key={id}>
                <button
                  className={styles.launch}
                  onClick={() => desktop.open(id)}
                  aria-label={APPS[id] + ' 열기'}
                >
                  <AppIcon id={id} />
                  {APPS[id]}
                </button>
                {isPinned && (
                  <div className={styles.move}>
                    <button
                      onClick={() => move(id, index - 1)}
                      disabled={index === 0}
                      aria-label={APPS[id] + ' 앞으로'}
                    >
                      <ChevronUp size={16} />
                    </button>
                    <button
                      onClick={() => move(id, index + 1)}
                      disabled={index === pinned.length - 1}
                      aria-label={APPS[id] + ' 뒤로'}
                    >
                      <ChevronDown size={16} />
                    </button>
                  </div>
                )}
                <button
                  role="switch"
                  aria-label={APPS[id] + ' Dock에 표시'}
                  aria-checked={isPinned}
                  className={styles.toggle}
                  onClick={() => toggle(id)}
                />
              </div>
            );
          })}
        </div>
        <p>
          Dock에서 앱을 끌어 순서를 바꿀 수 있어요. 숨긴 앱은 여기서 이름을 눌러
          열 수 있어요.
        </p>
      </div>
    </div>
  );
}
