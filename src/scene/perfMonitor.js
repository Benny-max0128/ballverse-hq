// 效能面板（網址加 ?debug 才出現）。
// 分開記錄「靜態按需渲染」、「連續渲染 10 秒測試」（每格都重算陰影的壓力測試）
// 與第 3 階段的「自動巡迴」：球球用真的尋路與碰撞走過各房間，這才是實際遊玩的負擔。
// 第 4 階段加入「NPC 巡訪」（走到九位 NPC 旁邊）與 NPC 載入、模型統計，並依 iPhone 標準判定是否達標。
// 各項結果不可互相代替。
import { PROXIMITY } from '../interaction/proximity.js';
import { getNpcTourRoute } from '../interaction/tour.js';

const TEST_SECONDS = 10;
const TOUR_SECONDS = 30;
/** iPhone 驗收標準（使用者確認）：平均 ≥ 30 FPS、每秒最低 ≥ 24 FPS、95% 格時間 ≤ 50 ms。 */
export const TARGET = { avgFps: 30, minFps: 24, p95: 50 };

/** 依標準判定一次測試；回傳 { pass, misses: string[] }。 */
export function judge({ avgFps, minFps, p95 }) {
  const misses = [];
  if (!(avgFps >= TARGET.avgFps)) misses.push(`平均 ${avgFps.toFixed(1)} < ${TARGET.avgFps}`);
  if (!(minFps >= TARGET.minFps)) misses.push(`每秒最低 ${minFps} < ${TARGET.minFps}`);
  if (!(p95 <= TARGET.p95)) misses.push(`p95 ${p95.toFixed(1)} ms > ${TARGET.p95} ms`);
  return { pass: misses.length === 0, misses };
}

/** 一段時間內每格的時間點 → 平均 FPS、每秒最低 FPS、95% 格時間。 */
export function frameStats(frames, start, seconds) {
  const intervals = frames.slice(1).map((time, i) => time - frames[i]).sort((a, b) => a - b);
  const total = frames.length > 1 ? (frames[frames.length - 1] - frames[0]) / 1000 : 0;
  const whole = Math.max(1, Math.floor(seconds));
  const perSecond = new Array(whole).fill(0);
  for (const time of frames) {
    const second = Math.floor((time - start) / 1000);
    if (second >= 0 && second < whole) perSecond[second] += 1;
  }
  return {
    frames: frames.length,
    avgFps: total > 0 ? (frames.length - 1) / total : 0,
    minFps: Math.min(...perSecond),
    p95: intervals[Math.floor(intervals.length * 0.95)] ?? 0,
  };
}

const stat = (values) => ({
  avg: values.length ? values.reduce((a, b) => a + b, 0) / values.length : 0,
  max: values.length ? Math.max(...values) : 0,
});

function gpuName(renderer) {
  try {
    const gl = renderer.getContext();
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
  } catch {
    return '無法取得';
  }
}

function transferSummary() {
  const entries = performance.getEntriesByType('resource').filter((entry) => entry.name.startsWith(location.origin));
  const sum = (filter) => entries.filter(filter).reduce((total, entry) => total + (entry.transferSize || entry.encodedBodySize || 0), 0);
  const kb = (bytes) => `${(bytes / 1024).toFixed(1)} KB`;
  return {
    js: kb(sum((e) => e.name.endsWith('.js'))),
    css: kb(sum((e) => e.name.endsWith('.css'))),
    json: kb(sum((e) => e.name.endsWith('.json'))),
  };
}

export function createPerfMonitor(container, scene, { buildId, timings, play = null, npcs = null, onLayoutChange }) {
  const panel = document.createElement('section');
  panel.className = 'perf-panel';
  panel.setAttribute('aria-label', '效能資訊');
  // 手機預設收合，只留一顆「效能」鍵，不遮住畫面與名牌；點一下展開
  const header = document.createElement('button');
  header.type = 'button';
  header.className = 'perf-toggle';
  let collapsed = Math.min(innerWidth, innerHeight) <= 500;
  function setCollapsed(value) {
    collapsed = value;
    panel.classList.toggle('is-collapsed', collapsed);
    header.setAttribute('aria-expanded', String(!collapsed));
    header.textContent = collapsed ? '效能 ▸' : '效能 ▾';
    onLayoutChange?.();
  }
  let userToggled = false;
  header.addEventListener('click', () => {
    userToggled = true;
    setCollapsed(!collapsed);
  });
  // 沒有手動切換過時，畫面變小（手機、旋轉）自動收合，變大自動展開
  window.addEventListener('resize', () => {
    const small = Math.min(innerWidth, innerHeight) <= 500;
    if (!userToggled && small !== collapsed) setCollapsed(small);
  });
  const output = document.createElement('pre');
  const testButton = document.createElement('button');
  testButton.type = 'button';
  testButton.textContent = `連續渲染 ${TEST_SECONDS} 秒測試`;
  const copyButton = document.createElement('button');
  copyButton.type = 'button';
  copyButton.textContent = '複製報告';
  const tourButton = document.createElement('button');
  tourButton.type = 'button';
  tourButton.textContent = `自動巡迴 ${TOUR_SECONDS} 秒`;
  const routeButton = document.createElement('button');
  routeButton.type = 'button';
  routeButton.textContent = '完整路線測試';
  const npcButton = document.createElement('button');
  npcButton.type = 'button';
  npcButton.textContent = 'NPC 巡訪';
  const actions = document.createElement('div');
  actions.className = 'perf-actions';
  actions.append(...(play ? [tourButton, routeButton] : []), ...(play && npcs ? [npcButton] : []), testButton, copyButton);
  panel.append(header, output, actions);
  container.append(panel);
  setCollapsed(collapsed);

  let test = null; // { frames: number[], start, done, result }
  /** 自動巡迴的紀錄，以 'tour'（30 秒）、'route'（完整路線）與 'npc'（NPC 巡訪）分開。 */
  const tours = { tour: null, route: null, npc: null };
  const TOUR_NAMES = { tour: '巡迴', route: '路線', npc: 'NPC 巡訪' };
  let touring = null;

  function summary(bucket) {
    return {
      renders: bucket.renders,
      avgMs: bucket.renders ? bucket.totalMs / bucket.renders : 0,
      maxMs: bucket.maxMs,
      calls: bucket.calls,
      triangles: bucket.triangles,
    };
  }
  const staticSummary = () => summary(scene.stats.static);

  function environment() {
    const r = scene.renderer;
    return {
      userAgent: navigator.userAgent,
      screen: `${screen.width}×${screen.height}`,
      viewport: `${innerWidth}×${innerHeight}`,
      orientation: innerWidth >= innerHeight ? '橫式' : '直式',
      dpr: window.devicePixelRatio,
      pixelRatio: r.getPixelRatio(),
      canvas: `${r.domElement.width}×${r.domElement.height}`,
      gpu: gpuName(r),
      shadow: `${r.shadowMap.enabled ? '開' : '關'}，貼圖 ${scene.shadowSize ?? '—'}`,
      memory: `幾何 ${r.info.memory.geometries}、貼圖 ${r.info.memory.textures}`,
      systemReduced: matchMedia('(prefers-reduced-motion: reduce)').matches,
      gameReduced: npcs ? npcs.reducedMotion : null,
    };
  }

  function report() {
    const env = environment();
    const st = staticSummary();
    const files = transferSummary();
    const t = test?.result;
    const lines = [
      'BallVerse 總部｜效能報告',
      `日期：${new Date().toLocaleString('zh-TW', { timeZone: 'Asia/Taipei' })}`,
      `網址：${location.href}`,
      `版本：${buildId}`,
      '',
      '【測試環境】',
      `瀏覽器資訊：${env.userAgent}`,
      `GPU：${env.gpu}`,
      `螢幕：${env.screen}，視窗：${env.viewport}（${env.orientation}）`,
      `裝置像素比：${env.dpr}，實際繪圖倍率：${env.pixelRatio}，畫布：${env.canvas}`,
      `陰影：${env.shadow}；${env.memory}`,
      `減少動態效果：${(env.gameReduced ?? env.systemReduced) ? '開（角色不播動畫；工作人員改用文字提示打招呼）' : '關（角色會播待機、工作與揮手動畫）'}（系統設定：${env.systemReduced ? '開' : '關'}）`,
      '',
      '【載入】',
      `資料載入完成：${timings.dataMs?.toFixed(0) ?? '—'} ms；首次畫出 3D：${scene.stats.firstFrameAt?.toFixed(0) ?? '—'} ms（自開啟頁面起算）`,
      `下載量：JS ${files.js}、CSS ${files.css}、JSON ${files.json}`,
      '',
      '【靜態按需渲染】（畫面不動時不重畫；只有開啟、改尺寸、切回分頁時才畫）',
      `繪製次數：${st.renders}；每次 CPU 提交 平均 ${st.avgMs.toFixed(1)} ms、最長 ${st.maxMs.toFixed(1)} ms（第一次含建立著色器）`,
      `最近一格：繪製呼叫 ${st.calls}、三角形 ${st.triangles}`,
      '※ 靜態模式沒有 FPS 可言，不能代表角色移動時的效能。',
      '',
      `【連續渲染 ${TEST_SECONDS} 秒測試】（每格都重畫並重算陰影，模擬第 3 階段角色移動）`,
      t
        ? [
          `平均 ${t.avgFps.toFixed(1)} FPS、最低（每秒）${t.minFps} FPS、95% 格時間 ${t.p95.toFixed(1)} ms`,
          `每格 CPU 提交 平均 ${t.cpuAvgMs.toFixed(1)} ms；繪製呼叫 ${t.calls}、三角形 ${t.triangles}（含陰影）`,
          t.interrupted ? '⚠ 測試期間曾切到背景或鎖定螢幕，這次結果不可靠，請重測。' : '',
        ].filter(Boolean).join('\n')
        : '尚未執行',
      '',
      ...(play ? tourLines('tour', `【自動巡迴 ${TOUR_SECONDS} 秒】（真的尋路與碰撞，依序走過各房間；30 秒走不完全部區域）`) : []),
      ...(play ? tourLines('route', '【完整路線測試】（大廳 → 六間房 → 室外球場，一般速度 3.2 m/s 走完為止）') : []),
      ...(play && npcs ? tourLines('npc', '【NPC 巡訪】（依序走到九位 NPC 旁邊的聊天距離內：揮手、名字、完整模型與動作都會出現）') : []),
      ...(npcs ? npcLines() : []),
      '【觀察】（請補充：是否破版、閃爍、招牌是否清楚、發燙或卡頓）',
    ];
    return lines.join('\n');
  }

  function tourLines(key, heading) {
    const t = tours[key];
    if (!t?.result) return [heading, t ? '測試中…' : '尚未執行', ''];
    const r = t.result;
    const tr = r.tour;
    const drops = r.drops.length
      ? r.drops.map((d) => `${d.from}→${d.to}（近 2 秒平均 ${d.avgMs.toFixed(0)} ms）`).join('、')
      : '沒有';
    return [
      heading,
      `平均 ${r.avgFps.toFixed(1)} FPS、最低（每秒）${r.minFps} FPS、95% 格時間 ${r.p95.toFixed(1)} ms；共 ${r.frames} 格`,
      `每格 CPU 提交 平均 ${r.cpuAvgMs.toFixed(1)} ms；繪製呼叫 最多 ${r.calls}、三角形 最多 ${r.triangles}`,
      `尋路計算 ${tr.pathMs.length} 次：平均 ${r.path.avg.toFixed(2)} ms、最長 ${r.path.max.toFixed(2)} ms（導航格子建立 ${r.navBuildMs.toFixed(0)} ms）`,
      `自動降低繪圖倍率：${drops}；結束時倍率 ${r.pixelRatio}`,
      `走了 ${tr.distance.toFixed(1)} m，遊戲時間 ${tr.elapsed.toFixed(1)} 秒（實際 ${r.realSeconds.toFixed(1)} 秒；每格最多算 0.1 秒，低於 10 FPS 時遊戲會變慢）`,
      `到達：${tr.reached.join('、') || '—'}${tr.failed.length ? `；失敗：${tr.failed.join('、')}` : ''}`,
      `經過區域：${tr.zones.join(' → ') || '—'}`,
      `卡住後重新規劃 ${tr.replans} 次、被擋住停下 ${tr.blocked} 次；碰撞重疊最大 ${(r.maxPenetration * 1000).toFixed(2)} mm`,
      ...(r.npc ? [`NPC：同時播動作最多 ${r.npc.live} 位、完整模型最多 ${r.npc.near} 位；揮手觸發 ${r.npc.waves} 次、實際播放 ${r.npc.played} 次、打招呼提示 ${r.npc.hints} 次`] : []),
      verdictLine(r),
      tr.cancelled ? '⚠ 測試被手動操作或切到背景中斷，這次結果不可靠，請重測。' : '',
      tr.timedOut ? `（到 ${TOUR_SECONDS} 秒停止）` : '',
      '',
    ].filter((line, i, all) => line !== '' || i === all.length - 1);
  }

  function verdictLine(r) {
    const { pass, misses } = judge(r);
    return `判定（iPhone 標準：平均 ≥ ${TARGET.avgFps}、每秒最低 ≥ ${TARGET.minFps} FPS、p95 ≤ ${TARGET.p95} ms）：${pass ? '✅ 達標' : `❌ 未達標（${misses.join('；')}）`}；只代表這台裝置這一次的結果`;
  }

  function npcLines() {
    const st = npcs.cast.stats();
    const t = npcs.timeline;
    const ms = (value) => (value === null || value === undefined ? '—' : `${value.toFixed(0)} ms`);
    return [
      '【NPC】',
      `建立 ${st.built}/${st.total} 位：首次畫出 3D ${ms(scene.stats.firstFrameAt)} → 開始建立 ${ms(t.scheduledAt)} → 全部完成 ${ms(t.readyAt)}（自開啟頁面起算）`,
      `每位建立 平均 ${(st.built ? st.buildMs / st.built : 0).toFixed(1)} ms、最長 ${st.maxBuildMs.toFixed(1)} ms（一次只建一位，中間讓畫面先畫）`,
      `三角形：完整模型合計 ${st.nearTriangles}、簡化模型合計 ${st.farTriangles}；目前完整 ${st.levels.near} 位、簡化 ${st.levels.far} 位、播動作 ${st.live} 位`,
      `揮手：工作人員接近觸發 ${npcs.stats.waves} 次；實際播放揮手動畫 ${npcs.stats.wavesPlayed} 次（含聊天開始時的打招呼 ${npcs.stats.chatWaves} 次）；打招呼文字提示 ${npcs.stats.hints} 次（兩種模式都會顯示）`,
      `互動：聊天 ${npcs.stats.chats} 次、點 NPC 走過去 ${npcs.stats.approaches} 次（失敗 ${npcs.stats.approachFailed}）`,
      '',
    ];
  }

  function startTour(key) {
    if (!play || touring || (test && !test.result)) return;
    if (key === 'npc' && !npcs?.cast.ready) return;
    npcs?.closeChat();
    const before = { ...scene.stats.active };
    const record = {
      key,
      frames: [],
      start: performance.now(),
      before,
      drops: scene.stats.pixelRatioDrops.length,
      calls: 0,
      triangles: 0,
      result: null,
      npc: npcs ? { live: 0, near: 0, waves: npcs.stats.waves, played: npcs.stats.wavesPlayed, hints: npcs.stats.hints, sampledAt: 0 } : null,
    };
    tours[key] = record;
    touring = record;
    play.stats.maxPenetration = 0;
    const route = key === 'npc' ? getNpcTourRoute(npcs.members, play.world.nav, play.mover.state, PROXIMITY.enter - 0.08) : undefined;
    play.startTour({
      limitSeconds: key === 'tour' ? TOUR_SECONDS : Infinity,
      route,
      onDone: (tour) => {
        const seconds = (performance.now() - record.start) / 1000;
        const after = scene.stats.active;
        const renders = after.renders - before.renders;
        record.result = {
          ...frameStats(record.frames, record.start, seconds),
          realSeconds: seconds,
          cpuAvgMs: renders ? (after.totalMs - before.totalMs) / renders : 0,
          calls: record.calls,
          triangles: record.triangles,
          path: stat(tour.pathMs),
          navBuildMs: play.world.buildMs,
          drops: scene.stats.pixelRatioDrops.slice(record.drops),
          pixelRatio: scene.renderer.getPixelRatio(),
          maxPenetration: play.stats.maxPenetration,
          tour: { ...tour, pathMs: [...tour.pathMs] },
          npc: record.npc ? { live: record.npc.live, near: record.npc.near, waves: npcs.stats.waves - record.npc.waves, played: npcs.stats.wavesPlayed - record.npc.played, hints: npcs.stats.hints - record.npc.hints } : null,
        };
        touring = null;
        draw();
      },
    });
    draw();
  }

  tourButton.addEventListener('click', () => startTour('tour'));
  routeButton.addEventListener('click', () => startTour('route'));
  npcButton.addEventListener('click', () => startTour('npc'));

  function draw() {
    lastDraw = performance.now();
    const st = staticSummary();
    const lines = [
      `模式：${test && !test.result ? '連續渲染測試中…' : touring ? '自動巡迴中…' : '按需渲染（不動不畫）'}`,
      `靜態繪製 ${st.renders} 次，最近 ${scene.stats.lastMs.toFixed(1)} ms`,
      `繪製呼叫 ${st.calls}、三角形 ${st.triangles}`,
      `畫布 ${scene.renderer.domElement.width}×${scene.renderer.domElement.height}（倍率 ${scene.renderer.getPixelRatio()}）`,
    ];
    if (touring) {
      const t = play.tour?.result;
      lines.push(`${TOUR_NAMES[touring.key]}：${t ? t.elapsed.toFixed(0) : 0} 秒，到達 ${t?.reached.length ?? 0} 處`);
    }
    if (npcs) {
      const st = npcs.cast;
      lines.push(st.ready ? `NPC ${st.actors.length} 位已就緒` : `NPC 建立中 ${st.actors.length}/${npcs.members.length}`);
    }
    for (const key of ['tour', 'route', 'npc']) {
      const r = tours[key]?.result;
      if (r) lines.push(`${TOUR_NAMES[key]}：平均 ${r.avgFps.toFixed(1)}、最低 ${r.minFps} FPS、p95 ${r.p95.toFixed(0)} ms ${judge(r).pass ? '✅' : '❌'}`);
    }
    if (test) {
      const elapsed = (performance.now() - test.start) / 1000;
      lines.push(test.result
        ? `連續測試：平均 ${test.result.avgFps.toFixed(1)} FPS，最低 ${test.result.minFps} FPS`
        : `連續測試：${elapsed.toFixed(0)} / ${TEST_SECONDS} 秒`);
    }
    output.textContent = lines.join('\n');
  }

  function finishTest() {
    scene.setContinuous(false);
    const frames = test.frames;
    const intervals = frames.slice(1).map((time, i) => time - frames[i]).sort((a, b) => a - b);
    const total = (frames[frames.length - 1] - frames[0]) / 1000;
    const perSecond = new Map(Array.from({ length: TEST_SECONDS }, (_, second) => [second, 0]));
    for (const time of frames) {
      const second = Math.floor((time - test.start) / 1000);
      if (second < TEST_SECONDS) perSecond.set(second, (perSecond.get(second) ?? 0) + 1);
    }
    const after = scene.stats.continuous;
    const cpuRenders = after.renders - test.before.renders;
    test.result = {
      frames: frames.length,
      cpuAvgMs: cpuRenders ? (after.totalMs - test.before.totalMs) / cpuRenders : 0,
      avgFps: total > 0 ? (frames.length - 1) / total : 0,
      minFps: Math.min(...perSecond.values()),
      p95: intervals[Math.floor(intervals.length * 0.95)] ?? 0,
      calls: scene.stats.calls,
      triangles: scene.stats.triangles,
      interrupted: Boolean(test.interrupted),
    };
    draw();
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && test && !test.result) test.interrupted = true;
  });

  testButton.addEventListener('click', () => {
    if ((test && !test.result) || touring) return;
    const before = { ...scene.stats.continuous };
    test = { frames: [], start: performance.now(), result: null, before };
    scene.setContinuous(true);
  });

  copyButton.addEventListener('click', async () => {
    const text = report();
    try {
      await navigator.clipboard.writeText(text);
      copyButton.textContent = '已複製';
    } catch {
      const area = document.createElement('textarea');
      area.value = text;
      area.className = 'perf-report';
      panel.append(area);
      area.select();
      copyButton.textContent = '請手動複製下方文字';
    }
    setTimeout(() => { copyButton.textContent = '複製報告'; }, 2500);
  });

  let lastDraw = 0;
  draw();
  return {
    onRender() {
      const now = performance.now();
      if (test && !test.result) {
        test.frames.push(now);
        if (now - test.start >= TEST_SECONDS * 1000) finishTest();
      }
      if (touring) {
        touring.frames.push(now);
        touring.calls = Math.max(touring.calls, scene.stats.calls);
        touring.triangles = Math.max(touring.triangles, scene.stats.triangles);
        if (touring.npc && now - touring.npc.sampledAt > 200) {
          touring.npc.sampledAt = now;
          let live = 0;
          let near = 0;
          for (const actor of npcs.cast.actors) {
            if (actor.live) live += 1;
            if (actor.model.lod === 'near') near += 1;
          }
          touring.npc.live = Math.max(touring.npc.live, live);
          touring.npc.near = Math.max(touring.npc.near, near);
        }
      }
      // 面板文字每秒更新幾次就好，避免每格改 DOM
      if (now - lastDraw > 250 || !touring) draw();
    },
    /** @param {'tour' | 'route' | 'npc'} key */
    startTour,
    tours,
    report,
    get testResult() {
      return test?.result ?? null;
    },
    startTest() {
      testButton.click();
    },
  };
}
