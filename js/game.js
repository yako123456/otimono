// ゲーム本体：状態、ノーツ、判定、メインループ、入力、開始〜一時停止

const startScreen = document.getElementById('startScreen');

const FRAME_BASE = 60; // 速度・アニメーションの基準fps（旧仕様の「1フレームあたり」を秒あたりに換算する）

// ゲーム状態管理用の変数
const fallingObjs = []; // 落下オブジェクト配列
let score = 0; // 現在のスコア
let gameStarted = false; // ゲーム開始フラグ（開始前のカウントダウンと一時停止中も true）
let isPaused = false; // 一時停止フラグ
let rafId = null; // requestAnimationFrame のID
let lastFrameTime = null; // 前フレームの時刻（ms）
let missCount = 0; // ミス回数
let combo = 0; // 現在のコンボ数
let maxCombo = 0; // 最大コンボ数
let isResultShown = false; // リザルト画面表示中フラグ
let laneFlash = []; // レーンを押した時の光る残り時間（秒）
let playTimeMs = 0; // ゲーム内の時刻（ms）。0 がプレイ開始の拍で、開始前のカウントダウン中は負の値。一時停止中は進まない
let startAtMs = 0; // カウントダウンが終わってノーツが動き出す時刻（開始時は 0、再開時は一時停止した時刻）
let audioWaitMs = 0; // 音の準備ができるまで開始を待つ残り時間
let nextHitMs = 0; // 次に生成するノーツが判定バーに届く時刻（playTimeMs と同じ基準）

// 統計情報
let stats = { fast: 0, perfect: 0, late: 0, miss: 0 };
let lastCols = []; // 直前に生成した列番号（同時押しなら2つ）
let prevCols = []; // 2つ前に生成した列番号

// 判定結果を表示するための変数
let judgeTexts = []; // 判定テキストの配列

// ノーツの位置を決める時刻。カウントダウン中は、動き出す時刻で止めておく
function noteTimeMs() {
    return Math.max(playTimeMs, startAtMs);
}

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
        return barY - (this.hitMs - noteTimeMs()) / 1000 * fallingSpeed * FRAME_BASE;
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

// ゲームループ（毎フレーム呼ばれる）
function updateGame(now) {
    rafId = null;
    if (!gameStarted || isPaused) return;

    if (lastFrameTime === null) lastFrameTime = now;
    const dt = Math.min((now - lastFrameTime) / 1000, 0.1); // 処理落ちした時の大ジャンプを抑制
    lastFrameTime = now;

    // 音の時計が動き出すまで待つ（待たないと、最初の手拍子だけ遅れて鳴る）。音を出せない環境では時間切れで始める
    if (audioWaitMs > 0 && !isAudioRunning()) audioWaitMs -= dt * 1000;
    else advanceGame(dt);
    drawScene();

    const cleared = clearMode === 'combo' ? combo >= clearCombo : score >= clearScore;
    if (cleared) {
        gameClear();
        return;
    }
    rafId = requestAnimationFrame(updateGame);
}

// ゲームの時間を dt 秒進める
function advanceGame(dt) {
    audioWaitMs = 0;
    playTimeMs += dt * 1000;
    scheduleBeats();

    // 判定バーに届くまでの時間が、画面上端からの落下時間になったノーツを生成
    while (nextHitMs - noteTimeMs() <= travelTimeMs(fallingSpeed)) {
        spawn(nextHitMs);
        nextHitMs += spawnIntervalMs;
    }

    for (let i = fallingObjs.length - 1; i >= 0; i--) {
        const obj = fallingObjs[i];
        // オートプレイ：判定バーの中央に来たら自動で叩く（描画が遅い環境で行き過ぎていても、必ず中央＝PERFECTで判定する）
        if (autoPlay && !obj.hit && obj.hitMs <= noteTimeMs()) {
            obj.hit = true;
            judgeHit(obj, barY);
        }
        obj.checkMiss();
        // 画面外に出たら削除（判定調整でミス判定がまだ済んでいないものは残す）
        if (obj.topY > viewH + 100 && (obj.hit || obj.missed)) fallingObjs.splice(i, 1);
    }

    for (let i = 0; i < columns; i++) laneFlash[i] = Math.max(0, (laneFlash[i] || 0) - dt);
    judgeTexts.forEach(t => t.update(dt));
    judgeTexts = judgeTexts.filter(t => t.life > 0);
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

// 設定欄やボタンを Tab キーで選んでいるか（マウスやタッチで押したら false に戻る）
let usingTabKey = false;
document.addEventListener('pointerdown', () => { usingTabKey = false; }, true);

// Space を、スタートではなく今いる欄の操作（文字の入力、ボタンを押す、チェックの切り替え）に使うか。
// マウスで押しただけのボタンやチェックでは、もう一度押す操作にせずスタートする
function isSpaceForControl({ tagName, type }) {
    if (tagName === 'SELECT' || (tagName === 'INPUT' && !['checkbox', 'radio', 'range'].includes(type))) return true;
    return usingTabKey && ['INPUT', 'BUTTON', 'SUMMARY'].includes(tagName);
}

// キー入力イベント
document.addEventListener('keydown', e => {
    if (keyCapture) return; // 「キーを押して設定」中は別の処理で受け取る
    if (e.code === 'Tab') usingTabKey = true;
    // P・Esc：プレイ中なら一時停止、一時停止中なら再開（押しっぱなしでの連続切替は無視）
    if ((e.code === 'KeyP' || e.code === 'Escape') && gameStarted) {
        if (e.repeat) return;
        if (isPaused) resumeGame(); else pauseGame();
        return;
    }
    if (isPaused) return;
    if (!gameStarted && e.code === 'Space') {
        if (isSpaceForControl(e.target)) return;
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
    if (playTimeMs < startAtMs) return; // カウントダウン中は判定しない（止まっているノーツを狙って叩けてしまうため）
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
    cancelBeats();
    gameStarted = false;
    isPaused = false;
    score = 0;
    missCount = 0;
    combo = 0;
    maxCombo = 0;
    stats = { fast: 0, perfect: 0, late: 0, miss: 0 };
    fallingObjs.length = 0;
    judgeTexts = [];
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
    if (gameStarted) return; // 二重スタート防止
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
    getAudio(); // ユーザー操作中に音声を有効化（ブラウザの自動再生制限対策）
    beginPlay();
}

// 最初の拍からプレイを始める
function beginPlay() {
    startAtMs = 0;
    nextHitMs = firstHitMs();
    gameStarted = true;
    startCountdown();
}

// startAtMs の手前まで時刻を戻して、カウントダウンから進める（ゲーム開始時と、一時停止からの再開時）
const COUNT_STEP_MS = 800; // ms指定時のカウントダウンの数字1つぶんの長さ
function startCountdown() {
    if (intervalMode === 'bpm') {
        // 直前の4拍で手拍子を鳴らす。再開時も、止める前と同じ拍に乗る（音を予約するための余裕を少し足す）
        const beatMs = 60000 / bpm;
        nextBeat = Math.ceil(startAtMs / beatMs) - COUNT_IN_BEATS;
        playTimeMs = nextBeat * beatMs - 100;
    } else {
        playTimeMs = startAtMs - 4 * COUNT_STEP_MS; // 3・2・1・スタート!
    }
    audioWaitMs = 500;
    setPlayingUI(true);
    startLoop();
}

// カウントダウンで画面中央に出す文字（なければ空文字）
function countdownText() {
    if (playTimeMs >= startAtMs) return '';
    if (intervalMode === 'bpm') {
        const beatMs = 60000 / bpm;
        const n = Math.ceil(startAtMs / beatMs) - Math.floor(playTimeMs / beatMs); // 手拍子に合わせて 4・3・2・1
        return n <= COUNT_IN_BEATS ? String(n) : '';
    }
    const n = Math.ceil((startAtMs - playTimeMs) / COUNT_STEP_MS) - 1;
    return n > 0 ? String(n) : 'スタート!';
}

// プレイ中の表示切替（一時停止ボタンの表示、タップでのスクロール・ズーム防止）
function setPlayingUI(on) {
    document.body.classList.toggle('playing', on);
    const btn = document.getElementById('pauseBtn');
    if (btn) btn.style.display = on ? 'block' : 'none';
}

// 一時停止処理
function pauseGame() {
    if (!gameStarted || isPaused) return;
    isPaused = true;
    stopLoop();
    cancelBeats();
    setPlayingUI(false);
    document.getElementById('pauseMenu').style.display = 'flex';
}

// 一時停止解除（カウントダウンの後、止めた所から続ける。カウントダウン中に止めていた時は、カウントダウンをやり直す）
function resumeGame() {
    if (!isPaused) return;
    isPaused = false;
    document.getElementById('pauseMenu').style.display = 'none';
    getAudio(); // 電話や他のアプリに止められた音を動かし直す
    startAtMs = noteTimeMs();
    startCountdown();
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
