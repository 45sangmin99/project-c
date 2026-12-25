'use client';

import { useState } from 'react';
import { ActivityRow } from '@/components/account/activity-row';
import { AlertsMenu } from '@/components/account/alerts-menu';
import { ProfileCard } from '@/components/account/profile-card';
import { ProfileMenu } from '@/components/account/profile-menu';
import { PopularPanel } from '@/components/community/popular-panel';
import { PostView } from '@/components/community/post-view';
import { Thread } from '@/components/community/thread';
import { Demo, Group, type DemoGroupProps } from './demo';
import styles from './gallery.module.css';
import { alerts, posts, TITLE } from './samples';

export function MemberDemos({ notify }: DemoGroupProps) {
  const [hasUnread, setHasUnread] = useState(true);
  const [firstPost] = posts;
  return (
    <>
      <Group title="계정">
        <Demo name="AlertsMenu, ProfileMenu" className={styles.menus}>
          <AlertsMenu
            alerts={alerts}
            hasUnread={hasUnread}
            onReadAll={() => setHasUnread(false)}
          />
          <ProfileMenu
            name="ljm"
            note="마친 응시 3회"
            onSignOut={() => notify('로그아웃했어요.')}
          />
        </Demo>
        <Demo name="ProfileCard" className={styles.narrow}>
          <ProfileCard name="ljm" completedCount={3} pausedCount={1} />
        </Demo>
        <Demo name="ActivityRow">
          <ActivityRow
            attemptId="3"
            title={TITLE}
            details={['보통', '개발', '남은 시간 1시간 12분']}
            state="paused"
          />
          <ActivityRow
            attemptId="2"
            title="겹치지 않는 회의 시간 찾기"
            details={['쉬움', '개발', '어제']}
            state="completed"
          />
        </Demo>
      </Group>
      <Group title="커뮤니티">
        <Demo name="Thread">
          {posts.map((post) => (
            <Thread key={post.id} post={post} />
          ))}
        </Demo>
        <Demo name="PopularPanel" className={styles.side}>
          <PopularPanel posts={posts} />
        </Demo>
        {firstPost && (
          <Demo name="PostView">
            <PostView post={firstPost} attemptState="paused" viewerName="ljm" />
          </Demo>
        )}
      </Group>
    </>
  );
}
