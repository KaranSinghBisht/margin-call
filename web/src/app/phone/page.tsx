import { redirect } from "next/navigation";

/** Phones are connected on the dashboard now. */
export default function PhonePage() {
  redirect("/app#phone");
}
