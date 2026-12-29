`timescale 1ns/1ps
// 1フレーム限定の L8 → GPU 接続例。l8.sv, gpu_raster.sv と併用。
// 両者は同一クロック。8回目の OUT の時点で描画を開始し、CPUは直後に停止する。
// L8 に ready 入力はないので、描画中に次の OUT を発行してはいけない。
// 継続送信するなら FIFO と満杯時の送信制御などが必要。
// この例は LDI・OUT・HLT だけを使うため、データ用 RAM は省略。
// 走査出力は別途必要。frame_done 後に read_group を選択して画素値を読む。
module gpu_link(
    input  wire clk, reset,
    input  wire [7:0] read_group,
    output wire [31:0] read_data,
    output wire halted, frame_done,
    output logic fault
);
    wire [7:0] pc, data;
    wire valid, ready, bad;
    logic [15:0] rom;
    always_comb begin
        case (pc)
            0:  rom = 16'h0104; // LDI 4
            2:  rom = 16'h0103; // LDI 3
            4:  rom = 16'h011d; // LDI 29
            6:  rom = 16'h010c; // LDI 12
            8:  rom = 16'h010a; // LDI 10
            10: rom = 16'h0115; // LDI 21
            12: rom = 16'h0135; // LDI 53
            14: rom = 16'h0108; // LDI 8
            1,3,5,7,9,11,13,15: rom = 16'h0c00; // OUT
            default: rom = 16'h0d00; // HLT
        endcase
    end
    l8 processor(
        .clk(clk),.reset(reset),.rom_addr(pc),.rom_data(rom),.ram_rdata(8'b0),
        .out_data(data),.out_valid(valid),.halted(halted)
    );
    gpu_raster renderer(
        .clk(clk),.reset(reset),.valid(valid),.rx_data(data),.ready(ready),
        .done(frame_done),.error(bad),.read_group(read_group),.read_data(read_data)
    );
    always_ff @(posedge clk) begin
        if (reset) fault <= 0;
        else if (bad || (valid && !ready)) fault <= 1;
    end
endmodule

`ifdef TEST_LINK
// iverilog -g2012 -DTEST_LINK -s tb_gpu_link -o sim l8.sv gpu_raster.sv gpu_link.sv
// vvp sim
module tb_gpu_link;
    logic clk=0, reset=1;
    logic [7:0] read_group=0;
    wire [31:0] read_data;
    wire halted, frame_done, fault;
    gpu_link dut(.*);
    integer n,x,y,count=0;
    logic [7:0] expected;
    task automatic tick;
        #1 clk=1;
        #1 clk=0;
        #1;
    endtask
    initial begin
        tick(); reset=0;
        // 8回目の OUT は48クロック目。描画の192クロックに HLT の3周期が重なる。
        for (n=1; n<=241; n=n+1) begin
            tick();
            if (halted !== (n>=51) || frame_done !== (n==240) || fault !== 0)
                $fatal(1,"unexpected state at clock %0d",n);
        end
        for (n=0; n<768; n=n+1) begin
            x=n%32; y=n/32;
            // 3本の直線の式に画素中心を代入し、整数係数に整理したもの。
            expected=(25*y-9*x>=31 && 19*y+9*x<=475 && 3*x-y>=8) ? 53 : 8;
            if (expected==53) count=count+1;
            read_group=n/4;
            #1;
            if (read_data[8*(n%4)+:8] !== expected) $fatal(1,"pixel %0d",n);
        end
        if (count!=202) $fatal(1,"pixel count");
        $display("PASS L8 -> GPU: CPU halt @51, done @240, 202 + 566 pixels");
        $finish;
    end
endmodule
`endif
