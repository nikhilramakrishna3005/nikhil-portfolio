import { cardAlt, cardSize, cardType, shareCard } from "@/lib/share/card";

/** The picture a shared link shows. It is drawn once, when the site is built. */
export const alt = cardAlt;
export const size = cardSize;
export const contentType = cardType;

export default function Image() {
  return shareCard();
}
