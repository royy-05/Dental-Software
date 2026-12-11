import type { AppointmentStatus } from "@/types";
import { STATUS_LABELS } from "@/types";
import { Badge, type BadgeProps } from "@/components/ui/badge";

export const STATUS_VARIANT: Record<AppointmentStatus, BadgeProps["variant"]> = {
  pending: "warning",
  unconfirmed: "warning",
  confirmed: "info",
  completed: "success",
  complete: "success",
  cancelled: "muted",
  no_show: "danger",
  declined: "violet",
};

export function StatusBadge({ status }: { status: AppointmentStatus }) {
  return <Badge variant={STATUS_VARIANT[status]}>{STATUS_LABELS[status]}</Badge>;
}
