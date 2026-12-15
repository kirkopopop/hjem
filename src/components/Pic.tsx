import { picUrl } from "@/lib/pics";

/** One of the small drawings in public/pics. Decorative: the words are always next to it. */
export function Pic({ name, size = 40 }: { name: string; size?: number }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img className="pic" src={picUrl(name)} width={size} height={size} alt="" aria-hidden="true" loading="lazy" draggable={false} />;
}

/** The drawing on its own soft tile, the size of a list thumbnail. */
export function PicTile({ name, size = 44 }: { name: string; size?: number }) {
  return (
    <span className="pic-tile" style={{ width: size, height: size }}>
      <Pic name={name} size={Math.round(size * 0.8)} />
    </span>
  );
}
