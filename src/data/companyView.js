// 總管的公司介紹（純邏輯）：只用 company.json 既有欄位，不新增欄位、不寫死內容。
// 公司名、使命、老闆、總管，以及五個部門與各部門長（依資料檔順序）。

export function introModel(data) {
  const { company, departments } = data;
  return {
    name: company.name,
    mission: company.mission,
    owner: company.owner,
    manager: company.manager,
    departments: departments.map((department) => ({ id: department.id, name: department.name, leader: department.leader })),
  };
}
