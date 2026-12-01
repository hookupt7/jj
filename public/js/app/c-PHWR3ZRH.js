import{a as d,d as a,e as t,f as r,s as o}from"./c-DGQ3SOZP.js";function l(e){return[`Hi EOS, I just placed order ${e.orderNumber}.`,"",...e.items.map(n=>`- ${n.quantity} x ${n.title}${n.variant?` (${n.variant})`:""}: ${r(n.price*n.quantity)}`),"",`Subtotal: ${r(e.subtotal)}`,e.discount?`Discount${e.discountCode?` (${e.discountCode})`:""}: -${r(e.discount)}`:null,`Delivery${e.shippingZone?` (${e.shippingZone})`:""}: ${e.shipping===null||e.shipping===void 0?"to confirm":r(e.shipping)}`,`Total: ${r(e.total)}${e.shipping===null||e.shipping===void 0?" + delivery":""}`,"",`Name: ${e.customer.name}`,`Delivery to: ${[e.customer.city,e.customer.state,e.customer.countryCode&&e.customer.countryCode!=="NG"?e.customer.country:""].filter(Boolean).join(", ")}`,"","Please send payment details to confirm."].filter(n=>n!==null).join(`
`)}function c(){let e=d("[data-success-body]"),s=null;try{s=JSON.parse(sessionStorage.getItem("eos:lastOrder")||"null")}catch{}let n=new URLSearchParams(location.search).get("o");if(!s||n&&s.orderNumber.replace("#","")!==n.replace("#","")){e.innerHTML=`<p>${n?`Your order <strong>#${t(n.replace("#",""))}</strong> is with us.`:"Your order is with us."} Message us on WhatsApp to confirm payment and delivery.</p>
      <div class="success__actions"><a class="btn btn--blood" href="${o(`Hi EOS, I placed order ${n?`#${n.replace("#","")}`:""} on the site.`)}" target="_blank" rel="noopener"><svg class="btn__icon"><use href="#i-whatsapp"/></svg><span>Confirm on WhatsApp</span></a><a class="link-arrow" href="/track">Track an order <svg><use href="#i-arrow"/></svg></a></div>`;return}let p=a.settings.payment&&a.settings.payment.instructions||"";e.innerHTML=`
    <div class="order-no"><span>Order</span><strong>${t(s.orderNumber)}</strong></div>
    <p class="lede">Thank you, ${t(s.customer.name.split(" ")[0])}. Your pieces are held for you.</p>
    <p>${t(p)}</p>
    <ol class="success__steps">
      <li><span>Tap <strong>Confirm on WhatsApp</strong>. Your order details are already written for you.</span></li>
      <li><span>We reply with payment details${s.shipping===null||s.shipping===void 0?" and your delivery fee":""}.</span></li>
      <li><span>Once payment is confirmed, your order is packed and sent to ${t(s.customer.city)}, ${t(s.customer.state)}.</span></li>
    </ol>
    <dl class="totals">
      ${s.items.map(i=>`<div><dt>${i.quantity} \xD7 ${t(i.title)}${i.variant?` (${t(i.variant)})`:""}</dt><dd>${r(i.price*i.quantity)}</dd></div>`).join("")}
      ${s.discount?`<div><dt>Discount${s.discountCode?` (${t(s.discountCode)})`:""}</dt><dd>-${r(s.discount)}</dd></div>`:""}
      <div class="${s.shipping===null||s.shipping===void 0?"is-muted":""}"><dt>Delivery</dt><dd>${s.shipping===null||s.shipping===void 0?"Delivery fee confirmed on WhatsApp":r(s.shipping)}</dd></div>
      <div class="is-total"><dt>Total</dt><dd>${r(s.total)}</dd></div>
    </dl>
    <div class="success__actions">
      <a class="btn btn--blood" href="${o(l(s))}" target="_blank" rel="noopener"><svg class="btn__icon"><use href="#i-whatsapp"/></svg><span>Confirm on WhatsApp</span></a>
      <a class="link-arrow" href="/track?o=${encodeURIComponent(s.orderNumber.replace("#",""))}">Track this order <svg><use href="#i-arrow"/></svg></a>
    </div>`}export{c as default,l as whatsappMessage};
//# sourceMappingURL=c-PHWR3ZRH.js.map
