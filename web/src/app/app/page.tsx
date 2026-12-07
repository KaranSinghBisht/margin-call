import type { Metadata } from "next";
import { DeskPage } from "@/ui/desk/DeskPage";
import { Footer } from "@/ui/shell/Footer";

export const metadata: Metadata = {
  title: "Your dashboard, Margin Call",
  description: "Trade play money at Phoenix’s live prices, crash the market, and pick up when it calls.",
};

export default function Dashboard() {
  return (
    <>
      <main>
        <DeskPage />
      </main>
      <Footer />
    </>
  );
}
