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
