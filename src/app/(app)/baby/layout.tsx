"use client";

import { usePathname, useRouter } from "next/navigation";
import { useApp } from "@/components/AppProvider";
import { useBaby } from "@/baby/useBaby";
import { ageText, fromKey } from "@/baby/util";

const TABS = [
  { href: "/baby", label: "babyToday" },
  { href: "/baby/history", label: "babyHistory" },
  { href: "/baby/trends", label: "babyTrends" },
] as const;

export default function BabyLayout({ children }: { children: React.ReactNode }) {
  const { t } = useApp();
  const baby = useBaby().baby;
  const pathname = usePathname();
  const router = useRouter();
  const active = TABS.slice().reverse().find((tab) => pathname.startsWith(tab.href))?.href ?? "/baby";
  return (
    <>
      <div className="page-head baby-head">
        <div>
          <h1 className="page-title">{baby?.name ?? t("navBaby")}</h1>
          {baby && <span className="page-sub">{ageText(fromKey(baby.birth_date))}</span>}
        </div>
        <div className="segmented baby-tabs" role="group" aria-label={t("babySections")}>
          {TABS.map((tab) => (
            <button key={tab.href} type="button" aria-pressed={active === tab.href} onClick={() => router.push(tab.href)}>
              {t(tab.label)}
            </button>
          ))}
        </div>
      </div>
      {children}
    </>
  );
}
