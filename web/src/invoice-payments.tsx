import { useState, type Ref } from "react";
import {
  Banknote,
  CalendarDays,
  CircleCheck,
  CircleDashed,
  Clock3,
  CreditCard,
  FileText,
  Landmark,
  Layers,
  Save,
  WalletCards,
} from "lucide-react";
import { dayInJakarta } from "../../shared/workflow";
import { Field, Form } from "./forms";
import { api, displayDate, rupiah, type Invoice } from "./model";
import { parseRupiah, RupiahInput } from "./rupiah-input";
import "./invoice-payments.css";

export function PaymentEntry({
  invoiceId,
  balance,
  program,
  amountRef,
  saved,
  hidden,
}: {
  invoiceId: number;
  hidden: boolean;
  balance: number;
  program: string;
  amountRef: Ref<HTMLInputElement>;
  saved: (message: string) => Promise<void>;
}) {
  const [requestKey] = useState(() => crypto.randomUUID());
  const [amount, setAmount] = useState<number | undefined>(balance);
  const [error, setError] = useState("");
  const settled = amount === balance;
  const today = dayInJakarta();
  return (
    <section
      hidden={hidden}
      className="payment-entry no-print"
      aria-label="Input pembayaran"
    >
      <h3>
        <WalletCards size={19} aria-hidden />
        Input pembayaran
      </h3>
      <Form
        label={
          <>
            <Save size={17} aria-hidden />
            Simpan pembayaran
          </>
        }
        disabled={amount === undefined}
        submit={async (v) => {
          const value = parseRupiah(v.amount);
          await api("invoices/" + invoiceId + "/payments", "POST", {
            amount: value,
            date: v.date,
            method: v.method,
            reference: v.reference,
            requestKey,
          });
          await saved("Pembayaran " + rupiah(value) + " tersimpan.");
        }}
      >
        <Field label="Nominal diterima (Rp)">
          <span className="payment-control">
            <Banknote size={18} aria-hidden />
            <RupiahInput
              ref={amountRef}
              name="amount"
              defaultValue={balance}
              min={1}
              max={balance}
              onValueChange={(value, message) => {
                setAmount(value);
                setError(message);
              }}
            />
          </span>
        </Field>
        {error && (
          <small role="alert" className="payment-error">
            {error}
          </small>
        )}
        <div className="pair">
          <Field label="Tanggal penerimaan">
            <span className="payment-control">
              <CalendarDays size={16} aria-hidden />
              <input
                type="date"
                name="date"
                required
                defaultValue={today}
                max={today}
              />
            </span>
          </Field>
          <Field label="Metode pembayaran">
            <span className="payment-control">
              <CreditCard size={17} aria-hidden />
              <select name="method" required>
                {["Transfer", "Tunai", "QRIS", "Lainnya"].map((method) => (
                  <option key={method}>{method}</option>
                ))}
              </select>
            </span>
          </Field>
        </div>
        <dl className="pair payment-preview">
          <div aria-live="polite">
            <dt>Status jika disimpan</dt>
            <dd data-settled={settled}>
              {settled ? (
                <CircleCheck size={17} aria-hidden />
              ) : (
                <CircleDashed size={17} aria-hidden />
              )}
              <span>
                {amount === undefined ? "—" : settled ? "Lunas" : "Sebagian"}
              </span>
            </dd>
          </div>
          <div>
            <dt>Jenis pembayaran</dt>
            <dd>
              <Layers size={17} aria-hidden />
              {program}
            </dd>
          </div>
        </dl>
        <Field label="Referensi pembayaran (opsional)">
          <span className="payment-control">
            <Landmark size={16} aria-hidden />
            <input
              name="reference"
              maxLength={3000}
              placeholder="Mis. BCA a.n. Bima"
            />
          </span>
        </Field>
        {amount !== undefined && !settled && (
          <p className="payment-remaining" role="status">
            Sisa setelah pembayaran <b>{rupiah(balance - amount)}</b>
          </p>
        )}
      </Form>
    </section>
  );
}

export function PaymentHistory({
  invoice,
  correct,
  message,
  historyRef,
}: {
  invoice: Invoice;
  correct?: (id: number) => void;
  message: string;
  historyRef: Ref<HTMLElement>;
}) {
  const { payments } = invoice;
  return (
    <section
      ref={historyRef}
      tabIndex={-1}
      className="payment-history"
      aria-label="Riwayat pembayaran"
    >
      <h3>
        <Clock3 size={19} aria-hidden />
        Riwayat pembayaran
        <span>{payments.length} transaksi</span>
      </h3>
      {message && (
        <p className="payment-success no-print" role="status">
          <CircleCheck size={16} aria-hidden />
          {message}
        </p>
      )}
      {payments.length ? (
        <ul>
          {payments.map((p) => (
            <li key={p.id}>
              <div>
                <strong>
                  {p.voidReason ? <s>{rupiah(p.amount)}</s> : rupiah(p.amount)}
                </strong>
                <span>
                  {displayDate(p.date)} · {p.method}
                </span>
                {p.reference && <span>{p.reference}</span>}
                {p.voidReason && (
                  <span className="payment-void">
                    Dikoreksi · {p.voidReason}
                  </span>
                )}
              </div>
              {!p.voidReason && !invoice.cancelled && correct && (
                <button
                  type="button"
                  className="link no-print"
                  data-tone="warning"
                  onClick={() => correct(p.id)}
                >
                  Koreksi
                </button>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <div className="payment-empty">
          <div className="no-print" aria-hidden>
            <FileText size={82} strokeWidth={1.2} />
            <span>
              <CreditCard size={24} />
            </span>
          </div>
          <p>Belum ada pembayaran tercatat.</p>
        </div>
      )}
    </section>
  );
}
