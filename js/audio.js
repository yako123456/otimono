// 音：効果音・手拍子・メトロノーム（Web Audioで合成。音声ファイル不要）

let audioCtx = null;
let noiseBuffer = null; // 手拍子用のホワイトノイズ

// 音を出す準備をする。ブラウザの自動再生制限があるため、最初の1回はクリックやキー入力の処理から呼ぶ
function getAudio() {
    if (!audioCtx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        audioCtx = new AC();
        noiseBuffer = audioCtx.createBuffer(1, audioCtx.sampleRate * 0.2, audioCtx.sampleRate);
        const data = noiseBuffer.getChannelData(0);
        for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }
    // 'suspended' のほか、iOS では電話や他のアプリの後に 'interrupted' になることがある
    if (audioCtx.state !== 'running') audioCtx.resume().catch(() => { /* 音なしで続ける */ });
    return audioCtx;
}

// 音の時計が動き出しているか（作った直後は、state が 'running' でも currentTime が 0 のまま少し止まっている）
function isAudioRunning() {
    return audioCtx !== null && audioCtx.state === 'running' && audioCtx.currentTime > 0;
}

// 手拍子（when: AudioContextの時刻）
function playClap(when) {
    if (!seEnabled) return;
    const src = audioCtx.createBufferSource();
    src.buffer = noiseBuffer;
    const filter = audioCtx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 1500;
    filter.Q.value = 0.8;
    const gain = audioCtx.createGain();
    // 細かい3連の立ち上がり＋減衰で手拍子っぽく
    gain.gain.setValueAtTime(0, when);
    [0, 0.01, 0.02].forEach(d => {
        gain.gain.setValueAtTime(0.9, when + d);
        gain.gain.exponentialRampToValueAtTime(0.2, when + d + 0.008);
    });
    gain.gain.setValueAtTime(0.7, when + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.001, when + 0.18);
    src.connect(filter).connect(gain).connect(audioCtx.destination);
    playBeatNode(src, when, 0.2);
}

// メトロノームの音（小節の頭＝accent は高い音）。効果音OFFでも、メトロノームONなら鳴らす
function playMetronomeTick(when, accent) {
    if (!metronomeEnabled) return;
    const osc = audioCtx.createOscillator();
    osc.type = 'square';
    osc.frequency.value = accent ? 1600 : 1000;
    const gain = audioCtx.createGain();
    gain.gain.setValueAtTime(0.0001, when);
    gain.gain.exponentialRampToValueAtTime(accent ? 0.22 : 0.14, when + 0.002);
    gain.gain.exponentialRampToValueAtTime(0.0001, when + 0.05);
    osc.connect(gain).connect(audioCtx.destination);
    playBeatNode(osc, when, 0.06);
}

// 成功時の効果音（PERFECTは少し高い音）
function playHitSE(judge) {
    if (!seEnabled) return;
    const ac = getAudio();
    if (!ac) return;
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

// ===== 拍に合わせて鳴らす音（開始前の手拍子と、プレイ中のメトロノーム） =====
// 画面の更新は間隔が揺れるので、少し先までの拍を AudioContext の時刻で予約して鳴らす。
// ノーツと同じ playTimeMs を基準にするので、ノーツが判定バーに届くタイミングと揃う
const METRONOME_LOOKAHEAD_MS = 120;
const COUNT_IN_BEATS = 4; // 開始前の手拍子の回数
let nextBeat = 0; // 次に予約する拍の番号（0 = プレイ開始の拍。開始前の手拍子は負の番号）
let beatNodes = []; // 予約済みの音（一時停止した時に止める）
let audioOrigin = null; // playTimeMs = 0 にあたる AudioContext の時刻（秒）

function scheduleBeats() {
    if (intervalMode !== 'bpm' || !isAudioRunning()) return;
    syncAudioOrigin();
    const beatMs = 60000 / bpm;
    while (nextBeat * beatMs <= playTimeMs + METRONOME_LOOKAHEAD_MS) {
        const beat = nextBeat++;
        if (beat * beatMs < playTimeMs - 30) continue; // 大きく遅れた拍（処理落ちの後など）は鳴らさない
        const when = Math.max(audioCtx.currentTime, audioOrigin + beat * beatMs / 1000);
        if (beat < 0) playClap(when); else playMetronomeTick(when, beat % 4 === 0);
    }
}

// ゲームの時計と音の時計の対応を更新する。
// currentTime は環境によって約10msきざみでしか進まず、毎回そこから計算すると音の間隔が揺れるので、少しずつ合わせる。
// 処理落ちなどで大きくずれた時だけ、すぐに合わせ直す
function syncAudioOrigin() {
    const measured = audioCtx.currentTime - playTimeMs / 1000;
    if (audioOrigin === null || Math.abs(measured - audioOrigin) > 0.05) audioOrigin = measured;
    else audioOrigin += (measured - audioOrigin) * 0.02;
}

// 拍の音を予約どおりに鳴らし始める（一時停止した時に止められるよう記録しておく）
function playBeatNode(node, when, length) {
    node.start(when);
    node.stop(when + length);
    beatNodes.push(node);
    node.onended = () => { beatNodes = beatNodes.filter(n => n !== node); };
}

// 予約済みでまだ鳴っていない拍の音を取り消す（一時停止・終了時）
function cancelBeats() {
    for (const node of beatNodes) { try { node.stop(0); } catch (e) { /* 既に止まっている */ } }
    beatNodes = [];
    audioOrigin = null;
    if (bpm > 0) nextBeat = Math.ceil(playTimeMs / (60000 / bpm) - 1e-6); // 再開時はまだ鳴らしていない拍から
}
