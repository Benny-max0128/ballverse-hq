// 招牌與浮動名牌的文字，全部取自 company.json。
import { BOSS_ROOM_ID } from './layout.js';
import { BOSS_THEME } from './theme.js';

/** @returns {Map<string, { title: string, subtitle: string, color: string }>} 以房間 ID 為鍵 */
export function getRoomSignContent(data) {
  const content = new Map();
  for (const department of data.departments) {
    content.set(department.id, {
      title: department.name,
      subtitle: `部門長：${department.leader}`,
      color: department.color,
    });
  }
  content.set(BOSS_ROOM_ID, {
    title: BOSS_THEME.title,
    subtitle: `老闆：${data.company.owner}`,
    color: BOSS_THEME.color,
  });
  return content;
}
