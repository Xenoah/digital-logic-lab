// iverilog -g2012 -s tb_l8 -o l8_test hdl/l8.sv hdl/tb_l8.sv
// vvp l8_test
// Simulation only. The 10 ns clock is a stimulus, not a timing claim.
`timescale 1ns/1ps
`default_nettype none
module tb_l8;
  reg clk=0, reset=1;
  reg [15:0] rom [0:255];
  reg [7:0] ram [0:255];
  reg [7:0] output_bytes [0:15];
  reg [7:0] triangle [0:7];
  integer writes, clocks, outputs, i, n;
  wire [7:0] pc, address, wd, od, a, bus;
  wire [15:0] ir;
  wire we, valid, halted, z, c, bus_valid;
  wire [1:0] phase;
  l8 dut(.clk(clk), .reset(reset), .rom_addr(pc), .rom_data(rom[pc]),
    .ram_addr(address), .ram_rdata(ram[address]), .ram_we(we), .ram_wdata(wd),
    .out_data(od), .out_valid(valid), .halted(halted),
    .a(a), .ir(ir), .zflag(z), .cflag(c), .phase(phase),
    .data_bus(bus), .bus_valid(bus_valid));

  always #5 clk = ~clk;
  always @(posedge clk) begin
    if (reset) begin
      if (we!==0 || valid!==0) $fatal(1,"Write during reset");
      clocks <= 0;
      writes <= 0;
      outputs <= 0;
    end else if (!halted) begin
      if (phase !== (clocks%3)) $fatal(1,"Phase mismatch at %0d",clocks);
      if ((we||valid) && (!bus_valid || phase!=2)) $fatal(1,"Incorrect write strobe");
      clocks <= clocks+1;
      if (we) begin
        ram[address] <= wd;
        writes <= writes+1;
      end
      if (valid) begin
        if (outputs>=16) $fatal(1,"OUT buffer overflow");
        output_bytes[outputs] <= od;
        outputs <= outputs+1;
      end
    end
  end

  task automatic prepare;
    integer j;
    begin
      reset = 1;
      for (j=0;j<256;j=j+1) begin
        rom[j]=16'h0d00;
        ram[j]=0;
      end
      @(negedge clk);
      if ({a,z,c,pc,phase,ir}!=={8'd0,1'b1,1'b0,8'd0,2'd0,16'd0})
        $fatal(1,"Reset state");
    end
  endtask
  task automatic run_to_stop;
    begin
      reset=0;
      while (halted===0 && clocks<1024) @(negedge clk);
      if (halted!==1) $fatal(1,"Timeout at PC=%h",pc);
      @(negedge clk);
      if (halted!==1 || we!==0 || valid!==0) $fatal(1,"HALT unstable");
    end
  endtask

  reg [7:0] x,y;
  reg [2:0] op;
  wire [7:0] value;
  wire carry;
  l8_alu alu_test(.a(x),.b(y),.op(op),.result(value),.carry(carry));
  integer left,right;
  initial begin
    for (n=1;n<=10;n=n+1) begin
      prepare();
      // Exact code words from the L8 assembler, example "solution".
      rom[0]=16'h0211; rom[1]=16'h0410; rom[2]=16'h0311; rom[3]=16'h0210;
      rom[4]=16'h0512; rom[5]=16'h0310; rom[6]=16'h0a08; rom[7]=16'h0900;
      rom[8]=16'h0211; rom[9]=16'h0c00; rom[10]=16'h0d00;
      ram[16]=n; ram[18]=1;
      run_to_stop();
      if (clocks!==(8*n+2)*3 || writes!==2*n || outputs!==1 ||
          output_bytes[0]!==n*(n+1)/2 || ram[17]!==n*(n+1)/2 || ram[16]!==0)
        $fatal(1,"Sum N=%0d",n);
      if (n==5) $display("N=5, clocks=%0d, OUT=%0d",clocks,output_bytes[0]);
    end
    $display("Sum program PASS (10 inputs)");

    prepare();
    triangle[0]=4; triangle[1]=3; triangle[2]=29; triangle[3]=12;
    triangle[4]=10; triangle[5]=21; triangle[6]=53; triangle[7]=8;
    for (i=0;i<8;i=i+1) begin
      rom[2*i]={8'h01,triangle[i]};
      rom[2*i+1]=16'h0c00;
    end
    run_to_stop();
    if (clocks!==51 || outputs!==8 || writes!==0) $fatal(1,"Packet framing");
    for (i=0;i<8;i=i+1)
      if (output_bytes[i]!==triangle[i]) $fatal(1,"Packet byte %0d",i);
    $display("Triangle packet PASS (8 bytes, 51 clocks)");

    prepare();
    ram[0]=1; ram[1]=8'h0f; ram[2]=8'hf0; ram[3]=8'hff;
    rom[0]=16'h0000; // NOP
    rom[1]=16'h0bff; // JC false
    rom[2]=16'h01ff; // LDI 255
    rom[3]=16'h0400; // ADD 1 => 0, C=1
    rom[4]=16'h0b06; // JC true
    rom[5]=16'h0d00;
    rom[6]=16'h0702; // OR  F0 => F0
    rom[7]=16'h0803; // XOR FF => 0F
    rom[8]=16'h0601; // AND 0F => 0F
    rom[9]=16'h0c00;
    rom[10]=16'h09ff; // fetch HLT at FF, wrap to 00
    run_to_stop();
    if (clocks!==33 || pc!==0 || outputs!==1 || output_bytes[0]!==15 ||
        a!==15 || z!==0 || c!==1) $fatal(1,"Logic, carry or wrapping");
    $display("Remaining opcodes PASS (JC taken and not taken, C preserved, PC wrap)");

    reset=1;
    for (left=0;left<256;left=left+1)
      for (right=0;right<256;right=right+1) begin
        x=left; y=right;
        op=1; #1; if ({carry,value}!==left+right) $fatal(1,"ADD");
        op=2; #1; if (value!==((left-right)&255) || carry!==(left>=right)) $fatal(1,"SUB");
        op=3; #1; if (value!==(left&right)) $fatal(1,"AND");
        op=4; #1; if (value!==(left|right)) $fatal(1,"OR");
        op=5; #1; if (value!==(left^right)) $fatal(1,"XOR");
      end
    $display("ALU PASS (327680 combinations)");
    $finish;
  end
endmodule
`default_nettype wire
