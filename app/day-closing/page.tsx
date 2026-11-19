"use client";
import { PageHeader } from "@/components/ui";
import { DayClose } from "@/components/DayClose";

/** End-of-day figures (collection, cashouts, pending credits, freebies), moved here from Rakeback & Freebies. */
export default function DayClosing() {
  return (
    <>
      <PageHeader title="Day closing" desc="One business day (12 PM to 6 AM): collection, cashouts, credits pending and freebies given." />
      <DayClose />
    </>
  );
}
