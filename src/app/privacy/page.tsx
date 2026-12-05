import type { Metadata } from "next"
import Link from "next/link"

// Privacy note (FIN-21). Public: linked from Settings → Privacy and usable as
// the app's privacy policy link. Keep it in step with PRIVACY-REVIEW.md.

export const metadata: Metadata = {
  title: "Privacy · Fintra",
  description: "What Fintra keeps, where it's kept, and how to delete it.",
}

const H2 = "mt-8 text-lg font-extrabold text-[var(--ink)]"
const P = "mt-2 text-[15px] leading-relaxed text-[var(--ink-2)]"
const LI = "mt-1.5 text-[15px] leading-relaxed text-[var(--ink-2)]"

export default function PrivacyPage() {
  return (
    <main className="mx-auto max-w-2xl px-5 pb-16 pt-10 sm:px-8">
      <Link href="/settings" className="text-sm font-bold text-[var(--brand)]">
        ← Settings
      </Link>
      <h1 className="mt-4 text-[28px] font-extrabold tracking-tight text-[var(--ink)]">Privacy</h1>
      <p className={P}>Last updated 5 December 2026. Fintra is a personal finance tracker. This note says what it keeps and why.</p>

      <h2 className={H2}>What&apos;s stored in your account</h2>
      <ul className="mt-2 list-disc pl-5">
        <li className={LI}>Your entries: amount, your share, what you paid, date, category, description, splits, who paid, who you paid, and whether a payment is pending or paid.</li>
        <li className={LI}>Payees you saved (name and UPI ID), budgets, monthly repeats and settings.</li>
        <li className={LI}>If you add your own AI key, it&apos;s stored encrypted; only its last 4 characters are shown.</li>
        <li className={LI}>Your sign-in email and name from your Google or email sign-in.</li>
      </ul>
      <p className={P}>
        It&apos;s stored with Supabase (Sydney region). Each row is tied to your account and the database only lets your account read
        or change it.
      </p>

      <h2 className={H2}>Bank SMS (Android app, optional)</h2>
      <p className={P}>
        Off until you switch on <strong>Auto-log from bank SMS</strong> in Settings and allow SMS. While it&apos;s on:
      </p>
      <ul className="mt-2 list-disc pl-5">
        <li className={LI}>Fintra looks only at SMS from bank-style senders (like &quot;VM-HDFCBK&quot;) that mention a rupee amount and a debit. Messages from phone numbers and anything with an OTP or verification code are skipped and never kept.</li>
        <li className={LI}>A matching SMS waits on your phone until Fintra reads the amount, date and who was paid from it. Then it&apos;s removed. The message text is never sent anywhere.</li>
        <li className={LI}>Only the amount, date and payee name are saved to your account, as an entry for you to label.</li>
        <li className={LI}>For troubleshooting, the phone keeps the last 40 checks: sender, time and result, never the text.</li>
      </ul>
      <p className={P}>
        Switching it off, or signing out, stops reading at once and clears what&apos;s waiting. To remove the permission too: Android
        Settings → Apps → Fintra → Permissions → SMS → Don&apos;t allow. Fintra&apos;s on-phone data isn&apos;t included in Android backups.
      </p>

      <h2 className={H2}>Paying with UPI</h2>
      <p className={P}>
        Fintra opens your UPI app; the payment itself happens there. Fintra never sees your bank details or UPI PIN. It keeps the
        payment as pending until you say it went through.
      </p>

      <h2 className={H2}>Ask Fintra (chat)</h2>
      <p className={P}>
        Your messages, and the entries needed to answer them, are sent to the AI model you picked in Settings (Google Gemini by
        default, or your own provider) to get a reply. Chats aren&apos;t stored in your account; they&apos;re kept in memory only while
        the conversation is going.
      </p>

      <h2 className={H2}>What&apos;s on your phone</h2>
      <p className={P}>
        A few preferences (like the UPI app listed first), a payment you&apos;re in the middle of, and the SMS queue above. Nothing is
        used for ads or tracking, and Fintra has no analytics.
      </p>

      <h2 className={H2}>Your data, your call</h2>
      <ul className="mt-2 list-disc pl-5">
        <li className={LI}><strong>Copy:</strong> Settings → Data → Export downloads every entry as a spreadsheet.</li>
        <li className={LI}><strong>Delete:</strong> Settings → Privacy → Delete my account removes your account and all its data for good, straight away.</li>
      </ul>
      <p className={P}>Fintra doesn&apos;t sell or share your data.</p>
    </main>
  )
}
