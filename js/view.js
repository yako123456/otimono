// 画面まわり：canvas の大きさ、判定範囲の位置、奥行き、描画

// キャンバス・描画コンテキストの取得
const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');

// ゲーム内の座標系の大きさ（px）。canvas の表示サイズ（枠線を含まない）と同じ
let viewW = 0, viewH = 0;
let colWidth = 0; // 1列の幅

// 判定ゾーンの変数
let barY = 0; // 判定バー中央の高さ
let hitZoneTop, hitZoneBottom, hitZoneHeight;
let fastZoneTop, fastZoneBottom, goodZoneTop, goodZoneBottom, lateZoneTop, lateZoneBottom;
let earlyMissTop; // これより上（判定バーから離れすぎ）にあるノーツは、キーを押しても無視する（ミスにしない）

const CANVAS_MAX_W = 600; // canvasの最大幅（縦横比3:4なので最大高さ800）
const CANVAS_BORDER = 2; // 枠線の太さ（style.cssと合わせる）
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
    const headerBottom = document.getElementById('playHeader').getBoundingClientRect().bottom + window.scrollY;
    const border2 = CANVAS_BORDER * 2;
    const marginTop = parseFloat(getComputedStyle(document.getElementById('gameWrap')).marginTop);
    const wide = isWideLayout();
    const bottomGap = wide ? 4 : BOTTOM_GAP;
    const availH = window.innerHeight - headerBottom - marginTop - bottomGap - border2;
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
// ノーツと判定文字の位置は、描くたびに barY と colWidth から計算するので、ここで動かし直す必要はない
function resizeCanvasVars() {
    ({ w: viewW, h: viewH } = fitCanvas());
    // 描画解像度は、表示サイズ（枠線を含まない）× 画面の細かさにしてにじみを防ぐ（細かい画面でも、負荷を抑えるため2倍まで）
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.round(viewW * ratio), h = Math.round(viewH * ratio);
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;
    ctx.setTransform(w / viewW, 0, 0, h / viewH, 0, 0); // 描く側は、今まで通り viewW × viewH の座標で描けばよい
    colWidth = viewW / columns;

    // 判定ゾーンの計算
    // 判定バーの中央を画面下から barFromBottom() の位置に置き、上下に HIT_ZONE_HALF ずつの判定範囲
    barY = viewH - barFromBottom();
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

// ノーツ（と判定バー）の高さ
function noteHeight() {
    return Math.max(20, viewH * 0.025);
}

// ノーツが画面上端から判定バー中央に届くまでの時間（ms）
function travelTimeMs(speed) {
    const dist = barY + noteHeight() / 2; // ノーツ中心(-高さ/2) → 判定バー中央
    return dist / (speed * FRAME_BASE) * 1000;
}

// canvas内の文字サイズ・位置を画面幅に合わせて縮める（幅360px以上は等倍、それ未満は最小0.6倍まで縮小）
function px(n) {
    return Math.round(n * clamp(viewW / 360, 0.6, 1));
}

// 判定の種類と色（リザルト画面の表も、この順番と色で出す）
const JUDGE_COLORS = { FAST: 'cyan', PERFECT: 'yellow', LATE: 'red', MISS: 'gray' };

// 判定テキスト（叩いた高さから上に流れて消える）
class JudgeText {
    constructor(column, y, judge) {
        this.column = column;
        this.fromBar = Math.min(y, viewH - px(12)) - barY; // 判定バーからの高さ（判定範囲の下端が画面外でも、文字は画面内に出す）
        this.judge = judge;
        this.life = 1.0; // 1秒表示（旧: 60フレーム）
    }

    update(dt) {
        this.fromBar -= 1 * FRAME_BASE * dt; // 上に移動
        this.life -= dt;
    }

    draw() {
        ctx.save();
        ctx.globalAlpha = Math.max(0, this.life);
        ctx.fillStyle = JUDGE_COLORS[this.judge];
        ctx.font = `${px(20)}px sans-serif`;
        ctx.textAlign = 'center';
        const sy = screenY(barY + this.fromBar);
        ctx.fillText(this.judge, projX((this.column + 0.5) * colWidth, sy), sy);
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
    const T = DEPTH_V_STRENGTH;
    if (y >= barY) return barY + (y - barY) / T;
    const z = 1 + (barY - y) * (1 / T - 1) / barY; // 奥行き（判定バー=1、画面上端=1/T）
    return barY * (1 / z - T) / (1 - T);
}

// 高さ y での横幅の倍率
function depthScale(y) {
    if (!depthEnabled) return 1;
    return DEPTH_TOP_SCALE + (1 - DEPTH_TOP_SCALE) * (y / barY);
}

// 平面の x 座標を、高さ y での画面上の x 座標に変換（画面中央を中心に縮める）
function projX(x, y) {
    const cx = viewW / 2;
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
    for (let i = 0; i < columns; i++) {
        quadPath(i * colWidth, colWidth, 0, viewH);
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
        ctx.lineTo(depthEnabled ? projX(x, viewH) : Math.round(x) + off, viewH);
        ctx.stroke();
    }
}

// 判定バーの下に、各レーンのキーを描く（タッチ操作の時は keyLabels が空なので出ない）
function drawKeyLabels() {
    const y = barY + barFromBottom() / 2;
    ctx.save();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.6)';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    keyLabels.forEach((label, i) => {
        // 奥行きありでは両端のレーンが画面の外まで広がるので、見えている部分の中央に置く
        const left = Math.max(0, projX(i * colWidth, y));
        const right = Math.min(viewW, projX((i + 1) * colWidth, y));
        ctx.font = `bold ${px(label.length > 1 ? 16 : 22)}px sans-serif`;
        ctx.fillText(label, (left + right) / 2, y, (right - left) * 0.9); // 収まらない名前は横に縮める
    });
    ctx.restore();
}

// レーン内のノーツ横位置と幅（左右の余白はレーン幅の15%、最大20px。レーン数が多くても幅は必ず正になる）
function noteRect(column) {
    const pad = Math.min(20, colWidth * 0.15);
    return { x: column * colWidth + pad, width: colWidth - pad * 2 };
}

// ヒットゾーンを描画
function drawHitZone() {
    ctx.strokeStyle = 'white';
    ctx.lineWidth = 2;

    for (let i = 0; i < columns; i++) {
        ctx.fillStyle = laneColor(i).hit;
        const { x, width } = noteRect(i);
        quadPath(x, width, barY - noteHeight() / 2, barY + noteHeight() / 2);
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
    ctx.fillText(String(combo), viewW / 2, viewH * 0.35);
    ctx.font = `${px(20)}px sans-serif`;
    ctx.fillText('COMBO', viewW / 2, viewH * 0.35 + px(38));
    ctx.restore();
}

// スコア・ミス数・コンボ表示
function drawHud() {
    ctx.fillStyle = 'white';
    ctx.font = `${px(17)}px sans-serif`;
    ctx.textAlign = 'start';
    ctx.fillText(clearMode === 'score' ? `Score: ${score} / ${clearScore}` : `Score: ${score}`, px(12), px(26));
    ctx.fillText(`Miss: ${missCount}`, px(12), px(47));
    ctx.fillText(clearMode === 'combo' ? `Combo: ${combo} / ${clearCombo}` : `Combo: ${combo}`, px(12), px(68));
    if (autoPlay) {
        ctx.fillStyle = 'orange';
        ctx.textAlign = 'right';
        ctx.fillText('AUTO', viewW - px(12), 56 + px(17)); // 右上の一時停止ボタンの下
    }
}

// カウントダウン用の大きい文字を描画
function drawCountdown(text) {
    ctx.save();
    ctx.fillStyle = 'white';
    ctx.font = `${px(80)}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, viewW / 2, viewH / 2);
    ctx.restore();
}

// 今の状態を1枚描く（時間は進めない）
function drawScene() {
    ctx.clearRect(0, 0, viewW, viewH);
    drawLanes();
    drawKeyLabels();
    for (let i = fallingObjs.length - 1; i >= 0; i--) fallingObjs[i].draw(); // 先に届くノーツを手前（上）に重ねる
    drawHitZone();
    // 再開時のカウントダウン中は、数字が並んで紛らわしいのでコンボを出さない
    const count = countdownText();
    if (count) drawCountdown(count); else drawCombo();
    judgeTexts.forEach(t => t.draw());
    drawHud();
}
