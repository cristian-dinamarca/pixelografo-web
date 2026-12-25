import { atom } from 'nanostores';

export const cartCount = atom(0);

export function setCartCount(count: number) {
  cartCount.set(count);
}
