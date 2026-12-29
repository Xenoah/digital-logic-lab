`timescale 1ns/1ps
// SIMD 課題 01 / 02 に対応する4レーンの演算段。描画部や16バイトのメモリは別回路。
// レーン0は [7:0]。A, B, 初期値の各レーンは符号なし8ビット。
// 立ち上がりで同期リセット > 初期値転送 > 演算結果の更新 の順に優先。
// launch=1 のクロックごとに1組を処理。WE は各レーンの演算結果の採否。
module gpu4(
    input  wire        clk,
    input  wire        reset,
    input  wire        load,
    input  wire        launch,
    input  wire        mask_mode,
    input  wire [31:0] a,
    input  wire [31:0] b,
    input  wire [31:0] initial_d,
    output wire [31:0] y,
    output wire [3:0]  we,
    output logic [31:0] d
);
    for (genvar i = 0; i < 4; i = i + 1) begin : lane
        wire [7:0] ai = a[8*i +: 8];
        wire [7:0] bi = b[8*i +: 8];
        // 桁上がりは使わない。条件付き XOR では ai >= 128 のときだけ更新。
        assign y[8*i +: 8] = mask_mode ? ai ^ bi : ai + bi;
        assign we[i] = !mask_mode || ai[7];
    end
    always_ff @(posedge clk) begin
        if (reset)
            d <= '0;
        else if (load)
            d <= initial_d;
        else if (launch)
            for (int j = 0; j < 4; j = j + 1)
                if (we[j]) d[8*j +: 8] <= y[8*j +: 8];
    end
endmodule
