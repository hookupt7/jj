'use strict';
const { gql, checkUserErrors } = require('./client');

/** Newsletter: save the email as a Shopify customer with email marketing consent. */
async function subscribe(email, source = 'newsletter') {
  const consent = { marketingState: 'SUBSCRIBED', marketingOptInLevel: 'SINGLE_OPT_IN', consentUpdatedAt: new Date().toISOString() };
  const q = await gql(`query($q:String!){ customers(first:1, query:$q){ nodes{ id tags emailMarketingConsent{ marketingState } } } }`,
    { q: `email:"${email.replace(/"/g, '')}"` });
  const existing = q.customers.nodes[0];
  if (existing) {
    if (existing.emailMarketingConsent && existing.emailMarketingConsent.marketingState === 'SUBSCRIBED') return { already: true };
    const r = await gql(`mutation($input: CustomerEmailMarketingConsentUpdateInput!){ customerEmailMarketingConsentUpdate(input:$input){
      customer{ id } userErrors{ field message } } }`, { input: { customerId: existing.id, emailMarketingConsent: consent } });
    checkUserErrors(r.customerEmailMarketingConsentUpdate, 'Subscribe');
    await gql(`mutation($id:ID!,$t:[String!]!){ tagsAdd(id:$id, tags:$t){ userErrors{ message } } }`, { id: existing.id, t: ['newsletter', 'cult'] }).catch(() => {});
    return { already: false };
  }
  const r = await gql(`mutation($input: CustomerInput!){ customerCreate(input:$input){ customer{ id } userErrors{ field message } } }`, {
    input: { email, emailMarketingConsent: consent, tags: ['newsletter', 'cult', `source:${source}`] },
  });
  checkUserErrors(r.customerCreate, 'Subscribe');
  return { already: false };
}

/** Notify me: a sold-out piece. Stored as a Shopify customer tagged notify-me + notify:<handle> (no marketing consent implied). */
async function notify(email, handle, variant = '') {
  const tags = ['notify-me', `notify:${handle}`.slice(0, 250)];
  const q = await gql(`query($q:String!){ customers(first:1, query:$q){ nodes{ id } } }`, { q: `email:"${email.replace(/"/g, '')}"` });
  const existing = q.customers.nodes[0];
  if (existing) {
    const r = await gql(`mutation($id:ID!,$t:[String!]!){ tagsAdd(id:$id, tags:$t){ userErrors{ message } } }`, { id: existing.id, t: tags });
    checkUserErrors(r.tagsAdd, 'Notify me');
    return { ok: true };
  }
  const r = await gql(`mutation($input: CustomerInput!){ customerCreate(input:$input){ customer{ id } userErrors{ field message } } }`, {
    input: { email, tags, note: `Asked to be notified when ${handle}${variant ? ` (${variant})` : ''} is back.`.slice(0, 500) },
  });
  checkUserErrors(r.customerCreate, 'Notify me');
  return { ok: true };
}

/** WhatsApp number -> E.164. Nigerian local numbers (080...) get +234; others must carry their country code. */
function phoneIntl(raw) {
  let d = String(raw || '').replace(/[^\d+]/g, '');
  if (!d) return '';
  if (d.startsWith('00')) d = '+' + d.slice(2);
  if (!d.startsWith('+')) {
    if (/^0[789]\d{9}$/.test(d)) d = '+234' + d.slice(1);
    else if (/^234[789]\d{9}$/.test(d)) d = '+' + d;
    else if (/^[789]\d{9}$/.test(d)) d = '+234' + d;
    else return null;
  }
  return /^\+[1-9]\d{7,14}$/.test(d) ? d : null;
}

/**
 * WhatsApp sign-up / restock alert. Saved as a Shopify customer with the number and consent tags:
 * whatsapp-optin + marketing:whatsapp (sign-ups) or notify-me + notify:<handle> (restock).
 * Nothing is sent from the site; the tags are what the owner filters on in Shopify > Customers.
 */
async function whatsappOptIn(phone, { source = 'site', handle = '', variant = '', marketing = true } = {}) {
  const tags = ['whatsapp', marketing ? 'whatsapp-optin' : null, marketing ? 'marketing:whatsapp' : null, `source:${source}`.slice(0, 250),
    handle ? 'notify-me' : null, handle ? `notify:${handle}`.slice(0, 250) : null].filter(Boolean);
  const stamp = new Date().toISOString().slice(0, 10);
  const q = await gql(`query($q:String!){ customers(first:1, query:$q){ nodes{ id tags } } }`, { q: `phone:"${phone}"` });
  const existing = q.customers.nodes[0];
  if (existing) {
    const already = marketing && !handle && (existing.tags || []).includes('whatsapp-optin');
    const r = await gql(`mutation($id:ID!,$t:[String!]!){ tagsAdd(id:$id, tags:$t){ userErrors{ message } } }`, { id: existing.id, t: tags });
    checkUserErrors(r.tagsAdd, 'WhatsApp');
    return { already };
  }
  const note = handle ? `Asked on WhatsApp to hear when ${handle}${variant ? ` (${variant})` : ''} is back (${stamp}).` : `Joined the WhatsApp list on the site (${stamp}).`;
  const r = await gql(`mutation($input: CustomerInput!){ customerCreate(input:$input){ customer{ id } userErrors{ field message } } }`, {
    input: { phone, tags, note: note.slice(0, 500) },
  });
  checkUserErrors(r.customerCreate, 'WhatsApp');
  return { already: false };
}

module.exports = { subscribe, notify, whatsappOptIn, phoneIntl };
