const $ = (s) => document.querySelector(s);
const el = (t, p = {}, ...k) => { const n = Object.assign(document.createElement(t), p); n.append(...k); return n; };
const ORDERS = [["ORD-1001", "Cedar planter", "Vendor refused it"], ["ORD-1002", "Watering can", "No shipping label"], ["ORD-1003", "Garden fork", "Vendor request timed out"], ["ORD-1004", "Bird bath", "Vendor request timed out"], ["ORD-1005", "Potting bench", "Payment problem"], ["ORD-1006", "Seed starter kit", "On schedule"], ["ORD-1007", "Stone lantern", "Vendor put it on hold"]];
const TOOL = { get_order: "Read the order", get_vendor_record: "Asked the vendor", get_payment: "Checked the payment", check_address: "Checked the address", propose_fix: "Proposed a fix" };
const FIX = { resend_to_vendor: "Send the order to the vendor again", record_confirmation: "Save the vendor's confirmation", use_replacement_item: "Switch to the vendor's replacement item", correct_address: "Use the corrected address", ask_customer_to_pay_again: "Ask the customer to pay again", hand_to_person: "Hand the order to a staff member" };
const plain = (o) => Object.entries(o).filter(([k, v]) => v !== null && !["id", "version"].includes(k)).map(([k, v]) => `${k.replace(/([A-Z])/g, " $1").toLowerCase()}: ${v === true ? "yes" : v === false ? "no" : v}`).join(", ");
const post = async (body) => { const r = await fetch("/api/agent", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }), j = await r.json(); if (!r.ok) throw new Error(j.error); return j; };
const time = (t) => new Date(t).toLocaleTimeString();
const log = (lines) => el("table", {}, el("tbody", {}, ...lines.map((l) => el("tr", {}, el("td", {}, time(l.at)), el("td", {}, l.who), el("td", {}, [l.what, l.action, l.why ?? l.summary].filter(Boolean).join(": "))))));

async function run(id, button) {
  document.querySelectorAll("nav button").forEach((b) => b.setAttribute("aria-current", b === button));
  $("#out").replaceChildren(el("p", { className: "empty" }, "The agent is looking into it…"));
  if (innerWidth <= 800) $("#out").scrollIntoView();
  try {
    const r = await post({ orderId: id }), audit = [...r.audit], logBox = el("div", {}, log(audit));
    const out = [el("h2", {}, `${id}, ${r.order.item}`), el("p", { className: "how" }, r.planner === "model" ? "An AI model chose these steps." : "Fixed rules chose these steps. No AI model is connected."),
      el("h3", {}, "What the agent did"), el("ol", {}, ...r.steps.map((s) => el("li", {}, el("b", {}, TOOL[s.tool] ?? s.tool), ` (${plain(s.result)})`)))];
    if (r.proposal) {
      const box = el("div", { className: "fix" }, el("h2", {}, FIX[r.proposal.action]), el("p", {}, r.proposal.reason));
      const choose = async (approved) => {
        box.querySelectorAll("button").forEach((b) => (b.disabled = true));
        try { const d = await post({ proposal: r.proposal, approved }); box.replaceChildren(el("h2", {}, d.changed ? "Approved" : "Not changed"), el("p", {}, d.changed ? `Status went from "${d.before.status}" to "${d.after.status}".` : d.why)); audit.push(...d.audit); logBox.replaceChildren(log(audit)); }
        catch (e) { box.append(el("p", {}, e.message)); }
      };
      box.append(el("button", { className: "go", onclick: () => choose(true) }, "Approve"), el("button", { className: "no", onclick: () => choose(false) }, "Reject")); out.push(box);
    } else out.push(el("div", { className: "fix" }, el("h2", {}, "No fix proposed"), el("p", {}, r.summary)));
    $("#out").replaceChildren(...out, el("h3", {}, "Audit log"), logBox);
  } catch (e) { $("#out").replaceChildren(el("p", {}, e.message)); }
}
for (const [id, item, problem] of ORDERS) { const b = el("button", { type: "button", className: id === "ORD-1006" ? "ok" : "" }, el("strong", {}, `${id}, ${item}`), el("span", {}, problem)); b.addEventListener("click", () => run(id, b)); $("#orders").append(b); }
