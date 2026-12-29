`timescale 1ns/1ps
// GPU 実習05の固定回路。4レーンのSIMD演算段 gpu4 とは独立した三角形描画器。
// 同一クロックで valid && ready のときだけ1バイト取り込む。
// 順序は x0,y0,x1,y1,x2,y2,foreground,background。座標は左上から右と下が正。
// 8バイト目の受理後、192クロックで全画素を上書きして done を1周期出す。
// 不正なパケットは error を1周期出して破棄。reset は同期式、RAMは消去しない。
// read_data は組合せ読み出し。done 後から次の描画開始までの間だけ参照する。
// 768バイトのフレームバッファ以降（映像の走査・色変換など）は別途実装する。
module gpu_raster(
    input  wire clk, reset,
    input  wire valid,
    input  wire [7:0] rx_data,
    output wire ready,
    output logic busy, done, error,
    input  wire [7:0] read_group,   // 0..191。番地4nから4バイト
    output wire [31:0] read_data    // 下位8ビットが左端の画素
);
    logic [7:0] p [0:6];
    logic [7:0] bg;
    logic [2:0] count;
    logic [7:0] group_id;
    logic [31:0] frame [0:191];
    wire [31:0] pixels;
    assign ready = !busy && !reset;
    assign read_data = (read_group < 192) ? frame[read_group] : 32'b0;

    // 右側の2引数は点の座標を2倍した整数。引き算は符号付き32ビットで行う。
    function automatic integer det(input integer ax,ay,bx,by,px2,py2);
        det = (bx-ax)*(py2-2*ay) - (by-ay)*(px2-2*ax);
    endfunction
    wire bad_packet = (p[0]>31)||(p[1]>23)||(p[2]>31)||(p[3]>23)||
                      (p[4]>31)||(p[5]>23)||(p[6]==rx_data)||
                      (det(p[0],p[1],p[2],p[3],2*p[4],2*p[5])==0);

    for (genvar k=0; k<4; k=k+1) begin : lane
        wire [31:0] px2 = 8*group_id[2:0] + 2*k + 1;
        wire [31:0] py2 = 2*group_id[7:3] + 1;
        wire signed [31:0] e0 = det(p[0],p[1],p[2],p[3],px2,py2);
        wire signed [31:0] e1 = det(p[2],p[3],p[4],p[5],px2,py2);
        wire signed [31:0] e2 = det(p[4],p[5],p[0],p[1],px2,py2);
        wire covered = ((e0>=0)&&(e1>=0)&&(e2>=0)) ||
                       ((e0<=0)&&(e1<=0)&&(e2<=0));
        assign pixels[k*8 +: 8] = covered ? p[6] : bg;
    end

    always_ff @(posedge clk) begin
        done <= 0;
        error <= 0;
        if (reset) begin
            busy <= 0;
            count <= 0;
            group_id <= 0;
        end else if (busy) begin
            frame[group_id] <= pixels;
            if (group_id == 191) begin
                busy <= 0;
                done <= 1;
            end else group_id <= group_id + 1'b1;
        end else if (valid && ready) begin
            if (count == 7) begin
                count <= 0;
                if (bad_packet) error <= 1;
                else begin
                    bg <= rx_data;
                    group_id <= 0;
                    busy <= 1;
                end
            end else begin
                p[count] <= rx_data;
                count <= count + 1'b1;
            end
        end
    end
endmodule
