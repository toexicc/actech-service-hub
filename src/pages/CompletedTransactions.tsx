import { useState, useEffect, useMemo, Fragment } from "react";
import { useNavigate } from "react-router-dom";
import { format, startOfDay } from "date-fns";
import { displayDate, parseManilaDate } from "@/lib/timezone";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Calendar as CalendarComponent } from "@/components/ui/calendar";
import { useToast } from "@/hooks/use-toast";
import { CalendarIcon, Loader2, RefreshCw } from "lucide-react";
import { cn } from "@/lib/utils";
import DashboardLayout from "@/components/DashboardLayout";
import { useDoneServices } from "@/hooks/useDoneServices";
import { ChevronRight } from "lucide-react";
import { ServiceBreakdownPanel } from "@/components/ServiceBreakdownPanel";
import { useAllServiceBreakdowns } from "@/hooks/useServiceBreakdowns";
import { useDisbursedPeriods, findPaidOutPeriod } from "@/hooks/useDisbursedPeriods";
import { useSearchParams } from "react-router-dom";
import { TallyLine } from "@/components/TallyLine";
import { useStaff } from "@/hooks/useStaff";

import { isAssignedTo } from "@/lib/technicianMatch";
import { TicketFlagChips } from "@/components/workspace/TicketFlagChips";
import { ServicePreviewButton } from "@/components/ServicePreviewButton";
import { CutoffPresets } from "@/components/CutoffPresets";
import { useWindowTally } from "@/hooks/useWindowTally";
import { useTicketPayments } from "@/hooks/useTicketPayments";
import { Switch } from "@/components/ui/switch";
import { belongsToPayoutCutoff, isCarriedTicket, ticketPaidPeriod } from "@/lib/payoutCarryForward";


const CompletedTransactions = () => {
  const navigate = useNavigate();
  const { toast } = useToast();
  const userRole = sessionStorage.getItem("userRole");

  useEffect(() => {
    if (!sessionStorage.getItem("authenticated")) {
      navigate("/");
    }
    if (userRole !== "management") {
      navigate("/menu", { replace: true });
    }
  }, [navigate, userRole]);

  const { data: services = [], isLoading, refetch } = useDoneServices();
  const [technicianFilter, setTechnicianFilter] = useState("all");
  const [departmentFilter, setDepartmentFilter] = useState("all");
  const [startDate, setStartDate] = useState<Date | undefined>();
  const [endDate, setEndDate] = useState<Date | undefined>();
  const [searchParams] = useSearchParams();
  const { data: disbursedPeriods = [] } = useDisbursedPeriods();
  const [includePriorCutoffs, setIncludePriorCutoffs] = useState(true);
  const { data: staffData = [] } = useStaff();
  const serviceBasedNames = useMemo(
    () => staffData.filter((s) => s.status?.toLowerCase() === "active" && !(Number(String(s.salary ?? "").replace(/[^0-9.]/g, "")) > 0)).map((s) => s.name.trim()).filter(Boolean),
    [staffData],
  );

  // Deep link from Salary Disbursement: ?technician=&from=&to= preselects the
  // same payout window so fixing an allocation is one click. ?issues=1 narrows
  // the list to only the tickets flagged as not ready for payout.
  const [issuesOnly, setIssuesOnly] = useState(false);
  useEffect(() => {
    const from = searchParams.get("from");
    const to = searchParams.get("to");
    const tech = searchParams.get("technician");
    if (from) setStartDate(new Date(`${from}T00:00:00`));
    if (to) setEndDate(new Date(`${to}T00:00:00`));
    if (tech) setTechnicianFilter(tech);
    const carry = searchParams.get("carry");
    if (carry === "1") setIncludePriorCutoffs(true);
    else if (carry === "0") setIncludePriorCutoffs(false);
    if (searchParams.get("issues") === "1") {
      setIssuesOnly(true);
      setPaidFilter("all"); // an unpaid ticket can also be missing its allocation
    }
  }, [searchParams]);
  const [commissionRate, setCommissionRate] = useState(0);
  // Which date the range filter reads: completion date (default) or intake date.
  const [dateBasis, setDateBasis] = useState<"completed" | "received">("completed");
  // Paid-only view: only fully paid tickets show by default, as requested.
  const [paidFilter, setPaidFilter] = useState<"paid" | "unpaid" | "all">("paid");
  
  const [expandedRow, setExpandedRow] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const PAGE_SIZE = 10;

  const filteredServices = useMemo(() => {
    return services.filter((service) => {
      // Technician filter — match if the tech is among the assigned technicians
      if (technicianFilter !== "all" && !(service.technicianList ?? []).includes(technicianFilter)) {
        return false;
      }

      // Department filter — match if the department is among the assigned departments
      if (departmentFilter !== "all" && !(service.departmentList ?? []).includes(departmentFilter)) {
        return false;
      }

      // Date range filter — completion date by default, intake date when the
      // basis toggle is switched so this page can be matched against Reports.
      if (startDate || endDate) {
        if (includePriorCutoffs && dateBasis === "completed" && startDate && endDate) {
          const start = format(startDate, "yyyy-MM-dd");
          const end = format(endDate, "yyyy-MM-dd");
          if (!belongsToPayoutCutoff(service.serviceId, service.timestamp, start, end, disbursedPeriods)) return false;
          if (isCarriedTicket(service.timestamp, start) && !ticketPaidPeriod(disbursedPeriods, service.serviceId)
            && !serviceBasedNames.some((name) => isAssignedTo(service.technician, name))) return false;
          return true;
        }
        const anchor = dateBasis === "received" ? service.dateReceived : service.timestamp;
        const parsed = parseManilaDate(anchor || "");
        if (!parsed) return false;
        const day = startOfDay(parsed);
        if (startDate && day < startOfDay(startDate)) return false;
        if (endDate && day > startOfDay(endDate)) return false;
      }


      return true;
    });
  }, [services, technicianFilter, departmentFilter, startDate, endDate, dateBasis, includePriorCutoffs, disbursedPeriods, serviceBasedNames]);

  // Actual allocations saved in the breakdown panel drive commissions.
  const {
    data: breakdownMap = {},
    isFetching: breakdownsFetching,
    isSuccess: breakdownsLoaded,
  } = useAllServiceBreakdowns(
    useMemo(() => filteredServices.map((s) => s.serviceId).filter(Boolean), [filteredServices]),
  );
  // Only tickets worked by commission (service-based) staff can be "not ready
  // for payout" — fixed-salary staff tickets never need an allocation.
  // Cash actually received per ticket — one bulk query for the filtered list.
  const {
    data: paymentTotals,
    isFetching: paymentsFetching,
    isError: paymentsError,
    refetch: refetchPayments,
  } = useTicketPayments(
    useMemo(() => filteredServices.map((s) => s.serviceId).filter(Boolean), [filteredServices]),
  );
  // Until the payment totals are in, nothing can be classified as paid or
  // unpaid — the table waits instead of showing an empty, zeroed page. When
  // the filtered list is empty the payments query never runs (enabled: ids >
  // 0), so treat payments as ready to let the "no tickets" state show.
  const paymentsReady = (!!paymentTotals || filteredServices.length === 0) && !paymentsFetching;
  const collectedFor = (serviceId: string) => paymentTotals?.[serviceId] ?? 0;

  // A ticket is fully paid when payments (less refunds) reach its billable
  // amount (quoted price minus discount). Paid is the default view, as
  // requested; unpaid and all are one tab away.
  const isFullyPaid = (service: (typeof services)[number]) => {
    const billable = (service.quotedPrice || 0) - (service.discount || 0);
    return collectedFor(service.serviceId) >= billable - 0.01;
  };

  const visibleServices = useMemo(() => {
    let list = filteredServices;
    if (paidFilter !== "all") {
      list = list.filter((s) =>
        paidFilter === "paid" ? isFullyPaid(s) : !isFullyPaid(s),
      );
    }
    // Payout-readiness filter: only tickets worked by a commission-based
    // technician that are still missing an allocation or a parts cost — the
    // same checks Salary Disbursement warns about. It waits for the
    // allocations to load, otherwise every ticket would look unallocated.
    if (issuesOnly) {
      if (!breakdownsLoaded || breakdownsFetching) return [];
      list = list.filter((s) => {
        const paysCommission = serviceBasedNames.some((n) => isAssignedTo(s.technician, n));
        if (!paysCommission) return false;
        // Blank parts cost means "no parts yet" and counts as zero — only a
        // missing commission allocation makes a ticket not ready for payout.
        return !(breakdownMap[s.serviceId] ?? []).some((line) => line.cost > 0)
          && !ticketPaidPeriod(disbursedPeriods, s.serviceId);
      });
    }
    return list;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    filteredServices,
    paidFilter,
    paymentTotals,
    issuesOnly,
    breakdownMap,
    breakdownsLoaded,
    breakdownsFetching,
    serviceBasedNames,
    disbursedPeriods,
  ]);

  const allocatedFor = (serviceId: string) =>
    (breakdownMap[serviceId] ?? []).reduce((s, r) => s + (Number(r.cost) || 0), 0);
  const hasAllocation = (serviceId: string) => (breakdownMap[serviceId] ?? []).length > 0;

  // Single source of truth: no hidden department formulas.
  // Profit = quoted price - discount - parts cost. Commission = profit x rate%.
  const computeRow = (service: (typeof services)[number]) => {
    const partsCost = service.partsCost || 0;
    const discount = service.discount || 0;
    const profit = (service.quotedPrice || 0) - discount - partsCost;
    const allocated = hasAllocation(service.serviceId);
    const commission = allocated
      ? allocatedFor(service.serviceId)
      : Math.max(0, (profit * (commissionRate || 0)) / 100);
    return { partsCost, discount, profit, allocated, commission };
  };

  const financialSummary = useMemo(() => {
    let totalCommission = 0;
    let totalCosts = 0;
    let totalDiscounts = 0;
    let grossSales = 0;
    let collected = 0;

    visibleServices.forEach((service) => {
      const { partsCost, discount, commission } = computeRow(service);
      grossSales += service.quotedPrice || 0;
      totalDiscounts += discount;
      totalCosts += partsCost;
      totalCommission += commission;
      collected += collectedFor(service.serviceId);
    });

    const netProfit = grossSales - totalDiscounts - totalCosts;
    const billable = grossSales - totalDiscounts;

    return {
      grossSales,
      totalDiscounts,
      totalCosts,
      netProfit,
      commission: totalCommission,
      profitAfterCommission: netProfit - totalCommission,
      billable,
      collected,
      unpaid: Math.max(0, billable - collected),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visibleServices, commissionRate, breakdownMap, paymentTotals]);



  // Reset to the first page whenever the filters change the result set.
  useEffect(() => {
    setPage(1);
  }, [technicianFilter, departmentFilter, startDate, endDate, paidFilter, includePriorCutoffs, issuesOnly]);

  const totalPages = Math.max(1, Math.ceil(visibleServices.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const pagedServices = useMemo(
    () => visibleServices.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE),
    [visibleServices, currentPage],
  );

  const uniqueTechnicians = useMemo(() => {
    return Array.from(new Set(services.flatMap((s) => s.technicianList ?? []))).filter(Boolean).sort();
  }, [services]);

  const uniqueDepartments = useMemo(() => {
    return Array.from(new Set(services.flatMap((s) => s.departmentList ?? []))).filter(Boolean).sort();
  }, [services]);

  return (
    <DashboardLayout>
      <div className="p-6 lg:p-8 animate-fade-in">
        <div className="mb-6">
          <h1 className="text-3xl font-bold text-foreground">Completed Services</h1>
          <p className="text-muted-foreground">
            Quoted value of completed work —{" "}
            {dateBasis === "completed" ? "by completion date" : "by intake date"}. Cash actually collected lives in the
            POS Transaction Tracker.
          </p>
        </div>

        {/* Financial Summary Cards */}
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4 mb-6">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">Gross Sales</CardTitle>
            </CardHeader>
            <CardContent>
          <div className="text-xl sm:text-2xl font-bold text-green-600">
            ₱{financialSummary.grossSales.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">Collected</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-xl sm:text-2xl font-bold text-emerald-600">
                ₱{financialSummary.collected.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </div>
              <p className="mt-1 text-[10px] text-muted-foreground">Payments received on these tickets</p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">Unpaid</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-xl sm:text-2xl font-bold text-rose-600">
                ₱{financialSummary.unpaid.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </div>
              <p className="mt-1 text-[10px] text-muted-foreground">Billable value less collected</p>
            </CardContent>
          </Card>


          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">Total Discounts</CardTitle>
            </CardHeader>
            <CardContent>
          <div className="text-xl sm:text-2xl font-bold text-amber-600">
            ₱{financialSummary.totalDiscounts.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">Total Costs</CardTitle>
            </CardHeader>
            <CardContent>
          <div className="text-xl sm:text-2xl font-bold text-red-600">
            ₱{financialSummary.totalCosts.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">Net Profit</CardTitle>
            </CardHeader>
            <CardContent>
          <div className="text-xl sm:text-2xl font-bold text-blue-600">
            ₱{financialSummary.netProfit.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">
                Commission
              </CardTitle>
            </CardHeader>
            <CardContent>
          <div className="text-xl sm:text-2xl font-bold text-orange-600">
            ₱{financialSummary.commission.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">Final Profit</CardTitle>
            </CardHeader>
            <CardContent>
          <div className="text-xl sm:text-2xl font-bold text-purple-600">
            ₱{financialSummary.profitAfterCommission.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </div>
            </CardContent>
          </Card>
        </div>

        {/* Filters */}
        <Card className="mb-6">
          <CardHeader>
            <CardTitle>Filters</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-5">
              <div className="space-y-2">
                <Label>Commission Rate (% of profit)</Label>
                <Input
                  type="number"
                  value={commissionRate}
                  onChange={(e) => setCommissionRate(parseFloat(e.target.value) || 0)}
                  min="0"
                  max="100"
                  step="0.5"
                />
                <p className="text-xs text-muted-foreground">
                  Applied to Quoted Price − Discount − Parts Cost for the filtered tickets.
                </p>
              </div>


              <div className="space-y-2">
                <Label>Technician</Label>
                <Select value={technicianFilter} onValueChange={setTechnicianFilter}>
                  <SelectTrigger>
                    <SelectValue placeholder="All Technicians" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Technicians</SelectItem>
                    {uniqueTechnicians.map((tech) => (
                      <SelectItem key={tech} value={tech}>
                        {tech}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label>Department</Label>
                <Select value={departmentFilter} onValueChange={setDepartmentFilter}>
                  <SelectTrigger>
                    <SelectValue placeholder="All Departments" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Departments</SelectItem>
                    <SelectItem value="Laptop (Daily Repairs)">Laptop (Daily Repairs)</SelectItem>
                    <SelectItem value="Laptop (Screens)">Laptop (Screens)</SelectItem>
                    <SelectItem value="Laptop (Logic Board)">Laptop (Logic Board)</SelectItem>
                    <SelectItem value="Mobile (Daily Repairs)">Mobile (Daily Repairs)</SelectItem>
                    <SelectItem value="Mobile (Logic Board)">Mobile (Logic Board)</SelectItem>
                    <SelectItem value="Others">Others</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label>Date Basis</Label>
                <Select value={dateBasis} onValueChange={(v) => setDateBasis(v as "completed" | "received")}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="completed">Completion date</SelectItem>
                    <SelectItem value="received">Intake date (matches Reports)</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2 lg:col-span-2">
                <Label>Date Range</Label>
                <div className="flex gap-2">
                  <Popover>
                    <PopoverTrigger asChild>
                      <Button variant="outline" className="flex-1 justify-start text-left font-normal">
                        <CalendarIcon className="mr-2 h-4 w-4" />
                        {startDate ? format(startDate, "MMM dd, yyyy") : "Start"}
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent className="w-auto p-0 bg-background z-50" align="start">
                      <CalendarComponent mode="single" selected={startDate} onSelect={setStartDate} />
                    </PopoverContent>
                  </Popover>
                  <Popover>
                    <PopoverTrigger asChild>
                      <Button variant="outline" className="flex-1 justify-start text-left font-normal">
                        <CalendarIcon className="mr-2 h-4 w-4" />
                        {endDate ? format(endDate, "MMM dd, yyyy") : "End"}
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent className="w-auto p-0 bg-background z-50" align="start">
                      <CalendarComponent mode="single" selected={endDate} onSelect={setEndDate} />
                    </PopoverContent>
                  </Popover>
                </div>
              </div>
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-2">
              <Button
                variant="outline"
                onClick={() => {
                  setTechnicianFilter("all");
                  setDepartmentFilter("all");
                  setStartDate(undefined);
                  setEndDate(undefined);
                  setCommissionRate(0);
                }}
              >
                Clear All Filters
              </Button>
              <Button variant="outline" size="icon" onClick={() => refetch()} disabled={isLoading} title="Reload table">
                <RefreshCw className={`h-4 w-4 ${isLoading ? "animate-spin" : ""}`} />
              </Button>
              <CutoffPresets
                className="ml-auto"
                onApply={(s, e) => {
                  setDateBasis("completed");
                  setStartDate(s);
                  setEndDate(e);
                  setIncludePriorCutoffs(true);
                }}
              />
            </div>
            {dateBasis === "completed" && startDate && endDate && (
              <div className="mt-3 flex flex-wrap items-center gap-3 text-sm">
                <Switch id="include-prior-cutoffs" checked={includePriorCutoffs} onCheckedChange={setIncludePriorCutoffs} />
                <Label htmlFor="include-prior-cutoffs">Prior cutoffs</Label>
                {includePriorCutoffs && <span className="text-muted-foreground">{filteredServices.filter((s) => isCarriedTicket(s.timestamp, format(startDate, "yyyy-MM-dd"))).length} carried forward</span>}
              </div>
            )}
          </CardContent>
        </Card>

        {!(includePriorCutoffs && dateBasis === "completed" && startDate && endDate) && <TallyLine start={startDate} end={endDate} />}


        {/* Services Table */}
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 flex-wrap">
                <CardTitle>Completed Services ({visibleServices.length})</CardTitle>
                {issuesOnly && (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 text-amber-900 border border-amber-300 px-2.5 py-1 text-xs font-medium">
                    Needs attention: missing commission or parts cost
                    <button
                      type="button"
                      aria-label="Show all tickets"
                      className="hover:text-amber-950"
                      onClick={() => setIssuesOnly(false)}
                    >
                      ×
                    </button>
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1 rounded-lg border p-1">
                {([
                  { k: "paid", l: "Paid" },
                  { k: "unpaid", l: "Unpaid" },
                  { k: "all", l: "All" },
                ] as const).map((t) => (
                  <Button
                    key={t.k}
                    size="sm"
                    variant={paidFilter === t.k ? "default" : "ghost"}
                    onClick={() => setPaidFilter(t.k)}
                  >
                    {t.l}
                  </Button>
                ))}
              </div>
            </div>
          </CardHeader>
          <CardContent>
            {isLoading || (paidFilter !== "all" && !paymentsReady && !paymentsError) ? (
              <div className="flex justify-center items-center py-8">
                <Loader2 className="h-8 w-8 animate-spin text-blue-600" />
              </div>
            ) : paymentsError ? (
              <div className="py-8 text-center space-y-3">
                <p className="text-muted-foreground">
                  Payment records could not be loaded, so paid and unpaid cannot be told apart right now.
                </p>
                <Button variant="outline" size="sm" onClick={() => refetchPayments()}>
                  Try again
                </Button>
              </div>
            ) : visibleServices.length === 0 ? (
              <p className="text-center text-muted-foreground py-8">
                {paidFilter === "paid"
                  ? "No fully paid completed services in this view"
                  : paidFilter === "unpaid"
                    ? "No unpaid completed services — everything is settled"
                    : "No completed transactions found"}
              </p>
            ) : (
              <div className="rounded-md border overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-8"></TableHead>
                      <TableHead>Service ID</TableHead>
                      <TableHead>Date</TableHead>
                      <TableHead>Client</TableHead>
                      <TableHead>Technician</TableHead>
                      <TableHead>Department</TableHead>
                      <TableHead className="text-right">Quoted Price</TableHead>
                      <TableHead className="text-right">Discount</TableHead>
                      <TableHead className="text-right">Collected</TableHead>
                      <TableHead className="text-right">Parts Cost</TableHead>
                      <TableHead className="text-right">Profit</TableHead>
                      <TableHead className="text-right">Commission</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {pagedServices.map((service) => {
                      const { partsCost, discount, profit, allocated, commission } = computeRow(service);
                      const isOpen = expandedRow === service.serviceId;
                      const techList = (service.technician || "").split(",").map((s) => s.trim()).filter(Boolean);
                      const paidOut = findPaidOutPeriod(disbursedPeriods, service.serviceId);
                      return (
                        <Fragment key={service.serviceId}>
                        <TableRow
                          className="cursor-pointer"
                          onClick={() => setExpandedRow(isOpen ? null : service.serviceId)}
                        >
                          <TableCell>
                            <ChevronRight className={cn("h-4 w-4 transition-transform", isOpen && "rotate-90")} />
                          </TableCell>
                          <TableCell className="font-medium">
                            <div className="flex items-center gap-1">
                              {service.serviceId}
                              <span onClick={(e) => e.stopPropagation()}>
                                <ServicePreviewButton serviceId={service.serviceId} />
                              </span>
                            </div>
                            <TicketFlagChips
                              service={service}
                              showWithinDay={false}
                              hideReleased
                              disbursed={!!paidOut}
                              collected={collectedFor(service.serviceId)}
                              className="mt-1"
                            />
                          </TableCell>
                          <TableCell>
                            {service.timestamp ? displayDate(service.timestamp, "MM/dd/yyyy, hh:mm a") : "N/A"}
                            {includePriorCutoffs && dateBasis === "completed" && startDate && isCarriedTicket(service.timestamp, format(startDate, "yyyy-MM-dd")) && (
                              <p className="text-xs font-medium text-primary">Carried forward</p>
                            )}
                          </TableCell>
                          <TableCell>{service.clientName}</TableCell>
                          <TableCell>{service.technician}</TableCell>
                          <TableCell>{service.department}</TableCell>
                      <TableCell className="text-right">₱{(service.quotedPrice || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</TableCell>
                      <TableCell className="text-right">₱{discount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</TableCell>
                      <TableCell className="text-right text-emerald-600">₱{collectedFor(service.serviceId).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</TableCell>
                      <TableCell className="text-right">{partsCost > 0 ? `₱${partsCost.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : <span className="text-muted-foreground">No parts yet</span>}</TableCell>
                      <TableCell className={cn("text-right font-medium", profit >= 0 ? "text-green-600" : "text-red-600")}>
                        ₱{profit.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </TableCell>
                          <TableCell className="text-right" onClick={(e) => e.stopPropagation()}>
                            <span
                              className="text-orange-600 font-medium"
                              title={allocated ? "Manually allocated in the service breakdown — overrides the rate" : "Profit x commission rate"}
                            >
                              ₱{commission.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </span>
                            {allocated && (
                              <span className="ml-2 text-[10px] uppercase tracking-wider px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-600 align-middle">
                                Allocated
                              </span>
                            )}
                          </TableCell>


                        </TableRow>
                        {isOpen && (
                          <TableRow key={`${service.serviceId}-expand`}>
                            <TableCell colSpan={12} className="bg-muted/10">
                              <ServiceBreakdownPanel
                                serviceId={service.serviceId}
                                totalCost={(service.quotedPrice || 0) - discount}
                                defaultTechnicians={techList}
                                partsCost={partsCost}
                                commissionRate={commissionRate}
                                locked={!!paidOut}
                                canUnlock
                                lockNote={
                                  paidOut
                                    ? `${paidOut.staffName} was already disbursed for ${paidOut.label}.`
                                    : undefined
                                }
                              />
                            </TableCell>
                          </TableRow>
                        )}

                        </Fragment>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            )}
            {!isLoading && visibleServices.length > PAGE_SIZE && (
              <div className="flex flex-wrap items-center justify-between gap-3 pt-4">
                <p className="text-sm text-muted-foreground">
                  Showing {(currentPage - 1) * PAGE_SIZE + 1}–
                  {Math.min(currentPage * PAGE_SIZE, visibleServices.length)} of {visibleServices.length}
                </p>
                <div className="flex items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    disabled={currentPage <= 1}
                  >
                    Previous
                  </Button>
                  <span className="text-sm text-muted-foreground">
                    Page {currentPage} of {totalPages}
                  </span>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    disabled={currentPage >= totalPages}
                  >
                    Next
                  </Button>
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        <div className="text-center mt-8 text-sm text-muted-foreground">
          
        </div>
      </div>
    </DashboardLayout>
  );
};

export default CompletedTransactions;
