import { BuiltOn } from "@/ui/home/BuiltOn";
import { CallIt } from "@/ui/home/CallIt";
import { CheckWallet } from "@/ui/home/CheckWallet";
import { Limits } from "@/ui/home/Limits";
import { Passage } from "@/ui/home/Passage";
import { Steps } from "@/ui/home/Steps";
import { Night } from "@/ui/night/Night";
import { Footer } from "@/ui/shell/Footer";

export default function Home() {
  return (
    <>
      <main>
        <Passage>
          <Night />
        </Passage>
        <CallIt />
        <Steps />
        <Limits />
        <CheckWallet />
        <BuiltOn />
      </main>
      <Footer />
    </>
  );
}
