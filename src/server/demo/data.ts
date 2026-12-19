import type { FlowConfig, FormField, Specialty, WeeklyHours, WidgetTheme } from "@/types";
import { defaultFlow } from "@/lib/clinic-defaults";

/** Deterministic PRNG (Mulberry32) so demo data is reproducible across runs. */
export function createRng(seed = 20261219) {
  let state = seed >>> 0;
  const next = () => {
    state += 0x6d2b79f5;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    int: (min: number, max: number) => Math.floor(next() * (max - min + 1)) + min,
    chance: (p: number) => next() < p,
    pick: <T,>(arr: readonly T[]): T => arr[Math.floor(next() * arr.length)]!,
    shuffle: <T,>(arr: readonly T[]): T[] => {
      const out = [...arr];
      for (let i = out.length - 1; i > 0; i--) {
        const j = Math.floor(next() * (i + 1));
        [out[i], out[j]] = [out[j]!, out[i]!];
      }
      return out;
    },
  };
}

export const DEMO_DOMAIN = "demo.kivihealth.test";
export const DEMO_GROUP_ID = "demo_group_gulf_dental";
export const DEMO_GROUP_NAME = "Gulf Dental Care Group";

export const DEMO_PLATFORM_USERS = [
  {
    id: "demo_user_support",
    name: "Nadia Qureshi",
    email: `demo.support@${DEMO_DOMAIN}`,
    platformRole: "support_agent" as const,
  },
  {
    id: "demo_user_billing",
    name: "Rohan Kulkarni",
    email: `demo.billing@${DEMO_DOMAIN}`,
    platformRole: "billing_admin" as const,
  },
];

export const DEMO_PLANS = [
  {
    id: "demo_starter",
    name: "Starter",
    priceMonthly: 299,
    currency: "AED",
    description: "Demo plan for single-location practices.",
    limits: { locations: 1, providers: 5, users: 5, bookingsPerMonth: 500, modules: ["performance"] },
  },
  {
    id: "demo_growth",
    name: "Growth",
    priceMonthly: 699,
    currency: "AED",
    description: "Demo plan for growing multi-provider clinics.",
    limits: { locations: 3, providers: 20, users: 15, bookingsPerMonth: 2500, modules: ["performance", "custom_domain"] },
  },
  {
    id: "demo_scale",
    name: "Scale",
    priceMonthly: 1299,
    currency: "AED",
    description: "Demo plan for multi-location clinic groups.",
    limits: { locations: 25, providers: 200, users: 100, bookingsPerMonth: 25000, modules: ["performance", "custom_domain", "rwg"] },
  },
];

export const DEMO_LIBRARY_REASONS = [
  { id: "demo_lr_01", name: "Routine Dental Checkup", description: "Comprehensive oral exam and care plan.", category: "preventive", duration: 30, patientType: "both", specialty: "dental" },
  { id: "demo_lr_02", name: "Scaling and Polishing", description: "Ultrasonic plaque removal and polishing.", category: "preventive", duration: 45, patientType: "both", specialty: "dental" },
  { id: "demo_lr_03", name: "Toothache Emergency", description: "Urgent pain evaluation and relief.", category: "urgent", duration: 30, patientType: "both", specialty: "dental" },
  { id: "demo_lr_04", name: "Teeth Whitening Consult", description: "Shade assessment and whitening options.", category: "cosmetic", duration: 30, patientType: "both", specialty: "dental" },
  { id: "demo_lr_05", name: "Clear Aligner Assessment", description: "Digital scan and orthodontic timeline.", category: "orthodontics", duration: 45, patientType: "new", specialty: "dental" },
  { id: "demo_lr_06", name: "Pediatric Dental Visit", description: "Gentle checkup for children and teens.", category: "pediatric", duration: 30, patientType: "both", specialty: "dental" },
  { id: "demo_lr_07", name: "Crown and Bridge Consult", description: "Restorative crown fitting discussion.", category: "restorative", duration: 45, patientType: "existing", specialty: "dental" },
  { id: "demo_lr_08", name: "Implant Evaluation", description: "Bone density review and implant planning.", category: "surgical", duration: 60, patientType: "new", specialty: "dental" },
  { id: "demo_lr_09", name: "Initial Physio Assessment", description: "Full movement screen and rehab goals.", category: "assessment", duration: 60, patientType: "new", specialty: "physio" },
  { id: "demo_lr_10", name: "Sports Injury Rehab", description: "Targeted recovery session for athletes.", category: "rehab", duration: 45, patientType: "both", specialty: "physio" },
  { id: "demo_lr_11", name: "Post-Op Mobility Session", description: "Guided joint mobilization after surgery.", category: "rehab", duration: 45, patientType: "existing", specialty: "physio" },
  { id: "demo_lr_12", name: "Dry Needling Therapy", description: "Trigger point release and muscle recovery.", category: "therapy", duration: 30, patientType: "existing", specialty: "physio" },
  { id: "demo_lr_13", name: "Spine and Posture Review", description: "Ergonomic and spinal mobility check.", category: "assessment", duration: 45, patientType: "both", specialty: "physio" },
  { id: "demo_lr_14", name: "Skin Consultation", description: "Diagnostic exam for common skin concerns.", category: "medical", duration: 30, patientType: "both", specialty: "dermatology" },
  { id: "demo_lr_15", name: "Acne Follow-Up", description: "Medication review and progress check.", category: "medical", duration: 20, patientType: "existing", specialty: "dermatology" },
  { id: "demo_lr_16", name: "Mole Mapping Check", description: "Full-body dermoscopy screening.", category: "screening", duration: 45, patientType: "both", specialty: "dermatology" },
  { id: "demo_lr_17", name: "Hair and Scalp Evaluation", description: "Root health check and treatment plan.", category: "medical", duration: 30, patientType: "new", specialty: "dermatology" },
  { id: "demo_lr_18", name: "Eczema Management Visit", description: "Flare control and barrier care review.", category: "medical", duration: 30, patientType: "both", specialty: "dermatology" },
];

export const DEMO_CARRIERS = [
  { id: "demo_car_01", name: "Crescent Health Shield", category: "uae" },
  { id: "demo_car_02", name: "Gulf Horizon Care", category: "uae" },
  { id: "demo_car_03", name: "Oasis Mutual Assurance", category: "uae" },
  { id: "demo_car_04", name: "Marina Health Plan", category: "uae" },
  { id: "demo_car_05", name: "Desert Pearl Medical", category: "uae" },
  { id: "demo_car_06", name: "Emirates Wellness Cover", category: "uae" },
  { id: "demo_car_07", name: "Deccan Care Insurance", category: "india" },
  { id: "demo_car_08", name: "Lotus Health Assurance", category: "india" },
  { id: "demo_car_09", name: "Saffron Shield Medical", category: "india" },
  { id: "demo_car_10", name: "Monsoon Mutual Health", category: "india" },
  { id: "demo_car_11", name: "Western Ghats Care Plan", category: "india" },
  { id: "demo_car_12", name: "Indus Family Cover", category: "india" },
];

export const DEMO_GLOBAL_TEMPLATES = [
  { id: "demo_tpl_01", event: "demo_welcome_new", name: "Demo Welcome New Patient", category: "onboarding", subject: "Welcome to {{clinic_name}}", body: "Hello {{patient_name}},\n\nWelcome to {{clinic_name}}. We look forward to caring for you." },
  { id: "demo_tpl_02", event: "demo_followup_care", name: "Demo Post-Visit Follow Up", category: "care", subject: "How are you feeling after your visit?", body: "Hello {{patient_name}},\n\nThank you for visiting {{clinic_name}}. Reach out if you have any questions." },
  { id: "demo_tpl_03", event: "demo_recall_6m", name: "Demo Six-Month Recall", category: "retention", subject: "Time for your routine visit at {{clinic_name}}", body: "Hello {{patient_name}},\n\nIt has been six months since your last visit. Book online anytime." },
  { id: "demo_tpl_04", event: "demo_intake_reminder", name: "Demo Intake Reminder", category: "booking", subject: "Please arrive 10 minutes early", body: "Hello {{patient_name}},\n\nPlease bring your ID and insurance card to your upcoming visit." },
  { id: "demo_tpl_05", event: "demo_waitlist_open", name: "Demo Earlier Slot Available", category: "booking", subject: "An earlier slot opened at {{clinic_name}}", body: "Hello {{patient_name}},\n\nA new appointment slot is open this week if you prefer to move up your visit." },
  { id: "demo_tpl_06", event: "demo_billing_receipt", name: "Demo Visit Receipt Notice", category: "billing", subject: "Your visit summary from {{clinic_name}}", body: "Hello {{patient_name}},\n\nYour receipt for {{rfv_name}} is ready at the front desk." },
  { id: "demo_tpl_07", event: "demo_no_show_rebook", name: "Demo Missed Visit Rebook", category: "retention", subject: "We missed you at {{clinic_name}}", body: "Hello {{patient_name}},\n\nWe noticed you could not make your visit. Reply or book a new time whenever convenient." },
  { id: "demo_tpl_08", event: "demo_feedback_note", name: "Demo Visit Feedback Request", category: "care", subject: "Share feedback on your visit to {{clinic_name}}", body: "Hello {{patient_name}},\n\nWe appreciate your time. Let our team know how your visit went." },
];

export interface DemoProviderSeed {
  key: string;
  displayName: string;
  title: string;
  specialty: string;
  role: "Doctor" | "Hygienist" | "Assistant";
  languages: string[];
  color: string;
  busyWeight: number;
}

export interface DemoReasonSeed {
  key: string;
  name: string;
  description: string;
  duration: number;
  price: number;
  patientType: "new" | "existing" | "both";
  color: string;
  questions?: FormField[];
}

export interface DemoClinicSeed {
  id: string;
  name: string;
  slug: string;
  customSlug: string | null;
  specialty: Specialty;
  region: "uae" | "india";
  country: string;
  city: string;
  area: string;
  timeZone: string;
  currency: string;
  phone: string;
  planId: string;
  groupId: string | null;
  theme: WidgetTheme;
  primaryColor: string;
  headerColor: string;
  secondaryColor: string;
  hours: WeeklyHours;
  shortFriday: boolean;
  empty: boolean;
  dailyMin: number;
  dailyMax: number;
  patientCount: number;
  aboutText: string;
  staffPrefix: string;
  staffNames: { owner: string; manager: string; frontDesk: string };
  operatories: string[];
  providers: DemoProviderSeed[];
  reasons: DemoReasonSeed[];
  carriers: { name: string; status: "in_network" | "out_of_network" | "not_accepted" }[];
  customIntakeField?: FormField;
  enabledSteps: Record<"provider" | "insurance" | "intake", boolean>;
  conditionNote: string;
  templateTone: string;
}

function makeHours(region: "uae" | "india"): WeeklyHours {
  if (region === "uae") {
    return {
      0: { enabled: true, start: "09:00", end: "18:00" },
      1: { enabled: true, start: "09:00", end: "19:00" },
      2: { enabled: true, start: "09:00", end: "19:00" },
      3: { enabled: true, start: "09:00", end: "19:00" },
      4: { enabled: true, start: "09:00", end: "18:00" },
      5: { enabled: true, start: "09:00", end: "13:00" },
      6: { enabled: true, start: "09:00", end: "18:00" },
    };
  }
  return {
    0: { enabled: false, start: "09:00", end: "17:00" },
    1: { enabled: true, start: "10:00", end: "19:00" },
    2: { enabled: true, start: "10:00", end: "19:00" },
    3: { enabled: true, start: "10:00", end: "19:00" },
    4: { enabled: true, start: "10:00", end: "19:00" },
    5: { enabled: true, start: "10:00", end: "19:00" },
    6: { enabled: true, start: "10:00", end: "17:00" },
  };
}

export const DEMO_CLINICS: DemoClinicSeed[] = [
  {
    id: "demo_clinic_brightsmile",
    name: "Bright Smile Dental",
    slug: "bright-smile-dental",
    customSlug: "bright-smile",
    specialty: "dental",
    region: "uae",
    country: "UAE",
    city: "Dubai",
    area: "Jumeirah Bay District",
    timeZone: "Asia/Dubai",
    currency: "AED",
    phone: "+971 50 000 1001",
    planId: "demo_scale",
    groupId: DEMO_GROUP_ID,
    theme: "full_page",
    primaryColor: "#0F766E",
    headerColor: "#0B2E2B",
    secondaryColor: "#E6F4F1",
    hours: makeHours("uae"),
    shortFriday: true,
    empty: false,
    dailyMin: 14,
    dailyMax: 20,
    patientCount: 220,
    aboutText: "Modern family and cosmetic dentistry practice serving families across central Dubai.",
    staffPrefix: "brightsmile",
    staffNames: { owner: "Dr. Tariq Al-Mansoori", manager: "Lina Haddad", frontDesk: "Maya Santos" },
    operatories: ["Suite 1", "Suite 2", "Suite 3", "Hygiene Bay"],
    providers: [
      { key: "p1", displayName: "Dr. Tariq Al-Mansoori", title: "BDS, MDS", specialty: "General Dentistry", role: "Doctor", languages: ["English", "Arabic"], color: "#0F766E", busyWeight: 1.35 },
      { key: "p2", displayName: "Dr. Ananya Nair", title: "MDS", specialty: "Orthodontics", role: "Doctor", languages: ["English", "Hindi", "Malayalam"], color: "#0284C7", busyWeight: 1.15 },
      { key: "p3", displayName: "Dr. Oliver Bennett", title: "DDS", specialty: "Cosmetic Dentistry", role: "Doctor", languages: ["English"], color: "#7C3AED", busyWeight: 1.0 },
      { key: "p4", displayName: "Dr. Hala Farah", title: "BDS", specialty: "Pediatric Dentistry", role: "Doctor", languages: ["English", "Arabic"], color: "#D97706", busyWeight: 0.9 },
      { key: "p5", displayName: "Carlo Reyes", title: "RDH", specialty: "Dental Hygiene", role: "Hygienist", languages: ["English", "Tagalog"], color: "#059669", busyWeight: 1.2 },
    ],
    reasons: [
      { key: "r1", name: "New Patient Exam", description: "Complete dental exam and digital scan.", duration: 45, price: 350, patientType: "new", color: "#0F766E", questions: [{ id: "q_bs_pain", type: "radio", label: "Are you experiencing any pain today?", required: true, hidden: false, width: "full", options: ["No", "Mild", "Severe"], conditions: [] }] },
      { key: "r2", name: "Routine Checkup", description: "Six-month dental review.", duration: 30, price: 250, patientType: "existing", color: "#0D9488" },
      { key: "r3", name: "Scaling and Polishing", description: "Professional cleaning and stain removal.", duration: 45, price: 420, patientType: "both", color: "#059669" },
      { key: "r4", name: "Emergency Toothache", description: "Same-day urgent assessment.", duration: 30, price: 300, patientType: "both", color: "#DC2626" },
      { key: "r5", name: "Teeth Whitening Consult", description: "Shade review and brightening plan.", duration: 30, price: 200, patientType: "both", color: "#7C3AED" },
      { key: "r6", name: "Clear Aligner Consult", description: "Orthodontic alignment review.", duration: 45, price: 400, patientType: "new", color: "#0284C7" },
      { key: "r7", name: "Kids Dental Checkup", description: "Gentle visit for young patients.", duration: 30, price: 220, patientType: "both", color: "#D97706" },
      { key: "r8", name: "Composite Filling", description: "Tooth-colored restoration.", duration: 45, price: 550, patientType: "existing", color: "#475569" },
      { key: "r9", name: "Crown Fitting", description: "Porcelain crown placement check.", duration: 60, price: 1800, patientType: "existing", color: "#1E40AF" },
      { key: "r10", name: "Dental Implant Consult", description: "Replacement tooth evaluation.", duration: 45, price: 450, patientType: "new", color: "#334155" },
    ],
    carriers: [
      { name: "Crescent Health Shield", status: "in_network" },
      { name: "Gulf Horizon Care", status: "in_network" },
      { name: "Oasis Mutual Assurance", status: "in_network" },
      { name: "Marina Health Plan", status: "out_of_network" },
      { name: "Desert Pearl Medical", status: "in_network" },
    ],
    customIntakeField: {
      id: "intake_bs_allergy",
      type: "short_text",
      label: "Any medication allergies or sensitivities?",
      placeholder: "e.g., Penicillin, latex, none",
      required: false,
      hidden: false,
      width: "full",
      conditions: [],
    },
    enabledSteps: { provider: true, insurance: true, intake: true },
    conditionNote: "Show allergy question when patient selects new patient.",
    templateTone: "warm and welcoming",
  },
  {
    id: "demo_clinic_palmfamily",
    name: "Palm Family Dental",
    slug: "palm-family-dental",
    customSlug: "palm-dental",
    specialty: "dental",
    region: "uae",
    country: "UAE",
    city: "Abu Dhabi",
    area: "Corniche West",
    timeZone: "Asia/Dubai",
    currency: "AED",
    phone: "+971 50 000 2002",
    planId: "demo_growth",
    groupId: DEMO_GROUP_ID,
    theme: "compact",
    primaryColor: "#1D4ED8",
    headerColor: "#1E3A8A",
    secondaryColor: "#EFF6FF",
    hours: makeHours("uae"),
    shortFriday: true,
    empty: false,
    dailyMin: 8,
    dailyMax: 13,
    patientCount: 165,
    aboutText: "Neighborhood dental practice focused on gentle preventive care for all ages in Abu Dhabi.",
    staffPrefix: "palmfamily",
    staffNames: { owner: "Dr. Samira Al-Khatib", manager: "Deepak Menon", frontDesk: "Claire Navarro" },
    operatories: ["Room A", "Room B", "Room C"],
    providers: [
      { key: "p1", displayName: "Dr. Samira Al-Khatib", title: "BDS", specialty: "Family Dentistry", role: "Doctor", languages: ["English", "Arabic"], color: "#1D4ED8", busyWeight: 1.25 },
      { key: "p2", displayName: "Dr. Vikram Joshi", title: "MDS", specialty: "Endodontics", role: "Doctor", languages: ["English", "Hindi"], color: "#0F766E", busyWeight: 1.0 },
      { key: "p3", displayName: "Grace Mendoza", title: "RDH", specialty: "Preventive Hygiene", role: "Hygienist", languages: ["English", "Tagalog"], color: "#059669", busyWeight: 1.1 },
    ],
    reasons: [
      { key: "r1", name: "First Visit Exam", description: "Baseline oral health evaluation.", duration: 45, price: 320, patientType: "new", color: "#1D4ED8" },
      { key: "r2", name: "Six-Month Checkup", description: "Routine recall visit.", duration: 30, price: 220, patientType: "existing", color: "#2563EB" },
      { key: "r3", name: "Cleaning and Polish", description: "Full ultrasonic dental cleaning.", duration: 45, price: 390, patientType: "both", color: "#059669" },
      { key: "r4", name: "Root Canal Consult", description: "Assessment for tooth sensitivity.", duration: 30, price: 280, patientType: "both", color: "#DC2626", questions: [{ id: "q_pf_sens", type: "checkbox", label: "Sensitive to hot or cold drinks?", required: false, hidden: false, width: "full", conditions: [] }] },
      { key: "r5", name: "Child Fluoride Visit", description: "Preventive pediatric enamel care.", duration: 30, price: 200, patientType: "both", color: "#D97706" },
      { key: "r6", name: "Gum Care Review", description: "Periodontal health screening.", duration: 30, price: 260, patientType: "existing", color: "#0F766E" },
      { key: "r7", name: "Urgent Dental Repair", description: "Chipped tooth or loose filling.", duration: 30, price: 310, patientType: "both", color: "#B91C1C" },
      { key: "r8", name: "Retainer Check", description: "Post-orthodontic fit check.", duration: 20, price: 150, patientType: "existing", color: "#4F46E5" },
    ],
    carriers: [
      { name: "Crescent Health Shield", status: "in_network" },
      { name: "Gulf Horizon Care", status: "in_network" },
      { name: "Emirates Wellness Cover", status: "in_network" },
      { name: "Marina Health Plan", status: "not_accepted" },
    ],
    customIntakeField: {
      id: "intake_pf_last_xray",
      type: "dropdown",
      label: "When was your last dental X-ray?",
      required: false,
      hidden: false,
      width: "half",
      options: ["Within 6 months", "6-12 months ago", "Over a year ago", "Not sure"],
      conditions: [],
    },
    enabledSteps: { provider: true, insurance: true, intake: false },
    conditionNote: "Show X-ray history for new patients.",
    templateTone: "clear and reassuring",
  },
  {
    id: "demo_clinic_motionphysio",
    name: "Motion Physio & Rehab",
    slug: "motion-physio-rehab",
    customSlug: "motion-physio",
    specialty: "physio",
    region: "uae",
    country: "UAE",
    city: "Dubai",
    area: "Business Creek Quarter",
    timeZone: "Asia/Dubai",
    currency: "AED",
    phone: "+971 52 000 3003",
    planId: "demo_growth",
    groupId: null,
    theme: "reason_first",
    primaryColor: "#B45309",
    headerColor: "#78350F",
    secondaryColor: "#FEF3C7",
    hours: makeHours("uae"),
    shortFriday: true,
    empty: false,
    dailyMin: 10,
    dailyMax: 16,
    patientCount: 185,
    aboutText: "Evidence-led physiotherapy, sports rehabilitation, and post-surgical recovery in Dubai.",
    staffPrefix: "motionphysio",
    staffNames: { owner: "Dr. Faisal Darwish", manager: "Hannah Cooper", frontDesk: "Rami Khoury" },
    operatories: ["Studio 1", "Studio 2", "Rehab Bay", "Manual Room"],
    providers: [
      { key: "p1", displayName: "Dr. Faisal Darwish", title: "DPT", specialty: "Sports Rehab", role: "Doctor", languages: ["English", "Arabic"], color: "#B45309", busyWeight: 1.3 },
      { key: "p2", displayName: "Dr. Meera Krishnan", title: "MPT", specialty: "Orthopedic Physio", role: "Doctor", languages: ["English", "Hindi", "Tamil"], color: "#0F766E", busyWeight: 1.15 },
      { key: "p3", displayName: "Daniel Brooks", title: "BSc PT", specialty: "Manual Therapy", role: "Doctor", languages: ["English"], color: "#2563EB", busyWeight: 1.0 },
      { key: "p4", displayName: "Leah Bautista", title: "PT", specialty: "Mobility Rehab", role: "Assistant", languages: ["English", "Tagalog"], color: "#059669", busyWeight: 0.9 },
    ],
    reasons: [
      { key: "r1", name: "Initial Assessment", description: "Full movement exam and recovery plan.", duration: 60, price: 480, patientType: "new", color: "#B45309", questions: [{ id: "q_mp_area", type: "dropdown", label: "Primary area of concern", required: true, hidden: false, width: "half", options: ["Back / Spine", "Knee", "Shoulder", "Neck", "Ankle / Foot"], conditions: [] }] },
      { key: "r2", name: "Follow-Up Therapy", description: "Guided exercise and manual session.", duration: 45, price: 360, patientType: "existing", color: "#D97706" },
      { key: "r3", name: "Sports Injury Recovery", description: "Return-to-sport rehab progression.", duration: 45, price: 400, patientType: "both", color: "#EA580C" },
      { key: "r4", name: "Back and Neck Relief", description: "Targeted spinal mobility therapy.", duration: 45, price: 380, patientType: "both", color: "#0F766E" },
      { key: "r5", name: "Post-Op Rehab Session", description: "Structured surgical recovery.", duration: 45, price: 420, patientType: "existing", color: "#2563EB" },
      { key: "r6", name: "Dry Needling Session", description: "Trigger point release treatment.", duration: 30, price: 290, patientType: "existing", color: "#7C3AED" },
      { key: "r7", name: "Running Gait Analysis", description: "Biomechanical stride assessment.", duration: 60, price: 520, patientType: "new", color: "#059669" },
      { key: "r8", name: "Desk Posture Screen", description: "Ergonomic tension evaluation.", duration: 30, price: 250, patientType: "both", color: "#475569" },
      { key: "r9", name: "Shoulder Mobility Check", description: "Rotator cuff strength testing.", duration: 45, price: 370, patientType: "both", color: "#0284C7" },
    ],
    carriers: [
      { name: "Gulf Horizon Care", status: "in_network" },
      { name: "Desert Pearl Medical", status: "in_network" },
      { name: "Oasis Mutual Assurance", status: "out_of_network" },
      { name: "Emirates Wellness Cover", status: "in_network" },
    ],
    customIntakeField: {
      id: "intake_mp_injury",
      type: "short_text",
      label: "When did the pain or injury start?",
      placeholder: "e.g., 2 weeks ago after running",
      required: false,
      hidden: false,
      width: "full",
      conditions: [],
    },
    enabledSteps: { provider: false, insurance: true, intake: true },
    conditionNote: "Show injury date for sports or assessment visits.",
    templateTone: "encouraging and active",
  },
  {
    id: "demo_clinic_clearskin",
    name: "Clear Skin Dermatology",
    slug: "clear-skin-dermatology",
    customSlug: "clear-skin",
    specialty: "dermatology",
    region: "india",
    country: "India",
    city: "Mumbai",
    area: "Bandra West",
    timeZone: "Asia/Kolkata",
    currency: "INR",
    phone: "+91 90000 40004",
    planId: "demo_scale",
    groupId: null,
    theme: "full_page",
    primaryColor: "#7E22CE",
    headerColor: "#581C87",
    secondaryColor: "#F3E8FF",
    hours: makeHours("india"),
    shortFriday: false,
    empty: false,
    dailyMin: 12,
    dailyMax: 18,
    patientCount: 205,
    aboutText: "Clinical dermatology, skin health screening, and hair care specialists in Mumbai.",
    staffPrefix: "clearskin",
    staffNames: { owner: "Dr. Kavita Deshmukh", manager: "Siddharth Rao", frontDesk: "Pooja Sharma" },
    operatories: ["Consult 1", "Consult 2", "Procedure Room", "Dermoscopy Suite"],
    providers: [
      { key: "p1", displayName: "Dr. Kavita Deshmukh", title: "MD Dermatology", specialty: "Clinical Dermatology", role: "Doctor", languages: ["English", "Hindi", "Marathi"], color: "#7E22CE", busyWeight: 1.3 },
      { key: "p2", displayName: "Dr. Arjun Malhotra", title: "MD Dermatology", specialty: "Hair and Scalp", role: "Doctor", languages: ["English", "Hindi", "Punjabi"], color: "#0F766E", busyWeight: 1.1 },
      { key: "p3", displayName: "Dr. Neha Iyer", title: "DNB", specialty: "Pediatric Skin Care", role: "Doctor", languages: ["English", "Hindi", "Tamil"], color: "#0284C7", busyWeight: 0.95 },
      { key: "p4", displayName: "Dr. Pranav Kulkarni", title: "MBBS, DDV", specialty: "Allergy and Eczema", role: "Doctor", languages: ["English", "Hindi", "Marathi"], color: "#D97706", busyWeight: 1.0 },
    ],
    reasons: [
      { key: "r1", name: "General Skin Consultation", description: "Comprehensive dermatology evaluation.", duration: 30, price: 1200, patientType: "both", color: "#7E22CE" },
      { key: "r2", name: "Acne Assessment", description: "Root-cause acne treatment plan.", duration: 30, price: 1100, patientType: "new", color: "#9333EA", questions: [{ id: "q_cs_prod", type: "short_text", label: "Current skincare prescriptions?", required: false, hidden: false, width: "full", conditions: [] }] },
      { key: "r3", name: "Acne Follow-Up", description: "Progress review and adjustments.", duration: 20, price: 800, patientType: "existing", color: "#A855F7" },
      { key: "r4", name: "Hair Fall Evaluation", description: "Scalp examination and bloodwork advice.", duration: 30, price: 1400, patientType: "new", color: "#0F766E" },
      { key: "r5", name: "Mole Mapping Screening", description: "Digital dermoscopy check.", duration: 45, price: 2200, patientType: "both", color: "#0284C7" },
      { key: "r6", name: "Eczema Flare Review", description: "Barrier repair and trigger management.", duration: 30, price: 1100, patientType: "both", color: "#D97706" },
      { key: "r7", name: "Allergy Patch Consult", description: "Contact dermatitis evaluation.", duration: 30, price: 1300, patientType: "new", color: "#DC2626" },
      { key: "r8", name: "Pediatric Rash Visit", description: "Gentle assessment for children.", duration: 20, price: 1000, patientType: "both", color: "#059669" },
      { key: "r9", name: "Sun Damage Check", description: "Pigmentation and prevention review.", duration: 30, price: 1500, patientType: "both", color: "#475569" },
      { key: "r10", name: "Nail Health Consult", description: "Fungal or brittle nail diagnosis.", duration: 20, price: 950, patientType: "both", color: "#2563EB" },
    ],
    carriers: [
      { name: "Deccan Care Insurance", status: "in_network" },
      { name: "Lotus Health Assurance", status: "in_network" },
      { name: "Saffron Shield Medical", status: "in_network" },
      { name: "Monsoon Mutual Health", status: "out_of_network" },
      { name: "Indus Family Cover", status: "in_network" },
    ],
    customIntakeField: {
      id: "intake_cs_trigger",
      type: "short_text",
      label: "Known skin allergies or triggers",
      placeholder: "e.g., fragrance, dust, seasonal",
      required: false,
      hidden: false,
      width: "full",
      conditions: [],
    },
    enabledSteps: { provider: true, insurance: false, intake: true },
    conditionNote: "Show trigger question when booking new skin visits.",
    templateTone: "calm and professional",
  },
  {
    id: "demo_clinic_greenfield",
    name: "Greenfield Family Clinic",
    slug: "greenfield-family-clinic",
    customSlug: null,
    specialty: "dental",
    region: "india",
    country: "India",
    city: "Pune",
    area: "Kalyani Nagar",
    timeZone: "Asia/Kolkata",
    currency: "INR",
    phone: "+91 90000 50005",
    planId: "demo_starter",
    groupId: null,
    theme: "compact",
    primaryColor: "#0D4F4B",
    headerColor: "#0B2E2B",
    secondaryColor: "#E8F1EF",
    hours: makeHours("india"),
    shortFriday: false,
    empty: true,
    dailyMin: 0,
    dailyMax: 0,
    patientCount: 0,
    aboutText: "",
    staffPrefix: "greenfield",
    staffNames: { owner: "Dr. Aditya Joshi", manager: "", frontDesk: "" },
    operatories: ["Room 1"],
    providers: [],
    reasons: [],
    carriers: [],
    enabledSteps: { provider: true, insurance: true, intake: false },
    conditionNote: "",
    templateTone: "standard",
  },
];

export function buildDemoFlow(clinic: DemoClinicSeed): FlowConfig {
  const base = defaultFlow(clinic.specialty);
  base.steps = base.steps.map((s) => {
    if (s.key === "provider") return { ...s, enabled: clinic.enabledSteps.provider };
    if (s.key === "insurance") return { ...s, enabled: clinic.enabledSteps.insurance };
    if (s.key === "intake") return { ...s, enabled: clinic.enabledSteps.intake };
    return s;
  });
  if (clinic.customIntakeField) {
    base.intakeFields = [
      {
        ...clinic.customIntakeField,
        conditions: [{ type: "patient_type", value: "new" }],
      },
    ];
  }
  base.messages.patientInfo = `Welcome to ${clinic.name}. Book your visit online in a few quick steps.`;
  base.rules.minNoticeHours = 1;
  base.rules.bookingWindowDays = 45;
  base.order = clinic.theme === "reason_first" ? "reason_first" : "provider_first";
  return base;
}

export const UAE_FIRST_NAMES = [
  "Omar", "Layla", "Youssef", "Fatima", "Karim", "Salma", "Rami", "Noor", "Zaid", "Mariam",
  "Hassan", "Amina", "Bilal", "Dina", "Sami", "Rana", "Aarav", "Priya", "Rohan", "Anjali",
  "Vikram", "Sneha", "Kabir", "Divya", "Liam", "Emma", "Noah", "Sophia", "Ethan", "Chloe",
  "James", "Olivia", "Marco", "Tessa", "Paolo", "Bianca", "Miguel", "Isabel", "Angelo", "Joy",
  "Tariq", "Yasmin", "Nadia", "Kareem", "Farah", "Imran", "Sana", "Rehan", "Maya", "Clara",
];

export const UAE_LAST_NAMES = [
  "Al-Farsi", "Haddad", "Mansoor", "Khoury", "Qureshi", "Darwish", "Al-Hashemi", "Sabbagh",
  "Patel", "Menon", "Sharma", "Nair", "Fernandes", "Kapoor", "Malik", "Desai",
  "Thompson", "Mitchell", "Carter", "Bennett", "Walker", "Collins", "Hayes", "Brooks",
  "Reyes", "Santos", "Navarro", "Mendoza", "Bautista", "Cruz", "Dizon", "Aquino",
];

export const INDIA_FIRST_NAMES = [
  "Aarav", "Ananya", "Vihaan", "Diya", "Aditya", "Isha", "Arjun", "Kavya", "Reyansh", "Meera",
  "Sai", "Riya", "Krishna", "Neha", "Rohan", "Priya", "Kabir", "Shruti", "Siddharth", "Tanvi",
  "Pranav", "Pooja", "Nikhil", "Swati", "Karan", "Aishwarya", "Varun", "Aditi", "Harsh", "Komal",
  "Manish", "Snehal", "Gaurav", "Nandini", "Tushar", "Pallavi", "Suresh", "Rashmi", "Deepak", "Bhavna",
  "Rajesh", "Sunita", "Amit", "Payal", "Vivek", "Mitali", "Abhishek", "Jyoti", "Yash", "Sakshi",
];

export const INDIA_LAST_NAMES = [
  "Deshmukh", "Kulkarni", "Joshi", "Patil", "Iyer", "Nair", "Sharma", "Verma", "Rao", "Reddy",
  "Mehta", "Shah", "Chopra", "Malhotra", "Bhatia", "Kapoor", "Gupta", "Agarwal", "Banerjee", "Chatterjee",
  "Menon", "Pillai", "Subramanian", "Krishnan", "Bhosale", "Gokhale", "Apte", "Kale", "Sawant", "Pawar",
];

export const APPOINTMENT_NOTES = [
  "Patient requested morning reminder call before arrival.",
  "Follow-up on previous treatment plan discussed last month.",
  "Bringing updated lab results to share with clinician.",
  "Prefers shorter explanation with printed aftercare steps.",
  "Confirmed parking instructions at check-in desk.",
  "Insurance pre-approval reference noted on file.",
  "Rescheduled earlier this week due to work travel.",
  "Requested review of comfort options before procedure.",
  "New contact phone confirmed at front desk.",
  "Annual preventive review with no current discomfort.",
  "Family member accompanying patient to this visit.",
  "Asked about payment plan options for follow-up care.",
];

export const TICKET_TEMPLATES = [
  { subject: "Holiday hours update question", category: "question", priority: "low", status: "resolved", body: "We need to close early next Tuesday afternoon. Should we use a schedule override or blockout?", reply: "Use a schedule override for that specific date so online booking automatically hides afternoon slots." },
  { subject: "New provider setup check", category: "question", priority: "normal", status: "open", body: "We added a part-time clinician starting next Monday. Can we verify they only appear for consultation reasons?", reply: "We checked your reason mappings and confirmed the new provider is linked only to consultations." },
  { subject: "Widget color contrast tweak", category: "feature_request", priority: "normal", status: "pending", body: "Could we verify our brand button color looks accessible inside our website popup embed?", reply: "Our team checked contrast ratios and recommended keeping the dark teal header for readability." },
  { subject: "Invoice PDF copy request", category: "billing", priority: "low", status: "closed", body: "Please share our latest monthly invoice summary for accounting records.", reply: "Your invoice summary is attached in the Billing section of your Settings page." },
  { subject: "Email reminder timing question", category: "bug", priority: "high", status: "open", body: "One patient mentioned their reminder arrived close to the evening cutoff. Can you verify quiet hours?", reply: "Investigating delivery logs for that clinic timezone now." },
];
