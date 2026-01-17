"use client";

import { useLocale } from "next-intl";
import { usePathname, useRouter } from "next/navigation";

export function LanguageSwitcher() {
  const locale = useLocale();
  const router = useRouter();
  const pathname = usePathname();

  const switchLocale = (newLocale: string) => {
    const segments = pathname.split("/");
    segments[1] = newLocale;
    router.push(segments.join("/"));
  };

  return (
    <div className="flex items-center gap-2">
      <button
        type="button"
        onClick={() => switchLocale("en")}
        className={`px-2 py-1 rounded text-sm font-medium transition-colors ${
          locale === "en"
            ? "bg-[#4A7C59] text-white"
            : "text-[#6B6B6B] hover:text-[#3D3D3D]"
        }`}
      >
        EN
      </button>
      <button
        type="button"
        onClick={() => switchLocale("vi")}
        className={`px-2 py-1 rounded text-sm font-medium transition-colors ${
          locale === "vi"
            ? "bg-[#4A7C59] text-white"
            : "text-[#6B6B6B] hover:text-[#3D3D3D]"
        }`}
      >
        VI
      </button>
    </div>
  );
}
