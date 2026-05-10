import type { Metadata } from "next";
import { CopilotKit } from "@copilotkit/react-core";
import { Press_Start_2P, VT323, Lora } from "next/font/google";
import "./globals.css";
import "@copilotkit/react-ui/styles.css";

const pressStart2P = Press_Start_2P({
  weight: "400",
  subsets: ["latin"],
  variable: "--font-press-start",
  display: "swap",
});

const vt323 = VT323({
  weight: "400",
  subsets: ["latin"],
  variable: "--font-vt323",
  display: "swap",
});

const lora = Lora({
  weight: ["400", "500", "600"],
  style: ["normal", "italic"],
  subsets: ["latin"],
  variable: "--font-lora",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Mimpi Studio",
  description: "Generate visual novels from prose with AI agents",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${pressStart2P.variable} ${vt323.variable} ${lora.variable}`}>
      <body>
        <CopilotKit
          runtimeUrl="/api/copilotkit"
          agent="writersRoomAgent"
          showDevConsole={false}
        >
          {children}
        </CopilotKit>
      </body>
    </html>
  );
}
