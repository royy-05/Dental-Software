/**
 * Central feature gate for staged rollout.
 * Clinic panel, patient widget, embed demo, SMS, WhatsApp and payment gateway remain off in this phase.
 */
export const FEATURES = {
  clinicPanel: true,
  clinicLogin: true,
  widget: true,
  bookingPage: true,
  patientWidget: true,
  embedDemo: process.env.NODE_ENV !== "production",
  sms: false,
  whatsapp: false,
  billingGateway: false,
} as const;

export type SystemFeature = keyof typeof FEATURES;

export interface PlatformFlagDefinition {
  key: string;
  label: string;
  description: string;
  defaultEnabled: boolean;
  stage: "active" | "later_phase";
}

export const PLATFORM_FLAG_CATALOG: PlatformFlagDefinition[] = [
  {
    key: "email_notifications",
    label: "Email notifications",
    description: "Transactional invite, security and booking lifecycle emails sent over SMTP or console.",
    defaultEnabled: true,
    stage: "active",
  },
  {
    key: "audit_before_after",
    label: "Detailed audit diffs",
    description: "Record structured before and after snapshots on privileged admin mutations.",
    defaultEnabled: true,
    stage: "active",
  },
  {
    key: "clinic_self_registration",
    label: "Clinic self-service onboarding",
    description: "Allow clinics to request workspace setup without manual provisioning.",
    defaultEnabled: false,
    stage: "later_phase",
  },
  {
    key: "performance",
    label: "Clinic performance reports",
    description: "Enable conversion, source ROI and provider utilization analytics for clinics.",
    defaultEnabled: true,
    stage: "later_phase",
  },
  {
    key: "rwg",
    label: "Reserve with Google",
    description: "Expose Google Search and Maps booking feed controls.",
    defaultEnabled: false,
    stage: "later_phase",
  },
  {
    key: "custom_domain",
    label: "Custom clinic domains",
    description: "Allow clinics to host booking links under their own domain.",
    defaultEnabled: false,
    stage: "later_phase",
  },
  {
    key: "file_uploads",
    label: "Encrypted patient file uploads",
    description: "Accept pre-visit attachments once encrypted object storage is configured.",
    defaultEnabled: false,
    stage: "later_phase",
  },
  {
    key: "payments",
    label: "Online booking deposits",
    description: "Collect appointment deposits via payment gateway integration.",
    defaultEnabled: false,
    stage: "later_phase",
  },
];
