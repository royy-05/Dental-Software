/**
 * Shared booking slug validation and reserved-word list used by both Zod schemas and UI forms.
 */
export const RESERVED_SLUGS = new Set([
  "admin",
  "clinic",
  "clinics",
  "login",
  "logout",
  "register",
  "signup",
  "signin",
  "signout",
  "forgot-password",
  "reset-password",
  "invite",
  "account",
  "api",
  "auth",
  "book",
  "booking",
  "bookings",
  "confirmed",
  "manage",
  "embed",
  "embed-demo",
  "webhooks",
  "webhook",
  "health",
  "status",
  "public",
  "private",
  "static",
  "assets",
  "favicon",
  "robots",
  "sitemap",
  "www",
  "app",
  "mail",
  "support",
  "billing",
  "terms",
  "privacy",
  "new",
  "appointments",
  "patients",
  "providers",
  "schedule",
  "reasons",
  "locations",
  "insurances",
  "widget",
  "templates",
  "analytics",
  "team",
  "settings",
  "form-analytics",
  "performance",
  "edit",
  "settings",
  "system",
  "users",
]);

export function normalizeSlug(raw: string): string {
  return raw.trim().toLowerCase();
}

export function validateSlugError(raw: string): string | undefined {
  if (!raw) return undefined;
  const s = normalizeSlug(raw);
  if (s.length < 3 || s.length > 60) return "Slug must be 3 to 60 characters.";
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(s)) return "Use lowercase letters, numbers and single hyphens.";
  if (RESERVED_SLUGS.has(s)) return "That slug is reserved. Choose another.";
  return undefined;
}
