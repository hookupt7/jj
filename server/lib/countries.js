'use strict';
// Countries EOS ships to (ISO 3166-1 alpha-2, the codes Shopify uses). Names from ICU.
const CODES = ('AD AE AF AG AI AL AM AO AR AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GW GY HK HN HR HT HU ID IE IL IM IN IO IQ IS IT JE JM JO JP KE KG KH KI KM KN KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MK ML MM MN MO MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PS PT PY QA RE RO RS RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VN VU WF WS XK YE YT ZA ZM ZW').split(' ');
let names = null;
try { names = new Intl.DisplayNames(['en'], { type: 'region' }); } catch (_) { /* small-icu: fall back to codes */ }
const nameOf = (c) => (c === 'XK' ? 'Kosovo' : (names && names.of(c)) || c);
// Nigeria first, then the places most EOS orders come from, then A-Z.
const TOP = ['NG', 'GH', 'GB', 'US', 'CA', 'ZA', 'KE', 'IE', 'DE', 'FR', 'NL', 'AE'];
const COUNTRIES = [...TOP, ...CODES.filter((c) => !TOP.includes(c)).sort((a, b) => nameOf(a).localeCompare(nameOf(b)))].map((code) => ({ code, name: nameOf(code) }));
const COUNTRY_CODES = new Set(CODES);
module.exports = { COUNTRIES, COUNTRY_CODES, nameOf, TOP_COUNT: TOP.length };
