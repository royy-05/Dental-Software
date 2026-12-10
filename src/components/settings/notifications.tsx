"use client";

import { useState } from "react";
import type { Clinic } from "@/types";
import { DeliveryLog } from "@/components/messaging/delivery-log";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FieldError, SettingsCard, ToggleRow, useSaveClinic } from "./common";

const EMAIL_RE = /^\S+@\S+\.\S+$/;

export function NotificationSettings({ clinic }: { clinic: Clinic }) {
  const save = useSaveClinic();
  const [n, setN] = useState(clinic.settings.notifications);
  const [emails, setEmails] = useState(n.extraAlertEmails.join(", "));
  const emailList = emails.split(",").map((e) => e.trim()).filter(Boolean);
  const emailError = emailList.some((e) => !EMAIL_RE.test(e)) ? "One of the emails isn't valid." : !EMAIL_RE.test(n.clinicAlertEmail) ? "Clinic alert email isn't valid." : undefined;
  const hoursError = n.reminderFirstHours < 1 || n.reminderSecondHours < 1 || n.reminderSecondHours >= n.reminderFirstHours ? "The second reminder must be sooner than the first, and both at least 1 hour." : undefined;

  return (
    <div className="grid gap-6">
      <SettingsCard
        title="Email notifications"
        description="Configure practice alerts and patient reminder emails."
        footer={
          <Button
            disabled={!!emailError || !!hoursError}
            onClick={() => save("Updated notification settings", (c) => void (c.settings.notifications = { ...n, extraAlertEmails: emailList }))}
          >
            Save
          </Button>
        }
      >
        <ToggleRow id="nt-patient" label="Notify patient after booking" description="Send confirmation email immediately after booking." checked={n.notifyPatientAfterBooking} onChange={(v) => setN({ ...n, notifyPatientAfterBooking: v })} />
        <ToggleRow id="nt-reminders" label="Appointment reminders" checked={n.remindersEnabled} onChange={(v) => setN({ ...n, remindersEnabled: v })} />
        {n.remindersEnabled && (
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label htmlFor="nt-r1">First reminder (hours before)</Label>
              <Input id="nt-r1" type="number" min={1} max={168} value={n.reminderFirstHours} onChange={(e) => setN({ ...n, reminderFirstHours: Number(e.target.value) })} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="nt-r2">Second reminder (hours before)</Label>
              <Input id="nt-r2" type="number" min={1} max={48} value={n.reminderSecondHours} onChange={(e) => setN({ ...n, reminderSecondHours: Number(e.target.value) })} />
            </div>
            <div className="sm:col-span-2">
              <FieldError msg={hoursError} />
            </div>
          </div>
        )}
        <ToggleRow id="nt-summary" label="Daily summary of tomorrow's schedule" description="Emailed to the clinic each evening." checked={n.dailySummary} onChange={(v) => setN({ ...n, dailySummary: v })} />
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="grid gap-1.5">
            <Label htmlFor="nt-alert">Clinic alert email</Label>
            <Input id="nt-alert" type="email" value={n.clinicAlertEmail} onChange={(e) => setN({ ...n, clinicAlertEmail: e.target.value.trim() })} />
          </div>
          <div className="grid gap-1.5 sm:col-span-2">
            <Label htmlFor="nt-extra">Extra alert emails (comma-separated)</Label>
            <Input id="nt-extra" value={emails} placeholder="owner@example.com, manager@example.com" onChange={(e) => setEmails(e.target.value)} />
            <FieldError msg={emailError} />
          </div>
        </div>
      </SettingsCard>

      <SettingsCard title="Delivery log" description="Email notifications sent for this clinic.">
        <DeliveryLog clinicId={clinic.id} />
      </SettingsCard>
    </div>
  );
}
