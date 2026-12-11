"use client";

import { useState } from "react";
import { format, subDays } from "date-fns";
import { BarChart3, Download } from "lucide-react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { RequireClinicPermission } from "@/components/shared/guards";
import { useClinicContext } from "@/components/clinic/shell";
import { useClinicAnalytics } from "@/lib/api/clinic";
import { PageHeader, StatCard } from "@/components/shared/page-header";
import { EmptyState, ErrorState, LoadingState } from "@/components/shared/states";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

const PIE_COLORS = ["#0D4F4B", "#2E7D32", "#ED6C02", "#D32F2F", "#64748B"];

export default function ClinicAnalyticsPage() {
  return (
    <RequireClinicPermission perm="reports:view">
      <AnalyticsContent />
    </RequireClinicPermission>
  );
}

function AnalyticsContent() {
  const { clinicId } = useClinicContext();
  const [from, setFrom] = useState(format(subDays(new Date(), 29), "yyyy-MM-dd"));
  const [to, setTo] = useState(format(new Date(), "yyyy-MM-dd"));

  const analyticsQ = useClinicAnalytics({ from, to });

  if (analyticsQ.isLoading) return <LoadingState label="Loading clinic analytics..." />;
  if (analyticsQ.isError || !analyticsQ.data) return <ErrorState error={analyticsQ.error} onRetry={() => analyticsQ.refetch()} />;

  const { summary, overTime, byStatus, bySource, topReasons, topProviders } = analyticsQ.data;
  const hasData = summary.totalBookings > 0;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Analytics"
        description="Real booking metrics, statuses, channels, no-show rate, and clinician utilization."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Input type="date" className="w-36" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="From date" />
            <span className="text-xs text-muted-foreground">to</span>
            <Input type="date" className="w-36" value={to} onChange={(e) => setTo(e.target.value)} aria-label="To date" />
            {clinicId && (
              <Button asChild variant="outline" size="sm">
                <a href={`/api/clinics/${clinicId}/analytics?from=${from}&to=${to}&format=csv`}>
                  <Download className="mr-2 h-4 w-4" aria-hidden />
                  Export CSV
                </a>
              </Button>
            )}
          </div>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Total bookings" value={summary.totalBookings} hint={`${summary.newPatients} new, ${summary.returningPatients} returning`} />
        <StatCard label="Confirmed" value={summary.confirmed} hint={`${summary.pending} pending review`} />
        <StatCard label="Completed" value={summary.completed} hint={`${summary.cancelled} cancelled`} />
        <StatCard label="No-show rate" value={`${summary.noShowRate}%`} hint={`${summary.noShows} no-shows`} />
      </div>

      {!hasData ? (
        <Card className="border-[#E2E5E1]">
          <CardContent className="p-0">
            <EmptyState
              icon={BarChart3}
              title="No booking analytics in this date range"
              description="Metrics and charts will populate automatically once appointments are created."
            />
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card className="border-[#E2E5E1] lg:col-span-2">
            <CardHeader>
              <CardTitle className="text-base">Bookings over time</CardTitle>
              <CardDescription>Daily booking volume from {from} to {to}.</CardDescription>
            </CardHeader>
            <CardContent className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={overTime}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E5E1" />
                  <XAxis dataKey="day" tick={{ fontSize: 12 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                  <Tooltip />
                  <Area type="monotone" dataKey="total" name="Total bookings" stroke="#0D4F4B" fill="#0D4F4B" fillOpacity={0.18} />
                </AreaChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>

          <Card className="border-[#E2E5E1]">
            <CardHeader>
              <CardTitle className="text-base">By status</CardTitle>
              <CardDescription>Distribution across appointment statuses.</CardDescription>
            </CardHeader>
            <CardContent className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={byStatus} dataKey="count" nameKey="status" cx="50%" cy="50%" outerRadius={80} label>
                    {byStatus.map((_, idx) => (
                      <Cell key={idx} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>

          <Card className="border-[#E2E5E1]">
            <CardHeader>
              <CardTitle className="text-base">By booking channel</CardTitle>
              <CardDescription>Manual desk entry vs widget vs booking page.</CardDescription>
            </CardHeader>
            <CardContent className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={bySource}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E5E1" />
                  <XAxis
                    dataKey="source"
                    tick={{ fontSize: 12 }}
                    tickFormatter={(v) =>
                      v === "widget" ? "Booking widget" : v === "booking_page" ? "Booking page" : v === "manual" ? "Manual" : String(v)
                    }
                  />
                  <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                  <Tooltip />
                  <Bar dataKey="count" name="Bookings" fill="#0D4F4B" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>

          <Card className="border-[#E2E5E1]">
            <CardHeader>
              <CardTitle className="text-base">Top visit reasons</CardTitle>
              <CardDescription>Most frequently booked visit types.</CardDescription>
            </CardHeader>
            <CardContent className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={topReasons} layout="vertical">
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E5E1" />
                  <XAxis type="number" allowDecimals={false} tick={{ fontSize: 12 }} />
                  <YAxis dataKey="name" type="category" width={130} tick={{ fontSize: 12 }} />
                  <Tooltip />
                  <Bar dataKey="count" name="Bookings" fill="#0D4F4B" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>

          <Card className="border-[#E2E5E1]">
            <CardHeader>
              <CardTitle className="text-base">Top providers</CardTitle>
              <CardDescription>Active bookings by clinician.</CardDescription>
            </CardHeader>
            <CardContent className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={topProviders} layout="vertical">
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E5E1" />
                  <XAxis type="number" allowDecimals={false} tick={{ fontSize: 12 }} />
                  <YAxis dataKey="name" type="category" width={130} tick={{ fontSize: 12 }} />
                  <Tooltip />
                  <Bar dataKey="count" name="Bookings" fill="#0B2E2B" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
