import { redirect } from "next/navigation";

export default function LegacyClinicRedirect() {
  redirect("/clinic");
}
