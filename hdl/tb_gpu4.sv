`timescale 1ns/1ps
// iverilog -g2012 -s tb_gpu4 -o sim gpu4.sv tb_gpu4.sv
// vvp sim
module tb_gpu4;
    logic clk=0, reset=0, load=0, launch=0, mask_mode=0;
    logic [31:0] a=0, b=0, initial_d=32'h8A34540B;
    wire [31:0] y,d;
    wire [3:0] we;
    gpu4 dut(.*);

    task automatic tick;
        #1 clk=1;
        #1 clk=0;
        #1;
    endtask
    integer mode, pair, j, ai, bi;
    logic [3:0] want_we;
    logic [31:0] want_y, want_d;
    initial begin
        reset=1; load=1; launch=1; tick();
        if (d !== 0) $fatal(1,"reset");
        reset=0; tick();
        if (d !== initial_d) $fatal(1,"load");
        load=0; launch=0; tick();
        if (d !== initial_d) $fatal(1,"hold");

        for (mode=0; mode<2; mode=mode+1) begin
            mask_mode=mode[0];
            for (pair=0; pair<65536; pair=pair+1) begin
                // オフセットの異なる全単射で4レーン全ての入力を網羅。
                for (j=0; j<4; j=j+1) begin
                    ai=(pair/256 + 97*j) % 256;
                    bi=(pair%256 + 67*j) % 256;
                    a[8*j +: 8]=ai;
                    b[8*j +: 8]=bi;
                    want_we[j]=(mode==0) || (ai>=128);
                    want_y[8*j +: 8]=mode ? ((ai|bi)-(ai&bi)) : ((ai+bi)%256);
                    want_d[8*j +: 8]=want_we[j] ? want_y[8*j +: 8] : initial_d[8*j +: 8];
                end
                launch=1; load=1; tick();
                if (d !== initial_d) $fatal(1,"load priority");
                load=0; tick();
                if (we !== want_we || y !== want_y || d !== want_d)
                    $fatal(1,"mode %0d pair %0d y=%x we=%b d=%x",mode,pair,y,we,d);
            end
        end
        $display("PASS gpu4: reset, load, hold; 2 modes x 65536 pairs x 4 lanes");
        $finish;
    end
endmodule
