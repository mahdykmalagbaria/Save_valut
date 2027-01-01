from django.db import migrations

GUARDS = """
CREATE FUNCTION sv_guard_posting() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'Posted records cannot be updated. Use a reversal.';
END $$;
CREATE TRIGGER sv_transaction_guard BEFORE UPDATE ON ledger_ledgertransaction
FOR EACH ROW EXECUTE FUNCTION sv_guard_posting();
CREATE TRIGGER sv_entry_guard BEFORE UPDATE ON ledger_ledgerentry
FOR EACH ROW EXECUTE FUNCTION sv_guard_posting();

CREATE FUNCTION sv_check_balance() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    posting bigint;
BEGIN
    IF TG_TABLE_NAME = 'ledger_ledgertransaction' THEN
        posting := NEW.id;
    ELSIF TG_OP = 'DELETE' THEN
        posting := OLD.transaction_id;
    ELSE
        posting := NEW.transaction_id;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM ledger_ledgertransaction WHERE id=posting) THEN
        RETURN NULL;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM ledger_ledgerentry WHERE transaction_id=posting)
       OR EXISTS (
        SELECT 1 FROM ledger_ledgerentry e
        JOIN ledger_ledgeraccount a ON a.id=e.account_id
        JOIN ledger_ledgertransaction t ON t.id=e.transaction_id
        WHERE e.transaction_id=posting
        GROUP BY a.currency HAVING sum(e.amount)<>0 OR bool_or(a.user_id<>t.user_id)
    ) THEN
        RAISE EXCEPTION 'Unbalanced or cross-owner posting';
    END IF;
    RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER sv_balance_tx AFTER INSERT ON ledger_ledgertransaction
DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION sv_check_balance();
CREATE CONSTRAINT TRIGGER sv_balance_entry AFTER INSERT OR DELETE ON ledger_ledgerentry
DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION sv_check_balance();
"""
class Migration(migrations.Migration):
    dependencies = [("ledger","0002_initial")]
    operations = [migrations.RunSQL(GUARDS,"DROP FUNCTION sv_guard_posting() CASCADE; DROP FUNCTION sv_check_balance() CASCADE;")]
