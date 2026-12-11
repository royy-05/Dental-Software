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
