import Image from 'next/image';
import cat from './musinsa-cat.png';
import styles from './home-agent.module.css';
export function Mascot({ typing }: { readonly typing: boolean }) {
  return (
    <div className={styles.mascot} data-typing={typing} aria-hidden="true">
      <svg width="0" height="0">
        <defs>
          <filter id="home-headset" colorInterpolationFilters="sRGB">
            <feColorMatrix values="-0.933 1.933 0 0 0  -0.059 1.059 0 0 0  0.714 0.286 0 0 0  0 0 0 1 0" />
          </filter>
        </defs>
      </svg>
      <Image
        src={cat}
        alt=""
        loading="eager"
        sizes="222px"
        className={styles.headset}
      />
      <svg viewBox="0 0 1448 1086">
        <path d="M453 562Q505 517 555 555Q598 584 663 563L743 561Q792 588 848 547L938 560Q1016 669 1019 876H358Q372 673 453 562Z" />
        <path
          fill="#34412f"
          d="M292 878L349 750H1067L1120 878V916Q1120 948 1084 948H328Q292 948 292 916Z"
        />
        <path
          fill="#728565"
          d="M347 729Q353 710 379 710H1033Q1059 710 1065 729L1119 875Q1124 898 1097 898H315Q288 898 293 875Z"
        />
        {[0, 1, 2].map((row) => (
          <g
            key={row}
            transform={`translate(${376 - row * 17} ${727 + row * 52}) scale(${1 + row * 0.05} 1)`}
          >
            {Array.from({ length: 10 }, (_, key) => (
              <rect
                key={key}
                x={key * 67}
                width="57"
                height="40"
                rx="9"
                fill="#303d2c"
              />
            ))}
          </g>
        ))}
        <rect x="555" y="831" width="284" height="40" rx="10" fill="#303d2c" />
        <g className={styles.leftPaw}>
          <path d="M421 699C437 606 593 606 603 703L602 741Q595 803 542 782Q510 806 478 782Q417 798 421 733Z" />
          <path d="M478 782Q469 765 476 745M542 782Q535 766 541 745" />
        </g>
        <g className={styles.rightPaw}>
          <path d="M808 703C818 606 974 606 990 699L990 733Q994 798 933 782Q901 806 869 782Q816 803 809 741Z" />
          <path d="M933 782Q942 765 935 745M869 782Q876 766 870 745" />
        </g>
      </svg>
    </div>
  );
}
