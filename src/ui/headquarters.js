// 總部畫面：3D 總部＋浮動名牌＋文字版切換；3D 無法使用時自動改用文字版。
// 第 3 階段加入球球的操作（play.js）與遊戲介面（hud.js）：總覽時顯示名牌，跟隨球球時收起名牌。
// 第 4 階段加入九位 NPC 與聊天（npcs.js）：首次畫面出現後才分批建立；名牌避開 NPC。
// 第 6B 階段加入營運畫面（opsHub.js）：門口燈號、進公司摘要、老闆室白板與今日一件事；文字版同步顯示。
// 第 6C 階段加入記憶小考、比分大螢幕與比賽日；文字版也能看場次、作答（統計是同一份）。
import { createAudio } from '../audio/engine.js';
import { safeStorage } from '../audio/settings.js';
import { createNpcs } from '../interaction/npcs.js';
import { createOpsHub } from '../interaction/opsHub.js';
import { createPlay } from '../interaction/play.js';
import { createScene } from '../scene/createScene.js';
import { createOpsState } from '../data/opsView.js';
import { createQuizSession } from '../data/quizSession.js';
import { createScoreState } from '../data/scoreView.js';
import { ROOMS } from '../scene/layout.js';
import { getRoomSignContent } from '../scene/signContent.js';
import { renderCompany } from './renderCompany.js';
import { preferredLabelModes } from './labelLayout.js';
import { createAudioControl } from './audioControl.js';
import { createHud } from './hud.js';
import { createOpsText } from './opsText.js';
import { createQuizText } from './quizUi.js';
import { createRoomLabels } from './roomLabels.js';
import { createScoreText } from './scoreUi.js';

/** 比分大螢幕所在的部門（部門 ID 固定；名稱來自 company.json）。 */
const SCORE_ROOM = 'data';
const UNAVAILABLE = '這個裝置或瀏覽器無法顯示 3D 畫面，已改用文字版。';
const CONTEXT_LOST = '3D 畫面暫時中斷，已改用文字版。重新整理頁面可再試一次。';

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function readSafeArea() {
  const probe = el('div', 'safe-area-probe');
  document.body.append(probe);
  const style = getComputedStyle(probe);
  const value = (name) => parseFloat(style[name]) || 0;
  const result = { top: value('paddingTop'), right: value('paddingRight'), bottom: value('paddingBottom'), left: value('paddingLeft') };
  probe.remove();
  return result;
}

export async function mountHeadquarters(root, data, { debug = false, timings = {}, buildId = 'local' } = {}) {
  root.classList.add('is-hq');
  const shell = el('div', 'hq');
  const stage = el('div', 'hq-stage');
  const leaders = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  leaders.classList.add('hq-leaders');
  leaders.setAttribute('aria-hidden', 'true');
  const labelLayer = el('div', 'hq-labels');
  const bar = el('header', 'hq-bar');
  const title = el('h1', 'hq-title', `${data.company.name} 總部`);
  const toggle = el('button', 'hq-button', '文字版');
  toggle.type = 'button';
  const audio = createAudio();
  const audioControl = createAudioControl(audio);
  const actions = el('div', 'hq-actions');
  actions.append(audioControl.root, toggle);
  bar.append(title, actions);
  // 瀏覽器要求先有使用者手勢才能出聲：第一次點、按鍵或觸控時才初始化
  // iOS Safari 只認 touchend／click 這類手勢：到 AudioContext 真的 running（或確定不能用）才移除監聽
  const UNLOCK_EVENTS = ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown'];
  const tryUnlock = () => {
    audio.unlock();
    const { contextState, failed, available } = audio.status;
    if (contextState === 'running' || failed || !available) {
      for (const type of UNLOCK_EVENTS) window.removeEventListener(type, tryUnlock, true);
    }
  };
  for (const type of UNLOCK_EVENTS) window.addEventListener(type, tryUnlock, true);

  const textView = el('section', 'text-view');
  textView.hidden = true;
  textView.tabIndex = -1;
  textView.setAttribute('aria-label', '文字版');
  const textBar = el('div', 'text-view-bar');
  const back = el('button', 'hq-button', '返回 3D 畫面');
  back.type = 'button';
  const notice = el('p', 'text-view-notice');
  notice.hidden = true;
  notice.setAttribute('role', 'status');
  textBar.append(back);
  const textBody = el('div', 'page');
  textView.append(textBar, notice, textBody);
  renderCompany(textBody, data);
  // 今日營運（燈號、今日一件事、總覽白板）：放在公司介紹下面；台灣跨日、回到前景、打開文字版時重算
  const opsState = createOpsState(data);
  const opsText = createOpsText();
  // 比分大螢幕與記憶小考：3D 面板和文字版共用同一份場次狀態與同一份作答統計
  const scoreState = createScoreState(data);
  const scoreTitle = `${data.departments.find((department) => department.id === SCORE_ROOM)?.name ?? ''}大螢幕`;
  const scoreText = createScoreText({ title: scoreTitle });
  const quizSession = createQuizSession(data, { storage: safeStorage() });
  const quizText = createQuizText({ session: quizSession });
  textBody.querySelector('.company')?.after(opsText.root, scoreText.root, quizText.root);
  opsText.render(opsState.model);
  opsState.onChange((model) => {
    opsText.render(model);
    // 跨日：場次的日期文字（跨年要寫年份）與下一場也跟著換
    scoreState.refresh();
  });
  scoreText.render(scoreState.view);
  scoreState.onChange((view) => scoreText.render(view));
  opsState.start();
  scoreState.start();
  const refreshOps = () => {
    if (document.hidden) return;
    opsState.refresh();
    scoreState.refresh();
  };
  document.addEventListener('visibilitychange', refreshOps);
  window.addEventListener('focus', refreshOps);

  shell.append(stage, leaders, labelLayer, bar, textView);
  root.replaceChildren(shell);
  // 按鈕音效：所有按鈕共用（面板、聊天已有各自的音效，節流會擋掉重疊）
  shell.addEventListener('click', (event) => {
    if (event.target.closest?.('button') && !event.target.closest('.audio-control')) audio.play('button');
  });

  let scene = null;
  let labels = null;
  let perf = null;
  let play = null;
  let hud = null;
  let npcs = null;
  let ops = null;

  function showText(message = '', canReturn = true) {
    const opening = textView.hidden;
    ops?.reset();
    npcs?.reset();
    play?.setEnabled(false);
    audio.setActive(false);
    textView.hidden = false;
    shell.classList.add('is-text');
    back.hidden = !canReturn;
    notice.hidden = !message;
    notice.textContent = message;
    opsState.refresh();
    opsText.render(opsState.model);
    scoreState.refresh();
    scoreText.render(scoreState.view);
    if (opening) quizText.show();
    textView.scrollTop = 0;
    (canReturn ? back : textView).focus?.();
  }

  function showScene() {
    quizText.hide();
    textView.hidden = true;
    shell.classList.remove('is-text');
    play?.setEnabled(true);
    audio.setActive(true);
    toggle.focus();
    scheduleLayout();
  }

  toggle.addEventListener('click', () => showText());
  back.addEventListener('click', showScene);

  try {
    scene = await createScene({
      container: stage,
      data,
      onContextLost: () => showText(CONTEXT_LOST, false),
      onRender: () => {
        perf?.onRender();
        // 首次畫面出現後才開始分批建立 NPC（只排程一次）
        npcs?.scheduleBuild();
        // 進公司摘要：首次畫面出現後顯示一次（之後再呼叫不會重複）
        ops?.showSummary();
      },
    });
  } catch (error) {
    console.error(error);
    bar.hidden = true;
    showText(UNAVAILABLE, false);
    return { mode: 'text' };
  }

  const signContent = getRoomSignContent(data);
  labels = createRoomLabels(labelLayer, leaders, signContent, ROOMS.map((room) => room.id));

  hud = createHud(shell, { onToggleView: () => play?.toggleView() });
  const reduceQuery = matchMedia('(prefers-reduced-motion: reduce)');
  play = createPlay({
    scene,
    hud,
    roomNames: new Map([...signContent].map(([id, content]) => [id, content.title])),
    reducedMotion: reduceQuery.matches,
    audio,
    onViewChange: (mode, settled) => {
      if (mode === 'follow') labels.setVisible(false);
      else if (settled) scheduleLayout();
    },
  });
  npcs = createNpcs({ scene, data, hud, shell, reducedMotion: reduceQuery.matches, audio, onPanelChange: () => scheduleLayout() });
  play.attachNpcs(npcs);
  ops = createOpsHub({
    scene, state: opsState, score: scoreState, quiz: quizSession, scoreTitle, hud, shell, play, npcs, audio,
    reducedMotion: reduceQuery.matches,
    onPanelChange: () => scheduleLayout(),
    onSummaryChange: () => scheduleLayout(),
  });
  play.attachOps(ops);
  if (scene.stats.renders > 0) ops.showSummary();
  reduceQuery.addEventListener?.('change', () => {
    play.setReducedMotion(reduceQuery.matches);
    npcs.setReducedMotion(reduceQuery.matches);
    ops.setReducedMotion(reduceQuery.matches);
  });

  const rectOf = (node) => {
    const r = node.getBoundingClientRect();
    return { x: r.x, y: r.y, w: r.width, h: r.height };
  };

  function layout() {
    if (!scene || !textView.hidden) return;
    const width = stage.clientWidth;
    const height = stage.clientHeight;
    const safe = readSafeArea();
    const barBottom = bar.getBoundingClientRect().bottom;
    const insets = {
      top: barBottom + 8,
      right: 12 + safe.right,
      bottom: 12 + safe.bottom,
      left: 12 + safe.left,
    };
    // 跟隨鏡頭：球球不進入頂欄、safe area，手機上也避開左下角搖桿
    const followInsets = { ...insets, bottom: insets.bottom + (hud.touch ? 110 : 0) };
    // 四格面板打開時，球球要留在面板旁邊／上方看得到的地方
    const panel = npcs?.panelInsets() ?? ops?.panelInsets();
    if (panel) {
      followInsets.right = Math.max(followInsets.right, panel.right + 24);
      followInsets.bottom = Math.max(followInsets.bottom, panel.bottom + 24);
    }
    scene.resize(width, height, insets, followInsets);
    if (scene.focus || play.mode !== 'overview' || scene.rig.blend > 0) {
      labels.setVisible(false);
      return;
    }
    labels.setVisible(true);
    const hudRects = [hud.toggle, shell.querySelector('.hud-location')]
      .filter((node) => node && !node.hidden)
      .map(rectOf);
    if (hud.touch) hudRects.push(rectOf(hud.joystick.base));
    const input = {
      anchors: scene.projectAnchors(),
      viewport: { width, height },
      avoidRects: npcs.screenRects(),
      protectedRects: [
        ...scene.mainPropRects(),
        play.playerRect(),
        ...hudRects,
        { x: 0, y: 0, w: width, h: barBottom + 2 },
        ...[...shell.querySelectorAll('.perf-panel')].map((node) => {
          const r = node.getBoundingClientRect();
          return { x: r.x, y: r.y, w: r.width, h: r.height };
        }),
      ],
      rooms: scene.roomPolygons(),
      modes: preferredLabelModes({ width, height }),
    };
    // 進公司摘要顯示時，房間名牌先試著避開它；小螢幕上避不開（名牌會蓋到主道具或彼此重疊）時，
    // 名牌維持原本的位置，摘要暫時蓋在上面（約 5 秒，收起後一切照舊）
    if (ops?.summaryVisible) {
      const placed = labels.update({ ...input, protectedRects: [...input.protectedRects, rectOf(ops.ui.summary)] });
      if (placed.ok) return;
    }
    labels.update(input);
  }

  let pending = 0;
  function scheduleLayout() {
    if (!pending) pending = requestAnimationFrame(() => { pending = 0; layout(); });
  }
  window.addEventListener('resize', scheduleLayout);
  window.visualViewport?.addEventListener('resize', scheduleLayout);
  window.addEventListener('orientationchange', scheduleLayout);
  new ResizeObserver(scheduleLayout).observe(stage);
  layout();

  if (debug) {
    const { createPerfMonitor } = await import('../scene/perfMonitor.js');
    perf = createPerfMonitor(shell, scene, { buildId, timings, play, npcs, onLayoutChange: scheduleLayout });
    scheduleLayout();
    window.__ballverse = {
      audio,
      audioControl,
      scene,
      layout,
      labels: () => labels.lastResult,
      labelRects: () => [...labelLayer.children].map((node) => {
        const r = node.getBoundingClientRect();
        const name = node.querySelector('.room-label-name');
        return {
          id: node.dataset.room, x: r.x, y: r.y, w: r.width, h: r.height,
          compact: node.classList.contains('is-compact'),
          nameSize: parseFloat(getComputedStyle(name).fontSize),
          leaderVisible: getComputedStyle(node.querySelector('.room-label-leader')).display !== 'none',
        };
      }),
      mainPropRects: () => scene.mainPropRects(),
      roomPolygons: () => scene.roomPolygons(),
      focusRoom: (id) => { scene.focusRoom(id); layout(); },
      perf,
      play,
      hud,
      npcs,
      ops,
      opsState,
      opsText,
      scoreState,
      scoreText,
      quizSession,
      quizText,
    };
  }
  return { mode: '3d', scene, play, npcs, ops };
}
