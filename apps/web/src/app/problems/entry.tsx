'use client';
import { useEffect, useState } from 'react';
import { Check, Settings2, LoaderCircle } from 'lucide-react';
import { launchDraft } from '@/grading';
import { Modal, Coin } from '@/common';
import { type Problem, usesWorkspace } from '@/catalog';
import {
  DEFAULT_SETUP,
  type Setup,
  toggleSelection,
  useLearner,
} from '@/session';
import {
  SKILLS,
  TOOLS,
  PRESETS,
  getConflict,
  summarizeSetup,
} from '@/environment';

function Settings({
  problem,
  initial,
  onApply,
  onCancel,
}: {
  problem: Problem;
  initial: Setup;
  onApply: (setup: Setup) => void;
  onCancel: () => void;
}) {
  const { profile, setProfile } = useLearner();
  const presets: Record<string, Setup> = profile.preset
    ? { ...PRESETS, '내 저장 설정': profile.preset }
    : PRESETS;
  const [setup, setSetup] = useState(initial);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const skills = [...SKILLS, ...profile.skills];
  const hasDuplicate = skills.some((skill) => skill.name === name.trim());
  function addSkill() {
    if (!name.trim() || !description.trim() || hasDuplicate) {
      return;
    }
    const skill = { name: name.trim(), description: description.trim() };
    setProfile((current) => ({
      ...current,
      skills: [...current.skills, skill],
    }));
    edit({ skills: [...setup.skills, skill.name] });
    setName('');
    setDescription('');
  }
  const [preset, setPreset] = useState(
    Object.keys(presets).find((key) => presets[key] === initial) ?? '직접 설정',
  );
  const conflict = getConflict(problem, setup);
  function edit(change: Partial<Setup>) {
    setSetup({ ...setup, ...change });
    setPreset('직접 설정');
  }
  return (
    <>
      <h3>내 Skill</h3>
      <div>
        {skills.map((skill) => {
          const isRestricted =
            skill.name === '테스트 설계' && problem.type !== '코테';
          const active = setup.skills.includes(skill.name);
          return (
            <label className="switch-row between" key={skill.name}>
              <span>
                <b>{skill.name}</b>
                <small>
                  {isRestricted
                    ? '코테 문제에서만 사용 가능'
                    : skill.description}
                </small>
              </span>
              <input
                type="checkbox"
                role="switch"
                aria-label={skill.name}
                checked={active}
                disabled={isRestricted && !active}
                onChange={() =>
                  edit({ skills: toggleSelection(setup.skills, skill.name) })
                }
              />
            </label>
          );
        })}
      </div>
      <details>
        <summary>개인 Skill 추가</summary>
        <div className="stack custom-skill">
          <input
            aria-label="Skill 이름"
            value={name}
            maxLength={36}
            onChange={(event) => setName(event.target.value)}
            placeholder="Skill 이름"
          />
          <textarea
            rows={2}
            aria-label="Skill 설명"
            value={description}
            maxLength={500}
            onChange={(event) => setDescription(event.target.value)}
            placeholder="Agent에게 적용할 지침"
          />
          {hasDuplicate && <small>이미 사용 중인 이름입니다.</small>}
          <button
            disabled={!name.trim() || !description.trim() || hasDuplicate}
            className="secondary compact"
            onClick={addSkill}
          >
            내 Skill에 저장
          </button>
        </div>
      </details>
      <h3>Harness</h3>
      <div className="form-pair">
        <label>
          내 프리셋
          <select
            value={preset}
            onChange={(event) => {
              const name = event.target.value;
              setPreset(name);
              if (presets[name]) {
                setSetup(presets[name]);
              }
            }}
          >
            {[...Object.keys(presets), '직접 설정'].map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
        </label>
        <label>
          Agent 실행 방식
          <select
            value={setup.mode}
            onChange={(event) => edit({ mode: event.target.value })}
          >
            <option>읽기 전용</option>
            <option>단계별 승인</option>
            <option>자동 실행</option>
          </select>
        </label>
      </div>
      <div className="category">
        {TOOLS.map((tool) => (
          <button
            className="choice compact"
            key={tool}
            aria-pressed={setup.tools.includes(tool)}
            onClick={() => edit({ tools: toggleSelection(setup.tools, tool) })}
          >
            <Check size={15} />
            {tool}
          </button>
        ))}
      </div>
      <div className="notice">
        <b>적용 미리보기</b>
        <p>{summarizeSetup(setup)}</p>
      </div>
      <button
        className="text-link"
        disabled={!!conflict || preset === '내 저장 설정'}
        onClick={() => {
          setProfile((current) => ({ ...current, preset: setup }));
          setPreset('내 저장 설정');
        }}
      >
        {preset === '내 저장 설정'
          ? '내 프리셋에 저장됨'
          : '현재 설정을 내 프리셋에 저장'}
      </button>
      {conflict && (
        <div role="alert" className="warning">
          {conflict}
        </div>
      )}
      <div className="actions">
        <button className="secondary" onClick={onCancel}>
          취소
        </button>
        <button
          className="primary"
          disabled={Boolean(conflict)}
          onClick={() => onApply(setup)}
        >
          이 응시에 적용
        </button>
      </div>
    </>
  );
}

type EntryProps = {
  problem: Problem;
  isRetry: boolean;
  onClose: () => void;
  onStart: () => void;
};
export function Entry({ problem, isRetry, onClose, onStart }: EntryProps) {
  const { profile, setProfile } = useLearner();
  const [step, setStep] = useState<'안내' | '설정' | '배정' | '실패'>('안내');
  const draft = profile.drafts[problem.id];
  const [setup, setSetup] = useState<Setup>(draft?.setup ?? DEFAULT_SETUP);
  const hasEnvironment = usesWorkspace(problem);
  const hasFunds = !!draft || profile.balance >= problem.fee;

  function start() {
    if (!hasFunds) {
      return;
    }
    if (draft) {
      onStart();
      return;
    }
    setProfile((current) => {
      const allocation = launchDraft(current.balance, problem, setup);
      if (current.drafts[problem.id] || !allocation) {
        return current;
      }
      return {
        ...current,
        balance: allocation.balance,
        drafts: { ...current.drafts, [problem.id]: allocation.draft },
      };
    });
    onStart();
  }
  useEffect(() => {
    if (step !== '배정') {
      return;
    }
    const timer = setTimeout(() => {
      if (!navigator.onLine) {
        setStep('실패');
        return;
      }
      start();
    }, 900);
    return () => clearTimeout(timer);
  }, [step]);
  return (
    <Modal
      title={
        step === '설정'
          ? 'Skill·Harness 설정'
          : step === '안내'
            ? '응시 안내'
            : '가상환경 배정'
      }
      onClose={onClose}
    >
      {step === '설정' ? (
        <Settings
          problem={problem}
          initial={setup}
          onCancel={() => setStep('안내')}
          onApply={(value) => {
            setSetup(value);
            setStep('안내');
          }}
        />
      ) : step === '배정' ? (
        <div role="status" className="empty">
          <LoaderCircle className="spin blue" />
          가상환경을 준비하고 있어요.
          <button className="secondary" onClick={onClose}>
            취소
          </button>
        </div>
      ) : step === '실패' ? (
        <>
          <div role="alert" className="warning">
            연결을 확인해 주세요. 설정은 유지되며 토큰은 차감되지 않았습니다.
          </div>
          <div className="actions">
            <button className="secondary" onClick={() => setStep('설정')}>
              설정 변경
            </button>
            <button className="primary" onClick={() => setStep('배정')}>
              다시 시도
            </button>
          </div>
        </>
      ) : (
        <>
          <h3>{problem.title}</h3>
          <div className="between">
            <span>예상 시간 {problem.minutes}분</span>
            <b>통과 기준 {problem.solution ? 100 : 70}점</b>
          </div>
          <div className="between">
            <span>보유 {profile.balance} 토큰</span>
            <b className="line">
              <Coin />
              {draft ? '추가 비용 없음' : problem.fee + ' 토큰 차감'}
            </b>
          </div>
          {hasEnvironment && (
            <div className="notice">
              <b>Skill·Harness</b>
              <p>{summarizeSetup(setup)}</p>
            </div>
          )}
          <small>
            {draft
              ? '저장된 답안과 경과 시간을 불러옵니다.'
              : hasEnvironment
                ? '배정이 완료되면 응시료가 차감되고 타이머가 시작됩니다. 가상환경과 채점은 모의로 진행됩니다.'
                : '시작 시 응시료가 차감됩니다.'}
          </small>
          {!hasFunds && (
            <div role="alert" className="warning">
              토큰이 부족합니다. 진행 중인 풀이는 내 활동에서 무료로 이어갈 수
              있습니다.
            </div>
          )}
          <div className="actions">
            {hasEnvironment && !draft && (
              <button className="secondary" onClick={() => setStep('설정')}>
                <Settings2 size={17} />
                Skill·Harness 설정
              </button>
            )}
            <button
              className="primary"
              disabled={!hasFunds}
              onClick={() =>
                hasEnvironment && !draft ? setStep('배정') : start()
              }
            >
              {draft ? '이어서 풀기' : isRetry ? '다시 응시' : '응시 시작'}
            </button>
          </div>
        </>
      )}
    </Modal>
  );
}
