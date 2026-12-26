import Image from "next/image";
import { Flame } from "lucide-react";

export type ProductionIconKey = "sagu" | "tapioka" | "maizena" | "kayu-manis";

const iconAssets: Record<
  Exclude<ProductionIconKey, "kayu-manis">,
  { src: string; alt: string }
> = {
  sagu: {
    src: "/icons/production-sagu.png",
    alt: "Ikon Produksi Sagu",
  },
  tapioka: {
    src: "/icons/production-tapioka.png",
    alt: "Ikon Produksi Tepung Tapioka",
  },
  maizena: {
    src: "/icons/production-maizena.png",
    alt: "Ikon Produksi Tepung Maizena",
  },
};

const sizeMap = {
  sm: { px: 40, className: "h-10 w-10" },
  md: { px: 48, className: "h-12 w-12" },
  lg: { px: 56, className: "h-14 w-14" },
} as const;

export function resolveProductionIconKey(
  productionTypeId: string | null | undefined,
): ProductionIconKey | null {
  if (!productionTypeId) return null;
  if (productionTypeId === "sagu") return "sagu";
  if (productionTypeId === "kayu-manis") return "kayu-manis";
  if (
    productionTypeId === "tapioka" ||
    productionTypeId.startsWith("tapioka-")
  ) {
    return "tapioka";
  }
  if (
    productionTypeId === "maizena" ||
    productionTypeId === "maizena-rk"
  ) {
    return "maizena";
  }
  return null;
}

export default function ProductionLineIcon({
  productionTypeId,
  size = "md",
  className = "",
}: {
  productionTypeId: string;
  size?: keyof typeof sizeMap;
  className?: string;
}) {
  const key = resolveProductionIconKey(productionTypeId);
  if (!key) return null;

  const dims = sizeMap[size];

  if (key === "kayu-manis") {
    return (
      <span
        aria-label="Ikon Produksi Kayu Manis"
        className={`inline-flex shrink-0 items-center justify-center rounded-xl border border-amber-200 bg-gradient-to-br from-amber-50 to-orange-100 text-amber-800 shadow-xs ${dims.className} ${className}`}
      >
        <Flame size={Math.round(dims.px * 0.5)} strokeWidth={2} />
      </span>
    );
  }

  const asset = iconAssets[key];

  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center ${dims.className} ${className}`}
    >
      <Image
        src={asset.src}
        alt={asset.alt}
        width={dims.px}
        height={dims.px}
        className="h-full w-full select-none object-contain drop-shadow-[0_1px_1px_rgba(15,23,42,0.08)]"
      />
    </span>
  );
}
