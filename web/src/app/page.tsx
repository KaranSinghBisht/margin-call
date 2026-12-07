import { CallIt } from "@/ui/home/CallIt";
import { CheckWallet } from "@/ui/home/CheckWallet";
import { History } from "@/ui/home/History";
import { Limits } from "@/ui/home/Limits";
import { Steps } from "@/ui/home/Steps";
import { Night } from "@/ui/night/Night";
import { Footer } from "@/ui/shell/Footer";

export default function Home() {
  return (
    <>
      <main>
        <Night />
        <History />
        <CallIt />
        <Steps />
        <Limits />
        <CheckWallet />
      </main>
      <Footer />
    </>
  );
}
