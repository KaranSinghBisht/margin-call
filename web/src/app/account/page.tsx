import type { Metadata } from "next";
import { Suspense } from "react";
import { AccountView } from "@/ui/account/AccountView";
import { Loading } from "@/ui/account/Loading";
import { Missing } from "@/ui/account/Missing";
import { Footer } from "@/ui/shell/Footer";

export const metadata: Metadata = {
  title: "Your account, Margin Call",
  description: "See how far each of your Phoenix positions is from liquidation, and call to ask about them.",
};

export default function AccountPage({ searchParams }: PageProps<"/account">) {
  return (
    <>
      <main>
        <Suspense fallback={<Loading />}>
          <AskedAccount searchParams={searchParams} />
        </Suspense>
      </main>
      <Footer />
    </>
  );
}

async function AskedAccount({ searchParams }: Pick<PageProps<"/account">, "searchParams">) {
  const { wallet } = await searchParams;
  const asked = typeof wallet === "string" ? wallet.trim() : "";
  return asked ? <AccountView key={asked} wallet={asked} /> : <Missing reason={null} />;
}
