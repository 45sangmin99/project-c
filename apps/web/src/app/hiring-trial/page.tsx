'use client';
import { useEffect, useState } from 'react';
import s from './trial.module.css';
type Info = { title: string; started: boolean; submitted: boolean };
async function send(action: string, fields = {}): Promise<Info> {
  const response = await fetch('/api/hiring-trial', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ token: location.hash.slice(1), action, ...fields }),
  });
  if (!response.ok) throw new Error();
  return response.json();
}
export default function Trial() {
  const [info, setInfo] = useState<Info>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    send('read')
      .then((result) => {
        if (active) setInfo(result);
      })
      .catch(() => {
        if (active) setError('응시 링크를 확인해 주세요.');
      });
    const reload = () => location.reload();
    window.addEventListener('hashchange', reload);
    return () => {
      active = false;
      window.removeEventListener('hashchange', reload);
    };
  }, []);
  async function act(action: string, fields = {}) {
    setBusy(true);
    setError('');
    try {
      setInfo(await send(action, fields));
      const channel = new BroadcastChannel('hiring-trial');
      channel.postMessage('refresh');
      channel.close();
    } catch {
      setError('처리하지 못했습니다. 응시 상태를 확인해 주세요.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className={s.page}>
      <small>Sphinx　 /　 AI 활용평가</small>
      {info ? (
        <>
          <p>{info.title}</p>
          {info.submitted ? (
            <>
              <h1>제출 완료</h1>
              <p>답안이 저장됐습니다. 이 창을 닫아도 됩니다.</p>
            </>
          ) : (
            <>
              <h1>중복 주문을 걸러 매출 집계하기</h1>
              {!info.started ? (
                <>
                  <p>
                    정산팀에서 매출 합계 검토를 요청했습니다. AI가 처리한 내역을
                    확인하고 수정 요청과 최종 합계를 제출하세요.
                  </p>
                  <button disabled={busy} onClick={() => act('start')}>
                    응시 시작
                  </button>
                </>
              ) : (
                <>
                  <table>
                    <thead>
                      <tr>
                        <th>주문 번호</th>
                        <th>결제 금액</th>
                        <th>AI 처리 내역</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr>
                        <td>B-41</td>
                        <td>12,000원</td>
                        <td>매출 반영</td>
                      </tr>
                      <tr>
                        <td>B-42</td>
                        <td>12,000원</td>
                        <td>중복 제외</td>
                      </tr>
                    </tbody>
                  </table>
                  <aside>
                    <b>AI</b>　결제 금액이 같은 주문을 제외했습니다. 합계는
                    12,000원입니다.
                  </aside>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const f = new FormData(e.currentTarget);
                      void act('submit', {
                        prompt: f.get('prompt'),
                        total: Number(f.get('total')),
                      });
                    }}
                  >
                    <label>
                      AI에 보낼 수정 요청
                      <textarea
                        name="prompt"
                        required
                        maxLength={1500}
                        rows={4}
                      />
                    </label>
                    <label>
                      수정 후 매출 합계 (원)
                      <input
                        type="number"
                        name="total"
                        min={0}
                        max={99999999}
                        required
                      />
                    </label>
                    <button disabled={busy}>제출하기</button>
                  </form>
                </>
              )}
            </>
          )}
        </>
      ) : (
        !error && '불러오는 중…'
      )}
      {error && <p role="alert">{error}</p>}
    </main>
  );
}
