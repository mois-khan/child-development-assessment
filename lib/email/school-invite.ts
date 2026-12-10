import sgMail from "@sendgrid/mail";

/**
 * The credentials email a franchise school receives when an admin onboards
 * it. White-label: it never names Kaushalya / KDSP — the sender name is the
 * neutral program name, not SENDGRID_FROM_EMAIL's display name.
 */
export interface SchoolInviteEmailInput {
  schoolName: string;
  email: string;
  password: string;
  /** School-host sign-in, e.g. https://school.<domain>/ */
  signInUrl: string;
  /** The school's parent link, e.g. https://school.<domain>/<slug> */
  parentLinkUrl: string;
}

const FROM_NAME = "Genius Kid Program";

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function schoolInviteEmail(i: SchoolInviteEmailInput): { subject: string; text: string; html: string } {
  const subject = `Your ${i.schoolName} school portal is ready`;
  const text = [
    `Welcome, ${i.schoolName}.`,
    "",
    "Your school portal account has been created.",
    `Sign in: ${i.signInUrl}`,
    `Email: ${i.email}`,
    `Password: ${i.password}`,
    "",
    "After signing in, add your logo, school name and admissions coordinator under Branding.",
    `Share this link with parents so they can sign up under your school: ${i.parentLinkUrl}`,
    "",
    "Please change your password after your first sign-in.",
  ].join("\n");
  const html = `<p>Welcome, <strong>${esc(i.schoolName)}</strong>.</p>
<p>Your school portal account has been created.</p>
<p><a href="${esc(i.signInUrl)}">Sign in at ${esc(i.signInUrl)}</a><br/>
Email: ${esc(i.email)}<br/>
Password: <code>${esc(i.password)}</code></p>
<p>After signing in, add your logo, school name and admissions coordinator under <em>Branding</em>.</p>
<p>Share this link with parents so they can sign up under your school:<br/>
<a href="${esc(i.parentLinkUrl)}">${esc(i.parentLinkUrl)}</a></p>
<p>Please change your password after your first sign-in.</p>`;
  return { subject, text, html };
}

/** Sends the invite. Returns false (never throws) when mail is not configured or fails. */
export async function sendSchoolInviteEmail(to: string, input: SchoolInviteEmailInput): Promise<boolean> {
  const apiKey = process.env.SENDGRID_API_KEY?.trim();
  const fromRaw = process.env.SENDGRID_FROM_EMAIL?.trim();
  if (!apiKey || !fromRaw) return false;
  const fromEmail = fromRaw.match(/<([^>]+)>/)?.[1]?.trim() ?? fromRaw;
  try {
    sgMail.setApiKey(apiKey);
    const { subject, text, html } = schoolInviteEmail(input);
    await sgMail.send({ to, from: { email: fromEmail, name: FROM_NAME }, subject, text, html });
    return true;
  } catch (err) {
    console.error("School invite email failed:", err);
    return false;
  }
}
