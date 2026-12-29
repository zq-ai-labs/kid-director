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
  body { margin: 0; padding: 10px 14px; background: linear-gradient(150deg, #ecfdf5 0%, #e0f2fe 52%, #fef3c7 100%); color: #1E293B; display: flex; align-items: center; justify-content: center; min-height: 100vh; }
  .card { width: 100%; max-width: 560px; background: rgba(255,255,255,0.95); border: 2px solid #FFFFFF; border-radius: 24px; padding: 16px 18px; box-shadow: 0 14px 32px rgba(30,58,108,0.12); }
  .top { display: flex; justify-content: space-between; align-items: center; font-size: 12px; color: #64748B; margin-bottom: 10px; }
  .badge { background: #FFF7ED; border: 1.5px solid #FDBA74; color: #C2410C; padding: 3px 10px; border-radius: 999px; font-weight: 800; }
  .eggs { font-family: ui-monospace, SFMono-Regular, monospace; font-weight: 800; color: #0284C7; background: #E0F2FE; padding: 3px 10px; border-radius: 999px; font-size: 12px; }
  .sub { font-size: 12px; color: #475569; margin: 0 0 10px; line-height: 1.45; font-weight: 600; }
  .stage { background: linear-gradient(180deg, #F8FAFC 0%, #FFFBEB 100%); border: 2px solid #E0F2FE; border-radius: 18px; padding: 14px; text-align: center; }
  .level { font-size: 11px; color: #0284C7; font-weight: 800; letter-spacing: 0.06em; text-transform: uppercase; }
  .word { font-size: 28px; font-weight: 900; margin: 6px 0; letter-spacing: -0.02em; color: #0F172A; }
  .hint-btn { margin-top: 4px; border: 1.5px solid #FDBA74; background: #FFF7ED; color: #C2410C; padding: 5px 12px; border-radius: 999px; font-size: 12px; font-weight: 800; cursor: pointer; }
  .hint-box { display: none; margin: 8px auto 0; max-width: 400px; font-size: 12px; color: #92400E; background: #FEF3C7; border: 1.5px dashed #F59E0B; padding: 8px 10px; border-radius: 12px; line-height: 1.45; font-weight: 700; }
  .opts { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-top: 12px; }
  .opt { padding: 10px; border-radius: 14px; border: 2px solid #BAE6FD; background: #FFFFFF; font-size: 14px; font-weight: 800; cursor: pointer; transition: all 0.15s; color: #0F172A; box-shadow: 0 3px 0 #BAE6FD; }
  .opt:hover { border-color: #F97316; transform: translateY(-1px); box-shadow: 0 3px 0 #FDBA74; }
  .feedback { margin-top: 10px; min-height: 18px; font-size: 12px; font-weight: 800; color: #EA580C; }
  .next-btn { display: none; margin: 12px auto 0; background: linear-gradient(180deg, #FB923C 0%, #EA580C 100%); color: #FFFFFF; border: none; border-radius: 14px; padding: 9px 20px; font-size: 13px; font-weight: 800; cursor: pointer; box-shadow: 0 3px 0 #9A3412; }
  .win { display: none; padding: 18px; text-align: center; }
  .win h2 { margin: 8px 0 6px; font-size: 20px; }
  @media (max-width: 480px) {
    body { padding: 10px 8px; align-items: safe center; }
    .card { padding: 12px 14px; border-radius: 18px; }
    .top { font-size: 11px; margin-bottom: 8px; gap: 6px; flex-wrap: wrap; }
    .sub { font-size: 11px; margin-bottom: 8px; }
    .stage { padding: 12px; border-radius: 14px; }
    .word { font-size: 24px; margin: 4px 0; }
    .opts { grid-template-columns: 1fr; gap: 8px; margin-top: 10px; }
    .opt { padding: 10px; font-size: 14px; }
    .feedback { margin-top: 8px; font-size: 11px; }
  }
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
          : `<div style="font-size:12px;color:#64748B;margin-top:6px;">（V1 暂无新手提示，试玩后在下方发指令升级它！）</div>`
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
        : '答错了，再猜一次！（如果觉得太难，可以在下方发指令加新手线索）';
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

/**
 * 居家 1 对 1 伴学专用：醒狮新春猜灯谜安全互动沙箱（支持实时打断切换金色烟花版）
 */
export function buildLionRiddleSandboxHtml(options: {
  goldenFireworks: boolean;
  customRule?: string;
}): string {
  const themeBg = options.goldenFireworks
    ? 'radial-gradient(circle at 20% 15%, #fef08a 0%, #f59e0b 28%, #b91c1c 75%, #7f1d1d 100%)'
    : 'radial-gradient(circle at 18% 12%, #fffbeb 0%, #ffedd5 42%, #fed7aa 100%)';
  const isGolden = options.goldenFireworks;
  const accent = isGolden ? '#F59E0B' : '#EA580C';
  const textColor = isGolden ? '#FFFBEB' : '#1E293B';
  const mutedText = isGolden ? 'rgba(255,251,235,0.82)' : '#64748B';
  const cardBg = isGolden ? 'rgba(69,10,10,0.68)' : 'rgba(255,255,255,0.92)';
  const cardBorder = isGolden ? 'rgba(253,224,71,0.45)' : 'rgba(251,146,60,0.35)';
  const optBg = isGolden ? 'rgba(255,255,255,0.12)' : '#FFF7ED';
  const optBorder = isGolden ? 'rgba(253,224,71,0.35)' : '#FDBA74';
  const badgeText = isGolden
    ? 'V2 · 语音打断：金色烟花版'
    : 'V1 · 纸面醒狮草图变身';
  const safeRule = (options.customRule || '答错绝不直接报答案，而是点亮 1 条醒狮小线索！')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>醒狮新春猜灯谜 · KidDirector Home</title>
<style>
  * { box-sizing: border-box; font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif; }
  body { margin: 0; padding: 20px; min-height: 100vh; background: ${themeBg}; color: ${textColor}; display: flex; align-items: center; justify-content: center; }
  .shell { width: 100%; max-width: 600px; background: ${cardBg}; border: 2px solid ${cardBorder}; border-radius: 26px; padding: 24px; backdrop-filter: blur(12px); box-shadow: 0 18px 40px rgba(154,52,18,0.16); }
  .top { display: flex; justify-content: space-between; align-items: center; font-size: 12px; margin-bottom: 14px; gap: 8px; flex-wrap: wrap; }
  .pill { background: ${isGolden ? 'rgba(245,158,11,0.25)' : '#FFF7ED'}; color: ${isGolden ? '#FDE68A' : '#C2410C'}; border: 1.5px solid ${accent}66; padding: 5px 12px; border-radius: 999px; font-weight: 800; }
  .score { font-family: ui-monospace, monospace; color: ${isGolden ? '#FDE047' : '#EA580C'}; font-weight: 800; font-size: 13px; }
  .fireworks { display: flex; justify-content: center; gap: 8px; margin-bottom: 14px; }
  .spark { width: 9px; height: 9px; border-radius: 999px; background: ${accent}; opacity: 0.9; animation: pulse 1.2s infinite ease-in-out; }
  .spark:nth-child(2) { animation-delay: 0.2s; background: #F59E0B; }
  .spark:nth-child(3) { animation-delay: 0.4s; background: #EF4444; }
  @keyframes pulse { 0%,100% { transform: scale(0.7); opacity: 0.45; } 50% { transform: scale(1.35); opacity: 1; } }
  .riddle { font-size: 18px; font-weight: 800; line-height: 1.6; margin: 0 0 10px; }
  .rule { font-size: 12px; color: ${mutedText}; margin: 0 0 16px; font-weight: 600; }
  .opts { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
  .opt { padding: 13px 12px; border-radius: 16px; border: 2px solid ${optBorder}; background: ${optBg}; color: ${textColor}; font-size: 14px; font-weight: 800; cursor: pointer; transition: 0.15s; box-shadow: 0 3px 0 ${isGolden ? 'rgba(0,0,0,0.28)' : '#FED7AA'}; }
  .opt:hover { border-color: ${accent}; transform: translateY(-1px); }
  .clue-box { display: none; margin-top: 12px; padding: 12px 14px; border-radius: 14px; background: ${isGolden ? 'rgba(245,158,11,0.22)' : '#FEF3C7'}; border: 1.5px dashed ${accent}; font-size: 13px; color: ${isGolden ? '#FEF08A' : '#92400E'}; font-weight: 700; line-height: 1.5; }
  .msg { margin-top: 12px; font-size: 13px; min-height: 20px; color: ${isGolden ? '#FDE68A' : '#C2410C'}; font-weight: 700; }
  .next { display: none; margin-top: 12px; padding: 10px 18px; border: none; border-radius: 14px; background: ${accent}; color: #FFFFFF; font-size: 13px; font-weight: 800; cursor: pointer; box-shadow: 0 3px 0 #9A3412; }
  @media (max-width: 480px) {
    body { padding: 10px 8px; align-items: safe center; }
    .shell { padding: 14px 14px 16px; border-radius: 18px; }
    .top { margin-bottom: 10px; gap: 6px; font-size: 11px; }
    .pill { padding: 4px 10px; white-space: nowrap; }
    .fireworks { margin-bottom: 8px; }
    .riddle { font-size: 15px; line-height: 1.5; margin-bottom: 8px; }
    .rule { font-size: 11px; margin-bottom: 12px; }
    .opts { grid-template-columns: 1fr; gap: 8px; }
    .opt { padding: 11px 12px; font-size: 14px; }
    .msg { margin-top: 10px; font-size: 12px; }
  }
</style>
</head>
<body>
  <div class="shell">
    <div class="top">
      <span class="pill">${badgeText}</span>
      <span class="score" id="score">通关灯笼 0 / 3</span>
    </div>
    <div class="fireworks"><span class="spark"></span><span class="spark"></span><span class="spark"></span></div>
    <p class="riddle" id="riddle"></p>
    <p class="rule">小导演自定规则：${safeRule}</p>
    <div class="opts" id="opts"></div>
    <div class="clue-box" id="clue"></div>
    <div class="msg" id="msg">选一个选项试试看，猜错会点亮醒狮小线索哦！</div>
    <button class="next" id="nextBtn" type="button">下一盏灯谜</button>
  </div>
<script>
  const RIDDLES = [
    { q: '身披大红绒毛衣，手提紫砂暖茶壶，最爱在深圳湾烟花下帮爷爷控温泡茶（打一未来小帮手）', opts: ['醒狮功夫茶机器人', '扫地吸尘机器人'], ans: 0, clue: '醒狮小线索：关键词是「大红绒毛」和「紫砂茶壶」，想想爷爷最喜欢什么？' },
    { q: '白天躲在云后面，除夕夜空开花朵，噼里啪啦金闪闪（打一新春景象）', opts: ['春节红灯笼', '金色新春烟花'], ans: 1, clue: '醒狮小线索：它会在夜空中绽放成大朵金光，还会发出清脆声响！' },
    { q: '绿色树林长海边，洁白候鸟爱停歇，深圳湾的生态小卫士（打一自然生态）', opts: ['红树林与白鹭', '沙漠仙人掌'], ans: 0, clue: '醒狮小线索：它们生活在深圳湾海边湿地里，保护着迁徙的小白鸟。' }
  ];
  let idx = 0, solved = 0, locked = false;
  const riddleEl = document.getElementById('riddle');
  const optsEl = document.getElementById('opts');
  const clueEl = document.getElementById('clue');
  const msgEl = document.getElementById('msg');
  const scoreEl = document.getElementById('score');
  const nextBtn = document.getElementById('nextBtn');

  function render() {
    locked = false;
    const item = RIDDLES[idx];
    riddleEl.textContent = '第 ' + (idx + 1) + ' 题：' + item.q;
    clueEl.style.display = 'none';
    clueEl.textContent = item.clue;
    msgEl.textContent = '选一个答案试试吧！';
    nextBtn.style.display = 'none';
    optsEl.innerHTML = '';
    item.opts.forEach(function(label, i) {
      const b = document.createElement('button');
      b.className = 'opt';
      b.type = 'button';
      b.textContent = label;
      b.onclick = function() { pick(i); };
      optsEl.appendChild(b);
    });
  }
  function pick(i) {
    if (locked) return;
    const item = RIDDLES[idx];
    if (i === item.ans) {
      locked = true;
      solved = Math.min(3, solved + 1);
      scoreEl.textContent = '通关灯笼 ' + solved + ' / 3';
      msgEl.textContent = solved >= 3 ? '全部猜对啦！小醒狮为你点亮满屏金色烟花！' : '猜对啦！快去挑战下一盏灯笼！';
      nextBtn.textContent = solved >= 3 ? '再猜一轮' : '下一盏灯谜';
      nextBtn.style.display = 'inline-block';
    } else {
      clueEl.style.display = 'block';
      msgEl.textContent = '差一点点！按总导演规则绝不直接报答案，先看上面的醒狮小线索再猜一次！';
    }
  }
  nextBtn.onclick = function() {
    if (solved >= 3) { solved = 0; idx = 0; scoreEl.textContent = '通关灯笼 0 / 3'; }
    else { idx = (idx + 1) % RIDDLES.length; }
    render();
  };
  render();
</script>
</body>
</html>`;
}
