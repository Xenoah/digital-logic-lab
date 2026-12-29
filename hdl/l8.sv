// L8 reference core. Synthesizable SystemVerilog. See tb_l8.sv for a memory model.
// Connect asynchronous ROM/RAM read ports. Capture ram_we and out_valid with
// their data on the rising edge, not on the falling edge or via a gated clock.
// Memory initialization, board I/O and any buffering are external to this core.
`timescale 1ns/1ps
`default_nettype none

module l8_alu (
  input  wire [7:0] a, b,
  input  wire [2:0] op,       // 1 ADD, 2 SUB, 3 AND, 4 OR, 5 XOR
  output reg  [7:0] result,
  output wire       carry    // meaningful for ADD/SUB only
);
  wire subtract = (op == 3'd2);
  wire [7:0] sum;
  wire [8:0] chain;
  assign chain[0] = subtract;
  genvar i;
  generate
    for (i=0; i<8; i=i+1) begin : slice
      wire y = b[i] ^ subtract;
      wire p = a[i] ^ y;
      wire g = a[i] & y;
      wire t = p & chain[i];
      assign sum[i] = p ^ chain[i];
      assign chain[i+1] = g | t;
    end
  endgenerate
  assign carry = chain[8];
  always @* begin
    case (op)
      3'd1, 3'd2: result = sum;
      3'd3: result = a & b;
      3'd4: result = a | b;
      3'd5: result = a ^ b;
      default: result = 8'h00;
    endcase
  end
endmodule

module l8 (
  input  wire clk, reset,            // synchronous active-high reset
  output wire [7:0] rom_addr,        // PC, word address
  input  wire [15:0] rom_data,       // {opcode, operand}
  output wire [7:0] ram_addr,
  input  wire [7:0] ram_rdata,
  output wire [7:0] ram_wdata,
  output wire ram_we,
  output wire [7:0] out_data,
  output wire out_valid,
  output wire halted,
  // Observation ports. Unused outputs can be left open.
  output reg [7:0] a,
  output reg zflag, cflag,
  output reg [15:0] ir,
  output reg [1:0] phase,            // 0 FETCH, 1 DECODE, 2 EXEC, 3 HALT
  output reg [7:0] data_bus,
  output wire bus_valid
);
  localparam [1:0] FETCH=0, DECODE=1, EXEC=2, HALT=3;
  localparam [2:0] NONE=0, ACC=1, IMM=2, MEM=3, ALU=4, PC=5, PORT=6, STOP=7;
  localparam [2:0] PASS=0, ADD=1, SUB=2, BAND=3, BOR=4, BXOR=5;
  localparam [1:0] ANY=0, IF_Z=1, IF_C=2;
  // Decoded control word. "ANY" includes unconditional writes and JMP.
  function automatic [10:0] control(input [7:0] opcode);
    begin
      case(opcode)                   // source, destination, ALU, condition
        8'h00: control = {NONE, NONE, PASS, ANY};  // NOP
        8'h01: control = {IMM,  ACC,  PASS, ANY};  // LDI
        8'h02: control = {MEM,  ACC,  PASS, ANY};  // LD
        8'h03: control = {ACC,  MEM,  PASS, ANY};  // ST
        8'h04: control = {ALU,  ACC,  ADD,  ANY};
        8'h05: control = {ALU,  ACC,  SUB,  ANY};
        8'h06: control = {ALU,  ACC,  BAND, ANY};
        8'h07: control = {ALU,  ACC,  BOR,  ANY};
        8'h08: control = {ALU,  ACC,  BXOR, ANY};
        8'h09: control = {IMM,  PC,   PASS, ANY};  // JMP
        8'h0a: control = {IMM,  PC,   PASS, IF_Z}; // JZ
        8'h0b: control = {IMM,  PC,   PASS, IF_C}; // JC
        8'h0c: control = {ACC,  PORT, PASS, ANY};  // OUT
        8'h0d: control = {NONE, STOP, PASS, ANY};  // HLT
        default: control = {NONE, STOP, PASS, ANY}; // illegal opcode traps to HALT
      endcase
    end
  endfunction

  reg [7:0] pc;
  reg [2:0] src, dst, operation;
  reg [1:0] condition;
  wire [7:0] alu_value;
  wire alu_carry;
  wire writing = !reset && (phase==EXEC) &&
                 ((condition==ANY) || (condition==IF_Z && zflag) ||
                  (condition==IF_C && cflag));
  l8_alu arithmetic(.a(a), .b(ram_rdata), .op(operation),
                    .result(alu_value), .carry(alu_carry));

  assign rom_addr = pc;
  assign ram_addr = ir[7:0];
  assign ram_we = writing && (dst==MEM);
  assign ram_wdata = data_bus;
  assign out_valid = writing && (dst==PORT);
  assign out_data = data_bus;
  assign halted = (phase==HALT);
  assign bus_valid = !reset && (phase==EXEC) && (src!=NONE);
  always @* begin
    case(src)
      IMM: data_bus = ir[7:0];
      MEM: data_bus = ram_rdata;
      ACC: data_bus = a;
      ALU: data_bus = alu_value;
      default: data_bus = 8'h00;
    endcase
  end
  always @(posedge clk) begin
    if (reset) begin
      phase <= FETCH;
      pc <= 0;
      ir <= 0;
      a <= 0;
      zflag <= 1;
      cflag <= 0;
      {src,dst,operation,condition} <= control(8'h00);
    end else begin
      case (phase)
        FETCH: begin
          ir <= rom_data;
          pc <= pc + 8'd1;
          phase <= DECODE;
        end
        DECODE: begin
          {src,dst,operation,condition} <= control(ir[15:8]);
          phase <= EXEC;
        end
        EXEC: begin
          phase <= (dst==STOP) ? HALT : FETCH;
          if (writing && dst==ACC) begin
            a <= data_bus;
            zflag <= (data_bus==0);
            if (operation==ADD || operation==SUB) cflag <= alu_carry;
          end
          if (writing && dst==PC) pc <= data_bus;
        end
        default: phase <= HALT;
      endcase
    end
  end
endmodule
`default_nettype wire
