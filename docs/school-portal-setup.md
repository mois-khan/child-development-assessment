# School franchise portal — setup

Franchise schools and their parents use their own host (for example
`school.kaushalyageniuskid.com`). Nothing on that host names Kaushalya or KDSP:

| Address on the school host | What it is |
|---|---|
| `/` | School staff sign-in (accounts are created by an admin) |
| `/<slug>` | A school's landing page for its parents |
| `/<slug>/join` | Parent sign-up (or sign-in) under that school |
| `/school`, `/school/parents`, `/school/branding` | The school portal, after sign-in |

On the main host the same pages live at `/school-portal` and `/s/<slug>`, and
redirect to the school host once it is configured. A school, or a parent of an
active school, who signs in on the main host is sent to the school host.

## 1. Database — before deploying the code

Apply the migrations, then check them:

```powershell
npx supabase db push
```

- **0037** creates `school_brands`, `school_memberships`, the `school-logos`
  storage bucket, the assessment brand snapshot, and the payment-gate changes.
  It also creates a brand (and a slug) for every school that already exists.
  Check the generated slugs in **Admin → Schools** and fix any you don't like
  *before* sharing links.
- **0038** seeds the four school report texts (editable at `/admin/content`).
- **0039** lets admins suspend a school and change its payment mode, makes
  the pay page ask the database whether a child's assessment is free, and
  keeps free (school-covered) assessments from using up paid ones.

Deploy the code only after all three are applied: the admin Schools page and the
sign-in flow read columns 0037 adds.

`npm run test:db` runs the SQL tests for these migrations locally (no Docker
needed).

## 2. DNS and Vercel

1. In the DNS for the main domain, add a `CNAME` record: name `school`,
   target `cname.vercel-dns.com`.
2. In Vercel → Project → Settings → Domains, add `school.<your-domain>` to the
   same project as the main site. Wait for the certificate.
3. In Vercel → Settings → Environment Variables (Production and Preview), set
   `NEXT_PUBLIC_SCHOOL_HOST=school.<your-domain>`, then redeploy. It is read at
   build time.

Leaving `NEXT_PUBLIC_SCHOOL_HOST` unset turns the school host off; everything
still works on the main host under `/s/<slug>` and `/school-portal`.

## 3. Supabase Auth

Sessions are per host: signing in on the school host does not sign you in on
the main host, and the other way round.

1. Authentication → URL Configuration → **Redirect URLs**: add
   `https://school.<your-domain>/**` (confirmation and password-reset links for
   school parents return there).
2. Authentication → Email Templates: the confirmation and reset emails go to
   school parents too. Keep their wording neutral — no "Kaushalya" or
   "KDSP" in the subject, body or sender name — or school parents will see it.
   Supabase has one template set per project, so the KDSP parents get the same
   neutral text.

## 4. Email for school invites

Set `SENDGRID_API_KEY` and `SENDGRID_FROM_EMAIL` (server-only). The invite is
sent as "Genius Kid Program" and never names the programme. If email isn't
configured, or SendGrid fails, the school is still created and the admin sees
the password once, with a WhatsApp button, to share by hand.

## 5. Onboarding a school (admin)

1. **Admin → Schools → Add School**: name, parent link (suggested from the
   name), who pays for parents' assessments, contact, login email, password.
2. The school receives its sign-in address, password and parent link.
3. The school signs in, adds its logo, coordinator and intro-talk link under
   **Account → School branding**, and shares the parent link (or its QR) with parents.

**Payment modes**

- *Parents pay*: a parent who signs up through the link is approved at once
  and pays per child, as KDSP parents do.
- *School covers*: a new parent waits for the school to approve them under
  **Parents**; once approved, their assessments are free. Until then they can
  still pay for themselves.

Switching an existing school to *school covers* moves the parents who joined
while parents paid back to waiting: the school approves the ones it will pay
for. The admin page asks before it does this.

**Suspending** a school (Admin → Schools → the school → Status) locks it out
of its portal (it sees a "paused" screen) and turns off its link; its parents'
new reports are unbranded. Reports made
earlier keep the branding they were created with.

**Changing a slug** breaks every printed or shared link and QR code. The admin
page warns before saving.

## 6. What is still open with the client

- Who collects payment from school parents, and where page 6 and the milestone
  video QR codes point for them. Built: KDSP's Razorpay; milestone video QRs
  unchanged; on school reports the KGKP course card is replaced by the
  school's admissions recommendation and intro-talk QR.
- Whether a school may see its parents' children's reports. Built: no — the
  school sees each parent's name, contact and counts only.
