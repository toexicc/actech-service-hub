import TicketSearchSuggestions from "@/components/TicketSearchSuggestions";
import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import DashboardLayout from "@/components/DashboardLayout";
import { format, parse } from "date-fns";
import { displayDate, getManilaDate } from "@/lib/timezone";
import { isTimeTrackedStatus } from "@/lib/serviceStatus";
import { rtoHoldUpdate, DEFAULT_RTO_ON_HOLD } from "@/lib/rtoHold";
import {
  CalendarIcon,
  Eye,
  EyeOff,
  Loader2,
  ExternalLink,
  UserCog,
  Search,
  Pencil,
  Lock,
  LockOpen,
  AlertTriangle,
  ChevronDown,
  Send,
  Trash2,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { notifyAdminConcern, notifyHoldOrRto } from "@/lib/serviceNotifications";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import { ServiceDetailsEditor } from "@/components/workspace/ServiceDetailsEditor";
import { TicketPartsPanel } from "@/components/parts/TicketPartsPanel";
import { partsUsedText } from "@/lib/partRequests";
import { parsePartsUsed } from "@/lib/partsStock";
import { announceServiceLoad } from "@/lib/loadToastGuard";
import { TicketFlagsPanel } from "@/components/workspace/TicketFlagsPanel";
import { DeviceAnnotationPanel } from "@/components/workspace/DeviceAnnotationPanel";
import BackjobLinkRow from "@/components/workspace/BackjobLinkRow";

import { WorkspaceField } from "@/components/workspace/WorkspaceField";

import ApprovalRemarkBlock from "@/components/workspace/ApprovalRemarkBlock";
import {
  parseQuotedBreakdown,
  normalizeQuotedBreakdown,
  quotedSelectedTotal,
  lineEffectiveCost,
  validateQuotedLines,
  computeFinalCost,
  vatAmount,
  rushAmount,
  BUNDLE_DISCOUNT_NOTICE,
  appendQuotedLines,
  type QuotedLine,
} from "@/lib/serviceApproval";
import { InterimReportBlock, type InterimReportValues } from "@/components/InterimReportBlock";
import { InterimRoundsHistory } from "@/components/InterimRoundsHistory";
import { syncLatestInterimRound } from "@/lib/interimRounds";
import { useStaffAvailability } from "@/hooks/useStaffAvailability";
import { useServiceLiveWatch } from "@/hooks/useServiceLiveWatch";
import { useIsTabActive } from "@/components/workbench/TabActiveContext";
import { RemoteUpdateBanner } from "@/components/workspace/RemoteUpdateBanner";

import { PageHeader } from "@/components/ui/page-header";
import { TicketWorkspaceHero } from "@/components/TicketWorkspaceHero";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { Textarea } from "@/components/ui/textarea";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Collapsible, CollapsibleTrigger, CollapsibleContent } from "@/components/ui/collapsible";
import { useToast } from "@/hooks/use-toast";
import { DATA_BRIDGE_URL } from "@/lib/dataBridge";
import { supabase } from "@/integrations/supabase/client";
import { mapServiceRow } from "@/hooks/useServices";
import { CompanyTicketPanel, buildCompanyTicketQuotation, type CompanyTicket } from "@/components/company/CompanyTicketPanel";
import { mergeWithSupabase, mergeSupabaseOverSheet, supabaseRowToSheetShape } from "@/lib/serviceRecordShape";
import {
  formatDiagnosisWithAI,
  formatDiagnosisSections,
  formatReportWithAI,
  AI_ERROR_MESSAGE,
} from "@/lib/aiFormatters";
import {
  diagnosisFieldsFromRecord,
  composeClientDiagnosis,
  APPROVAL_DISCLAIMER,
  VAT_DISCLAIMER,
} from "@/lib/diagnosisSections";

import { generateServicePDF } from "@/lib/pdfGenerator";
import { generateQuotationPDF } from "@/lib/quotationPdfGenerator";
import {
  uploadServicePdf,
  getServicePdfSignedUrl,
  getServiceImageDataUrl,
  servicePdfDownloadName,
} from "@/lib/servicePdfStorage";
import { syncApprovedQuotation, quotedLineItems } from "@/lib/approvedQuotationSync";
import { PdfViewerModal } from "@/components/PdfViewerModal";
import { ConfirmReleaseModal } from "@/components/ConfirmReleaseModal";
import { TicketPaymentModal } from "@/components/TicketPaymentModal";
import { PosDocumentActions } from "@/components/PosDocumentActions";
import { logActivity, logAiFormatActivity, logTicketActivity, diffFields, diffBreakdown, logTicketOpened } from "@/lib/activityLogger";
import {
  notifyServiceStatusChange,
  notifyNewServiceAssignment,
  notifyAiDiagnosisGenerated,
  notifyAiOutputGenerated,
  notifyInterimConfirmedDiagnosis,
} from "@/lib/serviceNotifications";
import { createNotification } from "@/lib/notifications";
import { DeviceReportPhotos } from "@/components/DeviceReportPhotos";
import { DiagnosisPhotos } from "@/components/DiagnosisPhotos";
import { FileText, RefreshCw } from "lucide-react";
import logo from "@/assets/S_S_Marketing-2.png";
import { normalizeGoogleDrivePdfUrl, cn } from "@/lib/utils";
import {
  STATUS_OPTIONS,
  TIME_FRAME_OPTIONS,
  PRIORITY_OPTIONS,
  DEVICE_TYPES_BY_DEPARTMENT,
  DEVICE_TYPES,
} from "@/lib/constants";
import { describeDeviceConditions } from "@/lib/deviceConditions";
import { handleError, withErrorHandling } from "@/lib/errorHandling";
import { sanitizeInput, sanitizeNumber, isValidServiceId } from "@/lib/validation";
import { MultiSelect } from "@/components/ui/multi-select";
import { useStaff, useTechnicians } from "@/hooks/useStaff";
import { preloadPdfAssets } from "@/lib/pdfAssets";
import { StatusProgressBar } from "@/components/StatusProgressBar";
import { TicketOverviewRow } from "@/components/workspace/TicketOverviewRow";
import { ActivityTimeline } from "@/components/workspace/ActivityTimeline";
import { getStatusGuidance } from "@/lib/serviceNotifications";

const parseDateMMDDYYYY = (value: string | undefined | null): Date | undefined => {
  if (!value) return undefined;
  try {
    const parsed = parse(value, "MM-dd-yyyy", new Date());
    return isNaN(parsed.getTime()) ? undefined : parsed;
  } catch {
    return undefined;
  }
};

const buildFallbackDiagnosis = (raw: string): string => {
  const trimmed = raw.trim();
  if (!trimmed) {
    return [
      "Issue Diagnosis:",
      "- Technician did not provide detailed notes.",
      "",
      "Recommended Service:",
      "- Please review device in person for an accurate estimate.",
      "",
      "Service Report:",
      "- No additional technical notes available.",
    ].join("\n");
  }

  return [
    "Issue Diagnosis:",
    `- ${trimmed}`,
    "",
    "Recommended Service:",
    "- See detailed service report below for specific parts and labor.",
    "",
    "Service Report:",
    `- Technician notes: ${trimmed}`,
  ].join("\n");
};

// Supabase-authoritative payload builders live in a shared module so
// /manage-client and /service-update behave identically.

const ManageClient = () => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [serviceId, setServiceId] = useState("");
  // Set when staff pick a ticket from the search suggestions; the effect below
  // runs the lookup once the input has caught up.
  const [pendingSearchId, setPendingSearchId] = useState<string | null>(null);
  const [serviceData, setServiceData] = useState<any>(null);
  const [companyTicket, setCompanyTicket] = useState<CompanyTicket | null>(null);
  useEffect(() => {
    if (serviceData?.serviceId) logTicketOpened(serviceData.serviceId, "Manage Client");
  }, [serviceData?.serviceId]);
  const [pdfModalOpen, setPdfModalOpen] = useState(false);
  const [pdfModalUrl, setPdfModalUrl] = useState<string | null>(null);
  const [pdfModalTitle, setPdfModalTitle] = useState("Document");
  const [pdfModalFilename, setPdfModalFilename] = useState("document.pdf");
  const [isLoading, setIsLoading] = useState(false);
  const [isUpdatingClientInfo, setIsUpdatingClientInfo] = useState(false);
  const [isUpdatingForm, setIsUpdatingForm] = useState(false);
  const [isUpdatingQuotation, setIsUpdatingQuotation] = useState(false);
  const [rawDiagnosis, setRawDiagnosis] = useState("");
  const [isFormattingAI, setIsFormattingAI] = useState(false);

  const [technicianReport, setTechnicianReport] = useState("");
  const [updateServiceReport, setUpdateServiceReport] = useState("");
  const [isFormattingReport, setIsFormattingReport] = useState(false);
  const [isEditingServiceReport, setIsEditingServiceReport] = useState(false);
  const [isDiagnosisOpen, setIsDiagnosisOpen] = useState(false);
  const [isReportOpen, setIsReportOpen] = useState(false);
  const [showOtherDeviceInput, setShowOtherDeviceInput] = useState(false);
  const [originalCustomDeviceType, setOriginalCustomDeviceType] = useState("");
  const { toast } = useToast();

  // Use React Query for technicians
  const { data: technicianData = [] } = useTechnicians();
  const { data: staffData = [] } = useStaff();
  const userRole = (sessionStorage.getItem("userRole") || "").toLowerCase();
  const canEditAdminRep = userRole === "admin" || userRole === "management";
  const canDeleteService = userRole === "management";
  // Management, and Admin + Inventory staff, may switch the parts flags.
  const canTogglePartFlags =
    userRole === "management" ||
    (userRole === "admin" && sessionStorage.getItem("hasInventoryRole") === "true");
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState("");
  const [isDeletingService, setIsDeletingService] = useState(false);

  const handleDeleteService = async () => {
    const sid = String(serviceData?.serviceId ?? "").trim();
    if (!sid || deleteConfirm.trim().toUpperCase() !== sid.toUpperCase()) return;
    setIsDeletingService(true);
    try {
      const { data, error } = await supabase.functions.invoke("delete-service", {
        body: { serviceId: sid },
      });
      if (error || data?.error) throw new Error(data?.error || error?.message || "Delete failed");

      toast({ title: "Service deleted", description: `${sid} and its related records were permanently removed.` });
      setDeleteDialogOpen(false);
      setDeleteConfirm("");
      setServiceData(null);
      setServiceId("");
      navigate("/service-tracker", { replace: true });
    } catch (error) {
      toast({
        title: "Delete failed",
        description: error instanceof Error ? error.message : "Could not permanently delete this service.",
        variant: "destructive",
      });
    } finally {
      setIsDeletingService(false);
    }
  };

  // Derive technicians list with display names
  const { data: availability } = useStaffAvailability();
  // (technician option list is derived further below, once the assigned
  // technician state exists, so assigned staff are never filtered out)

  const adminStaffOptions = useMemo(
    () =>
      staffData
        .filter((staff) => {
          const role = staff.role?.trim().toLowerCase();
          return (role === "admin" || role === "management") && staff.status?.toLowerCase() !== "inactive";
        })
        .sort((a, b) => {
          const rank = (role?: string) => (role?.trim().toLowerCase() === "admin" ? 0 : 1);
          const roleDiff = rank(a.role) - rank(b.role);
          return roleDiff || a.name.localeCompare(b.name);
        })
        .map((staff) => ({
          label: staff.name,
          value: staff.name,
          group: staff.role?.trim().toLowerCase() === "management" ? "Management" : "Admin",
        })),
    [staffData],
  );

  // Update form fields
  const [updateStatus, setUpdateStatus] = useState("");
  const [concernOpen, setConcernOpen] = useState(false);
  const [concernMessage, setConcernMessage] = useState("");
  const [concernSending, setConcernSending] = useState(false);

  const concernRecipientLabel = (serviceData?.technician || "").trim() || "Management";

  const handleSendConcern = async () => {
    const body = concernMessage.trim();
    if (!serviceData || !body) return;
    setConcernSending(true);
    try {
      const fromName = sessionStorage.getItem("userFullName") || sessionStorage.getItem("username") || "Admin";
      await notifyAdminConcern(
        {
          serviceId: serviceData.serviceId,
          clientName: serviceData.clientName,
          technician: serviceData.technician || "",
          adminRep: serviceData.adminRep,
          receivingStaff: serviceData.receivingStaff,
          deviceType: serviceData.deviceType,
          device: [serviceData.brand, serviceData.model].filter(Boolean).join(" "),
        },
        body,
        fromName,
      );
      logActivity({
        serviceId: serviceData.serviceId,
        username: fromName,
        role: sessionStorage.getItem("userRole") || "admin",
        activity: `Concern raised to technician: ${body}`,
      }).catch(() => {});
      toast({ title: "Concern sent", description: `Notified ${concernRecipientLabel}.` });
      setConcernMessage("");
      setConcernOpen(false);
    } catch (error) {
      toast({
        title: "Could not send concern",
        description: error instanceof Error ? error.message : "Please try again.",
        variant: "destructive",
      });
    } finally {
      setConcernSending(false);
    }
  };
  const [updateAdminRep, setUpdateAdminRep] = useState("");
  const [updateTechnician, setUpdateTechnician] = useState("");
  // Opt-in toggle so admins can assign even when the technician has no time-in today.
  const [showUnavailableTechs, setShowUnavailableTechs] = useState(false);
  // New assignments require today's time-in and no approved leave.
  // Technicians already assigned are ALWAYS kept
  // in the list, otherwise the field renders blank and the assignment is lost.
  const technicians = useMemo(() => {
    const assigned = new Set(
      updateTechnician
        .split(",")
        .map((n) => n.trim().toLowerCase())
        .filter(Boolean),
    );
    return technicianData
      .filter((staff) => {
        if (assigned.has((staff.name || "").trim().toLowerCase())) return true;
        if (showUnavailableTechs) return true;
        return availability?.isAvailable(staff.name) ?? false;
      })
      .map((staff) => ({
        name: staff.name,
        department: staff.department || "",
        displayName: `${staff.name} - ${staff.department || ""}`,
      }));
  }, [technicianData, availability, updateTechnician, showUnavailableTechs]);

  const [updateClientType, setUpdateClientType] = useState("");
  const [updatePriority, setUpdatePriority] = useState("");
  const [updateChiefComplaint, setUpdateChiefComplaint] = useState("");
  const [updateAIDiagnosis, setUpdateAIDiagnosis] = useState("");
  const [updateDiagBreakdown, setUpdateDiagBreakdown] = useState("");
  const [updateDiagWarranty, setUpdateDiagWarranty] = useState("");
  const [updateDiagOtherNotes, setUpdateDiagOtherNotes] = useState("");
  const [updateDiagSummary, setUpdateDiagSummary] = useState("");
  // Interim report (new findings raised mid-repair by the technician)
  const [interimNeeded, setInterimNeeded] = useState(false);
  const [interimApprovedNow, setInterimApprovedNow] = useState(false);
  const [interimRoundsKey, setInterimRoundsKey] = useState(0);
  const [interim, setInterim] = useState<InterimReportValues>({
    findings: "",
    report: "",
    breakdown: "",
    warranty: "",
    summary: "",
  });

  const [updateServices, setUpdateServices] = useState("");
  const [updateServiceCost, setUpdateServiceCost] = useState("");
  const [updateTimeFrame, setUpdateTimeFrame] = useState("");
  const [updateRepairTimeFrame, setUpdateRepairTimeFrame] = useState("");
  const [updateTargetDate, setUpdateTargetDate] = useState<Date | undefined>(undefined);
  const [targetReviewOpen, setTargetReviewOpen] = useState(false);
  const [targetReviewDate, setTargetReviewDate] = useState<Date | undefined>(undefined);
  const [savingTargetReview, setSavingTargetReview] = useState(false);
  const targetReviewShownFor = useRef<string | null>(null);
  const [updateAdminNotes, setUpdateAdminNotes] = useState("");
  const [updateAdminNotesInternal, setUpdateAdminNotesInternal] = useState("");
  const [updateTechDiagnosis, setUpdateTechDiagnosis] = useState("");
  const [updateDeviceType, setUpdateDeviceType] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [discountType, setDiscountType] = useState<"percentage" | "amount">("amount"); // Default to amount
  const [discountValue, setDiscountValue] = useState("");
  const [discountAmount, setDiscountAmount] = useState(0);
  const [finalCost, setFinalCost] = useState(0);
  const [vatRequested, setVatRequested] = useState(false);
  // Rush jobs carry a 10% surcharge on top of the discounted amount.
  const [rushFee, setRushFee] = useState(false);
  // RTO always captures a client-visible reason before the status is saved.
  const [rtoModalOpen, setRtoModalOpen] = useState(false);
  const [rtoOnHold, setRtoOnHold] = useState(DEFAULT_RTO_ON_HOLD);
  const [rtoReasonInput, setRtoReasonInput] = useState("");
  const rtoConfirmRef = useRef(false);
  const [partsModalOpen, setPartsModalOpen] = useState(false);
  const partsConfirmRef = useRef(false);
  const clearPartsRef = useRef(false);
  /** Cost helpers bound to the current rush-fee selection. */
  const calcFinal = (cost: number, disc: number, vat: boolean, rush: boolean = rushFee) =>
    computeFinalCost(cost, disc, vat, rush);
  const calcVat = (cost: number, disc: number, vat: boolean, rush: boolean = rushFee) =>
    vatAmount(cost, disc, vat, rush);

  // Finalized quotation lines shown to the client on /track.
  const [quotedLines, setQuotedLines] = useState<QuotedLine[]>([]);
  const [quotedProblems, setQuotedProblems] = useState<Record<number, string>>({});
  // Set when a status change was blocked because the Service Breakdown is empty.
  const [breakdownMissing, setBreakdownMissing] = useState(false);

  // Safety net: whichever way a ticket gets loaded (search, URL, live refresh),
  // always show its saved breakdown lines instead of an empty panel.
  const loadedTicketId = serviceData?.serviceId || "";
  const savedBreakdownKey = JSON.stringify((serviceData as any)?.quotedBreakdown ?? []);
  useEffect(() => {
    if (!loadedTicketId) return;
    const saved = normalizeQuotedBreakdown((serviceData as any)?.quotedBreakdown);
    if (!saved.length) return;
    setQuotedLines((prev) => (prev.length ? prev : saved));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadedTicketId, savedBreakdownKey]);

  const [isEditingDetails, setIsEditingDetails] = useState(false);
  const [isPartsUsedOpen, setIsPartsUsedOpen] = useState(false);
  const [isTogglingAutoApprove, setIsTogglingAutoApprove] = useState(false);
  const [isTogglingWaitingParts, setIsTogglingWaitingParts] = useState(false);
  const [isTogglingRush, setIsTogglingRush] = useState(false);
  const [isTogglingReleased, setIsTogglingReleased] = useState(false);
  const [releaseModalOpen, setReleaseModalOpen] = useState(false);
  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [posDocsKey, setPosDocsKey] = useState(0);
  const [paymentPresetType, setPaymentPresetType] = useState<string | undefined>(undefined);
  const [paymentPresetAmount, setPaymentPresetAmount] = useState<string | undefined>(undefined);
  const [paymentPrepayment, setPaymentPrepayment] = useState(false);

  const [isReopeningApproval, setIsReopeningApproval] = useState(false);

  /**
   * Resend the approval request: prune approved services that are no longer on
   * the ticket (replaced services), recompute what is pending and unlock the
   * client's checklist on /track. Never clears approvals that still apply.
   */
  const handleReopenApproval = async () => {
    if (!serviceData?.serviceId || isReopeningApproval) return;
    setIsReopeningApproval(true);
    try {
      const sid = serviceData.serviceId;
      const { data: current } = await supabase
        .from("services")
        .select("approval_locked, approved_services, quoted_breakdown")
        .eq("service_id", sid)
        .maybeSingle();

      const savedLines = normalizeQuotedBreakdown((current as any)?.quoted_breakdown);
      const savedKeys = savedLines.map((l) => l.name.trim().toLowerCase()).filter(Boolean);
      const rawApproved = (
        Array.isArray((current as any)?.approved_services) ? ((current as any).approved_services as string[]) : []
      ).filter(Boolean);
      const baseName = (s: string) =>
        String(s)
          .trim()
          .toLowerCase()
          .replace(/\s*\([^)]*\)\s*$/, "");
      const stillApproved = rawApproved.filter((s) => savedKeys.includes(baseName(s)));
      const removedApproved = rawApproved.filter((s) => !stillApproved.includes(s));
      const pending = savedLines
        .map((l) => l.name.trim())
        .filter((n) => n && !stillApproved.some((s) => baseName(s) === n.toLowerCase()));

      const { error } = await supabase
        .from("services")
        .update({
          approval_locked: false,
          approved_services: stillApproved,
          pending_services: pending,
          ...(stillApproved.length === 0 ? { client_approved_at: null } : {}),
          last_updated: new Date().toISOString(),
        } as any)
        .eq("service_id", sid);
      if (error) throw new Error(error.message);

      logTicketActivity(sid, "Approval request resent to the client", {
        "Approval lock": { from: (current as any)?.approval_locked ? "Locked" : "Open", to: "Open" },
        "Approved services kept": stillApproved.join(", ") || "(none)",
        "Removed (no longer on ticket)": removedApproved.join(", ") || "(none)",
        "Pending approval": pending.join(", ") || "(none)",
      });
      setServiceData((prev: any) =>
        prev
          ? {
              ...prev,
              approvalLocked: false,
              approvedServices: stillApproved,
              pendingServices: pending,
              ...(stillApproved.length === 0 ? { clientApprovedAt: "" } : {}),
            }
          : prev,
      );
      toast({
        title: "Approval resent",
        description: pending.length
          ? `The client can now approve: ${pending.join(", ")}`
          : "The client can approve again on the tracking page.",
      });

      // Pull the authoritative row back so the remark + pending list stay in sync.
      try {
        await handleSearch();
      } catch {
        /* refresh is best-effort */
      }
    } catch (e: any) {
      toast({ title: "Error", description: e?.message || "Could not resend the approval.", variant: "destructive" });
    } finally {
      setIsReopeningApproval(false);
    }
  };

  const [isTogglingOnHold, setIsTogglingOnHold] = useState(false);
  const handleHoldInsteadOfRto = async () => {
    if (!serviceData?.serviceId || !rtoReasonInput.trim() || isTogglingOnHold) return;
    setIsTogglingOnHold(true);
    try {
      const { data, error } = await supabase.from("services")
        .update({ ...rtoHoldUpdate(rtoReasonInput), last_updated: new Date().toISOString() })
        .eq("service_id", serviceData.serviceId).select("service_id");
      if (error || !data?.length) throw new Error(error?.message || "Ticket could not be updated.");
      logTicketActivity(serviceData.serviceId, "Put On Hold instead of RTO", {
        reason: rtoReasonInput.trim(), proposed_status: updateStatus,
      });
      await notifyHoldOrRto(serviceData, "On Hold", rtoReasonInput.trim(), sessionStorage.getItem("userFullName") || "Admin");
      rtoConfirmRef.current = false;
      setRtoModalOpen(false);
      await handleSearch();
      toast({ title: "Ticket is On Hold", description: "The repair status is unchanged. RTO was not set." });
    } catch (e: any) {
      toast({ title: "Could not update On Hold", description: e?.message, variant: "destructive" });
    } finally {
      setIsTogglingOnHold(false);
    }
  };
  const handleToggleOnHold = async (next: boolean) => {
    if (!serviceData?.serviceId || isTogglingOnHold) return;
    let reason: string | null = null;
    if (next) {
      reason = window.prompt("Reason for putting this ticket On Hold (shown to the client):", "") ?? null;
      if (reason === null) return;
    }
    setIsTogglingOnHold(true);
    try {
      const { error } = await supabase
        .from("services")
        .update({ is_on_hold: next, on_hold_reason: next ? reason?.trim() || null : null, last_updated: new Date().toISOString() } as any)
        .eq("service_id", serviceData.serviceId);
      if (error) throw new Error(error.message);
      setServiceData((prev: any) => (prev ? { ...prev, isOnHold: next, onHoldReason: next ? reason?.trim() || "" : "" } : prev));
      await logActivity({
        serviceId: serviceData.serviceId,
        username: sessionStorage.getItem("userFullName") || sessionStorage.getItem("username") || "Admin",
        role: sessionStorage.getItem("userRole") || "admin",
        activity: next ? `Put On Hold${reason?.trim() ? `: ${reason.trim()}` : ""}` : `Taken off hold (continues at ${serviceData.status})`,
      });
      toast({ title: next ? "Ticket is On Hold" : "Ticket resumed", description: next ? "Tracking page now shows On Hold." : `Continues at ${serviceData.status}.` });
      if (next) void notifyHoldOrRto(serviceData, "On Hold", reason?.trim() || "", sessionStorage.getItem("userFullName") || "Admin");
    } catch (e: any) {
      toast({ title: "Could not update On Hold", description: e?.message, variant: "destructive" });
    } finally {
      setIsTogglingOnHold(false);
    }
  };

  const handleToggleAutoApprove = async (next: boolean) => {
    if (!serviceData?.serviceId || isTogglingAutoApprove) return;

    if (
      !next &&
      serviceData.status &&
      serviceData.status !== "Pending Diagnosis" &&
      serviceData.status !== "Confirmed Diagnosis"
    ) {
      const confirmed = window.confirm(
        "This ticket is already past diagnosis. Turning pre-approval off means the client will need to approve the diagnosis again on the tracking page. Continue?",
      );
      if (!confirmed) return;
    }

    setIsTogglingAutoApprove(true);
    try {
      const { error } = await supabase
        .from("services")
        .update({
          auto_approve_diagnosis: next,
          ...(next ? {} : { client_approved_at: null }),
          last_updated: new Date().toISOString(),
        } as any)
        .eq("service_id", serviceData.serviceId);
      if (error) throw new Error(error.message);

      setServiceData((prev: any) => (prev ? { ...prev, autoApproveDiagnosis: next } : prev));
      if (!next && updateStatus === "Proceed Repair" && serviceData.status === "Confirmed Diagnosis") {
        setUpdateStatus("Waiting to Proceed");
      }

      await logActivity({
        serviceId: serviceData.serviceId,
        username: sessionStorage.getItem("userFullName") || sessionStorage.getItem("username") || "Admin",
        role: sessionStorage.getItem("userRole") || "admin",
        activity: next
          ? "Diagnosis pre-approval enabled (client approval skipped)"
          : "Diagnosis pre-approval disabled (client approval required)",
      });

      toast({
        title: next ? "Pre-approval enabled" : "Approval required",
        description: next
          ? "This ticket skips the client approval stage."
          : "The client must approve the diagnosis on the tracking page.",
      });
    } catch (e) {
      toast({
        title: "Update failed",
        description: e instanceof Error ? e.message : "Could not change the approval setting.",
        variant: "destructive",
      });
    } finally {
      setIsTogglingAutoApprove(false);
    }
  };

  /** Waiting for Parts pauses the repair (and the turnaround clock). */
  const handleToggleWaitingForParts = async (next: boolean) => {
    if (!serviceData?.serviceId || isTogglingWaitingParts) return;
    setIsTogglingWaitingParts(true);
    try {
      const { error } = await supabase
        .from("services")
        .update({ waiting_for_parts: next, last_updated: new Date().toISOString() } as any)
        .eq("service_id", serviceData.serviceId);
      if (error) throw new Error(error.message);

      setServiceData((prev: any) => (prev ? { ...prev, waitingForParts: next } : prev));

      await logActivity({
        serviceId: serviceData.serviceId,
        username: sessionStorage.getItem("userFullName") || sessionStorage.getItem("username") || "Admin",
        role: sessionStorage.getItem("userRole") || "admin",
        activity: next ? "Waiting for Parts turned on" : "Waiting for Parts turned off",
      });

      toast({
        title: next ? "Waiting for Parts" : "Waiting for Parts cleared",
        description: next
          ? "The repair is paused while parts are being procured. Turnaround time stops counting."
          : "The repair resumes and turnaround time counts again.",
      });
    } catch (e) {
      toast({
        title: "Update failed",
        description: e instanceof Error ? e.message : "Could not change the Waiting for Parts setting.",
        variant: "destructive",
      });
    } finally {
      setIsTogglingWaitingParts(false);
    }
  };

  /**
   * Rush flag: persists the 10% rush fee and keeps the "Rush Fee" pricing
   * option ticked so the surcharge lands in the final cost right away.
   */
  const handleToggleRush = async (next: boolean) => {
    if (!serviceData?.serviceId || isTogglingRush) return;
    setIsTogglingRush(true);
    try {
      const { error } = await supabase
        .from("services")
        .update({ rush_fee: next, last_updated: new Date().toISOString() } as any)
        .eq("service_id", serviceData.serviceId);
      if (error) throw new Error(error.message);
      setServiceData((prev: any) => (prev ? { ...prev, rushFee: next } : prev));
      setRushFee(next);
      setFinalCost(calcFinal(sanitizeNumber(updateServiceCost), discountAmount, vatRequested, next));
      await logActivity({
        serviceId: serviceData.serviceId,
        username: sessionStorage.getItem("userFullName") || sessionStorage.getItem("username") || "Admin",
        role: sessionStorage.getItem("userRole") || "admin",
        activity: next ? "Rush turned on (10% rush fee)" : "Rush turned off",
      });
      toast({
        title: next ? "Rush turned on" : "Rush turned off",
        description: next
          ? "A 10% rush fee is now included in the total cost."
          : "The 10% rush fee was removed from the total cost.",
      });
    } catch (e) {
      toast({
        title: "Update failed",
        description: e instanceof Error ? e.message : "Could not change the Rush flag.",
        variant: "destructive",
      });
    } finally {
      setIsTogglingRush(false);
    }
  };

  /** Writes the Released flag directly (used when clearing it, or after a release). */
  const setReleasedFlag = async (next: boolean) => {
    if (!serviceData?.serviceId || isTogglingReleased) return;
    setIsTogglingReleased(true);
    try {
      const releasedAt = next ? new Date().toISOString() : null;
      const { error } = await supabase
        .from("services")
        .update({ is_released: next, released_at: releasedAt, last_updated: new Date().toISOString() } as any)
        .eq("service_id", serviceData.serviceId);
      if (error) throw new Error(error.message);
      setServiceData((prev: any) => (prev ? { ...prev, isReleased: next, releasedAt: releasedAt || "" } : prev));
      await logActivity({
        serviceId: serviceData.serviceId,
        username: sessionStorage.getItem("userFullName") || sessionStorage.getItem("username") || "Admin",
        role: sessionStorage.getItem("userRole") || "admin",
        activity: next ? "Marked as Released" : "Released flag removed",
      });
      toast({ title: next ? "Marked as Released" : "Released flag removed" });
    } catch (e) {
      toast({
        title: "Update failed",
        description: e instanceof Error ? e.message : "Could not change the Released flag.",
        variant: "destructive",
      });
    } finally {
      setIsTogglingReleased(false);
    }
  };

  /**
   * Switching Released on opens the release confirmation here on the page so the
   * custody details are captured; switching it off just clears the flag.
   */
  const handleToggleReleased = (next: boolean) => {
    if (next) {
      // Always open the release modal when turning Released on — even if the
      // flag was already set (e.g. backfilled) but no release record exists.
      setReleaseModalOpen(true);
      return;
    }
    void setReleasedFlag(false);
  };



  /**
   * The Rush priority option was retired — rush is now driven only by the Rush
   * toggle, so there is no longer a priority-based auto-switch here.
   */


  const handleViewPDF = async () => {
    const signed = serviceData?.serviceId ? await getServicePdfSignedUrl(serviceData.serviceId, "intake") : null;
    const url = signed || (serviceData?.pdfUrl ? normalizeGoogleDrivePdfUrl(serviceData.pdfUrl, "preview") : null);
    if (!url) {
      toast({ title: "No PDF Available", description: "PDF not found in storage", variant: "destructive" });
      return;
    }
    setPdfModalUrl(url);
    setPdfModalFilename(
      servicePdfDownloadName("intake", {
        serviceDate: serviceData?.dateReceived,
        clientName: serviceData?.clientName,
        serviceId: serviceData?.serviceId,
      }),
    );
    setPdfModalTitle("Client Intake Form");
    setPdfModalOpen(true);
  };

  const autoLoadedRef = useRef<string | null>(null);

  useEffect(() => {
    // Preload PDF assets for faster generation
    preloadPdfAssets();
  }, []);

  // Handle serviceId from URL params (from Service Tracker redirect)
  useEffect(() => {
    const urlServiceId = searchParams.get("serviceId");
    if (urlServiceId && autoLoadedRef.current !== urlServiceId) {
      autoLoadedRef.current = urlServiceId;
      setServiceId(urlServiceId);
      // Auto-search after setting the service ID
      const autoSearch = async () => {
        setIsLoading(true);
        try {
          let sheetData: any = {};
          let foundFromSheets = false;
          try {
            const response = await fetch(`${DATA_BRIDGE_URL}?action=searchService&serviceId=${urlServiceId}`);
            const data = await response.json();
            if (data.status === "found") {
              sheetData = data.data || {};
              foundFromSheets = true;
            }
          } catch {}

          const merged = await mergeWithSupabase(urlServiceId, sheetData);
          if (!foundFromSheets && (!merged || !merged.serviceId)) {
            toast({ title: "Not Found", description: "No service found with the provided ID", variant: "destructive" });
            return;
          }
          setServiceData(merged);
          if (merged?.serviceId) setServiceId(merged.serviceId);
          setUpdateStatus(merged.status || "");
          setUpdateAdminRep(merged.adminRep || "");
          setUpdateTechnician(merged.technician || "");
          setUpdateClientType(merged.clientType || "");
          setUpdatePriority(merged.priority || "");
          setUpdateChiefComplaint(merged.chiefComplaint || "");
          {
            const seg = diagnosisFieldsFromRecord(merged);
            setUpdateAIDiagnosis(seg.diagnosis);
            setUpdateDiagBreakdown(seg.breakdownText);
            setUpdateDiagBreakdown(seg.breakdownText);
            setUpdateDiagWarranty(seg.warranty);
            setUpdateDiagOtherNotes(seg.otherNotes);
            setUpdateDiagSummary(seg.summary);
          }
          setInterimNeeded(!!(merged as any).interimNeeded);
          setInterim({
            findings: (merged as any).interimDiagnosis || "",
            report: (merged as any).aiInterimReport || "",
            breakdown: (merged as any).interimBreakdownText || "",
            warranty: (merged as any).interimWarranty || "",
            summary: (merged as any).interimSummary || "",
          });

          setUpdateServices(merged.service || "");
          setUpdateServiceCost(merged.serviceCost || "");
          // Only replace the lines when the record actually carries a breakdown.
          // An incomplete/early payload used to wipe them, so the saved lines
          // looked deleted until another reload.
          {
            const incoming = normalizeQuotedBreakdown(merged.quotedBreakdown);
            if (incoming.length) setQuotedLines(incoming);
            else if (!Array.isArray((merged as any).quotedBreakdown)) {
              /* keep whatever is already on screen */
            } else setQuotedLines([]);
          }
          setUpdateTimeFrame(merged.timeFrame || "");
          setUpdateRepairTimeFrame(merged.repairTimeFrame || "");
          setUpdateTargetDate(parseDateMMDDYYYY(merged.targetDate));
          setUpdateAdminNotes(merged.adminNotes || "");
          setUpdateAdminNotesInternal(merged.adminNotesInternal || "");
          setUpdateTechDiagnosis(merged.technicianDiagnosis || "");
          setUpdateDeviceType(merged.deviceType || "");
          const deviceType = merged.deviceType || "";
          if (deviceType && !(DEVICE_TYPES as readonly string[]).includes(deviceType)) {
            setOriginalCustomDeviceType(deviceType);
          } else {
            setOriginalCustomDeviceType("");
          }
          setRawDiagnosis(merged.technicianDiagnosis || "");
          setTechnicianReport(merged.technicianReport || "");
          setUpdateServiceReport(merged.aiReport || "");
          setIsEditingServiceReport(false);

          const serviceCostNum = sanitizeNumber(String(merged.serviceCost ?? "0"));
          const savedDiscountNum = sanitizeNumber(String(merged.discount ?? "0"));
          const savedFinalCost = sanitizeNumber(String(merged.finalCost ?? "0"));
          const savedVat = !!(merged as any).vatRequested;
          setVatRequested(savedVat);
          const savedRush = !!(merged as any).rushFee;
          setRushFee(savedRush);
          setDiscountAmount(savedDiscountNum);
          setDiscountValue(savedDiscountNum > 0 ? savedDiscountNum.toString() : "");
          setDiscountType("amount");
          if (savedFinalCost > 0) {
            setFinalCost(savedFinalCost);
          } else {
            setFinalCost(calcFinal(serviceCostNum, savedDiscountNum, savedVat, savedRush));
          }
          announceServiceLoad(urlServiceId, "/manage-client", () =>
            toast({ title: "Service Loaded", description: `Service ${urlServiceId} loaded successfully` }),
          );
          // Pre-Order intakes arrive with a payment window request (open once).
          if (searchParams.get("pos") === "1") {
            setPaymentPresetType(searchParams.get("posType") || "Down Payment");
            setPaymentPresetAmount(searchParams.get("posAmount") || "");
            setPaymentPrepayment(true);
            setPaymentModalOpen(true);
            const next = new URLSearchParams(searchParams);
            next.delete("pos");
            next.delete("posType");
            next.delete("posAmount");
            setSearchParams(next, { replace: true });
          }
        } catch {
          // Error auto-searching service
        } finally {
          setIsLoading(false);
        }
      };
      autoSearch();
    }
  }, [searchParams]);

  useEffect(() => {
    if (pendingSearchId && serviceId === pendingSearchId) {
      setPendingSearchId(null);
      handleSearch();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingSearchId, serviceId]);

  // Overdue target-date review — only for tickets flagged when they resumed
  // from a no-fault pause (Waiting to Proceed / Waiting for Parts / Pre-Order)
  // while already past their target date. Plain overdue tickets never prompt.
  useEffect(() => {
    const sid: string = serviceData?.serviceId || "";
    if (!sid) return;
    if (targetReviewShownFor.current === sid) return;
    const role = (sessionStorage.getItem("userRole") || "").trim().toLowerCase();
    if (role !== "admin" && role !== "management") return;
    if (!(serviceData as any)?.targetReviewPending) return;
    if (!isTimeTrackedStatus(serviceData?.status)) return;
    const target = parseDateMMDDYYYY(serviceData?.targetDate);
    if (!target) return;
    const today = getManilaDate();
    today.setHours(0, 0, 0, 0);
    const t = new Date(target);
    t.setHours(0, 0, 0, 0);
    if (t >= today) return;
    // The workbench keeps several pages mounted — only one may pop the dialog.
    const guardKey = `targetReviewShown:${sid}`;
    try {
      if (sessionStorage.getItem(guardKey)) return;
      sessionStorage.setItem(guardKey, "1");
    } catch { /* sessionStorage unavailable — ref guard still applies */ }
    targetReviewShownFor.current = sid;
    // Never stack this on top of the page's other dialogs.
    setPartsModalOpen(false);
    setRtoModalOpen(false);
    setReleaseModalOpen(false);
    setPaymentModalOpen(false);
    setTargetReviewDate(target);
    setTargetReviewOpen(true);
  }, [serviceData?.serviceId, serviceData?.status, serviceData?.targetDate, (serviceData as any)?.targetReviewPending]);

  const clearTargetReviewFlag = async (sid: string) => {
    try {
      await supabase
        .from("services")
        .update({ target_review_pending: false, last_updated: new Date().toISOString() } as any)
        .eq("service_id", sid);
      setServiceData((prev: any) => (prev ? { ...prev, targetReviewPending: false } : prev));
    } catch { /* flag clear is best-effort */ }
  };

  const saveReviewedTargetDate = async () => {
    const sid: string = serviceData?.serviceId || "";
    if (!sid || !targetReviewDate || savingTargetReview) return;
    setSavingTargetReview(true);
    try {
      const { error } = await supabase
        .from("services")
        .update({
          target_date: format(targetReviewDate, "yyyy-MM-dd"),
          target_review_pending: false,
          last_updated: new Date().toISOString(),
        } as any)
        .eq("service_id", sid);
      if (error) throw new Error(error.message);
      const prevTarget = serviceData?.targetDate || "";
      const newTarget = format(targetReviewDate, "MM-dd-yyyy");
      setUpdateTargetDate(targetReviewDate);
      setServiceData((prev: any) => (prev ? { ...prev, targetDate: newTarget, targetReviewPending: false } : prev));
      logTicketActivity(sid, "Target date adjusted (overdue review)", {
        "Target date": { from: prevTarget || "(none)", to: newTarget },
      });
      toast({ title: "Target date updated", description: `New target: ${displayDate(newTarget, "MMM dd, yyyy")}` });
      setTargetReviewOpen(false);
    } catch (e) {
      toast({
        title: "Update failed",
        description: e instanceof Error ? e.message : "Could not update the target date.",
        variant: "destructive",
      });
    } finally {
      setSavingTargetReview(false);
    }
  };

  const handleSearch = async () => {
    if (!serviceId) {
      toast({
        title: "Service ID Required",
        description: "Please enter a service ID",
        variant: "destructive",
      });
      return;
    }

    setIsLoading(true);
    try {
      let sheetData: any = {};
      let foundFromSheets = false;
      try {
        const response = await fetch(`${DATA_BRIDGE_URL}?action=searchService&serviceId=${serviceId}`);
        const data = await response.json();
        if (data.status === "found") {
          sheetData = data.data || {};
          foundFromSheets = true;
        }
      } catch {}

      const merged = await mergeWithSupabase(serviceId, sheetData);
      if (!foundFromSheets && (!merged || !merged.serviceId)) {
        toast({
          title: "Not Found",
          description: "No service found with the provided details",
          variant: "destructive",
        });
        setServiceData(null);
        return;
      }
      setServiceData(merged);
      if (merged?.serviceId) setServiceId(merged.serviceId);
      setUpdateStatus(merged.status || "");
      setUpdateAdminRep(merged.adminRep || "");
      setUpdateTechnician(merged.technician || "");
      setUpdateClientType(merged.clientType || "");
      setUpdatePriority(merged.priority || "");
      setUpdateChiefComplaint(merged.chiefComplaint || "");
      {
        const seg = diagnosisFieldsFromRecord(merged);
        setUpdateAIDiagnosis(seg.diagnosis);
        setUpdateDiagBreakdown(seg.breakdownText);
        setUpdateDiagWarranty(seg.warranty);
        setUpdateDiagOtherNotes(seg.otherNotes);
        setUpdateDiagSummary(seg.summary);
      }
      setInterimNeeded(!!(merged as any).interimNeeded);
      setInterim({
        findings: (merged as any).interimDiagnosis || "",
        report: (merged as any).aiInterimReport || "",
        breakdown: (merged as any).interimBreakdownText || "",
        warranty: (merged as any).interimWarranty || "",
        summary: (merged as any).interimSummary || "",
      });

      setUpdateServices(merged.service || "");
      setUpdateServiceCost(merged.serviceCost || "");
      // Seed the client-facing breakdown editor for this ticket. Without this the
      // search path left the panel blank even though lines were saved.
      {
        const incoming = normalizeQuotedBreakdown(merged.quotedBreakdown);
        if (incoming.length) setQuotedLines(incoming);
        else if (Array.isArray((merged as any).quotedBreakdown)) setQuotedLines([]);
      }
      setUpdateTimeFrame(merged.timeFrame || "");
      setUpdateRepairTimeFrame(merged.repairTimeFrame || "");
      setUpdateTargetDate(parseDateMMDDYYYY(merged.targetDate));
      setUpdateAdminNotes(merged.adminNotes || "");
      setUpdateAdminNotesInternal(merged.adminNotesInternal || "");
      setUpdateTechDiagnosis(merged.technicianDiagnosis || "");
      setUpdateDeviceType(merged.deviceType || "");
      const deviceType = merged.deviceType || "";
      if (deviceType && !(DEVICE_TYPES as readonly string[]).includes(deviceType)) {
        setOriginalCustomDeviceType(deviceType);
      } else {
        setOriginalCustomDeviceType("");
      }
      setRawDiagnosis(merged.technicianDiagnosis || "");
      setTechnicianReport(merged.technicianReport || "");
      setUpdateServiceReport(merged.aiReport || "");
      setIsEditingServiceReport(false);

      const serviceCostNum = sanitizeNumber(String(merged.serviceCost ?? "0"));
      const savedDiscountNum = sanitizeNumber(String(merged.discount ?? "0"));
      const savedFinalCost = sanitizeNumber(String(merged.finalCost ?? "0"));
      const savedVat = !!(merged as any).vatRequested;
      setVatRequested(savedVat);
      const savedRush = !!(merged as any).rushFee;
      setRushFee(savedRush);
      setDiscountAmount(savedDiscountNum);
      setDiscountValue(savedDiscountNum > 0 ? savedDiscountNum.toString() : "");
      setDiscountType("amount");
      if (savedFinalCost > 0) {
        setFinalCost(savedFinalCost);
      } else {
        setFinalCost(calcFinal(serviceCostNum, savedDiscountNum, savedVat, savedRush));
      }
    } catch (error) {
      toast({ title: "Error", description: "Failed to fetch service data", variant: "destructive" });
    } finally {
      setIsLoading(false);
    }
  };

  /** The ticket actually loaded in the form — the only id writes may target. */
  const activeServiceId: string = serviceData?.serviceId || "";

  /**
   * Guards every write / AI call so a stale Service ID in the search box can
   * never send one ticket's content to another ticket.
   */
  const requireLoadedTicket = (): string | null => {
    const typed = (serviceId || "").trim().toUpperCase();
    if (!activeServiceId) {
      toast({
        title: "Load the ticket first",
        description: "Search for a Service ID before continuing.",
        variant: "destructive",
      });
      return null;
    }
    if (typed && typed !== activeServiceId.trim().toUpperCase()) {
      toast({
        title: "Load the ticket first",
        description: `The Service ID box says ${typed} but ${activeServiceId} is loaded. Search again to load ${typed}.`,
        variant: "destructive",
      });
      return null;
    }
    return activeServiceId;
  };

  /** Off-path / terminal statuses skip the client-approval guards. */
  const isOffPathStatus = (status?: string): boolean =>
    /^RTO/i.test((status || "").trim()) ||
    ["Cancelled", "On Hold", "Pending Diagnosis"].includes((status || "").trim());

  // ---- Live ticket watch: detect updates made elsewhere -------------------
  const isTabActive = useIsTabActive();
  const loadedServiceId = serviceData?.serviceId || null;
  const {
    change: remoteChange,
    isLive,
    dismiss: dismissRemoteChange,
    syncBaseline,
  } = useServiceLiveWatch(loadedServiceId, isTabActive);
  const [isReloadingTicket, setIsReloadingTicket] = useState(false);

  /** True when the form holds edits that a silent refresh would discard. */
  const isFormDirty = (() => {
    if (!serviceData) return false;
    if (isEditingDetails || isEditingServiceReport) return true;
    const pairs: Array<[any, any]> = [
      [updateStatus, serviceData.status || ""],
      [updateAdminRep, serviceData.adminRep || ""],
      [updateTechnician, serviceData.technician || ""],
      [updateClientType, serviceData.clientType || ""],
      [updatePriority, serviceData.priority || ""],
      [updateChiefComplaint, serviceData.chiefComplaint || ""],
      [updateAIDiagnosis, serviceData.aiDiagnosis || ""],
      [updateDiagBreakdown, (serviceData as any).diagnosisBreakdownText || ""],
      [updateDiagWarranty, (serviceData as any).diagnosisWarranty || ""],
      [updateDiagOtherNotes, (serviceData as any).diagnosisOtherNotes || ""],
      [updateDiagSummary, (serviceData as any).diagnosisSummary || ""],
      [interimNeeded ? "1" : "", (serviceData as any).interimNeeded ? "1" : ""],
      [interim.findings, (serviceData as any).interimDiagnosis || ""],
      [interim.report, (serviceData as any).aiInterimReport || ""],
      [interim.breakdown, (serviceData as any).interimBreakdownText || ""],
      [interim.warranty, (serviceData as any).interimWarranty || ""],
      [interim.summary, (serviceData as any).interimSummary || ""],

      [updateServices, serviceData.service || ""],
      [String(updateServiceCost ?? ""), String(serviceData.serviceCost ?? "")],
      [updateTimeFrame, serviceData.timeFrame || ""],
      [updateRepairTimeFrame, (serviceData as any).repairTimeFrame || ""],
      [updateAdminNotes, serviceData.adminNotes || ""],
      [updateAdminNotesInternal, serviceData.adminNotesInternal || ""],
      [updateTechDiagnosis, serviceData.technicianDiagnosis || ""],
      [technicianReport, serviceData.technicianReport || ""],
      [updateServiceReport, serviceData.aiReport || ""],
    ];
    return pairs.some(([a, b]) => String(a ?? "") !== String(b ?? ""));
  })();

  const reloadTicket = async () => {
    if (!loadedServiceId) return;
    setIsReloadingTicket(true);
    try {
      await handleSearch();
      await syncBaseline();
    } finally {
      setIsReloadingTicket(false);
    }
  };

  // Clean form + remote change -> refresh silently. Dirty form -> show banner.
  useEffect(() => {
    if (!remoteChange || !loadedServiceId || isFormDirty || isReloadingTicket) return;
    (async () => {
      setIsReloadingTicket(true);
      try {
        await handleSearch();
        await syncBaseline();
        toast({
          title: "Ticket refreshed",
          description: remoteChange.newStatus
            ? `Status is now ${remoteChange.newStatus}.`
            : `Updated: ${remoteChange.changedFields.join(", ")}.`,
        });
      } finally {
        setIsReloadingTicket(false);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [remoteChange]);

  // Fallback: if Sheets didn't return a quotationPdfUrl but Supabase Storage
  // already has a generated quotation for this service, mark it so the button
  // shows "Update Form" instead of "Generate PDF".
  useEffect(() => {
    let cancelled = false;
    const sid = serviceData?.serviceId;
    if (!sid || serviceData?.quotationPdfUrl) return;
    (async () => {
      const url = await getServicePdfSignedUrl(sid, "quotation");
      if (!cancelled && url) {
        setServiceData((prev: any) => (prev && prev.serviceId === sid ? { ...prev, quotationPdfUrl: url } : prev));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [serviceData?.serviceId, serviceData?.quotationPdfUrl]);

  // Keep the stored quotation form in sync with the client's approval: when a
  // client approves (or re-approves) part of the breakdown, the PDF is rebuilt
  // from the approved lines and their chosen options.
  const syncedQuotationRef = useRef<string>("");
  useEffect(() => {
    const sid = serviceData?.serviceId;
    if (!sid || syncedQuotationRef.current === sid) return;
    syncedQuotationRef.current = sid;
    (async () => {
      const { regenerated } = await syncApprovedQuotation(sid);
      if (!regenerated) return;
      const url = await getServicePdfSignedUrl(sid, "quotation");
      setServiceData((prev: any) =>
        prev && prev.serviceId === sid
          ? { ...prev, quotationPdfUrl: url || prev.quotationPdfUrl || "generated" }
          : prev,
      );
      toast({
        title: "Quotation updated",
        description: "The quotation form now reflects the approved services.",
      });
    })().catch(() => {});
  }, [serviceData?.serviceId]);

  // Fallback: resolve the intake PDF from Supabase Storage when Sheets
  // didn't return a pdfUrl, so the "View PDF" button is enabled.
  useEffect(() => {
    let cancelled = false;
    const sid = serviceData?.serviceId;
    if (!sid || serviceData?.pdfUrl) return;
    (async () => {
      const url = await getServicePdfSignedUrl(sid, "intake");
      if (!cancelled && url) {
        setServiceData((prev: any) => (prev && prev.serviceId === sid ? { ...prev, pdfUrl: url } : prev));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [serviceData?.serviceId, serviceData?.pdfUrl]);

  const handleFormatWithAI = async () => {
    if (!rawDiagnosis?.trim()) {
      toast({
        title: "No Raw Diagnosis",
        description: "No raw diagnosis data found from the technician (Column AE)",
        variant: "destructive",
      });
      return;
    }

    const aiSid = requireLoadedTicket();
    if (!aiSid) return;
    setIsFormattingAI(true);
    try {
      const sections = await formatDiagnosisSections({
        rawDiagnosis,
        customerName: serviceData?.clientName || "",
        deviceType: serviceData?.deviceType || "",
        model: serviceData?.device || "",
        serviceId: aiSid,
      });
      const formattedDiagnosis = sections.diagnosis;

      if (formattedDiagnosis) {
        setUpdateAIDiagnosis(sections.diagnosis);
        setUpdateDiagBreakdown(sections.breakdownText);
        setUpdateDiagWarranty(sections.warranty);
        setUpdateDiagSummary(sections.summary);
        logAiFormatActivity(aiSid, "diagnosis", {
          source: "/manage-client",
          before: rawDiagnosis,
          after: formattedDiagnosis,
        });

        await notifyAiDiagnosisGenerated({
          serviceId: aiSid,
          clientName: serviceData?.clientName || "Client",
          technician: serviceData?.technician || "",
          adminRep: serviceData?.adminRep || "",
        });

        toast({
          title: "AI Formatting Complete",
          description: "⚠️ Please double-check and proofread the generated diagnosis before approving.",
        });
      } else {
        throw new Error(AI_ERROR_MESSAGE);
      }
    } catch (error: any) {
      // Error formatting diagnosis
      toast({
        title: "Error",
        description: AI_ERROR_MESSAGE,
        variant: "destructive",
      });
    } finally {
      setIsFormattingAI(false);
    }
  };

  const handleFormatReportWithAI = async () => {
    if (!technicianReport?.trim()) {
      toast({
        title: "No Technician Report",
        description: "No technician report data found (Column BA)",
        variant: "destructive",
      });
      return;
    }

    const aiReportSid = requireLoadedTicket();
    if (!aiReportSid) return;
    setIsFormattingReport(true);
    try {
      const formattedReport = await formatReportWithAI({
        technicianReport,
        customerName: serviceData?.clientName || "",
        deviceType: serviceData?.deviceType || "",
        model: serviceData?.device || "",
        serviceId: aiReportSid,
        finalCost: serviceData?.finalCost || updateServiceCost || serviceData?.serviceCost || "0",
      });

      if (formattedReport) {
        setUpdateServiceReport(formattedReport);
        setIsEditingServiceReport(false);
        logAiFormatActivity(aiReportSid, "report", {
          source: "/manage-client",
          before: technicianReport,
          after: formattedReport,
        });

        // Notify the acting staff member plus assigned admins and technicians.
        await notifyAiOutputGenerated(
          {
            serviceId: aiReportSid,
            clientName: serviceData?.clientName || "Client",
            technician: serviceData?.technician || "",
            adminRep: serviceData?.adminRep || "",
          },
          "report",
        );

        toast({
          title: "AI Formatting Complete",
          description: "⚠️ Please double-check and proofread the generated report before approving.",
        });
      } else {
        throw new Error(AI_ERROR_MESSAGE);
      }
    } catch (error: any) {
      // Error formatting service report
      toast({
        title: "Error",
        description: AI_ERROR_MESSAGE,
        variant: "destructive",
      });
    } finally {
      setIsFormattingReport(false);
    }
  };

  const formStatus = updateStatus;
  const handleUpdate = async () => {
    if (!serviceData) return;

    // Prevent multiple simultaneous updates
    if (isUpdatingClientInfo) return;

    const sid = requireLoadedTicket();
    if (!sid) return;

    // Stale-page guard: never write an old status back over a newer one.
    const { data: liveRow } = await supabase
      .from("services")
      .select("status")
      .eq("service_id", sid)
      .maybeSingle();
    const liveStatus = (liveRow as any)?.status as string | undefined;
    const statusTouched = formStatus !== serviceData.status;
    if (liveStatus && liveStatus !== serviceData.status && statusTouched && formStatus !== liveStatus) {
      toast({
        title: "Ticket was updated by someone else",
        description: `Status is now "${liveStatus}". Reload the ticket before changing the status.`,
        variant: "destructive",
      });
      return;
    }
    const updateStatus = liveStatus && !statusTouched ? liveStatus : formStatus;

    // Terminal / off-path moves (RTO, Cancelled, On Hold, back to Pending
    // Diagnosis) must always be possible, so they bypass the client-approval
    // guards below.
    const offPathMove = isOffPathStatus(updateStatus) && updateStatus !== serviceData.status;
    const isRtoMove =
      (/^RTO/i.test(updateStatus || "") ||
        /^cancelled$/i.test((updateStatus || "").trim()) ||
        /^on hold$/i.test((updateStatus || "").trim())) &&
      updateStatus !== serviceData.status;

    // RTO / Cancelled / On Hold always need a reason the client can read on /track.
    if (isRtoMove && !rtoConfirmRef.current) {
      setRtoOnHold(DEFAULT_RTO_ON_HOLD);
      setRtoReasonInput((serviceData as any).rtoReason || "");
      setRtoModalOpen(true);
      return;
    }
    rtoConfirmRef.current = false;

    // Closed tickets (RTO / Cancelled / Completed) never wait for parts.
    const closedStatusMove =
      /^rto/i.test((updateStatus || "").trim()) ||
      /^cancelled$/i.test((updateStatus || "").trim()) ||
      /^completed$/i.test((updateStatus || "").trim());

    // Moving into active repair / done-repair means the parts arrived — ask
    // before leaving the Waiting for Parts flag on.
    const partsActiveMove =
      updateStatus !== serviceData.status &&
      (/^ongoing service/i.test(updateStatus || "") || /^done repair/i.test(updateStatus || ""));
    if (partsActiveMove && (serviceData as any).waitingForParts && !partsConfirmRef.current) {
      setPartsModalOpen(true);
      return;
    }
    const clearWaitingParts = clearPartsRef.current || closedStatusMove;
    partsConfirmRef.current = false;
    clearPartsRef.current = false;

    if (offPathMove && updateStatus === "Cancelled") {
      const proceed = window.confirm(
        `Set ${sid} to ${updateStatus}?\n\nThis takes the ticket off the repair workflow. Continue?`,
      );
      if (!proceed) return;
    }

    // Guard: fields can be saved freely while on Confirmed Diagnosis, but the
    // ticket cannot move forward until the Service Quotation Form exists.
    // Moving back to Pending Diagnosis is always allowed (re-diagnosis).
    if (
      !offPathMove &&
      serviceData.status === "Confirmed Diagnosis" &&
      updateStatus &&
      updateStatus !== "Confirmed Diagnosis" &&
      updateStatus !== "Pending Diagnosis" &&
      !serviceData.quotationPdfUrl
    ) {
      toast({
        title: `${companyTicket ? "Company" : "Service"} Quotation Form Required`,
        description:
          `Save your service cost and diagnosis first, generate the ${companyTicket ? "Company" : "Service"} Quotation Form, then change the status.`,
        variant: "destructive",
      });
      return;
    }

    // Every ticked quotation line must carry a real amount (and a chosen option
    // when it has variants) before the client can be asked to approve it.
    if (quotedLines.length && !offPathMove) {
      const check = validateQuotedLines(quotedLines, { requireLock: true });

      if (!check.ok) {
        setQuotedProblems(check.problems);
        toast({
          title: "Service Breakdown needs attention",
          description: check.message || "Please review the highlighted service lines.",
          variant: "destructive",
        });
        return;
      }
      setQuotedProblems({});
    }

    // Clients approve the saved Service Breakdown on /track, so the ticket
    // cannot leave the diagnosis stage until priced lines exist and are saved.
    const breakdownRequired =
      !!updateStatus &&
      updateStatus !== serviceData.status &&
      updateStatus !== "Pending Diagnosis" &&
      updateStatus !== "Confirmed Diagnosis";
    if (!offPathMove && breakdownRequired && quotedLines.length === 0) {
      setBreakdownMissing(true);
      toast({
        title: "Service Breakdown required",
        description:
          "Fill in the Service Breakdown (click Approve on the AI Diagnosis to pull the lines in, or add them manually) and save it before changing the status.",
        variant: "destructive",
      });
      return;
    }
    setBreakdownMissing(false);

    setIsUpdatingClientInfo(true);
    try {
      const formData = new FormData();
      formData.append("action", "updateService");
      formData.append("serviceId", sid);
      formData.append("deviceType", updateDeviceType);
      formData.append("Device Type", updateDeviceType);
      formData.append("status", updateStatus);
      formData.append("adminRep", updateAdminRep);
      formData.append("Admin Representative", updateAdminRep);
      formData.append("technician", updateTechnician);

      // Get ALL technicians' departments (keep duplicates so each technician's department is visible)
      const techNames = updateTechnician.split(", ").filter(Boolean);
      const techDept = techNames
        .map((name) => technicians.find((t) => t.name === name)?.department)
        .filter(Boolean)
        .join(", ");
      formData.append("technicianDepartment", techDept);
      formData.append("department", techDept);
      formData.append("Technician Department", techDept);
      formData.append("clientType", updateClientType);
      formData.append("priority", updatePriority);
      formData.append("chiefComplaint", updateChiefComplaint);

      formData.append("aiDiagnosis", updateAIDiagnosis);
      formData.append("aiReport", updateServiceReport);
      formData.append("services", updateServices);
      formData.append("serviceCost", updateServiceCost);
      formData.append("discount", discountAmount.toString());
      formData.append("vat", calcVat(sanitizeNumber(updateServiceCost), discountAmount, vatRequested).toFixed(2));
      formData.append("finalCost", finalCost.toString());
      formData.append("targetDate", updateTargetDate ? format(updateTargetDate, "MM-dd-yyyy") : "");
      formData.append("adminNotes", updateAdminNotes);
      formData.append("adminNotesInternal", updateAdminNotesInternal);
      formData.append("Serial", serviceData.serialNumber || "");
      formData.append("Client Name", serviceData.clientName || "");
      formData.append("Device Type", updateDeviceType || "");

      // A service line added beyond what the client already had/approved must
      // re-open approval — pre-approval cannot cover the new work.
      const approvedNames = ((serviceData?.approvedServices ?? []) as string[]).map((s) =>
        String(s)
          .trim()
          .toLowerCase()
          .replace(/\s*\([^)]*\)\s*$/, ""),
      );
      const savedNames = normalizeQuotedBreakdown((serviceData as any)?.quotedBreakdown).map((l) =>
        l.name.trim().toLowerCase(),
      );
      const additionalLines = quotedLines.filter((l) => {
        const n = l.name.trim().toLowerCase();
        return n && !approvedNames.includes(n) && !savedNames.includes(n);
      });
      // Lines currently in the editor, for detecting replaced/removed services.
      const currentNames = quotedLines.map((l) => l.name.trim().toLowerCase()).filter(Boolean);
      // Approved services that are no longer part of the ticket (replaced).
      const rawApproved = ((serviceData?.approvedServices ?? []) as string[]).filter(Boolean);
      const stillApproved = rawApproved.filter((s) =>
        currentNames.includes(
          String(s)
            .trim()
            .toLowerCase()
            .replace(/\s*\([^)]*\)\s*$/, ""),
        ),
      );
      const removedApproved = rawApproved.filter((s) => !stillApproved.includes(s));
      // Any prior approval state counts as a baseline: an explicit client
      // approval, a locked approval, or the pre-approve toggle being on.
      const hadApprovalBaseline =
        approvedNames.length > 0 ||
        savedNames.length > 0 ||
        !!(serviceData as any)?.approvalLocked ||
        !!(serviceData as any)?.clientApprovedAt;
      const reopenApproval = (additionalLines.length > 0 || removedApproved.length > 0) && hadApprovalBaseline;
      const disableAutoApprove = reopenApproval && !!(serviceData as any)?.autoApproveDiagnosis;
      // Recompute what is still pending once stale approvals are pruned.
      const prunedPending = reopenApproval
        ? quotedLines
            .map((l) => l.name.trim())
            .filter(
              (n) =>
                n &&
                !stillApproved.some(
                  (s) =>
                    String(s)
                      .trim()
                      .toLowerCase()
                      .replace(/\s*\([^)]*\)\s*$/, "") === n.toLowerCase(),
                ),
            )
        : [];

      // Mirror to Supabase so dashboards / search reflect the change immediately
      const saveStamp = new Date().toISOString();
      const { error: sbUpdateError } = await supabase
        .from("services")
        .update({
          status: updateStatus as any,
          admin_reps: updateAdminRep
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean),
          technicians: updateTechnician
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean),
          technician_departments: techDept
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean),
          device_type: updateDeviceType,
          client_type: updateClientType,
          priority: updatePriority,
          chief_complaint: updateChiefComplaint,
          issue_description: updateChiefComplaint,
          diagnosis: updateAIDiagnosis,
          diagnosis_breakdown_text: updateDiagBreakdown || null,
          diagnosis_warranty: updateDiagWarranty || null,
          diagnosis_other_notes: updateDiagOtherNotes || null,
          diagnosis_summary: updateDiagSummary || null,
          interim_needed: interimNeeded,
          interim_diagnosis: interim.findings || null,
          ai_interim_report: interim.report || null,
          interim_breakdown_text: interim.breakdown || null,
          interim_warranty: interim.warranty || null,
          interim_summary: interim.summary || null,
          ...(interimApprovedNow ? { interim_approved_at: new Date().toISOString() } : {}),

          technician_diagnosis: rawDiagnosis,
          technician_report: technicianReport,
          ai_report: updateServiceReport,
          service: updateServices,
          service_cost: Number(updateServiceCost) || 0,
          quoted_breakdown: quotedLines as any,
          discount: discountAmount,
          vat_requested: vatRequested,
          rush_fee: rushFee,
          ...(isRtoMove ? { rto_reason: rtoReasonInput.trim() } : {}),
          ...(clearWaitingParts ? { waiting_for_parts: false } : {}),
          final_cost: finalCost,
          target_date: updateTargetDate ? format(updateTargetDate, "yyyy-MM-dd") : null,
          estimated_completion: updateTimeFrame || null,
          repair_time_frame: updateRepairTimeFrame || null,
          internal_admin_notes: updateAdminNotesInternal,
          remarks: updateAdminNotes,
          ...(reopenApproval
            ? {
                approval_locked: false,
                approved_services: stillApproved,
                pending_services: prunedPending,
                ...(stillApproved.length === 0 ? { client_approved_at: null } : {}),
              }
            : {}),

          ...(disableAutoApprove ? { auto_approve_diagnosis: false } : {}),

          last_updated: saveStamp,
        } as any)
        .eq("service_id", sid);

      // Don't let our own write raise the "updated elsewhere" banner.
      syncBaseline(saveStamp);
      try { await syncLatestInterimRound(sid, interim, interimApprovedNow); setInterimRoundsKey((n) => n + 1); } catch { /* history only */ }

      // Fire-and-forget mirror to the data bridge (non-blocking, ignore failures)
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 30000);
        fetch(DATA_BRIDGE_URL, { method: "POST", body: formData, signal: controller.signal })
          .catch(() => {})
          .finally(() => clearTimeout(timeoutId));
      } catch {
        /* ignore */
      }

      let result: any = null;
      // Success is now determined by Supabase, the source of truth
      const isSuccess = !sbUpdateError;

      if (isSuccess) {
        // Log only the fields that actually changed
        const username = sessionStorage.getItem("userFullName") || sessionStorage.getItem("username") || "Admin";
        const role = sessionStorage.getItem("userRole") || "admin";
        const prevTarget = serviceData.targetDate || "";
        const newTarget = updateTargetDate ? format(updateTargetDate, "MM-dd-yyyy") : "";
        const { summaries, details: fieldDetails } = diffFields([
          { label: "Status", before: serviceData.status, after: updateStatus },
          { label: "Device Type", before: serviceData.deviceType, after: updateDeviceType },
          { label: "Admin Rep", before: serviceData.adminRep || "Unassigned", after: updateAdminRep },
          { label: "Technician", before: serviceData.technician || "Unassigned", after: updateTechnician, kind: "list" },
          { label: "Client Type", before: serviceData.clientType, after: updateClientType },
          { label: "Priority", before: serviceData.priority, after: updatePriority },
          { label: "Chief Complaint", before: serviceData.chiefComplaint, after: updateChiefComplaint },
          { label: "AI Diagnosis", before: serviceData.aiDiagnosis, after: updateAIDiagnosis },
          {
            label: "Service Breakdown (draft)",
            before: (serviceData as any).diagnosisBreakdownText,
            after: updateDiagBreakdown,
          },
          { label: "Warranty", before: (serviceData as any).diagnosisWarranty, after: updateDiagWarranty },
          { label: "Other Notes", before: (serviceData as any).diagnosisOtherNotes, after: updateDiagOtherNotes },
          { label: "Diagnosis Summary", before: (serviceData as any).diagnosisSummary, after: updateDiagSummary },
          { label: "Needs Interim Report", before: (serviceData as any).interimNeeded ? "yes" : "no", after: interimNeeded ? "yes" : "no", kind: "bool" as const },
          { label: "Interim Findings", before: (serviceData as any).interimDiagnosis, after: interim.findings },
          { label: "AI Interim Report", before: (serviceData as any).aiInterimReport, after: interim.report },
          { label: "Interim Service Breakdown (draft)", before: (serviceData as any).interimBreakdownText, after: interim.breakdown },
          { label: "Interim Warranty", before: (serviceData as any).interimWarranty, after: interim.warranty },
          { label: "Interim Summary", before: (serviceData as any).interimSummary, after: interim.summary },

          { label: "AI Service Report", before: serviceData.aiReport, after: updateServiceReport },
          { label: "Services", before: serviceData.service, after: updateServices, kind: "list" },
          { label: "Service Cost", before: serviceData.serviceCost, after: updateServiceCost, kind: "number" },
          {
            label: "Discount",
            before: sanitizeNumber(String(serviceData.discount ?? "0")),
            after: discountAmount,
            kind: "number",
          },
          {
            label: "VAT Requested",
            before: (serviceData as any).vatRequested ? "Yes" : "No",
            after: vatRequested ? "Yes" : "No",
            kind: "bool",
          },
          {
            label: "Rush Fee (10%)",
            before: (serviceData as any).rushFee ? "Yes" : "No",
            after: rushFee ? "Yes" : "No",
            kind: "bool",
          },
          {
            label: "Final Cost",
            before: sanitizeNumber(String(serviceData.finalCost ?? "0")),
            after: finalCost,
            kind: "number",
          },
          { label: "Diagnostic Time Frame", before: serviceData.timeFrame, after: updateTimeFrame },
          { label: "Repair Time Frame", before: (serviceData as any).repairTimeFrame, after: updateRepairTimeFrame },
          { label: "Target Date", before: prevTarget, after: newTarget, kind: "date" },
          { label: "Notes from the Team", before: serviceData.adminNotes, after: updateAdminNotes },
          { label: "Internal Notes", before: serviceData.adminNotesInternal, after: updateAdminNotesInternal },
        ]);
        const breakdownDiff = diffBreakdown(serviceData.quotedBreakdown ?? [], quotedLines ?? []);
        Object.assign(fieldDetails, breakdownDiff.details);
        const changes: string[] = [...summaries, ...breakdownDiff.summaries];

        if (changes.length > 0) {
          await logActivity({
            serviceId: sid,
            username: username,
            role: role,
            activity: `Service updated (/manage-client): ${changes.join(", ")}`,
            details: fieldDetails,
          });
        }

        if (reopenApproval) {
          const names = additionalLines.map((l) => l.name).join(", ");
          const removedNames = removedApproved.join(", ");
          const reason = [names ? `added: ${names}` : "", removedNames ? `replaced/removed: ${removedNames}` : ""]
            .filter(Boolean)
            .join(" | ");
          await logActivity({
            serviceId: sid,
            username,
            role,
            activity: disableAutoApprove
              ? `Diagnosis pre-approval turned off automatically — services changed beyond what the client approved (${reason})`
              : `Client approval re-opened automatically — services changed beyond what the client approved (${reason})`,
            details: {
              additionalServices: names,
              removedApprovedServices: removedNames,
              approvedServicesAfter: stillApproved.join(", ") || "(none)",
              pendingServicesAfter: prunedPending.join(", ") || "(none)",
            },
          });
          setServiceData((prev: any) =>
            prev
              ? {
                  ...prev,
                  approvalLocked: false,
                  approvedServices: stillApproved,
                  pendingServices: prunedPending,
                  ...(stillApproved.length === 0 ? { clientApprovedAt: "" } : {}),
                  ...(disableAutoApprove ? { autoApproveDiagnosis: false } : {}),
                }
              : prev,
          );
          toast({
            title: disableAutoApprove ? "Pre-approval turned off" : "Approval re-opened",
            description: removedNames
              ? "The services changed, so the client needs to approve again. Resend the approval."
              : "Additional services were added, so the client needs to approve again. Resend the approval.",
          });
        }

        // Send notifications for status changes
        const userFullName = sessionStorage.getItem("userFullName") || username;
        const userRole = sessionStorage.getItem("userRole");
        if (isRtoMove && /^RTO/i.test(updateStatus)) {
          void notifyHoldOrRto({ ...serviceData, adminRep: updateAdminRep }, updateStatus, rtoReasonInput.trim(), userFullName);
        }
        if (updateStatus !== serviceData.status) {
          notifyServiceStatusChange(
            {
              serviceId: sid,
              clientName: serviceData.clientName,
              technician: updateTechnician,
              adminRep: updateAdminRep,
              deviceType: updateDeviceType,
              device: serviceData.device,
              targetDate: updateTargetDate ? format(updateTargetDate, "yyyy-MM-dd") : serviceData.targetDate,
            },
            serviceData.status,
            updateStatus,
            userFullName,
            userRole || undefined,
          );

          // Interim ticket back at Confirmed Diagnosis -> alert the watcher
          if (
            updateStatus === "Confirmed Diagnosis" &&
            (interimNeeded || !!String((serviceData as any).aiInterimReport ?? "").trim())
          ) {
            void notifyInterimConfirmedDiagnosis(
              {
                serviceId: sid,
                clientName: serviceData.clientName,
                technician: updateTechnician,
                adminRep: updateAdminRep,
                deviceType: updateDeviceType,
                device: serviceData.device,
              },
              userFullName,
            );
          }
        }

        // Notify if technician changed
        if (updateTechnician !== serviceData.technician) {
          notifyNewServiceAssignment(
            {
              serviceId: sid,
              clientName: serviceData.clientName,
              technician: updateTechnician,
              adminRep: updateAdminRep,
              deviceType: updateDeviceType,
              device: serviceData.device,
            },
            updateTechnician,
            userFullName,
          );
        }

        toast({
          title: "Success",
          description: "Client information updated successfully",
        });
        // Refresh the data
        handleSearch();
      } else {
        toast({
          title: "Error",
          description: "Failed to update client information",
          variant: "destructive",
        });
      }
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      const isCorsFetchError = msg.toLowerCase().includes("failed to fetch");
      const isAbortError = error instanceof Error && error.name === "AbortError";

      if (isCorsFetchError) {
        // Update client info fetch error (likely CORS after successful POST)
        toast({
          title: "Success",
          description: "Client information updated successfully",
        });
        handleSearch();
        return;
      }

      const errorMessage = isAbortError
        ? "Request timed out - your Google Script may be taking too long to process the update"
        : "Failed to update client information";

      toast({
        title: "Error",
        description: errorMessage,
        variant: "destructive",
      });
    } finally {
      setIsUpdatingClientInfo(false);
    }
  };

  const handleUpdateForm = async () => {
    if (!serviceData) return;

    setIsUpdatingForm(true);
    try {
      // Map service data to PDF format with updated fields
      const [color, memory] = (serviceData.colorMemory || " | ").split(" | ");

      const pdfData = {
        serviceId: serviceId,
        timestamp: serviceData.timestamp || format(new Date(), "MM-dd-yyyy, HH:mm"),
        adminRep: updateAdminRep || serviceData.adminRep || "Admin",
        technician: updateTechnician,
        receivingStaff: (serviceData as any).receivingStaff || "",
        clientType: updateClientType,
        priority: updatePriority,
        clientName: serviceData.clientName || "",
        username: serviceData.username || serviceData.clientName || "",
        phone: String(serviceData.phone || ""),
        email: serviceData.email || "",
        deviceType: serviceData.deviceType || "",
        serial: serviceData.serialNumber || "",
        brand: serviceData.brand || "",
        color: color?.trim() || "",
        model: serviceData.device || "",
        memory: memory?.trim() || "",
        chiefComplaint: serviceData.chiefComplaint || "",
        dents: serviceData.dents === "Yes" || serviceData.dents === true,
        scratches: serviceData.scratches === "Yes" || serviceData.scratches === true,
        missingParts: serviceData.missingParts === "Yes" || serviceData.missingParts === true,
        physicalDamage: serviceData.physicalDamage === "Yes" || serviceData.physicalDamage === true,
        importantFiles: serviceData.importantFiles === "Yes" || serviceData.importantFiles === true,
        noPower: serviceData.noPower === "Yes" || serviceData.noPower === true,
        repairHistory: serviceData.repairHistory === "Yes" || serviceData.repairHistory === true,
        estimatedCost: parseFloat(updateServiceCost) || 0,
        timeFrame: updateTargetDate ? format(updateTargetDate, "MM-dd-yyyy") : "",
        isUpdated: true,
        // Keep the intake artifacts on regeneration — they live in storage, not
        // in the form state, so they must be re-loaded before drawing.
        annotationImageUrl: await getServiceImageDataUrl(
          serviceId,
          "annotation",
          (serviceData as any).deviceAnnotationPath || undefined,
        ),
        annotationNotes: (serviceData as any).annotationNotes || "",
        signatureUrl: await getServiceImageDataUrl(
          serviceId,
          "signature",
          (serviceData as any).signaturePath || undefined,
        ),
      };

      const pdfBlob = await generateServicePDF(pdfData);

      // Build updated filename with timestamp for new PDF version
      const now = new Date();
      const tsForName = format(now, "MM-dd HH.mm");
      const safe = (s: string) => (s || "").replace(/[\\\/:*?"<>|]+/g, "_");
      const safeServiceId = safe(serviceId || "");
      const safeClient = safe(serviceData.clientName || "");
      const safeDevice = safe(serviceData.device || "");
      const updatedFileName = `${safeServiceId}_${safeClient}_${safeDevice} - UPDATED (${tsForName}).pdf`;

      // Provide base64 alongside Blob for GAS compatibility
      const blobToBase64 = (blob: Blob) =>
        new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onloadend = () => resolve(String(reader.result).split(",")[1] || "");
          reader.onerror = reject;
          reader.readAsDataURL(blob);
        });
      const pdfBase64 = await blobToBase64(pdfBlob);

      const formData = new FormData();
      formData.append("action", "updateServicePDF");
      formData.append("serviceId", serviceId);
      formData.append("deviceType", serviceData.deviceType);
      formData.append("Serial", serviceData.serialNumber || "");
      formData.append("Client Name", serviceData.clientName || "");
      formData.append("Device Type", serviceData.deviceType || "");

      // Attach PDF using both multipart and base64 fallbacks
      formData.append("PDF", pdfBlob, updatedFileName);
      formData.append("PDF_Base64", pdfBase64);
      formData.append("PDF_FileName", updatedFileName);
      formData.append("PDF_MimeType", "application/pdf");

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 120000); // 120 second timeout for large PDF uploads

      // Mirror the regenerated intake PDF into Supabase Storage.
      uploadServicePdf({
        serviceId,
        clientName: serviceData.clientName || "",
        kind: "intake",
        blob: pdfBlob,
      }).catch(() => {});

      const response = await fetch(DATA_BRIDGE_URL, {
        method: "POST",
        body: formData,
        signal: controller.signal,
      });

      clearTimeout(timeoutId);
      let result: any = null;
      try {
        result = await response.json();
      } catch {
        // Some Apps Script deployments return an unreadable response even after a successful upload.
      }

      const isSuccess =
        (result && (result.result === "success" || result.status === "success")) || (response.ok && result === null);

      if (isSuccess) {
        const username = sessionStorage.getItem("userFullName") || sessionStorage.getItem("username") || "Admin";
        const role = sessionStorage.getItem("userRole") || "admin";

        await logActivity({
          serviceId: serviceId,
          username: username,
          role: role,
          activity: "Client intake form regenerated with updated information",
        });

        toast({
          title: "Success",
          description: "Client intake form updated successfully",
        });
        // Refresh the data
        handleSearch();
      } else {
        toast({
          title: "Error",
          description: result?.message || "Failed to update PDF form",
          variant: "destructive",
        });
      }
    } catch (error) {
      // Update form error
      const errorMessage =
        error instanceof Error && error.name === "AbortError"
          ? "Request timed out - PDF generation may be taking too long"
          : "Failed to update PDF form";

      toast({
        title: "Error",
        description: errorMessage,
        variant: "destructive",
      });
    } finally {
      setIsUpdatingForm(false);
    }
  };

  const handleGenerateQuotation = async () => {
    if (!serviceData) return;
    if (companyTicket) return handleGenerateCompanyQuotation();

    // A quotation must always ship with at least one required (locked) service.
    if (quotedLines.length) {
      const check = validateQuotedLines(quotedLines, { requireLock: true });
      if (!check.ok) {
        setQuotedProblems(check.problems);
        toast({
          title: "Service Breakdown needs attention",
          description: check.message || "Please review the highlighted service lines.",
          variant: "destructive",
        });
        return;
      }
      setQuotedProblems({});
    }

    setIsUpdatingQuotation(true);
    try {
      const [color, memory] = (serviceData.colorMemory || "").split("|").map((s) => s.trim());

      const quotationData = {
        serviceId: serviceId,
        timestamp: serviceData.timestamp || format(new Date(), "MM-dd-yyyy, HH:mm"),
        adminRep: updateAdminRep || serviceData.adminRep || "Admin",
        technician: updateTechnician,
        receivingStaff: (serviceData as any).receivingStaff || "",
        clientType: updateClientType,
        priority: updatePriority,
        clientName: serviceData.clientName || "",
        username: serviceData.username || serviceData.clientName || "",
        phone: String(serviceData.phone || ""),
        email: serviceData.email || "",
        deviceType: serviceData.deviceType || "",
        serial: serviceData.serialNumber || "",
        brand: serviceData.brand || "",
        color: color?.trim() || "",
        model: serviceData.deviceModel || serviceData.model || "",
        memory: memory?.trim() || "",
        technicianDiagnosis:
          composeClientDiagnosis({
            diagnosis: updateAIDiagnosis || serviceData.aiDiagnosis || "",
            warranty: updateDiagWarranty,
            otherNotes: updateDiagOtherNotes,
          }) || "N/A",

        serviceSummary: updateServices || serviceData.service || "N/A",
        serviceCost: updateServiceCost || serviceData.serviceCost || "0.00",
        partsUsed: serviceData.partsUsed || "N/A",
        discount: discountAmount > 0 ? discountAmount.toFixed(2) : String(serviceData.discount ?? "0.00"),
        rushFee: (() => {
          const costNum = sanitizeNumber(String(updateServiceCost || serviceData.serviceCost || "0"));
          const disc = discountAmount > 0 ? discountAmount : sanitizeNumber(String(serviceData.discount ?? "0"));
          const r = rushAmount(costNum, disc, rushFee);
          return r > 0 ? r.toFixed(2) : undefined;
        })(),
        vat: (() => {
          const costNum = sanitizeNumber(String(updateServiceCost || serviceData.serviceCost || "0"));
          const disc = discountAmount > 0 ? discountAmount : sanitizeNumber(String(serviceData.discount ?? "0"));
          const v = calcVat(costNum, disc, vatRequested);
          return v > 0 ? v.toFixed(2) : undefined;
        })(),
        totalCost: (() => {
          const costNum = sanitizeNumber(String(updateServiceCost || serviceData.serviceCost || "0"));
          const disc = discountAmount > 0 ? discountAmount : sanitizeNumber(String(serviceData.discount ?? "0"));
          const computed = calcFinal(costNum, disc, vatRequested);
          return computed > 0 || costNum > 0
            ? computed.toFixed(2)
            : String(serviceData.finalCost || serviceData.serviceCost || "0.00");
        })(),

        serviceBreakdown: quotedLines.length ? quotedLineItems(quotedLines) : undefined,
        isUpdated: !!serviceData.quotationPdfUrl,
      };

      // Generate PDF (assets are preloaded, so this is fast)
      const pdfBlob = await generateQuotationPDF(quotationData);

      // Build filename with timestamp if updated
      const now = new Date();
      const tsForName = format(now, "MM-dd HH.mm");
      const safe = (s: string) => (s || "").replace(/[\\\/:*?"<>|]+/g, "_");
      const safeServiceId = safe(serviceId || "");
      const safeClient = safe(serviceData.clientName || "");
      const safeDevice = safe(serviceData.device || "");
      const fileName = serviceData.quotationPdfUrl
        ? `${safeServiceId}_${safeClient}_${safeDevice} - QUOTATION UPDATED (${tsForName}).pdf`
        : `${safeServiceId}_${safeClient}_${safeDevice} - QUOTATION.pdf`;

      // Convert to base64 while building FormData
      const blobToBase64 = (blob: Blob): Promise<string> =>
        new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onloadend = () => resolve(String(reader.result).split(",")[1] || "");
          reader.onerror = reject;
          reader.readAsDataURL(blob);
        });

      const pdfBase64Promise = blobToBase64(pdfBlob);

      const formData = new FormData();
      formData.append("action", "updateQuotationPDF");
      formData.append("serviceId", serviceId);
      formData.append("deviceType", serviceData.deviceType);
      formData.append("Serial", serviceData.serialNumber || "");
      formData.append("Client Name", serviceData.clientName || "");
      formData.append("Device Type", serviceData.deviceType || "");
      formData.append("ClientFolderUrl", serviceData.clientFolderUrl || "");

      // Wait for base64 conversion
      const pdfBase64 = await pdfBase64Promise;

      formData.append("QuotationPDF", pdfBlob, fileName);
      formData.append("QuotationPDF_Base64", pdfBase64);
      formData.append("QuotationPDF_FileName", fileName);
      formData.append("QuotationPDF_MimeType", "application/pdf");

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 120000);

      // Upload to Supabase Storage in parallel with the legacy bridge call.
      uploadServicePdf({
        serviceId,
        clientName: serviceData.clientName || "",
        kind: "quotation",
        blob: pdfBlob,
      }).catch(() => {});

      const response = await fetch(DATA_BRIDGE_URL, {
        method: "POST",
        body: formData,
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      let result: any = null;
      try {
        result = await response.json();
      } catch {
        // CORS may block reading response
      }

      const isSuccess =
        (result && (result.result === "success" || result.status === "success")) || (response.ok && result === null);

      if (isSuccess) {
        // Immediately swap the button to "Update Form" without waiting for reload
        const wasUpdate = !!serviceData.quotationPdfUrl;
        try {
          const signed = await getServicePdfSignedUrl(serviceId, "quotation");
          setServiceData((prev: any) =>
            prev && prev.serviceId === serviceId
              ? { ...prev, quotationPdfUrl: signed || prev.quotationPdfUrl || "generated" }
              : prev,
          );
        } catch {
          setServiceData((prev: any) =>
            prev && prev.serviceId === serviceId
              ? { ...prev, quotationPdfUrl: prev.quotationPdfUrl || "generated" }
              : prev,
          );
        }
        toast({
          title: "Success",
          description: wasUpdate
            ? "Service quotation form updated successfully"
            : "Service quotation form generated successfully",
        });
        // Refresh the data in the background
        handleSearch();

        // Fire-and-forget: log activity without blocking
        const username = sessionStorage.getItem("userFullName") || sessionStorage.getItem("username") || "Admin";
        const role = sessionStorage.getItem("userRole") || "admin";
        logActivity({
          serviceId: serviceId,
          username: username,
          role: role,
          activity: serviceData.quotationPdfUrl ? "Service quotation form updated" : "Service quotation form generated",
        }).catch(() => {});
      } else {
        toast({
          title: "Error",
          description: result?.message || "Failed to generate quotation form",
          variant: "destructive",
        });
      }
    } catch (error) {
      // Quotation generation error
      const msg = error instanceof Error ? error.message : String(error);
      const isCorsFetchError = msg.toLowerCase().includes("failed to fetch");
      const isAbort = error instanceof Error && error.name === "AbortError";

      if (isCorsFetchError) {
        // CORS error likely means success
        toast({
          title: "Success",
          description: "Service quotation form generated successfully",
        });
        handleSearch();
        return;
      }

      const errorMessage = isAbort
        ? "Request timed out - PDF generation may be taking too long"
        : "Failed to generate quotation form";

      toast({
        title: "Error",
        description: errorMessage,
        variant: "destructive",
      });
    } finally {
      setIsUpdatingQuotation(false);
    }
  };

  const handleGenerateCompanyQuotation = async () => {
    if (!serviceData?.serviceId || !companyTicket) return;
    setIsUpdatingQuotation(true);
    try {
      const actor = sessionStorage.getItem("userFullName") || "Admin";
      const blob = await buildCompanyTicketQuotation(serviceData.serviceId, companyTicket, actor);
      await uploadServicePdf({ serviceId: serviceData.serviceId, clientName: serviceData.clientName || "", kind: "quotation", blob });
      setServiceData((prev: any) => (prev ? { ...prev, quotationPdfUrl: prev.quotationPdfUrl || "generated" } : prev));
      logActivity({ serviceId: serviceData.serviceId, username: actor, role: sessionStorage.getItem("userRole") || "admin", activity: "Company quotation form generated" }).catch(() => {});
      toast({ title: "Success", description: "Company quotation form generated" });
      handleSearch();
    } catch (e) {
      toast({ title: "Error", description: e instanceof Error ? e.message : "Could not generate the company quotation", variant: "destructive" });
    } finally {
      setIsUpdatingQuotation(false);
    }
  };

  const handleViewQuotationPDF = async () => {
    const signed = serviceData?.serviceId ? await getServicePdfSignedUrl(serviceData.serviceId, "quotation") : null;
    const url =
      signed ||
      (serviceData?.quotationPdfUrl ? normalizeGoogleDrivePdfUrl(serviceData.quotationPdfUrl, "preview") : null);
    if (!url) {
      toast({
        title: "No Quotation PDF Available",
        description: "Quotation PDF has not been generated yet",
        variant: "destructive",
      });
      return;
    }
    setPdfModalUrl(url);
    setPdfModalFilename(
      servicePdfDownloadName("quotation", {
        serviceDate: serviceData?.dateReceived,
        clientName: serviceData?.clientName,
        serviceId: serviceData?.serviceId,
      }),
    );
    setPdfModalTitle(companyTicket ? "Company Quotation Form" : "Service Quotation Form");
    setPdfModalOpen(true);
  };

  return (
    <DashboardLayout>
      <div className="p-4 sm:p-6 animate-fade-in">
        <PageHeader
          title="Manage Client"
          subtitle="View and update client information"
          icon={<UserCog className="h-5 w-5" />}
        />

        {/* Search Form */}
        <Card className="mb-8 rounded-2xl border-border/60 bg-[hsl(var(--surface-glass))] shadow-[var(--shadow-float)] backdrop-blur">
          <CardContent className="pt-6">
            <div className="space-y-2">
              <Label htmlFor="serviceId" className="text-sm font-medium">
                Service Search
              </Label>
              <p className="text-xs text-muted-foreground">
                Search by Service ID, customer name, or device (brand/model).
              </p>
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  id="serviceId"
                  placeholder="Enter Service ID, name, or device (e.g. AC1234, iPhone 15)"
                  value={serviceId}
                  onChange={(e) => setServiceId(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      handleSearch();
                    }
                  }}
                  onFocus={(e) => {
                    if (!e.target.value) {
                      setServiceId("AC");
                      setTimeout(() => e.target.setSelectionRange(2, 2), 0);
                    }
                  }}
                  className="pl-9 h-11 rounded-xl bg-background/60"
                />
                <TicketSearchSuggestions
                  term={serviceId}
                  onPick={(id) => {
                    setServiceId(id);
                    setPendingSearchId(id);
                  }}
                />
              </div>
            </div>

            <Button onClick={handleSearch} disabled={isLoading} className="w-full mt-6 h-11 rounded-xl">
              {isLoading ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Searching...
                </>
              ) : (
                "Search Client"
              )}
            </Button>
          </CardContent>
        </Card>

        {/* Service Details and Update Form */}
        {serviceData && (
          <div className="space-y-8">
            {remoteChange && (
              <RemoteUpdateBanner
                changedFields={remoteChange.changedFields}
                newStatus={remoteChange.newStatus}
                isDirty={isFormDirty}
                isReloading={isReloadingTicket}
                onReload={reloadTicket}
                onDismiss={dismissRemoteChange}
              />
            )}
            <TicketWorkspaceHero
              service={serviceData}
              showShare
              isLive={isLive}
              actions={
                serviceData.serviceId ? (
                  <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
                    {canDeleteService && (
                      <Button
                        variant="destructive"
                        size="sm"
                        className="flex-1 sm:flex-none"
                        onClick={() => setDeleteDialogOpen(true)}
                      >
                        <Trash2 className="mr-2 h-4 w-4" />
                        Delete
                      </Button>
                    )}
                    <Button
                      size="sm"
                      className="flex-1 sm:flex-none"
                      onClick={() => setPaymentModalOpen(true)}
                    >
                      POS
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      className="flex-1 sm:flex-none"
                      onClick={() => setReleaseModalOpen(true)}
                    >
                      RELEASE
                    </Button>
                  </div>
                ) : null
              }
            />
            {serviceData.serviceId && (
              <CompanyTicketPanel
                serviceId={serviceData.serviceId}
                canEdit
                actor={sessionStorage.getItem("userFullName") || "Admin"}
                onLoaded={setCompanyTicket}
              />
            )}

            <StatusProgressBar
              serviceId={serviceData.serviceId || ""}
              clientName={serviceData.clientName || ""}
              technician={serviceData.technician}
              adminRep={serviceData.adminRep}
              device={serviceData.device || serviceData.deviceType}
              currentStatus={serviceData.status || ""}
            />
            <TicketOverviewRow
              status={serviceData.status}
              serviceId={serviceData.serviceId}
              guidance={
                serviceData.autoApproveDiagnosis && serviceData.status === "Confirmed Diagnosis"
                  ? "Client pre-approved the diagnosis at intake — generate the quotation, then move straight to Proceed Repair."
                  : getStatusGuidance(
                      serviceData.status || "",
                      {
                        serviceId: serviceData.serviceId || "",
                        clientName: serviceData.clientName || "",
                        technician: serviceData.technician ?? "",
                        adminRep: serviceData.adminRep,
                        device: serviceData.device || serviceData.deviceType,
                      },
                      "admin",
                      /(^|\n)\s*Declined by /i.test(serviceData.adminNotesInternal || ""),
                    )
              }
              technician={serviceData.technician}
              adminRep={serviceData.adminRep}
              receivingStaff={(serviceData as any).receivingStaff}
              serviceCost={serviceData.serviceCost}
              discount={serviceData.discount}
              finalCost={serviceData.finalCost}
              vatRequested={!!serviceData.vatRequested}
              initialPayment={serviceData.initialPayment}
              paymentStatus={serviceData.paymentStatus}
              showCharges={serviceData.status !== "Pending Diagnosis"}
              showServiceCost={
                serviceData.status === "Confirmed Diagnosis" ||
                Number(String(serviceData.finalCost ?? "0").replace(/[^0-9.-]/g, "")) > 0
              }
              showDiscount={
                serviceData.status === "Confirmed Diagnosis" ||
                Number(String(serviceData.discount ?? "0").replace(/[^0-9.-]/g, "")) > 0
              }
              showFinal={serviceData.status !== "Pending Diagnosis"}
            />

            <div className="grid gap-8 grid-cols-1 xl:grid-cols-2">
              {/* Client Information */}
              <Card className="rounded-2xl border-border/60 bg-[hsl(var(--surface-glass))] shadow-[var(--shadow-float)] backdrop-blur">
                <CardHeader className="border-b border-border/50">
                  <CardTitle className="text-2xl tracking-tight">Client Information</CardTitle>
                </CardHeader>

                <CardContent className="space-y-4">
                  <div>
                    <h3 className="font-semibold text-sm text-muted-foreground mb-1">Status:</h3>
                    <p className="text-lg font-bold text-primary">{serviceData.status || "Pending Diagnosis"}</p>
                    {/^RTO/i.test(String(serviceData?.status || "")) && (
                      <div className="mt-3 rounded-xl border border-border/60 bg-muted/30 p-3">
                        <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-1">
                          Reason
                        </h4>
                        <p className="text-sm text-foreground">
                          {serviceData.rtoReason?.trim() ? serviceData.rtoReason.trim() : "No reason recorded."}
                        </p>
                      </div>
                    )}
                  </div>

                  <BackjobLinkRow
                    serviceId={serviceData?.serviceId}
                    isBackjob={!!serviceData?.isBackjob}
                    canEdit
                  />

                  <Separator />

                  <PosDocumentActions
                    serviceId={serviceData?.serviceId}
                    clientName={serviceData?.clientName}
                    serviceDate={serviceData?.serviceDate}
                    refreshKey={posDocsKey}
                    allowWarrantyEdit
                    formDocs={[
                      {
                        kind: "intake",
                        title: "Client Intake Form",
                        hint: "Device, complaint and acknowledgements",
                        onGenerate: handleUpdateForm,
                        generating: isUpdatingForm,
                      },
                      {
                        kind: "quotation",
                        title: companyTicket ? "Company Quotation Form" : "Service Quotation Form",
                        hint: companyTicket ? `Billing statement for ${companyTicket.companyName}` : "Quoted services and pricing",
                        onGenerate: handleGenerateQuotation,
                        generating: isUpdatingQuotation,
                      },
                    ]}
                  />


                  {/* Client approval is handled on the public /track page. */}

                  <Separator />

                  <div className="flex items-start justify-between gap-4 rounded-xl border border-warning/30 bg-warning/10 p-3">
                    <div>
                      <p className="text-sm font-semibold">On Hold</p>
                      <p className="text-xs text-muted-foreground">
                        {serviceData.isOnHold
                          ? `Paused at ${serviceData.status}${serviceData.onHoldReason ? ` — ${serviceData.onHoldReason}` : ""}. Tracking page shows On Hold.`
                          : "Pause this ticket without changing its status."}
                      </p>
                    </div>
                    <Switch
                      checked={!!serviceData.isOnHold}
                      disabled={isTogglingOnHold || !canEditAdminRep}
                      onCheckedChange={handleToggleOnHold}
                    />
                  </div>

                  {canEditAdminRep && (
                    <div className="flex items-start justify-between gap-4 rounded-xl border border-border/60 bg-background/60 p-3">
                      <div>
                        <p className="text-sm font-semibold">Client pre-approves diagnosis</p>
                        <p className="text-xs text-muted-foreground">
                          {serviceData.autoApproveDiagnosis
                            ? "Approval skipped — ticket moves straight to Proceed Repair."
                            : "Client must approve the diagnosis on the tracking page."}
                        </p>
                      </div>
                      <Switch
                        checked={!!serviceData.autoApproveDiagnosis}
                        disabled={isTogglingAutoApprove}
                        onCheckedChange={handleToggleAutoApprove}
                      />
                    </div>
                  )}

                  <div className="grid gap-3 sm:grid-cols-2">
                    {!/^rto/i.test(String(serviceData.status || "").trim()) && (
                    <div className="flex min-w-0 items-start justify-between gap-4 rounded-xl border border-warning/30 bg-warning/10 p-3">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold">Rush</p>
                        <p className="text-xs text-muted-foreground">
                          {serviceData.rushFee
                            ? "Rush job — 10% rush fee added to the total cost."
                            : "Turn on for a rush job (adds a 10% rush fee)."}
                        </p>
                      </div>
                      <Switch
                        checked={!!serviceData.rushFee}
                        disabled={isTogglingRush}
                        onCheckedChange={handleToggleRush}
                        className="shrink-0"
                      />
                    </div>
                    )}

                    <div className="flex items-start justify-between gap-4 rounded-xl border border-emerald-300/60 bg-emerald-50/60 p-3">
                      <div>
                        <p className="text-sm font-semibold">Released</p>
                        <p className="text-xs text-muted-foreground">
                          {serviceData.isReleased
                            ? "The device has been released to the client."
                            : "Turns on automatically when the device is released."}
                        </p>
                      </div>
                      <Switch
                        checked={!!serviceData.isReleased}
                        disabled={isTogglingReleased}
                        onCheckedChange={handleToggleReleased}
                      />
                    </div>
                  </div>

                  {!/^(rto|cancelled|completed|on hold)/i.test(String(serviceData?.status || "")) && (
                    <TicketFlagsPanel
                      service={serviceData}
                      canEditNote={userRole === "management" || userRole === "admin"}
                      canToggleWaitingForParts={canTogglePartFlags}
                      canToggleOrdered={canTogglePartFlags}
                      onChange={(patch) => {
                        setServiceData((prev: any) => (prev ? { ...prev, ...patch } : prev));
                        // Device Out removes the target date and Device back sets it again: keep the form in step.
                        if ("targetDate" in patch) setUpdateTargetDate(parseDateMMDDYYYY(patch.targetDate));
                      }}
                    />
                  )}

                  <DeviceAnnotationPanel
                    serviceId={serviceData?.serviceId || serviceId}
                    deviceType={serviceData?.deviceType || ""}
                  />

                  <Collapsible open={isPartsUsedOpen} onOpenChange={setIsPartsUsedOpen}>
                    <CollapsibleTrigger asChild>
                      <Button variant="outline" className="w-full justify-between">
                        <span>
                          Parts & Requests
                          <span className="ml-2 text-xs font-normal text-muted-foreground">
                            {(() => {
                              const n = Object.keys(parsePartsUsed(partsUsedText(serviceData.partsUsed as any))).length;
                              return n > 0 ? `${n} on ticket` : "none on ticket";
                            })()}
                          </span>
                        </span>
                        <ChevronDown className={cn("h-4 w-4 transition-transform", isPartsUsedOpen && "rotate-180")} />
                      </Button>
                    </CollapsibleTrigger>
                    <CollapsibleContent className="pt-4">
                      <TicketPartsPanel
                        serviceId={serviceData.serviceId}
                        partsUsed={serviceData.partsUsed}
                        status={serviceData.status}
                        device={serviceData.device || serviceData.deviceType}
                        onTicketChanged={handleSearch}
                      />
                    </CollapsibleContent>
                  </Collapsible>

                  <ApprovalRemarkBlock
                    adminNotes={serviceData.adminNotesInternal}
                    pendingServices={(serviceData as any).pendingServices}
                    approvalLocked={serviceData.approvalLocked}
                    onReopen={canEditAdminRep ? handleReopenApproval : undefined}
                  />

                  {(() => {
                    const rawApproved = ((serviceData?.approvedServices ?? []) as string[]).filter(Boolean);
                    const approved = rawApproved.map((s) =>
                      String(s)
                        .trim()
                        .toLowerCase()
                        .replace(/\s*\([^)]*\)\s*$/, ""),
                    );
                    const savedLines = normalizeQuotedBreakdown((serviceData as any)?.quotedBreakdown);
                    const savedKeys = savedLines.map((l) => l.name.trim().toLowerCase()).filter(Boolean);
                    const savedUnapproved = savedLines.filter(
                      (l) => l.name.trim() && !approved.includes(l.name.trim().toLowerCase()),
                    );
                    // Services the client approved that are no longer on the ticket.
                    const replacedApproved = rawApproved.filter((s, i) => !savedKeys.includes(approved[i]));
                    const hadApproval =
                      approved.length > 0 ||
                      !!(serviceData as any)?.clientApprovedAt ||
                      !!(serviceData as any)?.approvalLocked;
                    if (!hadApproval || (savedUnapproved.length === 0 && replacedApproved.length === 0)) return null;

                    return (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-amber-300/60 bg-amber-50/60 p-2">
                        <p className="text-xs text-amber-800">
                          {replacedApproved.length > 0
                            ? `The services changed since the client approved (${replacedApproved.join(", ")} ${
                                replacedApproved.length > 1 ? "are" : "is"
                              } no longer on this ticket). Resend the approval so the client can approve the current quote.`
                            : `${savedUnapproved.length} saved service line(s) haven't been approved yet. Resend the approval so the client can approve the new items — already approved services stay approved.`}
                        </p>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={isReopeningApproval}
                          onClick={handleReopenApproval}
                        >
                          <Send className="mr-2 h-4 w-4" />
                          {isReopeningApproval ? "Sending…" : "Resend approval to client"}
                        </Button>
                      </div>
                    );
                  })()}

                  {isEditingDetails && canEditAdminRep ? (
                    <ServiceDetailsEditor
                      serviceData={serviceData}
                      onCancel={() => setIsEditingDetails(false)}
                      onSaved={() => {
                        setIsEditingDetails(false);
                        handleSearch();
                      }}
                    />
                  ) : (
                    <div className="space-y-4">
                      {canEditAdminRep && (
                        <div className="flex justify-end gap-2">
                          <Button variant="outline" size="sm" onClick={() => setIsEditingDetails(true)}>
                            <Pencil className="mr-2 h-4 w-4" />
                            Edit details
                          </Button>
                        </div>
                      )}
                      <div>
                        <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                          Client
                        </p>

                        <div className="grid gap-x-4 gap-y-3 grid-cols-2 lg:grid-cols-3">
                          <WorkspaceField label="Client Name" value={serviceData.clientName} />
                          <WorkspaceField label="Client ID" value={serviceData.clientId} />
                          <WorkspaceField
                            label="Contact Number"
                            value={serviceData.contactNumber || serviceData.phone}
                          />
                          <WorkspaceField label="Email" value={serviceData.email} />
                           <WorkspaceField label="Facebook Name/Instagram Username" value={serviceData.username} />
                          <WorkspaceField label="Client Type" value={serviceData.clientType} />
                          <WorkspaceField label="Priority" value={serviceData.priority} />
                          <WorkspaceField label="Admin Rep" value={serviceData.adminRep || "Unassigned"} />
                          <WorkspaceField label="Technician" value={serviceData.technician} />
                        </div>
                      </div>

                      <Separator />

                      <div>
                        <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                          Device
                        </p>
                        <div className="grid gap-x-4 gap-y-3 grid-cols-2 lg:grid-cols-3">
                          <WorkspaceField label="Device Type" value={serviceData.deviceType} />
                          <WorkspaceField label="Device Model" value={serviceData.device} />
                          <WorkspaceField label="Serial Number" value={serviceData.serialNumber} />
                          <WorkspaceField
                            label="Storage & Color"
                            value={(() => {
                              const mem = (serviceData.memory || "").trim();
                              const col = (serviceData.color || "").trim();
                              return [mem, col].filter(Boolean).join(" | ") || serviceData.colorMemory || "";
                            })()}
                          />
                          {serviceData.devicePassword && (
                            <div className="space-y-0.5 min-w-0">
                              <div className="text-[10px] uppercase tracking-wider text-muted-foreground font-medium">
                                Device Password
                              </div>
                              <div className="flex items-center gap-1">
                                <Input
                                  type={showPassword ? "text" : "password"}
                                  value={serviceData.devicePassword}
                                  readOnly
                                  className="h-8 text-sm"
                                />
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  className="h-8 px-2"
                                  onClick={() => setShowPassword(!showPassword)}
                                >
                                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                                </Button>
                              </div>
                            </div>
                          )}
                          <WorkspaceField label="Device Conditions" value={describeDeviceConditions(serviceData)} />
                        </div>
                      </div>

                      <Separator />

                      <div>
                        <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                          Schedule & Costs
                        </p>
                        <div className="grid gap-x-4 gap-y-3 grid-cols-2 lg:grid-cols-3">
                          <WorkspaceField
                            label="Service Date"
                            value={
                              serviceData.timestamp ? displayDate(serviceData.timestamp, "MMM dd, yyyy, hh:mm a") : ""
                            }
                          />
                          <WorkspaceField label="Diagnostic Time Frame" value={serviceData.timeFrame} />
                          <WorkspaceField label="Repair Time Frame" value={(serviceData as any).repairTimeFrame} />
                          <WorkspaceField
                            label="Estimated Cost"
                            value={`Php ${parseFloat(serviceData.estimatedCost || 0).toFixed(2)}`}
                          />
                          {serviceData.status !== "Pending Diagnosis" && (
                            <WorkspaceField
                              label="Estimated Target Date"
                              value={serviceData.targetDate ? displayDate(serviceData.targetDate, "MMM dd, yyyy") : ""}
                            />
                          )}
                          {serviceData.status === "Confirmed Diagnosis" && (
                            <>
                              <WorkspaceField label="Service Cost" value={`Php ${serviceData.serviceCost}`} />
                              <WorkspaceField label="Discount" value={`Php ${discountAmount.toFixed(2)}`} />
                            </>
                          )}
                          {serviceData.status !== "Pending Diagnosis" && (
                            <WorkspaceField
                              label="Final Cost"
                              value={`Php ${(finalCost > 0 ? finalCost : sanitizeNumber(String(serviceData.serviceCost ?? "0"))).toFixed(2)}`}
                              valueClassName="font-semibold text-primary"
                            />
                          )}
                        </div>
                      </div>

                      <Separator />

                      <div className="grid gap-x-4 gap-y-3 grid-cols-1 md:grid-cols-2">
                        <WorkspaceField
                          label="Service/s"
                          value={serviceData.service}
                          valueClassName="whitespace-pre-line"
                        />
                        <WorkspaceField
                          label="Technician Notes (Internal)"
                          value={serviceData.technicianNotesInternal?.trim() ? serviceData.technicianNotesInternal : ""}
                          valueClassName="whitespace-pre-line"
                        />
                      </div>
                    </div>
                  )}
                </CardContent>
              </Card>

              {/* Update Client Information */}
              <Card className="rounded-2xl border-border/60 bg-[hsl(var(--surface-glass))] shadow-[var(--shadow-float)] backdrop-blur">
                <CardHeader className="border-b border-border/50">
                  <CardTitle className="text-2xl tracking-tight">Update Client Information</CardTitle>
                </CardHeader>
                <CardContent className="space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Assignment</p>
                    <Button
                      type="button"
                      size="sm"
                      className="gap-1.5 bg-gradient-destructive text-white border-0 shadow-lg hover:brightness-110"
                      onClick={() => setConcernOpen(true)}
                    >
                      <AlertTriangle className="h-4 w-4" />
                      Raise Concern
                    </Button>
                  </div>

                  <div className="grid gap-x-4 gap-y-3 sm:grid-cols-2">
                    <div className="space-y-2">
                      <Label htmlFor="status">Status:</Label>
                      <Select value={updateStatus} onValueChange={setUpdateStatus}>
                        <SelectTrigger>
                          <SelectValue placeholder="Select status" />
                        </SelectTrigger>
                        <SelectContent>
                          {STATUS_OPTIONS.filter(
                            (status) =>
                              // Pre-approved tickets skip the client approval stage.
                              status !== "On Hold" && !(serviceData.autoApproveDiagnosis && status === "Waiting to Proceed"),
                          ).map((status) => (
                            <SelectItem key={status} value={status}>
                              {status}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    {canEditAdminRep && (
                      <div className="space-y-2">
                        <Label htmlFor="adminRep">Admin Rep:</Label>
                        <MultiSelect
                          options={adminStaffOptions}
                          selected={updateAdminRep ? updateAdminRep.split(", ").filter(Boolean) : []}
                          onChange={(values) => setUpdateAdminRep(values.join(", "))}
                          placeholder="Select Admin Rep"
                          grouped
                        />
                      </div>
                    )}

                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <Label htmlFor="technician">Technician:</Label>
                        <label className="flex cursor-pointer items-center gap-1.5 text-xs text-muted-foreground">
                          <Checkbox
                            checked={showUnavailableTechs}
                            onCheckedChange={(v) => setShowUnavailableTechs(v === true)}
                            aria-label="Show unavailable staff"
                          />
                          Show unavailable staff
                        </label>
                      </div>

                      <MultiSelect
                        options={(() => {
                          // Filter technicians based on device type
                          const deviceType = serviceData?.deviceType;

                          // Always available for special cases, regardless of device type / department
                          const SPECIAL_CASE_TECH = "John Paul Espedido";
                          const specialOption = {
                            label: SPECIAL_CASE_TECH,
                            value: SPECIAL_CASE_TECH,
                            group: "Special Cases",
                          };
                          const toOption = (tech: { name: string; department: string }) => ({
                            label: tech.name,
                            value: tech.name,
                            group: tech.department,
                          });
                          const withSpecial = (opts: { label: string; value: string; group: string }[]) => [
                            ...(technicians.some((tech) => tech.name === SPECIAL_CASE_TECH) ? [specialOption] : []),
                            ...opts.filter((o) => o.value !== SPECIAL_CASE_TECH),
                          ];

                          // Check if device type is in the predefined list
                          const isPreDefinedDeviceType =
                            deviceType && (DEVICE_TYPES as readonly string[]).includes(deviceType);

                          // If no device type or custom device (not in predefined list), show all technicians
                          if (!deviceType || !isPreDefinedDeviceType) {
                            return withSpecial(technicians.map(toOption));
                          }

                          // Filter by department only for predefined device types,
                          // but never hide technicians already assigned to this ticket
                          const assignedNames = updateTechnician ? updateTechnician.split(", ") : [];
                          const filteredTechs = technicians.filter((tech) => {
                            if (assignedNames.includes(tech.name)) return true;
                            const deptDeviceTypes = DEVICE_TYPES_BY_DEPARTMENT[tech.department];
                            return deptDeviceTypes && deptDeviceTypes.includes(deviceType);
                          });

                          return withSpecial(filteredTechs.map(toOption));
                        })()}
                        selected={updateTechnician ? updateTechnician.split(", ") : []}
                        onChange={(values) => setUpdateTechnician(values.join(", "))}
                        placeholder="Select Technicians"
                        grouped
                      />
                    </div>
                  </div>

                  <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Classification</p>
                  <div className="grid gap-x-4 gap-y-3 sm:grid-cols-2">
                    <div className="space-y-2">
                      <Label htmlFor="deviceType">Device Type:</Label>
                      {showOtherDeviceInput ? (
                        <Input
                          value={updateDeviceType}
                          onChange={(e) => {
                            setUpdateDeviceType(e.target.value);
                          }}
                          placeholder="Enter custom device type"
                          onBlur={() => {
                            if (!updateDeviceType) {
                              setShowOtherDeviceInput(false);
                            }
                          }}
                        />
                      ) : (
                        <Select
                          value={updateDeviceType}
                          onValueChange={(value) => {
                            if (value === "Others") {
                              setShowOtherDeviceInput(true);
                              setUpdateDeviceType("");
                            } else {
                              setUpdateDeviceType(value);
                            }
                          }}
                        >
                          <SelectTrigger>
                            <SelectValue placeholder="Select device type" />
                          </SelectTrigger>
                          <SelectContent>
                            {(() => {
                              const currentDeviceType = updateDeviceType.trim();

                              // Get selected technicians' departments
                              const selectedTechNames = updateTechnician?.split(", ").filter(Boolean) || [];
                              const selectedTechDepartments = selectedTechNames
                                .map((name) => technicians.find((t) => t.name === name)?.department)
                                .filter(Boolean) as string[];

                              // If no technicians selected, still show the saved device type (including custom ones)
                              if (selectedTechDepartments.length === 0) {
                                if (currentDeviceType) {
                                  return (
                                    <>
                                      <SelectItem value={currentDeviceType}>{currentDeviceType}</SelectItem>
                                      <SelectItem value="Others">Others</SelectItem>
                                      <SelectItem value="_disabled_hint" disabled>
                                        Select technician first to change device type
                                      </SelectItem>
                                    </>
                                  );
                                }

                                return (
                                  <>
                                    <SelectItem value="Others">Others</SelectItem>
                                    <SelectItem value="_disabled_hint" disabled>
                                      Select technician first
                                    </SelectItem>
                                  </>
                                );
                              }

                              // Get available device types based on selected departments
                              let availableDeviceTypes = Array.from(
                                new Set(
                                  selectedTechDepartments.flatMap((dept) => DEVICE_TYPES_BY_DEPARTMENT[dept] || []),
                                ),
                              );

                              // Remove "Others" from the list if it exists (we'll add it at the end)
                              availableDeviceTypes = availableDeviceTypes.filter((type) => type !== "Others");

                              // Ensure the currently saved device type is visible, even if it's custom
                              if (
                                currentDeviceType &&
                                !availableDeviceTypes.includes(currentDeviceType) &&
                                currentDeviceType !== "Others"
                              ) {
                                availableDeviceTypes = [currentDeviceType, ...availableDeviceTypes];
                              }

                              // Also ensure the original custom device type is always available
                              if (
                                originalCustomDeviceType &&
                                !availableDeviceTypes.includes(originalCustomDeviceType) &&
                                originalCustomDeviceType !== "Others"
                              ) {
                                availableDeviceTypes = [originalCustomDeviceType, ...availableDeviceTypes];
                              }

                              if (availableDeviceTypes.length === 0) {
                                return (
                                  <>
                                    <SelectItem value="Others">Others</SelectItem>
                                    <SelectItem value="_disabled_hint" disabled>
                                      No device types available for selected technicians
                                    </SelectItem>
                                  </>
                                );
                              }

                              return (
                                <>
                                  {availableDeviceTypes.map((deviceType) => (
                                    <SelectItem key={deviceType} value={deviceType}>
                                      {deviceType}
                                    </SelectItem>
                                  ))}
                                  <SelectItem value="Others">Others</SelectItem>
                                </>
                              );
                            })()}
                          </SelectContent>
                        </Select>
                      )}
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor="clientType">Client Type:</Label>
                      <Select value={updateClientType} onValueChange={setUpdateClientType}>
                        <SelectTrigger>
                          <SelectValue placeholder="Select client type" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="New Client - Walk In">New Client - Walk In</SelectItem>
                          <SelectItem value="New Client - Pickup">New Client - Pickup</SelectItem>
                          <SelectItem value="Returning Client - Walk In">Returning Client - Walk In</SelectItem>
                          <SelectItem value="Returning Client - Pickup">Returning Client - Pickup</SelectItem>
                          <SelectItem value="Delivery - AC Tech">Delivery - AC Tech</SelectItem>
                          <SelectItem value="Delivery - Courier">Delivery - Courier</SelectItem>
                          <SelectItem value="Company">Company (bulk / corporate)</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor="priority">Priority:</Label>
                      <Select value={updatePriority} onValueChange={setUpdatePriority}>
                        <SelectTrigger>
                          <SelectValue placeholder="Select priority" />
                        </SelectTrigger>
                        <SelectContent>
                          {PRIORITY_OPTIONS.map((priority) => (
                            <SelectItem key={priority} value={priority}>
                              {priority}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="chiefComplaint">Chief Complaint:</Label>
                    <Textarea
                      id="chiefComplaint"
                      placeholder="Enter chief complaint"
                      value={updateChiefComplaint}
                      onChange={(e) => setUpdateChiefComplaint(e.target.value)}
                      rows={3}
                    />
                  </div>

                  {/* (Diagnosis photos moved below AI Diagnosis section) */}

                  {/* Diagnosis Display - always visible */}
                  {
                    <div className="bg-blue-50 dark:bg-blue-950/20 p-4 rounded-lg border border-blue-200 dark:border-blue-800">
                      <Collapsible open={isDiagnosisOpen} onOpenChange={setIsDiagnosisOpen}>
                        <CollapsibleTrigger asChild>
                          <Button variant="outline" className="w-full justify-between">
                            <span className="font-semibold">AI Diagnosis</span>
                            <span className="text-xs">{isDiagnosisOpen ? "▼" : "▶"}</span>
                          </Button>
                        </CollapsibleTrigger>
                        <CollapsibleContent className="space-y-4 pt-4">
                          <div className="space-y-2">
                            <Label htmlFor="technicianDiagnosis">Technician Diagnosis:</Label>
                            <Textarea
                              id="technicianDiagnosis"
                              placeholder="Enter technician diagnosis"
                              value={rawDiagnosis}
                              onChange={(e) => {
                                setRawDiagnosis(e.target.value);
                                setUpdateTechDiagnosis(e.target.value);
                              }}
                              rows={4}
                              className="min-h-[80px] resize-none"
                            />
                          </div>

                          <div className="space-y-2">
                            <div className="flex flex-wrap gap-2 mb-2">
                              <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                disabled={isFormattingAI}
                                onClick={() => {
                                  const ok = window.confirm(
                                    "AI Diagnosis Formatter\n\nThis reformats the technician's raw diagnosis. AI output may contain mistakes - review every section (especially Service Breakdown amounts and warranty) before saving or sharing with the client.\n\nProceed?",
                                  );
                                  if (ok) handleFormatWithAI();
                                }}
                              >
                                {isFormattingAI ? (
                                  <>
                                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                    Formatting...
                                  </>
                                ) : (
                                  "Format with AI"
                                )}
                              </Button>
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => {
                                  navigator.clipboard.writeText(updateAIDiagnosis);
                                  toast({ title: "Copied to clipboard" });
                                }}
                              >
                                Copy
                              </Button>
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => {
                                  if (!window.confirm("Clear all AI Diagnosis fields?")) return;
                                  setUpdateAIDiagnosis("");
                                  setUpdateDiagBreakdown("");
                                  setUpdateDiagWarranty("");
                                  setUpdateDiagOtherNotes("");
                                  setUpdateDiagSummary("");
                                  toast({ title: "AI Diagnosis fields cleared" });
                                }}
                              >
                                Clear
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                onClick={() => {
                                  const ok = window.confirm(
                                    "Approve this AI Diagnosis?\n\nThe draft Service Breakdown lines will be moved into the client-facing Service Breakdown and the Summary copied into Service/s. AI output may be inaccurate — please review carefully before proceeding.",
                                  );
                                  if (!ok) return;
                                  const summary = (updateDiagSummary || "").trim();
                                  const parsedLines = parseQuotedBreakdown(
                                    updateDiagBreakdown.trim()
                                      ? `Service Breakdown:\n${updateDiagBreakdown}`
                                      : updateAIDiagnosis || "",
                                  );
                                  if (parsedLines.length) {
                                    setQuotedLines(parsedLines);
                                  }
                                  const total = quotedSelectedTotal(parsedLines.length ? parsedLines : quotedLines);
                                  if (total > 0) {
                                    setUpdateServiceCost(total.toFixed(2));
                                    const disc =
                                      discountType === "percentage"
                                        ? (total * (parseFloat(discountValue) || 0)) / 100
                                        : parseFloat(discountValue) || 0;
                                    setDiscountAmount(disc);
                                    setFinalCost(calcFinal(total, disc, vatRequested));
                                  }
                                  if (summary) {
                                    setUpdateServices(summary);
                                    toast({ title: "Summary copied to Service/s" });
                                  } else {
                                    toast({
                                      title: "Summary is empty",
                                      description: "Fill in the Summary field, then approve again.",
                                      variant: "destructive",
                                    });
                                  }
                                }}
                                className="bg-green-600 hover:bg-green-700 text-white"
                              >
                                Approve
                              </Button>
                            </div>
                            <Label htmlFor="aiDiagnosisDisplay">AI Diagnosis:</Label>
                            <Textarea
                              id="aiDiagnosisDisplay"
                              placeholder="Findings, Cause of Issue, Suggested Solution, Recommendations"
                              value={updateAIDiagnosis}
                              onChange={(e) => setUpdateAIDiagnosis(e.target.value)}
                              className="min-h-[100px] resize-none"
                              style={{
                                minHeight: "100px",
                                height: `${Math.max(100, (updateAIDiagnosis.split("\n").length + 1) * 24)}px`,
                              }}
                            />
                          </div>

                          <div className="space-y-2">
                            <Label htmlFor="diagnosisBreakdown">Service Breakdown (draft):</Label>
                            <Textarea
                              id="diagnosisBreakdown"
                              placeholder={"Service name - Php {Enter Amount}\nOption A - OEM: Php {Enter Amount}"}
                              value={updateDiagBreakdown}
                              onChange={(e) => setUpdateDiagBreakdown(e.target.value)}
                              rows={4}
                              className="min-h-[90px] resize-none"
                            />
                            <p className="text-xs text-muted-foreground">
                              AI writes the breakdown here first. Click Approve above to move these lines into the
                              Service Breakdown shown to the client.
                            </p>
                          </div>

                          <div className="grid gap-4 md:grid-cols-2">
                            <div className="space-y-2">
                              <Label htmlFor="diagnosisWarranty">Warranty:</Label>
                              <Textarea
                                id="diagnosisWarranty"
                                placeholder={"Screen replacement - {Enter Warranty Duration}"}
                                value={updateDiagWarranty}
                                onChange={(e) => setUpdateDiagWarranty(e.target.value)}
                                rows={3}
                                className="min-h-[70px] resize-none"
                              />
                            </div>
                            <div className="space-y-2">
                              <Label htmlFor="diagnosisOtherNotes">Other Notes:</Label>
                              <Textarea
                                id="diagnosisOtherNotes"
                                placeholder="Anything else the client should know"
                                value={updateDiagOtherNotes}
                                onChange={(e) => setUpdateDiagOtherNotes(e.target.value)}
                                rows={3}
                                className="min-h-[70px] resize-none"
                              />
                            </div>
                          </div>

                          <div className="space-y-2">
                            <Label htmlFor="diagnosisSummary">Summary:</Label>
                            <Textarea
                              id="diagnosisSummary"
                              placeholder="One-line summary of the repair needed (internal / Service/s field)"
                              value={updateDiagSummary}
                              onChange={(e) => setUpdateDiagSummary(e.target.value)}
                              rows={2}
                              className="min-h-[60px] resize-none"
                            />
                            <p className="text-xs text-muted-foreground">
                              The Summary is not shown to the client on the quotation form or the tracking page.
                            </p>
                          </div>

                          <div className="rounded-md border border-dashed bg-muted/40 p-3 text-xs text-muted-foreground whitespace-pre-line">
                            {`${APPROVAL_DISCLAIMER}\n${VAT_DISCLAIMER}`}
                          </div>
                          {/* Device Diagnosis Photos (view only) - inside the formatter */}
                          {serviceData?.serviceId && (
                            <DiagnosisPhotos
                              serviceId={serviceData.serviceId}
                              title="Device Diagnosis - Photos"
                              editable={false}
                            />
                          )}
                        </CollapsibleContent>
                      </Collapsible>
                    </div>
                  }


                  {/* AI Interim Report + interim photos (view only) */}
                  {serviceData?.serviceId && (
                    <InterimRoundsHistory serviceId={serviceData.serviceId} canAdd={canEditAdminRep} refreshKey={interimRoundsKey} onStarted={() => { setInterim((prev) => Object.fromEntries(Object.keys(prev).map((k) => [k, ""])) as any); setInterimNeeded(true); setInterimRoundsKey((n) => n + 1); }} />
                  )}
                  {serviceData?.serviceId && (
                    <InterimReportBlock
                      serviceId={serviceData.serviceId}
                      clientName={serviceData.clientName}
                      deviceType={serviceData.deviceType}
                      model={serviceData.model}
                      initialDiagnosis={updateAIDiagnosis}
                      values={interim}
                      onChange={(patch) => setInterim((prev) => ({ ...prev, ...patch }))}
                      needed={interimNeeded}
                      onNeededChange={setInterimNeeded}
                      showToggle={false}
                      editable={true}
                      photosEditable={false}
                      source="/manage-client"
                      onApprove={() => {
                        const parsed = parseQuotedBreakdown(
                          interim.breakdown.trim()
                            ? `Service Breakdown:\n${interim.breakdown}`
                            : interim.report || "",
                        );
                        if (!parsed.length) {
                          toast({
                            title: "No additional services found",
                            description: "Fill in the interim Service Breakdown first.",
                            variant: "destructive",
                          });
                          return;
                        }
                        const { lines, added } = appendQuotedLines(quotedLines, parsed);
                        if (!added.length) {
                          toast({
                            title: "Already added",
                            description: "These services are already on the Service Breakdown.",
                          });
                          return;
                        }
                        const ok = window.confirm(
                          `Add ${added.length} interim service line(s) to the client-facing Service Breakdown?\n\n${added
                            .map((l) => `• ${l.name} - Php ${Number(l.cost || 0).toFixed(2)}`)
                            .join("\n")}\n\nExisting lines are kept exactly as they are.`,
                        );
                        if (!ok) return;
                        setQuotedLines(lines);
                        setInterimApprovedNow(true);
                        toast({
                          title: "Interim services added",
                          description:
                            "Set the status to Waiting to Proceed and save so the client can approve them.",
                        });
                      }}
                    />
                  )}

                  {/* Report Display - always visible */}
                  {
                    <div className="bg-blue-50 dark:bg-blue-950/20 p-4 rounded-lg border border-blue-200 dark:border-blue-800">
                      <Collapsible open={isReportOpen} onOpenChange={setIsReportOpen}>
                        <CollapsibleTrigger asChild>
                          <Button variant="outline" className="w-full justify-between">
                            <span className="font-semibold">AI Report</span>
                            <span className="text-xs">{isReportOpen ? "▼" : "▶"}</span>
                          </Button>
                        </CollapsibleTrigger>
                        <CollapsibleContent className="space-y-4 pt-4">
                          <div className="space-y-2">
                            <Label htmlFor="technicianReport">Technician Report:</Label>
                            <Textarea
                              id="technicianReport"
                              placeholder="Enter technician report"
                              value={technicianReport}
                              onChange={(e) => setTechnicianReport(e.target.value)}
                              rows={4}
                              className="min-h-[80px] resize-none"
                            />
                          </div>

                          <div className="space-y-2">
                            <div className="flex flex-wrap gap-2 mb-2">
                              <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                disabled={isFormattingReport}
                                onClick={() => {
                                  const ok = window.confirm(
                                    "AI Report Formatter\n\nThis reformats the technician's report. AI output may contain mistakes - review it carefully before saving or sharing with the client.\n\nProceed?",
                                  );
                                  if (ok) handleFormatReportWithAI();
                                }}
                              >
                                {isFormattingReport ? (
                                  <>
                                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                    Formatting...
                                  </>
                                ) : (
                                  "Format with AI"
                                )}
                              </Button>
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => {
                                  navigator.clipboard.writeText(updateServiceReport);
                                  toast({ title: "Copied to clipboard" });
                                }}
                              >
                                Copy
                              </Button>
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => setIsEditingServiceReport(!isEditingServiceReport)}
                              >
                                {isEditingServiceReport ? "Lock" : "Edit"}
                              </Button>
                            </div>
                            <Label htmlFor="aiReportDisplay">AI Service Report:</Label>
                            <Textarea
                              id="aiReportDisplay"
                              placeholder="AI Service Report"
                              value={updateServiceReport}
                              onChange={(e) => setUpdateServiceReport(e.target.value)}
                              disabled={!isEditingServiceReport}
                              className={cn(
                                "min-h-[100px] resize-none",
                                !isEditingServiceReport && "bg-muted cursor-not-allowed opacity-75",
                              )}
                              style={{
                                minHeight: "100px",
                                height: `${Math.max(100, (updateServiceReport.split("\n").length + 1) * 24)}px`,
                              }}
                            />
                          </div>
                          {/* Device Report Photos (view only) - inside the formatter */}
                          {serviceData?.serviceId && (
                            <DeviceReportPhotos serviceId={serviceData.serviceId} title="Device Report - Photos" />
                          )}
                        </CollapsibleContent>
                      </Collapsible>
                    </div>
                  }


                  <div className="space-y-2">
                    <Label htmlFor="services">Service/s:</Label>
                    <Textarea
                      id="services"
                      placeholder="Enter service(s)"
                      value={updateServices}
                      onChange={(e) => setUpdateServices(e.target.value)}
                      className="min-h-[100px] resize-none"
                      style={{
                        minHeight: "100px",
                        height: `${Math.max(100, (updateServices.split("\n").length + 1) * 24)}px`,
                      }}
                    />
                  </div>

                  <div
                    className={cn(
                      "space-y-2 rounded-xl border p-3",
                      breakdownMissing && quotedLines.length === 0
                        ? "border-destructive/60 bg-destructive/5"
                        : "border-primary/20 bg-primary/5",
                    )}
                  >
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                      <Label className="break-words leading-tight">Service Breakdown (shown to the client on /track):</Label>
                      <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:items-center">
                        {breakdownMissing && quotedLines.length === 0 && (
                          <span className="rounded-full bg-destructive/10 px-2 py-1 text-[11px] font-medium leading-tight text-destructive">
                            Required before status change
                          </span>
                        )}
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="w-full sm:w-auto"
                          onClick={() =>
                            setQuotedLines((prev) => [...prev, { name: "", cost: 0, selected: true, required: false }])
                          }
                        >
                          Add Line
                        </Button>
                      </div>
                    </div>
                    {quotedLines.length === 0 ? (
                      <p className={cn("text-xs", breakdownMissing ? "text-destructive" : "text-muted-foreground")}>
                        Click Approve on the AI Diagnosis to pull the service breakdown here, or add lines manually.
                        This must be filled in and saved before the status can move past the diagnosis stage.
                      </p>
                    ) : (
                      <div className="overflow-x-auto pb-2">
                        <div className="min-w-[760px] space-y-2">
                        {quotedLines.map((line, i) => (
                          <div
                            key={i}
                            className={cn(
                              "space-y-2 rounded-lg border border-border/60 bg-background/70 p-2",
                              quotedProblems[i] && "border-destructive/50 bg-destructive/5",
                            )}
                          >
                            <div className="grid grid-cols-12 items-center gap-2">
                              <label className="col-span-1 flex items-center justify-center text-muted-foreground">
                                <input
                                  type="checkbox"
                                  className="h-4 w-4 shrink-0 accent-primary"
                                  checked={line.selected}
                                  onChange={(e) =>
                                    setQuotedLines((prev) =>
                                      prev.map((l, idx) => (idx === i ? { ...l, selected: e.target.checked } : l)),
                                    )
                                  }
                                />
                                <span className="sr-only">Show to client</span>
                              </label>
                              <Input
                                className="col-span-6 min-w-0"
                                placeholder="Repair / service"
                                value={line.name}
                                onChange={(e) =>
                                  setQuotedLines((prev) =>
                                    prev.map((l, idx) => (idx === i ? { ...l, name: e.target.value } : l)),
                                  )
                                }
                              />
                              {line.options?.length ? (
                                <div className="col-span-3 px-0 py-0 text-right text-sm font-medium text-muted-foreground">
                                  {lineEffectiveCost(line) > 0
                                    ? `Php ${lineEffectiveCost(line).toFixed(2)}`
                                    : "Choose option"}
                                </div>
                              ) : (
                                <Input
                                  className="col-span-3 min-w-0 text-right"
                                  inputMode="decimal"
                                  placeholder="0.00"
                                  value={line.cost ? String(line.cost) : ""}
                                  onChange={(e) => {
                                    const val = parseFloat(e.target.value.replace(/[^0-9.]/g, "")) || 0;
                                    setQuotedLines((prev) =>
                                      prev.map((l, idx) => (idx === i ? { ...l, cost: val } : l)),
                                    );
                                  }}
                                />
                              )}
                              <Button
                                type="button"
                                size="icon"
                                variant={line.required ? "secondary" : "ghost"}
                                className="col-span-1 h-9 w-9"
                                aria-label={line.required ? "Make service optional" : "Make service required"}
                                title={
                                  line.required
                                    ? "Required service — click to unlock"
                                    : "Optional service — click to require"
                                }
                                onClick={() =>
                                  setQuotedLines((prev) =>
                                    prev.map((l, idx) =>
                                      idx === i
                                        ? { ...l, required: !l.required, selected: !l.required || l.selected }
                                        : l,
                                    ),
                                  )
                                }
                              >
                                {line.required ? <Lock className="h-4 w-4" /> : <LockOpen className="h-4 w-4" />}
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                className="col-span-1 h-9 w-9 p-0 text-destructive"
                                onClick={() => setQuotedLines((prev) => prev.filter((_, idx) => idx !== i))}
                              >
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            </div>

                            {/* Options (e.g. OEM vs Original) */}
                            <div className="space-y-1 pl-8">
                              {(line.options ?? []).map((opt, oi) => (
                                <div key={oi} className="grid grid-cols-12 items-center gap-2">
                                  <label className="col-span-1 flex items-center justify-center text-xs text-muted-foreground">
                                    <input
                                      type="radio"
                                      className="h-4 w-4 shrink-0 accent-primary"
                                      checked={line.selectedOption === opt.label}
                                      onChange={() =>
                                        setQuotedLines((prev) =>
                                          prev.map((l, idx) => (idx === i ? { ...l, selectedOption: opt.label } : l)),
                                        )
                                      }
                                    />
                                    <span className="sr-only">Selected option</span>
                                  </label>
                                  <Input
                                    className="col-span-5 h-8 min-w-0 text-sm"
                                    placeholder="Option label (e.g. OEM)"
                                    value={opt.label}
                                    onChange={(e) =>
                                      setQuotedLines((prev) =>
                                        prev.map((l, idx) => {
                                          if (idx !== i) return l;
                                          const options = (l.options ?? []).map((o, x) =>
                                            x === oi ? { ...o, label: e.target.value } : o,
                                          );
                                          const selectedOption =
                                            l.selectedOption === opt.label ? e.target.value : l.selectedOption;
                                          return { ...l, options, selectedOption };
                                        }),
                                      )
                                    }
                                  />
                                  <Input
                                    className="col-span-3 h-8 min-w-0 text-right text-sm"
                                    inputMode="decimal"
                                    placeholder="0.00"
                                    value={opt.cost ? String(opt.cost) : ""}
                                    onChange={(e) => {
                                      const val = parseFloat(e.target.value.replace(/[^0-9.]/g, "")) || 0;
                                      setQuotedLines((prev) =>
                                        prev.map((l, idx) =>
                                          idx === i
                                            ? {
                                                ...l,
                                                options: (l.options ?? []).map((o, x) =>
                                                  x === oi ? { ...o, cost: val } : o,
                                                ),
                                              }
                                            : l,
                                        ),
                                      );
                                    }}
                                  />
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="ghost"
                                    className="col-span-2 h-8 text-xs text-destructive"
                                    onClick={() =>
                                      setQuotedLines((prev) =>
                                        prev.map((l, idx) => {
                                          if (idx !== i) return l;
                                          const options = (l.options ?? []).filter((_, x) => x !== oi);
                                          return {
                                            ...l,
                                            options: options.length ? options : undefined,
                                            selectedOption: l.selectedOption === opt.label ? "" : l.selectedOption,
                                          };
                                        }),
                                      )
                                    }
                                  >
                                    Remove
                                  </Button>
                                </div>
                              ))}
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                className="h-7 w-auto justify-start text-xs"
                                onClick={() =>
                                  setQuotedLines((prev) =>
                                    prev.map((l, idx) =>
                                      idx === i
                                        ? {
                                            ...l,
                                            options: [...(l.options ?? []), { label: "", cost: 0 }],
                                          }
                                        : l,
                                    ),
                                  )
                                }
                              >
                                + Add option (e.g. OEM / Original)
                              </Button>
                            </div>
                            {quotedProblems[i] && <p className="pl-8 text-xs text-destructive">{quotedProblems[i]}</p>}
                          </div>
                        ))}

                        {!quotedLines.some((l) => l.required) && (
                          <p className="rounded-md border border-destructive/40 bg-destructive/5 p-2 text-xs text-destructive">
                            Lock at least one required service (padlock icon). The client's approval of the required
                            service(s) is what moves the ticket to Proceed Repair — optional services left unticked will
                            simply stay pending.
                          </p>
                        )}

                        {(() => {
                          const approved = ((serviceData?.approvedServices ?? []) as string[]).map((s) =>
                            String(s)
                              .trim()
                              .toLowerCase()
                              .replace(/\s*\([^)]*\)\s*$/, ""),
                          );
                          const saved = normalizeQuotedBreakdown((serviceData as any)?.quotedBreakdown).map((l) =>
                            l.name.trim().toLowerCase(),
                          );
                          const unsavedNew = quotedLines.filter((l) => {
                            const n = l.name.trim().toLowerCase();
                            return n && !approved.includes(n) && !saved.includes(n);
                          });
                          const hasBaseline =
                            approved.length > 0 ||
                            saved.length > 0 ||
                            !!(serviceData as any)?.approvalLocked ||
                            !!(serviceData as any)?.clientApprovedAt;
                          if (!hasBaseline || unsavedNew.length === 0) return null;

                          return (
                            <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-300/60 bg-amber-50/60 px-2.5 py-1 text-xs font-medium text-amber-800">
                              <AlertTriangle className="h-3.5 w-3.5" />
                              {unsavedNew.length} unsaved new service line(s) — save to resend approval
                            </span>
                          );
                        })()}

                        <div className="flex flex-col gap-2 pt-1 text-sm sm:flex-row sm:items-center sm:justify-between">
                          <span className="break-words font-semibold">
                            Selected total: Php {quotedSelectedTotal(quotedLines).toFixed(2)}
                          </span>
                          <Button
                            type="button"
                            size="sm"
                            className="w-full whitespace-normal sm:w-auto"
                            onClick={() => {
                              const total = quotedSelectedTotal(quotedLines);
                              setUpdateServiceCost(total.toFixed(2));
                              const disc =
                                discountType === "percentage"
                                  ? (total * (parseFloat(discountValue) || 0)) / 100
                                  : parseFloat(discountValue) || 0;
                              setDiscountAmount(disc);
                              setFinalCost(calcFinal(total, disc, vatRequested));
                            }}
                          >
                            Apply to Service Cost
                          </Button>
                        </div>

                        {discountAmount > 0 && quotedLines.length > 1 && (
                          <p className="rounded-xl border border-border/60 bg-muted/40 px-3 py-2 text-xs leading-relaxed text-muted-foreground">
                            Bundle discount rule: {BUNDLE_DISCOUNT_NOTICE} The client sees this note on their tracking
                            page, and the discount is removed automatically if they approve only part of the quotation.
                          </p>
                        )}
                        </div>
                      </div>
                    )}
                  </div>

                  <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Pricing</p>
                  <div className="grid gap-x-4 gap-y-3 sm:grid-cols-2">
                    <div className="space-y-2">
                      <Label htmlFor="serviceCost">Service Cost:</Label>
                      <Input
                        id="serviceCost"
                        placeholder="Enter service cost"
                        value={updateServiceCost}
                        onChange={(e) => {
                          const cost = e.target.value;
                          setUpdateServiceCost(cost);
                          const costNum = sanitizeNumber(cost);

                          // Recalculate discount and final cost
                          let discount = 0;
                          if (discountType === "percentage") {
                            const percent = parseFloat(discountValue) || 0;
                            discount = (costNum * percent) / 100;
                          } else {
                            discount = parseFloat(discountValue) || 0;
                          }
                          setDiscountAmount(discount);
                          setFinalCost(calcFinal(costNum, discount, vatRequested));
                        }}
                      />
                    </div>

                    <div className="space-y-2">
                      <Label>Discount (Optional):</Label>
                      <div className="flex gap-2 mb-2">
                        <Button
                          type="button"
                          variant={discountType === "amount" ? "default" : "outline"}
                          size="sm"
                          onClick={() => {
                            setDiscountType("amount");
                            setDiscountValue("");
                            setDiscountAmount(0);
                            setFinalCost(calcFinal(sanitizeNumber(updateServiceCost), 0, vatRequested));
                          }}
                          className="flex-1"
                        >
                          Amount
                        </Button>
                        <Button
                          type="button"
                          variant={discountType === "percentage" ? "default" : "outline"}
                          size="sm"
                          onClick={() => {
                            setDiscountType("percentage");
                            setDiscountValue("");
                            setDiscountAmount(0);
                            setFinalCost(calcFinal(sanitizeNumber(updateServiceCost), 0, vatRequested));
                          }}
                          className="flex-1"
                        >
                          Percentage
                        </Button>
                      </div>

                      <div className="flex gap-2 items-center">
                        <Input
                          placeholder={discountType === "percentage" ? "Enter %" : "Enter Amount"}
                          value={discountValue}
                          type="number"
                          min="0"
                          step={discountType === "percentage" ? "0.01" : "1"}
                          max={discountType === "percentage" ? "100" : undefined}
                          onChange={(e) => {
                            const value = e.target.value;
                            setDiscountValue(value);

                            const costNum = sanitizeNumber(updateServiceCost);
                            let discount = 0;

                            if (discountType === "percentage") {
                              const percent = parseFloat(value) || 0;
                              discount = (costNum * percent) / 100;
                            } else {
                              discount = parseFloat(value) || 0;
                            }

                            setDiscountAmount(discount);
                            setFinalCost(calcFinal(costNum, discount, vatRequested));
                          }}
                          className="flex-1"
                        />
                        {discountType === "percentage" && discountValue && (
                          <div className="text-sm font-medium text-muted-foreground whitespace-nowrap">
                            = Php {discountAmount.toFixed(2)}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="space-y-2 rounded-md border border-border/60 p-3">
                      <label className="flex min-w-0 cursor-pointer items-start gap-2 text-sm font-medium">
                        <Checkbox
                          checked={vatRequested}
                          onCheckedChange={(checked) => {
                            const next = checked === true;
                            setVatRequested(next);
                            setFinalCost(calcFinal(sanitizeNumber(updateServiceCost), discountAmount, next));
                          }}
                          className="mt-0.5 h-5 w-5"
                        />
                        <span className="min-w-0 break-words">Requesting Invoice (Add VAT to Total Cost)</span>
                      </label>
                      {vatRequested && (
                        <p className="pl-6 text-sm font-semibold text-muted-foreground">
                          VAT (12%): Php {calcVat(sanitizeNumber(updateServiceCost), discountAmount, true).toFixed(2)}
                        </p>
                      )}
                    </div>

                    {!/^rto/i.test(String(serviceData?.status || "").trim()) && (
                    <div className="space-y-2 rounded-md border border-border/60 p-3">
                      <label className="flex min-w-0 cursor-pointer items-start gap-2 text-sm font-medium">
                        <Checkbox
                          checked={rushFee}
                          onCheckedChange={(checked) => {
                            const next = checked === true;
                            setRushFee(next);
                            setFinalCost(
                              calcFinal(sanitizeNumber(updateServiceCost), discountAmount, vatRequested, next),
                            );
                          }}
                          className="mt-0.5 h-5 w-5"
                        />
                        <span className="min-w-0 break-words">Rush Fee (Add 10% to Total Cost)</span>
                      </label>
                      {rushFee && (
                        <p className="pl-6 text-sm font-semibold text-muted-foreground">
                          Rush fee (10%): Php{" "}
                          {rushAmount(sanitizeNumber(updateServiceCost), discountAmount, true).toFixed(2)}
                        </p>
                      )}
                    </div>
                    )}

                    <div className="space-y-2">
                      <Label>Final Cost:</Label>
                      <div className="text-xl sm:text-2xl font-bold text-primary">Php {finalCost.toFixed(2)}</div>
                    </div>
                  </div>

                  <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Schedule</p>
                  <div className="grid gap-x-4 gap-y-3 sm:grid-cols-2">
                    <div className="space-y-2">
                      <Label htmlFor="timeFrame">Diagnostic Time Frame:</Label>
                      <Select value={updateTimeFrame} onValueChange={setUpdateTimeFrame}>
                        <SelectTrigger>
                          <SelectValue placeholder="Select time frame" />
                        </SelectTrigger>
                        <SelectContent>
                          {TIME_FRAME_OPTIONS.map((timeFrame) => (
                            <SelectItem key={timeFrame} value={timeFrame}>
                              {timeFrame}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor="repairTimeFrame">Repair Time Frame:</Label>
                      <Select value={updateRepairTimeFrame} onValueChange={setUpdateRepairTimeFrame}>
                        <SelectTrigger>
                          <SelectValue placeholder="Select time frame" />
                        </SelectTrigger>
                        <SelectContent>
                          {TIME_FRAME_OPTIONS.map((tf) => (
                            <SelectItem key={tf} value={tf}>
                              {tf}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor="targetDate">Estimated Target Date:</Label>
                      <Popover>
                        <PopoverTrigger asChild>
                          <Button
                            variant="outline"
                            disabled={!!(serviceData as any)?.deviceOutWithClient}
                            className={cn(
                              "w-full justify-start text-left font-normal",
                              !updateTargetDate && "text-muted-foreground",
                            )}
                          >
                            <CalendarIcon className="mr-2 h-4 w-4" />
                            {updateTargetDate ? format(updateTargetDate, "MM-dd-yyyy") : <span>Pick a date</span>}
                          </Button>
                        </PopoverTrigger>
                        <PopoverContent className="w-auto p-0" align="start">
                          <Calendar
                            mode="single"
                            selected={updateTargetDate}
                            onSelect={setUpdateTargetDate}
                            initialFocus
                            className={cn("p-3 pointer-events-auto")}
                          />
                        </PopoverContent>
                      </Popover>
                      {(() => {
                        // The database fills an empty target date from the time frame, and an automatic
                        // date follows the repair time frame until staff pick one.
                        if ((serviceData as any)?.deviceOutWithClient)
                          return (
                            <p className="text-xs text-muted-foreground">
                              No target date while the device is out with the client. When it's back, it's set from the time frame, counted from that day.
                            </p>
                          );
                        const saved = parseDateMMDDYYYY(serviceData.targetDate);
                        const unchanged =
                          !!updateTargetDate && !!saved && format(updateTargetDate, "yyyy-MM-dd") === format(saved, "yyyy-MM-dd");
                        const approvedAt = (serviceData as any)?.repairApprovedAt as string | undefined;
                        const approvedNote = approvedAt ? (
                          <p className="text-xs text-muted-foreground">
                            Approved {displayDate(approvedAt, "MMM dd, yyyy")}: the repair time frame counts from this day.
                          </p>
                        ) : null;
                        if (!updateTargetDate)
                          return <p className="text-xs text-muted-foreground">Leave it empty and it's filled in from the time frame when you save.</p>;
                        if (unchanged && (serviceData as any).targetDateAuto)
                          return (
                            <>
                              <p className="text-xs text-muted-foreground">
                                Set automatically from the time frame. It follows the repair time frame until you pick a date yourself.
                              </p>
                              {approvedNote}
                            </>
                          );
                        return approvedNote;
                      })()}
                    </div>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="adminNotes">Admin Notes (Customer):</Label>
                    <Textarea
                      id="adminNotes"
                      placeholder="Enter admin notes"
                      value={updateAdminNotes}
                      onChange={(e) => setUpdateAdminNotes(e.target.value)}
                      rows={4}
                    />
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="adminNotesInternal">Admin Notes (Internal):</Label>
                    <Textarea
                      id="adminNotesInternal"
                      placeholder="Enter internal admin notes"
                      value={updateAdminNotesInternal}
                      onChange={(e) => setUpdateAdminNotesInternal(e.target.value)}
                      rows={4}
                    />
                  </div>

                  <Button onClick={handleUpdate} disabled={isUpdatingClientInfo} className="w-full">
                    {isUpdatingClientInfo ? (
                      <>
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                        Updating...
                      </>
                    ) : (
                      "Update"
                    )}
                  </Button>
                </CardContent>
              </Card>
            </div>

            <ActivityTimeline serviceId={serviceData.serviceId} />
          </div>
        )}

        {/* Footer */}
        <div className="text-center mt-8 text-sm text-muted-foreground"></div>
      </div>
      <PdfViewerModal
        open={pdfModalOpen}
        onOpenChange={setPdfModalOpen}
        url={pdfModalUrl}
        title={pdfModalTitle}
        filename={pdfModalFilename}
      />

      <Dialog
        open={concernOpen}
        onOpenChange={(o) => {
          if (!concernSending) setConcernOpen(o);
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Raise a Concern</DialogTitle>
            <DialogDescription>
              {serviceData
                ? `${serviceData.serviceId} — ${serviceData.clientName}. This will notify: ${concernRecipientLabel}.`
                : "Search a service first."}
            </DialogDescription>
          </DialogHeader>
          <Textarea
            value={concernMessage}
            onChange={(e) => setConcernMessage(e.target.value.slice(0, 500))}
            placeholder="Describe your concern for the assigned technician..."
            rows={5}
          />
          <p className="text-xs text-muted-foreground">{concernMessage.length}/500</p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConcernOpen(false)} disabled={concernSending}>
              Cancel
            </Button>
            <Button onClick={handleSendConcern} disabled={concernSending || !concernMessage.trim() || !serviceData}>
              {concernSending ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Sending...
                </>
              ) : (
                "Send Concern"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={deleteDialogOpen}
        onOpenChange={(open) => {
          if (!isDeletingService) {
            setDeleteDialogOpen(open);
            if (!open) setDeleteConfirm("");
          }
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-destructive">Delete service permanently</DialogTitle>
            <DialogDescription>
              This removes the ticket, payments, linked records, and documents. This cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="delete-service-confirm">Type {serviceData?.serviceId} to confirm</Label>
            <Input
              id="delete-service-confirm"
              value={deleteConfirm}
              onChange={(event) => setDeleteConfirm(event.target.value)}
              placeholder={serviceData?.serviceId || "Service ID"}
              autoComplete="off"
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteDialogOpen(false)} disabled={isDeletingService}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={handleDeleteService}
              disabled={
                isDeletingService ||
                deleteConfirm.trim().toUpperCase() !== String(serviceData?.serviceId ?? "").toUpperCase()
              }
            >
              {isDeletingService ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Trash2 className="mr-2 h-4 w-4" />}
              Delete permanently
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* RTO reason — shown to the client on /track */}
      <Dialog open={rtoModalOpen} onOpenChange={(open) => { if (!isTogglingOnHold) setRtoModalOpen(open); }}>
        <DialogContent className="max-w-lg !flex-col max-h-[95dvh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Reason for {updateStatus}</DialogTitle>
            <DialogDescription>
              {/^RTO/i.test(updateStatus) && "Put the ticket On Hold, keeping its current repair status, or proceed with RTO. "}
              This reason is shown to the client on their tracking page. Please be clear and factual.
            </DialogDescription>
          </DialogHeader>
          <Textarea
            value={rtoReasonInput}
            onChange={(e) => setRtoReasonInput(e.target.value.slice(0, 700))}
            placeholder="e.g. Client opted not to proceed with the repair and requested the device back."
            rows={5}
          />
          <p className="text-xs text-muted-foreground">{rtoReasonInput.length}/700</p>
          {/^RTO/i.test(updateStatus) && (
            <div className="flex items-center justify-between gap-3">
              <Label htmlFor="rto-on-hold">On Hold</Label>
              <Switch id="rto-on-hold" checked={rtoOnHold} onCheckedChange={setRtoOnHold} disabled={isTogglingOnHold} />
            </div>
          )}
          <DialogFooter className="shrink-0 flex-wrap gap-2">
            <Button variant="outline" disabled={isTogglingOnHold} onClick={() => setRtoModalOpen(false)}>
              Cancel
            </Button>
            <Button
              disabled={!rtoReasonInput.trim() || isTogglingOnHold}
              onClick={() => {
                if (/^RTO/i.test(updateStatus) && rtoOnHold) {
                  void handleHoldInsteadOfRto();
                  return;
                }
                setRtoModalOpen(false);
                rtoConfirmRef.current = true;
                handleUpdate();
              }}
            >
              {isTogglingOnHold ? "Saving…" : /^RTO/i.test(updateStatus) && rtoOnHold ? "Save & put On Hold" : `Save reason & set ${updateStatus}`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Overdue target-date review — prompted when opening a past-target active ticket */}
      <Dialog open={targetReviewOpen} onOpenChange={setTargetReviewOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <AlertTriangle className="h-5 w-5 text-amber-500" />
              Target date has passed
            </DialogTitle>
            <DialogDescription>
              {serviceData?.serviceId} went past its target date
              {serviceData?.targetDate ? ` (${displayDate(serviceData.targetDate, "MMM dd, yyyy")})` : ""}.
              Set a new target date so overdue tracking stays accurate.
            </DialogDescription>
          </DialogHeader>
          <Popover>
            <PopoverTrigger asChild>
              <Button
                variant="outline"
                className={cn(
                  "w-full justify-start text-left font-normal",
                  !targetReviewDate && "text-muted-foreground",
                )}
              >
                <CalendarIcon className="mr-2 h-4 w-4" />
                {targetReviewDate ? format(targetReviewDate, "MM-dd-yyyy") : <span>Pick a date</span>}
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-auto p-0" align="start">
              <Calendar
                mode="single"
                selected={targetReviewDate}
                onSelect={setTargetReviewDate}
                initialFocus
                className={cn("p-3 pointer-events-auto")}
              />
            </PopoverContent>
          </Popover>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setTargetReviewOpen(false);
                const sid: string = serviceData?.serviceId || "";
                if (sid) void clearTargetReviewFlag(sid);
              }}
              disabled={savingTargetReview}
            >
              Keep current date
            </Button>
            <Button onClick={saveReviewedTargetDate} disabled={!targetReviewDate || savingTargetReview}>
              {savingTargetReview && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Save new target date
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Waiting for Parts still on while moving into repair / done repair */}
      <Dialog open={partsModalOpen} onOpenChange={setPartsModalOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Turn off Waiting for Parts?</DialogTitle>
            <DialogDescription>
              Moving this ticket to {updateStatus} usually means the parts are already available. Should the Waiting for
              Parts flag be turned off?
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setPartsModalOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="outline"
              onClick={() => {
                setPartsModalOpen(false);
                partsConfirmRef.current = true;
                clearPartsRef.current = false;
                handleUpdate();
              }}
            >
              Keep it on
            </Button>
            <Button
              onClick={() => {
                setPartsModalOpen(false);
                partsConfirmRef.current = true;
                clearPartsRef.current = true;
                handleUpdate();
              }}
            >
              Turn off & save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Release + payment happen in place so the page never navigates away. */}
      {serviceData?.serviceId && (
        <>
          <ConfirmReleaseModal
            manual={releaseModalOpen}
            prefillServiceId={serviceData.serviceId}
            onOpenChange={(open) => setReleaseModalOpen(open)}
            onReleased={() => {
              setServiceData((prev: any) =>
                prev ? { ...prev, isReleased: true, releasedAt: new Date().toISOString() } : prev,
              );
              void reloadTicket();
            }}
          />
          <TicketPaymentModal
            open={paymentModalOpen}
            onOpenChange={(o) => {
              setPaymentModalOpen(o);
              if (!o) {
                setPaymentPrepayment(false);
                setPaymentPresetType(undefined);
                setPaymentPresetAmount(undefined);
                setPosDocsKey((k) => k + 1);
              }
            }}
            serviceId={serviceData.serviceId}
            clientName={serviceData.clientName}
            device={[serviceData.deviceType, serviceData.brand, serviceData.deviceModel].filter(Boolean).join(" ")}
            finalCost={serviceData.finalCost}
            serviceCost={serviceData.serviceCost}
            partsCost={serviceData.partsCost}
            initialPayment={serviceData.initialPayment}
            presetType={paymentPresetType}
            presetAmount={paymentPresetAmount}
            prepaymentMode={paymentPrepayment}
            onRecorded={() => void reloadTicket()}
          />
        </>
      )}
    </DashboardLayout>
  );
};

export default ManageClient;
