import type { Metadata } from "next";
import { DeskPage } from "@/ui/desk/DeskPage";

export const metadata: Metadata = {
  title: "Your dashboard, Margin Call",
  description: "Trade play money at Phoenix’s live prices, bet on Jupiter’s markets, crash the market, and pick up when it calls.",
};

export default function Dashboard() {
  return <DeskPage />;
}
