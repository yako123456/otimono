// ゲーム本体：状態、ノーツ、判定、メインループ、入力、開始〜一時停止

const startScreen = document.getElementById('startScreen');

const FRAME_BASE = 60; // 速度・アニメーションの基準fps（旧仕様の「1フレームあたり」を秒あたりに換算する）

// ゲーム状態管理用の変数
const fallingObjs = []; // 落下オブジェクト配列
let score = 0; // 現在のスコア
let gameStarted = false; // ゲーム開始フラグ
let isCountingDown = false; // カウントダウン中フラグ
let isPaused = false; // 一時停止フラグ
let countdownTimers = []; // カウントダウン用タイマー
let rafId = null; // requestAnimationFrame のID
let lastFrameTime = null; // 前フレームの時刻（ms）
let missCount = 0; // ミス回数
let combo = 0; // 現在のコンボ数
let maxCombo = 0; // 最大コンボ数
let isResultShown = false; // リザルト画面表示中フラグ
let laneFlash = []; // レーンを押した時の光る残り時間（秒）
let playTimeMs = 0; // プレイ開始からの経過時間（一時停止中は進まない）
let nextHitMs = 0; // 次に生成するノーツが判定バーに届く時刻（playTimeMs と同じ基準）

// 統計情報
let stats = { fast: 0, perfect: 0, late: 0, miss: 0 };
let lastCols = []; // 直前に生成した列番号（同時押しなら2つ）
let prevCols = []; // 2つ前に生成した列番号

// 判定結果を表示するための変数
let judgeTexts = []; // 判定テキストの配列

// 落下オブジェクト（ノーツ）
// 高さは持たず、判定バーに届く時刻から毎回計算する。毎フレーム少しずつ動かすと、フレームの区切りの分だけ拍からずれ、
// プレイ中に画面サイズが変わった時（スマホの回転など）にノーツの間隔も変わってしまうため
class Falling {
    // column: どの列に落ちるか / hitMs: 中心が判定バー中央に届く時刻（playTimeMs と同じ基準）
    constructor(column, hitMs) {
        this.column = column;
        this.hitMs = hitMs;
        this.hit = false;
        this.missed = false;
    }

    // 今の中心の高さ（平面の座標。判定にはこれを使う）
    get centerY() {
        return barY - (this.hitMs - playTimeMs) / 1000 * fallingSpeed * FRAME_BASE;
    }

    // 今の上端の高さ
    get topY() {
        return this.centerY - noteHeight() / 2;
    }

    // 叩かれないまま判定範囲を通り過ぎたらミスにする（判定調整ぶんずらして判定する）
    checkMiss() {
        if (this.hit || this.missed || this.topY - judgeOffsetPx <= hitZoneBottom) return;
        this.missed = true;
        registerMiss();
        judgeTexts.push(new JudgeText(this.column, hitZoneBottom, 'MISS', 'gray'));
    }

    draw() {
        const lc = laneColor(this.column);
        let color = lc.note;
        if (this.hit) color = 'gray';
        if (this.missed) color = lc.missed;
        ctx.fillStyle = color;
        // 奥にあるほど小さく（中心の高さは判定に使う位置のまま）
        const { x, width } = noteRect(this.column);
        const yc = screenY(this.centerY);
        const hh = noteHeight() * Math.max(0.3, depthScale(yc));
        quadPath(x, width, yc - hh / 2, yc + hh / 2);
        ctx.fill();
    }
}

// ミス時の共通処理
function registerMiss() {
    missCount++;
    stats.miss++;
    combo = 0;
}

// 時刻 hitMs に判定バーへ届くノーツを生成
// ・同時押しON：設定した確率で、別々の2レーンに同時に落とす（レーンが2つ以上ある時のみ）
// ・同じレーンの連続を許可：全レーンから完全ランダム
// ・許可しない：直近2回の列と被らないように（列数が少ない場合は可能な範囲で避ける）
function spawn(hitMs) {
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
    for (const col of cols) fallingObjs.push(new Falling(col, hitMs));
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

    // 判定バーに届くまでの時間が、画面上端からの落下時間になったノーツを生成
    while (nextHitMs - playTimeMs <= travelTimeMs(fallingSpeed)) {
        spawn(nextHitMs);
        nextHitMs += spawnIntervalMs;
    }

    for (let i = 0; i < columns; i++) laneFlash[i] = Math.max(0, (laneFlash[i] || 0) - dt);

    ctx.clearRect(0, 0, viewW, viewH);
    drawLanes();

    for (let i = fallingObjs.length - 1; i >= 0; i--) {
        const obj = fallingObjs[i];
        // オートプレイ：判定バーの中央に来たら自動で叩く（描画が遅い環境で行き過ぎていても、必ず中央＝PERFECTで判定する）
        if (autoPlay && !obj.hit && obj.hitMs <= playTimeMs) {
            obj.hit = true;
            judgeHit(obj, barY);
        }
        obj.checkMiss();
        obj.draw();
        // 画面外に出たら削除（判定調整でミス判定がまだ済んでいないものは残す）
        if (obj.topY > viewH + 100 && (obj.hit || obj.missed)) fallingObjs.splice(i, 1);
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
        ctx.fillText('AUTO', viewW - px(12), 56 + px(17)); // 右上の一時停止ボタンの下
        ctx.restore();
    }

    const cleared = clearMode === 'combo' ? combo >= clearCombo : score >= clearScore;
    if (cleared) {
        gameClear();
        return;
    }
    rafId = requestAnimationFrame(updateGame);
}

// ノーツを叩いた時の判定（center: 叩いた時のノーツの中心の高さ）
function judgeHit(obj, center) {
    const objCenter = center - judgeOffsetPx; // 判定調整ぶんずらした位置で判定する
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

    judgeTexts.push(new JudgeText(obj.column, center, judge, color));
    score += points;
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
    const x = (e.clientX - rect.left - canvas.clientLeft) * viewW / innerW;
    if (x < 0 || x >= viewW) return;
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
            if (obj.centerY - judgeOffsetPx < earlyMissTop) break;
            obj.hit = true;
            judgeHit(obj, obj.centerY);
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
    laneFlash = [];
    setPlayingUI(false);
    removeStatsChart();
    document.getElementById('pauseMenu').style.display = 'none';
}

// 最初のノーツが判定バーに届く時刻。BPM指定時は、開始後に上端から落ち始めて間に合う中で一番早い拍（ノーツ間隔のグリッド）にする
function firstHitMs() {
    const travel = travelTimeMs(fallingSpeed);
    if (intervalMode === 'bpm') return Math.ceil(travel / spawnIntervalMs) * spawnIntervalMs;
    return travel + spawnIntervalMs;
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
    ctx.clearRect(0, 0, viewW, viewH);
    isCountingDown = true;
    getAudio(); // ユーザー操作中に音声を有効化（ブラウザの自動再生制限対策）
    if (intervalMode === 'bpm') {
        bpmCountIn();
    } else {
        countdown(3);
    }
}

// プレイ開始（カウントダウン終了時）
function beginPlay() {
    countdownTimers = [];
    ctx.clearRect(0, 0, viewW, viewH);
    isCountingDown = false;
    gameStarted = true;
    setPlayingUI(true);
    playTimeMs = 0;
    nextHitMs = firstHitMs();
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
    startLoop();
}

// 最初からやり直し
function restartGame() {
    resetState();
    startGame();
}

// スタート画面に戻る
function backToStartScreen() {
    resetState();
    ctx.clearRect(0, 0, viewW, viewH);
    startScreen.style.display = 'flex'; // CSSと同じflexに戻す
    canvas.style.display = 'none';
}
