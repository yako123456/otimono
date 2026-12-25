// 音：効果音・手拍子・メトロノーム

let nextBeatIndex = 0; // 次に予約する拍の番号（0 = プレイ開始の拍）
let metronomeNodes = []; // 予約済みのメトロノーム音（一時停止時に止める）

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
