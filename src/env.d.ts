declare namespace App {
  interface Locals {
    store?: { loggedIn: boolean; cartCount: number };
    cartAttempted?: boolean;
    cart?: any;
  }
}
