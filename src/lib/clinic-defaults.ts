import type {
  ClinicSettings,
  FlowConfig,
  FormField,
  InsuranceSettings,
  Specialty,
  StepConfig,
  WeeklyHours,
} from "@/types";

export function weeklyHours(start = "09:00", end = "18:00", days: number[] = [1, 2, 3, 4, 5]): WeeklyHours {
  const h = {} as WeeklyHours;
  for (let d = 0; d < 7; d++) h[d as 0] = { enabled: days.includes(d), start, end };
  return h;
}

export const DEFAULT_PRIVACY = `Privacy Notice (Draft)

We collect only the information needed to schedule and coordinate your clinic appointment. Customize this policy for your practice before enabling public online booking.`;

export const DEFAULT_TERMS = `Booking Terms (Draft)

Please arrive 10 minutes before your appointment and notify the clinic inside the cancellation window if your plans change. Customize these terms before enabling public online booking.`;

export function defaultClinicSettings(clinicEmail: string): ClinicSettings {
  return {
    widget: { redirectDelaySec: 5 },
    confirmation: {
      confirmedStatuses: ["confirmed", "completed"],
      sendConfirmPrompt: true,
      pmsWritebackStatuses: ["confirmed", "cancelled"],
    },
    legal: {
      privacyEnabled: true,
      privacyText: DEFAULT_PRIVACY,
      termsEnabled: true,
      termsText: DEFAULT_TERMS,
      termsVersion: "2026-01",
    },
    scheduling: { autoSync: false, blockScheduling: false, blockoutsToSkip: [], unarchivePatientOnBooking: true },
    notifications: {
      smsAlertsToClinic: false,
      notifyPatientAfterBooking: true,
      remindersEnabled: true,
      reminderFirstHours: 24,
      reminderSecondHours: 2,
      extraAlertEmails: [],
      leaveReasonOutOfSms: false,
      dailySummary: false,
      clinicAlertEmail: clinicEmail,
    },
    reports: { monthlyEmail: false, recipients: clinicEmail ? [clinicEmail] : [] },
    payment: { stripeConnected: false },
  };
}

export function defaultInsuranceSettings(): InsuranceSettings {
  return {
    acceptOtherInsurance: true,
    optionalFields: false,
    extraQuestions: [],
    warnings: {
      other: "We will verify your insurance coverage prior to your visit.",
      outOfNetwork: "We are out of network with this carrier. You can still book as a self-pay patient.",
      notAccepted: "This insurance carrier is not accepted. You may book as a self-pay patient.",
    },
  };
}

function builtIn(
  id: string,
  builtInKey: FormField["builtIn"],
  label: string,
  type: FormField["type"],
  width: "half" | "full",
  required = true,
): FormField {
  return { id, type, label, required, hidden: false, width, builtIn: builtInKey, conditions: [], placeholder: "" };
}

export function defaultDetailFields(): FormField[] {
  return [
    builtIn("f_first", "firstName", "First name", "short_text", "half"),
    builtIn("f_last", "lastName", "Last name", "short_text", "half"),
    builtIn("f_dob", "dob", "Date of birth", "date", "half"),
    builtIn("f_phone", "phone", "Phone number", "phone", "half"),
    builtIn("f_email", "email", "Email", "email", "full"),
    builtIn("f_message", "message", "Visit notes", "long_text", "full", false),
  ];
}

export function defaultSteps(): StepConfig[] {
  return [
    { key: "reason", enabled: true, title: "Reason for visit", subtitle: "What brings you in?", buttonText: "Continue", conditions: [] },
    { key: "provider", enabled: true, title: "Choose a provider", subtitle: "Pick a clinician or first available.", buttonText: "Continue", conditions: [] },
    { key: "datetime", enabled: true, title: "Date and time", subtitle: "Select an available slot.", buttonText: "Continue", conditions: [] },
    { key: "details", enabled: true, title: "Patient details", subtitle: "Tell us who the appointment is for.", buttonText: "Continue", conditions: [] },
    { key: "insurance", enabled: true, title: "Insurance", subtitle: "Select your insurance or self-pay.", buttonText: "Continue", conditions: [] },
    { key: "intake", enabled: false, title: "Pre-visit questions", subtitle: "Helps the clinician prepare.", buttonText: "Continue", conditions: [] },
    { key: "review", enabled: true, title: "Review and confirm", subtitle: "Confirm your visit details.", buttonText: "Confirm booking", conditions: [] },
  ];
}

const INTAKE: Record<Specialty, FormField[]> = {
  dental: [],
  physio: [],
  dermatology: [],
};

export function defaultFlow(specialty: Specialty): FlowConfig {
  return {
    steps: defaultSteps(),
    order: "reason_first",
    reasonDisplay: specialty === "physio" ? "tabs" : "sections",
    fields: defaultDetailFields(),
    intakeFields: structuredClone(INTAKE[specialty]),
    messages: {
      patientInfo: "Welcome. Choose a reason and time below to request or book your visit.",
      paidAppointmentNote: "",
      noInsuranceMessage: "Self-pay options are available at check-in.",
      consentText: "I agree to receive appointment confirmation and schedule emails regarding my visit.",
      termsUrl: "",
      privacyUrl: "",
    },
    rules: {
      minNoticeHours: 2,
      bookingWindowDays: 60,
      slotInterval: 15,
      bufferMinutes: 0,
      dailyCap: 0,
      cancellationWindowHours: 24,
      acceptingPatients: true,
      pausedMessage: "Online booking is temporarily paused. Please contact the clinic directly.",
    },
    otpEnabled: false,
    fileUploadEnabled: false,
  };
}
