import Image from 'next/image';

interface BrandMarkProps {
  readonly size?: number;
}

export function BrandMark({ size = 32 }: BrandMarkProps) {
  return (
    <Image
      src="/icon.svg"
      alt=""
      width={Math.round((size * 80) / 64)}
      height={size}
      unoptimized
      loading="eager"
    />
  );
}

export function BrandWordmark() {
  return (
    <>
      <BrandMark size={28} />
      <span className="text-[1.75rem] leading-none font-[790] tracking-[-0.047em] text-[#111318]">
        Sphinx
      </span>
    </>
  );
}
