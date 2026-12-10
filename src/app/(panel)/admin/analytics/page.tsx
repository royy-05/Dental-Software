"use client";

import { useState } from "react";
import { BarChart3, Download } from "lucide-react";
import { useAdminAnalytics } from "@/lib/api/admin";
import { RequirePlatformPermission } from "@/components/admin/shell";
import { PageHeader, StatCard } from "@/components/shared/page-header";
import { EmptyState, ErrorState, LoadingState } from "@/components/shared/states";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export default function AdminAnalyticsPage() {
  return (
    <RequirePlatformPermission perm="analytics:read">
      <AnalyticsContent />
    </RequirePlatformPermission>
  );
}

function AnalyticsContent() {
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [days, setDays] = useState(30);

  const q = useAdminAnalytics(from && to ? { from, to } : { days });
  if (q.isLoading) return <LoadingState label="Computing platform analytics..." />;
  if (q.isError || !q.data) return <ErrorState onRetry={() => q.refetch()} />;

  const { summary, series, bookings, from: resolvedFrom, to: resolvedTo } = q.data;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Platform analytics"
        description={`Real database counts from ${resolvedFrom} to ${resolvedTo}.`}
        actions={
          <Button asChild variant="outline" size="sm">
            <a href={`/api/admin/analytics?format=csv&from=${resolvedFrom}&to=${resolvedTo}`}>
              <Download className="mr-1.5 h-4 w-4" aria-hidden /> Export CSV
            </a>
          </Button>
        }
      />

      <div className="flex flex-wrap items-center gap-3 rounded-lg border bg-white p-3 text-sm">
        <div className="flex gap-1.5">
          {[7, 30, 90].map((d) => (
            <Button
              key={d}
              size="sm"
              variant={!from && !to && days === d ? "default" : "outline"}
              onClick={() => {
                setFrom("");
                setTo("");
                setDays(d);
              }}
            >
              Last {d}d
            </Button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <Input type="date" aria-label="Start date" value={from} onChange={(e) => setFrom(e.target.value)} className="h-8 w-auto" />
          <span>to</span>
          <Input type="date" aria-label="End date" value={to} onChange={(e) => setTo(e.target.value)} className="h-8 w-auto" />
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <StatCard label="Total clinics" value={summary.totalClinics} hint={`${summary.activeClinics} active`} />
        <StatCard label="Platform users" value={summary.platformUsers} />
        <StatCard label="Emails sent" value={summary.emailsSentInRange} hint="In selected window" />
        <StatCard label="Email failures" value={summary.emailsFailedInRange} hint={`${summary.emailsQueuedInRange} queued`} />
        <StatCard label="Patient bookings" value={summary.bookingsInRange} hint={bookings.available ? "Across all clinics" : "Widget inactive"} />
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Booking metrics</CardTitle>
          <CardDescription>Appointment throughput, completion and no-show breakdown.</CardDescription>
        </CardHeader>
        <CardContent>
          {!bookings.available ? (
            <EmptyState
              icon={BarChart3}
              title="No bookings recorded yet"
              description={bookings.note ?? "Booking metrics appear once clinics launch and patient appointments are created."}
            />
          ) : (
            <div className="grid gap-4 sm:grid-cols-3 text-sm">
              <StatCard label="Total appointments" value={bookings.totalBookings} />
              <StatCard label="Completed" value={bookings.completed} />
              <StatCard label="Cancelled / No-shows" value={bookings.cancelled + bookings.noShows} />
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Daily breakdown</CardTitle>
          <CardDescription>Clinic growth, user additions and email delivery per day.</CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Date</TableHead>
                <TableHead>New clinics</TableHead>
                <TableHead>Total clinics</TableHead>
                <TableHead>New users</TableHead>
                <TableHead>Emails sent</TableHead>
                <TableHead>Emails failed</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {[...series].reverse().slice(0, 31).map((row) => (
                <TableRow key={row.day}>
                  <TableCell className="font-mono text-xs">{row.day}</TableCell>
                  <TableCell>{row.clinicsCreated}</TableCell>
                  <TableCell>{row.clinicsTotal}</TableCell>
                  <TableCell>{row.usersCreated}</TableCell>
                  <TableCell>{row.emailsSent}</TableCell>
                  <TableCell>{row.emailsFailed}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
