// 第 6B 階段：把營運內容接到 3D 總部：門口燈號牌與卡片、進公司摘要、老闆室白板與今日一件事。
// 第 6C 階段：扭蛋機的記憶小考、數據部比分大螢幕（牆上的畫面和面板用同一份內容）、比賽日的球場燈與白板橫幅。
// 內容與日期在 data/opsView.js（createOpsState）、data/scoreView.js、data/quizSession.js；判斷靠近在 opsWatch.js；介面在 ui/。
// 規則：
// - 按鈕優先權：開著的聊天或面板最優先；旁邊有可以聊天的 NPC 時只顯示聊天鍵（門口卡片與道具按鈕都收起）。
// - 面板開著：球球停下、輸入清空、搖桿與「看全景」收起；Esc、✕、「關閉」或點面板外面關閉，焦點回到按鈕。
// - 每格只做幾個比較，不產生物件、不要求重畫；3D 牌子只在日期或資料改變時重畫一次，比分牆只在顯示的場次或內容改變時重畫。
import { createOpsWatch, doorAreas, propAreas } from './opsWatch.js';
import { createOpsUi, SHORT_LANDSCAPE } from '../ui/opsUi.js';
import { createQuizUi, QUIZ_TEXT } from '../ui/quizUi.js';
import { createScoreUi } from '../ui/scoreUi.js';
import { aimFraction, FOLLOW } from '../scene/followCamera.js';

/** 進公司摘要顯示多久（ms）。 */
export const SUMMARY_MS = 5000;

/**
 * @param {{ scene: object, state: ReturnType<typeof import('../data/opsView.js').createOpsState>,
 *   score: ReturnType<typeof import('../data/scoreView.js').createScoreState>,
 *   quiz: ReturnType<typeof import('../data/quizSession.js').createQuizSession>, scoreTitle: string, hud: object,
 *   shell: HTMLElement, play: object, npcs: object, audio?: object, reducedMotion?: boolean,
 *   onPanelChange?: () => void, onSummaryChange?: () => void }} options
 *   scoreTitle：比分面板的標題（含數據部的名稱，來自資料）；onSummaryChange：摘要出現或收起（房間名牌要重新避開它）
 */
export function createOpsHub({
  scene, state, score, quiz, scoreTitle, hud, shell, play, npcs, audio = null, reducedMotion = false, onPanelChange, onSummaryChange,
}) {
  const watch = createOpsWatch({
    doors: doorAreas(state.model.signals.departments.map((department) => department.deptId)),
    props: propAreas(),
  });
  let dialog = null; // 'board' | 'today' | 'quiz' | 'score'
  let door = null; // 目前顯示卡片的部門 ID
  let prop = null; // 目前顯示按鈕的道具 ID
  let summary = 'pending'; // pending → shown → done（每次載入只顯示一次）
  let summaryTimer = 0;
  const stats = {
    doors: 0,
    doorsByDept: {},
    prompts: 0,
    panels: { board: 0, today: 0, quiz: 0, score: 0 },
    redraws: 0,
    /** 比分牆重畫幾次（和門口、白板的牌子分開算）。 */
    wall: 0,
    fits: 0,
    summary: { shownAt: null, hiddenAt: null, reason: null },
  };

  // 記憶小考：內容的高度會變（轉動 → 題目 → 結果），改變時鏡頭讓出的空間跟著重算
  const quizUi = createQuizUi({
    session: quiz,
    sound: (name) => audio?.play(name),
    reducedMotion,
    confettiHost: () => (dialog === 'quiz' ? ui.dialog : null),
    scroller: () => ui.body,
    onChange: () => {
      if (dialog !== 'quiz') return;
      ui.setHeader(quizUi.title);
      onPanelChange?.();
    },
  });
  const scoreUi = createScoreUi({ onStep: (delta) => score.step(delta) });

  const ui = createOpsUi({
    shell,
    hudRoot: hud.root,
    touch: hud.touch,
    onOpen: (kind) => openPanel(kind),
    onClose: () => closePanel(),
    onSummaryClose: () => hideSummary('close'),
    panels: {
      quiz: { content: quizUi.root, actions: [quizUi.again], closeText: QUIZ_TEXT.end },
      score: { content: scoreUi.root, actions: [scoreUi.nav] },
    },
  });

  /** 矮螢幕（手機橫式）卡片只列一項任務，不蓋到搖桿。 */
  const doorLimit = () => (innerHeight <= 500 ? 1 : 3);

  /**
   * 球球在畫面上可能出現的範圍（client px）：跟隨鏡頭的不動區加上球球大小，再和目前位置合併。
   * 卡片顯示時球球可能在門口範圍內走動，鏡頭只在球球離開不動區時才移動，所以用整個不動區算。
   */
  function ballZone() {
    const rect = play.playerRect();
    if (!rect) return null;
    const vp = scene.viewport;
    const box = scene.canvas.getBoundingClientRect();
    const aim = scene.rig.probe(play.mover.state).screen;
    const f = aimFraction(vp);
    const dz = FOLLOW.deadZone;
    return {
      x1: box.left + Math.min(rect.x, (f.x - dz.x) * vp.width - (aim.x - rect.x)),
      x2: box.left + Math.max(rect.x + rect.w, (f.x + dz.x) * vp.width + (rect.x + rect.w - aim.x)),
      y1: box.top + Math.min(rect.y, (f.y - dz.y) * vp.height - (aim.y - rect.y)),
      y2: box.top + Math.max(rect.y + rect.h, (f.y + dz.y) * vp.height + (rect.y + rect.h - aim.y)),
    };
  }

  // 搖桿的位置（手指按著時搖桿會移到手指下，所以用沒按著時量到的位置）
  let joystickBox = null;
  function joystickRect() {
    const base = hud.joystick?.base;
    if (!hud.touch || !base) return null;
    if (!base.classList.contains('is-active')) {
      const r = base.getBoundingClientRect();
      if (r.height) joystickBox = { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
    }
    return joystickBox;
  }

  /** 搖桿上緣：卡片下緣不能超過這裡（沒有搖桿為 null）。 */
  function floorY() {
    return joystickRect()?.top ?? null;
  }

  /**
   * 手機橫式（矮）卡片的第二個位置（client px）：球球範圍下方，左邊到搖桿右緣、右邊到「看全景」左緣，下緣對齊「看全景」。
   * 搖桿與「看全景」本身就依 safe area 擺放，所以量到的範圍已經避開瀏海與主畫面指示條。其他畫面（直式、桌面、平板）為 null。
   */
  function dockBox(zone) {
    const joy = joystickRect();
    if (!zone || !joy || !matchMedia(SHORT_LANDSCAPE).matches) return null;
    const view = hud.toggle?.getBoundingClientRect();
    if (!view || !view.width) return null;
    return { x1: joy.right, x2: view.left, y1: zone.y2, y2: view.bottom };
  }

  // 卡片位置依畫面大小與縮放決定：兩者改變時才重新排；球球走動時每 8 格檢查一次有沒有碰到卡片（平常只比較幾個數字）
  const fitted = { width: 0, height: 0, scale: 0, left: 0, top: 0, right: 0, bottom: 0, dx: 0, dy: 0, frame: 0 };
  function fitDoor(force = false) {
    if (!door) return;
    const vp = scene.viewport;
    const scale = scene.rig.scale;
    if (!force && vp.width === fitted.width && vp.height === fitted.height && Math.abs(scale - fitted.scale) < 0.01) return;
    fitted.width = vp.width;
    fitted.height = vp.height;
    fitted.scale = scale;
    const zone = ballZone();
    ui.fitDoor(zone, floorY(), dockBox(zone));
    const card = ui.doorRect;
    const box = scene.canvas.getBoundingClientRect();
    fitted.left = card ? card.left : 0;
    fitted.top = card ? card.top : 0;
    fitted.right = card ? card.right : 0;
    fitted.bottom = card ? card.bottom : 0;
    fitted.dx = box.left;
    fitted.dy = box.top;
    stats.fits += 1;
  }

  function doorTouchesBall() {
    const ball = play.playerRect();
    if (!ball || fitted.right <= fitted.left) return false;
    const x = fitted.dx + ball.x;
    const y = fitted.dy + ball.y;
    return x < fitted.right && fitted.left < x + ball.w && y < fitted.bottom && fitted.top < y + ball.h;
  }

  /** 門口燈號牌、白板、立牌與比賽日（白板橫幅、球場燈）：日期或資料改變時一起更新。 */
  function drawBoards(model) {
    scene.opsBoards.draw(model);
    scene.gameDayLights.set(model.gameDay.on);
    stats.redraws += 1;
    scene.requestRender();
  }

  /** 數據部的比分牆：顯示的內容真的改變才重畫貼圖。 */
  function drawWall(view) {
    if (!scene.scoreWall.draw(view)) return;
    stats.wall += 1;
    scene.requestRender();
  }

  function renderScore(view) {
    scoreUi.update(view);
    ui.setHeader(scoreTitle, view.notice);
  }

  // 日期或資料改變：3D 牌子重畫一次，開著的卡片與面板一起更新
  const offChange = state.onChange((model) => {
    drawBoards(model);
    if (door) {
      ui.showDoor(model.doors.get(door), doorLimit());
      fitDoor(true);
    }
    ui.updateDialog(model);
  });
  drawBoards(state.model);

  // 比分：切換場次、時間過了、跨日時，牆上的畫面和開著的面板一起更新（同一份內容）
  const offScore = score.onChange((view) => {
    drawWall(view);
    if (dialog !== 'score') return;
    renderScore(view);
    onPanelChange?.();
  });
  drawWall(score.view);

  function showSummary() {
    if (summary !== 'pending') return;
    // 已經在聊天、看面板或文字版：不再跳出摘要
    if (!play.enabled || dialog || npcs.chat) {
      summary = 'done';
      stats.summary.reason = 'skipped';
      return;
    }
    summary = 'shown';
    state.refresh();
    ui.showSummary(state.model.summary);
    stats.summary.shownAt = performance.now();
    summaryTimer = setTimeout(() => hideSummary('timeout'), SUMMARY_MS);
    onSummaryChange?.();
  }

  function hideSummary(reason) {
    if (summary !== 'shown') return;
    summary = 'done';
    clearTimeout(summaryTimer);
    ui.hideSummary();
    stats.summary.hiddenAt = performance.now();
    stats.summary.reason = reason;
    onSummaryChange?.();
  }

  function setDoor(deptId) {
    if (deptId === door) return;
    door = deptId;
    if (!deptId) {
      ui.hideDoor();
      return;
    }
    state.refresh();
    ui.showDoor(state.model.doors.get(deptId), doorLimit());
    fitDoor(true);
    hideSummary('door');
    stats.doors += 1;
    stats.doorsByDept[deptId] = (stats.doorsByDept[deptId] ?? 0) + 1;
  }

  function setProp(id) {
    if (id === prop) return;
    prop = id;
    ui.setPrompt(id);
    if (id) stats.prompts += 1;
  }

  function openPanel(kind) {
    if (dialog || !play.enabled || npcs.chat) return false;
    state.refresh();
    if (kind === 'score') score.refresh();
    dialog = kind;
    setDoor(null);
    setProp(null);
    hideSummary('panel');
    play.setLocked(true);
    hud.root.classList.add('is-panel');
    ui.openDialog(kind, state.model);
    if (kind === 'score') renderScore(score.view);
    // 小考一打開就抽題，用扭蛋的聲音；其他面板用開面板的聲音
    if (kind === 'quiz') {
      ui.setHeader(quizUi.title);
      if (!quizUi.start()) audio?.play('panelOpen');
    } else audio?.play('panelOpen');
    stats.panels[kind] += 1;
    scene.wake();
    onPanelChange?.();
    return true;
  }

  function closePanel({ focus = true } = {}) {
    if (!dialog) return;
    const kind = dialog;
    dialog = null;
    if (kind === 'quiz') quizUi.stop();
    audio?.play('panelClose');
    ui.closeDialog();
    hud.root.classList.remove('is-panel');
    play.setLocked(false);
    // 球球還在道具旁：馬上把按鈕放回來、焦點回到按鈕（不等下一格）
    const near = watch.prop;
    if (near && !npcs.chat && !npcs.target) {
      setProp(near.id);
      if (focus) ui.button.focus({ preventScroll: true });
    }
    scene.wake();
    onPanelChange?.();
  }

  // 鍵盤：道具按鈕出現時空白鍵打開面板；面板開著時 Esc 關閉；摘要顯示時 Esc 收起摘要。
  // 聊天（npcs.js）先處理；它處理過的按鍵（defaultPrevented）這裡不再處理。
  function onKeyDown(event) {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (dialog) {
      if (event.code === 'Escape') {
        event.preventDefault();
        closePanel();
      }
      return;
    }
    if (event.defaultPrevented) return;
    if (event.code === 'Escape' && summary === 'shown' && !npcs.chat) {
      hideSummary('escape');
      return;
    }
    if (event.code !== 'Space' || !prop) return;
    const onButton = event.target instanceof Element && event.target.closest('button, a, input, textarea, select');
    if (onButton || !play.enabled || npcs.chat || npcs.target) return;
    event.preventDefault();
    if (!event.repeat) openPanel(prop);
  }
  window.addEventListener('keydown', onKeyDown);

  // 點面板外面（場景）關閉面板；不讓這一下變成點地板
  function onPointerDown(event) {
    if (!dialog || !(event.target instanceof Element)) return;
    if (event.target.closest('.ops-dialog, .hq-bar, .perf-panel')) return;
    if (!event.target.closest('.hq-stage, .hud, .hq-labels, .npc-tag')) return;
    event.preventDefault();
    event.stopPropagation();
    closePanel();
  }
  shell.addEventListener('pointerdown', onPointerDown, true);

  return {
    ui,
    quizUi,
    scoreUi,
    watch,
    stats,
    get dialog() {
      return dialog;
    },
    get door() {
      return door;
    },
    get prop() {
      return prop;
    },
    get summaryVisible() {
      return summary === 'shown';
    },
    get summaryState() {
      return summary;
    },
    showSummary,
    hideSummary,
    openPanel,
    closePanel,
    /**
     * 每格由 play 呼叫（不要求重畫）。
     * @param {{ x: number, z: number, zoneId: string | null, speed: number, follow: boolean, settled: boolean }} frame
     */
    update(frame) {
      const near = watch.update(frame.x, frame.z, frame.zoneId, frame.speed, frame.follow && frame.settled);
      if (dialog && !frame.follow) closePanel({ focus: false });
      const blocked = dialog !== null || !play.enabled || npcs.chat !== null || npcs.target !== null;
      setDoor(!blocked && near.door ? near.door.deptId : null);
      if (door) {
        fitDoor();
        fitted.frame += 1;
        if (frame.speed > 0.01 && fitted.frame % 8 === 0 && doorTouchesBall()) fitDoor(true);
      }
      setProp(!blocked && near.prop ? near.prop.id : null);
      if (summary === 'shown' && npcs.chat) hideSummary('chat');
    },
    /** 面板打開時鏡頭要讓出的空間（CSS px）：手機在底部、桌面與橫式在右側；沒有面板時為 null。 */
    panelInsets() {
      const r = ui.rect;
      if (!r) return null;
      const stage = shell.getBoundingClientRect();
      if (r.width < stage.width * 0.7) return { right: Math.max(0, stage.right - r.left), bottom: 0 };
      return { right: 0, bottom: Math.max(0, stage.bottom - r.top) };
    },
    /** 裝置的「減少動態」設定改變：扭蛋直接出題、彩帶改成徽章。 */
    setReducedMotion(value) {
      quizUi.setReducedMotion(value);
    },
    /** 切到文字版、失去 3D 時：關閉面板、收起卡片與摘要。 */
    reset() {
      closePanel({ focus: false });
      hideSummary('text');
      if (summary === 'pending') summary = 'done';
      setDoor(null);
      setProp(null);
      watch.reset();
    },
    dispose() {
      clearTimeout(summaryTimer);
      quizUi.stop();
      offChange();
      offScore();
      window.removeEventListener('keydown', onKeyDown);
      shell.removeEventListener('pointerdown', onPointerDown, true);
      ui.dispose();
    },
  };
}
