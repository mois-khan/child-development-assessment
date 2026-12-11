import { redirect } from "next/navigation";

/** Branding moved into the account page (client, 11 Dec); old links still work. */
export default function SchoolBrandingRedirect() {
  redirect("/settings/account");
}
