'use client';

import { useEffect, useState } from 'react';
import { Button } from '../ui/button';
import { BackLink } from '../ui/layout';
import { loadValue, persist } from './attempt-store';
import { draftSchema } from './attempt-schema';
import { savePracticeRecord } from './practice-record';
import { createStudio, type Studio } from './solver';
import { submissionError } from './submission-fields';
import { tossFields, tossMaterials } from './toss-materials';

const id = 'toss-scheduling';
const href = '/problems/' + id;
const draftKey = 'project-c:solver:practice:' + id;
const [scenario, , links, ...notes] = tossMaterials.sections;

export function TossPractice({ owner }: { readonly owner: string }) {
  const [studio, setStudio] = useState<Studio>();
  const [submitted, setSubmitted] = useState(false);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [validate, setValidate] = useState(false);
  useEffect(() => {
    let active = true;
    void loadValue(owner, draftKey)
      .then((raw) => {
        const draft = draftSchema.nullable().parse(raw);
        if (active)
          setStudio(
            draft && !draft.submitted
              ? draft.studio
              : { ...createStudio(), files: [] },
          );
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, [owner]);

  const responses = studio?.responses ?? {};
  const errors = tossFields.map((field) =>
    submissionError(field, responses[field.label] ?? ''),
  );
  async function save(submit: boolean) {
    if (!studio || busy) return;
    if (submit) {
      setValidate(true);
      const index = errors.findIndex(Boolean);
      if (index >= 0) {
        document.getElementById('response-' + index)?.focus();
        return;
      }
    }
    setBusy(true);
    setMessage('');
    if (
      submit &&
      !(await savePracticeRecord(owner, id, {
        studio,
        submittedAt: Date.now(),
        usedSeconds: null,
        answers: [],
      }))
    ) {
      setMessage(
        '제출하지 못했어요. 로그인 상태를 확인하고 다시 시도해 주세요.',
      );
      setBusy(false);
      return;
    }
    const draft = {
      version: 4,
      studio,
      remaining: null,
      deadline: null,
      submitted: submit,
    };
    const saved = await persist(owner, draftKey, draft);
    if (submit) {
      if (!saved && !(await persist(owner, draftKey, draft))) {
        setSubmitted(true);
        return;
      }
      window.location.assign(href + '/result');
      return;
    }
    setMessage(
      saved ? '임시 저장했어요.' : '저장하지 못했어요. 다시 시도해 주세요.',
    );
    setBusy(false);
  }

  return (
    <main className="personal-page min-h-dvh bg-(--page-bg) text-ink">
      <div className="mx-auto max-w-[1160px] px-5 py-7 md:px-10">
        <BackLink href={href}>문제 상세</BackLink>
        <div className="mt-6 grid items-start gap-8 lg:grid-cols-[2fr_3fr] lg:gap-12">
          <article className="grid gap-4 leading-relaxed break-keep">
            <p className="label-field text-(--accent-ink)">
              {tossMaterials.client} · {tossMaterials.job}
            </p>
            <h1 className="title-page">{tossMaterials.title}</h1>
            <p className="font-semibold">{tossMaterials.request}</p>
            {scenario.items.map((item) => (
              <p key={item}>{item}</p>
            ))}
            {notes.map((section) => (
              <details
                key={section.title}
                className="border-t border-line pt-4"
              >
                <summary className="cursor-pointer font-semibold">
                  {section.title}
                </summary>
                <ul className="mt-3 grid list-disc gap-2 pl-5 text-cell">
                  {section.items.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </details>
            ))}
          </article>
          {submitted ? (
            <div role="status">
              <p>제출은 완료됐지만 이전 임시 저장 기록이 남아 있어요.</p>
              <a className="underline" href={href + '/result'}>
                내 제출 기록
              </a>
            </div>
          ) : failed ? (
            <p role="alert">
              저장한 답변을 불러오지 못했어요.{' '}
              <Button onClick={() => window.location.reload()}>
                다시 시도
              </Button>
            </p>
          ) : !studio ? (
            <p role="status">저장한 답변을 확인하고 있어요.</p>
          ) : (
            <form
              noValidate
              onSubmit={(event) => {
                event.preventDefault();
                void save(true);
              }}
              className="min-w-0 rounded-panel border border-line bg-surface p-5 md:p-8"
            >
              <fieldset disabled={busy} className="grid min-w-0 gap-5">
                {tossFields.map(({ label, kind }, index) => {
                  const error = validate && errors[index];
                  const props = {
                    id: 'response-' + index,
                    required: true,
                    value: responses[label] ?? '',
                    'aria-invalid': !!error,
                    'aria-describedby': error ? 'error-' + index : undefined,
                    className:
                      'w-full rounded-control border border-line bg-surface p-3 focus:outline-2 focus:outline-offset-1 focus:outline-green',
                    onChange: (
                      event: React.ChangeEvent<
                        HTMLInputElement | HTMLTextAreaElement
                      >,
                    ) => {
                      setMessage('');
                      setStudio({
                        ...studio,
                        responses: {
                          ...responses,
                          [label]: event.target.value,
                        },
                      });
                    },
                  };
                  return (
                    <div key={label} className="grid gap-2">
                      <label
                        htmlFor={props.id}
                        className="font-semibold break-keep"
                      >
                        {kind === 'answer' && (
                          <span className="mr-2 text-(--accent-ink)">
                            {index + 1}.
                          </span>
                        )}
                        {label}
                      </label>
                      {kind === 'url' ? (
                        <>
                          <p className="text-cell text-muted">
                            {links.items.join(' ')}
                          </p>
                          <input type="url" {...props} />
                        </>
                      ) : (
                        <textarea rows={3} {...props} />
                      )}
                      {error && (
                        <p
                          role="alert"
                          className="text-cell text-red-hover"
                          id={'error-' + index}
                        >
                          {error}
                        </p>
                      )}
                    </div>
                  );
                })}
                <p className="text-cell text-muted">
                  제출하면 Sphinx 계정의 최근 제출 기록이 갱신돼요.
                </p>
                <div className="flex flex-wrap items-center justify-end gap-3">
                  <span role="status" className="mr-auto text-cell">
                    {message}
                  </span>
                  <Button onClick={() => void save(false)}>임시 저장</Button>
                  <Button type="submit" variant="primary">
                    제출하기
                  </Button>
                </div>
              </fieldset>
            </form>
          )}
        </div>
      </div>
    </main>
  );
}
