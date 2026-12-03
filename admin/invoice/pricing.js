/* Blissful Senja price list (from blissfulsenja.com/price-list).
 * Edit here when prices change. Amounts in IDR.
 * massage: true → night surcharge applies after 22:00.
 * options: [label, price]. An empty options list means "price on request"
 * (the admin types the price).
 * persons / therapists: how many one unit covers (default 1 each), used to
 * suggest the guest and therapist counts on the form. */
window.BS_PRICING = {
  therapistFeePercent: 50,   // fee shown in the therapist info text
  tablePrice: 150000,
  nightPrice: 50000,
  nightFrom: '22:00',
  nightUntil: '06:00',
  treatments: [
    { group: 'Massage therapy', name: 'Balinese Traditional Massage', massage: true,
      options: [['60 min', 250000], ['90 min', 370000], ['120 min', 500000]] },
    { group: 'Massage therapy', name: 'Reflexology', massage: true,
      options: [['60 min', 300000], ['90 min', 450000], ['120 min', 580000]] },
    { group: 'Massage therapy', name: 'Deep Tissue Massage', massage: true,
      options: [['60 min', 350000], ['90 min', 500000], ['120 min', 680000]] },
    { group: 'Massage therapy', name: 'Foot Massage', massage: true,
      options: [['60 min', 250000], ['90 min', 370000], ['120 min', 500000]] },
    { group: 'Massage therapy', name: 'Maderotherapy Massage', massage: true,
      options: [['60 min', 700000], ['90 min', 950000]] },
    { group: 'Massage therapy', name: 'Lymphatic Drainage Massage', massage: true,
      options: [['60 min', 550000], ['90 min', 750000]] },
    { group: 'Massage therapy', name: 'Anti-Cellulite Massage', massage: true,
      options: [['60 min', 700000], ['90 min', 950000]] },
    { group: 'Massage therapy', name: 'Hot Stone Massage', massage: true,
      options: [['60 min', 550000], ['90 min', 800000]] },

    { group: 'Specialty packages', name: 'Senja Body Ritual (Balinese Massage + Scrub & Lulur)', massage: true,
      options: [['90 min', 480000], ['120 min', 640000], ['150 min', 760000]] },
    { group: 'Specialty packages', name: 'Senja Rebalance Ritual (Full Body Massage + Facial Acupressure)', massage: true,
      options: [['90 min', 450000], ['120 min', 550000]] },
    { group: 'Specialty packages', name: 'Together at Senja (Couple Massage)', massage: true, persons: 2, therapists: 2,
      options: [['60 min', 500000], ['90 min', 720000]] },
    { group: 'Specialty packages', name: 'Senja Family Ritual (2 adults + 2 kids)', massage: true, persons: 4, therapists: 2,
      options: [['Package 1 · 60 min', 900000], ['Package 2 · 90 min', 990000]] },
    { group: 'Specialty packages', name: 'Group Massage', massage: true, options: [] },

    { group: 'Nails, hair & face', name: 'Manicure', options: [['Basic', 300000]] },
    { group: 'Nails, hair & face', name: 'Pedicure', options: [['Basic', 350000]] },
    { group: 'Nails, hair & face', name: 'Senja Hands & Toes Ritual (Mani + Pedi)', options: [['Full set', 550000]] },
    { group: 'Nails, hair & face', name: 'Braiding', options: [] },
    { group: 'Nails, hair & face', name: 'Facial', options: [] },
    { group: 'Kids', name: 'Kids Massage', massage: true, options: [] },
  ],
};
