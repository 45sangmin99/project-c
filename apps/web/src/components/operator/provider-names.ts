import type { AdminMember } from '@project-c/contracts';

export const PROVIDER_NAMES: Readonly<Record<AdminMember['provider'], string>> =
  { google: 'Google', github: 'GitHub' };
