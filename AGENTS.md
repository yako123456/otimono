# 落ち物ゲー（otimono）

HTML / CSS / JavaScript だけで動く、ブラウザ向けの音ゲー風落ち物ゲーム。
ノーツは譜面ではなく、設定（間隔・BPM・同時押し率など）に従ってランダムに生成する。
PC（キーボード）とスマホ（タッチ、縦・横画面）の両方で遊べる。

## 動かし方

- ビルド不要。`index.html` をブラウザで開けば動く（音はすべて Web Audio で合成しているので、音声ファイルもサーバーも要らない）。
- 外部ライブラリは Chart.js 3.9.1（CDN、リザルト画面のグラフ）だけ。
- 変更したら、PCのChromeでの確認に加え、レイアウトや入力に関わる変更なら DevTools のスマホ表示（縦と横の両方）でも確認する。

## ファイル構成

- `index.html` … スタート画面（設定欄）、ゲーム画面の canvas、リザルト画面
- `style.css` … 見た目。canvas の枠線の太さは `script.js` の `CANVAS_BORDER` と合わせる
- `script.js` … ゲームのすべて（約1300行）。主な場所:
  - 先頭: 設定値の変数（`columns`, `keyMap`, `fallingSpeed`, `bpm` など）と定数
  - `resizeCanvasVars()` … 判定バーと判定範囲の位置計算
  - `getAudio()` / `playClap()` / `scheduleMetronome()` / `playHitSE()` … 効果音・メトロノーム
  - `drawLanes()` / `screenY()` / `depthScale()` / `projX()` … レーンの奥行き（台形）表示
  - `class Falling` / `spawn()` … ノーツの落下と生成
  - `updateGame()` … メインループ（requestAnimationFrame）
  - `judgeHit()` / `hitLane()` … 判定
  - `loadLastConfig()` / `saveLastConfig()` … 前回の設定の保存（localStorage）
  - `parseKeys()` / `startKeyCapture()` … キー設定
  - `validateConfig()` / `readConfig()` … 設定欄の入力チェックと読み込み
  - `gameClear()` / `createStatsChart()` … リザルト画面

## ゲームの仕組み（AIが勘違いしやすい点）

- **判定は時間ではなく位置（px）で行っている。** 判定バー中央から上下 `HIT_ZONE_HALF`（80px）が判定範囲で、上から 30% が FAST、中央 40% が PERFECT、下 30% が LATE。範囲外で押すと MISS。
- 判定の種類は **FAST / PERFECT / LATE / MISS** の4つ（GREAT や GOOD はない）。得点は PERFECT 1点、FAST・LATE 0.5点。
- 判定タイミング調整（`judgeOffsetPx`）は、設定画面ではmsで入力し、内部で落下距離（px）に換算している。
- 移動量はフレーム数ではなく経過時間（dt）で計算する。速度の設定値は「60fpsで1フレームあたりのpx」という旧仕様の単位のままで、内部では `FRAME_BASE`（60）を掛けて px/秒 にしている。この単位を変えない。
- メトロノームは `AudioContext.currentTime` で先に予約して鳴らす（`METRONOME_LOOKAHEAD_MS`）。`setTimeout` で鳴らす方式に変えない。
- ノーツの生成は、BPMのリズムが崩れないよう、生成間隔の余りを次のフレームに持ち越している。
- 画面サイズが変わったら `resizeCanvasVars()` で位置を比率どおりに置き直している。座標を新しく持つものを足したら、ここでもスケールする。
- 縦長と横長（スマホ横向き）でレイアウトが違う（`isWideLayout()`）。判定バーの高さも `barFromBottom()` で切り替えている。

## 作業のルール

- 1回の作業では、1つの機能か1つの修正だけを行う。関係ない部分は書き換えない。
- 外部ライブラリを追加しない。必要だと思ったら、変更する前に理由を説明して確認を取る。
- 設定項目を追加するときは、次の4か所をそろえて更新する: `index.html` の入力欄、`DOMContentLoaded` 内の `required` 一覧、`validateConfig()` / `readConfig()`、前回設定の保存と読み込み。
- 既存の判定範囲の割合・得点・初期設定値は、指示がない限り変えない。
- コメントは日本語で、今のコードの書き方に合わせる。
- 作業が終わったら「何を変えたか」「どう確認すればいいか」を短く報告する。動作確認していないのに「動きます」と言わない。

## コミット

- 変更が1つ終わるたびにコミットする。
- 1行目は日本語で、何を変えたか（例: `スマホの横画面に対応`）。
- 2行目を空けて、変更点を箇条書きで書く。なぜそうしたかも一言添える。

## このファイルの育て方

AIが同じミスを2回したら、その注意をこのファイルに1行足す。
調べてわかったこと（ブラウザごとの違いなど）が長くなったら `docs/` を作ってメモを分ける。
