import { redirect } from "next/navigation"

/** the drug list is now a view of the stock page */
export default function DrugsPage() {
  redirect("/inventory?view=catalog")
}
