import { redirect } from "next/navigation";

// The deal check moved to the generic case view; keep the old URL working.
export default function Page() {
  redirect("/cases/larkhall-deal-check");
}
