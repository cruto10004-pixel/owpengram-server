import {
  ChevronDown,
  Coins,
  Crown,
  Minus,
  Package,
  Plus,
  RefreshCw,
  Save,
  Settings2,
  Users,
  X
} from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { api, errorMessage } from "../api";
import { ActionButton } from "../components/ActionButton";
import { UserPicker } from "../components/EntityPicker";
import { Alert, Badge, EmptyRow, PageFrame, SectionHead } from "../components/ui";
import { useI18n } from "../i18n";
import type { Navigate } from "../routing";
import type { AccountRow, PremiumPlan } from "../types";

type PlanDraft = {
  durationDays: string;
  amountStars: string;
  label: string;
  sortOrder: string;
  enabled: boolean;
};

function draftFromPlan(plan: PremiumPlan): PlanDraft {
  return {
    durationDays: String(plan.DurationDays),
    amountStars: String(plan.AmountStars),
    label: plan.Label,
    sortOrder: String(plan.SortOrder),
    enabled: plan.Enabled
  };
}

const emptyDraft: PlanDraft = { durationDays: "30", amountStars: "100", label: "", sortOrder: "0", enabled: true };

// Premium plan catalog management: prices/durations shown to buyers via
// payments.getPremiumGiftCodeOptions and payments.getPaymentForm, plus a
// lookup-and-reverse form for a paid Stars purchase (internal/app/premium).
export function PremiumPlansPage() {
  const [plans, setPlans] = useState<PremiumPlan[]>([]);
  const [draft, setDraft] = useState<PremiumPlan | null>(null);
  const [selectedUser, setSelectedUser] = useState<AccountRow | null>(null);
  const [starsAmount, setStarsAmount] = useState("1000");
  const [premiumMonths, setPremiumMonths] = useState("1");
  const [massAmount, setMassAmount] = useState("100");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const parsedStars = Number(starsAmount);
  const parsedMonths = Number(premiumMonths);
  const parsedMassAmount = Number(massAmount);
  const canMassGrant = Number.isSafeInteger(parsedMassAmount) && parsedMassAmount > 0;
  const selectedUserID = selectedUser?.ID ?? 0;
  const enabledPlans = plans.filter((plan) => plan.Enabled).length;

  async function load() {
    setBusy(true);
    setError("");
    try {
      const rows = (await api.premiumPlans()).rows ?? [];
      setPlans(rows);
      setDrafts(Object.fromEntries(rows.map((plan) => [plan.Months, draftFromPlan(plan)])));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => { void load(); }, []);

  function updateDraft(months: number, patch: Partial<PlanDraft>) {
    setDrafts((prev) => ({ ...prev, [months]: { ...(prev[months] ?? emptyDraft), ...patch } }));
  }

  const sorted = [...plans].sort((x, y) => x.SortOrder - y.SortOrder || x.Months - y.Months);
  // The dearest price per month among visible plans (usually the shortest
  // one) is the baseline each card shows its discount against, as a store
  // page would.
  const baseMonthly = Math.max(0, ...plans.filter((p) => p.Enabled && p.Months > 0).map((p) => p.AmountStars / p.Months));

  return (
    <PageFrame title={t("premium.title")} eyebrow={t("premium.eyebrow")} actions={
      <button className="btn icon-text" type="button" onClick={() => void load()} disabled={loading}>
        <RefreshCw size={15} /> {t("common.refresh")}
      </button>
    }>
      <section className="surface premium-operations-compact">
        <SectionHead title={t("premium.operations")} text={t("premium.operationsHint")} />
        <div className="premium-operation-bar">
          <div className="premium-account-picker">
            <UserPicker variant="dropdown" label={t("premium.userID")} value={selectedUser} onChange={setSelectedUser} />
          </div>

          <div className="premium-quick-action stars">
            <div className="premium-quick-action-head">
              <span><Coins size={14} /></span><strong>{t("premium.starsAmount")}</strong>
            </div>
            <div className="premium-quick-action-control">
              <input aria-label={t("premium.starsAmount")} type="number" min={1} value={starsAmount}
                onChange={(event) => setStarsAmount(event.target.value)} />
              <div className="premium-action-submit">
                <ActionButton compact tone="neutral" icon={<Coins size={14} />} label={t("premium.grantStars")}
                  path="/api/actions/grant-stars"
                  disabled={!selectedUserID || !Number.isSafeInteger(parsedStars) || parsedStars <= 0}
                  payload={() => ({ user_id: selectedUserID, amount: parsedStars })} />
                <ActionButton compact tone="danger" icon={<Minus size={14} />} label={t("premium.debitStars")}
                  path="/api/actions/debit-stars"
                  disabled={!selectedUserID || !Number.isSafeInteger(parsedStars) || parsedStars <= 0}
                  payload={() => ({ user_id: selectedUserID, amount: parsedStars })} />
              </div>
              <div className="plan-fields">
                <label>
                  <span>{"Price, Stars"}</span>
                  <input type="number" min="1" value={draft.amountStars} onChange={(event) => updateDraft(plan.Months, { amountStars: event.target.value })} />
                </label>
                <label>
                  <span>{"Lasts, days"}</span>
                  <input type="number" min="1" value={draft.durationDays} onChange={(event) => updateDraft(plan.Months, { durationDays: event.target.value })} />
                </label>
                <label className="wide">
                  <span>{"Label"}</span>
                  <input value={draft.label} placeholder={`${plan.Months} months`} onChange={(event) => updateDraft(plan.Months, { label: event.target.value })} />
                </label>
                <label>
                  <span>{"Order"}</span>
                  <input type="number" value={draft.sortOrder} onChange={(event) => updateDraft(plan.Months, { sortOrder: event.target.value })} />
                </label>
              </div>
              <footer className="plan-card-foot">
                <span className="plan-meta">{`${plan.ManagedBy || "console"} · v${plan.Version}`}</span>
                <div className="plan-card-actions">
                  <ActionButton
                    compact
                    tone="neutral"
                    label={plan.Enabled ? "Hide" : "Show"}
                    path="/api/actions/premium-upsert-plan"
                    payload={() => payload(!plan.Enabled)}
                    onDone={() => void load()}
                  />
                  {dirty && (
                    <ActionButton compact tone="primary" label={"Save"} path="/api/actions/premium-upsert-plan" payload={() => payload(plan.Enabled)} onDone={() => void load()} />
                  )}
                </div>
              </footer>
            </article>
          );
        })}

        <article className="plan-card plan-new">
          <header className="plan-card-head">
            <div>
              <span className="plan-months-unit">{"New plan"}</span>
            </div>
            <Plus size={16} />
          </header>
          <div className="plan-fields">
            <label>
              <span>{"Months"}</span>
              <input type="number" min="1" max="120" value={newMonths} onChange={(event) => setNewMonths(event.target.value)} />
            </label>
            <label>
              <span>{"Lasts, days"}</span>
              <input type="number" min="1" value={newDraft.durationDays} onChange={(event) => setNewDraft((p) => ({ ...p, durationDays: event.target.value }))} />
            </label>
            <label>
              <span>{"Price, Stars"}</span>
              <input type="number" min="1" value={newDraft.amountStars} onChange={(event) => setNewDraft((p) => ({ ...p, amountStars: event.target.value }))} />
            </label>
            <label>
              <span>{"Order"}</span>
              <input type="number" value={newDraft.sortOrder} onChange={(event) => setNewDraft((p) => ({ ...p, sortOrder: event.target.value }))} />
            </label>
            <label className="wide">
              <span>{"Label"}</span>
              <input value={newDraft.label} placeholder={"e.g. 3 months"} onChange={(event) => setNewDraft((p) => ({ ...p, label: event.target.value }))} />
            </label>
          </div>
          <footer className="plan-card-foot">
            <label className="gift-switch">
              <input type="checkbox" checked={newDraft.enabled} onChange={(event) => setNewDraft((p) => ({ ...p, enabled: event.target.checked }))} />
              <span className="gift-switch-track" aria-hidden="true"><span /></span>
              <span>{"Visible"}</span>
            </label>
            <ActionButton
              compact
              tone="primary"
              label={"Add plan"}
              icon={<Plus size={14} />}
              path="/api/actions/premium-upsert-plan"
              payload={() => ({
                months: Number(newMonths),
                duration_days: Number(newDraft.durationDays),
                amount_stars: Number(newDraft.amountStars),
                label: newDraft.label,
                sort_order: Number(newDraft.sortOrder),
                enabled: newDraft.enabled,
                expected_version: 0
              })}
              onDone={() => {
                setNewDraft(emptyDraft);
                void load();
              }}
            />
          </footer>
        </article>
      </div>
      {plans.length === 0 && !busy && <div className="plans-empty">{"No plans yet. Add the first one above."}</div>}

      {/* The giveaway used to be a tab of its own. It is a bulk write on every
          real account, so it sits last, behind its own warned frame, and it
          runs through the same reason -> dry run -> confirm flow as every
          other write in the console. */}
      <section className="surface premium-mass-surface">
        <div className="premium-mass-head">
          <span><Users size={14} /></span>
          <div>
            <strong>{t("premium.massGrantTitle")}</strong>
            <p>{t("premium.massGrantHint")}</p>
          </div>
        </div>
        <div className="premium-mass-row">
          <input aria-label={t("premium.starsAmount")} type="number" min={1} value={massAmount}
            onChange={(event) => setMassAmount(event.target.value)} />
          <ActionButton compact tone="warn" icon={<Users size={14} />} label={t("premium.grantStarsAll")}
            path="/api/actions/grant-stars-all"
            disabled={!canMassGrant}
            payload={() => ({ amount: parsedMassAmount })} />
          <p className="premium-store-hint">{t("premium.grantStarsAllHint")}</p>
        </div>
      </section>

      {draft && createPortal(
        <div className="modal-backdrop" role="presentation">
          <section className="modal command-modal premium-plan-modal" role="dialog" aria-modal="true" aria-label={t("premium.newPlan")}>
            <div className="modal-head">
              <div>
                <div className="eyebrow">{t("premium.eyebrow")}</div>
                <h2>{t("premium.newPlan")}</h2>
                <p>{t("premium.newPlanHint")}</p>
              </div>
              <button className="icon-btn" type="button" onClick={() => setDraft(null)} aria-label={t("common.close")}>
                <X size={15} />
              </button>
            </div>
            <div className="command-body premium-plan-modal-body">
              <PlanFields plan={draft} create onChange={(update) => setDraft({ ...draft, ...update })} />
            </div>
            <div className="modal-actions">
              <button className="btn" type="button" onClick={() => setDraft(null)}>{t("common.close")}</button>
              <ActionButton compact tone="neutral" icon={<Plus size={14} />} label={t("premium.create")}
                path="/api/actions/upsert-premium-plan" disabled={!validPlan(draft)} payload={() => payload(draft)}
                onDone={() => { setDraft(null); void load(); }} />
            </div>
          </section>
        </div>,
        document.body
      )}
    </PageFrame>
  );
}

function RefundSection() {
  const [paymentID, setPaymentID] = useState("");
  const [payment, setPayment] = useState<PremiumPaymentIntent | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function lookup() {
    if (!paymentID.trim()) return;
    setBusy(true);
    setError("");
    setPayment(null);
    try {
      setPayment(await api.premiumPayment(paymentID.trim()));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="refund-panel">
      <header>
        <h2>{"Refund a purchase"}</h2>
        <p>{"Look up a paid Premium purchase by its payment intent ID and return the Stars."}</p>
      </header>
      <form className="refund-search" onSubmit={(event) => { event.preventDefault(); void lookup(); }}>
        <label className="searchbox">
          <Search size={15} />
          <input value={paymentID} onChange={(event) => setPaymentID(event.target.value)} placeholder={"Payment intent ID"} />
        </label>
        <button className="btn icon-text" type="submit" disabled={busy || !paymentID.trim()}>
          {busy ? <Loader2 size={15} className="spin" /> : <Search size={15} />} {"Look up"}
        </button>
      </form>
      {error && <Alert>{error}</Alert>}
      {payment && (
        <div className="refund-card">
          <dl>
            <div><dt>{"Kind"}</dt><dd>{payment.Kind}</dd></div>
            <div><dt>{"Buyer"}</dt><dd className="mono">{payment.BuyerUserID}</dd></div>
            <div><dt>{"Recipient"}</dt><dd className="mono">{payment.RecipientUserID}</dd></div>
            <div><dt>{"Months"}</dt><dd>{payment.Months}</dd></div>
            <div><dt>{"Amount"}</dt><dd>{`★ ${payment.AmountStars}`}</dd></div>
            <div><dt>{"Status"}</dt><dd><Badge tone={payment.Status === "paid" ? "good" : "neutral"}>{payment.Status}</Badge></dd></div>
          </dl>
          {payment.Status === "paid" ? (
            <ActionButton
              tone="danger"
              label={"Refund this purchase"}
              path="/api/actions/premium-refund"
              payload={() => ({ payment_intent_id: payment.ID })}
              onDone={() => void lookup()}
            />
          ) : (
            <span className="refund-note">{`Can't be refunded (status: ${payment.Status})`}</span>
          )}
        </div>
      )}
    </section>
  );
}
