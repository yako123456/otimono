// リザルト画面

// クリア時の処理（リザルト画面をcanvasの上に表示）
function gameClear() {
    stopLoop();
    cancelBeats();
    gameStarted = false;
    setPlayingUI(false);
    ctx.clearRect(0, 0, viewW, viewH);

    document.getElementById('resultScore').textContent = score;
    document.getElementById('resultMiss').textContent = missCount;
    document.getElementById('resultMaxCombo').textContent = maxCombo;
    showJudgeCounts();
    document.querySelector('#resultOverlay .result-title').textContent = autoPlay ? 'クリア！（オート）' : 'クリア！';
    document.getElementById('resultOverlay').style.display = 'flex';
    isResultShown = true;
    lockResultButtons();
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

// 判定ごとの回数を「名前・棒・回数」の表で見せる。棒の長さは全体に対する割合
function showJudgeCounts() {
    const total = stats.fast + stats.perfect + stats.late + stats.miss;
    document.getElementById('judgeCounts').innerHTML = Object.entries(JUDGE_COLORS).map(([judge, color]) => {
        const count = stats[judge.toLowerCase()];
        return `<tr><th scope="row">${judge}</th><td><div style="width: ${count / total * 100}%; background: ${color}"></div></td><td>${count}</td></tr>`;
    }).join('');
}

// リザルト画面を閉じる
function hideResult() {
    document.getElementById('resultOverlay').style.display = 'none';
    isResultShown = false;
}
