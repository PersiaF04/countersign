// Frozen answers from the n8n webhooks, for unit tests (#580).
export const DELIVERED = Object.freeze({ status: "delivered", execution_id: "fake-1" } as const);
export const DELIVERED_NO_EXEC = Object.freeze({ status: "delivered" } as const);
export const BAD_EXEC_ID = Object.freeze({ status: "delivered", execution_id: "<b>x</b>" } as const);
export const GATE_REFUSED = Object.freeze({ deliver: false, reason: "no client chat" } as const);
export const LOG_FAILED = Object.freeze({ error: "Deliveries row failed" } as const);
