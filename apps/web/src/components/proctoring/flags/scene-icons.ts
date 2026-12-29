import type { ProctoringFlag } from '@project-c/contracts';
import {
  IconAppWindow,
  IconDevicesPlus,
  IconUserOff,
  IconUserQuestion,
  IconUsers,
  IconUserShare,
  IconVideoOff,
  type Icon as TablerIcon,
} from '@tabler/icons-react';

export const SCENE_ICONS: Readonly<Record<ProctoringFlag['type'], TablerIcon>> =
  {
    'window-left': IconAppWindow,
    'monitor-added': IconDevicesPlus,
    'no-face': IconUserOff,
    'multiple-faces': IconUsers,
    'different-face': IconUserQuestion,
    'head-turned': IconUserShare,
    'recording-gap': IconVideoOff,
  };
