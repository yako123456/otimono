// リザルト画面

let statsChartInstance = null; // Chart.js のインスタンス

// クリア時の処理（リザルト画面をcanvasの上に表示）
function gameClear() {
    stopLoop();
    cancelMetronome();
    gameStarted = false;
    setPlayingUI(false);
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    document.getElementById('resultScore').textContent = score;
    document.getElementById('resultMiss').textContent = missCount;
    document.getElementById('resultMaxCombo').textContent = maxCombo;
    document.querySelector('#resultOverlay .result-title').textContent = autoPlay ? 'クリア！（オート）' : 'クリア！';
    document.getElementById('resultOverlay').style.display = 'flex';
    isResultShown = true;
    lockResultButtons();

    createStatsChart();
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

// リザルト画面を閉じ、統計チャートを破棄
function removeStatsChart() {
    if (statsChartInstance) {
        statsChartInstance.destroy();
        statsChartInstance = null;
    }
    const overlay = document.getElementById('resultOverlay');
    if (overlay) overlay.style.display = 'none';
    isResultShown = false;
}

// 統計チャート作成関数（リザルト画面内の枠に収まるよう responsive で描画）
function createStatsChart() {
    if (statsChartInstance) {
        statsChartInstance.destroy();
        statsChartInstance = null;
    }
    if (typeof Chart === 'undefined') return; // オフライン等でChart.jsが読めない場合はグラフなし

    const chartCtx = document.getElementById('statsChart').getContext('2d');
    statsChartInstance = new Chart(chartCtx, {
        type: 'bar',
        data: {
            labels: ['FAST', 'PERFECT', 'LATE', 'MISS'],
            datasets: [{
                label: '判定回数',
                data: [stats.fast, stats.perfect, stats.late, stats.miss],
                backgroundColor: [
                    'rgba(0, 255, 255, 0.8)',
                    'rgba(255, 255, 0, 0.8)',
                    'rgba(255, 0, 0, 0.8)',
                    'rgba(128, 128, 128, 0.8)'
                ],
                borderColor: [
                    'rgba(0, 255, 255, 1)',
                    'rgba(255, 255, 0, 1)',
                    'rgba(255, 0, 0, 1)',
                    'rgba(128, 128, 128, 1)'
                ],
                borderWidth: 2
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                title: { display: true, text: '判定統計', color: '#fff', font: { size: 16 } },
                legend: { display: false }
            },
            scales: {
                y: {
                    beginAtZero: true,
                    ticks: { color: '#fff', stepSize: 1 },
                    grid: { color: 'rgba(255, 255, 255, 0.2)' }
                },
                x: {
                    ticks: { color: '#fff' },
                    grid: { color: 'rgba(255, 255, 255, 0.2)' }
                }
            }
        }
    });
}
