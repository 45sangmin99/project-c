'use client';

import {
  IconArrowRight,
  IconInfoCircle,
  IconPlus,
  IconTrash,
  IconX,
} from '@tabler/icons-react';
import { useState } from 'react';
import { Avatar } from '@/components/ui/avatar';
import { BookmarkButton } from '@/components/ui/bookmark-button';
import { BrandMark } from '@/components/ui/brand-mark';
import {
  Button,
  IconButton,
  TextButton,
  TextLink,
} from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import {
  Field,
  FieldRow,
  FormLayout,
  Select,
  TextArea,
  TextInput,
} from '@/components/ui/fields';
import { Icon } from '@/components/ui/icon';
import {
  ActionRow,
  BackLink,
  EmptyState,
  HelperText,
  MetaLine,
  Note,
} from '@/components/ui/layout';
import { Pagination } from '@/components/ui/pagination';
import { SearchBox } from '@/components/ui/search-box';
import { SelectMenu } from '@/components/ui/select-menu';
import { Tabs } from '@/components/ui/tabs';
import { Demo, Group, type DemoGroupProps } from './demo';
import styles from './gallery.module.css';
import { TITLE } from './samples';

const ACTIVITY_TABS = [
  { value: 'paused', label: '이어서 풀기', count: 1 },
  { value: 'submitted', label: '제출 기록', count: 8 },
  { value: 'bookmarks', label: '북마크', count: 3 },
] as const;

const JOB_TABS = [
  { value: 'all', label: '전체' },
  { value: 'development', label: '개발' },
  { value: 'other', label: '비개발' },
] as const;

const DIFFICULTIES = [
  { value: 'easy', label: '쉬움' },
  { value: 'normal', label: '보통' },
  { value: 'hard', label: '어려움' },
] as const;

type ActivityTab = (typeof ACTIVITY_TABS)[number]['value'];
type JobTab = (typeof JOB_TABS)[number]['value'];
type Difficulty = (typeof DIFFICULTIES)[number]['value'];

export function UiDemos({ notify }: DemoGroupProps) {
  return (
    <>
      <Group title="탐색">
        <NavigationDemos />
      </Group>
      <Group title="동작과 입력">
        <ActionDemos notify={notify} />
      </Group>
      <Group title="안내와 브랜드">
        <Demo name="Note, HelperText" className={styles.stack}>
          <Note>제출한 뒤에는 작업 공간의 AI를 쓸 수 없습니다.</Note>
          <HelperText>
            로그인하는 동안에는 제한 시간이 흐르지 않습니다.
          </HelperText>
        </Demo>
        <Demo name="EmptyState">
          <EmptyState
            title="조건에 맞는 문제가 없어요"
            description="다른 검색어를 쓰거나 선택한 필터를 초기화해 보세요."
            action={
              <Button onClick={() => notify('전체 문제를 보여 줍니다.')}>
                전체 문제 보기
              </Button>
            }
          />
        </Demo>
        <Demo name="MetaLine (난이도)">
          <MetaLine>
            <span>쉬움</span>
            <span>보통</span>
            <span>어려움</span>
          </MetaLine>
        </Demo>
        <Demo name="BrandMark, Avatar" className={styles.row}>
          <BrandMark />
          <BrandMark size={56} />
          <Avatar name="ljm" size={34} />
          <Avatar name="고객센터 운영팀장" size={58} />
        </Demo>
      </Group>
    </>
  );
}

function NavigationDemos() {
  const [activityTab, setActivityTab] = useState<ActivityTab>('submitted');
  const [jobTab, setJobTab] = useState<JobTab>('all');
  const [page, setPage] = useState(1);
  return (
    <>
      <Demo name="Tabs">
        <Tabs
          label="내 활동"
          options={ACTIVITY_TABS}
          value={activityTab}
          onChange={setActivityTab}
        />
      </Demo>
      <Demo name="Tabs (chips)">
        <Tabs
          label="직무"
          variant="chips"
          options={JOB_TABS}
          value={jobTab}
          onChange={setJobTab}
        />
      </Demo>
      <Demo name="Pagination">
        <Pagination page={page} pageCount={3} onChange={setPage} />
      </Demo>
      <Demo name="BackLink">
        <BackLink href="/#problems">문제 목록</BackLink>
      </Demo>
    </>
  );
}

function ActionDemos({ notify }: DemoGroupProps) {
  const [isBookmarked, setIsBookmarked] = useState(false);
  const [difficulty, setDifficulty] = useState<Difficulty | null>(null);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  return (
    <>
      <Demo name="Button" className={styles.row}>
        <Button variant="primary">
          응시 준비하기
          <Icon icon={IconArrowRight} size={16} />
        </Button>
        <Button>저장 후 나가기</Button>
        <Button variant="subtle">더 보기</Button>
        <Button variant="danger">삭제하기</Button>
        <Button variant="primary" disabled>
          공개 신청
        </Button>
        <Button variant="primary" size="large">
          응시 시작
        </Button>
        <Button size="small">이어 하기</Button>
      </Demo>
      <Demo name="IconButton, BookmarkButton" className={styles.row}>
        <IconButton label="닫기">
          <Icon icon={IconX} size={22} />
        </IconButton>
        <IconButton label="고객 채팅 안내" isCompact>
          <Icon icon={IconInfoCircle} size={17} />
        </IconButton>
        <IconButton label="삭제" isCompact disabled>
          <Icon icon={IconTrash} size={16} />
        </IconButton>
        <BookmarkButton
          problemTitle={TITLE}
          isBookmarked={isBookmarked}
          onChange={setIsBookmarked}
        />
      </Demo>
      <Demo name="TextButton, TextLink" className={styles.row}>
        <TextButton onClick={() => notify('항목을 추가했어요.')}>
          <Icon icon={IconPlus} size={16} />
          평가 항목 추가
        </TextButton>
        <TextLink href="/">문제 풀기 →</TextLink>
      </Demo>
      <Demo name="SearchBox, SelectMenu" className={styles.row}>
        <SearchBox label="문제 번호 또는 제목 검색" />
        <SelectMenu
          label="난이도"
          options={DIFFICULTIES}
          value={difficulty}
          onChange={setDifficulty}
        />
      </Demo>
      <Demo name="Field, TextInput, Select, TextArea" className={styles.narrow}>
        <FormLayout action={() => notify('문제를 저장했어요.')}>
          <Field label="문제 제목">
            <TextInput
              name="title"
              placeholder="문제 제목을 입력하세요"
              required
            />
          </Field>
          <FieldRow>
            <Field label="직무">
              <Select name="job">
                <option>개발</option>
                <option>비개발</option>
              </Select>
            </Field>
            <Field label="제한 시간 (분)">
              <TextInput type="number" name="minutes" defaultValue={90} />
            </Field>
          </FieldRow>
          <Field label="고객의 의뢰">
            <TextArea
              name="request"
              rows={3}
              placeholder="고객이 처음 할 말을 적어 주세요"
            />
          </Field>
          <ActionRow>
            <Button type="submit" variant="primary">
              저장하기
            </Button>
          </ActionRow>
        </FormLayout>
      </Demo>
      <Demo name="Dialog, Toast" className={styles.row}>
        <Button onClick={() => setIsDialogOpen(true)}>연습 기록 삭제</Button>
        <Button onClick={() => notify('풀이와 작업 파일을 저장했어요.')}>
          알림 문구 보기
        </Button>
        <Dialog
          title="연습 기록 삭제"
          isOpen={isDialogOpen}
          onClose={() => setIsDialogOpen(false)}
        >
          <p>
            이 연습의 파일, 고객과의 대화, 리포트를 모두 지웁니다. 지운 기록은
            되돌릴 수 없습니다.
          </p>
          <ActionRow>
            <Button onClick={() => setIsDialogOpen(false)}>취소</Button>
            <Button
              variant="danger"
              onClick={() => {
                setIsDialogOpen(false);
                notify('연습 기록을 지웠어요.');
              }}
            >
              삭제하기
            </Button>
          </ActionRow>
        </Dialog>
      </Demo>
    </>
  );
}
