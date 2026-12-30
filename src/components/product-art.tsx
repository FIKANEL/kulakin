// Own drawings of warung goods, one shape per kind of package. No real brands.
// `fill` (0 to 1) colors the drawing from the bottom up; what is missing stays a dashed outline: an empty place on the shelf.
import { useId, type ReactNode } from "react";

type Colors = [main: string, dark: string, light: string];
type Shape = { outline: string; art: (c: Colors) => ReactNode };

const all = "M0 0H48V61H0Z";

const SHAPES = {
  sack: {
    outline: "M8 14Q12 11 14 5Q24 9 34 5Q36 11 40 14Q46 34 42 58Q24 61 6 58Q2 34 8 14Z",
    art: ([main, dark, light]) => (
      <>
        <path d={all} fill={main} />
        <path d="M0 14H48V17H0Z" fill={dark} />
        <path d="M0 26H48V48H0Z" fill={light} />
        <path d="M24 29C29 33 29 41 24 45C19 41 19 33 24 29ZM15 34C19 35 20 40 19 43C15 42 14 38 15 34ZM33 34C29 35 28 40 29 43C33 42 34 38 33 34Z" fill={dark} />
      </>
    ),
  },
  pouch: {
    outline: "M10 10H18V4H29V10H38Q41 10 41 13L43 56Q43 59 40 59H8Q5 59 5 56L7 13Q7 10 10 10Z",
    art: ([main, dark, light]) => (
      <>
        <path d={all} fill={main} />
        <path d="M16 0H31V10H16Z" fill={dark} />
        <path d="M0 24H48V50H0Z" fill={light} />
        <path d="M24 27C29 34 31 37 31 40A7 7 0 0 1 17 40C17 37 19 34 24 27Z" fill={dark} />
      </>
    ),
  },
  eggs: {
    outline: "M4 40Q4 38 6 38Q5 24 13 22Q15 12 24 12Q33 12 35 22Q43 24 42 38Q44 38 44 40L41 57Q41 59 39 59H9Q7 59 7 57Z",
    art: ([main, dark, light]) => (
      <>
        <path d={all} fill={dark} />
        <ellipse cx="24" cy="22" rx="8.5" ry="10.5" fill={main} />
        <ellipse cx="13.5" cy="33" rx="8" ry="10.5" fill={main} />
        <ellipse cx="34.5" cy="33" rx="8" ry="10.5" fill={main} />
        <ellipse cx="24" cy="35" rx="8" ry="10.5" fill="#fff3df" />
        <path d="M0 40H48V61H0Z" fill={light} />
        <path d="M4 46H44M6 52H42" stroke={dark} strokeWidth="2" />
      </>
    ),
  },
  noodles: { outline: "", art: (c) => <Pack c={c} mark="M15 31Q18 28 21 31T27 31T33 31M15 36Q18 33 21 36T27 36T33 36" stroke /> },
  pack: { outline: "", art: (c) => <Pack c={c} mark="M24 24L26.5 30.5L33 33L26.5 35.5L24 42L21.5 35.5L15 33L21.5 30.5Z" /> },
  strip: {
    outline: "M12 2H36V20.5H34V21.5H36V40H34V41H36V60H12V41H14V40H12V21.5H14V20.5H12Z",
    art: ([main, dark, light]) => (
      <>
        <path d={all} fill={main} />
        <path d="M12 2H36V6H12ZM12 21.5H36V25.5H12ZM12 41H36V45H12Z" fill={dark} />
        <circle cx="24" cy="13" r="5.2" fill={light} />
        <circle cx="24" cy="32.5" r="5.2" fill={light} />
        <circle cx="24" cy="52" r="5.2" fill={light} />
      </>
    ),
  },
  bottle: {
    outline: "M19 3H29V9Q29 13 33 17Q36 20 36 25V55Q36 59 32 59H16Q12 59 12 55V25Q12 20 15 17Q19 13 19 9Z",
    art: ([main, dark, light]) => (
      <>
        <path d={all} fill={main} />
        <path d="M12 0H36V9H12Z" fill={dark} />
        <path d="M0 28H48V45H0Z" fill={light} />
        <path d="M0 33H48V37H0Z" fill={dark} />
      </>
    ),
  },
  gallon: {
    outline: "M18 3H30V9Q42 11 42 19V28Q40 30 42 32V54Q42 59 37 59H11Q6 59 6 54V32Q8 30 6 28V19Q6 11 18 9Z",
    art: ([main, dark, light]) => (
      <>
        <path d={all} fill={main} />
        <path d="M0 0H48V8H0Z" fill={dark} />
        <path d="M0 27H48V32H0Z" fill={dark} opacity=".35" />
        <rect x="13" y="36" width="22" height="15" rx="2" fill={light} />
        <path d="M17 41H31M17 46H27" stroke={dark} strokeWidth="2.4" />
      </>
    ),
  },
  cigarettes: {
    outline: "M10 12H38V59H10Z",
    art: ([main, dark, light]) => (
      <>
        <path d={all} fill={main} />
        <path d="M0 0H48V24H0Z" fill={dark} />
        <path d="M0 24H48V26.5H0Z" fill={light} />
        <path d="M24 33L31 41L24 49L17 41Z" fill={dark} />
      </>
    ),
  },
  bread: {
    outline: "M7 25Q4 25 4 20Q4 12 12 12H36Q44 12 44 20Q44 25 41 25V57Q41 59 39 59H9Q7 59 7 57Z",
    art: ([main, dark, light]) => (
      <>
        <path d={all} fill={dark} />
        <path d="M11 28Q8 27 8 21Q8 16 13 16H35Q40 16 40 21Q40 27 37 28V55H11Z" fill={main} />
        <path d="M0 36H48V49H0Z" fill={light} />
      </>
    ),
  },
  can: {
    outline: "M8 14Q8 10 24 10Q40 10 40 14V55Q40 59 24 59Q8 59 8 55Z",
    art: ([main, dark, light]) => (
      <>
        <path d={all} fill={main} />
        <path d="M0 0H48V16Q24 21 0 16ZM0 54Q24 59 48 54V61H0Z" fill={dark} />
        <path d="M0 28H48V44H0Z" fill={light} />
      </>
    ),
  },
  box: {
    outline: "M8 8H40V59H8Z",
    art: ([main, dark, light]) => (
      <>
        <path d={all} fill={main} />
        <path d="M0 0H48V17H0Z" fill={dark} />
        <circle cx="24" cy="38" r="11" fill={light} />
      </>
    ),
  },
  bar: {
    outline: "M6 28Q6 26 8 26H40Q42 26 42 28V57Q42 59 40 59H8Q6 59 6 57Z",
    art: ([main, dark, light]) => (
      <>
        <path d={all} fill={main} />
        <path d="M0 35H48V50H0Z" fill={dark} />
        <circle cx="24" cy="42.5" r="5" fill={light} />
      </>
    ),
  },
} satisfies Record<string, Shape>;

const PACK = "M7 6L10 8L13 6L16 8L19 6L22 8L25 6L28 8L31 6L34 8L37 6L40 8L41 6V58L38 56L35 58L32 56L29 58L26 56L23 58L20 56L17 58L14 56L11 58L8 56L7 58Z";

function Pack({ c: [main, dark, light], mark, stroke }: { c: Colors; mark: string; stroke?: boolean }) {
  return (
    <>
      <path d={all} fill={main} />
      <path d="M0 0H48V12H0ZM0 53H48V61H0Z" fill={dark} />
      <circle cx="24" cy="33" r="12.5" fill={light} />
      <path d={mark} fill={stroke ? "none" : dark} stroke={stroke ? dark : "none"} strokeWidth="2.4" strokeLinecap="round" />
    </>
  );
}

type ShapeName = keyof typeof SHAPES;

// Goods the demo store sells most, by name. Everything else gets the shape of its unit and one of the spare color sets.
const BY_NAME: [RegExp, ShapeName, Colors][] = [
  [/^beras/i, "sack", ["#f3efe2", "#2f7a4d", "#ffffff"]],
  [/minyak goreng/i, "pouch", ["#f6b51e", "#c4430f", "#fff1c4"]],
  [/telur/i, "eggs", ["#e2a36c", "#8d5a33", "#c98f55"]],
  [/mi instan goreng/i, "noodles", ["#e8452c", "#b32414", "#ffd75a"]],
  [/mi instan/i, "noodles", ["#f2b417", "#b56f00", "#fff0b8"]],
  [/kopi/i, "strip", ["#8a4b26", "#5d2f15", "#f1d9b5"]],
  [/galon/i, "gallon", ["#9fd4ef", "#1f6fb5", "#ffffff"]],
  [/air mineral/i, "bottle", ["#bfe4f5", "#1f6fb5", "#ffffff"]],
  [/rokok kretek/i, "cigarettes", ["#7a2b1c", "#c89b3c", "#f3e2b6"]],
  [/rokok/i, "cigarettes", ["#f4f4f0", "#2d5b8f", "#c9d6e4"]],
  [/roti/i, "bread", ["#f7e7c6", "#d08a3e", "#2f7a4d"]],
  [/susu kental/i, "strip", ["#7cc0ea", "#2b74b4", "#ffffff"]],
  [/deterjen/i, "pack", ["#3a86d8", "#1f58a0", "#ffffff"]],
  [/gula/i, "pack", ["#fbfbf6", "#3f9a5f", "#d9efdf"]],
  [/sampo/i, "strip", ["#5bb38a", "#23765a", "#eafaf1"]],
  [/penyedap/i, "strip", ["#f0a91c", "#c4430f", "#fff1c4"]],
  [/kecap/i, "bottle", ["#3c2417", "#d23b26", "#f6d36a"]],
];
const BY_UNIT: Record<string, ShapeName> = { karung: "sack", pouch: "pouch", kg: "eggs", bungkus: "pack", renteng: "strip", botol: "bottle", galon: "gallon", kaleng: "can", kotak: "box", pcs: "bar", pak: "box" };
const SPARE: Colors[] = [
  ["#f0a91c", "#b85c08", "#fff1c4"],
  ["#5aa9d6", "#1f5f94", "#eef8ff"],
  ["#7cb36a", "#3a7430", "#f0f9ea"],
  ["#d9694a", "#96331b", "#ffe9d6"],
  ["#8f86cf", "#4c4394", "#f0eeff"],
  ["#c9b48a", "#7d6434", "#fdf7e6"],
];

function look(name: string, unit: string): { shape: Shape; colors: Colors } {
  const known = BY_NAME.find(([pattern]) => pattern.test(name));
  const shapeName = known?.[1] ?? BY_UNIT[unit] ?? "box";
  const shape: Shape = SHAPES[shapeName];
  const colors = known?.[2] ?? SPARE[[...name].reduce((sum, ch) => sum + ch.charCodeAt(0), 0) % SPARE.length];
  return { shape: shape.outline ? shape : { ...shape, outline: PACK }, colors };
}

// Decoration next to a name that is already written out, so it is hidden from screen readers.
export function ProductArt({ name, unit, fill = 1, className = "" }: { name: string; unit: string; fill?: number; className?: string }) {
  const id = useId();
  const { shape, colors } = look(name, unit);
  const empty = 61 - 59 * fill; // the goods stand on y = 61
  return (
    <svg viewBox="0 0 48 61" aria-hidden className={`block ${className}`}>
      {fill < 1 && <path d={shape.outline} fill="none" stroke="currentColor" strokeWidth="1.4" strokeDasharray="3 3.5" />}
      {fill > 0 && (
        <>
          <clipPath id={`${id}o`}>
            <path d={shape.outline} />
          </clipPath>
          <clipPath id={`${id}f`}>
            <rect y={empty} width="48" height="61" />
          </clipPath>
          <g clipPath={`url(#${id}f)`}>
            <g clipPath={`url(#${id}o)`}>{shape.art(colors)}</g>
          </g>
        </>
      )}
    </svg>
  );
}
