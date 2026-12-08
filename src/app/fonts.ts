import {
  Allura,
  Courier_Prime,
  Dancing_Script,
  Great_Vibes,
  IBM_Plex_Sans,
  Inter,
  Lora,
  Sacramento,
} from "next/font/google";

// Receipt body fonts
const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });
const lora = Lora({ subsets: ["latin"], variable: "--font-lora", display: "swap" });
const plexSans = IBM_Plex_Sans({
  subsets: ["latin"],
  weight: ["400", "600", "700"],
  style: ["normal", "italic"],
  variable: "--font-plex-sans",
  display: "swap",
});
const courierPrime = Courier_Prime({
  subsets: ["latin"],
  weight: ["400", "700"],
  style: ["normal", "italic"],
  variable: "--font-courier-prime",
  display: "swap",
});

// Typed-signature script fonts
const dancingScript = Dancing_Script({ subsets: ["latin"], variable: "--font-dancing-script", display: "swap" });
const greatVibes = Great_Vibes({ subsets: ["latin"], weight: "400", variable: "--font-great-vibes", display: "swap" });
const allura = Allura({ subsets: ["latin"], weight: "400", variable: "--font-allura", display: "swap" });
const sacramento = Sacramento({ subsets: ["latin"], weight: "400", variable: "--font-sacramento", display: "swap" });

export const fontVariables = [
  inter,
  lora,
  plexSans,
  courierPrime,
  dancingScript,
  greatVibes,
  allura,
  sacramento,
]
  .map((font) => font.variable)
  .join(" ");
