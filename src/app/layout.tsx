import type { Metadata } from "next";
import { Be_Vietnam_Pro } from "next/font/google";
import "./globals.css";

const beVietnamPro = Be_Vietnam_Pro({
  subsets: ["latin", "vietnamese"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-be-vietnam-pro",
  display: "swap",
});

export const metadata: Metadata = {
  title: "TBU CoopHub — Quản lý & Đánh giá Hiệu quả Hợp tác",
  description:
    "Hệ thống quản lý và đánh giá hiệu quả hợp tác trong và ngoài nước của Trường Đại học Thái Bình theo chuỗi Cam kết → Hoạt động → Kết quả → Tác động.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="vi" className={beVietnamPro.variable}>
      <body className="font-[family-name:var(--font-be-vietnam-pro)] min-h-screen antialiased">
        {children}
      </body>
    </html>
  );
}
