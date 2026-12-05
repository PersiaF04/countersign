import { redirect } from "next/navigation";

// The Hughes CIS check moved to the generic case view; keep the old URL working.
export default function HughesPage() {
  redirect("/cases/hughes-cis-check");
}
