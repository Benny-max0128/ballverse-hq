// 效能面板（網址加 ?debug 才出現）。
// 分開記錄「靜態按需渲染」與「連續渲染 10 秒測試」，後者每格都重算陰影，
// 用來預估第 3 階段角色移動時的負擔；兩者不可互相代替。

const TEST_SECONDS = 10;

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

export function createPerfMonitor(container, scene, { buildId, timings }) {
  const panel = document.createElement('section');
  panel.className = 'perf-panel';
  panel.setAttribute('aria-label', '效能資訊');
  const output = document.createElement('pre');
  const testButton = document.createElement('button');
  testButton.type = 'button';
  testButton.textContent = `連續渲染 ${TEST_SECONDS} 秒測試`;
  const copyButton = document.createElement('button');
  copyButton.type = 'button';
  copyButton.textContent = '複製報告';
  const actions = document.createElement('div');
  actions.className = 'perf-actions';
  actions.append(testButton, copyButton);
  panel.append(output, actions);
  container.append(panel);

  let test = null; // { frames: number[], start, done, result }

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
      '【觀察】（請補充：是否破版、閃爍、招牌是否清楚、發燙或卡頓）',
    ];
    return lines.join('\n');
  }

  function draw() {
    const st = staticSummary();
    const lines = [
      `模式：${test && !test.result ? '連續渲染測試中…' : '靜態按需渲染'}`,
      `靜態繪製 ${st.renders} 次，最近 ${scene.stats.lastMs.toFixed(1)} ms`,
      `繪製呼叫 ${st.calls}、三角形 ${st.triangles}`,
      `畫布 ${scene.renderer.domElement.width}×${scene.renderer.domElement.height}（倍率 ${scene.renderer.getPixelRatio()}）`,
    ];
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
    if (test && !test.result) return;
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

  draw();
  return {
    onRender() {
      if (test && !test.result) {
        const now = performance.now();
        test.frames.push(now);
        if (now - test.start >= TEST_SECONDS * 1000) finishTest();
      }
      draw();
    },
    report,
    get testResult() {
      return test?.result ?? null;
    },
    startTest() {
      testButton.click();
    },
  };
}
