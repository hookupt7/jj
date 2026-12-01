'use strict';
// Public promo reads: discount-code check and the store's live automatic promos.
// Codes and promos are created in the Shopify app (Discounts) or in /admin -> Discounts.
const config = require('../config');
const cache = require('../lib/cache');
const { gql } = require('./client');

const CODE_FIELDS = `title status summary startsAt endsAt`;
const MIN = `minimumRequirement { __typename
  ... on DiscountMinimumSubtotal { greaterThanOrEqualToSubtotal { amount } }
  ... on DiscountMinimumQuantity { greaterThanOrEqualToQuantity } }`;

/** Look a code up (case-insensitive). Never reveals anything beyond the public summary. */
async function checkCode(code) {
  if (!config.shopify.configured) return { valid: false, reason: 'unavailable' };
  const d = await gql(`query($code:String!){ codeDiscountNodeByCode(code:$code){ id codeDiscount { __typename
    ... on DiscountCodeBasic { ${CODE_FIELDS} ${MIN} }
    ... on DiscountCodeFreeShipping { ${CODE_FIELDS} ${MIN} }
    ... on DiscountCodeBxgy { ${CODE_FIELDS} } } } }`, { code });
  const n = d.codeDiscountNodeByCode;
  const x = n && n.codeDiscount;
  if (!x || !x.title) return { valid: false, reason: 'unknown' };
  const now = Date.now();
  let reason = null;
  if (x.status === 'EXPIRED' || (x.endsAt && Date.parse(x.endsAt) < now)) reason = 'expired';
  else if (x.status === 'SCHEDULED' || (x.startsAt && Date.parse(x.startsAt) > now)) reason = 'scheduled';
  else if (x.status !== 'ACTIVE') reason = 'inactive';
  const m = x.minimumRequirement;
  const minimum = m && m.greaterThanOrEqualToSubtotal ? { subtotal: Number(m.greaterThanOrEqualToSubtotal.amount) }
    : m && m.greaterThanOrEqualToQuantity ? { quantity: Number(m.greaterThanOrEqualToQuantity) } : null;
  return {
    valid: !reason, reason, summary: x.summary || '', minimum,
    freeShipping: x.__typename === 'DiscountCodeFreeShipping',
    startsAt: x.startsAt || null, endsAt: x.endsAt || null,
  };
}

/** Automatic promos running right now (they apply by themselves at checkout). */
async function activeAutomatic() {
  if (!config.shopify.configured) return [];
  return cache.wrap('catalog:promos', 120, async () => {
    const d = await gql(`{ discountNodes(first: 20, query: "status:active AND method:automatic") { nodes { id discount { __typename
      ... on DiscountAutomaticBasic { title summary endsAt }
      ... on DiscountAutomaticFreeShipping { title summary endsAt }
      ... on DiscountAutomaticBxgy { title summary endsAt } } } } }`);
    return d.discountNodes.nodes.map((n) => n.discount).filter((x) => x && x.title)
      .map((x) => ({ title: x.title, summary: x.summary || '', endsAt: x.endsAt || null, freeShipping: x.__typename === 'DiscountAutomaticFreeShipping' }));
  });
}

module.exports = { checkCode, activeAutomatic };
