`timescale 1ns/1ps
// iverilog -g2012 -s tb_gpu_raster -o sim gpu_raster.sv tb_gpu_raster.sv
// vvp sim
module tb_gpu_raster;
    logic clk=0, reset=0, valid=0;
    logic [7:0] rx_data=0, read_group=0;
    wire ready,busy,done,error;
    wire [31:0] read_data;
    gpu_raster dut(.*);
    integer a,b,c,d,e,f,fg,bg;
    integer frames=0;
    task automatic tick;
        #1 clk=1;
        #1 clk=0;
        #1;
    endtask
    task automatic send(input integer value);
        if (!ready) $fatal(1,"unexpected backpressure");
        valid=0; tick();
        valid=1; rx_data=value; tick();
        valid=0;
    endtask
    // 三角形の面積を比較。全ての座標を2倍した上で面積の2倍を返す。
    function automatic integer area(input integer x,y,u,v,s,t);
        integer n;
        begin
            n=x*(v-t)+u*(t-y)+s*(y-v);
            area=n<0 ? -n : n;
        end
    endfunction
    task automatic check_frame;
        integer n,x,y,ref_area,sub_area,filled;
        logic [7:0] expected;
        begin
            send(a); send(b); send(c); send(d); send(e); send(f);
            send(fg); send(bg);
            for (n=0;n<192;n=n+1) begin
                if ({busy,ready,done,error} !== 4'b1000) $fatal(1,"render state at %d",n);
                tick();
            end
            if ({busy,ready,done,error} !== 4'b0110) $fatal(1,"done");
            tick();
            if (done !== 0) $fatal(1,"done pulse");
            filled=0;
            ref_area=area(a*2,b*2,c*2,d*2,e*2,f*2);
            for (n=0;n<768;n=n+1) begin
                x=2*(n%32)+1;
                y=2*(n/32)+1;
                sub_area=area(a*2,b*2,c*2,d*2,x,y)+area(c*2,d*2,e*2,f*2,x,y)+area(e*2,f*2,a*2,b*2,x,y);
                expected=(ref_area==sub_area)?fg:bg;
                if (expected==fg) filled=filled+1;
                read_group=n/4;
                #1;
                if (read_data[8*(n%4)+:8] !== expected)
                    $fatal(1,"frame %d pixel %d mismatch",frames,n);
            end
            if ((frames==0)&&(filled!=202)) $fatal(1,"unexpected sample");
            frames=frames+1;
        end
    endtask
    initial begin
        reset=1; tick(); reset=0; #1;
        // 不正な座標、3点が一直線、前景と背景の一致を拒否する。
        send(32);send(1);send(2);send(1);send(2);send(2);send(3);send(4);
        if ({error,busy}!==2'b10) $fatal(1,"x range");
        send(1);send(1);send(2);send(2);send(3);send(3);send(3);send(4);
        if ({error,busy}!==2'b10) $fatal(1,"degenerate");
        send(1);send(1);send(1);send(2);send(3);send(3);send(4);send(4);
        if ({error,busy}!==2'b10) $fatal(1,"equal colors");
        // 受信途中の同期リセットで先頭に戻る。
        send(1);send(2);reset=1;tick();reset=0;#1;
        a=4;b=3;c=29;d=12;e=10;f=21;fg=53;bg=8;check_frame();
        a=29;b=12;c=4;d=3;check_frame();
        a=0;b=0;c=0;d=23;e=23;f=23;fg=0;bg=255;check_frame();
        a=31;b=23;c=3;d=5;e=19;f=19;fg=42;bg=52;check_frame();
        a=4;b=5;c=5;d=5;e=4;f=6;fg=245;bg=22;check_frame();
        $display("PASS gpu_raster: %0d x 768 pixels; 192 clocks/frame; reset, invalid packets",frames);
        $finish;
    end
endmodule
