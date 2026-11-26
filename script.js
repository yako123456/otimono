// キャンバス・描画コンテキストの取得
const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');
const startScreen = document.getElementById('startScreen');

// ゲーム設定用の変数
let columns = 4; // 列数（キー数に応じて変化）
let colWidth = 0; // 1列の幅
let keyMap = { 'KeyD': 0, 'KeyF': 1, 'KeyJ': 2, 'KeyK': 3 }; // キー→列番号
let fallingSpeed = 6; // 落下速度（60fps換算で1フレームあたりのpx。内部では px/秒 = fallingSpeed * 60）
let spawnIntervalMs = 200; // 落下間隔（ms）。BPM指定時はBPMとノーツ間隔から計算
let clearScore = 100; // クリアスコア
let clearMode = 'combo'; // クリア条件（'combo' or 'score'）
let clearCombo = 50; // クリアコンボ数
let intervalMode = 'bpm'; // 間隔の指定方法（'ms' or 'bpm'）
let bpm = 150; // BPM（BPM指定時）
let seEnabled = true; // 効果音・手拍子ON/OFF
let comboOpacity = 0.85; // 中央コンボ表示の濃さ（0〜1）
let autoPlay = false; // オートプレイ（プレビュー）
let chordEnabled = false; // 同時押し（2レーン同時）を混ぜるか
let chordRate = 0.2; // 同時押しになる確率（0〜1）
let allowSameLane = false; // 同じレーンに連続で落ちてくるのを許可するか
let judgeOffsetPx = 0; // 判定タイミング調整（msを落下距離に換算した値。プラス＝判定を遅らせる）
let touchMode = false; // タッチ操作（スマホ用）。ONの時はキー設定ではなく選んだレーン数で遊ぶ
let laneFlash = []; // レーンを押した時の光る残り時間（秒）
let metronomeEnabled = false; // プレイ中のメトロノーム（BPM指定時のみ）
let playTimeMs = 0; // プレイ開始からの経過時間（一時停止中は進まない）
let nextBeatIndex = 0; // 次に予約する拍の番号（0 = プレイ開始の拍）
let metronomeNodes = []; // 予約済みのメトロノーム音（一時停止時に止める）
let depthEnabled = true; // レーンの奥行き表示（奥が狭く、手前が広い台形のレーン）

const FRAME_BASE = 60; // 速度・アニメーションの基準fps（旧仕様の「1フレームあたり」を秒あたりに換算する）

// 判定ゾーンの変数
let hitZoneTop, hitZoneBottom, hitZoneHeight;
let fastZoneTop, fastZoneBottom, goodZoneTop, goodZoneBottom, lateZoneTop, lateZoneBottom;
let earlyMissTop; // これより上（判定バーから離れすぎ）にあるノーツは、キーを押しても無視する（ミスにしない）

// ゲーム状態管理用の変数
const fallingObjs = []; // 落下オブジェクト配列
let score = 0; // 現在のスコア
let gameStarted = false; // ゲーム開始フラグ
let isCountingDown = false; // カウントダウン中フラグ
let isPaused = false; // 一時停止フラグ
let countdownTimers = []; // カウントダウン用タイマー
let rafId = null; // requestAnimationFrame のID
let lastFrameTime = null; // 前フレームの時刻（ms）
let spawnTimer = 0; // 前回生成からの経過時間（ms）
let missCount = 0; // ミス回数
let combo = 0; // 現在のコンボ数
let maxCombo = 0; // 最大コンボ数
let isResultShown = false; // リザルト画面表示中フラグ
let statsChartInstance = null; // Chart.js のインスタンス

// 統計情報
let stats = { fast: 0, perfect: 0, late: 0, miss: 0 };
let lastCols = []; // 直前に生成した列番号（同時押しなら2つ）
let prevCols = []; // 2つ前に生成した列番号

// 判定結果を表示するための変数
let judgeTexts = []; // 判定テキストの配列

const CANVAS_MAX_W = 600; // canvasの最大幅（縦横比3:4なので最大高さ800）
const CANVAS_BORDER = 2; // 枠線の太さ（style.cssと合わせる）
const WRAP_MARGIN_TOP = 12; // #gameWrap の上マージン（CSSから取れない時の予備）
const BOTTOM_GAP = 12; // 画面下の余白
const WIDE_MAX_H = 600; // 横長でこの高さ以下の画面（スマホの横向きなど）は横に広いレイアウトにする
const WIDE_LANE_W = 140; // 横に広いレイアウトでの1レーンの目安の幅（px）
const WIDE_MIN_RATIO = 0.6; // 横に広いレイアウトでの最低の幅（画面幅に対する割合）

const HIT_ZONE_HALF = 80; // 判定範囲の半分の高さ（px）。判定バー中央から上下にこの範囲
const BAR_FROM_BOTTOM = 100; // 判定バー中央の位置（画面下から・px）
const WIDE_BAR_FROM_BOTTOM = 60; // 横に広いレイアウトでは画面が低いので、判定バーを下げてノーツが見える距離を稼ぐ

function barFromBottom() {
    return isWideLayout() ? WIDE_BAR_FROM_BOTTOM : BAR_FROM_BOTTOM;
}

// 横長で高さが足りない画面か（スマホの横向きなど）
function isWideLayout() {
    return window.innerWidth > window.innerHeight && window.innerHeight <= WIDE_MAX_H;
}

// ウィンドウに収まる最大サイズ（縦横比3:4）をcanvasの表示サイズとして設定
function fitCanvas() {
    const header = document.querySelector('body > p'); // 「Pキー・Escキーで停止／再開」の行
    const headerBottom = header ? header.getBoundingClientRect().bottom + window.scrollY : 0;
    const border2 = CANVAS_BORDER * 2;
    const wrap = document.getElementById('gameWrap');
    const marginTop = wrap ? parseFloat(getComputedStyle(wrap).marginTop) : NaN;
    const wide = isWideLayout();
    const bottomGap = wide ? 4 : BOTTOM_GAP;
    const availH = window.innerHeight - headerBottom - (Number.isFinite(marginTop) ? marginTop : WRAP_MARGIN_TOP) - bottomGap - border2;
    const screenW = document.documentElement.clientWidth - 16 - border2;
    const availW = Math.min(CANVAS_MAX_W, screenW);
    let w = Math.min(availW, availH * 3 / 4);
    w = Math.max(240, Math.floor(w)); // 極端に小さい画面でも最低限のサイズ
    let h = Math.floor(w * 4 / 3);
    if (wide) {
        // 横向き：高さは画面いっぱい、幅はレーン数に合わせて広げる（3:4・画面幅の6割より狭くはしない・画面幅は超えない）
        h = Math.max(200, Math.floor(availH));
        w = Math.floor(Math.min(Math.max(h * 3 / 4, columns * WIDE_LANE_W, screenW * WIDE_MIN_RATIO), Math.max(240, screenW)));
    }
    canvas.style.width = w + 'px';
    canvas.style.height = h + 'px';
    return { w, h };
}

// 画面サイズに合わせてcanvasサイズ・各種値を更新
function resizeCanvasVars() {
    const oldW = canvas.width, oldH = canvas.height;
    const { w, h } = fitCanvas();
    // 描画解像度 = 表示サイズ（枠線を含まない）にしてにじみを防ぐ
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;
    colWidth = canvas.width / columns;

    // プレイ中にサイズが変わった場合、ノーツの横位置・幅は新しいレーン幅で計算し直し、縦位置と判定文字は比率で合わせる
    if (oldW > 0 && oldH > 0 && (oldW !== w || oldH !== h)) {
        const rx = w / oldW, ry = h / oldH;
        for (const o of fallingObjs) {
            ({ x: o.x, width: o.width } = noteRect(o.column));
            o.y *= ry; o.height *= ry;
        }
        for (const t of judgeTexts) { t.x *= rx; t.y *= ry; }
    }

    // 判定ゾーンの計算
    // 判定バーの中央を画面下から barFromBottom() の位置に置き、上下に HIT_ZONE_HALF ずつの判定範囲
    const barY = canvas.height - barFromBottom();
    hitZoneBottom = barY + HIT_ZONE_HALF;
    hitZoneTop = barY - HIT_ZONE_HALF;
    hitZoneHeight = hitZoneBottom - hitZoneTop;

    // 判定範囲を3分割
    fastZoneTop = hitZoneTop;
    fastZoneBottom = hitZoneTop + hitZoneHeight * 0.3;
    goodZoneTop = fastZoneBottom;
    goodZoneBottom = hitZoneTop + hitZoneHeight * 0.7;
    lateZoneTop = goodZoneBottom;
    lateZoneBottom = hitZoneBottom;

    // 早押しミスになる範囲（判定ゾーンの上、ゾーンの高さの半分まで）。それより上は無視
    earlyMissTop = hitZoneTop - hitZoneHeight * 0.5;
}

window.addEventListener('resize', () => {
    resizeCanvasVars();
    updateConfigUI();
});

// 初期化（イベント登録はここに一本化）
window.addEventListener('DOMContentLoaded', () => {
    // index.html が古い（新しい設定項目がない）場合は警告して止める
    const required = ['speedPreview', 'bpmConfig', 'divisionConfig', 'clearComboConfig', 'seConfig', 'resultOverlay', 'comboOpacityConfig', 'autoPlayConfig', 'loadLastBtn', 'chordConfig', 'chordRateConfig', 'sameLaneConfig', 'judgeOffsetConfig', 'touchConfig', 'laneCountConfig', 'pauseBtn', 'depthConfig', 'metronomeConfig', 'keyCaptureBtn'];
    const missing = required.filter(id => !document.getElementById(id));
    if (missing.length > 0) {
        const msg = '⚠ index.html が古いバージョンです。script.js と同じ時に渡した最新の index.html に置き換えてください。';
        const el = document.getElementById('loadError');
        if (el) { el.textContent = msg; el.style.display = 'block'; } else { alert(msg); }
        return;
    }

    resizeCanvasVars();
    document.getElementById('resumeBtn').onclick = resumeGame;
    document.getElementById('restartBtn').onclick = restartGame;
    document.getElementById('backToStartBtn').onclick = backToStartScreen;
    document.getElementById('startBtn').onclick = startGame;
    document.getElementById('loadLastBtn').onclick = applyLastConfig;
    document.getElementById('keyCaptureBtn').onclick = () => { if (keyCapture) endKeyCapture(true); else startKeyCapture(); };
    updateLoadLastBtn();
    document.getElementById('resultRetryBtn').onclick = restartGame;
    document.getElementById('resultBackBtn').onclick = backToStartScreen;
    document.getElementById('pauseBtn').onclick = () => { if (gameStarted && !isPaused) pauseGame(); };

    // タッチ操作の端末（スマホ・タブレット）では最初から「タッチ操作で遊ぶ」をONにしておく
    if (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) {
        document.getElementById('touchConfig').checked = true;
    }

    // 設定UIの切り替え・プレビュー
    document.querySelectorAll('input[name="intervalMode"], input[name="clearMode"]').forEach(r => r.addEventListener('change', updateConfigUI));
    ['keyConfig', 'speedConfig', 'intervalConfig', 'bpmConfig', 'divisionConfig', 'clearComboConfig', 'clearScoreConfig', 'comboOpacityConfig', 'chordConfig', 'chordRateConfig', 'judgeOffsetConfig', 'touchConfig', 'laneCountConfig'].forEach(id => document.getElementById(id).addEventListener('input', updateConfigUI));
    updateConfigUI();
});

// ===== 効果音（Web Audioで合成。音声ファイル不要） =====
let audioCtx = null;
let noiseBuffer = null;

function getAudio() {
    if (!audioCtx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        audioCtx = new AC();
        // 手拍子用のホワイトノイズ
        noiseBuffer = audioCtx.createBuffer(1, audioCtx.sampleRate * 0.2, audioCtx.sampleRate);
        const data = noiseBuffer.getChannelData(0);
        for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }
    if (audioCtx.state === 'suspended') audioCtx.resume();
    return audioCtx;
}

// 手拍子（when: AudioContextの時刻）
function playClap(when) {
    const ac = getAudio();
    if (!ac || !seEnabled) return;
    const t = when ?? ac.currentTime;
    const src = ac.createBufferSource();
    src.buffer = noiseBuffer;
    const filter = ac.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 1500;
    filter.Q.value = 0.8;
    const gain = ac.createGain();
    // 細かい3連の立ち上がり＋減衰で手拍子っぽく
    gain.gain.setValueAtTime(0, t);
    [0, 0.01, 0.02].forEach(d => {
        gain.gain.setValueAtTime(0.9, t + d);
        gain.gain.exponentialRampToValueAtTime(0.2, t + d + 0.008);
    });
    gain.gain.setValueAtTime(0.7, t + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
    src.connect(filter).connect(gain).connect(ac.destination);
    src.start(t);
    src.stop(t + 0.2);
}

// メトロノームの音（小節の頭＝accent は高い音）。効果音OFFでも、メトロノームONなら鳴らす
function playMetronomeTick(when, accent) {
    const ac = getAudio();
    if (!ac) return;
    const osc = ac.createOscillator();
    osc.type = 'square';
    osc.frequency.value = accent ? 1600 : 1000;
    const gain = ac.createGain();
    gain.gain.setValueAtTime(0.0001, when);
    gain.gain.exponentialRampToValueAtTime(accent ? 0.22 : 0.14, when + 0.002);
    gain.gain.exponentialRampToValueAtTime(0.0001, when + 0.05);
    osc.connect(gain).connect(ac.destination);
    osc.start(when);
    osc.stop(when + 0.06);
    metronomeNodes.push(osc);
    osc.onended = () => { metronomeNodes = metronomeNodes.filter(n => n !== osc); };
}

// プレイ中、少し先までの拍のメトロノーム音を予約する（ノーツと同じ「プレイ時間」基準なので、判定バーに届くタイミングと揃う）
const METRONOME_LOOKAHEAD_MS = 120;
function scheduleMetronome() {
    if (!metronomeEnabled || intervalMode !== 'bpm') return;
    const ac = getAudio();
    if (!ac) return;
    const beatMs = 60000 / bpm;
    while (nextBeatIndex * beatMs <= playTimeMs + METRONOME_LOOKAHEAD_MS) {
        const delay = nextBeatIndex * beatMs - playTimeMs;
        if (delay > -30) playMetronomeTick(ac.currentTime + Math.max(0, delay) / 1000, nextBeatIndex % 4 === 0); // 大きく遅れた拍（タブ切替後など）は鳴らさない
        nextBeatIndex++;
    }
}

// 予約済みでまだ鳴っていないメトロノーム音を取り消す（一時停止・終了時）
function cancelMetronome() {
    for (const osc of metronomeNodes) { try { osc.stop(0); } catch (e) { /* 既に止まっている */ } }
    metronomeNodes = [];
    if (bpm > 0) nextBeatIndex = Math.ceil(playTimeMs / (60000 / bpm) - 1e-6); // 再開時はまだ鳴らしていない拍から
}

// 成功時の効果音（PERFECTは少し高い音）
function playHitSE(judge) {
    const ac = getAudio();
    if (!ac || !seEnabled) return;
    const t = ac.currentTime;
    const osc = ac.createOscillator();
    osc.type = 'triangle';
    osc.frequency.value = judge === 'PERFECT' ? 1320 : 880;
    const gain = ac.createGain();
    gain.gain.setValueAtTime(0.35, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
    osc.connect(gain).connect(ac.destination);
    osc.start(t);
    osc.stop(t + 0.12);
}

// ===== 速度の目安計算 =====
// 画面上のcanvasの高さ（fitCanvas() で設定した表示サイズ。非表示中でも取得できる）
function measureCanvasHeight() {
    return parseFloat(canvas.style.height) || canvas.height;
}

// ノーツが画面上端から判定バー中央に届くまでの時間（ms）
function travelTimeMs(speed, h) {
    const noteH = Math.max(20, h * 0.025);
    const dist = (h - barFromBottom()) + noteH / 2; // ノーツ中心(-noteH/2) → 判定バー中央
    return dist / (speed * FRAME_BASE) * 1000;
}

// canvas内の文字サイズ・位置を画面幅に合わせて縮める（幅360px以上は等倍、それ未満は最小0.6倍まで縮小）
function px(n) {
    return Math.round(n * clamp(canvas.width / 360, 0.6, 1));
}

// 数値を範囲内に収める
function clamp(v, min, max) {
    return Math.min(max, Math.max(min, v));
}

// 現在選択中の間隔指定方法
function getIntervalMode() {
    const checked = document.querySelector('input[name="intervalMode"]:checked');
    return checked ? checked.value : 'ms';
}

// BPMとノーツ間隔（n分音符）から生成間隔(ms)を計算
function bpmToIntervalMs(bpm, division) {
    // 1拍 = 4分音符 = 60000/BPM ms。n分音符はその 4/n 倍
    return (60000 / bpm) * (4 / division);
}

// 現在選択中のクリア条件
function getClearMode() {
    const checked = document.querySelector('input[name="clearMode"]:checked');
    return checked ? checked.value : 'combo';
}

// 設定UIの有効/無効とプレビュー表示を更新
function updateConfigUI() {
    // 間隔の指定方法
    const mode = getIntervalMode();
    document.getElementById('intervalConfig').disabled = mode !== 'ms';
    document.getElementById('bpmConfig').disabled = mode !== 'bpm';
    document.getElementById('divisionConfig').disabled = mode !== 'bpm';
    document.getElementById('metronomeConfig').disabled = mode !== 'bpm';
    document.getElementById('msRow').style.opacity = mode === 'ms' ? 1 : 0.4;
    document.getElementById('bpmRow').style.opacity = mode === 'bpm' ? 1 : 0.4;

    const uiBpm = clamp(Number(document.getElementById('bpmConfig').value) || 150, 30, 400);
    const division = Number(document.getElementById('divisionConfig').value) || 8;
    document.getElementById('intervalPreview').textContent = ` → ${Math.round(bpmToIntervalMs(uiBpm, division))}ms間隔`;

    // コンボ表示の濃さ
    document.getElementById('comboOpacityValue').textContent =
        `${document.getElementById('comboOpacityConfig').value}%`;

    // クリア条件
    const cMode = getClearMode();
    document.getElementById('clearComboConfig').disabled = cMode !== 'combo';
    document.getElementById('clearScoreConfig').disabled = cMode !== 'score';
    document.getElementById('clearComboRow').style.opacity = cMode === 'combo' ? 1 : 0.4;
    document.getElementById('clearScoreRow').style.opacity = cMode === 'score' ? 1 : 0.4;

    // 同時押し（OFFの時は確率欄を使わない）
    const chordOn = document.getElementById('chordConfig').checked;
    document.getElementById('chordRateConfig').disabled = !chordOn;
    document.getElementById('chordRateRow').style.opacity = chordOn ? 1 : 0.4;

    // 操作方法（タッチ操作ON：キー設定は使わずレーン数を選ぶ／OFF：キー設定の文字数がレーン数）
    const touchOn = document.getElementById('touchConfig').checked;
    document.getElementById('keyConfig').disabled = touchOn;
    document.getElementById('keyCaptureBtn').disabled = touchOn;
    document.getElementById('keyConfig').closest('div').style.opacity = touchOn ? 0.4 : 1;
    document.getElementById('laneCountConfig').disabled = !touchOn;
    document.getElementById('laneCountRow').style.opacity = touchOn ? 1 : 0.4;

    // 入力チェック（エラーがあれば各欄の下に表示）
    validateConfig();

    // 落下速度の目安（今の画面サイズで、上端から判定バーまでの時間）
    const h = measureCanvasHeight();
    if (h <= 0) return;
    const speed = clamp(Number(document.getElementById('speedConfig').value) || 6, 1, 20);
    const beatMs = 60000 / uiBpm;
    const fmt = s => {
        const ms = travelTimeMs(s, h);
        let text = `約${(ms / 1000).toFixed(2)}秒`;
        if (mode === 'bpm') text += `（${(ms / beatMs).toFixed(1)}拍）`;
        return text;
    };
    document.getElementById('speedPreview').textContent = ` → 判定バーまで${fmt(speed)}`;

    const rows = [1, 2, 3, 4, 5, 6, 8, 10, 12, 15, 20].map(s => {
        const cur = s === speed ? ' style="color:yellow; font-weight:bold;"' : '';
        return `<tr${cur}><td style="padding:1px 8px;">${s}</td><td style="padding:1px 8px; text-align:left;">${fmt(s)}</td></tr>`;
    }).join('');
    document.getElementById('speedTable').innerHTML =
        `<tr><th style="padding:1px 8px;">速度</th><th style="padding:1px 8px;">判定バーまで</th></tr>${rows}`;
}

// 判定テキストのクラス
class JudgeText {
    constructor(x, y, text, color) {
        this.x = x;
        this.y = y;
        this.text = text;
        this.color = color;
        this.alpha = 1.0;
        this.life = 1.0; // 1秒表示（旧: 60フレーム）
    }

    update(dt) {
        this.y -= 1 * FRAME_BASE * dt; // 上に移動
        this.life -= dt;
        this.alpha = Math.max(0, this.life);
    }

    draw() {
        ctx.save();
        ctx.globalAlpha = this.alpha;
        ctx.fillStyle = this.color;
        ctx.font = `${px(20)}px sans-serif`;
        ctx.textAlign = 'center';
        const sy = screenY(this.y);
        ctx.fillText(this.text, projX(this.x, sy), sy);
        ctx.restore();
    }
}

// レーンごとの色（1,3,5…レーン＝赤／2,4,6…レーン＝白 を交互に）
const LANE_COLORS = [
    { note: '#ff3b3b', missed: '#7a1010', lane: 'rgba(255, 60, 60, 0.12)', hit: 'rgba(255, 90, 90, 0.35)' },   // 奇数レーン（赤）
    { note: '#ffffff', missed: '#666666', lane: 'rgba(255, 255, 255, 0.06)', hit: 'rgba(255, 255, 255, 0.3)' } // 偶数レーン（白）
];
function laneColor(column) {
    return LANE_COLORS[column % LANE_COLORS.length];
}

const LANE_FLASH_SEC = 0.12; // レーンが光る時間（秒）

// ===== 奥行き表示 =====
// ゲームの計算（落下・判定・タップ位置）は今まで通りの平面の座標で行い、描画の時だけ横方向を縮める。
// 判定バーの高さでちょうど等倍、上（奥）ほど狭く、判定バーより下（手前）は少し広がる。
const DEPTH_TOP_SCALE = 0.3; // 画面上端でのレーン全体の幅（判定バー位置に対する割合）
// 縦方向の遠近の強さ。ノーツは奥ではゆっくり、手前ほど速く見える（一定の速さのままだと、奥行きのせいで判定バー付近で減速して見えるため）。
// 画面上端での見た目の速さ＝本来の速さ×この値、判定バーでは÷この値。1で縦方向の遠近なし（等速）
const DEPTH_V_STRENGTH = 0.6;

// ゲーム内の高さ y（等速で落ちる位置。判定にはこちらを使う）→ 画面に描く高さ
// 判定バーの位置と画面上端は動かさず、その間を遠近法の式で詰める。判定バーより下はバーでの速さのまま直線で延ばす
function screenY(y) {
    if (!depthEnabled) return y;
    const barY = hitZoneTop + hitZoneHeight / 2;
    const T = DEPTH_V_STRENGTH;
    if (y >= barY) return barY + (y - barY) / T;
    const z = 1 + (barY - y) * (1 / T - 1) / barY; // 奥行き（判定バー=1、画面上端=1/T）
    return barY * (1 / z - T) / (1 - T);
}

// 高さ y での横幅の倍率
function depthScale(y) {
    if (!depthEnabled) return 1;
    const barY = hitZoneTop + hitZoneHeight / 2;
    return DEPTH_TOP_SCALE + (1 - DEPTH_TOP_SCALE) * (y / barY);
}

// 平面の x 座標を、高さ y での画面上の x 座標に変換（画面中央を中心に縮める）
function projX(x, y) {
    const cx = canvas.width / 2;
    return cx + (x - cx) * depthScale(y);
}

// 平面上の長方形（左x・幅w・上端y1・下端y2）を、奥行きをつけた台形のパスにする
function quadPath(x, w, y1, y2) {
    ctx.beginPath();
    ctx.moveTo(projX(x, y1), y1);
    ctx.lineTo(projX(x + w, y1), y1);
    ctx.lineTo(projX(x + w, y2), y2);
    ctx.lineTo(projX(x, y2), y2);
    ctx.closePath();
}

// レーン背景を描画
function drawLanes() {
    const H = canvas.height;
    for (let i = 0; i < columns; i++) {
        quadPath(i * colWidth, colWidth, 0, H);
        ctx.fillStyle = laneColor(i).lane;
        ctx.fill();
        // 押したレーンを一瞬光らせる
        if (laneFlash[i] > 0) {
            ctx.fillStyle = `rgba(255, 255, 255, ${0.25 * laneFlash[i] / LANE_FLASH_SEC})`;
            ctx.fill();
        }
    }
    // レーンの区切り線（奥行きありの時は両端の線も引いて、ステージの形が分かるようにする）
    ctx.lineWidth = 1;
    const from = depthEnabled ? 0 : 1, to = depthEnabled ? columns : columns - 1;
    for (let i = from; i <= to; i++) {
        const edge = i === 0 || i === columns;
        ctx.strokeStyle = edge ? 'rgba(255, 255, 255, 0.45)' : 'rgba(255, 255, 255, 0.15)';
        const x = i * colWidth;
        const off = depthEnabled ? 0 : 0.5; // 平面の時は1px線をくっきり描く
        ctx.beginPath();
        ctx.moveTo(depthEnabled ? projX(x, 0) : Math.round(x) + off, 0);
        ctx.lineTo(depthEnabled ? projX(x, H) : Math.round(x) + off, H);
        ctx.stroke();
    }
}

// レーン内のノーツ横位置と幅（左右の余白はレーン幅の15%、最大20px。レーン数が多くても幅は必ず正になる）
function noteRect(column) {
    const pad = Math.min(20, colWidth * 0.15);
    return { x: column * colWidth + pad, width: colWidth - pad * 2 };
}

// 落下オブジェクトのクラス
class Falling {
    // column: どの列に落ちるか
    constructor(column) {
        this.column = column;
        ({ x: this.x, width: this.width } = noteRect(column));
        this.y = -Math.max(20, canvas.height * 0.025);
        this.speed = fallingSpeed * FRAME_BASE; // px/秒（60fpsで旧仕様と同じ速さ）
        this.hit = false;
        this.missed = false;
        this.height = Math.max(20, canvas.height * 0.025);
    }

    // 経過時間に応じてy座標を更新
    update(dt) {
        this.y += this.speed * dt;

        // ヒットゾーンを通り過ぎた場合、ミス判定（判定調整ぶんずらして判定する）
        if (!this.hit && !this.missed && this.y - judgeOffsetPx > hitZoneBottom) {
            this.missed = true;
            registerMiss();
            judgeTexts.push(new JudgeText(this.x + this.width / 2, Math.min(hitZoneBottom, canvas.height - px(12)), 'MISS', 'gray')); // 判定範囲の下端が画面外でも文字は画面内に
        }
    }

    draw() {
        const lc = laneColor(this.column);
        let color = lc.note;
        if (this.hit) color = 'gray';
        if (this.missed) color = lc.missed;
        ctx.fillStyle = color;
        // 奥にあるほど小さく（中心の高さは判定に使う位置のまま）
        const yc = screenY(this.y + this.height / 2);
        const hh = this.height * Math.max(0.3, depthScale(yc));
        quadPath(this.x, this.width, yc - hh / 2, yc + hh / 2);
        ctx.fill();
    }
}

// ミス時の共通処理
function registerMiss() {
    missCount++;
    stats.miss++;
    combo = 0;
}

// 落下オブジェクトを生成
// ・同時押しON：設定した確率で、別々の2レーンに同時に落とす（レーンが2つ以上ある時のみ）
// ・同じレーンの連続を許可：全レーンから完全ランダム
// ・許可しない：直近2回の列と被らないように（列数が少ない場合は可能な範囲で避ける）
function spawn() {
    const all = [...Array(columns).keys()];
    const count = chordEnabled && columns >= 2 && Math.random() < chordRate ? 2 : 1;
    let pool = all;
    if (!allowSameLane) {
        pool = all.filter(c => !lastCols.includes(c) && !prevCols.includes(c));
        if (pool.length < count) pool = all.filter(c => !lastCols.includes(c)); // 列が少ない：直前だけ避ける
        if (pool.length < count) pool = all; // それでも足りない：制約なし
    }
    pool = [...pool];
    const cols = [];
    for (let i = 0; i < count; i++) {
        cols.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
    }
    prevCols = lastCols;
    lastCols = cols;
    for (const col of cols) fallingObjs.push(new Falling(col));
}

// ヒットゾーンを描画
function drawHitZone() {
    ctx.strokeStyle = 'white';
    ctx.lineWidth = 2;

    for (let i = 0; i < columns; i++) {
        ctx.fillStyle = laneColor(i).hit;
        const { x, width } = noteRect(i);
        const height = Math.max(20, canvas.height * 0.025);
        const y = hitZoneTop + hitZoneHeight / 2 - height / 2;
        quadPath(x, width, y, y + height);
        ctx.fill();
        ctx.stroke();
    }
}

// コンボ表示
function drawCombo() {
    if (combo < 2 || comboOpacity <= 0) return;
    ctx.save();
    ctx.fillStyle = `rgba(255, 255, 255, ${comboOpacity})`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `bold ${px(48)}px sans-serif`;
    ctx.fillText(String(combo), canvas.width / 2, canvas.height * 0.35);
    ctx.font = `${px(20)}px sans-serif`;
    ctx.fillText('COMBO', canvas.width / 2, canvas.height * 0.35 + px(38));
    ctx.restore();
}

// メインループの開始・停止
function startLoop() {
    stopLoop();
    lastFrameTime = null;
    rafId = requestAnimationFrame(updateGame);
}
function stopLoop() {
    if (rafId !== null) cancelAnimationFrame(rafId);
    rafId = null;
}

// ゲームループ（毎フレーム描画・判定）
function updateGame(now) {
    rafId = null;
    if (!gameStarted || isPaused) return;

    if (lastFrameTime === null) lastFrameTime = now;
    const dt = Math.min((now - lastFrameTime) / 1000, 0.1); // タブ切替等の大ジャンプを抑制
    lastFrameTime = now;
    playTimeMs += dt * 1000;
    scheduleMetronome();

    // 経過時間でノーツ生成（BPMのリズムが崩れないよう余りを持ち越す）
    spawnTimer += dt * 1000;
    while (spawnTimer >= spawnIntervalMs) {
        spawnTimer -= spawnIntervalMs;
        spawn();
    }

    for (let i = 0; i < columns; i++) laneFlash[i] = Math.max(0, (laneFlash[i] || 0) - dt);

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    drawLanes();

    for (let i = fallingObjs.length - 1; i >= 0; i--) {
        const obj = fallingObjs[i];
        obj.update(dt);
        // オートプレイ：判定バーの中央に来たら自動で叩く
        if (autoPlay && !obj.hit && !obj.missed && obj.y + obj.height / 2 >= hitZoneTop + hitZoneHeight / 2) {
            obj.y = hitZoneTop + hitZoneHeight / 2 - obj.height / 2; // 描画が遅い環境で行き過ぎても、必ず中央（PERFECT）で叩く
            obj.hit = true;
            judgeHit(obj, obj.column);
        }
        obj.draw();
        // 画面外に出たら削除（判定調整でミス判定がまだ済んでいないものは残す）
        if (obj.y > canvas.height + 100 && (obj.hit || obj.missed)) fallingObjs.splice(i, 1);
    }

    drawHitZone();
    drawCombo();

    for (let i = judgeTexts.length - 1; i >= 0; i--) {
        const judgeText = judgeTexts[i];
        judgeText.update(dt);
        judgeText.draw();
        if (judgeText.life <= 0) judgeTexts.splice(i, 1);
    }

    // スコア・ミス数・コンボ表示
    ctx.fillStyle = 'white';
    ctx.font = `${px(17)}px sans-serif`;
    ctx.textAlign = 'start';
    ctx.fillText(`Score: ${score}`, px(12), px(26));
    ctx.fillText(`Miss: ${missCount}`, px(12), px(47));
    ctx.fillText(clearMode === 'combo' ? `Combo: ${combo} / ${clearCombo}` : `Combo: ${combo}`, px(12), px(68));
    if (autoPlay) {
        ctx.save();
        ctx.fillStyle = 'orange';
        ctx.textAlign = 'right';
        ctx.fillText('AUTO', canvas.width - px(12), 56 + px(17)); // 右上の一時停止ボタンの下
        ctx.restore();
    }

    const cleared = clearMode === 'combo' ? combo >= clearCombo : score >= clearScore;
    if (cleared) {
        gameClear();
        return;
    }
    rafId = requestAnimationFrame(updateGame);
}

// 判定処理を行う関数
function judgeHit(obj, col) {
    const drawCenter = obj.y + obj.height / 2; // 画面上の位置（判定文字の表示用）
    const objCenter = drawCenter - judgeOffsetPx; // 判定調整ぶんずらした位置で判定する
    let judge = null;
    let points = 0;
    let color = 'white';

    if (objCenter >= fastZoneTop && objCenter <= fastZoneBottom) {
        judge = 'FAST'; points = 0.5; color = 'cyan'; stats.fast++;
    } else if (objCenter >= goodZoneTop && objCenter <= goodZoneBottom) {
        judge = 'PERFECT'; points = 1; color = 'yellow'; stats.perfect++;
    } else if (objCenter >= lateZoneTop && objCenter <= lateZoneBottom) {
        judge = 'LATE'; points = 0.5; color = 'red'; stats.late++;
    } else {
        // ヒットゾーン外での入力はミス
        judge = 'MISS'; points = 0; color = 'gray';
        registerMiss();
    }

    if (judge !== 'MISS') {
        playHitSE(judge);
        combo++;
        if (combo > maxCombo) maxCombo = combo;
    }

    judgeTexts.push(new JudgeText(obj.x + obj.width / 2, Math.min(drawCenter, canvas.height - px(12)), judge, color));
    score += points;
    return judge !== 'MISS';
}

// キー入力イベント
document.addEventListener('keydown', e => {
    if (keyCapture) return; // 「キーを押して設定」中は別の処理で受け取る
    // P・Esc：プレイ中なら一時停止、一時停止中なら再開（押しっぱなしでの連続切替は無視）
    if ((e.code === 'KeyP' || e.code === 'Escape') && gameStarted) {
        if (e.repeat) return;
        if (isPaused) resumeGame(); else pauseGame();
        return;
    }
    if (isPaused) return;
    if (!gameStarted && !isCountingDown && e.code === 'Space') {
        // 設定欄に入力中のスペースではスタートしない
        const tag = e.target && e.target.tagName;
        if (tag === 'INPUT' || tag === 'SELECT' || tag === 'BUTTON') return;
        e.preventDefault();
        if (isResultShown && performance.now() < resultUnlockAt) return; // クリア直後の押しっぱなし・連打ではやり直さない
        startGame();
        return;
    }
    if (!gameStarted || e.repeat) return; // キー押しっぱなしの連続入力は無視
    if (autoPlay) return; // オートプレイ中はキー入力で判定しない
    if (!keyMap.hasOwnProperty(e.code)) return;
    e.preventDefault(); // Space のスクロール、Tab のフォーカス移動などを止める
    hitLane(keyMap[e.code]);
});

// タッチ（マウス）入力：タップした位置の横座標でレーンを決める。
// canvasの下の余白など、canvasの横幅内ならどこをタップしてもOK（指で画面を隠さずに済む）。複数の指で同時押しも可
document.addEventListener('pointerdown', e => {
    if (!gameStarted || isPaused || autoPlay) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (e.target.closest && e.target.closest('button')) return; // 一時停止ボタン等はそのまま押せるように
    const rect = canvas.getBoundingClientRect();
    const innerW = rect.width - canvas.clientLeft * 2; // 枠線を除いた表示幅
    const x = (e.clientX - rect.left - canvas.clientLeft) * canvas.width / innerW;
    if (x < 0 || x >= canvas.width) return;
    e.preventDefault();
    hitLane(clamp(Math.floor(x / colWidth), 0, columns - 1));
});
// 長押しメニュー（スマホ）を出さない
document.addEventListener('contextmenu', e => { if (gameStarted) e.preventDefault(); });

// レーンを押した時の判定（キー・タッチ共通）
function hitLane(col) {
    laneFlash[col] = LANE_FLASH_SEC;
    for (const obj of fallingObjs) {
        if (!obj.hit && !obj.missed && obj.column === col) {
            // 判定バーから離れすぎているノーツは無視（ミスにしない・ノーツも消費しない）
            if (obj.y + obj.height / 2 - judgeOffsetPx < earlyMissTop) break;
            obj.hit = true;
            judgeHit(obj, col);
            break;
        }
    }
}

// 状態リセット（共通）
function resetState() {
    stopLoop();
    cancelMetronome();
    countdownTimers.forEach(clearTimeout);
    countdownTimers = [];
    gameStarted = false;
    isCountingDown = false;
    isPaused = false;
    score = 0;
    missCount = 0;
    combo = 0;
    maxCombo = 0;
    stats = { fast: 0, perfect: 0, late: 0, miss: 0 };
    fallingObjs.length = 0;
    judgeTexts.length = 0;
    lastCols = [];
    prevCols = [];
    spawnTimer = 0;
    laneFlash = [];
    setPlayingUI(false);
    removeStatsChart();
    document.getElementById('pauseMenu').style.display = 'none';
}

// ===== 前回プレイした設定の保存・反映（クッキー） =====
const LAST_CONFIG_KEY = 'otimonoLastConfig';
const SAVED_VALUE_IDS = ['laneCountConfig', 'keyConfig', 'speedConfig', 'intervalConfig', 'bpmConfig', 'divisionConfig', 'clearComboConfig', 'clearScoreConfig', 'comboOpacityConfig', 'chordRateConfig', 'judgeOffsetConfig'];
const SAVED_CHECK_IDS = ['touchConfig', 'depthConfig', 'seConfig', 'autoPlayConfig', 'chordConfig', 'sameLaneConfig', 'metronomeConfig'];

// クッキーから値を取り出す（なければ null）
function readCookie(name) {
    const hit = document.cookie.split('; ').find(c => c.startsWith(name + '='));
    return hit ? decodeURIComponent(hit.slice(name.length + 1)) : null;
}

// 保存してある設定を読み込む（なければ・壊れていれば null）
function loadLastConfig() {
    let text = readCookie(LAST_CONFIG_KEY);
    // index.html を直接開いた場合（file://）はクッキーが使えないブラウザがあるため、予備の保存先も見る
    if (text === null) {
        try { text = localStorage.getItem(LAST_CONFIG_KEY); } catch (e) { text = null; }
    }
    if (text === null) return null;
    try {
        const data = JSON.parse(text);
        return data && typeof data === 'object' ? data : null;
    } catch (e) {
        return null;
    }
}

// 現在のフォームの内容を保存（1年間有効）
function saveLastConfig() {
    const data = { intervalMode: getIntervalMode(), clearMode: getClearMode() };
    SAVED_VALUE_IDS.forEach(id => { data[id] = document.getElementById(id).value; });
    SAVED_CHECK_IDS.forEach(id => { data[id] = document.getElementById(id).checked; });
    const text = JSON.stringify(data);
    document.cookie = `${LAST_CONFIG_KEY}=${encodeURIComponent(text)}; max-age=${60 * 60 * 24 * 365}; path=/; SameSite=Lax`;
    if (readCookie(LAST_CONFIG_KEY) === null) {
        try { localStorage.setItem(LAST_CONFIG_KEY, text); } catch (e) { /* 保存できない環境では何もしない */ }
    }
    updateLoadLastBtn();
}

// 保存してある設定をフォームに反映
function applyLastConfig() {
    const data = loadLastConfig();
    if (!data) return;
    SAVED_VALUE_IDS.forEach(id => { if (typeof data[id] === 'string') document.getElementById(id).value = data[id]; });
    SAVED_CHECK_IDS.forEach(id => { if (typeof data[id] === 'boolean') document.getElementById(id).checked = data[id]; });
    for (const name of ['intervalMode', 'clearMode']) {
        const radio = [...document.querySelectorAll(`input[name="${name}"]`)].find(r => r.value === data[name]);
        if (radio) radio.checked = true;
    }
    updateConfigUI(); // 有効/無効・目安表示・入力チェックを更新
}

// 保存がない時は「前回の設定」ボタンを押せなくする
function updateLoadLastBtn() {
    const btn = document.getElementById('loadLastBtn');
    const has = loadLastConfig() !== null;
    btn.disabled = !has;
    btn.title = has ? '' : 'まだプレイした記録がありません';
}

// ===== 入力チェック =====
// 数値欄のルール（無効化されている欄＝今のモードで使わない欄はチェックしない）
const NUMBER_RULES = [
    { id: 'speedConfig', min: 1, max: 20 },
    { id: 'intervalConfig', min: 50, max: 2000 },
    { id: 'bpmConfig', min: 30, max: 400 },
    { id: 'clearComboConfig', min: 1, max: 10000, integer: true },
    { id: 'clearScoreConfig', min: 1, max: 10000 },
    { id: 'chordRateConfig', min: 1, max: 100 },
    { id: 'judgeOffsetConfig', min: -200, max: 200 }
];

// ===== キー設定 =====
// キーはキーボード上の位置（KeyboardEvent.code）で判定する。設定欄には次のように書く（区切りは空白・カンマ・読点）
// ・1文字のキー：A〜Z、0〜9、; . / -（区切りなしで「DFJK」とまとめて書いてもよい）
// ・名前で書くキー：Space、Enter、ShiftLeft、ArrowLeft、Numpad1 など（大文字小文字は区別しない）
const CHAR_CODES = { ';': 'Semicolon', '.': 'Period', '/': 'Slash', '-': 'Minus' };
const NAMED_CODES = [
    'Space', 'Enter', 'Tab', 'Backspace',
    'ShiftLeft', 'ShiftRight', 'ControlLeft', 'ControlRight', 'AltLeft', 'AltRight',
    'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown',
    'Semicolon', 'Quote', 'Comma', 'Period', 'Slash', 'Backslash', 'Minus', 'Equal',
    'BracketLeft', 'BracketRight', 'Backquote', 'IntlRo', 'IntlYen', 'Convert', 'NonConvert', 'KanaMode',
    'Numpad0', 'Numpad1', 'Numpad2', 'Numpad3', 'Numpad4', 'Numpad5', 'Numpad6', 'Numpad7', 'Numpad8', 'Numpad9',
    'NumpadAdd', 'NumpadSubtract', 'NumpadMultiply', 'NumpadDivide', 'NumpadDecimal', 'NumpadEnter'
];
// よく使う別名
const KEY_ALIASES = {
    SPC: 'Space', SPACEBAR: 'Space', RETURN: 'Enter',
    LSHIFT: 'ShiftLeft', RSHIFT: 'ShiftRight', LCTRL: 'ControlLeft', RCTRL: 'ControlRight', LALT: 'AltLeft', RALT: 'AltRight',
    LEFT: 'ArrowLeft', RIGHT: 'ArrowRight', UP: 'ArrowUp', DOWN: 'ArrowDown', '←': 'ArrowLeft', '→': 'ArrowRight', '↑': 'ArrowUp', '↓': 'ArrowDown'
};
const RESERVED_CODES = { KeyP: 'P', Escape: 'Esc' }; // 一時停止用

// 設定欄の名前 → code（使えなければ null）
function nameToCode(name) {
    const up = name.toUpperCase();
    if (KEY_ALIASES[up]) return KEY_ALIASES[up];
    return NAMED_CODES.find(c => c.toUpperCase() === up) || null;
}
// 1文字 → code（使えなければ null）
function charToCode(ch) {
    const up = ch.toUpperCase();
    if (/^[A-Z]$/.test(up)) return 'Key' + up;
    if (/^[0-9]$/.test(ch)) return 'Digit' + ch;
    return CHAR_CODES[ch] || null;
}
// code → 設定欄に書く表記（使えないキーなら null）
function codeToName(code) {
    let m;
    if ((m = /^Key([A-Z])$/.exec(code))) return m[1];
    if ((m = /^Digit([0-9])$/.exec(code))) return m[1];
    const ch = Object.keys(CHAR_CODES).find(c => CHAR_CODES[c] === code);
    if (ch) return ch;
    return NAMED_CODES.includes(code) ? code : null;
}

// キー設定を解析して { codes, error } を返す（全角文字も可）
function parseKeys(str) {
    const tokens = str.normalize('NFKC').split(/[,、\s]+/).filter(t => t !== '');
    const codes = [], invalid = [];
    for (const t of tokens) {
        const named = nameToCode(t);
        if (named) { codes.push(named); continue; }
        // 大文字小文字が混ざった単語（Shfit など）は名前の書き間違いとみなす（dfjk・DFJK のようなまとめ書きは可）
        if (t.length > 1 && /[a-z]/.test(t) && /[A-Z]/.test(t)) { invalid.push(t); continue; }
        // 名前でなければ1文字ずつ（「DFJK」のようなまとめ書き）
        for (const ch of t) {
            const c = charToCode(ch);
            if (c) codes.push(c); else invalid.push(ch);
        }
    }
    const problems = [];
    if (tokens.length === 0) problems.push('キーを1つ以上入力してください（例: DFJK）');
    if (invalid.length > 0) problems.push(`使えないキーがあります: ${[...new Set(invalid)].join(' ')}（Space などの名前で書くか、「キーを押して設定」を使ってください）`);
    const reserved = [...new Set(codes.filter(c => RESERVED_CODES[c]))];
    if (reserved.length > 0) problems.push(`${reserved.map(c => RESERVED_CODES[c]).join(', ')} は一時停止用のため使えません`);
    const dup = [...new Set(codes.filter((c, i) => codes.indexOf(c) !== i))];
    if (dup.length > 0) problems.push(`キーが重複しています: ${dup.map(codeToName).join(', ')}`);
    return { codes, error: problems.join(' / ') };
}

// ----- 「キーを押して設定」：押したキーを順に記録する -----
let keyCapture = null; // 設定中なら { before: 元の設定欄の値, codes: [] }

function startKeyCapture() {
    const btn = document.getElementById('keyCaptureBtn');
    const input = document.getElementById('keyConfig');
    keyCapture = { before: input.value, codes: [] };
    btn.blur(); // Space・Enter でボタンがもう一度押されないように
    btn.classList.add('capturing');
    btn.textContent = '記録中…（Enterで確定／Escで取消／BackSpaceで1つ戻す）';
    input.value = '';
    input.placeholder = '左のレーンから順にキーを押す';
}

function endKeyCapture(apply) {
    if (!keyCapture) return;
    const input = document.getElementById('keyConfig');
    if (!apply || keyCapture.codes.length === 0) input.value = keyCapture.before;
    keyCapture = null;
    const btn = document.getElementById('keyCaptureBtn');
    btn.classList.remove('capturing');
    btn.textContent = 'キーを押して設定';
    input.placeholder = '';
    updateConfigUI();
}

// 設定中のキー入力（他のキー処理より先に受け取って止める）
window.addEventListener('keydown', e => {
    if (!keyCapture) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.repeat) return;
    if (e.code === 'Enter' || e.code === 'NumpadEnter') { endKeyCapture(true); return; }
    if (e.code === 'Escape') { endKeyCapture(false); return; }
    if (e.code === 'Backspace') keyCapture.codes.pop();
    else if (codeToName(e.code) && !RESERVED_CODES[e.code] && !keyCapture.codes.includes(e.code)) keyCapture.codes.push(e.code);
    document.getElementById('keyConfig').value = keyCapture.codes.map(codeToName).join(' ');
}, true);
// 他の場所をクリックしたら、そこまでの内容で確定
document.addEventListener('pointerdown', e => {
    if (keyCapture && e.target.id !== 'keyCaptureBtn') endKeyCapture(true);
}, true);

// 数値欄1つをチェックしてエラーメッセージを返す（問題なければ空文字）
function checkNumber(rule) {
    const el = document.getElementById(rule.id);
    if (el.disabled) return '';
    const raw = el.value.trim();
    const n = Number(raw);
    if (raw === '' || !Number.isFinite(n)) return '数値を入力してください'; // 数値以外の入力は value が空になる
    if (n < rule.min || n > rule.max) return `${rule.min}〜${rule.max} の範囲で入力してください`;
    if (rule.integer && !Number.isInteger(n)) return '整数で入力してください';
    return '';
}

// 入力欄の下にエラーメッセージを表示／消去（表示用の要素は初回に自動で作る）
function setFieldError(id, message) {
    const input = document.getElementById(id);
    let box = document.getElementById(id + 'Error');
    if (!box) {
        box = document.createElement('div');
        box.id = id + 'Error';
        box.className = 'field-error';
        input.closest('div').appendChild(box);
        input.setAttribute('aria-describedby', box.id);
    }
    box.textContent = message;
    box.style.display = message ? 'block' : 'none';
    input.classList.toggle('invalid', message !== '');
    input.setAttribute('aria-invalid', message !== '' ? 'true' : 'false');
}

// 設定フォーム全体をチェックしてエラー表示を更新。問題なければ { touch, codes, lanes } を、あれば null を返す
function validateConfig() {
    let ok = true;
    const touch = document.getElementById('touchConfig').checked;
    // タッチ操作の時はキー設定を使わないのでチェックしない
    const parsed = touch ? { codes: [], error: '' } : parseKeys(document.getElementById('keyConfig').value);
    setFieldError('keyConfig', parsed.error);
    if (parsed.error) ok = false;
    for (const rule of NUMBER_RULES) {
        const error = checkNumber(rule);
        setFieldError(rule.id, error);
        if (error) ok = false;
    }
    if (!ok) return null;
    if (touch) {
        const lanes = clamp(Math.floor(Number(document.getElementById('laneCountConfig').value)) || 4, 1, 8);
        return { touch: true, codes: [], lanes };
    }
    return { touch: false, codes: parsed.codes, lanes: parsed.codes.length };
}

// 設定フォームから値を読み込む（config: validateConfig() のチェック済みの結果）
function readConfig(config) {
    touchMode = config.touch;
    columns = config.lanes;
    keyMap = {};
    config.codes.forEach((c, i) => { keyMap[c] = i; });

    fallingSpeed = clamp(Number(document.getElementById('speedConfig').value) || 6, 1, 20);
    intervalMode = getIntervalMode();
    if (intervalMode === 'bpm') {
        bpm = clamp(Number(document.getElementById('bpmConfig').value) || 150, 30, 400);
        const division = Number(document.getElementById('divisionConfig').value) || 8;
        spawnIntervalMs = bpmToIntervalMs(bpm, division);
    } else {
        spawnIntervalMs = clamp(Number(document.getElementById('intervalConfig').value) || 200, 50, 2000);
    }
    clearMode = getClearMode();
    clearScore = clamp(Number(document.getElementById('clearScoreConfig').value) || 100, 1, 10000);
    clearCombo = clamp(Math.floor(Number(document.getElementById('clearComboConfig').value)) || 50, 1, 10000);
    seEnabled = document.getElementById('seConfig').checked;
    comboOpacity = clamp(Number(document.getElementById('comboOpacityConfig').value), 0, 100) / 100;
    autoPlay = document.getElementById('autoPlayConfig').checked;
    depthEnabled = document.getElementById('depthConfig').checked;
    metronomeEnabled = document.getElementById('metronomeConfig').checked;
    chordEnabled = document.getElementById('chordConfig').checked;
    chordRate = clamp(Number(document.getElementById('chordRateConfig').value) || 20, 1, 100) / 100;
    allowSameLane = document.getElementById('sameLaneConfig').checked;
    // 判定調整：ms → 落下距離(px)。オートプレイは常に見た目どおりの位置で叩くので調整しない
    const offsetMs = clamp(Number(document.getElementById('judgeOffsetConfig').value) || 0, -200, 200);
    judgeOffsetPx = autoPlay ? 0 : fallingSpeed * FRAME_BASE * offsetMs / 1000;
}

// BPM指定時：最初のノーツがカウントイン後の拍の頭（ノーツ間隔のグリッド）で判定バーに届くよう、生成タイマーの初期値を決める
function initialSpawnTimer() {
    if (intervalMode !== 'bpm') return 0; // ms指定は従来通り
    const travel = travelTimeMs(fallingSpeed, canvas.height);
    const firstSpawnAt = ((-travel % spawnIntervalMs) + spawnIntervalMs) % spawnIntervalMs; // 開始から最初の生成までの時間
    return spawnIntervalMs - firstSpawnAt; // spawnTimer がこの値から始まると firstSpawnAt 後に生成される
}

// ゲーム開始（設定値取得・初期化・カウントダウン）
function startGame() {
    if (gameStarted || isCountingDown) return; // 二重スタート防止
    // 設定に不正な値があれば開始せず、最初のエラー欄にカーソルを移す
    const config = validateConfig();
    if (!config) {
        if (startScreen.style.display === 'none') backToStartScreen();
        const bad = document.querySelector('#configForm .invalid');
        if (bad) bad.focus();
        return;
    }
    resetState();
    readConfig(config);
    saveLastConfig(); // 今回プレイする設定を「前回の設定」として保存
    startScreen.style.display = 'none';
    canvas.style.display = 'block';
    resizeCanvasVars(); // canvas表示後・列数確定後にサイズ再計算
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    isCountingDown = true;
    getAudio(); // ユーザー操作中に音声を有効化（ブラウザの自動再生制限対策）
    if (intervalMode === 'bpm') {
        bpmCountIn();
    } else {
        countdown(3);
    }
}

// カウントダウン用の大きい文字を描画
function drawCountText(text) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = 'white';
    ctx.font = `${px(80)}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, canvas.width / 2, canvas.height / 2);
    ctx.textAlign = 'start';
    ctx.textBaseline = 'alphabetic';
}

// プレイ開始（カウントダウン終了時）
function beginPlay() {
    countdownTimers = [];
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    isCountingDown = false;
    gameStarted = true;
    setPlayingUI(true);
    spawnTimer = initialSpawnTimer();
    playTimeMs = 0;
    nextBeatIndex = 0;
    startLoop();
}

// カウントダウン表示（3,2,1,スタート）※ms指定時
function countdown(n) {
    if (n > 0) {
        drawCountText(n);
        countdownTimers.push(setTimeout(() => countdown(n - 1), 800));
    } else {
        drawCountText('スタート!');
        countdownTimers.push(setTimeout(beginPlay, 800));
    }
}

// BPMの4分間隔で手拍子4回（4,3,2,1）→次の拍でスタート ※BPM指定時
function bpmCountIn() {
    const beatMs = 60000 / bpm;
    const leadMs = 100; // 音のスケジュール用の少しの余裕
    const ac = getAudio();
    const audioStart = ac ? ac.currentTime + leadMs / 1000 : 0;
    drawCountText('');
    for (let i = 0; i < 4; i++) {
        if (ac) playClap(audioStart + i * beatMs / 1000); // 音は正確な時刻で予約
        countdownTimers.push(setTimeout(() => drawCountText(4 - i), leadMs + i * beatMs));
    }
    countdownTimers.push(setTimeout(beginPlay, leadMs + 4 * beatMs));
}

// プレイ中の表示切替（一時停止ボタンの表示、タップでのスクロール・ズーム防止）
function setPlayingUI(on) {
    document.body.classList.toggle('playing', on);
    const btn = document.getElementById('pauseBtn');
    if (btn) btn.style.display = on ? 'block' : 'none';
}

// 一時停止処理
function pauseGame() {
    isPaused = true;
    stopLoop();
    cancelMetronome();
    setPlayingUI(false);
    document.getElementById('pauseMenu').style.display = 'flex';
}

// 一時停止解除
function resumeGame() {
    if (!isPaused) return;
    isPaused = false;
    document.getElementById('pauseMenu').style.display = 'none';
    setPlayingUI(true);
    startLoop(); // 生成タイマーの経過時間は保持される
}

// 最初からやり直し
function restartGame() {
    resetState();
    startGame();
}

// スタート画面に戻る
function backToStartScreen() {
    resetState();
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    startScreen.style.display = 'flex'; // CSSと同じflexに戻す
    canvas.style.display = 'none';
}

// クリア時の処理（リザルト画面をcanvasの上に表示）
function gameClear() {
    stopLoop();
    cancelMetronome();
    gameStarted = false;
    setPlayingUI(false);
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    document.getElementById('resultScore').textContent = score;
    document.getElementById('resultMiss').textContent = missCount;
    document.getElementById('resultMaxCombo').textContent = maxCombo;
    document.querySelector('#resultOverlay .result-title').textContent = autoPlay ? 'クリア！（オート）' : 'クリア！';
    document.getElementById('resultOverlay').style.display = 'flex';
    isResultShown = true;
    lockResultButtons();

    createStatsChart();
}

// クリア直後、少しの間リザルト画面のボタンを押せなくする（プレイ中のタップ・キー連打で誤って押さないように）
// タッチ操作の時はボタンをタイトルの直下に出して、判定バーのあった高さから離す
const RESULT_LOCK_MS = 1000;
let resultUnlockAt = 0;
let resultLockTimer = null;
function lockResultButtons() {
    const overlay = document.getElementById('resultOverlay');
    overlay.classList.toggle('buttons-top', touchMode);
    const btns = overlay.querySelectorAll('.result-buttons button');
    btns.forEach(b => { b.disabled = true; });
    resultUnlockAt = performance.now() + RESULT_LOCK_MS;
    clearTimeout(resultLockTimer);
    resultLockTimer = setTimeout(() => { btns.forEach(b => { b.disabled = false; }); }, RESULT_LOCK_MS);
}

// リザルト画面を閉じ、統計チャートを破棄
function removeStatsChart() {
    if (statsChartInstance) {
        statsChartInstance.destroy();
        statsChartInstance = null;
    }
    const overlay = document.getElementById('resultOverlay');
    if (overlay) overlay.style.display = 'none';
    isResultShown = false;
}

// 統計チャート作成関数（リザルト画面内の枠に収まるよう responsive で描画）
function createStatsChart() {
    if (statsChartInstance) {
        statsChartInstance.destroy();
        statsChartInstance = null;
    }
    if (typeof Chart === 'undefined') return; // オフライン等でChart.jsが読めない場合はグラフなし

    const chartCtx = document.getElementById('statsChart').getContext('2d');
    statsChartInstance = new Chart(chartCtx, {
        type: 'bar',
        data: {
            labels: ['FAST', 'PERFECT', 'LATE', 'MISS'],
            datasets: [{
                label: '判定回数',
                data: [stats.fast, stats.perfect, stats.late, stats.miss],
                backgroundColor: [
                    'rgba(0, 255, 255, 0.8)',
                    'rgba(255, 255, 0, 0.8)',
                    'rgba(255, 0, 0, 0.8)',
                    'rgba(128, 128, 128, 0.8)'
                ],
                borderColor: [
                    'rgba(0, 255, 255, 1)',
                    'rgba(255, 255, 0, 1)',
                    'rgba(255, 0, 0, 1)',
                    'rgba(128, 128, 128, 1)'
                ],
                borderWidth: 2
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                title: { display: true, text: '判定統計', color: '#fff', font: { size: 16 } },
                legend: { display: false }
            },
            scales: {
                y: {
                    beginAtZero: true,
                    ticks: { color: '#fff', stepSize: 1 },
                    grid: { color: 'rgba(255, 255, 255, 0.2)' }
                },
                x: {
                    ticks: { color: '#fff' },
                    grid: { color: 'rgba(255, 255, 255, 0.2)' }
                }
            }
        }
    });
}
