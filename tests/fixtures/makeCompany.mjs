// 測試用的「示範」資料，不是真實公司內容。每次呼叫都回傳全新的物件，可放心修改。
import { DEPARTMENT_IDS } from '../../src/data/validateCompany.js';

export function makeCompany() {
  return {
    schemaVersion: 1,
    company: { name: '示範公司', owner: '示範老闆', mission: '示範目標', manager: '示範總管' },
    departments: DEPARTMENT_IDS.map((id) => ({
      id,
      name: `示範部門 ${id}`,
      leader: '示範部門長',
      color: '#2563EB',
      job: '示範工作',
      where: [],
      tasks: [
        { id: `${id}-task-001`, title: '示範任務', status: 'todo', updated: '2026-12-29', where: '' },
      ],
      canDo: ['示範能力'],
      improve: [],
      quiz: [1, 2, 3].map((number) => ({
        id: `${id}-quiz-00${number}`,
        q: '示範題目',
        options: ['選項一', '選項二', '選項三'],
        answer: 0,
      })),
    })),
    gameDays: ['2026-12-30'],
    games: [
      {
        id: 'game-001',
        date: '2026-12-30',
        time: '12:10',
        homeTeam: '示範主隊',
        awayTeam: '示範客隊',
        homeScore: 0,
        awayScore: 0,
        quarter: 0,
        status: 'scheduled',
        liveUrl: '',
      },
    ],
  };
}
