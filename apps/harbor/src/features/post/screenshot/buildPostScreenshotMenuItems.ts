import type { ActionMenuItem } from '@/src/common/components/ActionMenu/ActionMenuSheet';
import type { PostData } from '@/src/common/lib/polycentric-hooks/helpers';
import { openPostScreenshotSheet } from './openPostScreenshotSheet';

export function buildPostScreenshotMenuItems(
  post: PostData,
): (ActionMenuItem | false)[] {
  return [
    {
      label: 'Screenshot',
      icon: 'image',
      onPress: () => openPostScreenshotSheet(post),
    },
  ];
}
