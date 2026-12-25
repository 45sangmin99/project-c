import { useState } from 'react';
import { Download, Play, Upload } from 'lucide-react';
import type { Session } from './scenario';
import styles from './workspace.module.css';

export function download(name: string, file: Blob | string) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(
    typeof file === 'string'
      ? new Blob([file], { type: 'text/plain;charset=utf-8' })
      : file,
  );
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

// ZIPs stay in the browser. Only the filename belongs in the lightweight session.
function archiveStore(action: 'read' | 'clear' | 'save', file?: File) {
  return new Promise<Blob | undefined>((resolve, reject) => {
    const request = indexedDB.open('judge:commerce:1025', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('project');
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction(
        'project',
        action === 'read' ? 'readonly' : 'readwrite',
      );
      const store = tx.objectStore('project');
      if (action === 'save' && file) {
        store.put(file, 'zip');
      }
      if (action === 'clear') {
        store.delete('zip');
      }
      const read = store.get('zip');
      tx.oncomplete = () => {
        db.close();
        resolve(read.result instanceof Blob ? read.result : undefined);
      };
      tx.onabort = () => {
        db.close();
        reject(tx.error);
      };
    };
  });
}
export async function clearProject(): Promise<void> {
  await archiveStore('clear');
}

export function GetProject({ work }: { work: Session }) {
  const [missing, setMissing] = useState(false);
  async function getProject() {
    if (!work.archive) {
      download('index.html', work.source);
      return;
    }
    const file = await archiveStore('read').catch(() => undefined);
    if (!file) {
      setMissing(true);
      return;
    }
    download(work.archive, file);
  }
  return (
    <button className={styles.link} onClick={getProject}>
      <Download size={16} />
      {missing
        ? '보관한 파일을 찾을 수 없습니다'
        : work.archive || 'index.html'}
    </button>
  );
}

const SECURITY =
  "<!doctype html><meta charset=\"utf-8\"><meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none';script-src 'unsafe-inline';style-src 'unsafe-inline';img-src data:;base-uri 'none';form-action 'none'\">";
type ProjectProps = {
  work: Session;
  change: (patch: Partial<Session>) => void;
  disabled: boolean;
};
export function Project({ work, change, disabled }: ProjectProps) {
  const [preview, setPreview] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  async function load(file: File) {
    setError('');
    setSaving(true);
    try {
      if (!file.size) {
        throw new Error('빈 파일입니다.');
      }
      if (
        (work.archive || work.source.trim()) &&
        !window.confirm('현재 작업물을 선택한 파일로 교체할까요?')
      ) {
        return;
      }
      if (/\.zip$/i.test(file.name)) {
        const bytes = new Uint8Array(await file.slice(0, 4).arrayBuffer());
        if (bytes.join(',') !== '80,75,3,4') {
          throw new Error('ZIP 파일을 확인해 주세요.');
        }
        await archiveStore('save', file);
        change({ archive: file.name, source: '' });
      } else if (/\.html?$/i.test(file.name)) {
        if (file.size > 1500000) {
          throw new Error('큰 HTML은 프로젝트 ZIP으로 첨부해 주세요.');
        }
        const text = await file.text();
        if (work.archive) {
          await clearProject();
        }
        change({ source: text, archive: '' });
      } else {
        throw new Error('HTML 또는 ZIP 파일을 선택하세요.');
      }
      setPreview('');
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : '이 브라우저에 파일을 저장하지 못했습니다.',
      );
    } finally {
      setSaving(false);
    }
  }
  return (
    <div className={styles.editor}>
      <div className={styles.row}>
        <h3>웹앱</h3>
        {(work.source || work.archive) && <GetProject work={work} />}
      </div>
      <p>
        원하는 AI 도구로 구현한 단일 HTML 또는 실행 방법이 담긴 프로젝트 ZIP을
        첨부하세요. ZIP은 직접 실행해 확인한 뒤 제출하세요.
      </p>
      <label className={styles.upload}>
        <Upload size={17} />
        {saving ? '저장 중…' : '작업물 불러오기'}
        <input
          disabled={disabled || saving}
          type="file"
          accept=".html,.htm,.zip"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (file) {
              void load(file);
            }
          }}
        />
      </label>
      {error && <p role="alert">{error}</p>}
      {work.archive ? (
        <p>
          이 브라우저에 ZIP을 보관했습니다. 파일은 외부로 전송되지 않습니다.
        </p>
      ) : (
        <>
          <div className={styles.row}>
            <strong>index.html</strong>
            <button
              disabled={!work.source.trim()}
              className={styles.link}
              onClick={() => setPreview(preview ? '' : work.source)}
            >
              <Play size={15} />
              {preview ? '코드로 돌아가기' : '실행하기'}
            </button>
          </div>
          {preview ? (
            <iframe
              title="내 웹앱 실행 결과"
              sandbox="allow-scripts"
              srcDoc={SECURITY + preview}
            />
          ) : (
            <textarea
              aria-label="웹앱 코드"
              spellCheck={false}
              className={styles.code}
              value={work.source}
              readOnly={disabled || saving}
              placeholder="여기에 HTML 코드를 직접 작성하거나 붙여 넣을 수도 있어요."
              onChange={(e) => change({ source: e.target.value })}
            />
          )}
          <small>
            미리보기에서는 HTML에 포함된 CSS와 JavaScript만 실행합니다.
          </small>
        </>
      )}
    </div>
  );
}
