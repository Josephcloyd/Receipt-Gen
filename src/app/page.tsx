import { IntroSplash } from "@/components/brand/IntroSplash";
import { ReceiptBuilder } from "@/features/receipt/editor/ReceiptBuilder";

export default function Home() {
  return (
    <>
      <ReceiptBuilder />
      <IntroSplash />
    </>
  );
}
