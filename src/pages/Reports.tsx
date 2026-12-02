import { useMemo, useState } from "react";
import DashboardLayout from "@/components/DashboardLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Progress } from "@/components/ui/progress";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { MultiSelect } from "@/components/ui/multi-select";
import { useServices, mapServiceRow } from "@/hooks/useServices";
import { fetchReportPages, reportBounds, inReportPeriod as inPeriod } from "@/lib/reportData";
import { csvFilename, downloadSectionedCsv, type CsvSection } from "@/lib/csvExport";
import { useClosedDates } from "@/hooks/useClosedDates";
import { useServiceStatusLogs } from "@/hooks/useServiceStatusLogs";
import { useStaff } from "@/hooks/useStaff";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { classifyStatus } from "@/lib/serviceStatus";
import { cn } from "@/lib/utils";
import { TallyLine } from "@/components/TallyLine";
import { CutoffPresets } from "@/components/CutoffPresets";
import {
  ResponsiveContainer,
  ComposedChart,
  BarChart,
  Bar,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  PieChart,
  Pie,
  Cell,
  AreaChart,
  Area,
} from "recharts";
import {
  BarChart3,
  CheckCircle,
  Clock,
  TrendingUp,
  TrendingDown,
  Wrench,
  Smartphone,
  AlertTriangle,
  CalendarIcon,
  Users,
  Receipt,
  Download,
} from "lucide-react";
import {
  Period,
  monthPeriod,
  lastMonths,
  previousPeriod,
  toDate,
  peso,
  compactPeso,
  formatHours,
  pct,
  delta,
  pickBucketMode,
  bucketKey,
  bucketLabel,
  buildTimings,
  buildActorOutput,
  isReportableActor,
  bucketTurnaround,
  avg,
  startOfDay,
  endOfDay,
} from "@/lib/reportMetrics";

type FilterMode = "month" | "range" | "preset";
type PresetKey = "today" | "yesterday" | "7" | "30" | "90" | "month" | "year" | "all";

const REPORT_SALES_TYPES = new Set(["down payment", "full payment", "partial payment"]);
const REPORT_EXPENSE_TYPES = new Set([
  "parts inventory",
  "rent",
  "miscellaneous expense",
  "salary disbursement",
]);


const CHART_COLORS = [
  "hsl(var(--primary))",
  "hsl(var(--info))",
  "hsl(var(--success))",
  "hsl(var(--warning))",
  "hsl(var(--destructive))",
  "hsl(var(--accent-foreground))",
  "hsl(var(--muted-foreground))",
];

const axisProps = {
  stroke: "hsl(var(--muted-foreground))",
  fontSize: 11,
  tickLine: false,
  axisLine: false,
};

const tooltipStyle = {
  background: "hsl(var(--popover))",
  border: "1px solid hsl(var(--border))",
  borderRadius: 12,
  fontSize: 12,
  color: "hsl(var(--popover-foreground))",
};

const Panel = ({
  title,
  icon,
  hint,
  className,
  children,
}: {
  title: string;
  icon?: React.ReactNode;
  hint?: string;
  className?: string;
  children: React.ReactNode;
}) => (
  <Card className={cn("border-border/60 bg-[hsl(var(--surface-glass))] backdrop-blur-xl rounded-2xl min-w-0 overflow-hidden", className)}>
    <CardHeader className="pb-2">
      <CardTitle className="flex items-center gap-2 text-base">
        {icon}
        {title}
      </CardTitle>
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </CardHeader>
    <CardContent className="min-w-0">{children}</CardContent>
  </Card>
);

const KpiCard = ({
  label,
  value,
  sub,
  change,
  tone = "primary",
  icon,
  invert,
}: {
  label: string;
  value: string;
  sub?: string;
  change?: number | null;
  tone?: string;
  icon?: React.ReactNode;
  invert?: boolean;
}) => {
  const good = change === null || change === undefined ? null : invert ? change <= 0 : change >= 0;
  return (
    <div className="stat-card">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</p>
          <p className="mt-2 text-2xl font-bold tracking-tight text-foreground">{value}</p>
          <div className="mt-1 flex items-center gap-2">
            {change !== null && change !== undefined && (
              <span
                className={cn(
                  "inline-flex items-center gap-1 text-xs font-semibold",
                  good ? "text-success" : "text-destructive",
                )}
              >
                {good ? <TrendingUp className="h-3 w-3" /> : <TrendingDown className="h-3 w-3" />}
                {Math.abs(change).toFixed(1)}%
              </span>
            )}
            {sub && <span className="text-xs text-muted-foreground">{sub}</span>}
          </div>
        </div>
        {icon && (
          <div
            className={cn(
              "flex h-10 w-10 shrink-0 items-center justify-center rounded-xl",
              tone === "success" && "bg-success/10 text-success",
              tone === "warning" && "bg-warning/10 text-warning",
              tone === "destructive" && "bg-destructive/10 text-destructive",
              tone === "info" && "bg-info/10 text-info",
              tone === "primary" && "bg-primary/10 text-primary",
            )}
          >
            {icon}
          </div>
        )}
      </div>
    </div>
  );
};

const Reports = () => {
  const months = useMemo(() => lastMonths(12), []);
  const [mode, setMode] = useState<FilterMode>("month");
  const [monthKey, setMonthKey] = useState(`${months[0].year}-${months[0].month}`);
  const [preset, setPreset] = useState<PresetKey>("30");
  const [rangeFrom, setRangeFrom] = useState<Date | undefined>();
  const [rangeTo, setRangeTo] = useState<Date | undefined>();
  // Anchor tickets to the period by intake date (default) or completion date.
  const [scopeBasis, setScopeBasis] = useState<"received" | "completed">("completed");
  const [outputRole, setOutputRole] = useState<"all" | "admin" | "management" | "technician">("all");
  const [outputSort, setOutputSort] = useState<"moves" | "completed" | "drivenEndToEnd">("moves");
  const [selectedStaff, setSelectedStaff] = useState<string[]>([]);

  const { data: activeData = [], isLoading: loadingActive } = useServices();


  const { data: closedDates = [] } = useClosedDates();
  const { data: staffList = [] } = useStaff();


  const period: Period = useMemo(() => {
    if (mode === "month") {
      const [y, m] = monthKey.split("-").map((n) => parseInt(n, 10));
      return monthPeriod(y, m);
    }
    if (mode === "range") {
      // A single clicked day is a valid one-day range — apply it right away
      // instead of silently widening the report to all time.
      const from = rangeFrom;
      const to = rangeTo ?? rangeFrom;
      if (from && to) {
        const a = from <= to ? from : to;
        const b = from <= to ? to : from;
        const same = a.toDateString() === b.toDateString();
        return {
          start: startOfDay(a),
          end: endOfDay(b),
          label: same
            ? a.toLocaleDateString("en-US")
            : `${a.toLocaleDateString("en-US")} – ${b.toLocaleDateString("en-US")}`,
        };
      }
    }
    const now = new Date();
    if (mode === "range" || preset === "30") {
      const start = new Date();
      start.setDate(start.getDate() - 30);
      return { start: startOfDay(start), end: endOfDay(now), label: "Last 30 days" };
    }
    if (preset === "all") return { start: null, end: null, label: "All time" };
    if (preset === "today") {
      return { start: startOfDay(now), end: endOfDay(now), label: "Today" };
    }
    if (preset === "yesterday") {
      const y = new Date(now);
      y.setDate(y.getDate() - 1);
      return { start: startOfDay(y), end: endOfDay(y), label: "Yesterday" };
    }
    if (preset === "month") return monthPeriod(now.getFullYear(), now.getMonth());
    if (preset === "year") {
      return { start: new Date(now.getFullYear(), 0, 1), end: endOfDay(now), label: `${now.getFullYear()}` };
    }
    const start = new Date();
    start.setDate(start.getDate() - parseInt(preset, 10));
    return { start: startOfDay(start), end: endOfDay(now), label: `Last ${preset} days` };
  }, [mode, monthKey, preset, rangeFrom, rangeTo]);

  // Load both selected and comparison periods, without a global row limit.
  const comparisonPeriod = useMemo(() => previousPeriod(period), [period]);
  const bounds = reportBounds({ ...period, start: comparisonPeriod?.start ?? period.start });
  const { data: transactions = [], isLoading: loadingTransactions, isError: transactionsFailed } = useQuery({
    queryKey: ["transactions", "reports", bounds.start, bounds.end],
    queryFn: async () => {
      const rows = await fetchReportPages((from, to) => {
        let query = supabase.from("transactions")
          .select("id,type,amount,category,status,payment_method,transaction_date")
          .order("transaction_date", { ascending: false }).order("id")
          .range(from, to);
        if (bounds.start) query = query.gte("transaction_date", bounds.start);
        if (bounds.end) query = query.lte("transaction_date", bounds.end);
        return query;
      });
      return rows.map((t) => ({
        type: t.type, amount: Number(t.amount ?? 0), category: t.category ?? "",
        status: t.status ?? "", paymentMethod: t.payment_method ?? "",
        transactionDate: t.transaction_date,
      }));
    },
    staleTime: 30 * 1000,
  });
  const { data: expenses = [], isLoading: loadingExpenses, isError: expensesFailed } = useQuery({
    queryKey: ["expenses", "reports", bounds.start, bounds.end],
    queryFn: async () => {
      const rows = await fetchReportPages((from, to) => {
        let query = supabase.from("expenses").select("id,amount,category,expense_date")
          .order("expense_date", { ascending: false }).order("id").range(from, to);
        if (bounds.start) query = query.gte("expense_date", bounds.start);
        if (bounds.end) query = query.lte("expense_date", bounds.end);
        return query;
      });
      return rows.map((e) => ({ amount: Number(e.amount ?? 0), category: e.category ?? "Uncategorized", expenseDate: e.expense_date }));
    },
    staleTime: 30 * 1000,
  });
  const { data: completedData = [], isLoading: loadingCompleted, isError: completedFailed } = useQuery({
    queryKey: ["services", "reports", bounds.start, bounds.end],
    queryFn: async () => {
      const rows = await fetchReportPages((from, to) => {
        let query = supabase.from("services")
          .select("service_id,status,priority,source,date_received,created_at,date_completed,last_updated,target_date,final_cost,total_cost,parts_cost,discount,technicians,technician_departments,admin_reps,receiving_staff,device_type,brand,model,client_name,service,waiting_for_parts")
          .eq("status", "Completed").order("date_completed", { ascending: false }).order("service_id")
          .range(from, to);
        if (bounds.start && bounds.end) {
          // Include intake-scoped tickets AND work completed now from older intakes.
          query = query.or(`and(date_received.gte.${bounds.start},date_received.lte.${bounds.end}),and(date_completed.gte.${bounds.start},date_completed.lte.${bounds.end}),and(date_completed.is.null,last_updated.gte.${bounds.start},last_updated.lte.${bounds.end})`);
        }
        return query;
      });
      return rows.map(mapServiceRow);
    },
    staleTime: 60 * 1000,
  });
  const {
    data: statusLogs = [], isLoading: loadingLogs, isError: logsFailed, refetch: refetchLogs,
  } = useServiceStatusLogs(period.start ?? null);
  const allServices = useMemo(
    () => [...(activeData as any[]), ...completedData],
    [activeData, completedData],
  );

  // Durations count working time only (10:00-19:00 Manila minus a 1.5h break),
  // and skip days the shop was closed.
  const closedDayKeys = useMemo(
    () => (closedDates ?? []).map((c) => String(c.startDate).slice(0, 10)).filter(Boolean),
    [closedDates],
  );

  const timings = useMemo(
    () => buildTimings(allServices, statusLogs as any[], closedDayKeys),
    [allServices, statusLogs, closedDayKeys],
  );


  const buildReport = (p: Period) => {
    // Ticket volume, completion rate, turnaround and on-time always count
    // tickets by intake date, so the counts describe what came in during the
    // period. The completion-date switch only re-anchors the revenue figures.
    const scoped = allServices.filter((s) =>
      inPeriod(s.dateReceived || s.timestamp || s.lastUpdated, p),
    );
    const completed = scoped.filter((s) => classifyStatus(s.status) === "completed");
    const active = scoped.filter((s) => classifyStatus(s.status) === "active");
    const closed = scoped.filter((s) => classifyStatus(s.status) === "closed");

    // Tickets whose money belongs to this period, per the basis switch.
    const moneyCompleted =
      scopeBasis === "completed"
        ? allServices.filter(
            (s) =>
              classifyStatus(s.status) === "completed" &&
              inPeriod(s.dateCompleted || s.lastUpdated || s.timestamp, p),
          )
        : completed;

    const turnaroundHours = completed
      .map((s) => timings.get(String(s.serviceId))?.totalHours)
      .filter((h): h is number => typeof h === "number" && h > 0);
    const logBacked = completed.filter((s) => timings.get(String(s.serviceId))?.fromLogs).length;

    const salesTx = (transactions as any[]).filter(
      (t) =>
        inPeriod(t.transactionDate, p) &&
        REPORT_SALES_TYPES.has(String(t.type || "").trim().toLowerCase()) &&
        String(t.status || "").toLowerCase() !== "void" &&
        String(t.status || "").toLowerCase() !== "voided",
    );
    const txRevenue = salesTx.reduce((sum, t) => sum + Number(t.amount || 0), 0);
    const refundTx = (transactions as any[]).filter(
      (t) =>
        inPeriod(t.transactionDate, p) &&
        String(t.type || "").trim().toLowerCase() === "refund" &&
        String(t.status || "").toLowerCase() !== "void" &&
        String(t.status || "").toLowerCase() !== "voided",
    );
    const refunds = refundTx.reduce((sum, t) => sum + Number(t.amount || 0), 0);
    const transactionExpenses = (transactions as any[])
      .filter(
        (t) =>
          inPeriod(t.transactionDate, p) &&
          REPORT_EXPENSE_TYPES.has(String(t.type || "").trim().toLowerCase()) &&
          String(t.status || "").toLowerCase() !== "void" &&
          String(t.status || "").toLowerCase() !== "voided",
      )
      .map((t) => ({
        amount: Number(t.amount || 0),
        category: String(t.type || t.category || "Uncategorized"),
        expenseDate: t.transactionDate,
      }));
    const legacyExpenses = (expenses as any[]).filter((e) => inPeriod(e.expenseDate, p));
    const scopedExpenses = [...transactionExpenses, ...legacyExpenses];
    const totalExpenses = scopedExpenses.reduce((sum, e) => sum + Number(e.amount || 0), 0);

    const serviceRevenue = moneyCompleted.reduce((sum, s) => sum + Number(s.finalCost || s.totalCost || 0), 0);
    const partsCost = moneyCompleted.reduce((sum, s) => sum + Number(s.partsCost || 0), 0);
    const discounts = moneyCompleted.reduce((sum, s) => sum + Number(s.discount || 0), 0);
    // Two explicit measures instead of one card that silently changed meaning:
    // cash actually collected, and the value of work completed.
    const cashCollected = txRevenue;
    const completedValue = serviceRevenue;
    const grossRevenue = cashCollected;
    const netRevenue = cashCollected - refunds - totalExpenses;

    const onTimeCount = completed.filter((s) => {
      const target = toDate(s.targetDate);
      const end = toDate(s.dateCompleted || s.lastUpdated);
      return target && end ? end <= target : false;
    }).length;
    const withTarget = completed.filter((s) => !!toDate(s.targetDate)).length;

    return {
      scoped,
      moneyCompleted,
      completed,
      active,
      closed,
      salesTx,
      scopedExpenses,
      completionRate: scoped.length ? (completed.length / scoped.length) * 100 : 0,
      avgTurnaround: avg(turnaroundHours),
      turnaroundHours,
      logBacked,
      onTimeRate: withTarget ? (onTimeCount / withTarget) * 100 : 0,
      serviceRevenue,
      cashCollected,
      completedValue,
      grossRevenue,
      refunds,
      partsCost,
      discounts,
      totalExpenses,
      netRevenue,
      avgTicket: moneyCompleted.length ? serviceRevenue / moneyCompleted.length : 0,
    };
  };

  const report = useMemo(
    () => buildReport(period),
    [period, allServices, timings, transactions, expenses, scopeBasis],
  );
  const prev = useMemo(() => {
    const pp = previousPeriod(period);
    return pp ? buildReport(pp) : null;
  }, [period, allServices, timings, transactions, expenses, scopeBasis]);

  /* ---------------- derived chart datasets ---------------- */

  const trend = useMemo(() => {
    const fallback = report.scoped.map((s) => toDate(s.dateReceived || s.timestamp)).filter(Boolean) as Date[];
    const bmode = pickBucketMode(period, fallback);
    const map = new Map<string, { received: number; completed: number; revenue: number }>();
    const touch = (key: string) => {
      if (!map.has(key)) map.set(key, { received: 0, completed: 0, revenue: 0 });
      return map.get(key)!;
    };
    report.scoped.forEach((s) => {
      const d = toDate(s.dateReceived || s.timestamp);
      if (d) touch(bucketKey(d, bmode)).received += 1;
    });
    report.completed.forEach((s) => {
      const d = toDate(s.dateCompleted || s.lastUpdated);
      if (d) touch(bucketKey(d, bmode)).completed += 1;
    });
    report.salesTx.forEach((t: any) => {
      const d = toDate(t.transactionDate);
      if (d) touch(bucketKey(d, bmode)).revenue += Number(t.amount || 0);
    });
    return Array.from(map.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([key, v]) => ({ name: bucketLabel(key, bmode), ...v }));
  }, [report, period]);

  const financeTrend = useMemo(() => {
    const fallback = report.salesTx.map((t: any) => toDate(t.transactionDate)).filter(Boolean) as Date[];
    const bmode = pickBucketMode(period, fallback);
    const map = new Map<string, { revenue: number; expenses: number }>();
    const touch = (key: string) => {
      if (!map.has(key)) map.set(key, { revenue: 0, expenses: 0 });
      return map.get(key)!;
    };
    report.salesTx.forEach((t: any) => {
      const d = toDate(t.transactionDate);
      if (d) touch(bucketKey(d, bmode)).revenue += Number(t.amount || 0);
    });
    report.scopedExpenses.forEach((e: any) => {
      const d = toDate(e.expenseDate);
      if (d) touch(bucketKey(d, bmode)).expenses += Number(e.amount || 0);
    });
    return Array.from(map.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([key, v]) => ({ name: bucketLabel(key, bmode), ...v, net: v.revenue - v.expenses }));
  }, [report, period]);

  const stageHours = useMemo(() => {
    const totals = new Map<string, number[]>();
    report.scoped.forEach((s) => {
      const t = timings.get(String(s.serviceId));
      if (!t) return;
      Object.entries(t.stageHours).forEach(([stage, hrs]) => {
        const arr = totals.get(stage) || [];
        arr.push(hrs);
        totals.set(stage, arr);
      });
    });
    return Array.from(totals.entries())
      .filter(([stage]) => classifyStatus(stage) !== "completed")
      .map(([stage, list]) => ({ stage, hours: avg(list), tickets: list.length }))
      .sort((a, b) => b.hours - a.hours)
      .slice(0, 8);
  }, [report, timings]);

  const turnaroundDist = useMemo(() => bucketTurnaround(report.turnaroundHours), [report]);

  const technicians = useMemo(() => {
    const map = new Map<string, { completed: number; active: number; revenue: number; hours: number[]; onTime: number; withTarget: number }>();
    report.scoped.forEach((s) => {
      const techs = String(s.technician || "")
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean);
      techs.forEach((t) => {
        const e = map.get(t) || { completed: 0, active: 0, revenue: 0, hours: [], onTime: 0, withTarget: 0 };
        const cls = classifyStatus(s.status);
        if (cls === "completed") {
          e.completed += 1;
          e.revenue += Number(s.finalCost || s.totalCost || 0);
          const hrs = timings.get(String(s.serviceId))?.totalHours;
          if (typeof hrs === "number" && hrs > 0) e.hours.push(hrs);
          const target = toDate(s.targetDate);
          const end = toDate(s.dateCompleted || s.lastUpdated);
          if (target) {
            e.withTarget += 1;
            if (end && end <= target) e.onTime += 1;
          }
        } else if (cls === "active") {
          e.active += 1;
        }
        map.set(t, e);
      });
    });
    return Array.from(map.entries())
      .filter(([name]) => isReportableActor(name))
      .map(([name, v]) => ({
        name,
        completed: v.completed,
        active: v.active,
        revenue: v.revenue,
        avgHours: avg(v.hours),
        onTime: v.withTarget ? (v.onTime / v.withTarget) * 100 : 0,
      }))
      .sort((a, b) => b.completed - a.completed || b.revenue - a.revenue);
  }, [report, timings]);

  const admins = useMemo(() => {
    const map = new Map<string, { tickets: number; completed: number; active: number; hours: number[]; onTime: number; withTarget: number }>();
    report.scoped.forEach((s) => {
      const names = String(s.adminRep || s.receivingStaff || "")
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean);
      names.forEach((n) => {
        const e = map.get(n) || { tickets: 0, completed: 0, active: 0, hours: [], onTime: 0, withTarget: 0 };
        e.tickets += 1;
        const cls = classifyStatus(s.status);
        if (cls === "completed") {
          e.completed += 1;
          const hrs = timings.get(String(s.serviceId))?.totalHours;
          if (typeof hrs === "number" && hrs > 0) e.hours.push(hrs);
          const target = toDate(s.targetDate);
          const end = toDate(s.dateCompleted || s.lastUpdated);
          if (target) {
            e.withTarget += 1;
            if (end && end <= target) e.onTime += 1;
          }
        } else if (cls === "active") {
          e.active += 1;
        }
        map.set(n, e);
      });
    });
    return Array.from(map.entries())
      .filter(([name]) => isReportableActor(name))
      .map(([name, v]) => ({
        name,
        tickets: v.tickets,
        completed: v.completed,
        active: v.active,
        avgHours: avg(v.hours),
        onTime: v.withTarget ? (v.onTime / v.withTarget) * 100 : 0,
      }))
      .sort((a, b) => b.tickets - a.tickets || b.completed - a.completed);
  }, [report, timings]);

  /**
   * Real output, derived from the activity-log status transitions: who actually
   * moved tickets forward instead of who was merely assigned to them.
   */
  const actorOutput = useMemo(
    () => buildActorOutput(statusLogs as any[], report.scoped, staffList as any[], period),
    [statusLogs, report, staffList, period],
  );

  const staffOptions = useMemo(
    () =>
      actorOutput
        .map((a) => ({ label: a.name, value: a.name }))
        .sort((a, b) => a.label.localeCompare(b.label)),
    [actorOutput],
  );

  const actorRows = useMemo(() => {
    const rows = actorOutput.filter((a) => {
      if (!isReportableActor(a.name)) return false;
      if (a.moves === 0 && a.assignedUntouched === 0) return false;
      if (outputRole !== "all" && String(a.role || "").toLowerCase() !== outputRole) return false;
      if (selectedStaff.length > 0 && !selectedStaff.includes(a.name)) return false;
      return true;
    });
    return [...rows].sort((a, b) => (b as any)[outputSort] - (a as any)[outputSort] || b.moves - a.moves);
  }, [actorOutput, outputRole, outputSort, selectedStaff]);

  const actorChart = useMemo(
    () =>
      actorRows
        .filter((a) => a.moves > 0)
        .slice(0, 10)
        .map((a) => ({
          name: a.name,
          diagnosed: a.diagnosed,
          toRepair: a.toRepair,
          released: a.released,
          completed: a.completed,
          exceptions: a.exceptions,
        })),
    [actorRows],
  );





  const countBy = (list: any[], get: (s: any) => string, limit = 8) => {
    const map = new Map<string, number>();
    list.forEach((s) => {
      const key = (get(s) || "Unspecified").trim() || "Unspecified";
      map.set(key, (map.get(key) || 0) + 1);
    });
    return Array.from(map.entries())
      .map(([name, count]) => ({ name, count, share: list.length ? (count / list.length) * 100 : 0 }))
      .sort((a, b) => b.count - a.count)
      .slice(0, limit);
  };

  const devices = useMemo(() => countBy(report.scoped, (s) => s.deviceType), [report]);
  const brands = useMemo(() => countBy(report.scoped, (s) => s.brand), [report]);
  const statuses = useMemo(() => countBy(report.scoped, (s) => s.status, 20), [report]);
  const priorities = useMemo(() => countBy(report.scoped, (s) => s.priority, 6), [report]);
  const sources = useMemo(() => countBy(report.scoped, (s) => s.source || "Walk In", 6), [report]);
  const expenseMix = useMemo(() => {
    const map = new Map<string, number>();
    report.scopedExpenses.forEach((e: any) => {
      const key = (e.category || "Uncategorized").trim() || "Uncategorized";
      map.set(key, (map.get(key) || 0) + Number(e.amount || 0));
    });
    return Array.from(map.entries())
      .map(([name, amount]) => ({ name, amount }))
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 6);
  }, [report]);

  const intakeByHour = useMemo(() => {
    const buckets = Array.from({ length: 24 }, (_, h) => ({ hour: h, count: 0 }));
    report.scoped.forEach((s) => {
      const d = toDate(s.dateReceived || s.timestamp);
      if (d) buckets[d.getHours()].count += 1;
    });
    return buckets.filter((b) => b.hour >= 6 && b.hour <= 22);
  }, [report]);

  const isLoading = loadingActive || loadingCompleted || loadingLogs || loadingTransactions || loadingExpenses;
  const loadingReportData = loadingActive || loadingCompleted || loadingTransactions || loadingExpenses;

  // Export the full Reports & Analytics snapshot for the active period and basis.
  const handleDownloadCsv = () => {
    const r2 = (n: number) => Math.round(n * 100) / 100;
    const pctStr = (cur: number, prior?: number) => {
      if (prior === undefined) return "";
      const d = delta(cur, prior);
      return d === null ? "" : `${d >= 0 ? "+" : ""}${d.toFixed(1)}%`;
    };
    const metricRow = (label: string, cur: number, prior?: number) =>
      prev ? [label, r2(cur), r2(prior ?? 0), pctStr(cur, prior)] : [label, r2(cur)];

    const sections: CsvSection[] = [
      {
        title: "REPORT DETAILS",
        headers: ["Field", "Value"],
        rows: [
          ["Period", period.label],
          ["Revenue Basis", scopeBasis === "completed" ? "Completion date" : "Intake date"],
          ["Exported", new Date().toLocaleString("en-PH", { timeZone: "Asia/Manila" })],
        ],
      },
      {
        title: "KEY METRICS",
        headers: prev ? ["Metric", "Current Period", "Previous Period", "Change"] : ["Metric", "Current Period"],
        rows: [
          metricRow("Tickets Received", report.scoped.length, prev?.scoped.length),
          metricRow("Tickets Completed (Intake Period)", report.completed.length, prev?.completed.length),
          metricRow("Tickets Completed (Revenue Basis)", report.moneyCompleted.length, prev?.moneyCompleted.length),
          metricRow("Tickets Active", report.active.length, prev?.active.length),
          metricRow("Tickets Closed / Cancelled / RTO", report.closed.length, prev?.closed.length),
          metricRow("Completion Rate (%)", report.completionRate, prev?.completionRate),
          metricRow("Avg Turnaround (Working Hrs)", report.avgTurnaround, prev?.avgTurnaround),
          metricRow("On-Time Delivery (%)", report.onTimeRate, prev?.onTimeRate),
          metricRow("Cash Collected (Payment Date)", report.cashCollected, prev?.cashCollected),
          metricRow("Billable Value of Completed Work", report.completedValue, prev?.completedValue),
          metricRow("Refunds", report.refunds, prev?.refunds),
          metricRow("Parts Cost", report.partsCost, prev?.partsCost),
          metricRow("Discounts Given", report.discounts, prev?.discounts),
          metricRow("Total Expenses", report.totalExpenses, prev?.totalExpenses),
          metricRow("Net Revenue", report.netRevenue, prev?.netRevenue),
          metricRow("Avg Ticket Value", report.avgTicket, prev?.avgTicket),
        ],
      },
    ];

    if (trend.length > 0) {
      sections.push({
        title: "TICKET VOLUME & REVENUE TREND",
        headers: ["Period", "Received", "Completed", "Cash Collected"],
        rows: trend.map((t) => [t.name, t.received, t.completed, r2(t.revenue)]),
      });
    }
    if (financeTrend.length > 0) {
      sections.push({
        title: "REVENUE, EXPENSES & NET PROFIT",
        headers: ["Period", "Revenue", "Expenses", "Net Profit"],
        rows: financeTrend.map((f) => [f.name, r2(f.revenue), r2(f.expenses), r2(f.net)]),
      });
    }
    if (expenseMix.length > 0) {
      sections.push({
        title: "EXPENSES BY CATEGORY",
        headers: ["Category", "Amount"],
        rows: expenseMix.map((e) => [e.name, r2(e.amount)]),
      });
    }
    if (technicians.length > 0) {
      sections.push({
        title: "TECHNICIAN LEADERBOARD",
        headers: ["Technician", "Completed", "Active", "Revenue", "Avg Working Hrs", "On-Time %"],
        rows: technicians.map((t) => [t.name, t.completed, t.active, r2(t.revenue), r2(t.avgHours), r2(t.onTime)]),
      });
    }
    if (admins.length > 0) {
      sections.push({
        title: "ADMIN ASSIGNMENT LEADERBOARD",
        headers: ["Admin", "Tickets", "Completed", "Active", "Avg Working Hrs", "On-Time %"],
        rows: admins.map((a) => [a.name, a.tickets, a.completed, a.active, r2(a.avgHours), r2(a.onTime)]),
      });
    }
    if (devices.length > 0) {
      sections.push({
        title: "DEVICES SERVICED",
        headers: ["Device Type", "Tickets", "Share %"],
        rows: devices.map((d) => [d.name, d.count, r2(d.share)]),
      });
    }
    if (brands.length > 0) {
      sections.push({
        title: "TOP BRANDS",
        headers: ["Brand", "Tickets", "Share %"],
        rows: brands.map((b) => [b.name, b.count, r2(b.share)]),
      });
    }
    if (statuses.length > 0) {
      sections.push({
        title: "WHERE TICKETS ARE NOW",
        headers: ["Status", "Tickets", "Share %"],
        rows: statuses.map((s) => [s.name, s.count, r2(s.share)]),
      });
    }
    if (sources.length > 0) {
      sections.push({
        title: "SOURCES",
        headers: ["Source", "Tickets", "Share %"],
        rows: sources.map((s) => [s.name, s.count, r2(s.share)]),
      });
    }
    if (priorities.length > 0) {
      sections.push({
        title: "PRIORITIES",
        headers: ["Priority", "Tickets", "Share %"],
        rows: priorities.map((p) => [p.name, p.count, r2(p.share)]),
      });
    }

    downloadSectionedCsv(csvFilename("report"), sections);
  };

  return (
    <DashboardLayout>
      <div className="p-4 md:p-6 max-w-[1400px] mx-auto">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="flex items-center gap-2 text-2xl font-bold">
              <BarChart3 className="h-6 w-6 text-primary" />
              Reports &amp; Analytics
            </h1>
            <p className="text-sm text-muted-foreground">
              {period.label}
              {prev ? " · compared with the preceding period" : ""}
            </p>
          </div>

          {/* Filters */}
          <div className="flex flex-wrap items-center gap-2">
            <Select
              value={mode === "month" ? monthKey : "__other"}
              onValueChange={(v) => {
                if (v !== "__other") {
                  setMonthKey(v);
                  setMode("month");
                }
              }}
            >
              <SelectTrigger className="h-9 w-[170px]">
                <SelectValue placeholder="Month" />
              </SelectTrigger>
              <SelectContent>
                {months.map((m) => (
                  <SelectItem key={`${m.year}-${m.month}`} value={`${m.year}-${m.month}`}>
                    {m.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Popover>
              <PopoverTrigger asChild>
                <Button variant={mode === "range" ? "default" : "outline"} size="sm" className="gap-2">
                  <CalendarIcon className="h-4 w-4" />
                  {mode === "range" && rangeFrom ? period.label : "Date range"}
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-auto p-0" align="end">
                <Calendar
                  mode="range"
                  selected={{ from: rangeFrom, to: rangeTo }}
                  onSelect={(r: any) => {
                    setRangeFrom(r?.from);
                    setRangeTo(r?.to ?? r?.from);
                    setMode("range");
                  }}
                  numberOfMonths={2}
                  className="pointer-events-auto p-3"
                />
                <div className="border-t p-2 text-center text-xs text-muted-foreground">
                  {rangeFrom && !rangeTo ? "Pick an end date, or keep the single day" : "Click one day, or a start and end date"}
                </div>
              </PopoverContent>
            </Popover>

            <div className="flex flex-wrap gap-1">
              {([
                { k: "today", l: "Today" },
                { k: "yesterday", l: "Yesterday" },
                { k: "7", l: "7d" },
                { k: "30", l: "30d" },
                { k: "90", l: "90d" },
                { k: "month", l: "This month" },
                { k: "year", l: "YTD" },
                { k: "all", l: "All" },
              ] as const).map((p) => (
                <Button
                  key={p.k}
                  size="sm"
                  variant={mode === "preset" && preset === p.k ? "default" : "outline"}
                  onClick={() => {
                    setPreset(p.k);
                    setMode("preset");
                    setRangeFrom(undefined);
                    setRangeTo(undefined);
                  }}
                >
                  {p.l}
                </Button>
              ))}
            </div>

            <CutoffPresets
              onApply={(s, e) => {
                setRangeFrom(s);
                setRangeTo(e);
                setMode("range");
                setScopeBasis("completed");
              }}
            />

            <div className="flex flex-wrap items-center gap-1">
              <span className="mr-1 text-xs text-muted-foreground">Count tickets by:</span>
              {([
                { k: "received", l: "Intake date" },
                { k: "completed", l: "Completion date" },
              ] as const).map((b) => (
                <Button
                  key={b.k}
                  size="sm"
                  variant={scopeBasis === b.k ? "default" : "outline"}
                  onClick={() => setScopeBasis(b.k)}
                >
                  {b.l}
                </Button>
              ))}
            </div>

            <Button
              variant="outline"
              size="sm"
              onClick={handleDownloadCsv}
              disabled={loadingReportData}
              title={
                loadingReportData
                  ? "Loading report data for this period..."
                  : "Download this report as CSV"
              }
            >
              <Download className="h-4 w-4 mr-1" />
              Download CSV
            </Button>

          </div>
        </div>

        <p className="mb-4 text-xs text-muted-foreground">
          Ticket counts, completion rate, turnaround and on-time delivery are always by intake date, so they describe the
          work that came in during the period. This switch only re-anchors the revenue figures (billable value of
          completed work, parts, discounts, average ticket) — set to{" "}
          {scopeBasis === "completed" ? "completion date" : "intake date"}, so those figures currently follow{" "}
          {scopeBasis === "completed" ? "when work was finished" : "when tickets came in"}. Cash collected, refunds,
          expenses and net revenue are always by payment date.
        </p>

        {(transactionsFailed || expensesFailed || completedFailed) && (
          <p role="alert" className="mb-4 text-sm text-destructive">Some report records could not be loaded. Totals are incomplete; please reload before using them.</p>
        )}
        <TallyLine start={period.start ?? undefined} end={period.end ?? undefined} />

        {/* KPIs */}
        <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
          <KpiCard
            label="Tickets"
            value={String(report.scoped.length)}
            change={prev ? delta(report.scoped.length, prev.scoped.length) : null}
            icon={<Wrench className="h-5 w-5" />}
          />
          <KpiCard
            label="Completion rate"
            value={pct(report.completionRate)}
            sub={`${report.completed.length} done`}
            change={prev ? delta(report.completionRate, prev.completionRate) : null}
            tone="success"
            icon={<CheckCircle className="h-5 w-5" />}
          />
          <KpiCard
            label="Avg. turnaround (working hrs)"
            value={formatHours(report.avgTurnaround)}
            sub={`${report.logBacked}/${report.completed.length} from logs`}
            change={prev ? delta(report.avgTurnaround, prev.avgTurnaround) : null}
            invert
            tone="info"
            icon={<Clock className="h-5 w-5" />}
          />
          <KpiCard
            label="On-time delivery"
            value={pct(report.onTimeRate)}
            change={prev ? delta(report.onTimeRate, prev.onTimeRate) : null}
            tone="warning"
            icon={<AlertTriangle className="h-5 w-5" />}
          />
          <KpiCard
            label="Net revenue"
            value={peso(report.netRevenue)}
            change={prev ? delta(report.netRevenue, prev.netRevenue) : null}
            tone="success"
            icon={<TrendingUp className="h-5 w-5" />}
          />
          <KpiCard
            label="Avg. ticket value"
            value={peso(report.avgTicket)}
            change={prev ? delta(report.avgTicket, prev.avgTicket) : null}
            tone="primary"
            icon={<Receipt className="h-5 w-5" />}
          />
        </div>

        {/* Volume & revenue */}
        <Panel
          title="Ticket volume vs revenue"
          icon={<BarChart3 className="h-4 w-4" />}
          hint="Tickets received and completed per period, with collected revenue overlaid."
          className="mb-6"
        >
          <div className="h-[320px]">
            {trend.length === 0 ? (
              <p className="text-sm text-muted-foreground">No activity in this period.</p>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={trend}>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
                  <XAxis dataKey="name" {...axisProps} />
                  <YAxis yAxisId="left" {...axisProps} allowDecimals={false} />
                  <YAxis
                    yAxisId="right"
                    orientation="right"
                    {...axisProps}
                    tickFormatter={(v) => compactPeso(v as number)}
                  />
                  <Tooltip
                    contentStyle={tooltipStyle}
                    formatter={(v: any, n: any) => (n === "revenue" ? peso(v) : v)}
                  />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar yAxisId="left" dataKey="received" name="Received" fill="hsl(var(--primary))" radius={[4, 4, 0, 0]} />
                  <Bar yAxisId="left" dataKey="completed" name="Completed" fill="hsl(var(--success))" radius={[4, 4, 0, 0]} />
                  <Line
                    yAxisId="right"
                    type="monotone"
                    dataKey="revenue"
                    name="Revenue"
                    stroke="hsl(var(--info))"
                    strokeWidth={2}
                    dot={false}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            )}
          </div>
        </Panel>

        {/* Turnaround */}
        <div className="mb-6 grid gap-6 lg:grid-cols-2">
          <Panel
            title="Where time is spent (avg. working hours per stage)"
            icon={<Clock className="h-4 w-4" />}
            hint="Working hours only: 10:00 AM - 7:00 PM shift, less the 1.5h daily break, skipping shop closed dates."
          >
            <div className="h-[300px]">
              {stageHours.length === 0 ? (
                <p className="text-sm text-muted-foreground">Not enough log history yet.</p>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={stageHours} layout="vertical" margin={{ left: 40 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" horizontal={false} />
                    <XAxis type="number" {...axisProps} tickFormatter={(v) => `${Number(v).toFixed(1)}h`} />
                    <YAxis type="category" dataKey="stage" {...axisProps} width={150} />
                    <Tooltip contentStyle={tooltipStyle} formatter={(v: any) => formatHours(v)} />
                    <Bar dataKey="hours" name="Avg. hours" fill="hsl(var(--info))" radius={[0, 4, 4, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
          </Panel>

          <Panel title="Turnaround distribution" icon={<Clock className="h-4 w-4" />} hint="Completed tickets grouped by total working time (shift hours only, breaks excluded).">
            <div className="h-[300px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={turnaroundDist}>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
                  <XAxis dataKey="label" {...axisProps} />
                  <YAxis {...axisProps} allowDecimals={false} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Bar dataKey="count" name="Tickets" fill="hsl(var(--primary))" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
            <p className="mt-2 text-xs text-muted-foreground">
              Fastest {formatHours(Math.min(...(report.turnaroundHours.length ? report.turnaroundHours : [0])))} · slowest{" "}
              {formatHours(Math.max(...(report.turnaroundHours.length ? report.turnaroundHours : [0])))}
            </p>
          </Panel>
        </div>

        {/* Financials */}
        <Panel
          title="Revenue, expenses & net profit"
          icon={<TrendingUp className="h-4 w-4" />}
          className="mb-6"
        >
          <div className="h-[300px]">
            {financeTrend.length === 0 ? (
              <p className="text-sm text-muted-foreground">No financial activity in this period.</p>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={financeTrend}>
                  <defs>
                    <linearGradient id="revFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="hsl(var(--success))" stopOpacity={0.35} />
                      <stop offset="100%" stopColor="hsl(var(--success))" stopOpacity={0} />
                    </linearGradient>
                    <linearGradient id="expFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="hsl(var(--destructive))" stopOpacity={0.3} />
                      <stop offset="100%" stopColor="hsl(var(--destructive))" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
                  <XAxis dataKey="name" {...axisProps} />
                  <YAxis {...axisProps} tickFormatter={(v) => compactPeso(v as number)} />
                  <Tooltip contentStyle={tooltipStyle} formatter={(v: any) => peso(v)} />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Area
                    type="monotone"
                    dataKey="revenue"
                    name="Revenue"
                    stroke="hsl(var(--success))"
                    fill="url(#revFill)"
                    strokeWidth={2}
                  />
                  <Area
                    type="monotone"
                    dataKey="expenses"
                    name="Expenses"
                    stroke="hsl(var(--destructive))"
                    fill="url(#expFill)"
                    strokeWidth={2}
                  />
                  <Line type="monotone" dataKey="net" name="Net" stroke="hsl(var(--primary))" strokeWidth={2} dot={false} />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {[
              { label: "Collected (payments in period)", value: peso(report.cashCollected), basis: "by payment date" },
              { label: "Billable value of completed work", value: peso(report.completedValue), basis: "by completion date" },
              { label: "Refunds", value: peso(report.refunds), basis: "by payment date" },
              { label: "Parts cost", value: peso(report.partsCost), basis: "by completion date" },
              { label: "Discounts given", value: peso(report.discounts), basis: "by completion date" },
              { label: "Expenses", value: peso(report.totalExpenses), basis: "by payment date" },
              { label: "Net revenue (cash collected − refunds − expenses)", value: peso(report.netRevenue), basis: "by payment date" },
            ].map((row) => (
              <div key={row.label} className="rounded-xl border border-border/60 p-4">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs uppercase tracking-wide text-muted-foreground">{row.label}</p>
                  <span className="text-[10px] uppercase tracking-wider px-1.5 py-0.5 rounded bg-muted text-muted-foreground">{row.basis}</span>
                </div>
                <p className="mt-1 text-lg font-semibold">{row.value}</p>
              </div>
            ))}
          </div>
        </Panel>

        {/* Technicians */}
        <div className="mb-6 grid gap-6 lg:grid-cols-2">
          <Panel title="Technician output" icon={<Users className="h-4 w-4" />}>
            <div className="h-[300px]">
              {technicians.length === 0 ? (
                <p className="text-sm text-muted-foreground">No technician activity in this period.</p>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={technicians.slice(0, 8)} layout="vertical" margin={{ left: 20 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" horizontal={false} />
                    <XAxis type="number" {...axisProps} allowDecimals={false} />
                    <YAxis type="category" dataKey="name" {...axisProps} width={130} />
                    <Tooltip contentStyle={tooltipStyle} />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Bar dataKey="completed" name="Completed" stackId="a" fill="hsl(var(--success))" radius={[0, 0, 0, 0]} />
                    <Bar dataKey="active" name="Active" stackId="a" fill="hsl(var(--warning))" radius={[0, 4, 4, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
          </Panel>

          <Panel title="Technician leaderboard" icon={<Users className="h-4 w-4" />}>
            {technicians.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nothing to show yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Technician</TableHead>
                      <TableHead className="text-right">Done</TableHead>
                      <TableHead className="text-right">Active</TableHead>
                      <TableHead className="text-right">Avg. time</TableHead>
                      <TableHead className="text-right">On-time</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {technicians.slice(0, 10).map((t) => (
                      <TableRow key={t.name}>
                        <TableCell className="font-medium">{t.name}</TableCell>
                        <TableCell className="text-right">{t.completed}</TableCell>
                        <TableCell className="text-right">{t.active}</TableCell>
                        <TableCell className="text-right">{formatHours(t.avgHours)}</TableCell>
                        <TableCell className="text-right">{t.completed ? pct(t.onTime) : "—"}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </Panel>
        </div>

        {/* Admins */}
        <div className="mb-6 grid gap-6 lg:grid-cols-2">
          <Panel
            title="Admin Assignment Load"
            icon={<Users className="h-4 w-4" />}
            hint="Based on assignment fields, not on who moved the ticket."
          >
            <div className="h-[300px]">
              {admins.length === 0 ? (
                <p className="text-sm text-muted-foreground">No admin activity in this period.</p>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={admins.slice(0, 8)} layout="vertical" margin={{ left: 20 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" horizontal={false} />
                    <XAxis type="number" {...axisProps} allowDecimals={false} />
                    <YAxis type="category" dataKey="name" {...axisProps} width={130} />
                    <Tooltip contentStyle={tooltipStyle} />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Bar dataKey="completed" name="Completed" stackId="a" fill="hsl(var(--success))" />
                    <Bar dataKey="active" name="Active" stackId="a" fill="hsl(var(--warning))" radius={[0, 4, 4, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
          </Panel>

          <Panel title="Admin Assignment Leaderboard" icon={<Users className="h-4 w-4" />} hint="Tickets assigned to each admin — pair with the output leaderboard below.">
            {admins.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nothing to show yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Admin</TableHead>
                      <TableHead className="text-right">Tickets</TableHead>
                      <TableHead className="text-right">Done</TableHead>
                      <TableHead className="text-right">Active</TableHead>
                      <TableHead className="text-right">Avg. time</TableHead>
                      <TableHead className="text-right">On-time</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {admins.slice(0, 10).map((a) => (
                      <TableRow key={a.name}>
                        <TableCell className="font-medium">{a.name}</TableCell>
                        <TableCell className="text-right">{a.tickets}</TableCell>
                        <TableCell className="text-right">{a.completed}</TableCell>
                        <TableCell className="text-right">{a.active}</TableCell>
                        <TableCell className="text-right">{formatHours(a.avgHours)}</TableCell>
                        <TableCell className="text-right">{a.completed ? pct(a.onTime) : "—"}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </Panel>
        </div>

        {/* Real output from the activity log */}
        <div className="mb-6 grid gap-6">
          <div className="flex flex-wrap items-center gap-2">
            <MultiSelect
              options={staffOptions}
              selected={selectedStaff}
              onChange={setSelectedStaff}
              placeholder="Filter by staff…"
              className="w-[280px]"
            />
            {selectedStaff.length > 0 && (
              <Button size="sm" variant="ghost" onClick={() => setSelectedStaff([])}>
                Clear
              </Button>
            )}
          </div>
          <Panel
            title="Who moves tickets"
            icon={<Users className="h-4 w-4" />}
            hint="Counted from the activity log — each bar is real work the person did on tickets in this period. Completed also includes processing the payment and releasing the device."
          >
            <div
              className="w-full min-w-0 max-w-full overflow-y-auto overflow-x-hidden"
              style={{ height: Math.min(520, Math.max(240, actorChart.length * 34 + 60)) }}
            >
              {loadingLogs ? (
                <p className="text-sm text-muted-foreground">Loading activity log…</p>
              ) : logsFailed ? (
                <div className="space-y-2">
                  <p className="text-sm text-destructive">Couldn't load the activity log.</p>
                  <Button size="sm" variant="outline" onClick={() => refetchLogs()}>
                    Retry
                  </Button>
                </div>
              ) : actorChart.length === 0 ? (
                <p className="text-sm text-muted-foreground">No status changes logged in this period.</p>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={actorChart}
                    layout="vertical"
                    margin={{ top: 4, right: 8, bottom: 0, left: 0 }}
                    barSize={18}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" horizontal={false} />
                    <XAxis type="number" {...axisProps} allowDecimals={false} />
                    <YAxis
                      type="category"
                      dataKey="name"
                      {...axisProps}
                      width={90}
                      tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }}
                      tickFormatter={(v: string) =>
                        String(v).length > 13 ? `${String(v).slice(0, 12)}…` : String(v)
                      }
                    />
                    <Tooltip contentStyle={tooltipStyle} />
                    <Legend wrapperStyle={{ fontSize: 11 }} iconSize={8} />
                    <Bar dataKey="diagnosed" name="Diagnosed" stackId="a" fill="hsl(var(--info))" />
                    <Bar dataKey="toRepair" name="To repair" stackId="a" fill="hsl(var(--primary))" />
                    <Bar dataKey="released" name="Released" stackId="a" fill="hsl(var(--warning))" />
                    <Bar
                      dataKey="exceptions"
                      name="Cancelled / hold / RTO"
                      stackId="a"
                      fill="hsl(var(--muted-foreground))"
                    />
                    <Bar
                      dataKey="completed"
                      name="Completed"
                      stackId="a"
                      fill="hsl(var(--success))"
                      radius={[0, 4, 4, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
          </Panel>

          <Panel
            title="Output leaderboard"
            icon={<Users className="h-4 w-4" />}
            hint="Diagnosed includes AI diagnosis runs, quotations and diagnosis photos; Released includes AI reports and device report photos — the sub-columns (·) are already part of the total, so these match the 'Who moves tickets' chart. Completed = distinct tickets the person closed (by status, payment or hand-over) — a ticket counts once even if they did all three. Paid, Handed over and Documents (invoice-receipt / warranty card generated) show the raw event counts and all count as closing work. Driven end-to-end = closed a ticket they also moved earlier. Automated system actors are excluded."
          >
            <div className="mb-3 flex flex-wrap gap-2">
              <Select value={outputRole} onValueChange={(v) => setOutputRole(v as any)}>
                <SelectTrigger className="h-9 w-[170px] text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All roles</SelectItem>
                  <SelectItem value="admin">Admin</SelectItem>
                  <SelectItem value="management">Management</SelectItem>
                  <SelectItem value="technician">Technician</SelectItem>
                </SelectContent>
              </Select>
              <Select value={outputSort} onValueChange={(v) => setOutputSort(v as any)}>
                <SelectTrigger className="h-9 w-[200px] text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="moves">Sort by moves</SelectItem>
                  <SelectItem value="completed">Sort by completed</SelectItem>
                  <SelectItem value="drivenEndToEnd">Sort by driven end-to-end</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {loadingLogs ? (
              <p className="text-sm text-muted-foreground">Loading activity log…</p>
            ) : logsFailed ? (
              <div className="space-y-2">
                <p className="text-sm text-destructive">
                  Couldn't load the activity log, so output can't be measured.
                </p>
                <Button size="sm" variant="outline" onClick={() => refetchLogs()}>
                  Retry
                </Button>
              </div>
            ) : actorRows.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No moves logged in this period for this selection.
              </p>
            ) : (
              <div className="min-w-0 max-w-full overflow-x-auto">
                <Table className="w-full text-xs">
                  <TableHeader>
                    <TableRow>
                      <TableHead className="whitespace-nowrap">Staff</TableHead>
                      <TableHead className="whitespace-nowrap">Role</TableHead>
                      <TableHead className="text-right whitespace-nowrap">Moves</TableHead>
                      <TableHead className="text-right whitespace-nowrap">Tickets touched</TableHead>
                      <TableHead className="text-right whitespace-nowrap">Diagnosed</TableHead>
                      <TableHead className="text-right whitespace-nowrap">· AI diagnosis</TableHead>
                      <TableHead className="text-right whitespace-nowrap">· Quotations</TableHead>
                      <TableHead className="text-right whitespace-nowrap">· Diagnosis photos</TableHead>
                      <TableHead className="text-right whitespace-nowrap">To repair</TableHead>
                      <TableHead className="text-right whitespace-nowrap">Released</TableHead>
                      <TableHead className="text-right whitespace-nowrap">· AI reports</TableHead>
                      <TableHead className="text-right whitespace-nowrap">· Report photos</TableHead>
                      <TableHead className="text-right whitespace-nowrap">Paid</TableHead>
                      <TableHead className="text-right whitespace-nowrap">Handed over</TableHead>
                      <TableHead className="text-right whitespace-nowrap">Documents</TableHead>
                      <TableHead className="text-right whitespace-nowrap">Approvals</TableHead>
                      <TableHead className="text-right whitespace-nowrap">Backjobs</TableHead>
                      <TableHead className="text-right whitespace-nowrap">Cancelled / hold / RTO</TableHead>
                      <TableHead className="text-right whitespace-nowrap">Completed</TableHead>
                      <TableHead className="text-right whitespace-nowrap">Driven end-to-end</TableHead>
                      <TableHead className="text-right whitespace-nowrap">Assigned untouched</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {actorRows.map((a) => (
                      <TableRow key={a.name}>
                        <TableCell className="font-medium whitespace-nowrap">{a.name}</TableCell>
                        <TableCell className="capitalize text-muted-foreground whitespace-nowrap">{a.role || "—"}</TableCell>
                        <TableCell className="text-right font-semibold whitespace-nowrap">{a.moves}</TableCell>
                        <TableCell className="text-right whitespace-nowrap">{a.ticketsTouched}</TableCell>
                        <TableCell className="text-right font-semibold whitespace-nowrap">{a.diagnosed}</TableCell>
                        <TableCell className="text-right text-muted-foreground whitespace-nowrap">{a.aiDiagnosis}</TableCell>
                        <TableCell className="text-right text-muted-foreground whitespace-nowrap">{a.quotations}</TableCell>
                        <TableCell className="text-right text-muted-foreground whitespace-nowrap">{a.photos}</TableCell>
                        <TableCell className="text-right whitespace-nowrap">{a.toRepair}</TableCell>
                        <TableCell className="text-right font-semibold whitespace-nowrap">{a.released}</TableCell>
                        <TableCell className="text-right text-muted-foreground whitespace-nowrap">{a.aiReports}</TableCell>
                        <TableCell className="text-right text-muted-foreground whitespace-nowrap">{a.reportPhotos}</TableCell>
                        <TableCell className="text-right whitespace-nowrap">{a.paid}</TableCell>
                        <TableCell className="text-right whitespace-nowrap">{a.handedOver}</TableCell>
                        <TableCell className="text-right whitespace-nowrap">{a.documents}</TableCell>
                        <TableCell className="text-right whitespace-nowrap">{a.approvals}</TableCell>
                        <TableCell className="text-right whitespace-nowrap">{a.backjobs}</TableCell>
                        <TableCell className="text-right whitespace-nowrap">{a.exceptions}</TableCell>

                        <TableCell className="text-right whitespace-nowrap">{a.completed}</TableCell>
                        <TableCell className="text-right whitespace-nowrap">{a.drivenEndToEnd}</TableCell>
                        <TableCell
                          className={cn(
                            "text-right whitespace-nowrap",
                            a.assignedUntouched > 0 ? "text-warning" : "text-muted-foreground",
                          )}
                        >
                          {a.assignedUntouched}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </Panel>
        </div>


        {/* Mix */}
        <div className="mb-6 grid gap-6 lg:grid-cols-2">
          <Panel title="Devices serviced" icon={<Smartphone className="h-4 w-4" />}>
            <div className="h-[300px]">
              {devices.length === 0 ? (
                <p className="text-sm text-muted-foreground">No devices in this period.</p>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={devices}
                      dataKey="count"
                      nameKey="name"
                      innerRadius={65}
                      outerRadius={105}
                      paddingAngle={2}
                    >
                      {devices.map((d, i) => (
                        <Cell key={d.name} fill={CHART_COLORS[i % CHART_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip contentStyle={tooltipStyle} />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                  </PieChart>
                </ResponsiveContainer>
              )}
            </div>
          </Panel>

          <Panel title="Top brands" icon={<Smartphone className="h-4 w-4" />}>
            <div className="h-[300px]">
              {brands.length === 0 ? (
                <p className="text-sm text-muted-foreground">No brand data in this period.</p>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={brands}>
                    <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
                    <XAxis dataKey="name" {...axisProps} interval={0} angle={-20} textAnchor="end" height={60} />
                    <YAxis {...axisProps} allowDecimals={false} />
                    <Tooltip contentStyle={tooltipStyle} />
                    <Bar dataKey="count" name="Tickets" fill="hsl(var(--primary))" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
          </Panel>
        </div>

        {/* Funnel + operational */}
        <div className="mb-6 grid gap-6 lg:grid-cols-2">
          <Panel title="Where tickets are now" icon={<Wrench className="h-4 w-4" />}>
            {statuses.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nothing to show yet.</p>
            ) : (
              <div className="space-y-3">
                {statuses.map((s) => (
                  <div key={s.name}>
                    <div className="mb-1 flex items-center justify-between text-sm">
                      <span className="font-medium">{s.name}</span>
                      <span className="text-muted-foreground">
                        {s.count} · {s.share.toFixed(0)}%
                      </span>
                    </div>
                    <Progress value={s.share} className="h-2" />
                  </div>
                ))}
              </div>
            )}
          </Panel>

          <Panel title="Operational mix" icon={<BarChart3 className="h-4 w-4" />}>
            <div className="space-y-5">
              <div>
                <p className="mb-2 text-xs uppercase tracking-wide text-muted-foreground">Priority</p>
                <div className="flex flex-wrap gap-2">
                  {priorities.length === 0 ? (
                    <span className="text-sm text-muted-foreground">No data</span>
                  ) : (
                    priorities.map((p) => (
                      <Badge key={p.name} variant="outline" className="rounded-full">
                        {p.name} · {p.count}
                      </Badge>
                    ))
                  )}
                </div>
              </div>
              <div>
                <p className="mb-2 text-xs uppercase tracking-wide text-muted-foreground">Intake source</p>
                <div className="flex flex-wrap gap-2">
                  {sources.map((p) => (
                    <Badge key={p.name} variant="secondary" className="rounded-full">
                      {p.name} · {p.count}
                    </Badge>
                  ))}
                </div>
              </div>
              <div>
                <p className="mb-2 text-xs uppercase tracking-wide text-muted-foreground">Busiest intake hours</p>
                <div className="h-[150px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={intakeByHour}>
                      <XAxis dataKey="hour" {...axisProps} tickFormatter={(h) => `${h}:00`} interval={2} />
                      <Tooltip contentStyle={tooltipStyle} labelFormatter={(h) => `${h}:00`} />
                      <Bar dataKey="count" name="Tickets" fill="hsl(var(--info))" radius={[3, 3, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
              {expenseMix.length > 0 && (
                <div>
                  <p className="mb-2 text-xs uppercase tracking-wide text-muted-foreground">Top expense categories</p>
                  <div className="space-y-1">
                    {expenseMix.map((e) => (
                      <div key={e.name} className="flex items-center justify-between text-sm">
                        <span>{e.name}</span>
                        <span className="font-semibold">{peso(e.amount)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </Panel>
        </div>

        {isLoading && <p className="mt-6 text-sm text-muted-foreground">Loading the latest records…</p>}
      </div>
    </DashboardLayout>
  );
};

export default Reports;
