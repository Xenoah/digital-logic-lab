# Logic Lab — 論理回路から、CPU・GPUをつくる

PLCの接点とスキャンの知識から出発する、日本語のデジタル設計実習です。全6章24節と、採点できる回路17件、CPU 5件、GPU 5件を収録しています。

**[教材を開く](https://xenoah.github.io/digital-logic-lab/)**　·　[編集可能なソース一式をダウンロード](https://github.com/Xenoah/digital-logic-lab/archive/refs/heads/main.zip)

## 始める

ZIPを展開し、フォルダ内の `index.html` を開きます。ビルド不要で、HTML、CSS、SVG、JavaScriptはすべて相対参照です。教材と演習はオフラインで動作します。一次資料やGitHubへのリンクは接続が必要です。GitHub Pagesでは `gh-pages` のルートを配信します。更新時は `main` の検証後、同じコミットまで `gh-pages` を早送りします。

* 「学習をはじめる」から節の操作例 → 確認問題 → 実習と進みます。合格した項目は進捗画面からも再挑戦できます。
* 「回路エディタ」で出力と入力の端子を順に押すと配線できます。まずANDのBとゲート下側、ゲート出力とYを結びます。線の色と入力値を調べてから採点します。
* 「CPU実習」でゲート、演算制御、命令制御を組み込みます。完成時の動作を先に見るにはプログラム課題で「累計の完成例」を開きます。N=5の例では126クロックで停止しOUTは15です。講義の第15節は最初にゼロを確かめる別のループです。
* 「CPU実習」の連携課題で実行 → 停止後にGPUへ送信 → 「GPU実習」で描画して採点。見本の前景は202画素です。さらに番地と辺関数の自作式でも動かせます。
* 進捗と一部の作業データはブラウザのlocalStorageに保存します。ファイルを直接開く場合はブラウザにより保存が制限されます。進捗の書き出し・取り込みの対象は合格記録です。回路やソースのバックアップは含みません。

## 設計と限界

| ファイル | 担当 |
| --- | --- |
| index.html / app.js / style.css / art.js | 画面、進捗、章と実習の対応、SVG |
| course.js / experiments.js | 講義と出典、操作例、3変数カルノー図の積和形簡単化 |
| circuit.js / circuit.css | 1ビット回路、配線、真理値と状態遷移の採点、波形 |
| cpu.js / cpu.css | 教材用L8、アセンブラ、データ経路、制御表、メモリ出力 |
| gpu.js / gpu.css | 4レーンの式評価、書込マスク、辺関数、RGB332描画 |
| hdl/ | SystemVerilog実装とテストベンチ |
| tests/ | Node.jsの回帰テスト |

回路エディタは遅延ゼロの論理モデルです。組合せループやラッチの帰還はエラーにし、DFFには専用CLKを接続します。ゲート遅延、ノイズ、アナログ挙動、メタステーブル状態は再現しません。採点は課題の組合せや検査列によるもので、任意の順序回路に対する形式的な等価性証明ではありません。

L8は命令ROM 256語×16ビット、データRAM 256語×8ビット、8ビットA・PC、16ビットIR、Z・Cを持つ独自の14命令CPUです。命令は取得・解読・実行の3周期。加算器、ALU、制御表の合格した構成を実行に使います。未組立部分は標準構成で動きます。エディタの配線をそのままCPUに読み込む機能はありません。パイプラインとキャッシュは比較用の独立実験です。RISC-Vバイナリは実行できません。

GPU実習は4レーンの8ビット演算と、32×24画素・RGB332の描画モデルです。辺上を含みます。汎用シェーダ、深度テスト、画面出力の物理規格、実際のワープスケジューラは扱いません。ブラウザでは停止後にOUTの末尾8バイトを手動転送します。RTLの単発接続例は8回目のOUTと同じエッジで受信を完了します。L8には待ち入力がないため、連続転送には追加の制御が必要です。

## 回帰テスト

実行時のライブラリ依存はありません。開発時にNode.jsとIcarus Verilog（動作確認はそれぞれ24、12）を使います。展開先で以下を実行します。

```sh
node tests/course.cjs
node tests/circuit.cjs
node tests/cpu.cjs
node tests/gpu.cjs
iverilog -g2012 -s tb_l8 -o l8_test hdl/l8.sv hdl/tb_l8.sv && vvp l8_test
iverilog -g2012 -s tb_gpu4 -o simd_test hdl/gpu4.sv hdl/tb_gpu4.sv && vvp simd_test
iverilog -g2012 -s tb_gpu_raster -o raster_test hdl/gpu_raster.sv hdl/tb_gpu_raster.sv && vvp raster_test
iverilog -g2012 -DTEST_LINK -s tb_gpu_link -o link_test hdl/l8.sv hdl/gpu_raster.sv hdl/gpu_link.sv && vvp link_test
```

Python の Playwright と Chromium を導入済みなら `python3 tests/browser.py` でPC幅・スマホ幅のオフライン試験を実行できます。必要なら環境変数 `CHROMIUM_PATH` に実行ファイル、`SCREENSHOTS` に画像を保存する既存フォルダを指定します。  講義とソースの対応は「資料室」と各節の参考資料に記載しています。初めに [MIT 6.004](https://computationstructures.org/lectures/lectures.pdf)、[TI SN74HC00](https://www.ti.com/lit/ds/symlink/sn74hc00.pdf)、[RV32I](https://docs.riscv.org/reference/isa/v20240411/unpriv/rv32.html)、[CUDA Programming Guide](https://docs.nvidia.com/cuda/cuda-programming-guide/01-introduction/programming-model.html)、[IEEE 1800の公開窓口](https://www.accellera.org/downloads/ieee) を参照してください。

SystemVerilogは機能シミュレーションの実例です。ボード固有のピン・クロック制約、合成、配置配線、タイミング収束、実機書き込みは別工程です。
