// NPC 互動：接近判斷、揮手、聊天按鈕與打字機對話、點 NPC 走到旁邊。
// 3D 模型在 characters/cast.js；介面在 ui/chatUi.js；這裡只負責把狀態接起來。
// 聊天中：球球停下、所有移動輸入清空並停用，手機搖桿隱藏；關閉後馬上可以繼續走。
import { castMembers, createCast } from '../characters/cast.js';
import { CHAT_TEXT, createChatUi } from '../ui/chatUi.js';
import { panelModel, taipeiToday } from '../data/taskView.js';
import { introModel } from '../data/companyView.js';
import { createTypewriter, primaryAction } from './dialogue.js';
import { approachNpc } from './npcApproach.js';
import { typingTick } from '../audio/sfx.js';
import { PROXIMITY, createProximity } from './proximity.js';

/**
 * 首次畫面出現後，等這麼久才開始建立 NPC（ms），之後每位之間留一點空檔讓畫面先畫。
 * 球球正在走或鏡頭正在切換時先不建（每位約 15–45 ms，會讓走路掉幾格），最多等 defer 毫秒。
 */
export const CAST_SCHEDULE = { startDelay: 250, gap: 40, retry: 120, defer: 2000 };

/** 對話內容：部門長說部門的 job，總管說公司的 mission（前面加「使命」標籤）。全部讀 company.json。 */
export function dialogueContent(member, data) {
  if (member.role === 'manager') {
    return { name: member.name, subtitle: `${member.roomName}｜${member.title}`, label: '使命', text: data.company.mission, color: member.color };
  }
  return { name: member.name, subtitle: `${member.roomName}｜${member.title}`, label: '', text: member.department.job, color: member.color };
}

/** 接近工作人員的揮手結果：'played'（播動畫）與 'static'（減少動態、不播）都顯示打招呼提示；'skipped'（還沒建好）不顯示。 */
export function shouldShowHello(result) {
  return result === 'played' || result === 'static';
}

/** 提示文字：播動畫時是一般打招呼；減少動態（不播）時加註原因，避免被誤認為揮手壞掉。 */
export function helloText(result) {
  return result === 'static' ? CHAT_TEXT.helloReduced : CHAT_TEXT.hello;
}

/**
 * @param {{ scene: object, data: object, hud: object, shell: HTMLElement, reducedMotion?: boolean,
 *   onChatChange?: (open: boolean) => void, onPanelChange?: () => void }} options
 */
export function createNpcs({ scene, data, hud, shell, reducedMotion = false, onChatChange, onPanelChange, audio = null }) {
  const members = castMembers(data);
  const cast = createCast(scene.scene, members, { reducedMotion });
  const proximity = createProximity(members);
  let play = null;
  let reduced = reducedMotion;
  let target = null; // 可以聊天的對象（球球在旁邊）
  let chat = null; // { member, typewriter }
  let approaching = null; // 點 NPC 後正在走過去的對象
  let clock = 0;
  const timeline = { scheduledAt: null, readyAt: null };
  // waves＝接近觸發的次數；wavesPlayed＝實際播了揮手動畫的次數；hints＝打招呼文字提示顯示的次數（兩種模式都會顯示）
  const stats = { chats: 0, waves: 0, chatWaves: 0, wavesByRole: {}, wavesPlayed: 0, hints: 0, approaches: 0, approachFailed: 0, panels: 0, typeMs: [] };
  let helloRole = null;

  const ui = createChatUi(shell, {
    touch: hud.touch,
    onOpen: () => openChat(),
    onPrimary: (pressedWhileTyping) => primary(pressedWhileTyping),
    onSkip: () => skip(),
    onClose: () => closeChat(),
    onPanelChange: () => onPanelChange?.(),
  });

  function setTarget(member) {
    if (target === member) return;
    target = member;
    ui.setTarget(chat ? null : member);
    if (member) placeTag();
  }

  function placeTag() {
    if (!target || chat) return;
    const p = cast.headPoint(target.role, scene.camera, scene.viewport);
    if (p) ui.placeTag(p.x, p.y);
  }

  /** 文字說完（或被略過）後：部門長展開唯讀四格面板，總管顯示唯讀公司介紹。 */
  function showPanelIfDone() {
    if (!chat || !chat.typewriter.done || ui.panelVisible) return;
    chat.doneAt ??= performance.now();
    if (chat.member.role === 'manager') ui.showIntro(introModel(data));
    else ui.showPanel(panelModel(chat.member.department, taipeiToday()));
    stats.panels += 1;
    audio?.play('panelOpen');
    scene.wake();
  }

  function openChat(member = target) {
    if (!member || member.talk !== 'chat' || chat || !play?.enabled) return false;
    const content = dialogueContent(member, data);
    chat = { member, typewriter: createTypewriter(content.text, { reducedMotion: reduced }), openedAt: performance.now(), doneAt: null };
    approaching = null;
    play.setLocked(true);
    ui.hideHello();
    play.mover.faceToward(member.wx, member.wz);
    hud.root.classList.add('is-chatting');
    cast.setTalking(member.role, true);
    if (!reduced) stats.chatWaves += 1; // 聊天開始時的打招呼揮手（不是接近觸發）
    audio?.play('panelOpen');
    ui.open(content);
    ui.setText(chat.typewriter.text, chat.typewriter.done);
    if (chat.typewriter.done) chat.doneAt = performance.now();
    showPanelIfDone();
    stats.chats += 1;
    scene.wake();
    onChatChange?.(true);
    return true;
  }

  function skip() {
    if (!chat || chat.typewriter.done) return;
    chat.typewriter.skip();
    chat.doneAt = performance.now();
    ui.setText(chat.typewriter.text, true);
    showPanelIfDone();
  }

  function primary(pressedWhileTyping = false) {
    if (!chat) return;
    const action = primaryAction({
      done: chat.typewriter.done,
      pressedWhileTyping,
      sinceDone: chat.doneAt === null ? Infinity : performance.now() - chat.doneAt,
    });
    if (action === 'skip') skip();
    else if (action === 'close') closeChat();
  }

  function closeChat() {
    if (!chat) return;
    const { member } = chat;
    chat = null;
    audio?.play('panelClose');
    ui.close();
    cast.setTalking(member.role, false);
    hud.root.classList.remove('is-chatting');
    play?.setLocked(false);
    ui.setTarget(target);
    placeTag();
    if (target) ui.button.focus({ preventScroll: true });
    scene.wake();
    onChatChange?.(false);
  }

  // 鍵盤：空白鍵開始聊天、略過打字或結束聊天；Esc 關閉。焦點在按鈕上時交給按鈕自己處理，不重複觸發。
  function onKeyDown(event) {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const onButton = event.target instanceof Element && event.target.closest('button, a, input, textarea, select');
    if (chat) {
      if (event.code === 'Escape') {
        event.preventDefault();
        closeChat();
      } else if ((event.code === 'Space' || event.code === 'Enter') && !onButton) {
        event.preventDefault();
        // 面板打開後，空白鍵不再結束聊天（避免閱讀時誤關）；用 Esc、✕ 或「結束聊天」關閉
        if (!event.repeat && !ui.panelVisible) primary();
      }
      return;
    }
    if (event.code === 'Space' && !onButton && target && play?.enabled) {
      event.preventDefault();
      if (!event.repeat) openChat();
    }
  }
  window.addEventListener('keydown', onKeyDown);

  // 點對話框外面（場景）關閉對話；不讓這一下變成點地板
  function onPointerDown(event) {
    if (!chat || !(event.target instanceof Element)) return;
    if (event.target.closest('.chat-dialog, .hq-bar, .perf-panel')) return;
    if (!event.target.closest('.hq-stage, .hud, .hq-labels, .npc-tag')) return;
    event.preventDefault();
    event.stopPropagation();
    closeChat();
  }
  shell.addEventListener('pointerdown', onPointerDown, true);

  /** 首次畫面出現後分批建立：一次一位，中間讓畫面先畫，切到背景時暫停。 */
  function scheduleBuild() {
    if (timeline.scheduledAt !== null) return;
    timeline.scheduledAt = performance.now();
    let waitingSince = null;
    const busy = () => Boolean(play && (play.mover.moving || scene.rig.transitioning));
    const step = () => {
      if (cast.ready) return;
      if (document.hidden) {
        setTimeout(step, 250);
        return;
      }
      if (busy()) {
        waitingSince ??= performance.now();
        if (performance.now() - waitingSince < CAST_SCHEDULE.defer) {
          setTimeout(step, CAST_SCHEDULE.retry);
          return;
        }
      }
      waitingSince = null;
      cast.buildNext();
      scene.requestRender();
      if (cast.ready) timeline.readyAt = performance.now();
      else setTimeout(step, CAST_SCHEDULE.gap);
    };
    setTimeout(step, CAST_SCHEDULE.startDelay);
  }

  return {
    cast,
    members,
    ui,
    stats,
    timeline,
    proximity,
    attach(value) {
      play = value;
    },
    scheduleBuild,
    get chat() {
      return chat;
    },
    get target() {
      return target;
    },
    openChat,
    closeChat,
    skip,
    /** 面板打開時，鏡頭要讓出的空間（CSS px）：手機在底部、桌面在右側；沒有面板時為 null。 */
    panelInsets() {
      const r = ui.panelVisible ? ui.rect : null;
      if (!r) return null;
      const stage = shell.getBoundingClientRect();
      if (r.width < stage.width * 0.7) return { right: Math.max(0, stage.right - r.left), bottom: 0 };
      return { right: 0, bottom: Math.max(0, stage.bottom - r.top) };
    },
    /**
     * 每格由 play 呼叫。
     * @returns {'active' | 'idle' | null} 還需要繼續畫的程度
     */
    update(dt, { x, z, roomId, follow, settled, scale, rest, events }) {
      clock += dt;
      // 點 NPC 走過去：到了就面向 NPC（不自動開始聊天）
      if (approaching) {
        for (const event of events) {
          if (event.type === 'arrived') {
            play.mover.faceToward(approaching.wx, approaching.wz);
            approaching = null;
          } else if (event.type === 'cancelled' || event.type === 'blocked') {
            approaching = null;
          }
        }
      }
      const near = proximity.update(x, z, follow ? roomId : null, clock);
      for (const spot of near.waves) {
        if (chat?.member.role === spot.role) continue;
        stats.waves += 1;
        stats.wavesByRole[spot.role] = (stats.wavesByRole[spot.role] ?? 0) + 1;
        const waved = cast.wave(spot.role);
        if (shouldShowHello(waved)) {
          // 兩種模式都在頭上顯示同一句短提示（揮手可能被家具擋住；減少動態時只有這句提示）
          ui.showHello(helloText(waved));
          audio?.play('wave');
          helloRole = spot.role;
          stats.hints += 1;
          scene.requestRender();
        }
      }
      // 名字與聊天鍵等鏡頭切換完成（跟隨畫面）才出現，總覽與切換途中不顯示
      setTarget(follow && settled ? near.current : null);
      if (chat && follow === false) closeChat();
      const view = cast.update(dt, { x, z, follow: follow && settled, scale, rest });
      if (view.changed) scene.requestRender();
      stats.wavesPlayed = cast.wavesPlayed;
      placeTag();
      if (helloRole) {
        if (!ui.helloVisible) helloRole = null;
        else {
          const p = cast.headPoint(helloRole, scene.camera, scene.viewport);
          if (p) ui.placeHello(p.x, p.y);
        }
      }
      let want = view.animating ? 'idle' : null;
      if (chat && !chat.typewriter.done) {
        const before = chat.typewriter.text.length;
        if (chat.typewriter.update(dt)) {
          ui.setText(chat.typewriter.text, chat.typewriter.done);
          // 每 3 個字才響一次；略過時文字一次補完、done 為 true，所以不會連響
          if (!chat.typewriter.done && typingTick(before, chat.typewriter.text.length)) audio?.play('tick');
        }
        if (chat.typewriter.done) {
          chat.doneAt = performance.now();
          stats.typeMs.push(performance.now() - chat.openedAt);
          showPanelIfDone();
        }
        want = 'idle';
      }
      return want;
    },
    /**
     * 點擊：打到 NPC 時走到旁邊（不自動聊天）。回傳 true 表示已處理（不再當成點地板）。
     * @param {number} sx 畫面座標
     * @param {number} sy
     * @param {{ ray: object, distance: number } | null} sceneHit 場景（建築、家具）被點到的位置與距離
     */
    tap(sx, sy, ray, sceneHitDistance) {
      if (!play) return false;
      let picked = cast.pick(ray);
      // 被牆或高家具擋在後面的不算
      if (picked && sceneHitDistance !== null && sceneHitDistance < picked.distance - 0.6) picked = null;
      // 總覽時角色很小：點在角色附近也算
      if (!picked) picked = cast.pickNear(sx, sy, scene.camera, scene.viewport, hud.touch ? 14 : 8);
      if (!picked) return false;
      const member = picked.actor.member;
      const maxDistance = member.talk === 'chat' ? PROXIMITY.enter - 0.08 : PROXIMITY.wave - 0.4;
      const result = approachNpc(member, play.mover, play.world.nav, { maxDistance });
      stats.approaches += 1;
      if (!result.ok) {
        stats.approachFailed += 1;
        return { ok: false, member };
      }
      approaching = member;
      return { ok: true, member, x: result.x, z: result.z, ms: result.ms };
    },
    /** 名牌要避開的 NPC 畫面範圍。 */
    screenRects() {
      return cast.screenRects(scene.camera, scene.viewport);
    },
    setReducedMotion(value) {
      reduced = Boolean(value);
      cast.setReducedMotion(reduced);
    },
    get reducedMotion() {
      return reduced;
    },
    /** 切到文字版、失去 3D 時：關閉對話並清掉目前對象。 */
    reset() {
      closeChat();
      ui.hideHello();
      helloRole = null;
      proximity.reset();
      setTarget(null);
      approaching = null;
    },
    dispose() {
      window.removeEventListener('keydown', onKeyDown);
      shell.removeEventListener('pointerdown', onPointerDown, true);
      ui.dispose();
      cast.dispose();
    },
  };
}
