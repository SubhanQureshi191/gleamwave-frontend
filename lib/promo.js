// lib/promo.js
export const PROMO_CODES = {
  AK10: { type: "percent", value: 10, minCart: 500, maxDiscount: null },
};

export function validatePromo(code, subtotal) {
  if (!code) return { discount: 0, error: null };

  const normalized = code.trim().toUpperCase();
  const promo = PROMO_CODES[normalized];

  if (!promo) return { discount: 0, error: "Invalid promo code" };

  if (subtotal < promo.minCart) {
    return {
      discount: 0,
      error: `This code requires a minimum cart of Rs. ${promo.minCart.toLocaleString()}`,
    };
  }

  let discount =
    promo.type === "percent"
      ? (subtotal * promo.value) / 100
      : promo.value;

  if (promo.maxDiscount) discount = Math.min(discount, promo.maxDiscount);

  return { discount: Math.round(discount * 100) / 100, error: null };
}

// localStorage keys — cart page apply karta hai, checkout page padhta hai
export const PROMO_STORAGE_KEY = "gleamwave_promo";