import { cardAlt, cardSize, cardType, shareCard } from "@/lib/share/card";

/** The same picture, for a link shared on X. */
export const alt = cardAlt;
export const size = cardSize;
export const contentType = cardType;

export default function Image() {
  return shareCard();
}
