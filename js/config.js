// 設定画面：設定値の変数、入力チェック、キー設定、前回の設定の保存と反映

// ゲーム設定用の変数
let columns = 4; // 列数（キー数に応じて変化）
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
let metronomeEnabled = false; // プレイ中のメトロノーム（BPM指定時のみ）
let depthEnabled = true; // レーンの奥行き表示（奥が狭く、手前が広い台形のレーン）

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
