import type { Metadata } from "next";
import { NotificationProvider } from "@/components/ui/notifications";
import "./globals.css";

export const metadata: Metadata = {
  title: "OrangeComedy — AI 短剧创作工作台",
  description: "从一句灵感到剧本、角色设定、分镜与 AI 短剧的创作工作台。",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    // Edge writing suggestions on <textarea> break Windows CJK IME for this app.
    // Disable document-wide; Chrome ignores the attribute when unused.
    <html lang="zh-CN" suppressHydrationWarning {...{ writingsuggestions: "off" }}>
      <body>
        <NotificationProvider>{children}</NotificationProvider>
      </body>
    </html>
  );
}
