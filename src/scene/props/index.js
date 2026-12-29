// 道具名稱對應建造函式。layout.js 的 prop 欄位必須在這裡找得到。
import * as common from './common.js';
import * as rooms from './rooms.js';
import * as outdoor from './outdoor.js';

export const PROP_BUILDERS = {
  ...rooms,
  hoop: outdoor.hoop,
  streetLamp: outdoor.streetLamp,
  officeChair: (g, { w, d }, ctx) => common.officeChair(g, w, d, { color: ctx.chairColor ?? '#334155' }),
  plant: (g, { w, d }) => common.plant(g, w, d),
  bench: (g, { w, d }) => common.bench(g, w, d),
  planter: (g, { w, d, h }) => common.planter(g, w, d, h),
  doormat: (g, { w, d }) => common.doormat(g, w, d),
  pillar: (g, { w, d, h }) => common.pillar(g, w, d, h),
};
