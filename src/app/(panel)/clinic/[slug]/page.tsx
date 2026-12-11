"use client";

import Link from "next/link";
import { CalendarDays, CheckCircle2, Circle, Clock, ArrowRight, AlertCircle, XCircle } from "lucide-react";
import { RequireClinicPermission } from "@/components/shared/guards";
import { useClinicContext } from "@/components/clinic/shell";
import { useClinicOverview } from "@/lib/api/clinic";
import { PageHeader, StatCard } from "@/components/shared/page-header";
import { EmptyState, ErrorState, LoadingState } from "@/components/shared/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { STATUS_LABELS } from "@/types";
import { cn } from "@/lib/utils";

export default function ClinicOverviewPage() {
  return (
    <RequireClinicPermission perm="clinic:home">
      <OverviewContent />
    </RequireClinicPermission>
  );
}

function OverviewContent() {
  const { slug } = useClinicContext();
  const q = useClinicOverview();

  if (q.isLoading) return <LoadingState label="Loading clinic overview..." />;
  if (q.isError || !q.data) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;

  const { clinic, counts, upcomingToday, recentCancellations, checklist, completedSteps } = q.data;
  const totalSteps = checklist.length;
  const pct = totalSteps > 0 ? Math.round((completedSteps / totalSteps) * 100) : 0;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Clinic overview"
        description={`${clinic.name} (${clinic.timeZone})`}
        actions={
          <Button asChild size="sm" className="bg-[#0D4F4B] hover:bg-[#0B2E2B]">
            <Link href={`/clinic/${slug}/appointments`}>
              <CalendarDays className="mr-2 h-4 w-4" aria-hidden />
              Open appointments
            </Link>
          </Button>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Today's appointments" value={counts.today} hint="Active bookings today" />
        <StatCard label="Next 7 days" value={counts.next7Days} hint="Upcoming confirmed & pending" />
        <StatCard label="Pending approvals" value={counts.pendingApprovals} hint="Awaiting staff confirmation" />
        <StatCard label="Recent cancellations" value={counts.recentCancellations} hint="Cancelled or declined" />
      </div>

      <div className="grid gap-6 lg:grid-cols-5">
        <Card className="lg:col-span-2 border-[#E2E5E1]">
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle className="text-base">Setup checklist</CardTitle>
              <Badge variant={pct === 100 ? "success" : "secondary"}>
                {completedSteps}/{totalSteps} done ({pct}%)
              </Badge>
            </div>
            <CardDescription>Complete these steps to prepare your clinic for online booking.</CardDescription>
            <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-muted">
              <div className="h-full bg-[#0D4F4B] transition-all" style={{ width: `${pct}%` }} />
            </div>
          </CardHeader>
          <CardContent className="space-y-2">
            {checklist.map((step) => (
              <Link
                key={step.key}
                href={`/clinic/${slug}${step.href}`}
                className="flex items-center justify-between rounded-md border border-[#E2E5E1] px-3 py-2.5 text-sm transition-colors hover:bg-muted/50"
              >
                <div className="flex items-center gap-2.5">
                  {step.done ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" aria-hidden />
                  ) : (
                    <Circle className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                  )}
                  <span className={cn(step.done && "line-through text-muted-foreground")}>{step.label}</span>
                </div>
                <ArrowRight className="h-3.5 w-3.5 text-muted-foreground" aria-hidden />
              </Link>
            ))}
          </CardContent>
        </Card>

        <div className="space-y-6 lg:col-span-3">
          <Card className="border-[#E2E5E1]">
            <CardHeader className="flex flex-row items-center justify-between">
              <div>
                <CardTitle className="text-base">Today&apos;s schedule</CardTitle>
                <CardDescription>Appointments scheduled for {q.data.todayKey}.</CardDescription>
              </div>
              <Button asChild variant="outline" size="sm">
                <Link href={`/clinic/${slug}/appointments`}>View all</Link>
              </Button>
            </CardHeader>
            <CardContent>
              {upcomingToday.length === 0 ? (
                <EmptyState
                  icon={Clock}
                  title="No appointments today"
                  description="New manual or online bookings for today will appear here."
                  action={
                    <Button asChild size="sm" variant="outline">
                      <Link href={`/clinic/${slug}/appointments`}>Create manual appointment</Link>
                    </Button>
                  }
                />
              ) : (
                <div className="divide-y">
                  {upcomingToday.map((a) => (
                    <div key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
                      <div>
                        <p className="font-medium">
                          {a.patient.firstName} {a.patient.lastName}
                        </p>
                        <p className="text-xs text-muted-foreground">{a.start.replace("T", " at ")}</p>
                      </div>
                      <Badge variant={a.status === "confirmed" ? "success" : "warning"}>
                        {STATUS_LABELS[a.status] ?? a.status}
                      </Badge>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          <Card className="border-[#E2E5E1]">
            <CardHeader>
              <CardTitle className="text-base">Recent cancellations</CardTitle>
              <CardDescription>Latest cancelled or declined appointments.</CardDescription>
            </CardHeader>
            <CardContent>
              {recentCancellations.length === 0 ? (
                <EmptyState
                  icon={AlertCircle}
                  title="No recent cancellations"
                  description="Cancelled appointments will appear here so your team can follow up."
                />
              ) : (
                <div className="divide-y">
                  {recentCancellations.map((a) => (
                    <div key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
                      <div>
                        <p className="font-medium">
                          {a.patient.firstName} {a.patient.lastName}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {a.start.replace("T", " at ")}
                          {a.cancelReason || a.declineReason ? ` - ${a.cancelReason ?? a.declineReason}` : ""}
                        </p>
                      </div>
                      <Badge variant="danger" className="gap-1">
                        <XCircle className="h-3 w-3" aria-hidden />
                        {STATUS_LABELS[a.status] ?? a.status}
                      </Badge>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
