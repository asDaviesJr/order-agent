// The complete list of changes that can ever happen to an order.
// `allowed` is checked twice: when the agent proposes the fix, and again when a person approves it.
export const FIXES = {
  resend_to_vendor: {
    about: "Send the order to the vendor again. Only when the vendor never received it.",
    allowed: (s, id) => !s.vendor(id).received || "The vendor already has this order. Sending it again would create a duplicate.",
    change: () => ({ status: "sent to vendor", lastError: null }),
  },
  record_confirmation: {
    about: "Save the vendor's confirmation number when the vendor accepted the order but we missed the reply.",
    allowed: (s, id) => Boolean(s.vendor(id).confirmation) || "The vendor has not confirmed this order.",
    change: (s, id) => ({ status: "confirmed", confirmation: s.vendor(id).confirmation, lastError: null }),
  },
  use_replacement_item: {
    about: "Switch to the replacement the vendor offered for a discontinued item.",
    allowed: (s, id) => Boolean(s.vendor(id).replacementSku) || "The vendor did not offer a replacement.",
    change: (s, id) => ({ status: "sent to vendor", sku: s.vendor(id).replacementSku, lastError: null }),
  },
  correct_address: {
    about: "Use the corrected address from the address checker.",
    allowed: (s, id) => Boolean(s.address(id).suggestion) || "The address checker has no correction.",
    change: (s, id) => ({ status: "ready to ship", address: s.address(id).suggestion, lastError: null }),
  },
  ask_customer_to_pay_again: {
    about: "Mark the order as waiting for the customer to pay again. Never charges a card.",
    allowed: (s, id) => s.payment(id).state !== "collected" || "The payment was already collected.",
    change: () => ({ status: "waiting for customer payment", lastError: null }),
  },
  hand_to_person: {
    about: "Give the order to a staff member when the cause is unclear.",
    allowed: () => true,
    change: () => ({ status: "with staff" }),
  },
};

export function checkFix(store, id, action) {
  const order = store.order(id);
  if (!order) return "That order does not exist.";
  if (!Object.hasOwn(FIXES, action)) return "That is not one of the allowed fixes.";
  if (order.status !== "stuck") return "This order is not stuck, so nothing should change.";
  const ok = FIXES[action].allowed(store, id);
  return ok === true ? null : ok;
}
