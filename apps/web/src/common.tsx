'use client';
import { useState, useEffect, useRef, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Bookmark,
  ChevronDown,
  X,
  Check,
  SlidersHorizontal,
  UserRound,
  Building2,
  BookOpen,
  Target,
} from 'lucide-react';
import { GOALS, type Problem } from './catalog';
import { useLearner, toggleSelection } from './session';

export function Modal({
  title,
  children,
  onClose,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = dialogRef.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  return (
    <dialog
      ref={dialogRef}
      aria-label={title}
      onCancel={onClose}
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <section className="dialog-body">
        <div className="between">
          <h2>{title}</h2>
          <button className="icon" aria-label="닫기" onClick={onClose}>
            <X />
          </button>
        </div>
        {children}
      </section>
    </dialog>
  );
}
export function Coin() {
  return (
    <span className="coin" aria-label="토큰">
      T
    </span>
  );
}
export function BookmarkButton({ problem }: { problem: Problem }) {
  const { profile, setProfile } = useLearner();
  const active = profile.bookmarks.includes(problem.id);
  return (
    <button
      aria-label={problem.title + ' 북마크'}
      aria-pressed={active}
      className="bookmark icon"
      onClick={() =>
        setProfile((current) => ({
          ...current,
          bookmarks: toggleSelection(current.bookmarks, problem.id),
        }))
      }
    >
      <Bookmark size={19} fill={active ? 'currentColor' : 'none'} />
    </button>
  );
}
export function GoalsButton() {
  const [isOpen, setIsOpen] = useState(false);
  const { profile, setProfile } = useLearner();
  const [goals, setGoals] = useState(profile.goals);
  return (
    <>
      <button
        className="secondary compact"
        onClick={() => {
          setGoals(profile.goals);
          setIsOpen(true);
        }}
      >
        <SlidersHorizontal size={16} />
        역량 설정
      </button>
      {isOpen && (
        <Modal title="내 학습 목표" onClose={() => setIsOpen(false)}>
          <p>
            키우고 싶은 역량을 모두 선택하세요. 선택을 해제하면 인기 문제를
            보여드려요.
          </p>
          <div className="goal-grid">
            {GOALS.map((goal) => (
              <button
                className="choice between"
                aria-pressed={goals.includes(goal)}
                key={goal}
                onClick={() => setGoals(toggleSelection(goals, goal))}
              >
                {goal}
                <Check size={17} />
              </button>
            ))}
          </div>
          <button
            className="primary full"
            onClick={() => {
              setProfile((current) => ({ ...current, goals }));
              setIsOpen(false);
            }}
          >
            저장하기
          </button>
        </Modal>
      )}
    </>
  );
}
const NAV = [
  ['/', '홈'],
  ['/market', '오픈마켓'],
  ['/activity', '내 활동'],
  ['/admin', '기업 관리'],
];
export function Header() {
  const path = usePathname();
  const { profile } = useLearner();
  const [isOpen, setIsOpen] = useState(false);
  return (
    <header className="site-header">
      <div className="wrap header-row">
        <Link href="/" className="logo">
          <svg viewBox="0 0 40 40" width="35" aria-hidden="true">
            <rect width="40" height="40" rx="11" fill="#2463f4" />
            <path
              d="m10 12 8 8-8 8m12 0h9"
              fill="none"
              stroke="white"
              strokeWidth="3.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d="M28 6Q29 11 34 12Q29 13 28 18Q27 13 22 12Q27 11 28 6"
              fill="white"
            />
          </svg>
          AI 백준
        </Link>
        <nav aria-label="주 메뉴">
          {NAV.map(([href, label]) => (
            <Link
              href={href}
              key={href}
              aria-current={
                (path.startsWith('/problems') ? '/market' : path) === href
                  ? 'page'
                  : undefined
              }
            >
              {href === '/admin' && <Building2 size={17} />}
              {label}
            </Link>
          ))}
        </nav>
        <div className="account">
          <Link href="/activity" className="tokens">
            <Coin />
            {profile.balance.toLocaleString('ko-KR')}
            <span>토큰</span>
          </Link>
          <button
            className="user"
            onClick={() => setIsOpen(true)}
            aria-label="내 계정"
          >
            <span className="avatar">
              <UserRound size={21} />
            </span>
            <b>지우</b>
            <ChevronDown size={15} />
          </button>
        </div>
      </div>
      {isOpen && (
        <Modal title="내 계정" onClose={() => setIsOpen(false)}>
          <div className="between">
            <h3>지우</h3>
            <span className="line">
              <Coin />
              {profile.balance} 토큰
            </span>
          </div>
          <div className="line">
            <Target size={18} />
            {profile.goals.join(' · ') || '목표 미설정'}
          </div>
          <Link
            className="secondary"
            href="/activity"
            onClick={() => setIsOpen(false)}
          >
            <BookOpen size={17} />내 활동과 학습 목표
          </Link>
          <small>연습용 계정입니다. 기록은 이 브라우저에 저장됩니다.</small>
        </Modal>
      )}
    </header>
  );
}
