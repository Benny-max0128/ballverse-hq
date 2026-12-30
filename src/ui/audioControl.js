// 右上角的聲音設定：一顆「聲音」按鈕，展開後有靜音、音效音量、音樂音量。
// 設定由 audio 引擎保存（localStorage）；這裡只負責畫面。

export const AUDIO_TEXT = {
  button: '聲音',
  title: '聲音設定',
  mute: '靜音',
  sfx: '音效音量',
  music: '音樂音量',
  unavailable: '這個瀏覽器不支援聲音，遊戲仍可正常使用。',
};

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/** @param {ReturnType<import('../audio/engine.js').createAudio>} audio */
export function createAudioControl(audio) {
  const root = el('div', 'audio-control');
  const button = el('button', 'hq-button audio-button', AUDIO_TEXT.button);
  button.type = 'button';
  button.setAttribute('aria-expanded', 'false');
  button.setAttribute('aria-controls', 'audio-panel');
  const panel = el('div', 'audio-panel');
  panel.id = 'audio-panel';
  panel.hidden = true;
  panel.setAttribute('role', 'group');
  panel.setAttribute('aria-label', AUDIO_TEXT.title);

  const muteLabel = el('label', 'audio-row audio-mute');
  const mute = document.createElement('input');
  mute.type = 'checkbox';
  mute.className = 'audio-check';
  muteLabel.append(mute, el('span', '', AUDIO_TEXT.mute));

  function slider(label) {
    const row = el('label', 'audio-row');
    const name = el('span', 'audio-name', label);
    const input = document.createElement('input');
    input.type = 'range';
    input.min = '0';
    input.max = '100';
    input.step = '5';
    input.className = 'audio-range';
    const value = el('span', 'audio-value');
    row.append(name, input, value);
    return { row, input, value };
  }
  const sfx = slider(AUDIO_TEXT.sfx);
  const music = slider(AUDIO_TEXT.music);
  const note = el('p', 'audio-note');
  note.hidden = true;
  panel.append(muteLabel, sfx.row, music.row, note);
  root.append(button, panel);

  function refresh() {
    const s = audio.settings;
    mute.checked = s.muted;
    sfx.input.value = String(Math.round(s.sfx * 100));
    music.input.value = String(Math.round(s.music * 100));
    sfx.value.textContent = `${sfx.input.value}%`;
    music.value.textContent = `${music.input.value}%`;
    sfx.input.disabled = music.input.disabled = s.muted;
    button.classList.toggle('is-muted', s.muted);
    button.setAttribute('aria-label', s.muted ? '聲音設定（目前靜音）' : '聲音設定');
    const status = audio.status;
    note.hidden = status.available && !status.failed;
    note.textContent = AUDIO_TEXT.unavailable;
  }

  function setOpen(open) {
    panel.hidden = !open;
    button.setAttribute('aria-expanded', String(open));
  }

  button.addEventListener('click', () => {
    setOpen(panel.hidden);
    refresh();
  });
  mute.addEventListener('change', () => {
    audio.unlock();
    audio.setSettings({ muted: mute.checked });
    refresh();
  });
  sfx.input.addEventListener('input', () => {
    audio.unlock();
    audio.setSettings({ sfx: Number(sfx.input.value) / 100 });
    refresh();
  });
  sfx.input.addEventListener('change', () => audio.play('button'));
  music.input.addEventListener('input', () => {
    audio.unlock();
    audio.setSettings({ music: Number(music.input.value) / 100 });
    refresh();
  });
  // 點面板外面或按 Esc 收起
  document.addEventListener('pointerdown', (event) => {
    if (!panel.hidden && !root.contains(event.target)) setOpen(false);
  });
  root.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !panel.hidden) {
      setOpen(false);
      button.focus();
      event.stopPropagation();
    }
  });
  refresh();
  return { root, button, panel, mute, sfx: sfx.input, music: music.input, refresh, setOpen, get open() { return !panel.hidden; } };
}
