// 場景外觀設定。部門主色來自 company.json；老闆室不在部門清單內，金色依第 2 階段決定放在這裡。
export const BOSS_THEME = { title: '老闆室', color: '#B89B58' };

export const FLOORS = {
  slate: { color: '#5b6b82', texture: null },
  tile: { color: '#e9efee', texture: 'tiles', tile: 0.8 },
  lightWood: { color: '#e2c08f', texture: 'planks', tile: 2.4 },
  darkWood: { color: '#6a4a3a', texture: 'planks', tile: 2.4 },
  royalWood: { color: '#6b3d25', texture: 'planks', tile: 2.4 },
  blush: { color: '#f6d7e3', texture: null },
  corridor: { color: '#d8b07c', texture: 'planks', tile: 2.4 },
  lobby: { color: '#cfa36d', texture: 'planks', tile: 2.4 },
};

export const COLORS = {
  background: '#f3e6d3',
  ground: '#9cc27a',
  groundDark: '#86b067',
  soil: '#7a5236',
  plinth: '#6e4a33',
  wall: '#f3ebdf',
  wallSide: '#e4d7c4',
  baseboard: '#8a5a3a',
  path: '#d9cbb4',
  court: '#c8743f',
  courtPaint: '#a95a2e',
  courtLine: '#fbf7ef',
  courtEdge: '#3f6f45',
  ramp: '#cdbb9d',
  curb: '#a8957a',
  hedge: '#3f8a4a',
  hedgeLight: '#4f9d58',
};
