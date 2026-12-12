/*
  Warnings:

  - A unique constraint covering the columns `[idempotency_key]` on the table `appointments` will be added. If there are existing duplicate values, this will fail.

*/
-- DropIndex
DROP INDEX "provider_hours_provider_id_weekday_key";

-- AlterTable
ALTER TABLE "appointments" ADD COLUMN     "cancel_reason" TEXT,
ADD COLUMN     "consent_at" TIMESTAMPTZ(3),
ADD COLUMN     "idempotency_key" TEXT,
ADD COLUMN     "location_id" TEXT,
ADD COLUMN     "referrer_domain" TEXT;

-- AlterTable
ALTER TABLE "blockouts" ADD COLUMN     "location_id" TEXT;

-- AlterTable
ALTER TABLE "clinics" ADD COLUMN     "about_text" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "allowed_origins" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "booking_page_enabled" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "cutoff_hours" INTEGER NOT NULL DEFAULT 24,
ADD COLUMN     "default_language" TEXT NOT NULL DEFAULT 'en',
ADD COLUMN     "logo_url" TEXT,
ADD COLUMN     "require_insurance" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "show_bios" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "show_prices" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "website" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "widget_enabled" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE "memberships" ADD COLUMN     "status" TEXT NOT NULL DEFAULT 'active';

-- AlterTable
ALTER TABLE "patients" ADD COLUMN     "consent_at" TIMESTAMPTZ(3),
ADD COLUMN     "consent_given" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "consent_ip" TEXT,
ADD COLUMN     "gender" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "insurance" JSONB,
ADD COLUMN     "notes" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- AlterTable
ALTER TABLE "provider_hours" ADD COLUMN     "location_id" TEXT;

-- AlterTable
ALTER TABLE "providers" ADD COLUMN     "languages" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "specialty" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "title" TEXT NOT NULL DEFAULT '';

-- AlterTable
ALTER TABLE "reasons" ADD COLUMN     "price" INTEGER;

-- CreateTable
CREATE TABLE "clinic_slug_history" (
    "id" TEXT NOT NULL,
    "clinic_id" TEXT NOT NULL,
    "old_slug" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "clinic_slug_history_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "locations" (
    "id" TEXT NOT NULL,
    "clinic_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "address" TEXT NOT NULL DEFAULT '',
    "city" TEXT NOT NULL DEFAULT '',
    "country" TEXT NOT NULL DEFAULT '',
    "map_link" TEXT NOT NULL DEFAULT '',
    "phone" TEXT NOT NULL DEFAULT '',
    "email" TEXT NOT NULL DEFAULT '',
    "time_zone" TEXT NOT NULL DEFAULT 'Asia/Dubai',
    "active" BOOLEAN NOT NULL DEFAULT true,
    "order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "locations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "provider_locations" (
    "clinic_id" TEXT NOT NULL,
    "provider_id" TEXT NOT NULL,
    "location_id" TEXT NOT NULL,

    CONSTRAINT "provider_locations_pkey" PRIMARY KEY ("provider_id","location_id")
);

-- CreateTable
CREATE TABLE "schedule_overrides" (
    "id" TEXT NOT NULL,
    "clinic_id" TEXT NOT NULL,
    "provider_id" TEXT,
    "location_id" TEXT,
    "date" DATE NOT NULL,
    "closed" BOOLEAN NOT NULL DEFAULT false,
    "ranges" JSONB NOT NULL DEFAULT '[]',
    "note" TEXT NOT NULL DEFAULT '',

    CONSTRAINT "schedule_overrides_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "email_verifications" (
    "id" TEXT NOT NULL,
    "clinic_id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "session_id" TEXT NOT NULL,
    "code_hash" TEXT NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "verified_at" TIMESTAMPTZ(3),
    "ip" TEXT NOT NULL DEFAULT '',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "email_verifications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "manage_tokens" (
    "id" TEXT NOT NULL,
    "clinic_id" TEXT NOT NULL,
    "appointment_id" TEXT NOT NULL,
    "token_hash" TEXT NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "revoked_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "manage_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "clinic_slug_history_old_slug_key" ON "clinic_slug_history"("old_slug");

-- CreateIndex
CREATE INDEX "clinic_slug_history_clinic_id_idx" ON "clinic_slug_history"("clinic_id");

-- CreateIndex
CREATE INDEX "locations_clinic_id_order_idx" ON "locations"("clinic_id", "order");

-- CreateIndex
CREATE INDEX "provider_locations_clinic_id_idx" ON "provider_locations"("clinic_id");

-- CreateIndex
CREATE INDEX "schedule_overrides_clinic_id_date_idx" ON "schedule_overrides"("clinic_id", "date");

-- CreateIndex
CREATE INDEX "schedule_overrides_provider_id_date_idx" ON "schedule_overrides"("provider_id", "date");

-- CreateIndex
CREATE INDEX "email_verifications_clinic_id_email_session_id_idx" ON "email_verifications"("clinic_id", "email", "session_id");

-- CreateIndex
CREATE INDEX "email_verifications_expires_at_idx" ON "email_verifications"("expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "manage_tokens_token_hash_key" ON "manage_tokens"("token_hash");

-- CreateIndex
CREATE INDEX "manage_tokens_appointment_id_revoked_at_idx" ON "manage_tokens"("appointment_id", "revoked_at");

-- CreateIndex
CREATE INDEX "manage_tokens_clinic_id_idx" ON "manage_tokens"("clinic_id");

-- CreateIndex
CREATE UNIQUE INDEX "appointments_idempotency_key_key" ON "appointments"("idempotency_key");

-- CreateIndex
CREATE INDEX "appointments_clinic_id_location_id_start_idx" ON "appointments"("clinic_id", "location_id", "start");

-- CreateIndex
CREATE INDEX "memberships_user_id_idx" ON "memberships"("user_id");

-- CreateIndex
CREATE INDEX "provider_hours_provider_id_location_id_weekday_idx" ON "provider_hours"("provider_id", "location_id", "weekday");

-- AddForeignKey
ALTER TABLE "clinic_slug_history" ADD CONSTRAINT "clinic_slug_history_clinic_id_fkey" FOREIGN KEY ("clinic_id") REFERENCES "clinics"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "locations" ADD CONSTRAINT "locations_clinic_id_fkey" FOREIGN KEY ("clinic_id") REFERENCES "clinics"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "provider_locations" ADD CONSTRAINT "provider_locations_provider_id_fkey" FOREIGN KEY ("provider_id") REFERENCES "providers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "provider_locations" ADD CONSTRAINT "provider_locations_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "locations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "provider_hours" ADD CONSTRAINT "provider_hours_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "locations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "schedule_overrides" ADD CONSTRAINT "schedule_overrides_clinic_id_fkey" FOREIGN KEY ("clinic_id") REFERENCES "clinics"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "schedule_overrides" ADD CONSTRAINT "schedule_overrides_provider_id_fkey" FOREIGN KEY ("provider_id") REFERENCES "providers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "schedule_overrides" ADD CONSTRAINT "schedule_overrides_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "locations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "locations"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "email_verifications" ADD CONSTRAINT "email_verifications_clinic_id_fkey" FOREIGN KEY ("clinic_id") REFERENCES "clinics"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "manage_tokens" ADD CONSTRAINT "manage_tokens_clinic_id_fkey" FOREIGN KEY ("clinic_id") REFERENCES "clinics"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "manage_tokens" ADD CONSTRAINT "manage_tokens_appointment_id_fkey" FOREIGN KEY ("appointment_id") REFERENCES "appointments"("id") ON DELETE CASCADE ON UPDATE CASCADE;
-- Row-Level Security policies for new Phase B clinic tables:
-- Location (locations), ProviderLocation (provider_locations),
-- ScheduleOverride (schedule_overrides), ClinicSlugHistory (clinic_slug_history).
-- Append this SQL to your generated clinic_panel_phase migration before running migrate deploy/dev.

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  locations,
  provider_locations,
  schedule_overrides,
  clinic_slug_history
TO kivi_app;

-- locations
ALTER TABLE locations ENABLE ROW LEVEL SECURITY;
ALTER TABLE locations FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON locations;
CREATE POLICY tenant_isolation ON locations
  USING (
    current_setting('app.scope', true) = 'platform'
    OR (
      current_setting('app.scope', true) = 'tenant'
      AND clinic_id = NULLIF(current_setting('app.clinic_id', true), '')
    )
  )
  WITH CHECK (
    current_setting('app.scope', true) = 'platform'
    OR (
      current_setting('app.scope', true) = 'tenant'
      AND clinic_id = NULLIF(current_setting('app.clinic_id', true), '')
    )
  );

-- provider_locations
ALTER TABLE provider_locations ENABLE ROW LEVEL SECURITY;
ALTER TABLE provider_locations FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON provider_locations;
CREATE POLICY tenant_isolation ON provider_locations
  USING (
    current_setting('app.scope', true) = 'platform'
    OR (
      current_setting('app.scope', true) = 'tenant'
      AND clinic_id = NULLIF(current_setting('app.clinic_id', true), '')
    )
  )
  WITH CHECK (
    current_setting('app.scope', true) = 'platform'
    OR (
      current_setting('app.scope', true) = 'tenant'
      AND clinic_id = NULLIF(current_setting('app.clinic_id', true), '')
    )
  );

-- schedule_overrides
ALTER TABLE schedule_overrides ENABLE ROW LEVEL SECURITY;
ALTER TABLE schedule_overrides FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON schedule_overrides;
CREATE POLICY tenant_isolation ON schedule_overrides
  USING (
    current_setting('app.scope', true) = 'platform'
    OR (
      current_setting('app.scope', true) = 'tenant'
      AND clinic_id = NULLIF(current_setting('app.clinic_id', true), '')
    )
  )
  WITH CHECK (
    current_setting('app.scope', true) = 'platform'
    OR (
      current_setting('app.scope', true) = 'tenant'
      AND clinic_id = NULLIF(current_setting('app.clinic_id', true), '')
    )
  );

-- clinic_slug_history
ALTER TABLE clinic_slug_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE clinic_slug_history FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON clinic_slug_history;
CREATE POLICY tenant_isolation ON clinic_slug_history
  USING (
    current_setting('app.scope', true) = 'platform'
    OR (
      current_setting('app.scope', true) = 'tenant'
      AND clinic_id = NULLIF(current_setting('app.clinic_id', true), '')
    )
  )
  WITH CHECK (
    current_setting('app.scope', true) = 'platform'
    OR (
      current_setting('app.scope', true) = 'tenant'
      AND clinic_id = NULLIF(current_setting('app.clinic_id', true), '')
    )
  );
-- Row-Level Security policies for Phase C booking & manage-link tables:
-- EmailVerification (email_verifications), ManageToken (manage_tokens).
-- Append this SQL to your generated Phase C migration before running migrate deploy/dev.

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  email_verifications,
  manage_tokens
TO kivi_app;

-- email_verifications
ALTER TABLE email_verifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE email_verifications FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON email_verifications;
CREATE POLICY tenant_isolation ON email_verifications
  USING (
    current_setting('app.scope', true) = 'platform'
    OR (
      current_setting('app.scope', true) = 'tenant'
      AND clinic_id = NULLIF(current_setting('app.clinic_id', true), '')
    )
  )
  WITH CHECK (
    current_setting('app.scope', true) = 'platform'
    OR (
      current_setting('app.scope', true) = 'tenant'
      AND clinic_id = NULLIF(current_setting('app.clinic_id', true), '')
    )
  );

-- manage_tokens
ALTER TABLE manage_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE manage_tokens FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON manage_tokens;
CREATE POLICY tenant_isolation ON manage_tokens
  USING (
    current_setting('app.scope', true) = 'platform'
    OR (
      current_setting('app.scope', true) = 'tenant'
      AND clinic_id = NULLIF(current_setting('app.clinic_id', true), '')
    )
  )
  WITH CHECK (
    current_setting('app.scope', true) = 'platform'
    OR (
      current_setting('app.scope', true) = 'tenant'
      AND clinic_id = NULLIF(current_setting('app.clinic_id', true), '')
    )
  );
