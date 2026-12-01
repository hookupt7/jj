import{a as d,d as o,e as r,f as t,s as i}from"./c-GEAQPI6Y.js";function p(s){return[`Hi EOS, I just placed order ${s.orderNumber}.`,"",...s.items.map(n=>`- ${n.quantity} x ${n.title}${n.variant?` (${n.variant})`:""}: ${t(n.price*n.quantity)}`),"",`Subtotal: ${t(s.subtotal)}`,s.discount?`Discount${s.discountCode?` (${s.discountCode})`:""}: -${t(s.discount)}`:null,`Delivery${s.shippingZone?` (${s.shippingZone})`:""}: ${s.shipping===null||s.shipping===void 0?"to confirm":t(s.shipping)}`,`Total: ${t(s.total)}${s.shipping===null||s.shipping===void 0?" + delivery":""}`,"",`Name: ${s.customer.name}`,`Delivery to: ${[s.customer.city,s.customer.state,s.customer.countryCode&&s.customer.countryCode!=="NG"?s.customer.country:""].filter(Boolean).join(", ")}`,"","Please send payment details to confirm."].filter(n=>n!==null).join(`
`)}function l(){let s=d("[data-success-body]"),e=null;try{e=JSON.parse(sessionStorage.getItem("eos:lastOrder")||"null")}catch{}let n=new URLSearchParams(location.search).get("o");if(!e||n&&e.orderNumber.replace("#","")!==n.replace("#","")){s.innerHTML=`<p>${n?`Your order <strong>#${r(n.replace("#",""))}</strong> is with us.`:"Your order is with us."} Message us on WhatsApp to confirm payment and delivery.</p>
      <div class="success__actions"><a class="btn btn--blood" href="${i(`Hi EOS, I placed order ${n?`#${n.replace("#","")}`:""} on the site.`)}" target="_blank" rel="noopener"><svg class="btn__icon"><use href="#i-whatsapp"/></svg><span>Confirm on WhatsApp</span></a><a class="link-arrow" href="/track">Track an order <svg><use href="#i-arrow"/></svg></a></div>`;return}let c=o.settings.payment&&o.settings.payment.instructions||"";s.innerHTML=`
    <div class="order-no"><span>Order</span><strong>${r(e.orderNumber)}</strong></div>
    <p class="lede">Thank you, ${r(e.customer.name.split(" ")[0])}. Your pieces are held for you.</p>
    <a class="btn btn--blood btn--wide success__cta" href="${i(p(e))}" target="_blank" rel="noopener"><svg class="btn__icon"><use href="#i-whatsapp"/></svg><span>Confirm on WhatsApp</span></a>
    <p>${r(c)}</p>
    <ol class="success__steps">
      <li><span>Tap <strong>Confirm on WhatsApp</strong>. Your order details are already written for you.</span></li>
      <li><span>We reply with payment details${e.shipping===null||e.shipping===void 0?" and your delivery fee":""}.</span></li>
      <li><span>Once payment is confirmed, your order is packed and sent to ${r([e.customer.city,e.customer.state,e.customer.countryCode&&e.customer.countryCode!=="NG"?e.customer.country:""].filter(Boolean).join(", "))}.</span></li>
    </ol>
    <dl class="totals">
      ${e.items.map(a=>`<div><dt>${a.quantity} \xD7 ${r(a.title)}${a.variant?` (${r(a.variant)})`:""}</dt><dd>${t(a.price*a.quantity)}</dd></div>`).join("")}
      ${e.discount?`<div><dt>Discount${e.discountCode?` (${r(e.discountCode)})`:""}</dt><dd>-${t(e.discount)}</dd></div>`:""}
      <div class="${e.shipping===null||e.shipping===void 0?"is-muted":""}"><dt>Delivery</dt><dd>${e.shipping===null||e.shipping===void 0?"Delivery fee confirmed on WhatsApp":t(e.shipping)}</dd></div>
      <div class="is-total"><dt>Total</dt><dd>${t(e.total)}</dd></div>
    </dl>
    <div class="success__actions">
      <a class="btn btn--blood" href="${i(p(e))}" target="_blank" rel="noopener"><svg class="btn__icon"><use href="#i-whatsapp"/></svg><span>Confirm on WhatsApp</span></a>
      <a class="link-arrow" href="/track?o=${encodeURIComponent(e.orderNumber.replace("#",""))}">Track this order <svg><use href="#i-arrow"/></svg></a>
    </div>`}export{l as default,p as whatsappMessage};
//# sourceMappingURL=c-JXDYWFRW.js.map
