// 起動時の初期化：ボタンや画面のイベント登録（最後に読み込むので、他のファイルの関数はすべて使える）

window.addEventListener('resize', () => {
    resizeCanvasVars();
    updateConfigUI();
    if (gameStarted) drawScene(); // canvas は大きさを変えると消えるので、一時停止中でも描き直す
});

// 別のタブやアプリに切り替わったら自動で一時停止する（見えない・キーが届かないまま進むのを防ぐ）
document.addEventListener('visibilitychange', () => { if (document.hidden) pauseGame(); });
window.addEventListener('blur', () => { if (!autoPlay) pauseGame(); }); // オートプレイは、見えている間は続ける

document.getElementById('startBtn').onclick = startGame;
document.getElementById('loadLastBtn').onclick = applyLastConfig;
document.getElementById('keyCaptureBtn').onclick = () => { if (keyCapture) endKeyCapture(true); else startKeyCapture(); };
document.getElementById('pauseBtn').onclick = pauseGame;
document.getElementById('resumeBtn').onclick = resumeGame;
document.getElementById('restartBtn').onclick = restartGame;
document.getElementById('backToStartBtn').onclick = backToStartScreen;
document.getElementById('resultRetryBtn').onclick = restartGame;
document.getElementById('resultBackBtn').onclick = backToStartScreen;

// タッチ操作の端末（スマホ・タブレット）では最初から「タッチ操作で遊ぶ」をONにしておく
if (window.matchMedia('(pointer: coarse)').matches) document.getElementById('touchConfig').checked = true;

configForm.addEventListener('input', updateConfigUI);
resizeCanvasVars();
updateLoadLastBtn();
updateConfigUI();
