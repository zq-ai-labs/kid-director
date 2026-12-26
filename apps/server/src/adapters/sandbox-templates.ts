/**
 * 模块 E（高年级语音造互动小网页）内置安全纯静态单页沙箱模板
 * 严禁外部网络请求、eval 或敏感权限，可在 <iframe sandbox="allow-scripts"> 中完整试玩
 */

export function buildDinoVocabSandboxHtml(options: {
  hasNewbieGuide: boolean;
  customPrompt?: string;
  critiqueReason?: string;
}): string {
  const versionLabel = options.hasNewbieGuide ? 'V2 · 已升级新手词根线索' : 'V1 · 初版闯关';
  const subtitle = options.critiqueReason
    ? `导演更新：${options.critiqueReason.slice(0, 42)}`
    : '选出恐龙词汇的正确含义，集满 5 颗蛋即可孵化！';

  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>DinoVocab · 恐龙词汇闯关</title>
<style>
  * { box-sizing: border-box; font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif; }
  body { margin: 0; padding: 20px; background: #F6F5F2; color: #18181B; display: flex; align-items: center; justify-content: center; min-height: 100vh; }
  .card { width: 100%; max-width: 520px; background: #FFFFFF; border: 1px solid #E7E5E0; border-radius: 24px; padding: 24px; box-shadow: 0 10px 30px rgba(0,0,0,0.04); }
  .top { display: flex; justify-content: space-between; align-items: center; font-size: 12px; color: #71717A; margin-bottom: 16px; }
  .badge { background: rgba(224,109,59,0.12); color: #E06D3B; padding: 4px 10px; border-radius: 999px; font-weight: 600; }
  .eggs { font-family: ui-monospace, SFMono-Regular, monospace; font-weight: 700; color: #E06D3B; font-size: 13px; }
  .sub { font-size: 12px; color: #71717A; margin: 0 0 18px; line-height: 1.5; }
  .stage { background: #F6F5F2; border: 1px solid #E7E5E0; border-radius: 18px; padding: 24px 16px; text-align: center; }
  .level { font-size: 11px; color: #71717A; letter-spacing: 0.08em; text-transform: uppercase; }
  .word { font-size: 32px; font-weight: 700; margin: 10px 0 8px; letter-spacing: -0.02em; }
  .hint-btn { margin-top: 6px; border: 1px solid rgba(224,109,59,0.35); background: rgba(224,109,59,0.1); color: #E06D3B; padding: 6px 14px; border-radius: 999px; font-size: 12px; font-weight: 600; cursor: pointer; }
  .hint-box { display: none; margin: 10px auto 0; max-width: 380px; font-size: 12px; color: #52525B; background: #FFFFFF; border: 1px dashed #E06D3B; padding: 10px 12px; border-radius: 12px; line-height: 1.5; }
  .opts { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-top: 18px; }
  .opt { padding: 12px 10px; border-radius: 14px; border: 1px solid #E7E5E0; background: #FFFFFF; font-size: 14px; font-weight: 600; cursor: pointer; transition: all 0.15s; color: #18181B; }
  .opt:hover { border-color: #E06D3B; transform: translateY(-1px); }
  .feedback { margin-top: 14px; min-height: 20px; font-size: 12px; font-weight: 600; color: #E06D3B; }
  .next-btn { display: none; margin: 12px auto 0; background: #18181B; color: #FFFFFF; border: none; border-radius: 12px; padding: 8px 18px; font-size: 12px; font-weight: 600; cursor: pointer; }
  .win { display: none; padding: 18px; text-align: center; }
  .win h2 { margin: 8px 0 6px; font-size: 20px; }
</style>
</head>
<body>
  <div class="card">
    <div class="top">
      <span class="badge">${versionLabel}</span>
      <span class="eggs" id="eggs">恐龙蛋 0 / 5</span>
    </div>
    <p class="sub">${subtitle.replace(/</g, '&lt;').replace(/>/g, '&gt;')}</p>
    <div class="stage" id="stage">
      <div class="level" id="level">Level 01 · 侏罗纪词汇挑战</div>
      <div class="word" id="word">Herbivore</div>
      ${
        options.hasNewbieGuide
          ? `<button class="hint-btn" id="hintBtn" type="button">查看新手词根线索（不直接报答案）</button>
             <div class="hint-box" id="hintBox"></div>`
          : `<div style="font-size:12px;color:#71717A;margin-top:6px;">（V1 暂无新手提示，试玩后在左侧下指令升级它！）</div>`
      }
      <div class="opts" id="opts"></div>
      <div class="feedback" id="feedback">选一个答案试试看！</div>
      <button class="next-btn" id="nextBtn" type="button">下一题</button>
    </div>
    <div class="win" id="win">
      <div class="badge" style="display:inline-block;">5 颗恐龙蛋全部集齐</div>
      <h2>恭喜孵化成功：小三角龙破壳啦！</h2>
      <p class="sub">你是靠自己推理通关的，没有偷看直接答案！</p>
      <button class="next-btn" style="display:inline-block;" id="restartBtn" type="button">再玩一局</button>
    </div>
  </div>
<script>
  const QUESTIONS = [
    { word: 'Herbivore', options: ['食草恐龙', '食肉恐龙'], answer: 0, hint: '词根线索：Herb- 表示“草本植物”，比如温和的三角龙和腕龙。' },
    { word: 'Carnivore', options: ['会飞的恐龙', '食肉恐龙'], answer: 1, hint: '词根线索：Carni- 表示“肉类”，想想霸王龙最爱吃什么？' },
    { word: 'Fossil', options: ['远古化石', '火山喷发'], answer: 0, hint: '线索：科学家在岩层里挖出来的恐龙骨骼印记叫什么？' },
    { word: 'Extinct', options: ['已经灭绝', '正在冬眠'], answer: 0, hint: '词根线索：Ex- 有“彻底消失、出去”的意思，恐龙现在还活着吗？' },
    { word: 'Jurassic', options: ['冰河时代', '侏罗纪时期'], answer: 1, hint: '线索：一部很有名的恐龙电影叫《___ Park（公园）》。' }
  ];
  let idx = 0, eggs = 0, locked = false;
  const hasGuide = ${options.hasNewbieGuide ? 'true' : 'false'};
  const wordEl = document.getElementById('word');
  const levelEl = document.getElementById('level');
  const optsEl = document.getElementById('opts');
  const fbEl = document.getElementById('feedback');
  const eggsEl = document.getElementById('eggs');
  const nextBtn = document.getElementById('nextBtn');
  const hintBtn = document.getElementById('hintBtn');
  const hintBox = document.getElementById('hintBox');
  const stageEl = document.getElementById('stage');
  const winEl = document.getElementById('win');

  function renderQ() {
    locked = false;
    const q = QUESTIONS[idx];
    levelEl.textContent = 'Level 0' + (idx + 1) + ' · 侏罗纪词汇挑战';
    wordEl.textContent = q.word;
    fbEl.textContent = '选择正确中文含义收集恐龙蛋';
    nextBtn.style.display = 'none';
    if (hintBox) { hintBox.style.display = 'none'; hintBox.textContent = q.hint; }
    optsEl.innerHTML = '';
    q.options.forEach(function(label, i) {
      const b = document.createElement('button');
      b.className = 'opt';
      b.type = 'button';
      b.textContent = label;
      b.onclick = function() { choose(i); };
      optsEl.appendChild(b);
    });
  }

  function choose(i) {
    if (locked) return;
    const q = QUESTIONS[idx];
    if (i === q.answer) {
      locked = true;
      eggs = Math.min(5, eggs + 1);
      eggsEl.textContent = '恐龙蛋 ' + eggs + ' / 5';
      fbEl.textContent = '答对了！成功收获 1 颗恐龙蛋！';
      if (eggs >= 5) {
        stageEl.style.display = 'none';
        winEl.style.display = 'block';
      } else {
        nextBtn.style.display = 'inline-block';
      }
    } else {
      fbEl.textContent = hasGuide
        ? '先别放弃！点击上方「查看新手词根线索」自己推理一下（绝不直接报答案）'
        : '答错了，再猜一次！（如果觉得太难，可以在左侧语音要求加新手线索）';
    }
  }

  if (hintBtn) {
    hintBtn.onclick = function() {
      hintBox.style.display = hintBox.style.display === 'block' ? 'none' : 'block';
    };
  }
  nextBtn.onclick = function() { idx = (idx + 1) % QUESTIONS.length; renderQ(); };
  document.getElementById('restartBtn').onclick = function() {
    idx = 0; eggs = 0; eggsEl.textContent = '恐龙蛋 0 / 5';
    winEl.style.display = 'none'; stageEl.style.display = 'block'; renderQ();
  };
  renderQ();
</script>
</body>
</html>`;
}
