@AGENTS.md

## Claude Code で画面を確認する時

- `.claude/launch.json` の `otimono`（http://localhost:8765）を起動して、ブラウザペインで見る。`index.html` を file:// のままペインで開くと、js が読み込まれない。
- ペインが画面に出ていない時は描画が間引かれ、待っていてもゲームがほとんど進まない。次のようにすると、好きな場面まで1コマずつ進められる。

  ```js
  window.requestAnimationFrame = () => 1; // 自動では進めない
  getAudio = () => null;                  // 音を鳴らさない
  autoPlayConfig.checked = true;          // オートプレイなら、続けて呼ぶとリザルトまで進む
  startGame(); audioWaitMs = 0;
  for (let f = 0; f < 300; f++) updateGame(f * 1000 / 60); // 60fps で5秒ぶん
  ```
