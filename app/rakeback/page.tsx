"use client";
import { PageHeader } from "@/components/ui";
import { Freebies } from "@/components/Freebies";

/** Only rakeback, freebies and bonuses: issue them, and see one business day's records. Weekly calculation lives on Settlement; Day closing has its own page. */
export default function Rakeback() {
  return (
    <>
      <PageHeader title="Rakeback & Freebies" desc="Issue rakeback, freebies and bonuses. The day's records are below." />
      <Freebies />
    </>
  );
}
