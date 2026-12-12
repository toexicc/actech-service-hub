import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { useInventory } from "@/hooks/useInventory";
import { useRefreshAfterRequest, type PartRequestRow } from "@/hooks/usePartRequests";
import { type TicketSummary } from "@/hooks/useTicketSummaries";
import { supabase } from "@/integrations/supabase/client";
import { DEVICE_TYPES } from "@/lib/constants";
import { requestedPartSchema } from "@/lib/requestedPart";

export function RegisterRequestedPartDialog({request, ticket, onOpenChange}: {
 request: PartRequestRow | null; ticket?: TicketSummary; onOpenChange: (open: boolean) => void;
}) {
 const {toast} = useToast();
 const {data: inventory = []} = useInventory();
 const refresh = useRefreshAfterRequest();
 const [busy,setBusy] = useState(false);
 const [form,setForm] = useState<Record<string,string>>({});
 useEffect(() => {
   if (!request) return;
   setForm({part_id:request.part_id || `PRT${crypto.randomUUID().replace(/-/g, "").slice(0,12).toUpperCase()}`,
     part_name:request.part_name || "",device_type:ticket?.device_type || "",brand:request.brand || ticket?.brand || "",
     device_model:request.device_model || ticket?.model || "",part_type:"",color:"",quantity:"0",reorder_level:"0",
     cost_price:"0",selling_price:"0",supplier:"",location:"",notes:"",date_ordered:""});
 },[request?.id]);
 // Ticket summaries can arrive after the request dialog opens. Fill missing defaults only,
 // so a late fetch never replaces anything inventory staff already typed.
 useEffect(() => {
   if (!request || !ticket) return;
   setForm((f) => ({...f,device_type:f.device_type || ticket.device_type || "",
     brand:f.brand || ticket.brand || "",device_model:f.device_model || ticket.model || ""}));
 },[request?.id,ticket?.device_type,ticket?.brand,ticket?.model]);
 const existing = inventory.find((p) => p.partId.toLowerCase() === form.part_id?.trim().toLowerCase());
 const set = (key:string,value:string) => setForm((f) => ({...f,[key]:value}));
 const save = async () => {
   if (!request || busy) return;
   const parsed = requestedPartSchema.safeParse(form);
   if (!existing && !parsed.success) {
     toast({title:"Check part details",description:parsed.error.issues[0]?.message,variant:"destructive"}); return;
   }
   setBusy(true);
   try {
     const {error} = await supabase.rpc("register_requested_part",{_request_id:request.id,_part:(existing ? {part_id:existing.partId} : parsed.data) as any});
     if (error) throw error;
     refresh();
     toast({title:existing ? "Existing part linked to request" : "Part added to inventory",description:"The same request and ticket history are kept. Approve & add separately when the stock is ready."});
     onOpenChange(false);
   } catch(e:any) {toast({title:"Couldn't register part",description:e.message || "Please try again.",variant:"destructive"});}
   finally {setBusy(false);}
 };
 const field = (key:string,label:string,type="text") => (
   <div className="space-y-1.5" key={key}><Label htmlFor={`register-${key}`}>{label}</Label>
     <Input id={`register-${key}`} type={type} min={type==="number" ? 0 : undefined} step={type==="number" ? (["quantity","reorder_level"].includes(key) ? 1 : "0.01") : undefined}
       maxLength={type==="text" ? 200 : undefined} value={form[key] || ""} onChange={(e) => set(key,e.target.value)} disabled={busy}/></div>
 );
 return <Dialog open={!!request} onOpenChange={(o) => !busy && onOpenChange(o)}>
   <DialogContent className="!flex !flex-col max-h-[95dvh] max-w-2xl overflow-hidden">
     <DialogHeader className="shrink-0"><DialogTitle>Add requested part to inventory</DialogTitle>
       <DialogDescription>Complete {request?.request_id} without removing or recreating it. Enter only stock physically on hand; requested quantity is {request?.quantity}.</DialogDescription></DialogHeader>
     <div className="min-h-0 overflow-y-auto space-y-4 py-2">
       {field("part_id","Part ID / SKU *")}
       {existing ? <div className="rounded-lg border bg-muted p-3 text-sm">This SKU already exists: <strong>{existing.partName}</strong>. Link this request to it without changing its details or stock.</div> : <>
       <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
         {field("part_name","Part name *")}
         <div className="space-y-1.5"><Label htmlFor="register-device-type">Device type *</Label><Select value={form.device_type || undefined} onValueChange={(v) => set("device_type",v)} disabled={busy}>
           <SelectTrigger id="register-device-type"><SelectValue placeholder="Select device type"/></SelectTrigger><SelectContent>{DEVICE_TYPES.map((v) => <SelectItem value={v} key={v}>{v}</SelectItem>)}</SelectContent></Select></div>
         {field("brand","Brand")}{field("device_model","Model")}{field("part_type","Part type / condition")}{field("color","Color")}
         {field("quantity","Stock on hand *","number")}{field("reorder_level","Re-order level","number")}
         {field("cost_price","Cost per unit (₱)","number")}{field("selling_price","Selling price (₱)","number")}
         {field("supplier","Supplier")}{field("location","Storage location")}{field("date_ordered","Date ordered","date")}
       </div>
       <div className="space-y-1.5"><Label htmlFor="register-notes">Inventory notes</Label><Textarea id="register-notes" rows={2} maxLength={2000} value={form.notes || ""} onChange={(e)=>set("notes",e.target.value)} disabled={busy}/></div>
       </>}
     </div>
     <DialogFooter className="shrink-0 border-t pt-3"><Button variant="outline" onClick={()=>onOpenChange(false)} disabled={busy}>Cancel</Button>
       <Button onClick={save} disabled={busy}>{busy && <Loader2 className="mr-2 h-4 w-4 animate-spin"/>}{existing ? "Link existing part" : "Add part & link request"}</Button></DialogFooter>
   </DialogContent>
 </Dialog>;
}
