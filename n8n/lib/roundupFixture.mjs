// MOCK: synthetic signed-off items for this week. Replace with the decision history when it is readable.
const larkhall = { id: 'larkhall', name: 'Larkhall Coffee Roasters', contact: 'Maya Fernandes' };
const hughes = { id: 'hughes', name: 'Hughes Build & Renovate', contact: 'Sam Hughes' };

export const SIGNED_ITEMS = [
  { client: larkhall, item: 'receipts.q1', text: 'Stall float (change tin), not spent', at: '2026-12-02' },
  { client: larkhall, item: 'receipts.q2', at: '2026-12-03' },
  { client: hughes, item: 'cis.review', text: 'Your October CIS return is checked and ready to file.', at: '2026-12-04' },
];
