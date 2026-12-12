import { describe, expect, it } from "vitest";
import { requestedPartSchema, requestTicketFlags } from "./requestedPart";
const request = (status: string) => ({ kind: "request", status });
describe("request-driven ticket flags", () => {
 it("waits while Requested, For Ordering, Ordering or Received", () => {
   for (const status of ["Requested","For Ordering","Ordering","Received"]) {
     expect(requestTicketFlags([request(status)])).toEqual({ managed:true, waiting:true, ordered:false });
   }
 });
 it("marks Ordered without prematurely resuming repair", () => {
   expect(requestTicketFlags([request("Ordered")])).toEqual({ managed:true, waiting:false, ordered:true });
 });
 it("keeps both flags on for mixed waiting and ordered requests", () => {
   expect(requestTicketFlags([request("Approved"),request("Received"),request("Ordered")]))
     .toEqual({managed:true,waiting:true,ordered:true});
 });
 it("resumes only after all additions are approved or cancelled", () => {
   expect(requestTicketFlags([request("Approved"),request("Cancelled"),{kind:"return",status:"Requested"}]))
     .toEqual({managed:true,waiting:false,ordered:false});
 });
 it("does not take over manual flags on tickets with only returns", () => {
   expect(requestTicketFlags([{kind:"return",status:"Requested"}])).toEqual({managed:false,waiting:false,ordered:false});
 });
});
describe("requested part validation", () => {
 const valid = {part_id:"PRT-TEST",part_name:"Screen",device_type:"Mobile (iPhone)",brand:"Apple",device_model:"iPhone 13",part_type:"OEM",color:"",quantity:0,reorder_level:0,cost_price:500,selling_price:600,supplier:"",location:"",notes:"",date_ordered:""};
 it("allows registering a missing part before any stock arrives", () => { expect(requestedPartSchema.parse(valid).quantity).toBe(0); });
 it("rejects negative or fractional stock", () => {
   expect(requestedPartSchema.safeParse({...valid,quantity:-1}).success).toBe(false);
   expect(requestedPartSchema.safeParse({...valid,quantity:0.5}).success).toBe(false);
 });
 it("requires the part name, SKU and a valid device type", () => {
   for (const patch of [{part_name:""},{part_id:""},{part_id:"INVALID SKU"},{device_type:"Unknown"}]) {
     expect(requestedPartSchema.safeParse({...valid,...patch}).success).toBe(false);
   }
 });
});
