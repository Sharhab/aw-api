const DEFAULT_SERVICE_STATE = "Kaduna";

function normalizeState(value) {
  return String(value || "").trim().toLowerCase().replace(/\s+state$/i, "").replace(/\s+/g, " ");
}

function isAddressInState(value, state) {
  const address = String(value || "").toLowerCase();
  const expected = normalizeState(state);
  if (!address || !expected) return false;
  const normalizedAddress = address.replace(/\s+state\b/g, " ");
  return normalizedAddress.includes(expected);
}

function serviceAreaErrorMessage(state = DEFAULT_SERVICE_STATE) {
  return `Service is currently available only within ${state} State.`;
}

module.exports = { DEFAULT_SERVICE_STATE, normalizeState, isAddressInState, serviceAreaErrorMessage };
