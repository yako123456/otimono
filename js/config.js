// 設定画面：設定値の変数、入力チェック、キー設定、前回の設定の保存と反映
// 設定項目の範囲（min / max）と初期値（value / checked）は index.html の入力欄にだけ書く

const configForm = document.getElementById('configForm');

// ゲーム設定用の変数（スタート時に readConfig() で設定欄の値が入る）
let columns = 4; // 列数（キー数に応じて変化。スタート前の画面サイズの計算にも使う）
let keyMap = {}; // キー→列番号
let keyLabels = []; // 列ごとの、ゲーム画面に出すキーの名前（タッチ操作の時は空）
let fallingSpeed; // 落下速度（60fps換算で1フレームあたりのpx。内部では px/秒 = fallingSpeed * 60）
let spawnIntervalMs; // 落下間隔（ms）。BPM指定時はBPMとノーツ間隔から計算
let clearMode; // クリア条件（'combo' or 'score'）
let clearCombo; // クリアコンボ数
let clearScore; // クリアスコア
let intervalMode; // 間隔の指定方法（'ms' or 'bpm'）
let bpm; // BPM（BPM指定時）
let seEnabled; // 効果音・手拍子ON/OFF
let metronomeEnabled; // プレイ中のメトロノーム（BPM指定時のみ）
let comboOpacity; // 中央コンボ表示の濃さ（0〜1）
let depthEnabled = true; // レーンの奥行き表示（奥が狭く、手前が広い台形のレーン）
let autoPlay = false; // オートプレイ（プレビュー）
let chordEnabled; // 同時押し（2レーン同時）を混ぜるか
let chordRate; // 同時押しになる確率（0〜1）
let allowSameLane; // 同じレーンに連続で落ちてくるのを許可するか
let judgeOffsetPx = 0; // 判定タイミング調整（msを落下距離に換算した値。プラス＝判定を遅らせる）
let touchMode = false; // タッチ操作（スマホ用）。ONの時はキー設定ではなく選んだレーン数で遊ぶ

// 数値を範囲内に収める
function clamp(v, min, max) {
    return Math.min(max, Math.max(min, v));
}

// ===== 設定欄の値の取り出し =====
// チェックボックスがONか
function isChecked(id) {
    return document.getElementById(id).checked;
}

// ラジオボタンで選んでいる値
function radioValue(name) {
    return configForm.elements[name].value;
}

// 数値欄の値。入力途中の空欄や範囲外の値でも使えるよう、数値でなければ初期値にして、範囲内に収める
function numberValue(id) {
    const el = document.getElementById(id);
    const n = el.value.trim() === '' ? NaN : Number(el.value);
    return clamp(Number.isFinite(n) ? n : Number(el.defaultValue), Number(el.min), Number(el.max));
}

// BPMとノーツ間隔（n分音符）から生成間隔(ms)を計算
function bpmToIntervalMs(bpm, division) {
    // 1拍 = 4分音符 = 60000/BPM ms。n分音符はその 4/n 倍
    return (60000 / bpm) * (4 / division);
}

// ===== 設定画面の表示 =====
// 今のモードで使わない項目を無効にして薄く表示する
function setRowEnabled(rowId, on) {
    const row = document.getElementById(rowId);
    row.classList.toggle('row-off', !on);
    row.querySelectorAll('input, select, button').forEach(el => { el.disabled = !on; });
}

// 項目の有効/無効・目安・入力エラーの表示を、今の入力内容に合わせる
function updateConfigUI() {
    const bpmMode = radioValue('intervalMode') === 'bpm';
    const comboMode = radioValue('clearMode') === 'combo';
    const touch = isChecked('touchConfig');
    setRowEnabled('msRow', !bpmMode);
    setRowEnabled('bpmRow', bpmMode);
    setRowEnabled('metronomeRow', bpmMode);
    setRowEnabled('clearComboRow', comboMode);
    setRowEnabled('clearScoreRow', !comboMode);
    setRowEnabled('chordRateRow', isChecked('chordConfig'));
    setRowEnabled('keyRow', !touch); // タッチ操作ではキー設定の代わりにレーン数を選ぶ
    setRowEnabled('laneCountRow', touch);
    document.body.classList.toggle('touch', touch); // 操作の説明を切り替える（.for-keys / .for-touch）
    const config = validateConfig(); // エラーがあれば各欄の下に表示
    if (config) drawLanePreview(config);

    const uiBpm = numberValue('bpmConfig');
    const division = Number(document.getElementById('divisionConfig').value);
    document.getElementById('intervalPreview').textContent = `${Math.round(bpmToIntervalMs(uiBpm, division))}ms間隔`;
    document.getElementById('comboOpacityValue').textContent = `${numberValue('comboOpacityConfig')}%`;

    // 落下速度の目安（今の画面サイズで、上端から判定バーまでの時間）
    const speed = numberValue('speedConfig');
    const travelText = s => {
        const ms = travelTimeMs(s);
        return `約${(ms / 1000).toFixed(2)}秒` + (bpmMode ? `（${(ms / (60000 / uiBpm)).toFixed(1)}拍）` : '');
    };
    document.getElementById('speedPreview').textContent = `判定バーまで${travelText(speed)}`;
    document.getElementById('speedTable').innerHTML = '<tr><th>速度</th><th>判定バーまで</th></tr>' +
        [1, 2, 3, 4, 5, 6, 8, 10, 12, 15, 20]
            .map(s => `<tr${s === speed ? ' class="current"' : ''}><td>${s}</td><td>${travelText(s)}</td></tr>`).join('');
}

// 今の設定でのレーンとキーの見本を、ゲーム画面と同じ色と形で描く
function drawLanePreview({ codes, lanes }) {
    const W = 320, H = 72, BAR_Y = 38; // 見本の幅と高さ、判定バーの位置
    const topScale = isChecked('depthConfig') ? 0.6 : 1; // 判定バー付近だけなので、ゲーム画面（DEPTH_TOP_SCALE）よりゆるやかにする
    const at = (x, y) => W / 2 + (x - W / 2) * (topScale + (1 - topScale) * y / BAR_Y); // 奥（上）ほど中央に寄せる
    const quad = (x, w, y1, y2, attrs) =>
        `<polygon points="${at(x, y1)},${y1} ${at(x + w, y1)},${y1} ${at(x + w, y2)},${y2} ${at(x, y2)},${y2}" ${attrs}/>`;
    const w = W / lanes;
    let shapes = '';
    for (let i = 0; i < lanes; i++) {
        const { lane, hit } = laneColor(i);
        shapes += quad(i * w, w, 0, H, `fill="${lane}" stroke="#555"`)
            + quad((i + 0.12) * w, w * 0.76, BAR_Y - 5, BAR_Y + 5, `fill="${hit}" stroke="#fff" stroke-width="1.5"`);
        if (!codes[i]) continue; // タッチ操作の時はキーがない
        const label = codeToLabel(codes[i]);
        const fit = label.length * 8 > w ? `textLength="${w * 0.9}" lengthAdjust="spacingAndGlyphs"` : ''; // 長い名前は幅に収める
        shapes += `<text x="${(i + 0.5) * w}" y="61" text-anchor="middle" ${fit}>${label}</text>`;
    }
    document.getElementById('lanePreview').innerHTML = `<svg viewBox="0 0 ${W} ${H}">${shapes}</svg>`;
}

// ===== 前回プレイした設定の保存・反映（localStorage） =====
// #configForm の中の入力欄はすべて自動で保存・反映される
const LAST_CONFIG_KEY = 'otimonoLastConfig';

// 保存する入力欄の一覧（ボタンは除く）
function configInputs() {
    return [...configForm.elements].filter(el => el.type !== 'button');
}

// 保存する時の項目名（ラジオボタンはグループの名前、それ以外は id）
function configKey(el) {
    return el.type === 'radio' ? el.name : el.id;
}

// 保存してある設定を読み込む（なければ・壊れていれば null）
function loadLastConfig() {
    try {
        const data = JSON.parse(localStorage.getItem(LAST_CONFIG_KEY) ?? readOldCookie());
        return data && typeof data === 'object' ? data : null;
    } catch (e) {
        return null; // 保存領域を使えない環境でも、設定なしとして遊べるようにする
    }
}

// 以前の版はクッキーに保存していたので、その内容も読めるようにしておく（なければ null）
function readOldCookie() {
    const hit = document.cookie.split('; ').find(c => c.startsWith(LAST_CONFIG_KEY + '='));
    return hit ? decodeURIComponent(hit.slice(LAST_CONFIG_KEY.length + 1)) : null;
}

// 現在の設定欄の内容を保存
function saveLastConfig() {
    const data = {};
    for (const el of configInputs()) {
        if (el.type === 'checkbox') data[el.id] = el.checked;
        else if (el.type !== 'radio' || el.checked) data[configKey(el)] = el.value;
    }
    try {
        localStorage.setItem(LAST_CONFIG_KEY, JSON.stringify(data));
        document.cookie = `${LAST_CONFIG_KEY}=; max-age=0; path=/`; // 以前の版の保存は消す
    } catch (e) { /* 保存できない環境では何もしない */ }
    updateLoadLastBtn();
}

// 保存してある設定を設定欄に反映
function applyLastConfig() {
    const data = loadLastConfig();
    if (!data) return;
    for (const el of configInputs()) {
        const saved = data[configKey(el)];
        if (saved === undefined) continue; // 保存した時にはまだなかった項目
        if (el.type === 'checkbox') el.checked = saved === true;
        else if (el.type === 'radio') el.checked = el.checked || el.value === saved;
        else if (el.tagName !== 'SELECT' || [...el.options].some(o => o.value === saved)) el.value = saved;
    }
    updateConfigUI();
}

// 保存がない時は「前回の設定」ボタンを押せなくする
function updateLoadLastBtn() {
    const btn = document.getElementById('loadLastBtn');
    const has = loadLastConfig() !== null;
    btn.disabled = !has;
    btn.title = has ? '' : 'まだプレイした記録がありません';
}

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
// code → ゲーム画面に出す短い表記
function codeToLabel(code) {
    return codeToName(code)
        .replace(/^Arrow(Left|Right|Up|Down)$/, (_, dir) => ({ Left: '←', Right: '→', Up: '↑', Down: '↓' })[dir])
        .replace(/^(Shift|Control|Alt)(Left|Right)$/, (_, key, side) => (side === 'Left' ? '左' : '右') + key.replace('Control', 'Ctrl'))
        .replace(/^Numpad/, 'Num');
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

// ===== 入力チェックと読み込み =====
// 数値欄1つをチェックしてエラーメッセージを返す（問題なければ空文字）
function checkNumber(el) {
    if (el.disabled) return ''; // 今のモードで使わない欄
    const n = Number(el.value);
    if (el.value.trim() === '' || !Number.isFinite(n)) return '数値を入力してください'; // 数値以外の入力は value が空になる
    if (n < Number(el.min) || n > Number(el.max)) return `${el.min}〜${el.max} の範囲で入力してください`;
    if ('integer' in el.dataset && !Number.isInteger(n)) return '整数で入力してください';
    return '';
}

// 入力欄の下にエラーメッセージを表示／消去（表示用の要素は初回に自動で作る）。エラーがなければ true を返す
function setFieldError(input, message) {
    let box = document.getElementById(input.id + 'Error');
    if (!box) {
        box = document.createElement('div');
        box.id = input.id + 'Error';
        box.className = 'field-error';
        input.closest('div').appendChild(box);
        input.setAttribute('aria-describedby', box.id);
    }
    box.textContent = message;
    box.style.display = message ? 'block' : 'none';
    input.classList.toggle('invalid', message !== '');
    input.setAttribute('aria-invalid', message !== '' ? 'true' : 'false');
    return message === '';
}

// 設定欄全体をチェックしてエラー表示を更新。問題なければ { touch, codes, lanes } を、あれば null を返す
function validateConfig() {
    const touch = isChecked('touchConfig');
    const keyInput = document.getElementById('keyConfig');
    // タッチ操作の時はキー設定を使わないのでチェックしない
    const parsed = touch ? { codes: [], error: '' } : parseKeys(keyInput.value);
    let ok = setFieldError(keyInput, parsed.error);
    for (const el of configForm.querySelectorAll('input[type="number"]')) {
        if (!setFieldError(el, checkNumber(el))) ok = false;
    }
    if (!ok) return null;
    const lanes = touch ? Number(document.getElementById('laneCountConfig').value) : parsed.codes.length;
    return { touch, codes: parsed.codes, lanes };
}

// 設定欄の値をゲームの変数に読み込む（引数は validateConfig() のチェック済みの結果）
function readConfig({ touch, codes, lanes }) {
    touchMode = touch;
    columns = lanes;
    keyMap = Object.fromEntries(codes.map((code, i) => [code, i]));
    keyLabels = codes.map(codeToLabel);

    fallingSpeed = numberValue('speedConfig');
    intervalMode = radioValue('intervalMode');
    bpm = numberValue('bpmConfig');
    spawnIntervalMs = intervalMode === 'bpm'
        ? bpmToIntervalMs(bpm, Number(document.getElementById('divisionConfig').value))
        : numberValue('intervalConfig');
    clearMode = radioValue('clearMode');
    clearCombo = numberValue('clearComboConfig');
    clearScore = numberValue('clearScoreConfig');
    seEnabled = isChecked('seConfig');
    metronomeEnabled = isChecked('metronomeConfig');
    comboOpacity = numberValue('comboOpacityConfig') / 100;
    depthEnabled = isChecked('depthConfig');
    autoPlay = isChecked('autoPlayConfig');
    chordEnabled = isChecked('chordConfig');
    chordRate = numberValue('chordRateConfig') / 100;
    allowSameLane = isChecked('sameLaneConfig');
    // 判定調整：ms → 落下距離(px)。オートプレイは常に見た目どおりの位置で叩くので調整しない
    judgeOffsetPx = autoPlay ? 0 : fallingSpeed * FRAME_BASE * numberValue('judgeOffsetConfig') / 1000;
}
