// 起動時の初期化：画面のイベント登録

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
