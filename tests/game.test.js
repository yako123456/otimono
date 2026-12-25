// ゲームの計算部分（リズム・判定・ノーツの出し方・キー設定）のテスト
// 実行: node --test（追加のインストールは不要）
// 画面の見た目は確認できないので、レイアウトや描画を変えた時はブラウザでも見る

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');

// 画面の部品（HTML要素や canvas の描画先）の代わり。何を呼んでも・読んでも自分を返し、数値としては 0 になる
const dummy = new Proxy(function () {}, {
    get: (_, key) => {
        if (key === Symbol.toPrimitive) return () => 0;
        if (key === Symbol.iterator) return () => [][Symbol.iterator]();
        return dummy;
    },
    apply: () => dummy,
    set: () => true
});

// index.html と同じファイルを同じ順番で読み込んだゲームを作る。戻り値の関数にコードを渡すと、ゲームの中で実行した結果を返す。
// 戻り値の fire(種類, イベント) で、window と document に登録されたイベントを起こせる
function loadGame({ width = 1280, height = 720 } = {}) {
    const listeners = {};
    const addEventListener = (type, listener) => { (listeners[type] ??= []).push(listener); };
    const elements = {
        gameCanvas: { style: {}, getContext: () => dummy },
        judgeCounts: {}
    };
    const page = {
        console,
        innerWidth: width, innerHeight: height, scrollY: 0, devicePixelRatio: 1,
        document: {
            getElementById: id => elements[id] ?? dummy,
            querySelector: () => dummy,
            addEventListener,
            hidden: false,
            body: dummy,
            documentElement: { get clientWidth() { return page.innerWidth; } }
        },
        addEventListener,
        matchMedia: () => ({ matches: false }),
        getComputedStyle: () => dummy,
        requestAnimationFrame: () => 1,
        cancelAnimationFrame() {},
        performance
    };
    page.window = page;
    vm.createContext(page);
    const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    for (const [, src] of html.matchAll(/<script src="(js\/[^"]+)"/g)) {
        vm.runInContext(fs.readFileSync(path.join(ROOT, src), 'utf8'), page, { filename: src });
    }
    const run = code => vm.runInContext(code, page);
    run.fire = (type, event = {}) => (listeners[type] ?? []).forEach(listener => listener(event));
    return run;
}

// 設定を変数に直接入れて、カウントダウンが終わってプレイが始まった状態にする（音は鳴らさない）
function startPlaying(run, settings = {}) {
    const defaults = {
        columns: 4, fallingSpeed: 6, intervalMode: 'bpm', bpm: 150, spawnIntervalMs: 200,
        clearMode: 'combo', clearCombo: Infinity, clearScore: Infinity,
        seEnabled: false, metronomeEnabled: false, comboOpacity: 1, depthEnabled: true, autoPlay: false,
        chordEnabled: false, chordRate: 0.2, allowSameLane: false, judgeOffsetPx: 0, touchMode: false
    };
    for (const [name, value] of Object.entries({ ...defaults, ...settings })) {
        run(`${name} = ${value === Infinity ? 'Infinity' : JSON.stringify(value)}`);
    }
    run('getAudio = () => null; resizeCanvasVars(); beginPlay(); audioWaitMs = 0; playTimeMs = 0;');
}

// fps の画面で、from 秒から to 秒まで動かす
function play(run, fps, from, to) {
    for (let f = Math.round(from * fps); f < to * fps; f++) run(`updateGame(${f * 1000 / fps})`);
}

// ===== リズム =====
// 画面にあるノーツが、今の高さと速さから見て「いつ判定バーに届くか」（ms）
const ARRIVALS = 'fallingObjs.map(o => noteTimeMs() + (barY - o.centerY) / (fallingSpeed * FRAME_BASE) * 1000)';

for (const fps of [30, 60, 144]) {
    for (const bpm of [97, 140, 173]) {
        test(`BPM${bpm}・${fps}fps でも、ノーツは拍ぴったりに判定バーへ届く`, () => {
            const run = loadGame();
            const interval = 60000 / bpm / 2; // 8分音符
            startPlaying(run, { bpm, spawnIntervalMs: interval });
            for (let sec = 0; sec < 6; sec++) {
                play(run, fps, sec, sec + 1);
                for (const at of run(ARRIVALS)) {
                    const beats = at / interval;
                    assert.ok(Math.abs(beats - Math.round(beats)) * interval < 0.01, `${at}ms は拍からずれている`);
                }
            }
        });
    }
}

test('プレイ中に画面が回転しても、ノーツは抜けも重なりもなく同じ間隔で届く', () => {
    const run = loadGame({ width: 375, height: 812 });
    startPlaying(run, { autoPlay: true });
    run('var hits = []; { const original = judgeHit; judgeHit = (o, y) => { hits.push(o.hitMs); original(o, y); }; }');
    const rotate = (w, h) => run(`innerWidth = ${w}; innerHeight = ${h}; resizeCanvasVars();`);
    play(run, 60, 0, 4);
    rotate(812, 375);
    play(run, 60, 4, 8);
    rotate(375, 812);
    play(run, 60, 8, 12);
    const hits = run('hits');
    assert.ok(hits.length > 50);
    hits.slice(1).forEach((at, i) => assert.ok(Math.abs(at - hits[i] - 200) < 0.01, `${hits[i]}ms の次が ${at}ms`));
});

test('処理落ちしてもノーツが同じ高さに重ならない', () => {
    const run = loadGame();
    startPlaying(run, { spawnIntervalMs: 50 });
    play(run, 10, 0, 5); // 1コマ100ms
    const ys = run('fallingObjs.map(o => o.centerY)');
    ys.slice(1).forEach((y, i) => assert.ok(Math.abs(ys[i] - y - 18) < 0.01)); // 50ms × 360px/秒
});

// 音の時計（currentTime）が約10.67msきざみでしか進まず、audioDelayMs 遅れて動き出し、画面の時計の audioSpeed 倍で進む環境をまねて、
// カウントダウンから seconds 秒動かし、拍の音を予約した時刻（ms）を返す。pauseSec 秒たったら一度止めてすぐ再開する
function recordBeats(fps, bpm, seconds, { audioDelayMs = 0, audioSpeed = 1, pauseSec = Infinity }) {
    const run = loadGame();
    startPlaying(run, { bpm, seEnabled: true, metronomeEnabled: true });
    run(`
        var frameMs = 0, claps = [], ticks = [];
        audioCtx = { state: 'running', get currentTime() { return Math.max(0, Math.floor((frameMs - ${audioDelayMs}) * ${audioSpeed} / 10.67) * 10.67 / 1000); } };
        playClap = when => claps.push(when * 1000);
        playMetronomeTick = when => ticks.push(when * 1000);
        beginPlay();
    `);
    for (let f = 0; f < seconds * fps; f++) {
        if (f === Math.round(pauseSec * fps)) run('pauseGame(); resumeGame();');
        run(`frameMs = ${f * 1000 / fps}; updateGame(frameMs);`);
    }
    return { claps: [...run('claps')], ticks: [...run('ticks')] };
}

for (const fps of [30, 60, 144]) {
    for (const audioDelayMs of [0, 300]) {
        test(`${fps}fps・音の準備に${audioDelayMs}ms：手拍子4回からメトロノームまで、同じ間隔で鳴り続ける`, () => {
            const { claps, ticks } = recordBeats(fps, 150, 20, { audioDelayMs });
            assert.equal(claps.length, 4);
            assert.ok(ticks.length > 40);
            const all = [...claps, ...ticks];
            all.slice(1).forEach((at, i) => assert.ok(Math.abs(at - all[i] - 400) < 3, `${i + 1}回目の間隔が ${at - all[i]}ms`));
        });
    }
}

test('音の時計と画面の時計の進み方が少し違っても、音とノーツのずれがたまらない', () => {
    const audioSpeed = 1.002; // 実際の機器のずれはこの10分の1以下
    const { ticks } = recordBeats(60, 150, 30, { audioSpeed });
    const countInMs = 4 * 400 + 100;
    ticks.forEach((at, beat) => {
        const gap = at / audioSpeed - (countInMs + beat * 400);
        assert.ok(Math.abs(gap) < 15, `${beat}拍目の音が ${gap}ms ずれている`);
    });
});

test('音を出せない環境でも、少し待ってから始まる', () => {
    const run = loadGame();
    startPlaying(run);
    run('beginPlay();');
    play(run, 60, 0, 3);
    assert.ok(run('playTimeMs') > 0);
});

test('カウントダウンの数字は、BPM指定なら手拍子に、ms指定なら0.8秒ごとに合わせて変わる', () => {
    const run = loadGame();
    startPlaying(run);
    const text = ms => run(`playTimeMs = ${ms}; countdownText()`);
    assert.deepEqual([-1650, -1600, -1201, -1199, -799, -1, 0].map(text), ['', '4', '4', '3', '2', '1', '']);
    run("intervalMode = 'ms'");
    assert.deepEqual([-3200, -2399, -1599, -799, 0].map(text), ['3', '2', '1', 'スタート!', '']);
});

// ===== 一時停止と再開 =====
test('再開すると、カウントダウンの間ノーツは止まり、止めた所から同じリズムで続く', () => {
    const run = loadGame();
    startPlaying(run, { autoPlay: true });
    run('var hits = []; { const original = judgeHit; judgeHit = (o, y) => { hits.push(o.hitMs); original(o, y); }; }');
    play(run, 60, 0, 3.07);
    const before = run('fallingObjs.map(o => o.centerY).join()');
    const hitCount = run('hits.length');
    run('pauseGame()');
    play(run, 60, 4, 5); // 一時停止中
    run('resumeGame()');
    play(run, 60, 10, 11);
    assert.equal(run('fallingObjs.map(o => o.centerY).join()'), before);
    assert.equal(run('hits.length'), hitCount);
    play(run, 60, 11, 15);
    const hits = run('hits');
    assert.ok(hits.length > hitCount + 10);
    hits.slice(1).forEach((at, i) => assert.ok(Math.abs(at - hits[i] - 200) < 0.01, `${hits[i]}ms の次が ${at}ms`));
});

test('再開のカウントダウンも手拍子が4回で、そのままメトロノームに同じ間隔でつながる', () => {
    const { claps, ticks } = recordBeats(60, 150, 12, { pauseSec: 5.3 });
    assert.equal(claps.length, 8);
    const resumed = [...claps.slice(4), ...ticks.filter(at => at > claps[7])];
    assert.ok(resumed.length > 10);
    resumed.slice(1).forEach((at, i) => assert.ok(Math.abs(at - resumed[i] - 400) < 3, `${i + 1}回目の間隔が ${at - resumed[i]}ms`));
});

test('再開のカウントダウン中に押しても判定されない', () => {
    const run = loadGame();
    startPlaying(run);
    run('nextHitMs = Infinity; fallingObjs.push(new Falling(1, 1000)); playTimeMs = 1000; pauseGame(); resumeGame(); audioWaitMs = 0;');
    play(run, 60, 0, 1);
    run('hitLane(1)');
    assert.equal(run('stats.perfect + missCount'), 0);
    run('playTimeMs = startAtMs; hitLane(1)');
    assert.equal(run('stats.perfect'), 1);
});

test('カウントダウン中に止めて再開すると、カウントダウンをやり直す', () => {
    for (const intervalMode of ['bpm', 'ms']) {
        const run = loadGame();
        startPlaying(run, { intervalMode });
        run('beginPlay(); audioWaitMs = 0;');
        const from = run('playTimeMs');
        play(run, 60, 0, 1);
        assert.ok(run('playTimeMs') > from && run('playTimeMs') < 0);
        run('pauseGame(); resumeGame();');
        assert.equal(run('playTimeMs'), from);
        assert.equal(run('startAtMs'), 0);
    }
});

test('別のタブやアプリに切り替わると自動で一時停止する。オートプレイは、見えている間は続ける', () => {
    const run = loadGame();
    run.fire('blur');
    assert.equal(run('isPaused'), false, 'スタート画面では何もしない');
    startPlaying(run);
    run.fire('blur');
    assert.equal(run('isPaused'), true);
    startPlaying(run, { autoPlay: true });
    run('isPaused = false');
    run.fire('blur');
    assert.equal(run('isPaused'), false);
    run('document.hidden = true');
    run.fire('visibilitychange');
    assert.equal(run('isPaused'), true);
});

// ===== 判定 =====
// ノーツを1つだけ出し、判定バーから offset px ずれた高さ（プラスは下）でそのレーンを押した時の結果
function press(offset, settings) {
    const run = loadGame();
    startPlaying(run, settings);
    run(`fallingObjs.length = 0; fallingObjs.push(new Falling(1, 5000)); playTimeMs = 5000 + ${offset} / (fallingSpeed * FRAME_BASE) * 1000; hitLane(1);`);
    return { ...run('({ ...stats, score, combo, used: fallingObjs[0].hit })') };
}

test('判定は上から FAST 30%・PERFECT 40%・LATE 30%。範囲のすぐ上は MISS、もっと上は無視', () => {
    const expected = [
        [-161, null], [-159, 'miss'], [-81, 'miss'],
        [-79, 'fast'], [-33, 'fast'], [-31, 'perfect'], [0, 'perfect'], [31, 'perfect'], [33, 'late'], [79, 'late'], [81, 'miss']
    ];
    for (const [offset, judge] of expected) {
        const result = press(offset);
        const counted = ['fast', 'perfect', 'late', 'miss'].filter(name => result[name] > 0);
        assert.deepEqual(counted, judge ? [judge] : [], `${offset}px`);
        assert.equal(result.used, judge !== null, `${offset}px`);
        assert.equal(result.score, { perfect: 1, fast: 0.5, late: 0.5 }[judge] ?? 0, `${offset}px`);
        assert.equal(result.combo, judge && judge !== 'miss' ? 1 : 0, `${offset}px`);
    }
});

test('判定調整をプラスにすると、その分だけ遅く押しても PERFECT になる', () => {
    assert.equal(press(50).late, 1);
    assert.equal(press(50, { judgeOffsetPx: 40 }).perfect, 1);
    assert.equal(press(-50, { judgeOffsetPx: 40 }).miss, 1);
});

test('押さなければ、判定範囲を通り過ぎた時に1回だけ MISS になる', () => {
    const run = loadGame();
    startPlaying(run);
    run('nextHitMs = Infinity; fallingObjs.push(new Falling(0, 1000)); combo = 7;');
    play(run, 60, 0, 1.2);
    assert.equal(run('missCount'), 0);
    play(run, 60, 1.2, 4);
    assert.deepEqual(run('[missCount, stats.miss, combo, fallingObjs.length]').join(), '1,1,0,0');
});

test('オートプレイは、速い落下で処理落ちしても全部 PERFECT', () => {
    const run = loadGame();
    startPlaying(run, { autoPlay: true, fallingSpeed: 20 });
    play(run, 10, 0, 10);
    const stats = run('stats');
    assert.ok(stats.perfect > 40);
    assert.equal(stats.fast + stats.late + stats.miss, 0);
});

test('リザルトの表には、FAST・PERFECT・LATE・MISS の順に回数が出る', () => {
    const run = loadGame();
    run('Object.assign(stats, { fast: 3, perfect: 14, late: 0, miss: 1 }); showJudgeCounts();');
    const rows = run("document.getElementById('judgeCounts').innerHTML").match(/<tr>.*?<\/tr>/g);
    assert.deepEqual(rows.map(row => row.replace(/<[^>]+>/g, ' ').trim().split(/\s+/).join()), ['FAST,3', 'PERFECT,14', 'LATE,0', 'MISS,1']);
});

// ===== キー入力 =====
test('Space でスタートする。入力中と、Tabキーで選んだボタンの上では、その欄の操作を優先する', () => {
    const run = loadGame();
    run('var starts = 0; startGame = () => { starts++; };');
    const startsOn = (tagName, type) => {
        const before = run('starts');
        run.fire('keydown', { code: 'Space', target: { tagName, type }, preventDefault() {} });
        return run('starts') > before;
    };
    assert.deepEqual([startsOn('BODY'), startsOn('INPUT', 'number'), startsOn('INPUT', 'text'), startsOn('SELECT')], [true, false, false, false]);
    run.fire('pointerdown', { target: {} }); // マウスで押した後
    assert.deepEqual([startsOn('INPUT', 'checkbox'), startsOn('INPUT', 'radio'), startsOn('BUTTON')], [true, true, true]);
    run.fire('keydown', { code: 'Tab', target: {} }); // Tabキーで移動した後
    assert.deepEqual([startsOn('INPUT', 'checkbox'), startsOn('BUTTON'), startsOn('SUMMARY'), startsOn('BODY')], [false, false, false, true]);
});

// ===== ノーツの出し方 =====
for (let columns = 1; columns <= 8; columns++) {
    test(`${columns}レーン：ノーツは必ずレーンの中に出て、同時押しは別々のレーン、連続するレーンは避ける`, () => {
        const run = loadGame();
        startPlaying(run, { columns, chordEnabled: true, chordRate: 0.5 });
        let last = [], before = [];
        for (let i = 0; i < 300; i++) {
            run('fallingObjs.length = 0; spawn(0);');
            const lanes = [...run('fallingObjs.map(o => o.column)')];
            assert.ok(lanes.length === 1 || (lanes.length === 2 && lanes[0] !== lanes[1]));
            assert.ok(lanes.every(c => Number.isInteger(c) && c >= 0 && c < columns));
            if (columns >= 4) assert.ok(!lanes.some(c => last.includes(c)), '直前と同じレーン');
            if (columns >= 6) assert.ok(!lanes.some(c => before.includes(c)), '2つ前と同じレーン');
            [before, last] = [last, lanes];
        }
    });
}

// ===== キー設定 =====
test('キー設定はまとめ書き・区切り・全角・名前・別名のどれでも読める', () => {
    const run = loadGame();
    const codes = text => run(`parseKeys(${JSON.stringify(text)})`);
    for (const text of ['DFJK', 'd,f,j,k', 'D F J K', 'Ｄ、Ｆ、Ｊ、Ｋ']) {
        assert.equal(codes(text).codes.join(), 'KeyD,KeyF,KeyJ,KeyK', text);
        assert.equal(codes(text).error, '', text);
    }
    assert.equal(codes('D F Space J K').codes.join(), 'KeyD,KeyF,Space,KeyJ,KeyK');
    assert.equal(codes('LShift ← numpad1 ;').codes.join(), 'ShiftLeft,ArrowLeft,Numpad1,Semicolon');
});

test('ゲーム画面には、キーの名前を短くして出す', () => {
    const run = loadGame();
    const labels = text => run(`parseKeys(${JSON.stringify(text)}).codes.map(codeToLabel).join()`);
    assert.equal(labels('D 5 ; Space'), 'D,5,;,Space');
    assert.equal(labels('← ↓ LShift RCtrl numpad1 NumpadEnter'), '←,↓,左Shift,右Ctrl,Num1,NumEnter');
});

test('使えないキー設定にはエラーが出る', () => {
    const run = loadGame();
    const error = text => run(`parseKeys(${JSON.stringify(text)}).error`);
    assert.match(error(''), /1つ以上/);
    assert.match(error('DFP'), /一時停止用/);
    assert.match(error('DFD'), /重複/);
    assert.match(error('Shfit'), /使えないキー/);
});
