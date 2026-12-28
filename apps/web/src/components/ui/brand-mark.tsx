import Image from 'next/image';

interface BrandMarkProps {
  readonly size?: number;
}

export function BrandMark({ size = 32 }: BrandMarkProps) {
  return (
    <Image
      src="/icon.svg"
      alt=""
      width={Math.round((size * 68) / 54)}
      height={size}
      unoptimized
      loading="eager"
    />
  );
}

export function BrandWordmark() {
  return (
    <>
      <BrandMark />
      <span className="font-[family-name:Georgia,'Times_New_Roman',serif] text-[1.75rem] leading-none font-bold">
        Sphinx
      </span>
    </>
  );
}
