-- CreateTable
CREATE TABLE "admin_audit_logs" (
    "id" TEXT NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actorid" TEXT,
    "actorusername" TEXT,
    "actorrole" TEXT,
    "action" TEXT NOT NULL,
    "targettype" TEXT,
    "targetid" TEXT,
    "result" TEXT NOT NULL,
    "status" INTEGER,
    "ip" TEXT,
    "details" JSONB,

    CONSTRAINT "admin_audit_logs_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "admin_audit_logs_at_idx" ON "admin_audit_logs"("at");
CREATE INDEX "admin_audit_logs_actorid_idx" ON "admin_audit_logs"("actorid");
CREATE INDEX "admin_audit_logs_action_idx" ON "admin_audit_logs"("action");

-- Append-only: rows can be added, never changed or removed (not even by the application).
CREATE OR REPLACE FUNCTION admin_audit_logs_append_only() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'admin_audit_logs is append-only (% refused)', TG_OP;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER admin_audit_logs_no_update_delete
  BEFORE UPDATE OR DELETE ON "admin_audit_logs"
  FOR EACH ROW EXECUTE FUNCTION admin_audit_logs_append_only();

CREATE TRIGGER admin_audit_logs_no_truncate
  BEFORE TRUNCATE ON "admin_audit_logs"
  FOR EACH STATEMENT EXECUTE FUNCTION admin_audit_logs_append_only();
